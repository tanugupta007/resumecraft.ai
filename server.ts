import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_ID = 'gemini-4-hydrogen';

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function handleAiError(res: Response, err: unknown) {
  console.error('Gemini API error:', err);
  const message = err instanceof Error ? err.message : 'Unexpected AI service error';
  const status =
    message.includes('API_KEY_INVALID') || message.includes('400')
      ? 400
      : message.includes('PERMISSION_DENIED') || message.includes('403')
        ? 403
        : message.includes('RESOURCE_EXHAUSTED') || message.includes('429')
          ? 429
          : message.includes('NOT_FOUND') || message.includes('404')
            ? 404
            : 500;

  res.status(status).json({
    error: message,
    hint:
      status === 403 || status === 400
        ? 'Check that a valid GEMINI_API_KEY is configured in Settings > Secrets.'
        : status === 429
          ? 'Rate limit or quota reached. Please wait a moment and try again.'
          : 'Unable to complete AI request right now.',
  });
}

const STRICT_GROUNDING_RULE = `
CRITICAL TRUTHFULNESS RULES:
1. NEVER invent, fabricate, or assume qualifications, job titles, employers, dates, degrees, certifications, tools, or numeric metrics that the user did not provide.
2. If important context is missing (e.g., no work experience, no measurable outcomes, no target role), explicitly tell the user what information is missing or use clear bracketed placeholders like [quantifiable outcome] and list clarifying questions.
3. Never claim that any ATS score or keyword match guarantees interview selection or hiring.
`;

function compactResumeContext(resume: Record<string, unknown>): string {
  try {
    const json = JSON.stringify(resume);
    return json.slice(0, 18000);
  } catch {
    return '';
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    res.json({
      ok: true,
      aiConfigured: Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY'),
    });
  });

  // 1. Generate Professional Summary
  app.post('/api/ai/summary', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
        hint: 'Add GEMINI_API_KEY in Settings > Secrets to enable AI resume generation.',
      });
      return;
    }

    const { resume, tone = 'professional', targetRole = '' } = req.body || {};
    if (!resume || typeof resume !== 'object') {
      res.status(400).json({ error: 'Resume payload is required.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: MODEL_ID,
        contents: `Target Role: ${String(targetRole).slice(0, 120) || 'Use current title from resume'}\nDesired Tone: ${String(tone).slice(0, 40)}\n\nResume Data:\n${compactResumeContext(resume)}`,
        config: {
          systemInstruction: `You are an expert executive resume writer. ${STRICT_GROUNDING_RULE}
Generate 3 distinct, concise professional summary options (each 2-4 sentences) grounded strictly in the user's actual resume data. If the resume lacks experience or skills, return helpful missingInfoQuestions asking the user for those details instead of inventing a background.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summaries: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    text: { type: Type.STRING },
                  },
                },
              },
              missingInfoQuestions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      handleAiError(res, err);
    }
  });

  // 2. Improve Existing Resume Content
  app.post('/api/ai/improve', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
        hint: 'Add GEMINI_API_KEY in Settings > Secrets to use AI rewriting.',
      });
      return;
    }

    const { text, mode = 'professional', context = '' } = req.body || {};
    if (!text || typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ error: 'Text content to improve is required.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: MODEL_ID,
        contents: `Mode: ${String(mode).slice(0, 60)}\nContext: ${String(context).slice(0, 200)}\nOriginal Text:\n${text.slice(0, 4000)}`,
        config: {
          systemInstruction: `You are a senior resume editor. ${STRICT_GROUNDING_RULE}
Rewrite the user's provided text to be clearer, more professional, and more impactful without inventing any new facts, metrics, tools, or claims. Keep the user's exact factual meaning.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              improvedText: { type: Type.STRING },
              changesSummary: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              questionsForUser: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      handleAiError(res, err);
    }
  });

  // 3. Bullet Point Generator
  app.post('/api/ai/bullets', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
        hint: 'Add GEMINI_API_KEY in Settings > Secrets to generate bullet points.',
      });
      return;
    }

    const { jobTitle = '', company = '', rawNotes = '' } = req.body || {};
    if (!rawNotes || typeof rawNotes !== 'string' || !rawNotes.trim()) {
      res.status(400).json({ error: 'Please provide responsibilities or notes to convert into bullet points.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: MODEL_ID,
        contents: `Role: ${String(jobTitle).slice(0, 120)}\nCompany: ${String(company).slice(0, 120)}\nUser Notes / Responsibilities:\n${rawNotes.slice(0, 3000)}`,
        config: {
          systemInstruction: `You are an expert career coach. ${STRICT_GROUNDING_RULE}
Convert the user's plain responsibilities into 3-5 crisp, action-verb-led resume bullet points. Do NOT invent percentages, dollar amounts, or team sizes that were not mentioned. If metrics would strengthen a bullet, suggest follow-up questions in followUpQuestions.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              bullets: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              followUpQuestions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      handleAiError(res, err);
    }
  });

  // 4. ATS Optimization Audit
  app.post('/api/ai/ats-audit', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
        hint: 'Add GEMINI_API_KEY in Settings > Secrets to run ATS analysis.',
      });
      return;
    }

    const { resume, targetRole = '' } = req.body || {};
    if (!resume || typeof resume !== 'object') {
      res.status(400).json({ error: 'Resume data is required.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: MODEL_ID,
        contents: `Target Role: ${String(targetRole).slice(0, 120) || 'General'}\nResume:\n${compactResumeContext(resume)}`,
        config: {
          systemInstruction: `You are an ATS (Applicant Tracking System) & resume readability reviewer. ${STRICT_GROUNDING_RULE}
Analyze the resume for: missing sections, weak action verbs, readability/conciseness issues, missing role keywords, and formatting risks. Provide an estimated readiness score (0-100) as a rough heuristic only, never claiming selection guarantees.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              estimatedScore: { type: Type.INTEGER },
              scoreDisclaimer: { type: Type.STRING },
              missingSections: { type: Type.ARRAY, items: { type: Type.STRING } },
              weakActionVerbs: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    found: { type: Type.STRING },
                    strongerAlternatives: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                },
              },
              missingKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
              formattingIssues: { type: Type.ARRAY, items: { type: Type.STRING } },
              readabilityNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
              priorityActions: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      handleAiError(res, err);
    }
  });

  // 5. Job Description Matching
  app.post('/api/ai/job-match', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
        hint: 'Add GEMINI_API_KEY in Settings > Secrets to analyze job descriptions.',
      });
      return;
    }

    const { resume, jobTitle = '', jobDescription = '' } = req.body || {};
    if (!resume || typeof resume !== 'object' || !jobDescription || typeof jobDescription !== 'string' || !jobDescription.trim()) {
      res.status(400).json({ error: 'Both resume data and a job description are required.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: MODEL_ID,
        contents: `Target Job Title: ${String(jobTitle).slice(0, 120)}\n\nJob Description:\n${jobDescription.slice(0, 8000)}\n\nCandidate Resume:\n${compactResumeContext(resume)}`,
        config: {
          systemInstruction: `You are a technical recruiter and resume alignment specialist. ${STRICT_GROUNDING_RULE}
Compare the candidate's resume against the job description. Clearly identify skills already evidenced in the resume, keywords/skills present in the JD but missing from the resume, honest improvement suggestions (only recommending adding missing items IF the candidate actually possesses them), and clarifying questions. State clearly that matchPercentage is an AI estimate, not an actual employer ATS result.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              estimatedMatchPercent: { type: Type.INTEGER },
              keywordCoveragePercent: { type: Type.INTEGER },
              experienceAlignmentPercent: { type: Type.INTEGER },
              disclaimer: { type: Type.STRING },
              matchingSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
              missingKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
              improvementSuggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
              questionsForMissingInfo: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      handleAiError(res, err);
    }
  });

  // 6. Cover Letter Generator
  app.post('/api/ai/cover-letter', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
        hint: 'Add GEMINI_API_KEY in Settings > Secrets to generate cover letters.',
      });
      return;
    }

    const { resume, companyName = '', jobTitle = '', jobDescription = '', tone = 'professional' } = req.body || {};
    if (!resume || typeof resume !== 'object') {
      res.status(400).json({ error: 'Resume data is required.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: MODEL_ID,
        contents: `Target Company: ${String(companyName).slice(0, 120) || '[Company Name]'}\nTarget Role: ${String(jobTitle).slice(0, 120) || '[Target Role]'}\nTone: ${String(tone).slice(0, 40)}\nJob Description:\n${String(jobDescription).slice(0, 5000)}\n\nResume:\n${compactResumeContext(resume)}`,
        config: {
          systemInstruction: `You are an expert career writer. ${STRICT_GROUNDING_RULE}
Draft a tailored, concise 3-4 paragraph cover letter grounded strictly in the candidate's actual resume experience and skills. Do not invent employers, metrics, or stories. If the target company or specific motivation is missing, use clear placeholders like [Company Name] or [specific project interest].`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              subjectLine: { type: Type.STRING },
              coverLetter: { type: Type.STRING },
              missingDetails: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      handleAiError(res, err);
    }
  });

  // 7. Grammar & Clarity Checker
  app.post('/api/ai/grammar', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
        hint: 'Add GEMINI_API_KEY in Settings > Secrets to run grammar checks.',
      });
      return;
    }

    const { resume } = req.body || {};
    if (!resume || typeof resume !== 'object') {
      res.status(400).json({ error: 'Resume data is required.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: MODEL_ID,
        contents: `Check grammar, spelling, punctuation, tense consistency, and phrasing in this resume JSON:\n${compactResumeContext(resume)}`,
        config: {
          systemInstruction: `You are a meticulous proofreader for resumes. ${STRICT_GROUNDING_RULE}
Inspect summary, experience responsibilities/achievements, education descriptions, project descriptions, awards, and volunteer descriptions. Return specific issues with exact original snippet, suggested correction (preserving all factual content), section name, and reason. If there are no issues, return an empty issues array.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              overallQuality: { type: Type.STRING },
              issues: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    section: { type: Type.STRING },
                    original: { type: Type.STRING },
                    suggestion: { type: Type.STRING },
                    reason: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      handleAiError(res, err);
    }
  });

  // 8. Interview Defense Stress-Tester (Claim-to-Proof Cross-Examination)
  app.post('/api/ai/interview-defense', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
        hint: 'Add GEMINI_API_KEY in Settings > Secrets to run Interview Defense.',
      });
      return;
    }

    const { resume, focusArea = 'system-design-and-impact' } = req.body || {};
    if (!resume || typeof resume !== 'object') {
      res.status(400).json({ error: 'Resume data is required.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: MODEL_ID,
        contents: `Focus Mode: ${String(focusArea).slice(0, 80)}\nCandidate Resume:\n${compactResumeContext(resume)}`,
        config: {
          systemInstruction: `You are a Principal Engineer and Staff Hiring Panelist conducting a deep, constructive technical cross-examination of a candidate's resume BEFORE their real interview. ${STRICT_GROUNDING_RULE}
Inspect the candidate's actual projects, experience entries, and listed skills. Select up to 3 specific claims or project bullets directly from the resume (quote them accurately in sourceClaim, and note where they appear in sectionLabel). For each claim, generate:
- interviewerQuestion: a sharp, realistic follow-up question probing architecture tradeoffs, failure modes, benchmarks, or personal ownership
- whatPanelChecks: what a senior interviewer is listening for
- riskFlag: why a vague answer would hurt credibility
If the resume lacks projects or experience, still return helpful starter prompts in challenges asking them to describe one project they built.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              panelBrief: { type: Type.STRING },
              challenges: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    sectionLabel: { type: Type.STRING },
                    sourceClaim: { type: Type.STRING },
                    interviewerQuestion: { type: Type.STRING },
                    whatPanelChecks: { type: Type.STRING },
                    riskFlag: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      handleAiError(res, err);
    }
  });

  // 9. Evaluate Candidate's Technical Defense & Upgrade Bullet Truthfully
  app.post('/api/ai/evaluate-defense', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
        hint: 'Add GEMINI_API_KEY in Settings > Secrets to evaluate your defense.',
      });
      return;
    }

    const { claim = '', question = '', userDefense = '', jobTitle = '' } = req.body || {};
    if (!userDefense || typeof userDefense !== 'string' || !userDefense.trim()) {
      res.status(400).json({ error: 'Please write your technical defense answer first.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: MODEL_ID,
        contents: `Target Role: ${String(jobTitle).slice(0, 120)}\nOriginal Resume Claim: ${String(claim).slice(0, 800)}\nPanel Question: ${String(question).slice(0, 600)}\nCandidate Spoken/Written Defense:\n${userDefense.slice(0, 3000)}`,
        config: {
          systemInstruction: `You are a Principal Engineer grading a candidate's defense of their own resume bullet. ${STRICT_GROUNDING_RULE}
Evaluate ONLY the facts in the original claim and the candidate's defense answer.
Return:
- depthLevel: one of "Surface-Level", "Solid Proof", or "Principal-Grade"
- clarityScore: integer 0-100 representing specificity & ownership
- strengths: array of 1-3 concrete things defended well
- missingTechnicalDetail: array of 1-3 technical gaps or unverified assumptions to clarify
- followUpProbe: one tougher follow-up question a Staff interviewer would ask next
- upgradedBullet: a crisp 1-sentence resume bullet combining ONLY the original claim and real details revealed in userDefense (never invent metrics the user did not state!).`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              depthLevel: { type: Type.STRING },
              clarityScore: { type: Type.INTEGER },
              strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
              missingTechnicalDetail: { type: Type.ARRAY, items: { type: Type.STRING } },
              followUpProbe: { type: Type.STRING },
              upgradedBullet: { type: Type.STRING },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      handleAiError(res, err);
    }
  });

  // Dev Vite middleware vs Production static serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ResumeCraft AI server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

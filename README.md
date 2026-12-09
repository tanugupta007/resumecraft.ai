# ResumeCraft AI — AI-Powered Resume Builder
Website URL: https://resumecrafttai.netlify.app/

ResumeCraft AI is a full-stack React + TypeScript + Express web application for creating ATS-friendly resumes with real-time A4 preview, 8 distinct templates, server-side Google Gemini AI writing tools, job description matching, and multi-page PDF export.

## Key Features

- **Landing Page & Interactive Preview**: Live template preview switcher, 8-template showcase, feature breakdown, and FAQ.
- **Workspace Dashboard**: Resume cards with miniature previews, completion percentage tracking, search, duplication, deletion confirmation, and direct PDF download.
- **Split-Screen Resume Editor**: Modular, reorderable sections (Personal Info, Summary, Work Experience, Education, Skills, Projects, Certifications, Languages, Awards, Internships & Volunteer) with debounced autosave and mobile Edit/Preview/AI tabs.
- **8 Visually Distinct A4 Templates**: Modern Professional, Minimal Clean, Corporate Executive, Creative Designer, Software Developer, Fresh Graduate, Academic Resume, and Elegant Professional.
- **Gemini AI Assistant (Server-Side)**:
  - Professional Summary Generator
  - Content Improvement & Tone Refinement
  - Bullet Point Generator (grounded strictly in user-provided notes)
  - ATS Readiness Audit (heuristic estimate)
  - Job Description Matcher
  - Cover Letter Generator
  - Grammar & Clarity Checker
- **Multi-Page A4 PDF Export & Print**: Exports formatted `UserName_Resume.pdf` using `html2canvas-pro` and `jsPDF` alongside print-ready `@media print` A4 styles.

## Tech Stack

- **Frontend**: React 19, Vite, TypeScript, Tailwind CSS v4, Lucide React
- **Backend**: Express (`server.ts`), `@google/genai` (`gemini-4-hydrogen`)
- **PDF Generation**: `jspdf` + `html2canvas-pro`
- **Persistence**: Local Demo Mode (`localStorage`) when Firebase is not configured

## Environment Variables

Copy `.env.example` to `.env` (or configure secrets in your hosting environment):

```env
GEMINI_API_KEY="your_gemini_api_key_here"
APP_URL="http://localhost:3000"
```

> Never expose `GEMINI_API_KEY` in client-side code. All Gemini requests are proxied through `/api/ai/*` in `server.ts`.

## Local Development

```bash
npm install
npm run dev
```

The server listens on port `3000` (`http://localhost:3000`).

## Production Build

```bash
npm run build
NODE_ENV=production npm start
```

## Optional Firebase Setup Instructions

If you want to connect Firebase Authentication and Cloud Firestore instead of Local Demo Mode:

1. Create a Firebase project in the [Firebase Console](https://console.firebase.google.com/).
2. Enable **Authentication** (Email/Password and Google provider).
3. Create a **Cloud Firestore** database and configure security rules restricting `resumes` and `users` documents to `request.auth.uid == resource.data.userId`.
4. Install `firebase` (`npm install firebase`) and add your Firebase web config to `src/firebase.ts` using `VITE_FIREBASE_*` environment variables.

## Deployment (Vercel / Cloud Run / Node Hosting)

- **Node / Cloud Run**: Set `GEMINI_API_KEY` in environment secrets, run `npm run build`, and start with `NODE_ENV=production npm start`.
- **Vercel**: Deploy with serverless functions for `/api/ai/*` or run the Express server entry (`server.ts`) with `GEMINI_API_KEY` configured in Project Settings -> Environment Variables.

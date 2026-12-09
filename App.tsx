import { useCallback, useEffect, useState } from 'react';
import {
  FileText,
  Home,
  LayoutGrid,
  Settings,
  Shield,
  Swords,
  Target,
} from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { BrandLogo } from './components/ui/BrandLogo';
import { FloatingRainbowBackdrop } from './components/ui/FloatingRainbowBackdrop';
import { ResumeData, TemplateId, TemplateMetadata, UserProfile } from './types/resume';
import { createEmptyResume } from './data/sampleResumes';
import {
  deleteUserResume,
  duplicateUserResume,
  ensureGuestUser,
  getCurrentUser,
  getTemplatesConfig,
  getUserResumes,
  saveUserResume,
  seedDemoEnvironment,
} from './utils/storage';
import { ToastProvider, useToast } from './components/ui/ToastProvider';
import { LandingPage } from './components/LandingPage';
import { Dashboard } from './components/Dashboard';
import { ResumeEditor } from './components/ResumeEditor';
import { JobAnalyzer } from './components/JobAnalyzer';
import { SettingsView } from './components/SettingsView';
import { AdminConsole } from './components/AdminConsole';
import { InterviewDefenseArena } from './components/InterviewDefenseArena';

type RouteView =
  | 'landing'
  | 'dashboard'
  | 'resumes'
  | 'templates'
  | 'analyzer'
  | 'defense'
  | 'settings'
  | 'admin'
  | 'editor';

function AppShell() {
  const { showToast } = useToast();
  const [user, setUser] = useState<UserProfile>(() => {
    seedDemoEnvironment();
    return getCurrentUser() || ensureGuestUser();
  });
  const [view, setView] = useState<RouteView>('landing');
  const [resumes, setResumes] = useState<ResumeData[]>(() => {
    const active = getCurrentUser() || ensureGuestUser();
    return getUserResumes(active.id);
  });
  const [templates, setTemplates] = useState<TemplateMetadata[]>(() => getTemplatesConfig());
  const [editingResumeId, setEditingResumeId] = useState<string | null>(null);

  // Sync dark mode class on <html>
  useEffect(() => {
    const isDark = user?.theme === 'dark';
    document.documentElement.classList.toggle('dark', Boolean(isDark));
  }, [user?.theme]);

  const reloadResumes = useCallback(
    (uid: string) => {
      setResumes(getUserResumes(uid));
    },
    []
  );

  const openWorkspaceDirect = useCallback(() => {
    const activeUser = user || ensureGuestUser();
    setUser(activeUser);
    setResumes(getUserResumes(activeUser.id));
    setView('dashboard');
  }, [user]);

  const handleCreateResume = (templateId?: TemplateId) => {
    const activeUser = user || ensureGuestUser();
    if (!user) {
      setUser(activeUser);
    }
    const currentList = getUserResumes(activeUser.id);
    const chosenId = templateId || 'modern-professional';
    const tpl = templates.find((t) => t.id === chosenId);
    const blank = createEmptyResume(
      activeUser.id,
      `Resume ${currentList.length + 1}`,
      chosenId
    );
    blank.accentColor = tpl?.defaultAccent || '#58CC02';
    blank.personal.fullName = activeUser.name;
    blank.personal.email = activeUser.email;
    const saved = saveUserResume(blank);
    reloadResumes(activeUser.id);
    setEditingResumeId(saved.id);
    setView('editor');
  };

  const handleSaveResume = useCallback(
    (updated: ResumeData) => {
      saveUserResume(updated);
      if (user) {
        setResumes(getUserResumes(user.id));
      }
    },
    [user]
  );

  const handleDuplicate = (resumeId: string) => {
    if (!user) return;
    const copy = duplicateUserResume(resumeId, user.id);
    if (copy) {
      reloadResumes(user.id);
      showToast(`Created "${copy.name}".`, 'success');
    }
  };

  const handleDeleteResume = (resumeId: string) => {
    deleteUserResume(resumeId, user.id);
    reloadResumes(user.id);
    showToast('Resume deleted.', 'info');
  };

  // Public landing view
  if (view === 'landing') {
    return (
      <LandingPage
        onGoDashboard={openWorkspaceDirect}
        onStartWithTemplate={(tplId) => {
          handleCreateResume(tplId);
        }}
      />
    );
  }

  // Editor full-screen workspace
  if (view === 'editor') {
    const activeResume = resumes.find((r) => r.id === editingResumeId);
    if (!activeResume) {
      setView('dashboard');
      return null;
    }
    return (
      <ResumeEditor
        key={activeResume.id}
        initialResume={activeResume}
        templates={templates}
        onSave={handleSaveResume}
        onBack={() => setView('dashboard')}
      />
    );
  }

  const navItems: Array<{
    id: Exclude<RouteView, 'landing' | 'editor'>;
    label: string;
    color: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'dashboard', label: 'Dashboard', color: '#58CC02', icon: Home },
    { id: 'resumes', label: 'My Resumes', color: '#1CB0F6', icon: FileText },
    { id: 'templates', label: 'Templates', color: '#FF9600', icon: LayoutGrid },
    { id: 'analyzer', label: 'Job Analyzer', color: '#FF4B4B', icon: Target },
    { id: 'defense', label: 'Defense Lab', color: '#14B8A6', icon: Swords },
    { id: 'settings', label: 'Settings', color: '#CE82FF', icon: Settings },
    ...(user.role === 'admin'
      ? [{ id: 'admin' as const, label: 'Admin', color: '#4F46E5', icon: Shield }]
      : []),
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 text-[#0F172A] dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-white dark:bg-slate-900 border-r-2 border-slate-200 dark:border-slate-800 z-20">
        <div className="h-1.5 w-full rainbow-bar shrink-0" />
        <div className="h-16 px-5 border-b-2 border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setView('landing')}
            className="text-left"
          >
            <BrandLogo size="sm" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-bold transition-all ${
                  active
                    ? 'bg-slate-100 dark:bg-slate-800 text-[#0F172A] dark:text-white border-2 border-slate-200 dark:border-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-[#0F172A] dark:hover:text-white'
                }`}
              >
                <span
                  className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-white shadow-xs"
                  style={{ backgroundColor: item.color }}
                >
                  <Icon className="w-3.5 h-3.5" />
                </span>
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t-2 border-slate-100 dark:border-slate-800 space-y-2.5">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950 rounded-2xl px-3 py-2 border border-slate-200 dark:border-slate-800">
            Browser Storage · Instant Save
          </div>
          <div className="px-1 min-w-0">
            <div className="text-xs font-extrabold text-[#0F172A] dark:text-white truncate">
              {user.name}
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="relative flex-1 md:pl-64 flex flex-col min-w-0 overflow-x-clip">
        <FloatingRainbowBackdrop variant="workspace" />

        {/* Mobile Top Bar */}
        <header className="md:hidden sticky top-0 z-20 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setView('landing')}
          >
            <BrandLogo size="sm" />
          </button>
          <span className="text-xs font-bold text-slate-600 dark:text-slate-300 truncate max-w-[140px]">
            {user.name}
          </span>
        </header>

        <main className="relative z-10 flex-1 p-4 sm:p-8 pb-24 md:pb-10 max-w-7xl w-full mx-auto">
          {(view === 'dashboard' || view === 'resumes' || view === 'templates') && (
            <Dashboard
              user={user}
              resumes={resumes}
              templates={templates}
              activeTab={view}
              onCreateResume={handleCreateResume}
              onEditResume={(id) => {
                setEditingResumeId(id);
                setView('editor');
              }}
              onDuplicateResume={handleDuplicate}
              onDeleteResume={handleDeleteResume}
              onOpenAnalyzer={() => setView('analyzer')}
            />
          )}

          {view === 'analyzer' && (
            <JobAnalyzer
              resumes={resumes}
              onEditResume={(id) => {
                setEditingResumeId(id);
                setView('editor');
              }}
            />
          )}

          {view === 'defense' && (
            <InterviewDefenseArena
              resumes={resumes}
              onEditResume={(id) => {
                setEditingResumeId(id);
                setView('editor');
              }}
              onInjectBulletToResume={(resumeId, upgradedBullet) => {
                const target = resumes.find((r) => r.id === resumeId);
                if (!target) return;
                if (target.experience.length > 0) {
                  const updated: ResumeData = {
                    ...target,
                    experience: target.experience.map((exp, i) =>
                      i === 0
                        ? {
                            ...exp,
                            achievements: exp.achievements
                              ? `${exp.achievements}\n${upgradedBullet}`
                              : upgradedBullet,
                          }
                        : exp
                    ),
                  };
                  handleSaveResume(updated);
                } else if (target.projects.length > 0) {
                  const updated: ResumeData = {
                    ...target,
                    projects: target.projects.map((p, i) =>
                      i === 0
                        ? {
                            ...p,
                            achievements: p.achievements
                              ? `${p.achievements}\n${upgradedBullet}`
                              : upgradedBullet,
                          }
                        : p
                    ),
                  };
                  handleSaveResume(updated);
                }
              }}
            />
          )}

          {view === 'settings' && (
            <SettingsView
              user={user}
              onUserUpdated={(updated) => setUser(updated)}
            />
          )}

          {view === 'admin' && (
            <AdminConsole
              user={user}
              templates={templates}
              onTemplatesUpdated={setTemplates}
              onResumesReloaded={() => reloadResumes(user.id)}
            />
          )}
        </main>
      </div>

      {/* Compact Mobile Bottom Navigation (<= 15% viewport height) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white dark:bg-slate-900 border-t-2 border-slate-200 dark:border-slate-800 flex items-center justify-around px-1">
        {navItems.slice(0, 6).map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 px-1.5 py-1 rounded-lg text-[9.5px] font-bold ${
                active
                  ? 'text-[#0F172A] dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
              style={active ? { color: item.color } : undefined}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-[54px]">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <AppShell />
      </ToastProvider>
    </MotionConfig>
  );
}

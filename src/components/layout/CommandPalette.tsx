import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  BarChart3,
  Cloud,
  FolderKanban,
  GitBranch,
  KeyRound,
  LayoutDashboard,
  Plus,
  Rocket,
  Search,
  Settings,
  Terminal,
  Workflow,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { StatusBadge } from '../ui/Badge';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onOpenCreateProject: () => void;
}

export function CommandPalette({ open, onClose, onOpenCreateProject }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const { projects, deployments } = useApp();

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const navActions = useMemo(
    () => [
      { id: 'nav-home', label: 'Landing Page', hint: 'Public site', icon: ArrowRight, action: () => navigate('/') },
      { id: 'nav-dash', label: 'Go to Dashboard', hint: 'Overview', icon: LayoutDashboard, action: () => navigate('/dashboard') },
      { id: 'nav-proj', label: 'Go to Projects', hint: 'All services', icon: FolderKanban, action: () => navigate('/projects') },
      { id: 'nav-dep', label: 'Go to Deployments', hint: 'History', icon: Rocket, action: () => navigate('/deployments') },
      { id: 'nav-pipe', label: 'Go to CI/CD Pipelines', hint: 'Automation', icon: Workflow, action: () => navigate('/pipelines') },
      { id: 'nav-gh', label: 'Go to GitHub Integration', hint: 'Repos & OAuth', icon: GitBranch, action: () => navigate('/github') },
      { id: 'nav-aws', label: 'Go to AWS Cloud', hint: 'ECR, ECS & CloudWatch', icon: Cloud, action: () => navigate('/aws') },
      { id: 'nav-logs', label: 'Open Build Logs', hint: 'Live terminal', icon: Terminal, action: () => navigate('/logs') },
      { id: 'nav-ana', label: 'View Analytics', hint: 'Metrics', icon: BarChart3, action: () => navigate('/analytics') },
      { id: 'nav-env', label: 'Environment Variables', hint: 'Secrets', icon: KeyRound, action: () => navigate('/env') },
      { id: 'nav-set', label: 'Settings', hint: 'Preferences', icon: Settings, action: () => navigate('/settings') },
      { id: 'act-new', label: 'Create New Project', hint: 'Action', icon: Plus, action: onOpenCreateProject },
    ],
    [navigate, onOpenCreateProject]
  );

  const q = query.trim().toLowerCase();

  const filteredNav = navActions.filter(
    (item) => !q || item.label.toLowerCase().includes(q) || item.hint.toLowerCase().includes(q)
  );
  const filteredProjects = projects
    .filter((p) => !q || p.name.toLowerCase().includes(q) || p.framework.toLowerCase().includes(q) || p.repo.toLowerCase().includes(q))
    .slice(0, 4);
  const filteredDeployments = deployments
    .filter((d) => !q || d.id.toLowerCase().includes(q) || d.projectName.toLowerCase().includes(q) || d.commitHash.toLowerCase().includes(q))
    .slice(0, 3);

  const run = (fn: () => void) => {
    onClose();
    fn();
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center px-4 pt-[12vh]">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -10 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-xl overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0d1527] shadow-2xl shadow-black/75"
          >
            <div className="flex items-center gap-3 border-b border-slate-800 px-4 py-3.5">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search projects, deployments, or actions..."
                className="flex-1 bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none"
              />
              <kbd className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                ESC
              </kbd>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-2 space-y-3">
              {filteredNav.length > 0 && (
                <div>
                  <p className="px-3 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Navigation & Actions
                  </p>
                  {filteredNav.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => run(item.action)}
                        className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left text-xs text-slate-200 transition hover:bg-indigo-500/12 hover:text-white"
                      >
                        <Icon className="h-4 w-4 text-indigo-400" />
                        <span className="flex-1 font-medium">{item.label}</span>
                        <span className="text-[11px] text-slate-500">{item.hint}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {filteredProjects.length > 0 && (
                <div>
                  <p className="px-3 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Projects
                  </p>
                  {filteredProjects.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => run(() => navigate(`/projects/${p.id}`))}
                      className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left text-xs text-slate-200 transition hover:bg-slate-800/70"
                    >
                      <FolderKanban className="h-4 w-4 text-slate-400" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-white">{p.name}</p>
                        <p className="truncate text-[11px] text-slate-500">{p.repo}</p>
                      </div>
                      <StatusBadge status={p.status} />
                    </button>
                  ))}
                </div>
              )}

              {filteredDeployments.length > 0 && (
                <div>
                  <p className="px-3 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Deployments
                  </p>
                  {filteredDeployments.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => run(() => navigate(`/deployments/${d.id}`))}
                      className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left text-xs text-slate-200 transition hover:bg-slate-800/70"
                    >
                      <Rocket className="h-4 w-4 text-slate-400" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-white">
                          <span className="font-mono text-indigo-300">{d.id}</span> · {d.projectName}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">{d.commitMessage}</p>
                      </div>
                      <StatusBadge status={d.status} />
                    </button>
                  ))}
                </div>
              )}

              {filteredNav.length === 0 && filteredProjects.length === 0 && filteredDeployments.length === 0 && (
                <p className="py-10 text-center text-xs text-slate-500">No matches found for "{query}".</p>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

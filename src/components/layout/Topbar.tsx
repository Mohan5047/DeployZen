import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  CheckCheck,
  ExternalLink,
  Menu,
  Plus,
  Rocket,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Button } from '../ui/Button';
import { cn } from '../../utils/format';

interface TopbarProps {
  onOpenMobileMenu: () => void;
  onOpenCommand: () => void;
  onOpenCreateProject: () => void;
}

const routeTitles: Record<string, { title: string; subtitle: string }> = {
  '/dashboard': { title: 'Dashboard', subtitle: 'Overview & deployment health' },
  '/projects': { title: 'Projects', subtitle: 'Manage services & repositories' },
  '/deployments': { title: 'Deployments', subtitle: 'History, status & rollbacks' },
  '/pipelines': { title: 'CI/CD Pipelines', subtitle: 'Automated builds, tests & deployments' },
  '/github': { title: 'GitHub Integration', subtitle: 'OAuth, repositories & webhooks' },
  '/aws': { title: 'AWS Cloud Infrastructure', subtitle: 'ECR, ECS Fargate, ALB, ACM & CloudWatch' },
  '/logs': { title: 'Build Logs', subtitle: 'Live terminal output & stages' },
  '/analytics': { title: 'Analytics', subtitle: 'Throughput, latency & build trends' },
  '/env': { title: 'Environment Variables', subtitle: 'Secrets & runtime configuration' },
  '/settings': { title: 'Settings', subtitle: 'Profile, theme & preferences' },
};

export function Topbar({ onOpenMobileMenu, onOpenCommand, onOpenCreateProject }: TopbarProps) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { notifications, unreadCount, markNotificationRead, markAllNotificationsRead, clearNotifications } =
    useApp();
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  const meta =
    routeTitles[pathname] ||
    (pathname.startsWith('/projects/')
      ? { title: 'Project Detail', subtitle: 'Service configuration & history' }
      : pathname.startsWith('/deployments/')
        ? { title: 'Deployment Detail', subtitle: 'Pipeline stages & logs' }
        : pathname.startsWith('/pipelines/')
          ? { title: 'Pipeline Detail', subtitle: '11-stage CI/CD runner & live SSE logs' }
          : { title: 'DeployZen', subtitle: 'Cloud Deployment Platform' });

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-800/80 bg-[#080e1d]/85 px-4 backdrop-blur-xl sm:px-6">
      {/* Left: mobile menu + breadcrumb */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/70 text-slate-300 transition hover:bg-slate-800 hover:text-white lg:hidden"
          aria-label="Open menu"
        >
          <Menu className="h-4.5 w-4.5" />
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Link to="/" className="hidden transition hover:text-slate-300 sm:inline">
              DeployZen
            </Link>
            <span className="hidden sm:inline">/</span>
            <h1 className="truncate text-sm font-semibold text-white">{meta.title}</h1>
          </div>
          <p className="hidden truncate text-[11px] text-slate-500 sm:block">{meta.subtitle}</p>
        </div>
      </div>

      {/* Right actions */}
      <div className="flex items-center gap-2 sm:gap-2.5">
        {/* Command / Search Trigger */}
        <button
          type="button"
          onClick={onOpenCommand}
          className="flex h-9 cursor-pointer items-center gap-2 rounded-xl border border-slate-800 bg-[#0d1527] px-3 text-xs text-slate-400 transition hover:border-slate-700 hover:text-slate-200 sm:w-56"
        >
          <Search className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden flex-1 text-left sm:inline">Search or jump...</span>
          <kbd className="hidden rounded border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-400 sm:inline">
            ⌘K
          </kbd>
        </button>

        {/* Notifications */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => setNotifOpen((o) => !o)}
            className="relative inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-800 bg-[#0d1527] text-slate-300 transition hover:border-slate-700 hover:text-white"
            aria-label="Notifications"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full dz-gradient-bg px-1 text-[10px] font-bold text-white shadow">
                {unreadCount}
              </span>
            )}
          </button>

          <AnimatePresence>
            {notifOpen && (
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.97 }}
                transition={{ duration: 0.16 }}
                className="absolute right-0 mt-2 w-80 overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0e1628] shadow-2xl shadow-black/70 sm:w-96"
              >
                <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-white">Notifications</span>
                    {unreadCount > 0 && (
                      <span className="rounded-full bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-300">
                        {unreadCount} new
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllNotificationsRead}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] text-slate-400 transition hover:bg-slate-800 hover:text-white"
                      >
                        <CheckCheck className="h-3 w-3" />
                        Mark all
                      </button>
                    )}
                    {notifications.length > 0 && (
                      <button
                        type="button"
                        onClick={clearNotifications}
                        className="rounded-md p-1 text-slate-500 transition hover:bg-slate-800 hover:text-rose-400"
                        title="Clear all"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-slate-800/70">
                  {notifications.length === 0 ? (
                    <div className="px-6 py-10 text-center">
                      <Sparkles className="mx-auto mb-2 h-6 w-6 text-slate-600" />
                      <p className="text-xs text-slate-400">You're all caught up!</p>
                    </div>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          markNotificationRead(n.id);
                          setNotifOpen(false);
                          if (n.link) navigate(n.link);
                        }}
                        className={cn(
                          'flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left transition hover:bg-slate-800/50',
                          !n.read && 'bg-indigo-500/[0.04]'
                        )}
                      >
                        <span
                          className={cn(
                            'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                            n.kind === 'error'
                              ? 'bg-rose-400'
                              : n.kind === 'success'
                                ? 'bg-emerald-400'
                                : n.kind === 'warning'
                                  ? 'bg-amber-400'
                                  : 'bg-indigo-400'
                          )}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className={cn('truncate text-xs font-medium', n.read ? 'text-slate-300' : 'text-white')}>
                              {n.title}
                            </p>
                            <span className="shrink-0 text-[10px] text-slate-500">{n.time}</span>
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-400">{n.message}</p>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Landing link on desktop */}
        <Link
          to="/"
          className="hidden h-9 items-center gap-1.5 rounded-xl border border-slate-800 bg-[#0d1527] px-3 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:text-white xl:inline-flex"
          title="View Landing Page"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          <span>Site</span>
        </Link>

        {/* Primary CTA */}
        <Button
          variant="primary"
          size="sm"
          icon={<Plus className="h-3.5 w-3.5" />}
          onClick={onOpenCreateProject}
          className="hidden sm:inline-flex"
        >
          New Project
        </Button>
        <Button
          variant="primary"
          size="sm"
          icon={<Rocket className="h-3.5 w-3.5" />}
          onClick={onOpenCreateProject}
          className="sm:hidden px-2.5"
          aria-label="New Project"
        />
      </div>
    </header>
  );
}

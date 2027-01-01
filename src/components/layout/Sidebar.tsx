import { NavLink } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Cloud,
  FolderKanban,
  GitBranch,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Rocket,
  Settings,
  Terminal,
  Workflow,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { cn } from '../../utils/format';
import { Logo } from '../ui/Logo';

export const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/deployments', label: 'Deployments', icon: Rocket },
  { to: '/pipelines', label: 'CI/CD Pipelines', icon: Workflow },
  { to: '/github', label: 'GitHub', icon: GitBranch },
  { to: '/aws', label: 'AWS Cloud', icon: Cloud },
  { to: '/logs', label: 'Build Logs', icon: Terminal },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/env', label: 'Environment Variables', icon: KeyRound },
  { to: '/settings', label: 'Settings', icon: Settings },
];

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

function SidebarContent({
  collapsed,
  onToggleCollapse,
  onNavigate,
  isMobile = false,
}: {
  collapsed: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
  isMobile?: boolean;
}) {
  const { deployments, projects, settings } = useApp();
  const { user, logout } = useAuth();
  const activeBuilds = deployments.filter((d) => d.status === 'building' || d.status === 'queued').length;
  const healthyCount = projects.filter((p) => p.status === 'healthy').length;
  const displayName = user?.name || settings.profile.name;
  const displayCompany = user?.company || settings.profile.company;
  const initials = displayName
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex h-full flex-col bg-[#080e1d]">
      {/* Brand Header */}
      <div
        className={cn(
          'flex h-16 shrink-0 items-center border-b border-slate-800/80 px-4',
          collapsed && !isMobile ? 'justify-center' : 'justify-between'
        )}
      >
        <NavLink to="/" onClick={onNavigate} className="focus:outline-none">
          <Logo collapsed={collapsed && !isMobile} size="md" />
        </NavLink>
        {isMobile && (
          <button
            type="button"
            onClick={onNavigate}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {!collapsed && (
          <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            Platform
          </p>
        )}
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const badge =
            item.to === '/deployments' && activeBuilds > 0
              ? activeBuilds
              : item.to === '/projects'
                ? projects.length
                : null;

          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              title={collapsed && !isMobile ? item.label : undefined}
              className={({ isActive }) =>
                cn(
                  'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-all duration-150',
                  collapsed && !isMobile && 'justify-center px-2',
                  isActive
                    ? 'bg-indigo-500/12 text-white border border-indigo-500/25 shadow-sm'
                    : 'text-slate-400 border border-transparent hover:bg-slate-800/55 hover:text-slate-100'
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full dz-gradient-bg" />
                  )}
                  <Icon
                    className={cn(
                      'h-4.5 w-4.5 shrink-0 transition-colors',
                      isActive ? 'text-indigo-400' : 'text-slate-400 group-hover:text-slate-200'
                    )}
                  />
                  {(!collapsed || isMobile) && (
                    <>
                      <span className="truncate">{item.label}</span>
                      {badge !== null && (
                        <span
                          className={cn(
                            'ml-auto rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums',
                            item.to === '/deployments' && activeBuilds > 0
                              ? 'bg-indigo-500/20 text-indigo-300'
                              : 'bg-slate-800 text-slate-400'
                          )}
                        >
                          {badge}
                        </span>
                      )}
                    </>
                  )}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Live Cluster Status Card */}
      {(!collapsed || isMobile) && (
        <div className="mx-3 mb-3 rounded-xl border border-slate-800/90 bg-[#0d1527] p-3">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            </span>
            <span>All Edge Regions Online</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <Activity className="h-3 w-3 text-emerald-400" />
              {healthyCount}/{projects.length} healthy
            </span>
            <span className="font-mono text-emerald-300 tabular-nums">99.98%</span>
          </div>
        </div>
      )}

      {/* User & Collapse Toggle */}
      <div className="border-t border-slate-800/80 p-3">
        <div
          className={cn(
            'flex items-center gap-2.5 rounded-xl px-2 py-1.5',
            collapsed && !isMobile && 'justify-center'
          )}
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg dz-gradient-bg text-xs font-bold text-white">
            {initials || 'DZ'}
          </div>
          {(!collapsed || isMobile) && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-slate-100">{displayName}</p>
              <p className="truncate text-[11px] text-slate-500">{displayCompany}</p>
            </div>
          )}
          {(!collapsed || isMobile) && (
            <button
              type="button"
              onClick={() => void logout()}
              className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-300"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {!isMobile && onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="mt-2 flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-800/80 bg-slate-900/50 py-1.5 text-xs text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <ChevronRight className="h-3.5 w-3.5" />
            ) : (
              <>
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Collapse</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}

export function Sidebar({ collapsed, onToggleCollapse, mobileOpen, onCloseMobile }: SidebarProps) {
  return (
    <>
      {/* Desktop sidebar */}
      <aside
        className={cn(
          'hidden shrink-0 border-r border-slate-800/80 transition-[width] duration-200 lg:block sticky top-0 h-screen',
          collapsed ? 'w-[72px]' : 'w-[252px]'
        )}
      >
        <SidebarContent collapsed={collapsed} onToggleCollapse={onToggleCollapse} />
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-[268px] border-r border-slate-800 shadow-2xl">
            <SidebarContent collapsed={false} isMobile onNavigate={onCloseMobile} />
          </aside>
        </div>
      )}
    </>
  );
}

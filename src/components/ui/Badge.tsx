import type { DeploymentStatus, EnvironmentType, Framework, ProjectStatus } from '../../types';
import { cn } from '../../utils/format';

export function StatusBadge({
  status,
  className,
}: {
  status: DeploymentStatus | ProjectStatus;
  className?: string;
}) {
  const config: Record<
    DeploymentStatus | ProjectStatus,
    { label: string; dot: string; wrap: string; pulse?: boolean }
  > = {
    ready: {
      label: 'Ready',
      dot: 'bg-emerald-400',
      wrap: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25',
    },
    healthy: {
      label: 'Healthy',
      dot: 'bg-emerald-400',
      wrap: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25',
    },
    building: {
      label: 'Building',
      dot: 'bg-indigo-400',
      wrap: 'bg-indigo-500/12 text-indigo-300 border-indigo-500/30',
      pulse: true,
    },
    queued: {
      label: 'Queued',
      dot: 'bg-amber-400',
      wrap: 'bg-amber-500/10 text-amber-300 border-amber-500/25',
      pulse: true,
    },
    failed: {
      label: 'Failed',
      dot: 'bg-rose-400',
      wrap: 'bg-rose-500/10 text-rose-300 border-rose-500/25',
    },
    degraded: {
      label: 'Degraded',
      dot: 'bg-rose-400',
      wrap: 'bg-rose-500/10 text-rose-300 border-rose-500/25',
    },
    canceled: {
      label: 'Canceled',
      dot: 'bg-slate-400',
      wrap: 'bg-slate-500/10 text-slate-300 border-slate-500/25',
    },
    paused: {
      label: 'Paused',
      dot: 'bg-slate-400',
      wrap: 'bg-slate-500/10 text-slate-300 border-slate-500/25',
    },
  };

  const c = config[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-wide whitespace-nowrap',
        c.wrap,
        className
      )}
    >
      <span className="relative flex h-1.5 w-1.5">
        {c.pulse && (
          <span
            className={cn('absolute inline-flex h-full w-full animate-ping rounded-full opacity-75', c.dot)}
          />
        )}
        <span className={cn('relative inline-flex h-1.5 w-1.5 rounded-full', c.dot)} />
      </span>
      {c.label}
    </span>
  );
}

export function EnvBadge({ env, className }: { env: EnvironmentType; className?: string }) {
  const styles: Record<EnvironmentType, string> = {
    production: 'bg-violet-500/12 text-violet-300 border-violet-500/25',
    preview: 'bg-sky-500/12 text-sky-300 border-sky-500/25',
    development: 'bg-amber-500/10 text-amber-300 border-amber-500/25',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium capitalize',
        styles[env],
        className
      )}
    >
      {env}
    </span>
  );
}

export function FrameworkBadge({ framework, className }: { framework: Framework; className?: string }) {
  const colors: Record<Framework, string> = {
    'Next.js': 'bg-slate-800 text-slate-100 border-slate-600/60',
    React: 'bg-cyan-500/10 text-cyan-300 border-cyan-500/25',
    Vite: 'bg-purple-500/10 text-purple-300 border-purple-500/25',
    Express: 'bg-lime-500/10 text-lime-300 border-lime-500/25',
    'Node.js': 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25',
    Static: 'bg-amber-500/10 text-amber-300 border-amber-500/25',
    FastAPI: 'bg-teal-500/10 text-teal-300 border-teal-500/25',
    Go: 'bg-sky-500/10 text-sky-300 border-sky-500/25',
    Docker: 'bg-blue-500/10 text-blue-300 border-blue-500/25',
    Astro: 'bg-orange-500/10 text-orange-300 border-orange-500/25',
  };
  const dotColors: Record<Framework, string> = {
    'Next.js': 'bg-white',
    React: 'bg-cyan-400',
    Vite: 'bg-purple-400',
    Express: 'bg-lime-400',
    'Node.js': 'bg-emerald-400',
    Static: 'bg-amber-400',
    FastAPI: 'bg-teal-400',
    Go: 'bg-sky-400',
    Docker: 'bg-blue-400',
    Astro: 'bg-orange-400',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
        colors[framework],
        className
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', dotColors[framework])} />
      {framework}
    </span>
  );
}

import { cn } from '../../utils/format';

interface LogoProps {
  collapsed?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function Logo({ collapsed = false, size = 'md', className }: LogoProps) {
  const dim = size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-10 w-10' : 'h-8 w-8';
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-xl' : 'text-lg';

  return (
    <div className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <div
        className={cn(
          'relative flex shrink-0 items-center justify-center rounded-xl dz-gradient-bg shadow-lg',
          dim
        )}
        style={{ boxShadow: '0 8px 24px -6px var(--dz-accent-glow)' }}
      >
        <svg viewBox="0 0 24 24" className="h-[60%] w-[60%]" fill="none">
          <path d="M5 17.5L12 5.5l7 12h-4.2L12 12.6 9.2 17.5H5z" fill="#ffffff" />
          <circle cx="12" cy="17.8" r="1.8" fill="#e0e7ff" />
        </svg>
      </div>
      {!collapsed && (
        <div className="flex items-baseline gap-1">
          <span className={cn('font-bold tracking-tight text-white', textSize)}>
            Deploy<span className="dz-gradient-accent-text">Zen</span>
          </span>
        </div>
      )}
    </div>
  );
}

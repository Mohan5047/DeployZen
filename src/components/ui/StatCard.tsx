import { motion } from 'framer-motion';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { cn } from '../../utils/format';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  delta?: string;
  deltaPositive?: boolean;
  icon: React.ReactNode;
  accent?: 'indigo' | 'emerald' | 'rose' | 'violet' | 'cyan';
  sparkline?: number[];
  delay?: number;
}

const accentStyles = {
  indigo: 'bg-indigo-500/12 text-indigo-300 border-indigo-500/25',
  emerald: 'bg-emerald-500/12 text-emerald-300 border-emerald-500/25',
  rose: 'bg-rose-500/12 text-rose-300 border-rose-500/25',
  violet: 'bg-violet-500/12 text-violet-300 border-violet-500/25',
  cyan: 'bg-cyan-500/12 text-cyan-300 border-cyan-500/25',
};

const sparkColors = {
  indigo: '#818cf8',
  emerald: '#34d399',
  rose: '#fb7185',
  violet: '#a78bfa',
  cyan: '#22d3ee',
};

export function StatCard({
  title,
  value,
  subtitle,
  delta,
  deltaPositive = true,
  icon,
  accent = 'indigo',
  sparkline,
  delay = 0,
}: StatCardProps) {
  const sparkPath = (() => {
    if (!sparkline || sparkline.length < 2) return null;
    const min = Math.min(...sparkline);
    const max = Math.max(...sparkline);
    const range = max - min || 1;
    const w = 72;
    const h = 24;
    return sparkline
      .map((val, i) => {
        const x = (i / (sparkline.length - 1)) * w;
        const y = h - ((val - min) / range) * (h - 4) - 2;
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  })();

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay, ease: [0.16, 1, 0.3, 1] }}
      className="dz-surface dz-card-pad group relative overflow-hidden rounded-2xl p-5 transition-all duration-200 hover:border-slate-600/60"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-400">{title}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-white tabular-nums sm:text-[26px]">
            {value}
          </p>
        </div>
        <div
          className={cn(
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-transform duration-200 group-hover:scale-105',
            accentStyles[accent]
          )}
        >
          {icon}
        </div>
      </div>

      <div className="mt-3.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {delta && (
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums',
                deltaPositive
                  ? 'bg-emerald-500/10 text-emerald-300'
                  : 'bg-rose-500/10 text-rose-300'
              )}
            >
              {deltaPositive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
              {delta}
            </span>
          )}
          {subtitle && <span className="truncate text-[11px] text-slate-500">{subtitle}</span>}
        </div>
        {sparkPath && (
          <svg viewBox="0 0 72 24" className="h-6 w-[72px] shrink-0 overflow-visible opacity-80">
            <path
              d={sparkPath}
              fill="none"
              stroke={sparkColors[accent]}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </div>
    </motion.div>
  );
}

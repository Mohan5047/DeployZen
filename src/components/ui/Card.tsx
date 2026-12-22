import { cn } from '../../utils/format';

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  hoverable?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const padMap = {
  none: '',
  sm: 'p-4',
  md: 'p-5 dz-card-pad',
  lg: 'p-6 dz-card-pad',
};

export function Card({
  hoverable = false,
  padding = 'md',
  className,
  children,
  ...rest
}: CardProps) {
  return (
    <div
      className={cn(
        'dz-surface rounded-2xl transition-colors duration-200',
        hoverable && 'hover:border-slate-600/60 hover:bg-[#121d33]',
        padMap[padding],
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

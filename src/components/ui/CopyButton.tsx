import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { cn } from '../../utils/format';

interface CopyButtonProps {
  value: string;
  label?: string;
  toastMessage?: string;
  className?: string;
  size?: 'xs' | 'sm';
}

export function CopyButton({ value, label, toastMessage = 'Copied to clipboard', className, size = 'xs' }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const toast = useToast();

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.info(toastMessage);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Clipboard unavailable');
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={cn(
        'inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-transparent text-slate-400 transition hover:bg-slate-800 hover:text-slate-100',
        size === 'xs' ? 'p-1 text-xs' : 'px-2 py-1 text-xs',
        copied && 'text-emerald-400',
        className
      )}
      aria-label={label || 'Copy to clipboard'}
      title={label || 'Copy'}
    >
      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
      {label && <span>{copied ? 'Copied' : label}</span>}
    </button>
  );
}

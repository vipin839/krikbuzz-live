import type { HTMLAttributes } from 'react';
import type { Tone } from '../../lib/cricket';
import { cn } from '../../lib/cn';

const tones: Record<Tone, string> = {
  neutral: 'bg-subtle text-ink-2',
  accent: 'bg-accent-soft text-accent-strong',
  info: 'bg-info-soft text-info',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
};

export function Chip({ tone = 'neutral', className, ...rest }: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn('inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-2xs font-semibold whitespace-nowrap', tones[tone], className)}
      {...rest}
    />
  );
}

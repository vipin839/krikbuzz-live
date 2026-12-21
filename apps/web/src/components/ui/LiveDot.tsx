import { cn } from '../../lib/cn';

/** Small pulsing dot; decorative — the text next to it carries the meaning. */
export function LiveDot({ className, pulse = true }: { className?: string; pulse?: boolean }) {
  return <span aria-hidden className={cn('inline-block size-2 rounded-full bg-live', pulse && 'animate-live', className)} />;
}

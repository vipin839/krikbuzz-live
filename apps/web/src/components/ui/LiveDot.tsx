import { cn } from '../../lib/cn';

/** Small static dot (no constant pulsing); decorative — the text next to it carries the meaning. */
export function LiveDot({ className }: { className?: string }) {
  return <span aria-hidden className={cn('inline-block size-2 rounded-full bg-live', className)} />;
}

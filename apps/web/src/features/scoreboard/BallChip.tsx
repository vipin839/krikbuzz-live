import type { Ball } from '@krikbuzz/shared';
import { VisuallyHidden } from '../../components/ui/VisuallyHidden';
import { ballOutcome, ballSymbol, ballTone, type Tone } from '../../lib/cricket';
import { cn } from '../../lib/cn';

// Soft tints, as documented: the symbol (W, 4, 6, wd…) carries the meaning, colour only reinforces it.
const tones: Record<Tone, string> = {
  neutral: 'bg-surface text-ink-2 ring-1 ring-line',
  accent: 'bg-accent-soft text-accent-strong ring-1 ring-accent/30',
  info: 'bg-info-soft text-info ring-1 ring-info/20',
  warning: 'bg-warning-soft text-warning ring-1 ring-warning/20',
  danger: 'bg-danger-soft text-danger ring-1 ring-danger/30',
};

/** One delivery as a chip: round in the feed, square in the over summary; screen readers hear the outcome in words ("Four"), not the symbol. */
export function BallChip({ ball, size = 'md', square = false }: { ball: Ball; size?: 'sm' | 'md'; square?: boolean }) {
  const symbol = ballSymbol(ball);
  const outcome = ballOutcome(ball);
  return (
    <span
      title={outcome}
      className={cn(
        'tnum inline-grid shrink-0 place-items-center font-semibold',
        square ? 'rounded-sm' : 'rounded-full',
        size === 'md' ? 'h-8 min-w-8 px-1.5 text-sm' : 'h-6 min-w-6 px-1 text-2xs',
        symbol.length > 2 && size === 'md' && 'text-2xs',
        tones[ballTone(ball)],
      )}
    >
      <span aria-hidden>{symbol}</span>
      <VisuallyHidden>{outcome}</VisuallyHidden>
    </span>
  );
}

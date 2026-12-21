import type { Ball } from '@krikbuzz/shared';
import { ballOutcome, ballSymbol, ballTone, type Tone } from '../../lib/cricket';
import { cn } from '../../lib/cn';

const tones: Record<Tone, string> = {
  neutral: 'bg-surface text-ink-2 ring-1 ring-line',
  accent: 'bg-accent text-white',
  info: 'bg-info-soft text-info ring-1 ring-info/20',
  warning: 'bg-warning-soft text-warning ring-1 ring-warning/20',
  danger: 'bg-danger text-white',
};

/** One delivery as a round chip. The symbol (W, 4, 6, wd…) carries meaning; colour only reinforces it. */
export function BallChip({ ball, size = 'md' }: { ball: Ball; size?: 'sm' | 'md' }) {
  const symbol = ballSymbol(ball);
  return (
    <span
      title={ballOutcome(ball)}
      aria-label={ballOutcome(ball)}
      className={cn(
        'tnum inline-grid shrink-0 place-items-center rounded-full font-semibold',
        size === 'md' ? 'h-8 min-w-8 px-1.5 text-sm' : 'h-6 min-w-6 px-1 text-2xs',
        symbol.length > 2 && size === 'md' && 'text-2xs',
        tones[ballTone(ball)],
      )}
    >
      {symbol}
    </span>
  );
}

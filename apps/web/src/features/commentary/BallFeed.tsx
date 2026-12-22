import { CircleDot, RefreshCw } from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import type { Ball } from '@krikbuzz/shared';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Skeleton, SkeletonGroup } from '../../components/ui/Skeleton';
import { useLiveMatch } from '../../hooks/useLiveMatch';
import { ballLabel } from '../../lib/cricket';
import { liveMatch } from '../../stores/live-match';
import { teamCode } from '../scoreboard/ScoreHero';
import { cn } from '../../lib/cn';
import { BallChip } from '../scoreboard/BallChip';

interface OverGroup {
  key: string;
  cycle: number;
  innings: number;
  over: number;
  battingTeam: string;
  balls: Ball[]; // newest first
  complete: boolean;
  runs: number;
  partial?: boolean;
}

/** Newest over first, newest ball first inside it. */
function groupByOver(balls: Ball[]): OverGroup[] {
  const groups: OverGroup[] = [];
  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i]!;
    const key = `${b.cycle}-${b.innings}-${b.over}`;
    let g = groups[groups.length - 1];
    if (!g || g.key !== key) {
      g = { key, cycle: b.cycle, innings: b.innings, over: b.over, battingTeam: b.battingTeam, balls: [], complete: false, runs: 0 };
      groups.push(g);
    }
    g.balls.push(b);
    g.runs += b.runs;
  }
  for (const g of groups) g.complete = g.balls[0]!.ballInOver === 6 || g.balls[0]!.score.wickets >= 10;
  // The oldest group may be cut by the page limit: if it does not start at its first delivery, its total is partial.
  const oldest = groups.at(-1);
  if (oldest && oldest.balls.at(-1)!.deliveryInOver !== 1) oldest.partial = true;
  return groups;
}

const PAGE = 48;

export function BallFeed({ matchId }: { matchId: string }) {
  const live = useLiveMatch(matchId);
  const [visible, setVisible] = useState(PAGE);
  const shown = useMemo(() => live.balls.slice(-visible), [live.balls, visible]);
  const groups = useMemo(() => groupByOver(shown), [shown]);

  if (!live.loaded && !live.error) {
    return (
      <SkeletonGroup label="Loading deliveries" className="space-y-4 p-4 sm:p-5">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton className="h-4 w-8" />
            <Skeleton className="size-8 rounded-full" />
            <Skeleton className="h-4 flex-1" />
          </div>
        ))}
      </SkeletonGroup>
    );
  }
  if (live.error && live.balls.length === 0) {
    return (
      <div className="p-4 sm:p-5">
        <Alert tone="danger" action={<Button size="sm" variant="secondary" onClick={() => liveMatch(matchId).retry()}><RefreshCw aria-hidden className="size-4" />Retry</Button>}>
          {live.status === 'offline' ? "Ball by ball needs a connection. The Scorecard tab works offline." : "Couldn't load the ball-by-ball feed."}
        </Alert>
      </div>
    );
  }
  if (live.balls.length === 0) {
    return (
      <EmptyState icon={CircleDot} title="Waiting for the first ball">
        Deliveries appear here the moment they are bowled.
      </EmptyState>
    );
  }

  return (
    <div>
      <ol aria-label="Ball by ball, newest first" className="divide-y divide-line">
        {groups.map((g, gi) => {
          const prev = groups[gi - 1];
          const newInnings = prev && (prev.cycle !== g.cycle || prev.innings !== g.innings);
          const last = g.balls[0]!;
          return (
            <li key={g.key}>
              {newInnings && (
                <p className="bg-subtle px-4 py-2 text-2xs font-semibold tracking-wide text-ink-2 uppercase sm:px-5">
                  ↑ Game {prev.cycle} · innings {prev.innings} · {prev.battingTeam} batting
                </p>
              )}
              <div className="flex items-baseline justify-between gap-3 px-4 pt-3 pb-1 sm:px-5">
                <h3 className="text-sm font-semibold text-ink">
                  Over {g.over}{' '}
                  <span className="font-normal text-muted">
                    {g.partial ? '· earlier deliveries not shown' : g.complete ? `· ${g.runs} run${g.runs === 1 ? '' : 's'}` : '· in progress'}
                  </span>
                </h3>
                <span className="tnum shrink-0 text-2xs text-muted">
                  <abbr title={g.battingTeam} className="no-underline">{teamCode(g.battingTeam)}</abbr> {last.score.runs}/{last.score.wickets}
                </span>
              </div>
              <ol aria-label={`Over ${g.over} deliveries`}>
                {g.balls.map((b) => (
                  <BallRow key={b.seq} ball={b} fresh={b.seq === live.freshSeq} />
                ))}
              </ol>
            </li>
          );
        })}
      </ol>
      {live.balls.length > visible && (
        <div className="border-t border-line p-3 text-center">
          <Button variant="ghost" size="sm" onClick={() => setVisible((v) => v + PAGE * 2)}>
            Show earlier deliveries
          </Button>
        </div>
      )}
    </div>
  );
}

/** Memoised: a new ball re-renders only its own row; a ball object only changes when its commentary arrives. */
const BallRow = memo(function BallRow({ ball, fresh }: { ball: Ball; fresh: boolean }) {
  const big = Boolean(ball.wicket) || ball.batterRuns >= 4;
  return (
    <li
      className={cn(
        'grid grid-cols-[2.75rem_auto_minmax(0,1fr)] items-start gap-x-3 px-4 py-2.5 sm:px-5',
        // One animation property: boundaries and wickets get the flash (which includes the entrance).
        fresh && (big ? 'animate-flash' : 'animate-enter'),
        ball.wicket && 'shadow-[inset_3px_0_0_var(--color-danger)]',
      )}
    >
      <span className="tnum pt-1.5 text-sm font-medium text-muted">{ballLabel(ball)}</span>
      <BallChip ball={ball} />
      <div className="min-w-0 pt-1">
        <p className="text-2xs text-muted">
          {ball.bowler} to {ball.batter}
        </p>
        {ball.commentaryStatus === 'pending' || !ball.commentary ? (
          <p className="mt-1 flex items-center gap-2 text-sm text-muted">
            <Skeleton className="h-3 w-40 max-w-full" />
            <span className="sr-only">Commentary on its way</span>
          </p>
        ) : (
          <p className={cn('mt-0.5 text-[0.9375rem] text-ink [overflow-wrap:anywhere]', big && 'font-medium')}>
            {ball.commentary}
            <span
              className="ml-2 align-middle text-2xs font-medium text-muted"
              title={ball.commentarySource === 'ai' ? 'Written by AI from this ball’s data only' : 'Written in advance for this kind of ball and filled in with its names'}
            >
              {ball.commentarySource === 'ai' ? 'AI' : 'Auto'}
            </span>
          </p>
        )}
      </div>
    </li>
  );
});

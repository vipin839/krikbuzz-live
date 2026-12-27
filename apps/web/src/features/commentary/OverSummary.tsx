import { CircleDot, RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Skeleton, SkeletonGroup } from '../../components/ui/Skeleton';
import { VisuallyHidden } from '../../components/ui/VisuallyHidden';
import { useLiveMatch } from '../../hooks/useLiveMatch';
import { groupByOver, type OverGroup } from '../../lib/overs';
import { liveMatch } from '../../stores/live-match';
import { BallChip } from '../scoreboard/BallChip';

const PAGE = 20;

/** One row per over, newest first: score after it, who bowled to whom, every ball, and the runs. */
export function OverSummary({ matchId }: { matchId: string }) {
  const live = useLiveMatch(matchId);
  const [visible, setVisible] = useState(PAGE);
  // The oldest over may have lost its first balls to the page limit: a wrong total is worse than no row.
  const overs = useMemo(() => groupByOver(live.balls).filter((o) => !o.partial), [live.balls]);

  if (!live.loaded && !live.error) {
    return (
      <SkeletonGroup label="Loading overs" className="space-y-4 p-4 sm:p-5">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </SkeletonGroup>
    );
  }
  if (live.error && live.balls.length === 0) {
    return (
      <div className="p-4 sm:p-5">
        <Alert tone="danger" action={<Button size="sm" variant="secondary" onClick={() => liveMatch(matchId).retry()}><RefreshCw aria-hidden className="size-4" />Retry</Button>}>
          {live.status === 'offline' ? 'The over summary needs a connection. The Scorecard tab works offline.' : "Couldn't load the overs."}
        </Alert>
      </div>
    );
  }
  if (overs.length === 0) {
    return (
      <EmptyState icon={CircleDot} title="Waiting for the first over">
        Each over appears here with its balls and runs.
      </EmptyState>
    );
  }

  return (
    <div>
      <ol aria-label="Over summary, newest first" className="divide-y-4 divide-subtle">
        {overs.slice(0, visible).map((o, i) => {
          const above = overs[i - 1];
          return (
            <li key={o.key}>
              {(!above || above.cycle !== o.cycle || above.innings !== o.innings) && (
                <p className="bg-subtle px-4 py-2 text-2xs font-semibold tracking-wide text-ink-2 uppercase sm:px-5">
                  Game {o.cycle} · innings {o.innings} · {o.battingTeam} batting
                </p>
              )}
              <OverRow over={o} />
            </li>
          );
        })}
      </ol>
      {overs.length > visible && (
        <div className="border-t border-line p-3 text-center">
          <Button variant="ghost" size="sm" onClick={() => setVisible((v) => v + PAGE)}>
            Show earlier overs
          </Button>
        </div>
      )}
    </div>
  );
}

function OverRow({ over }: { over: OverGroup }) {
  const balls = [...over.balls].reverse(); // as bowled, first ball on the left
  const score = over.balls[0]!.score;
  const batters = [...new Set(balls.map((b) => b.batter))];
  return (
    <div className="grid grid-cols-[4.25rem_minmax(0,1fr)_3.25rem] sm:grid-cols-[6rem_minmax(0,1fr)_6rem]">
      <div className="py-3 text-center">
        <h3 className="text-sm font-medium text-ink sm:text-base">
          <span aria-hidden>Ov</span>
          <VisuallyHidden>Over</VisuallyHidden> {over.over}
        </h3>
        <p className="tnum mt-1 text-2xs text-muted sm:text-sm">
          {score.runs}-{score.wickets}
        </p>
      </div>
      <div className="min-w-0 border-x border-dashed border-line px-3 py-3 sm:px-5">
        <p className="text-sm text-ink-2 sm:text-base">
          {balls[0]!.bowler} to {batters.join(' & ')}
        </p>
        <ol aria-label={`Balls of over ${over.over}`} className="mt-2 flex flex-wrap gap-1.5 sm:gap-2">
          {balls.map((b) => (
            <li key={b.seq}>
              <BallChip ball={b} square />
            </li>
          ))}
        </ol>
      </div>
      <p className="tnum grid place-content-center text-center text-base font-semibold text-ink sm:text-lg">
        {over.runs}
        <VisuallyHidden> run{over.runs === 1 ? '' : 's'}</VisuallyHidden>
        {!over.complete && <span className="text-2xs font-normal text-muted">so far</span>}
      </p>
    </div>
  );
}

import { RefreshCw } from 'lucide-react';
import type { Ball, InningsScorecard, MatchSummary, ScoreSnapshot } from '@krikbuzz/shared';
import { requiredRunRate } from '@krikbuzz/shared';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Chip } from '../../components/ui/Chip';
import { LiveDot } from '../../components/ui/LiveDot';
import { Skeleton, SkeletonGroup } from '../../components/ui/Skeleton';
import { useCurrentOver, useLiveMatch } from '../../hooks/useLiveMatch';
import { useMatch, useScorecard } from '../../hooks/queries';
import { useNow } from '../../hooks/useNow';
import { errorMessage } from '../../lib/api';
import { timeAgo } from '../../lib/cricket';
import { BallChip } from './BallChip';

const ordinal = (n: number) => (n === 1 ? '1st' : n === 2 ? '2nd' : `${n}th`);
const code = (team: string) => team.replace(/[^A-Za-z ]/g, '').slice(0, 3).toUpperCase();

function TeamMark({ team, active }: { team: string; active: boolean }) {
  return (
    <span aria-hidden className={`grid size-10 shrink-0 place-items-center rounded-full text-2xs font-bold tracking-wide sm:size-12 ${active ? 'bg-ink text-white' : 'bg-subtle text-ink-2'}`}>
      {code(team)}
    </span>
  );
}

/** `compact` (sections other than Live): on small screens only the score line, so the section stays above the fold. */
export function ScoreHero({ matchId, compact = false }: { matchId: string; compact?: boolean }) {
  const match = useMatch(matchId);
  const live = useLiveMatch(matchId);
  const card = useScorecard(matchId);
  const { latest, thisOver } = useCurrentOver(live.balls);
  const now = useNow(5000);

  if (match.isPending && !latest) {
    return (
      <Card className="p-5">
        <SkeletonGroup label="Loading the scoreboard" className="space-y-4">
          <Skeleton className="h-5 w-40" />
          <div className="flex items-center gap-3">
            <Skeleton className="size-12 rounded-full" />
            <Skeleton className="h-11 w-44" />
          </div>
          <Skeleton className="h-4 w-64 max-w-full" />
          <div className="flex gap-1.5">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="size-8 rounded-full" />
            ))}
          </div>
        </SkeletonGroup>
      </Card>
    );
  }
  if (match.isError && !latest) {
    return (
      <Alert tone="danger" action={<Button size="sm" variant="secondary" onClick={() => void match.refetch()}><RefreshCw aria-hidden className="size-4" />Retry</Button>}>
        Couldn't load the match. {errorMessage(match.error)}
      </Alert>
    );
  }
  const m = match.data as MatchSummary | undefined;
  // The newest ball carries the authoritative score; the summary covers the moment before any ball.
  const score: ScoreSnapshot | undefined = latest?.score ?? m?.score;
  const battingTeam = latest?.battingTeam ?? m?.battingTeam ?? '';
  const bowlingTeam = latest?.bowlingTeam ?? m?.bowlingTeam ?? '';
  const innings = latest?.innings ?? m?.innings ?? 1;
  const cycle = latest?.cycle ?? m?.cycle ?? 0;
  const matchOvers = m?.matchOvers ?? 20;
  if (!score) return null;

  const cardInnings = card.data?.cycle === cycle ? card.data.innings : [];
  const current = cardInnings.find((i) => i.innings === innings);
  const first = innings === 2 ? cardInnings.find((i) => i.innings === 1) : undefined;
  const ballsLeft = matchOvers * 6 - score.legalBalls;
  const need = score.target !== null ? Math.max(0, score.target - score.runs) : null;
  const rrr = score.target !== null ? requiredRunRate(score.target, score.runs, ballsLeft) : null;
  const inningsDone = score.wickets >= 10 || ballsLeft <= 0 || (need !== null && need === 0);

  return (
    <Card as="section" aria-labelledby="scoreboard-title" className="overflow-hidden rounded-lg">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-6">
        <Chip tone="accent">
          <LiveDot /> LIVE
        </Chip>
        <h1 id="scoreboard-title" className="min-w-0 truncate text-sm font-medium text-ink-2">
          {m?.name ?? `${battingTeam} vs ${bowlingTeam}`}
        </h1>
        <span className="text-sm whitespace-nowrap text-muted">
          Game {cycle} · {ordinal(innings)} innings
        </span>
        {latest && (
          <span className="ml-auto text-2xs text-muted">
            Updated <time dateTime={latest.timestamp}>{timeAgo(latest.timestamp, now)}</time>
          </span>
        )}
      </div>

      <div className="grid gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:gap-8">
        <div className="min-w-0 space-y-4">
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <TeamMark team={battingTeam} active />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-ink-2" title={battingTeam}>
                {battingTeam} <span className="text-muted">batting</span>
              </p>
              <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span key={`${score.runs}-${score.wickets}`} className="tnum animate-enter text-[2.25rem] leading-none font-semibold tracking-[-0.03em] text-ink sm:text-score">
                  {score.runs}/{score.wickets}
                </span>
                <span className="tnum text-base text-ink-2">
                  {score.overs} <span className="text-muted">/ {matchOvers} ov</span>
                </span>
              </p>
            </div>
          </div>

          <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <Stat label="Run rate" value={score.runRate.toFixed(2)} />
            {score.target !== null && <Stat label="Target" value={String(score.target)} />}
            {rrr !== null && !inningsDone && <Stat label="Required rate" value={rrr.toFixed(2)} />}
            {need !== null && !inningsDone && <Stat label="To win" value={`${need} off ${ballsLeft}`} />}
          </dl>

          <div className={`min-w-0 items-center gap-3 border-t border-line pt-4 ${compact ? 'hidden lg:flex' : 'flex'}`}>
            <TeamMark team={bowlingTeam} active={false} />
            <p className="min-w-0 truncate text-sm text-ink-2" title={bowlingTeam}>
              {bowlingTeam}{' '}
              {first ? (
                <span className="tnum font-medium text-ink">
                  {first.score.runs}/{first.score.wickets} <span className="font-normal text-muted">({first.score.overs} ov)</span>
                </span>
              ) : (
                <span className="text-muted">yet to bat</span>
              )}
            </p>
          </div>
          {m?.lastResult && innings === 1 && score.legalBalls < 12 && <p className="text-2xs text-muted">Last game: {m.lastResult}</p>}
        </div>

        <div className={compact ? 'hidden lg:block' : undefined}>
          <Crease current={current} latest={latest} thisOver={thisOver} />
        </div>
      </div>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-2xs font-medium tracking-wide text-muted uppercase">{label}</dt>
      <dd className="tnum font-semibold text-ink">{value}</dd>
    </div>
  );
}

function Crease({ current, latest, thisOver }: { current: InningsScorecard | undefined; latest: Ball | null; thisOver: Ball[] }) {
  const atCrease = current?.batting.filter((b) => b.atCrease) ?? [];
  const bowler = current?.bowling.find((b) => b.current);
  return (
    <div className="min-w-0 rounded-md bg-subtle/70 p-4">
      <h2 className="text-2xs font-semibold tracking-wide text-muted uppercase">At the crease</h2>
      {atCrease.length > 0 ? (
        <ul className="mt-2 space-y-1.5">
          {atCrease
            .sort((a, b) => Number(b.onStrike) - Number(a.onStrike))
            .map((b) => (
              <li key={b.name} className="flex min-w-0 items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate text-ink" title={b.name}>
                  {b.name}
                  {b.onStrike && (
                    <span className="ml-1 text-accent" aria-label="on strike">
                      *
                    </span>
                  )}
                </span>
                <span className="tnum shrink-0 text-ink-2">
                  <span className="font-semibold text-ink">{b.runs}</span> ({b.balls})
                </span>
              </li>
            ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-muted">{latest ? 'Innings break — next innings starts with the next ball.' : 'Waiting for the first ball.'}</p>
      )}
      {bowler && (
        <p className="mt-3 flex min-w-0 items-baseline justify-between gap-3 border-t border-line pt-3 text-sm">
          <span className="min-w-0 truncate text-ink" title={bowler.name}>
            <span className="text-muted">Bowling </span>
            {bowler.name}
          </span>
          <span className="tnum shrink-0 text-ink-2" aria-label={`${bowler.overs} overs, ${bowler.runs} runs, ${bowler.wickets} wickets`}>
            {bowler.overs}-{bowler.runs}-<span className="font-semibold text-ink">{bowler.wickets}</span>
          </span>
        </p>
      )}
      {thisOver.length > 0 && (
        <div className="mt-3 border-t border-line pt-3">
          <h3 className="text-2xs font-semibold tracking-wide text-muted uppercase">Over {thisOver[0]!.over}</h3>
          <ol className="mt-2 flex flex-wrap gap-1.5" aria-label={`Deliveries in over ${thisOver[0]!.over}`}>
            {thisOver.map((b) => (
              <li key={b.seq}>
                <BallChip ball={b} />
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

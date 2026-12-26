import { RefreshCw, WifiOff } from 'lucide-react';
import type { Ball, InningsScorecard, MatchSummary, ScoreSnapshot } from '@krikbuzz/shared';
import { requiredRunRate } from '@krikbuzz/shared';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Chip } from '../../components/ui/Chip';
import { LiveDot } from '../../components/ui/LiveDot';
import { Skeleton, SkeletonGroup } from '../../components/ui/Skeleton';
import { VisuallyHidden } from '../../components/ui/VisuallyHidden';
import { useCurrentOver, useLiveMatch } from '../../hooks/useLiveMatch';
import { useMatch, useScorecard } from '../../hooks/queries';
import { useNow } from '../../hooks/useNow';
import { errorMessage } from '../../lib/api';
import { messageTime, timeAgo } from '../../lib/cricket';
import type { ConnectionStatus } from '../../stores/live-match';
import { BallChip } from './BallChip';

const ordinal = (n: number) => (n === 1 ? '1st' : n === 2 ? '2nd' : `${n}th`);
export const teamCode = (team: string) => team.replace(/[^A-Za-z ]/g, '').slice(0, 3).toUpperCase();

function TeamMark({ team, active, small = false }: { team: string; active: boolean; small?: boolean }) {
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full text-2xs font-bold tracking-wide ${small ? 'size-9' : 'size-10 sm:size-12'} ${active ? 'bg-ink text-white' : 'bg-subtle text-ink-2'}`}
    >
      {teamCode(team)}
    </span>
  );
}

/** LIVE only when the socket is live and fresh; otherwise say what is really happening. */
function StatusChip({ status, stale }: { status: ConnectionStatus; stale: boolean }) {
  if (status === 'live' && !stale)
    return (
      <Chip tone="accent">
        <LiveDot /> LIVE
      </Chip>
    );
  if (status === 'connecting') return <Chip>CONNECTING</Chip>;
  if (status === 'offline')
    return (
      <Chip tone="danger">
        <WifiOff aria-hidden className="size-3" /> OFFLINE
      </Chip>
    );
  return <Chip tone="warning">RECONNECTING</Chip>;
}

interface Derived {
  m: MatchSummary | undefined;
  latest: Ball | null;
  thisOver: Ball[];
  score: ScoreSnapshot;
  battingTeam: string;
  bowlingTeam: string;
  innings: number;
  cycle: number;
  matchOvers: number;
  current: InningsScorecard | undefined;
  first: InningsScorecard | undefined;
  status: ConnectionStatus;
  stale: boolean;
}

function useScoreData(matchId: string) {
  const match = useMatch(matchId);
  const live = useLiveMatch(matchId);
  const card = useScorecard(matchId);
  const { latest, thisOver } = useCurrentOver(live.balls);
  const now = useNow(5000);
  const m = match.data;
  // The newest ball carries the authoritative score; the summary covers the moment before any ball.
  // Opened without a connection: the saved scorecard is refreshed on every ball, so it is newer than the saved summary.
  const saved = !latest && card.data?.savedAt ? card.data.innings.at(-1) : undefined;
  const score = latest?.score ?? saved?.score ?? m?.score;
  const innings = latest?.innings ?? saved?.innings ?? m?.innings ?? 1;
  const cycle = latest?.cycle ?? (saved ? card.data?.cycle : m?.cycle) ?? 0;
  const cardInnings = card.data?.cycle === cycle ? card.data.innings : [];
  const interval = m?.ballIntervalMs ?? 2500;
  const stale = live.lastEventAt !== null && now - live.lastEventAt > interval * 4;
  const d: Derived | null = score
    ? {
        m,
        latest,
        thisOver,
        score,
        battingTeam: latest?.battingTeam ?? saved?.battingTeam ?? m?.battingTeam ?? '',
        bowlingTeam: latest?.bowlingTeam ?? saved?.bowlingTeam ?? m?.bowlingTeam ?? '',
        innings,
        cycle,
        matchOvers: m?.matchOvers ?? 20,
        current: cardInnings.find((i) => i.innings === innings),
        first: innings === 2 ? cardInnings.find((i) => i.innings === 1) : undefined,
        status: live.status,
        stale,
      }
    : null;
  const savedAt = latest ? null : (card.data?.savedAt ?? m?.savedAt ?? null);
  return { match, live, d, now, savedAt };
}

const matchName = (d: Derived) => d.m?.name ?? `${d.battingTeam} vs ${d.bowlingTeam}`;

function chaseState(d: Derived) {
  const { score, matchOvers } = d;
  const ballsLeft = matchOvers * 6 - score.legalBalls;
  const need = score.target !== null ? Math.max(0, score.target - score.runs) : null;
  const rrr = score.target !== null ? requiredRunRate(score.target, score.runs, ballsLeft) : null;
  const inningsDone = score.wickets >= 10 || ballsLeft <= 0 || need === 0;
  return { ballsLeft, need, rrr, inningsDone };
}

export function ScoreHero({ matchId, compact = false }: { matchId: string; compact?: boolean }) {
  const { match, live, d, now, savedAt } = useScoreData(matchId);

  if (!d) {
    if (match.isError) {
      return (
        <Alert tone="danger" action={<Button size="sm" variant="secondary" onClick={() => void match.refetch()}><RefreshCw aria-hidden className="size-4" />Retry</Button>}>
          Couldn't load the match. {errorMessage(match.error)}
        </Alert>
      );
    }
    return <HeroSkeleton />;
  }

  // First connection is not a "lost" connection: the banner is for reconnecting, offline or silent sockets.
  const disconnected = live.status === 'reconnecting' || live.status === 'offline' || (live.status === 'live' && d.stale);
  return (
    <div className="space-y-3">
      {compact && <CompactScore d={d} />}
      <div className={compact ? 'hidden lg:block' : undefined}>
        <FullScore d={d} now={now} />
      </div>
      {savedAt && !live.loaded && (
        <Alert tone="warning">
          No connection — this is the score and scorecard saved on this device ({messageTime(savedAt)}). Live updates resume by themselves.
        </Alert>
      )}
      {disconnected && live.loaded && (
        <Alert tone="warning">
          Connection lost — showing the score as of over {d.score.overs}. Reconnecting automatically; missed balls will appear in order.
        </Alert>
      )}
    </div>
  );
}

/** One row (≈ 72 px) for sections other than Live below lg, so the section itself starts above the fold. */
function CompactScore({ d }: { d: Derived }) {
  const { need, ballsLeft, inningsDone } = chaseState(d);
  return (
    <Card as="section" aria-label="Score" className="flex items-center gap-3 px-4 py-3 lg:hidden">
      {/* FullScore holds the visible heading, but it is hidden at this width. */}
      <h1 className="sr-only">{matchName(d)}</h1>
      <TeamMark team={d.battingTeam} active small />
      <div className="min-w-0 flex-1">
        <p className="flex items-baseline gap-2">
          <span className="tnum text-xl font-semibold tracking-[-0.02em] text-ink">
            {d.score.runs}/{d.score.wickets}
          </span>
          <span className="tnum text-sm text-ink-2">{d.score.overs} ov</span>
        </p>
        <p className="truncate text-2xs text-muted">
          {need !== null && !inningsDone ? `Need ${need} off ${ballsLeft}` : `Run rate ${d.score.runRate.toFixed(2)}`} · {d.battingTeam}
        </p>
      </div>
      <StatusChip status={d.status} stale={d.stale} />
    </Card>
  );
}

function FullScore({ d, now }: { d: Derived; now: number }) {
  const { score, matchOvers, latest, m } = d;
  const { ballsLeft, need, rrr, inningsDone } = chaseState(d);
  const firstTotal = d.first ? `${d.first.score.runs}/${d.first.score.wickets}` : score.target !== null ? String(score.target - 1) : null;
  const result = d.innings === 2 && inningsDone && score.target !== null ? (score.runs >= score.target ? `${d.battingTeam} won` : score.runs === score.target - 1 ? 'Match tied' : `${d.bowlingTeam} won`) : null;

  return (
    <Card as="section" aria-labelledby="scoreboard-title" className="overflow-hidden rounded-lg">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line px-4 py-3 sm:px-6">
        <StatusChip status={d.status} stale={d.stale} />
        <h1 id="scoreboard-title" className="min-w-0 truncate text-sm font-medium text-ink-2">
          {matchName(d)}
        </h1>
        <span className="text-sm whitespace-nowrap text-muted">
          Game {d.cycle} · {ordinal(d.innings)} innings
        </span>
        {latest && (
          <span className="ml-auto text-2xs whitespace-nowrap text-muted">
            Updated <time dateTime={latest.timestamp}>{timeAgo(latest.timestamp, now)}</time>
          </span>
        )}
      </div>

      {/* minmax(0, …) on every track: long names truncate instead of pushing the crease panel out. */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:gap-8">
        <div className="min-w-0 space-y-4">
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <TeamMark team={d.battingTeam} active />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-ink-2" title={d.battingTeam}>
                {d.battingTeam} <span className="text-muted">batting</span>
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

          <dl className="flex min-h-11 flex-wrap gap-x-6 gap-y-2 text-sm">
            <Stat label="Run rate" value={score.runRate.toFixed(2)} />
            {score.target !== null && <Stat label="Target" value={String(score.target)} />}
            {rrr !== null && !inningsDone && <Stat label="Required rate" value={rrr.toFixed(2)} />}
            {need !== null && !inningsDone && <Stat label="To win" value={`${need} off ${ballsLeft}`} />}
          </dl>

          <div className="flex min-w-0 items-center gap-3 border-t border-line pt-4">
            <TeamMark team={d.bowlingTeam} active={false} />
            <p className="min-w-0 truncate text-sm text-ink-2" title={d.bowlingTeam}>
              {d.bowlingTeam}{' '}
              {firstTotal ? (
                <span className="tnum font-medium text-ink">
                  {firstTotal}
                  {d.first && <span className="font-normal text-muted"> ({d.first.score.overs} ov)</span>}
                </span>
              ) : (
                <span className="text-muted">yet to bat</span>
              )}
            </p>
          </div>
          {result && <p className="text-sm font-medium text-accent-strong">{result}. Next game starts with the next ball.</p>}
          {!result && m?.lastResult && d.innings === 1 && score.legalBalls < 12 && <p className="text-sm text-ink-2">Last game: <span className="font-medium text-ink">{m.lastResult}</span></p>}
        </div>

        <Crease d={d} />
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

function Crease({ d }: { d: Derived }) {
  const { current, latest, thisOver } = d;
  const atCrease = current?.batting.filter((b) => b.atCrease) ?? [];
  // The first ball of an innings arrives before the scorecard has any players: until then the ball's own names are shown.
  const firstBall = latest && !current?.batting.length && !chaseState(d).inningsDone ? latest : undefined;
  // Between overs no one is "bowling": keep the row (no layout jump) and show who bowled the last over.
  const bowlingNow = current?.bowling.find((b) => b.current);
  const bowler = bowlingNow ?? (latest && current ? current.bowling.find((b) => b.name === latest.bowler) : undefined);
  return (
    <div className="min-w-0 rounded-md bg-subtle/70 p-4">
      <h2 className="text-2xs font-semibold tracking-wide text-muted uppercase">At the crease</h2>
      {atCrease.length > 0 ? (
        <ul className="mt-2 space-y-1.5">
          {[...atCrease]
            .sort((a, b) => Number(b.onStrike) - Number(a.onStrike))
            .map((b) => (
              <li key={b.name} className="flex min-w-0 items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate text-ink" title={b.name}>
                  {b.name}
                  {b.onStrike && (
                    <>
                      <span aria-hidden className="ml-1 text-accent">
                        *
                      </span>
                      <VisuallyHidden>, on strike</VisuallyHidden>
                    </>
                  )}
                </span>
                <span className="tnum shrink-0 text-ink-2">
                  <span className="font-semibold text-ink">{b.runs}</span> ({b.balls})
                </span>
              </li>
            ))}
        </ul>
      ) : firstBall ? (
        <ul className="mt-2 space-y-1.5 text-sm text-ink">
          {[firstBall.batter, firstBall.nonStriker]
            .filter((name) => name !== firstBall.wicket?.playerOut)
            .map((name) => (
              <li key={name} className="truncate">
                {name}
              </li>
            ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-muted">{latest ? 'Between innings — play resumes with the next ball.' : 'Waiting for the first ball.'}</p>
      )}
      <p className="mt-3 flex min-h-6 min-w-0 items-baseline justify-between gap-3 border-t border-line pt-3 text-sm">
        {bowler ? (
          <>
            <span className="min-w-0 truncate text-ink" title={bowler.name}>
              <span className="text-muted">{bowlingNow ? 'Bowling ' : 'Last over '}</span>
              {bowler.name}
            </span>
            <span className="tnum shrink-0 text-ink-2">
              <span aria-hidden>
                {bowler.overs}-{bowler.runs}-<span className="font-semibold text-ink">{bowler.wickets}</span>
              </span>
              <VisuallyHidden>{`${bowler.overs} overs, ${bowler.runs} runs, ${bowler.wickets} wickets`}</VisuallyHidden>
            </span>
          </>
        ) : firstBall ? (
          <span className="min-w-0 truncate text-ink">
            <span className="text-muted">Bowling </span>
            {firstBall.bowler}
          </span>
        ) : (
          <span className="text-muted">Bowler appears with the first ball</span>
        )}
      </p>
      <div className="mt-3 min-h-[4.25rem] border-t border-line pt-3">
        {thisOver.length > 0 ? (
          <>
            <h3 className="text-2xs font-semibold tracking-wide text-muted uppercase">Over {thisOver[0]!.over}</h3>
            <ol className="mt-2 flex flex-wrap gap-1.5" aria-label={`Deliveries in over ${thisOver[0]!.over}`}>
              {thisOver.map((b) => (
                <li key={b.seq}>
                  <BallChip ball={b} />
                </li>
              ))}
            </ol>
          </>
        ) : (
          <p className="text-2xs text-muted">This over's deliveries appear here.</p>
        )}
      </div>
    </div>
  );
}

/** Mirrors the loaded layout (two columns from lg, stats row, opponent row) so loading does not shift. */
function HeroSkeleton() {
  return (
    <Card className="overflow-hidden rounded-lg">
      <SkeletonGroup label="Loading the scoreboard">
        <div className="flex items-center gap-2 border-b border-line px-4 py-3 sm:px-6">
          <Skeleton className="h-6 w-14 rounded-full" />
          <Skeleton className="h-4 w-56 max-w-full" />
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:gap-8">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <Skeleton className="size-12 rounded-full" />
              <div className="space-y-2">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-10 w-44" />
              </div>
            </div>
            <Skeleton className="h-11 w-64 max-w-full" />
            <div className="flex items-center gap-3 border-t border-line pt-4">
              <Skeleton className="size-12 rounded-full" />
              <Skeleton className="h-4 w-48" />
            </div>
          </div>
          <Skeleton className="h-52 w-full rounded-md" />
        </div>
      </SkeletonGroup>
    </Card>
  );
}

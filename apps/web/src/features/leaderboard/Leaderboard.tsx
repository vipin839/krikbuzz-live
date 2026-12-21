import { RefreshCw, Trophy } from 'lucide-react';
import type { LeaderboardEntry } from '@krikbuzz/shared';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Skeleton, SkeletonGroup } from '../../components/ui/Skeleton';
import { useLeaderboard } from '../../hooks/queries';
import { errorMessage } from '../../lib/api';
import { cn } from '../../lib/cn';
import { useAuth } from '../../stores/auth';

export function Leaderboard({ matchId, limit }: { matchId: string; limit?: number }) {
  const q = useLeaderboard(matchId);
  const { user } = useAuth();
  const rows = q.data?.leaderboard ?? [];
  const shown = limit ? rows.slice(0, limit) : rows;
  const me = q.data?.me;
  const meShown = me && shown.some((r) => r.userId === me.userId);

  return (
    <Card aria-labelledby="lb-title">
      <CardHeader id="lb-title" title="Leaderboard" muted="· all games" />
      {q.isPending ? (
        <SkeletonGroup label="Loading leaderboard" className="space-y-2 px-4 pb-4 sm:px-5">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </SkeletonGroup>
      ) : q.isError ? (
        <div className="px-4 pb-4 sm:px-5">
          <Alert tone="danger" action={<Button size="sm" variant="secondary" onClick={() => void q.refetch()}><RefreshCw aria-hidden className="size-4" />Retry</Button>}>
            {errorMessage(q.error)}
          </Alert>
        </div>
      ) : rows.length === 0 ? (
        <EmptyState icon={Trophy} title="No points yet">
          Points appear after the first predicted over ends.
        </EmptyState>
      ) : (
        // Fixed layout: rank and number columns get fixed widths, the name gets everything else.
        <table className="w-full table-fixed border-collapse text-sm">
          <caption className="sr-only">Fans ranked by prediction points; exact means the right range was picked</caption>
          <thead className="border-y border-line bg-subtle/60">
            <tr className="text-2xs font-semibold tracking-wide text-muted uppercase">
              <th scope="col" className="w-11 py-2 pl-4 text-left sm:w-12 sm:pl-5">#</th>
              <th scope="col" className="py-2 text-left">Fan</th>
              <th scope="col" className="w-16 py-2 pr-2 text-right sm:w-20">Exact</th>
              <th scope="col" className="w-14 py-2 pr-4 text-right sm:w-16 sm:pr-5">Pts</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {shown.map((r) => (
              <Row key={r.userId} r={r} isMe={r.userId === user?.id} />
            ))}
            {me && !meShown && (
              <>
                <tr aria-hidden>
                  <td colSpan={4} className="py-1 text-center text-2xs text-muted">⋯</td>
                </tr>
                <Row r={me} isMe />
              </>
            )}
          </tbody>
        </table>
      )}
      {user && !q.isPending && !me && rows.length > 0 && <p className="px-4 py-3 text-2xs text-muted sm:px-5">You're not on the board yet — make a prediction.</p>}
    </Card>
  );
}

function Row({ r, isMe }: { r: LeaderboardEntry; isMe: boolean }) {
  return (
    <tr className={cn(isMe && 'bg-accent-soft/50')} aria-current={isMe ? 'true' : undefined}>
      <td className="tnum py-2.5 pl-4 font-semibold text-ink-2 sm:pl-5">{r.rank}</td>
      <th scope="row" className="max-w-0 py-2.5 text-left font-medium text-ink">
        <span className="block truncate" title={r.name}>
          {r.name}
          {isMe && <span className="font-normal text-accent-strong"> · you</span>}
        </span>
      </th>
      <td className="tnum py-2.5 pr-2 text-right text-ink-2">
        {r.correct}/{r.predictions}
      </td>
      <td className="tnum py-2.5 pr-4 text-right font-semibold text-ink sm:pr-5">{r.points}</td>
    </tr>
  );
}

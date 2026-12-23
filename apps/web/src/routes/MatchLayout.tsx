import { Outlet, useMatch as useRouteMatch, useParams } from 'react-router-dom';
import { useLiveConnection, useMatchMissing } from '../hooks/useLiveMatch';
import { LiveAnnouncer } from '../features/scoreboard/LiveAnnouncer';
import { ScoreHero } from '../features/scoreboard/ScoreHero';
import { NotFound } from './NotFound';

/** Every match route: one socket for the match, the scoreboard on top, the section below. */
export function MatchLayout() {
  const { matchId = 'demo' } = useParams();
  useLiveConnection(matchId);
  const onLive = Boolean(useRouteMatch('/match/:matchId'));
  if (useMatchMissing(matchId)) return <NotFound what="match" />;
  return (
    <div className="space-y-4 sm:space-y-6">
      <ScoreHero matchId={matchId} compact={!onLive} />
      <LiveAnnouncer matchId={matchId} />
      <Outlet />
    </div>
  );
}

export function useMatchId(): string {
  return useParams().matchId ?? 'demo';
}

import { formatOvers, runRate, type Ball, type CommentarySource, type DismissalType, type ExtraType } from '@krikbuzz/shared';
import type { balls } from '../../database/schema.js';

type BallRow = typeof balls.$inferSelect;

/** Database row -> wire format. The same shape is used by REST replay and WebSocket messages. */
export function toBallDto(r: BallRow): Ball {
  return {
    seq: r.seq,
    matchId: r.matchId,
    cycle: r.cycleNumber,
    innings: r.inningsNumber,
    battingTeam: r.battingTeam,
    bowlingTeam: r.bowlingTeam,
    over: r.overNumber,
    ballInOver: r.ballInOver,
    deliveryInOver: r.deliveryInOver,
    batter: r.batter,
    nonStriker: r.nonStriker,
    bowler: r.bowler,
    batterRuns: r.batterRuns,
    extras: r.extraRuns,
    extraType: (r.extraType as ExtraType | null) ?? null,
    runs: r.totalRuns,
    isLegal: r.isLegal,
    wicket: r.wicketKind
      ? { kind: r.wicketKind as DismissalType, playerOut: r.playerOut ?? '', fielder: r.fielder ?? null }
      : null,
    score: {
      runs: r.scoreRuns,
      wickets: r.scoreWickets,
      legalBalls: r.scoreLegalBalls,
      overs: formatOvers(r.scoreLegalBalls),
      runRate: runRate(r.scoreRuns, r.scoreLegalBalls),
      target: r.target ?? null,
    },
    commentary: r.commentary ?? null,
    commentaryStatus: r.commentaryStatus === 'pending' ? 'pending' : 'ready',
    commentarySource: (r.commentarySource as CommentarySource | null) ?? null,
    timestamp: r.createdAt.toISOString(),
  };
}

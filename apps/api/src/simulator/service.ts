/**
 * Persists the simulator. One call to `bowlNext` = one database transaction that:
 *   locks the match row -> loads saved state -> bowls with the pure engine -> allocates seq ->
 *   inserts the ball, updates over/innings/cycle rows -> writes outbox events -> saves state.
 * The automatic timer and the admin endpoint both call this one function, and the row lock
 * serialises them, so two callers can never produce the same seq or a diverging state.
 */
import { and, eq, gt, sql } from 'drizzle-orm';
import type { Ball } from '@krikbuzz/shared';
import { bucketForRuns, formatOvers } from '@krikbuzz/shared';
import type { Db, Tx } from '../database/client.js';
import { balls, innings, matchCycles, matches, overs, predictions } from '../database/schema.js';
import { writeOutbox } from '../events/outbox.js';
import { phraseFor } from '../modules/ai/phrasebook.js';
import { toBallDto } from '../modules/matches/ball-dto.js';
import { notFound } from '../utils/errors.js';
import { bowl, newCycleState, startSecondInnings, teamsFor, type ForcedOutcome, type Rng, type SimState } from './engine.js';
import { TEAMS } from './teams.js';

export const DEMO_MATCH_ID = 'demo';

export interface StoredSimState {
  engine: SimState;
  cycleId: number;
  inningsId: number;
}

export interface BowlOutcome {
  ball: Ball;
  ballId: number;
  completedOverId: number | null;
  completedInningsId: number | null;
  matchCompleted: boolean;
}

export async function ensureDemoMatch(db: Db): Promise<void> {
  await db
    .insert(matches)
    .values({
      id: DEMO_MATCH_ID,
      name: `${TEAMS[0].name} vs ${TEAMS[1].name}`,
      homeTeam: TEAMS[0].name,
      awayTeam: TEAMS[1].name,
      status: 'live',
    })
    .onConflictDoNothing();
}

async function startCycle(tx: Tx, matchId: string, cycleNumber: number, matchOvers: number): Promise<StoredSimState> {
  const engine = newCycleState(cycleNumber, matchOvers);
  const [cycle] = await tx.insert(matchCycles).values({ matchId, cycleNumber }).returning({ id: matchCycles.id });
  const { bat, bowl: bowlTeam } = teamsFor(engine);
  const [inn] = await tx
    .insert(innings)
    .values({ matchId, cycleId: cycle!.id, inningsNumber: 1, battingTeam: bat.name, bowlingTeam: bowlTeam.name })
    .returning({ id: innings.id });
  await tx.update(matches).set({ currentCycleId: cycle!.id }).where(eq(matches.id, matchId));
  return { engine, cycleId: cycle!.id, inningsId: inn!.id };
}

async function startSecond(tx: Tx, matchId: string, prev: StoredSimState): Promise<StoredSimState> {
  const engine = startSecondInnings(prev.engine);
  const { bat, bowl: bowlTeam } = teamsFor(engine);
  const [inn] = await tx
    .insert(innings)
    .values({
      matchId,
      cycleId: prev.cycleId,
      inningsNumber: 2,
      battingTeam: bat.name,
      bowlingTeam: bowlTeam.name,
      target: engine.target,
    })
    .returning({ id: innings.id });
  return { engine, cycleId: prev.cycleId, inningsId: inn!.id };
}

export class SimulatorService {
  constructor(
    private db: Db,
    private opts: { matchOvers: number; rng?: Rng },
  ) {}

  async bowlNext(matchId: string, forced?: ForcedOutcome): Promise<BowlOutcome> {
    const rng = this.opts.rng ?? Math.random;
    return this.db.transaction(async (tx) => {
      // Row lock: serialises every writer of this match (timer, admin endpoint, prediction checks).
      const [match] = await tx.select().from(matches).where(eq(matches.id, matchId)).for('update');
      if (!match) throw notFound(`match ${matchId} not found`);

      let st = match.simState as StoredSimState | null;
      if (!st || st.engine.phase === 'match_complete') {
        st = await startCycle(tx, matchId, (st?.engine.cycleNumber ?? 0) + 1, this.opts.matchOvers);
      } else if (st.engine.phase === 'innings_complete') {
        st = await startSecond(tx, matchId, st);
      }

      const res = bowl(st.engine, rng, forced);
      const d = res.delivery;
      const seq = match.lastSeq + 1;

      if (res.overStarted) {
        await tx.insert(overs).values({
          matchId,
          cycleId: st.cycleId,
          inningsId: st.inningsId,
          inningsNumber: d.inningsNumber,
          overNumber: d.overNumber,
          bowler: d.bowler,
          runs: d.totalRuns,
          legalBalls: d.isLegal ? 1 : 0,
        });
      } else {
        await tx
          .update(overs)
          .set({ runs: sql`${overs.runs} + ${d.totalRuns}`, legalBalls: sql`${overs.legalBalls} + ${d.isLegal ? 1 : 0}` })
          .where(and(eq(overs.inningsId, st.inningsId), eq(overs.overNumber, d.overNumber)));
      }

      const [row] = await tx
        .insert(balls)
        .values({
          // Every ball leaves with a line. A live AI line, when there is one, replaces it a few seconds later.
          commentary: phraseFor({ ...d, seq, extras: d.extraRuns }),
          commentarySource: 'template',
          matchId,
          seq,
          cycleId: st.cycleId,
          cycleNumber: st.engine.cycleNumber,
          inningsId: st.inningsId,
          inningsNumber: d.inningsNumber,
          battingTeam: d.battingTeam,
          bowlingTeam: d.bowlingTeam,
          overNumber: d.overNumber,
          ballInOver: d.ballInOver,
          deliveryInOver: d.deliveryInOver,
          batter: d.batter,
          nonStriker: d.nonStriker,
          bowler: d.bowler,
          batterRuns: d.batterRuns,
          extraRuns: d.extraRuns,
          extraType: d.extraType,
          totalRuns: d.totalRuns,
          isLegal: d.isLegal,
          wicketKind: d.wicket?.kind ?? null,
          playerOut: d.wicket?.playerOut ?? null,
          fielder: d.wicket?.fielder ?? null,
          scoreRuns: d.scoreRuns,
          scoreWickets: d.scoreWickets,
          scoreLegalBalls: d.scoreLegalBalls,
          target: d.target,
        })
        .returning();

      const s = res.state;
      await tx
        .update(innings)
        .set({ runs: s.runs, wickets: s.wickets, legalBalls: s.legalBalls, extras: s.extras })
        .where(eq(innings.id, st.inningsId));

      let completedOverId: number | null = null;
      if (res.overCompleted) {
        const [o] = await tx
          .update(overs)
          .set({
            status: 'completed',
            bucket: bucketForRuns(res.overCompleted.runs),
            truncated: res.overCompleted.truncated,
            completedAt: new Date(),
          })
          .where(and(eq(overs.inningsId, st.inningsId), eq(overs.overNumber, res.overCompleted.overNumber)))
          .returning({ id: overs.id });
        completedOverId = o!.id;
      }

      const ball = toBallDto(row!);
      await writeOutbox(tx, matchId, { type: 'ball', ...ball });

      let completedInningsId: number | null = null;
      if (res.inningsCompleted) {
        completedInningsId = st.inningsId;
        await tx.update(innings).set({ status: 'completed', completedAt: new Date() }).where(eq(innings.id, st.inningsId));
        // Overs that can no longer be bowled in this innings: their predictions are void, not lost.
        await tx
          .update(predictions)
          .set({ status: 'void', scoredAt: new Date() })
          .where(
            and(
              eq(predictions.cycleId, st.cycleId),
              eq(predictions.inningsNumber, d.inningsNumber),
              gt(predictions.overNumber, d.overNumber),
              eq(predictions.status, 'pending'),
            ),
          );
        if (res.matchCompleted) {
          await tx
            .update(matchCycles)
            .set({ status: 'completed', result: res.matchCompleted.result, completedAt: new Date() })
            .where(eq(matchCycles.id, st.cycleId));
        }
        await writeOutbox(tx, matchId, {
          type: 'innings_completed',
          matchId,
          cycle: s.cycleNumber,
          innings: d.inningsNumber,
          battingTeam: d.battingTeam,
          runs: s.runs,
          wickets: s.wickets,
          overs: formatOvers(s.legalBalls),
          result: res.matchCompleted?.result ?? null,
        });
      }

      let next: StoredSimState = { engine: s, cycleId: st.cycleId, inningsId: st.inningsId };
      if (res.matchCompleted) {
        // Open the next game now (no ball bowled yet), so its first over can be predicted during the
        // normal gap before the next delivery instead of being locked the moment it is created.
        next = await startCycle(tx, matchId, s.cycleNumber + 1, this.opts.matchOvers);
      }
      await tx
        .update(matches)
        .set({
          lastSeq: seq,
          simState: next,
          updatedAt: new Date(),
          ...(res.matchCompleted ? { lastResult: res.matchCompleted.result } : {}),
        })
        .where(eq(matches.id, matchId));

      return {
        ball,
        ballId: row!.id,
        completedOverId,
        completedInningsId,
        matchCompleted: Boolean(res.matchCompleted),
      };
    });
  }
}

/**
 * Retention: delete balls of games that finished more than `hours` ago, in batches.
 * Predictions, overs, innings and summaries are kept (the leaderboard spans all games); only the
 * ball-by-ball rows go, which bounds replay size for a match that runs forever.
 */
export async function pruneBalls(db: Db, hours: number): Promise<number> {
  let total = 0;
  for (;;) {
    const res = await db.execute(sql`
      delete from balls where id in (
        select b.id from balls b join match_cycles c on c.id = b.cycle_id
        where c.status = 'completed' and c.completed_at < now() - make_interval(hours => ${hours})
        limit 5000)`);
    const n = res.rowCount ?? 0;
    total += n;
    if (n < 5000) return total;
  }
}

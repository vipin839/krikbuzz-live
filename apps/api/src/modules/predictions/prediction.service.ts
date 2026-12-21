import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import type { Bucket, LeaderboardEntry, Prediction } from '@krikbuzz/shared';
import { BUCKETS, pointsFor } from '@krikbuzz/shared';
import type { Db } from '../../database/client.js';
import { matchCycles, matches, overs, predictions, users } from '../../database/schema.js';
import { writeOutbox } from '../../events/outbox.js';
import type { StoredSimState } from '../../simulator/service.js';
import { HttpError, conflict, isUniqueViolation, notFound } from '../../utils/errors.js';
import { isOverOpen } from '../matches/match.service.js';

type PredictionRow = typeof predictions.$inferSelect;

function toDto(p: PredictionRow, cycleNumber: number): Prediction {
  return {
    id: p.id,
    matchId: p.matchId,
    cycle: cycleNumber,
    innings: p.inningsNumber,
    over: p.overNumber,
    bucket: p.bucket as Bucket,
    status: p.status as Prediction['status'],
    actualRuns: p.actualRuns,
    actualBucket: (p.actualBucket as Bucket | null) ?? null,
    points: p.points,
    createdAt: p.createdAt.toISOString(),
  };
}

export class PredictionService {
  constructor(
    private db: Db,
    private opts: { matchOvers: number },
  ) {}

  /**
   * Lock check and insert happen in one transaction holding a SHARE lock on the match row.
   * The simulator needs an UPDATE lock on that row to bowl, so a ball cannot be committed between
   * "is this over still open?" and "insert the prediction". The unique index makes duplicates
   * impossible even under concurrent requests from the same fan.
   */
  async create(matchId: string, userId: string, input: { innings: number; over: number; bucket: Bucket }): Promise<Prediction> {
    if (input.over > this.opts.matchOvers) {
      throw new HttpError(422, 'INVALID_OVER', `An innings has ${this.opts.matchOvers} overs`);
    }
    return this.db.transaction(async (tx) => {
      const [m] = await tx.select().from(matches).where(eq(matches.id, matchId)).for('share');
      if (!m) throw notFound(`Match "${matchId}" not found`);
      const st = m.simState as StoredSimState | null;
      if (!st || !isOverOpen(st, input.innings, input.over)) {
        throw conflict('PREDICTION_LOCKED', `Predictions for innings ${input.innings}, over ${input.over} are locked: the over has started or the innings is over`);
      }
      try {
        const [row] = await tx
          .insert(predictions)
          .values({
            matchId,
            cycleId: st.cycleId,
            userId,
            inningsNumber: input.innings,
            overNumber: input.over,
            bucket: input.bucket,
          })
          .returning();
        return toDto(row!, st.engine.cycleNumber);
      } catch (err) {
        if (isUniqueViolation(err)) throw conflict('DUPLICATE_PREDICTION', 'You have already predicted this over');
        throw err;
      }
    });
  }

  /**
   * Score one completed over exactly once. The `scored_at IS NULL` guard on the UPDATE is the
   * claim: only one transaction can flip it, so retries or concurrent callers score nothing twice.
   * Returns the number of predictions scored, or null if the over was already scored.
   */
  async scoreOver(overId: number): Promise<number | null> {
    return this.db.transaction(async (tx) => {
      const [o] = await tx
        .update(overs)
        .set({ scoredAt: new Date() })
        .where(and(eq(overs.id, overId), eq(overs.status, 'completed'), isNull(overs.scoredAt)))
        .returning();
      if (!o || !o.bucket) return null;
      const actual = o.bucket as Bucket;
      const pointsCase = sql.join(
        BUCKETS.map((b) => sql`when ${b} then ${pointsFor(b, actual)}`),
        sql` `,
      );
      const scored = await tx
        .update(predictions)
        .set({
          status: 'scored',
          actualRuns: o.runs,
          actualBucket: actual,
          points: sql`case ${predictions.bucket} ${pointsCase} else 0 end`,
          scoredAt: new Date(),
        })
        .where(
          and(
            eq(predictions.cycleId, o.cycleId),
            eq(predictions.inningsNumber, o.inningsNumber),
            eq(predictions.overNumber, o.overNumber),
            eq(predictions.status, 'pending'),
          ),
        )
        .returning({ id: predictions.id });
      const [cycle] = await tx.select({ n: matchCycles.cycleNumber }).from(matchCycles).where(eq(matchCycles.id, o.cycleId));
      await writeOutbox(tx, o.matchId, {
        type: 'predictions_scored',
        matchId: o.matchId,
        result: { cycle: cycle?.n ?? 0, innings: o.inningsNumber, over: o.overNumber, runs: o.runs, bucket: actual, truncated: o.truncated },
        scoredCount: scored.length,
      });
      if (scored.length > 0) await writeOutbox(tx, o.matchId, { type: 'leaderboard_updated', matchId: o.matchId });
      return scored.length;
    });
  }

  /** Startup recovery: score any over that completed while we were down (crash after the ball commit). */
  async scoreBacklog(): Promise<number> {
    const pending = await this.db
      .select({ id: overs.id })
      .from(overs)
      .where(and(eq(overs.status, 'completed'), isNull(overs.scoredAt)))
      .orderBy(asc(overs.id));
    for (const o of pending) await this.scoreOver(o.id);
    return pending.length;
  }

  async mine(matchId: string, userId: string, limit = 20): Promise<Prediction[]> {
    const rows = await this.db
      .select({ p: predictions, cycle: matchCycles.cycleNumber })
      .from(predictions)
      .innerJoin(matchCycles, eq(matchCycles.id, predictions.cycleId))
      .where(and(eq(predictions.matchId, matchId), eq(predictions.userId, userId)))
      .orderBy(desc(predictions.createdAt))
      .limit(limit);
    return rows.map((r) => toDto(r.p, r.cycle));
  }

  /** One fan's leaderboard row (rank over everyone) without loading the whole board. */
  async rankOf(matchId: string, userId: string): Promise<LeaderboardEntry | null> {
    const { rows } = await this.db.execute<{ user_id: string; name: string; points: number; correct: number; predictions: number; rank: number }>(sql`
      with board as (
        select p.user_id, u.name,
               coalesce(sum(p.points), 0)::int as points,
               (count(*) filter (where p.points = 10))::int as correct,
               count(*)::int as predictions,
               min(p.created_at) as first
        from predictions p join users u on u.id = p.user_id
        where p.match_id = ${matchId}
        group by p.user_id, u.name
      ), ranked as (
        select *, rank() over (order by points desc, correct desc)::int as rank from board
      )
      select user_id, name, points, correct, predictions, rank from ranked where user_id = ${userId}`);
    const r = rows[0];
    return r ? { rank: r.rank, userId: r.user_id, name: r.name, points: r.points, correct: r.correct, predictions: r.predictions } : null;
  }

  /** Total points over every cycle of the match. Ties: more exact hits, then earlier first prediction. */
  async leaderboard(matchId: string, limit = 50): Promise<LeaderboardEntry[]> {
    const points = sql<number>`coalesce(sum(${predictions.points}), 0)::int`;
    const correct = sql<number>`(count(*) filter (where ${predictions.points} = 10))::int`;
    const rows = await this.db
      .select({
        userId: users.id,
        name: users.name,
        points,
        correct,
        predictions: sql<number>`count(*)::int`,
        first: sql<Date>`min(${predictions.createdAt})`,
      })
      .from(predictions)
      .innerJoin(users, eq(users.id, predictions.userId))
      .where(eq(predictions.matchId, matchId))
      .groupBy(users.id, users.name)
      .orderBy(desc(points), desc(correct), asc(sql`min(${predictions.createdAt})`))
      .limit(limit);
    // Standard competition ranking: equal points and hits share a rank.
    let rank = 0;
    return rows.map((r, i) => {
      const prev = rows[i - 1];
      if (!prev || prev.points !== r.points || prev.correct !== r.correct) rank = i + 1;
      return { rank, userId: r.userId, name: r.name, points: r.points, correct: r.correct, predictions: r.predictions };
    });
  }
}

import { and, asc, eq, gt } from 'drizzle-orm';
import type { Ball, MatchSummary, PredictionWindow, Scorecard } from '@krikbuzz/shared';
import { formatOvers, runRate } from '@krikbuzz/shared';
import type { Db } from '../../database/client.js';
import { balls, innings, matchCycles, matches } from '../../database/schema.js';
import { teamsFor } from '../../simulator/engine.js';
import type { StoredSimState } from '../../simulator/service.js';
import { notFound } from '../../utils/errors.js';
import { toBallDto } from './ball-dto.js';
import { buildInningsScorecard, type LiveCrease } from './scorecard.js';

type MatchRow = typeof matches.$inferSelect;

export const BALLS_PAGE = 500;

/** The one over fans are invited to predict right now (the UI shows this one). */
export function predictionWindow(st: StoredSimState | null): PredictionWindow | null {
  if (!st) return null;
  const e = st.engine;
  if (e.phase === 'match_complete') return null;
  if (e.phase === 'innings_complete') return { cycle: e.cycleNumber, innings: 2, over: 1, status: 'open' };
  const over = e.deliveryInOver === 0 ? e.overNumber : e.overNumber + 1;
  if (over > e.matchOvers) return e.inningsNumber === 1 ? { cycle: e.cycleNumber, innings: 2, over: 1, status: 'open' } : null;
  return { cycle: e.cycleNumber, innings: e.inningsNumber, over, status: 'open' };
}

/**
 * Has this over not started yet? An over is locked from the moment its first delivery is committed.
 * Called while holding a share lock on the match row, so the answer cannot change under us.
 */
export function isOverOpen(st: StoredSimState | null, inningsNumber: number, over: number): boolean {
  if (!st) return false;
  const e = st.engine;
  if (e.phase === 'match_complete') return false;
  if (inningsNumber < e.inningsNumber) return false;
  if (e.phase === 'innings_complete') return inningsNumber === 2;
  if (inningsNumber > e.inningsNumber) return true;
  if (over > e.overNumber) return true;
  return over === e.overNumber && e.deliveryInOver === 0;
}

export function creaseOf(st: StoredSimState | null): LiveCrease | null {
  if (!st || st.engine.phase !== 'in_play') return null;
  const { bat, bowl } = teamsFor(st.engine);
  const e = st.engine;
  return {
    striker: bat.players[e.striker] ?? null,
    nonStriker: bat.players[e.nonStriker] ?? null,
    bowler: e.currentBowler !== null ? (bowl.players[e.currentBowler] ?? null) : null,
  };
}

export class MatchService {
  /** Scorecards are rebuilt only when a new ball has been committed (cache keyed by lastSeq). */
  private scorecardCache = new Map<string, { seq: number; card: Scorecard }>();

  constructor(
    private db: Db,
    private opts: { ballIntervalMs: number; matchOvers: number },
  ) {}

  async getRow(matchId: string): Promise<MatchRow> {
    const [m] = await this.db.select().from(matches).where(eq(matches.id, matchId));
    if (!m) throw notFound(`Match "${matchId}" not found`);
    return m;
  }

  toSummary(m: MatchRow): MatchSummary {
    const st = m.simState as StoredSimState | null;
    const e = st?.engine;
    const teams = e ? teamsFor(e) : null;
    return {
      id: m.id,
      name: m.name,
      status: m.status === 'paused' ? 'paused' : 'live',
      teams: { home: m.homeTeam, away: m.awayTeam },
      cycle: e?.cycleNumber ?? 0,
      innings: e?.inningsNumber ?? 1,
      battingTeam: teams?.bat.name ?? m.homeTeam,
      bowlingTeam: teams?.bowl.name ?? m.awayTeam,
      score: {
        runs: e?.runs ?? 0,
        wickets: e?.wickets ?? 0,
        legalBalls: e?.legalBalls ?? 0,
        overs: formatOvers(e?.legalBalls ?? 0),
        runRate: runRate(e?.runs ?? 0, e?.legalBalls ?? 0),
        target: e?.target ?? null,
      },
      lastSeq: m.lastSeq,
      predictionWindow: predictionWindow(st),
      matchOvers: this.opts.matchOvers,
      ballIntervalMs: this.opts.ballIntervalMs,
      lastResult: m.lastResult ?? null,
    };
  }

  async list(): Promise<MatchSummary[]> {
    const rows = await this.db.select().from(matches).orderBy(asc(matches.createdAt));
    return rows.map((m) => this.toSummary(m));
  }

  async get(matchId: string): Promise<MatchSummary> {
    return this.toSummary(await this.getRow(matchId));
  }

  /** The balls after `since`, page by page: a day of history read at once would hold up the live match. */
  async *ballPages(matchId: string, since: number, limit: number): AsyncGenerator<Ball[]> {
    await this.getRow(matchId);
    let cursor = since;
    for (let left = limit; left > 0; ) {
      const size = Math.min(BALLS_PAGE, left);
      const rows = await this.db
        .select()
        .from(balls)
        .where(and(eq(balls.matchId, matchId), gt(balls.seq, cursor)))
        .orderBy(asc(balls.seq))
        .limit(size);
      // Balls removed by retention during a slow download: stop, rather than leave a hole nobody notices.
      if (cursor !== since && rows.length > 0 && rows[0]!.seq !== cursor + 1) throw new Error('history was removed during the download');
      if (rows.length > 0) yield rows.map(toBallDto);
      if (rows.length < size) return;
      cursor = rows[rows.length - 1]!.seq;
      left -= rows.length;
    }
  }

  /** Scorecard of the current cycle (both innings once the chase has started). */
  async scorecard(matchId: string): Promise<Scorecard> {
    const m = await this.getRow(matchId);
    const cached = this.scorecardCache.get(matchId);
    if (cached && cached.seq === m.lastSeq) return cached.card;

    const st = m.simState as StoredSimState | null;
    if (!st) return { matchId, cycle: 0, innings: [], result: null };
    const [cycle] = await this.db.select().from(matchCycles).where(eq(matchCycles.id, st.cycleId));
    const inns = await this.db.select().from(innings).where(eq(innings.cycleId, st.cycleId)).orderBy(asc(innings.inningsNumber));
    const rows = await this.db.select().from(balls).where(eq(balls.cycleId, st.cycleId)).orderBy(asc(balls.seq));
    const crease = creaseOf(st);
    const card: Scorecard = {
      matchId,
      cycle: st.engine.cycleNumber,
      result: cycle?.result ?? null,
      innings: inns.map((i) =>
        buildInningsScorecard(
          { ...i, inningsNumber: i.inningsNumber },
          rows.filter((r) => r.inningsId === i.id),
          i.id === st.inningsId ? crease : null,
        ),
      ),
    };
    this.scorecardCache.set(matchId, { seq: m.lastSeq, card });
    return card;
  }
}

/**
 * Shares the provider's daily free quota equally between the games of the day.
 *
 *   per game = (daily quota - reserve for chat and Ask - already used by games) / games left today
 *
 * It is recomputed for every request from stored counts, so a restart cannot forget what was spent, and
 * what one game does not use (an unwatched game uses nothing) is shared by the games that follow. Inside a
 * game, two requests are kept for the two innings summaries and the rest is spread over it for live commentary.
 */
import { eq, sql } from 'drizzle-orm';
import type { Ball } from '@krikbuzz/shared';
import type { Db } from '../../database/client.js';
import { aiUsage } from '../../database/schema.js';
import type { UsageKey } from './provider.js';

const SUMMARIES_PER_GAME = 2;
const DAY_MS = 86_400_000;

/** The provider's quota resets at midnight Pacific time. */
export function quotaDay(now: Date): { day: string; msLeft: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const elapsed = (Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second)) * 1000;
  return { day: `${parts.year}-${parts.month}-${parts.day}`, msLeft: DAY_MS - elapsed };
}

export interface BudgetInput {
  dailyRequests: number;
  /** kept back for chat moderation and Ask */
  reserve: number;
  gameMs: number;
  msLeft: number;
  used: { fan: number; otherGames: number };
}

/** Requests this game may use in total. Rounding up keeps every game within one request of the others. */
export function gameShare(i: BudgetInput): number {
  const pool = i.dailyRequests - Math.max(i.reserve, i.used.fan) - i.used.otherGames;
  const gamesLeft = Math.max(1, Math.ceil(i.msLeft / i.gameMs));
  return Math.max(0, Math.ceil(pool / gamesLeft));
}

/** Live commentary requests allowed by this point of the game, spread evenly from first ball to last. */
export function commentaryAllowance(share: number, progress: number): number {
  return Math.ceil(Math.max(0, share - SUMMARIES_PER_GAME) * Math.min(1, Math.max(0, progress)));
}

export class AiBudget {
  constructor(
    private db: Db,
    private opts: { dailyRequests: number; reserve: number; matchOvers: number; ballIntervalMs: number },
    private onError: (err: unknown) => void,
  ) {}

  /** Counts a request that is being sent. Never delays or fails the request itself. */
  record(usage: UsageKey = { kind: 'fan', matchId: '', cycle: 0 }): void {
    void this.db
      .insert(aiUsage)
      .values({ day: quotaDay(new Date()).day, kind: usage.kind, matchId: usage.matchId, cycleNumber: usage.cycle, requests: 1 })
      .onConflictDoUpdate({ target: [aiUsage.day, aiUsage.kind, aiUsage.matchId, aiUsage.cycleNumber], set: { requests: sql`${aiUsage.requests} + 1` } })
      .catch(this.onError);
  }

  async allowCommentary(ball: Ball): Promise<boolean> {
    const { day, msLeft } = quotaDay(new Date());
    const rows = await this.db
      .select()
      .from(aiUsage)
      .where(eq(aiUsage.day, day))
      .catch((err: unknown) => (this.onError(err), null));
    if (!rows) return false; // cannot tell what was spent: use a library line
    let fan = 0;
    let otherGames = 0;
    let commentary = 0;
    for (const r of rows) {
      if (r.kind === 'fan') fan += r.requests;
      else if (r.matchId !== ball.matchId || r.cycleNumber !== ball.cycle) otherGames += r.requests;
      else if (r.kind === 'commentary') commentary += r.requests;
    }
    const ballsPerInnings = this.opts.matchOvers * 6;
    const share = gameShare({
      dailyRequests: this.opts.dailyRequests,
      reserve: this.opts.reserve,
      gameMs: ballsPerInnings * 2 * this.opts.ballIntervalMs,
      msLeft,
      used: { fan, otherGames },
    });
    const progress = ((ball.innings - 1) * ballsPerInnings + (ball.over - 1) * 6 + Math.max(1, ball.ballInOver)) / (ballsPerInnings * 2);
    return commentary < commentaryAllowance(share, progress);
  }
}

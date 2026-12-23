/**
 * Stored balls as ready-to-send messages, shared by every fan that is catching up.
 *
 * History is cut into fixed blocks of 100 seqs. A full block whose commentary is final never changes,
 * so it is kept in memory for a minute and sent to everyone. The newest block still changes: a fan may
 * only use a read that STARTED after the fan joined the room, otherwise an update published just before
 * would be missed. So whoever arrives during a read shares the next one, not the one already running.
 */
import { and, asc, eq, gt, lte, min } from 'drizzle-orm';
import type { BallMessage } from '@krikbuzz/shared';
import type { Db } from '../database/client.js';
import { balls } from '../database/schema.js';
import { toBallDto } from '../modules/matches/ball-dto.js';

export const BLOCK = 100;
const KEEP_MS = 60_000;

export interface StoredBall {
  seq: number;
  data: Buffer;
}

export class BallHistory {
  private finished = new Map<string, { balls: StoredBall[]; usedAt: number }>();
  private reads = new Map<string, { current: Promise<StoredBall[]>; next: Promise<StoredBall[]> | null }>();
  stats = { reads: 0 };

  constructor(private db: Db) {}

  /** The oldest stored ball after `seq` (older ones may have been removed by retention). */
  async firstAfter(matchId: string, seq: number): Promise<number | null> {
    const [r] = await this.db
      .select({ seq: min(balls.seq) })
      .from(balls)
      .where(and(eq(balls.matchId, matchId), gt(balls.seq, seq)));
    return r?.seq ?? null;
  }

  /** The block that contains ball `seq`. */
  block(matchId: string, seq: number): Promise<StoredBall[]> {
    const start = Math.floor((seq - 1) / BLOCK) * BLOCK;
    const key = `${matchId}:${start}`;
    const done = this.finished.get(key);
    if (done) {
      done.usedAt = Date.now();
      return Promise.resolve(done.balls);
    }
    const running = this.reads.get(key);
    if (running) return (running.next ??= running.current.catch(() => {}).then(() => this.block(matchId, seq)));
    const current = this.read(matchId, start, key).finally(() => this.reads.delete(key));
    this.reads.set(key, { current, next: null });
    return current;
  }

  private async read(matchId: string, start: number, key: string): Promise<StoredBall[]> {
    this.stats.reads += 1;
    const rows = await this.db
      .select()
      .from(balls)
      .where(and(eq(balls.matchId, matchId), gt(balls.seq, start), lte(balls.seq, start + BLOCK)))
      .orderBy(asc(balls.seq));
    const list = rows.map((r) => ({ seq: r.seq, data: Buffer.from(JSON.stringify({ type: 'ball', ...toBallDto(r) } satisfies BallMessage)) }));
    if (rows.at(-1)?.seq === start + BLOCK && rows.every((r) => r.commentaryStatus === 'ready')) {
      this.finished.set(key, { balls: list, usedAt: Date.now() });
    }
    return list;
  }

  /** Forget blocks nobody asked for lately. */
  sweep(now = Date.now()): void {
    for (const [key, b] of this.finished) if (now - b.usedAt > KEEP_MS) this.finished.delete(key);
  }
}

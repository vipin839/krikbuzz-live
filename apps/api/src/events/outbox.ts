import { and, asc, inArray, isNull, lt, sql } from 'drizzle-orm';
import type pg from 'pg';
import type { ServerMessage } from '@krikbuzz/shared';
import type { Db, DbOrTx } from '../database/client.js';
import { outbox } from '../database/schema.js';
import type { Logger } from '../utils/logger.js';
import type { EventBus } from './bus.js';

const NOTIFY_CHANNEL = 'krikbuzz_outbox';

/**
 * Write an event in the caller's transaction. It becomes visible (and NOTIFY fires) only on commit,
 * so an event can never describe state that was rolled back.
 */
export async function writeOutbox(tx: DbOrTx, matchId: string, message: ServerMessage): Promise<void> {
  await tx.insert(outbox).values({ matchId, type: message.type, payload: message });
  await tx.execute(sql`select pg_notify(${NOTIFY_CHANNEL}, ${matchId})`);
}

/**
 * Publishes committed outbox rows to the bus in id order, then marks them published.
 * Exactly one relay runs (on the elected leader), so ordering is preserved. Delivery is
 * at-least-once: if we crash after publish but before marking, the row is published again and
 * receivers drop it by outboxId / seq.
 */
export class OutboxRelay {
  private running = false;
  private again = false;
  private timer: NodeJS.Timeout | null = null;
  private listener: pg.PoolClient | null = null;
  private active = false;

  constructor(
    private db: Db,
    private pool: pg.Pool,
    private bus: EventBus,
    private log: Logger,
    private pollMs = 1000,
  ) {}

  async start(): Promise<void> {
    if (this.active) return;
    this.active = true;
    try {
      this.listener = await this.pool.connect();
      this.listener.on('notification', () => this.kick());
      this.listener.on('error', () => {});
      await this.listener.query(`LISTEN ${NOTIFY_CHANNEL}`);
    } catch (err) {
      this.log.warn({ err }, 'outbox LISTEN unavailable, polling only');
    }
    this.timer = setInterval(() => this.kick(), this.pollMs);
    this.kick();
  }

  async stop(): Promise<void> {
    this.active = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.listener) {
      await this.listener.query(`UNLISTEN ${NOTIFY_CHANNEL}`).catch(() => {});
      this.listener.release();
      this.listener = null;
    }
  }

  /** Ask the relay to drain now. Coalesces concurrent kicks into one extra pass. */
  kick(): void {
    if (!this.active) return;
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    void this.drain()
      .catch((err) => this.log.error({ err }, 'outbox drain failed'))
      .finally(() => {
        this.running = false;
        if (this.again) {
          this.again = false;
          this.kick();
        }
      });
  }

  private async drain(): Promise<void> {
    for (;;) {
      const rows = await this.db
        .select()
        .from(outbox)
        .where(isNull(outbox.publishedAt))
        .orderBy(asc(outbox.id))
        .limit(200);
      if (rows.length === 0) return;
      for (const row of rows) {
        await this.bus.publish({ outboxId: row.id, matchId: row.matchId, message: row.payload as ServerMessage });
      }
      await this.db
        .update(outbox)
        .set({ publishedAt: new Date() })
        .where(inArray(outbox.id, rows.map((r) => r.id)));
      if (rows.length < 200) return;
    }
  }

  /** Published rows are only needed briefly; keep the table small. */
  async prune(olderThanMs = 60 * 60 * 1000): Promise<number> {
    const res = await this.db
      .delete(outbox)
      .where(and(lt(outbox.publishedAt, new Date(Date.now() - olderThanMs))))
      .returning({ id: outbox.id });
    return res.length;
  }
}

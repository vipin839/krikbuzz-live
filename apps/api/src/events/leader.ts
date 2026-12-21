import pg from 'pg';
import type { Logger } from '../utils/logger.js';

/**
 * Leader election with a session-level Postgres advisory lock held on a dedicated connection.
 * If the process or its connection dies, Postgres releases the lock and another instance takes over
 * within `retryMs`. Only the leader runs the simulator timer and the outbox relay.
 */
export class LeaderLock {
  private client: pg.Client | null = null;
  private timer: NodeJS.Timeout | null = null;
  private leader = false;
  private stopped = false;

  constructor(
    private opts: { url: string; ssl: boolean; key: number; retryMs?: number },
    private log: Logger,
    private onElected: () => Promise<void> | void,
    private onLost: () => Promise<void> | void,
  ) {}

  get isLeader() {
    return this.leader;
  }

  start(): void {
    this.stopped = false;
    void this.attempt();
  }

  private schedule() {
    if (this.stopped) return;
    this.timer = setTimeout(() => void this.attempt(), this.opts.retryMs ?? 5000);
  }

  private async attempt(): Promise<void> {
    if (this.stopped || this.leader) return;
    try {
      if (!this.client) {
        const client = new pg.Client({
          connectionString: this.opts.url,
          ssl: this.opts.ssl ? { rejectUnauthorized: false } : undefined,
        });
        client.on('error', (err) => void this.lose(err));
        await client.connect();
        this.client = client;
      }
      const { rows } = await this.client.query<{ ok: boolean }>('select pg_try_advisory_lock($1) as ok', [this.opts.key]);
      if (rows[0]?.ok) {
        this.leader = true;
        this.log.info('elected leader (simulator + outbox relay run here)');
        await this.onElected();
        return;
      }
    } catch (err) {
      this.log.warn({ err: (err as Error).message }, 'leader election attempt failed');
      // If startup work failed after we took the lock, give leadership up completely (stop anything
      // half-started, release the lock with the connection) so this or another instance retries.
      if (this.leader) {
        this.leader = false;
        await Promise.resolve(this.onLost()).catch(() => {});
      }
      await this.dropClient();
    }
    this.schedule();
  }

  private async lose(err: unknown) {
    this.log.error({ err: (err as Error)?.message }, 'leader connection lost');
    const was = this.leader;
    this.leader = false;
    await this.dropClient();
    if (was) await this.onLost();
    this.schedule();
  }

  private async dropClient() {
    const c = this.client;
    this.client = null;
    if (c) await c.end().catch(() => {});
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    if (this.leader) {
      this.leader = false;
      await this.onLost();
    }
    if (this.client) {
      await this.client.query('select pg_advisory_unlock($1)', [this.opts.key]).catch(() => {});
    }
    await this.dropClient();
  }
}

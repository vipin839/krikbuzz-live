import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

export type Db = NodePgDatabase<typeof schema>;
/** A transaction handle has the same query API as Db. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type DbOrTx = Db | Tx;

export interface Database {
  /** queries and transactions (may go through a transaction-mode pooler) */
  pool: pg.Pool;
  /** session-level work: migrations, LISTEN/NOTIFY (direct connection) */
  sessionPool: pg.Pool;
  db: Db;
  close(): Promise<void>;
}

export function createDatabase(opts: { url: string; sessionUrl?: string; ssl: boolean; max: number }): Database {
  const pool = new pg.Pool({
    connectionString: opts.url,
    max: opts.max,
    ssl: opts.ssl ? { rejectUnauthorized: false } : undefined,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    // No query may hang a request or the simulator forever.
    query_timeout: 15_000,
  });
  // An idle client erroring (e.g. the DB restarted) must not crash the process.
  pool.on('error', () => {});
  const db = drizzle(pool, { schema });
  // Separate small pool on the direct URL; the same pool when no separate URL is configured.
  const sessionPool =
    opts.sessionUrl && opts.sessionUrl !== opts.url
      ? new pg.Pool({
          connectionString: opts.sessionUrl,
          max: 3,
          ssl: opts.ssl ? { rejectUnauthorized: false } : undefined,
          idleTimeoutMillis: 30_000,
          connectionTimeoutMillis: 10_000,
        })
      : pool;
  if (sessionPool !== pool) sessionPool.on('error', () => {});
  return {
    pool,
    sessionPool,
    db,
    close: async () => {
      if (sessionPool !== pool) await sessionPool.end();
      await pool.end();
    },
  };
}

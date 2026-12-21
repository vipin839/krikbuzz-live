import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type pg from 'pg';

/** Arbitrary constant used as the advisory-lock key so only one instance migrates at a time. */
const MIGRATION_LOCK_KEY = 72_001;

export async function runMigrations(pool: pg.Pool, migrationsDir?: string): Promise<void> {
  const folder = migrationsDir ?? path.resolve(process.cwd(), 'drizzle');
  const client = await pool.connect();
  try {
    await client.query('select pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
    await migrate(drizzle(client), { migrationsFolder: folder });
  } finally {
    await client.query('select pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY]).catch(() => {});
    client.release();
  }
}

import { loadEnv } from '../config/env.js';
import { createDatabase } from './client.js';
import { runMigrations } from './migrate.js';

const env = loadEnv();
const database = createDatabase({ url: env.DATABASE_URL, ssl: env.DATABASE_SSL, max: 1 });
await runMigrations(database.pool, env.MIGRATIONS_DIR);
await database.close();
console.log('migrations applied');

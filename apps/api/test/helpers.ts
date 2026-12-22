import http from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import pino from 'pino';
import { buildApp } from '../src/app.js';
import { loadEnv, type Env } from '../src/config/env.js';
import { createContext, type Context, type ContextOverrides } from '../src/context.js';
import { MockProvider } from '../src/modules/ai/mock-provider.js';
import { seededRng } from '../src/simulator/engine.js';

export const TEST_DB = process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/krikbuzz_test';

/** Drop and recreate the schema so every test file starts from an empty, freshly migrated database. */
export async function resetDatabase(): Promise<void> {
  const c = new pg.Client({ connectionString: TEST_DB });
  await c.connect();
  await c.query('drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;');
  await c.end();
}

export function testEnv(extra: Record<string, string> = {}): Env {
  return loadEnv({
    NODE_ENV: 'test',
    DATABASE_URL: TEST_DB,
    JWT_SECRET: 'test-secret-at-least-16-chars',
    BCRYPT_ROUNDS: '4',
    SIMULATOR_ENABLED: 'false',
    MATCH_OVERS: '2',
    BALL_INTERVAL_MS: '100',
    AI_PROVIDER: 'mock',
    AI_COMMENTARY_ONLY_WITH_VIEWERS: 'false',
    AI_MAX_RPM: '10000',
    AI_DAILY_REQUESTS: '100000000',
    AI_COMMENTARY_BATCH_WAIT_MS: '0',
    LOG_LEVEL: 'silent',
    ...extra,
  });
}

export interface Harness {
  ctx: Context;
  server: http.Server;
  baseUrl: string;
  wsUrl: string;
  mock: MockProvider;
  close(): Promise<void>;
}

/** A real server on a random port, with the outbox relay running and the simulator timer off. */
export async function startHarness(extra: Record<string, string> = {}, overrides: ContextOverrides = {}): Promise<Harness> {
  await resetDatabase();
  const mock = new MockProvider();
  const ctx = await createContext(testEnv(extra), { aiProvider: mock, rng: seededRng(1), logger: pino({ level: 'silent' }), ...overrides });
  await ctx.auth.upsertAccount({ email: 'admin@test.io', password: 'adminpass123', name: 'Admin', role: 'admin' });
  const server = http.createServer(buildApp(ctx));
  ctx.hub.attach(server);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  await ctx.relay.start();
  const { port } = server.address() as AddressInfo;
  return {
    ctx,
    server,
    mock,
    baseUrl: `http://127.0.0.1:${port}`,
    wsUrl: `ws://127.0.0.1:${port}/ws`,
    async close() {
      const closed = new Promise<void>((r) => server.close(() => r()));
      server.closeAllConnections();
      await ctx.close();
      await closed;
    },
  };
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function waitFor(fn: () => boolean | Promise<boolean>, timeoutMs = 5000, stepMs = 20): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await fn()) return;
    await sleep(stepMs);
  }
  throw new Error('waitFor timed out');
}

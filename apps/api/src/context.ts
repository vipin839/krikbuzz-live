/**
 * Composition root: builds every service once, wires dependencies explicitly.
 * Used by server.ts in production and by the integration tests.
 */
import { randomBytes } from 'node:crypto';
import { Redis } from 'ioredis';
import type { Env } from './config/env.js';
import { createDatabase, type Database } from './database/client.js';
import { runMigrations } from './database/migrate.js';
import { MemoryBus, RedisBus, type EventBus } from './events/bus.js';
import { LeaderLock } from './events/leader.js';
import { OutboxRelay } from './events/outbox.js';
import { authMiddleware, type AuthGuards } from './middleware/auth.js';
import { MemoryRateLimiter, RedisRateLimiter, type RateLimiter } from './middleware/rate-limit.js';
import { AiBudget } from './modules/ai/budget.js';
import { CommentaryService } from './modules/ai/commentary.js';
import { MockProvider } from './modules/ai/mock-provider.js';
import { ModerationService } from './modules/ai/moderation.js';
import { AiClient, OpenAICompatibleProvider, type LlmProvider } from './modules/ai/provider.js';
import { SummaryService } from './modules/ai/summary.js';
import { AskService } from './modules/ask/ask.service.js';
import { AuthService } from './modules/auth/auth.service.js';
import { ChatService } from './modules/chat/chat.service.js';
import { MatchService } from './modules/matches/match.service.js';
import { PredictionService } from './modules/predictions/prediction.service.js';
import { PushService, type PushSender } from './modules/push/push.service.js';
import type { Rng } from './simulator/engine.js';
import { BallPipeline, SimulatorRunner } from './simulator/pipeline.js';
import { DEMO_MATCH_ID, SimulatorService, ensureDemoMatch, pruneBalls } from './simulator/service.js';
import { createLogger, type Logger } from './utils/logger.js';
import { WsHub } from './websocket/hub.js';

const LEADER_LOCK_KEY = 72_002;

export interface Context {
  env: Env;
  log: Logger;
  instanceId: string;
  database: Database;
  bus: EventBus;
  redis: Redis | null;
  auth: AuthService;
  guards: AuthGuards;
  matches: MatchService;
  sim: SimulatorService;
  predictions: PredictionService;
  ai: AiClient;
  moderation: ModerationService;
  commentary: CommentaryService;
  summaries: SummaryService;
  push: PushService;
  ask: AskService;
  chat: ChatService;
  relay: OutboxRelay;
  hub: WsHub;
  pipeline: BallPipeline;
  runner: SimulatorRunner;
  leader: LeaderLock;
  limiters: { login: RateLimiter; loginIp: RateLimiter; signup: RateLimiter; ask: RateLimiter; push: RateLimiter; pushOff: RateLimiter };
  close(): Promise<void>;
}

export interface ContextOverrides {
  aiProvider?: LlmProvider | LlmProvider[] | null;
  rng?: Rng;
  pushSender?: PushSender;
  logger?: Logger;
}

function buildProvider(env: Env): LlmProvider | LlmProvider[] | null {
  switch (env.AI_PROVIDER) {
    case 'openai_compatible':
      return [env.AI_MODEL!, env.AI_FALLBACK_MODEL]
        .filter((m): m is string => Boolean(m))
        .map((model) => new OpenAICompatibleProvider(env.AI_BASE_URL!, env.AI_API_KEY!, model));
    case 'mock':
      return new MockProvider();
    default:
      return null;
  }
}

export async function createContext(env: Env, overrides: ContextOverrides = {}): Promise<Context> {
  const log = overrides.logger ?? createLogger(env.LOG_LEVEL, env.NODE_ENV === 'development');
  const instanceId = `${process.env.FLY_ALLOC_ID ?? process.env.HOSTNAME ?? 'local'}-${randomBytes(3).toString('hex')}`;
  const sessionUrl = env.DATABASE_URL_UNPOOLED ?? env.DATABASE_URL;
  const database = createDatabase({ url: env.DATABASE_URL, sessionUrl, ssl: env.DATABASE_SSL, max: env.DATABASE_POOL_MAX });
  // Migrations hold an advisory lock for their whole run: session state, so the direct connection.
  if (env.RUN_MIGRATIONS) await runMigrations(database.sessionPool, env.MIGRATIONS_DIR);
  const db = database.db;
  await ensureDemoMatch(db);

  const redis = env.REDIS_URL ? new Redis(env.REDIS_URL, { maxRetriesPerRequest: 3 }) : null;
  redis?.on('error', (err) => log.warn({ err: err.message }, 'redis error'));
  const bus: EventBus = env.REDIS_URL ? new RedisBus(env.REDIS_URL, log) : new MemoryBus();

  const limiter = (prefix: string, limit: number, windowMs: number): RateLimiter =>
    redis ? new RedisRateLimiter(redis, `krikbuzz:rl:${prefix}`, limit, windowMs) : new MemoryRateLimiter(limit, windowMs);

  const auth = new AuthService(db, { jwtSecret: env.JWT_SECRET, jwtExpiresIn: env.JWT_EXPIRES_IN, bcryptRounds: env.BCRYPT_ROUNDS });
  const guards = authMiddleware(auth);
  const matches = new MatchService(db, { ballIntervalMs: env.BALL_INTERVAL_MS, matchOvers: env.MATCH_OVERS });
  const sim = new SimulatorService(db, { matchOvers: env.MATCH_OVERS, rng: overrides.rng });
  const predictions = new PredictionService(db, { matchOvers: env.MATCH_OVERS });
  // The relay's LISTEN connection needs a direct (session) connection; its queries use the normal pool.
  const relay = new OutboxRelay(db, database.sessionPool, bus, log);
  const kickRelay = () => relay.kick();

  const provider = overrides.aiProvider !== undefined ? overrides.aiProvider : buildProvider(env);
  const budget = new AiBudget(
    db,
    {
      dailyRequests: env.AI_DAILY_REQUESTS * (provider ? [provider].flat().length : 0),
      reserve: env.AI_DAILY_RESERVE,
      matchOvers: env.MATCH_OVERS,
      ballIntervalMs: env.BALL_INTERVAL_MS,
    },
    (err) => log.warn({ err }, 'ai usage could not be recorded'),
  );
  const ai = new AiClient(
    provider,
    { timeoutMs: env.AI_TIMEOUT_MS, maxRetries: env.AI_MAX_RETRIES, maxRpm: env.AI_MAX_RPM, onRequest: (usage) => budget.record(usage) },
    log,
  );
  const moderation = new ModerationService(ai);

  const hub = new WsHub(db, bus, log, {
    trustProxyHops: env.TRUST_PROXY_HOPS,
    heartbeatMs: env.WS_HEARTBEAT_MS,
    maxReplay: env.WS_MAX_REPLAY,
    maxBufferedBytes: env.WS_MAX_BUFFERED_BYTES,
    maxConnections: env.WS_MAX_CONNECTIONS,
    maxConnectionsPerIp: env.WS_MAX_CONNECTIONS_PER_IP,
    instanceId,
  });

  // Viewer presence across instances, so the commentary generator (which may run on another
  // instance than the sockets) knows whether anyone is watching.
  const remoteViewers = new Set<string>();
  let presenceTimer: NodeJS.Timeout | null = null;
  if (redis) {
    presenceTimer = setInterval(() => {
      void (async () => {
        if (hub.viewers(DEMO_MATCH_ID) > 0) await redis.set(`krikbuzz:viewers:${DEMO_MATCH_ID}`, '1', 'EX', 30);
        if (await redis.exists(`krikbuzz:viewers:${DEMO_MATCH_ID}`)) remoteViewers.add(DEMO_MATCH_ID);
        else remoteViewers.delete(DEMO_MATCH_ID);
      })().catch(() => {});
    }, 10_000);
  }

  const audience = {
    onlyWithViewers: env.AI_COMMENTARY_ONLY_WITH_VIEWERS,
    hasViewers: (m: string) => hub.viewers(m) > 0 || remoteViewers.has(m),
  };
  const commentary = new CommentaryService(db, ai, log, {
    ...audience,
    batchWaitMs: env.AI_COMMENTARY_BATCH_WAIT_MS,
    withinBudget: (ball) => budget.allowCommentary(ball),
    onWritten: kickRelay,
  });
  const summaries = new SummaryService(db, ai, log, { ...audience, onWritten: kickRelay });
  const ask = new AskService(ai, log);
  const chat = new ChatService(db, limiter('chat', env.CHAT_RATE_LIMIT, env.CHAT_RATE_WINDOW_MS), moderation, kickRelay);
  const push = new PushService(db, log, overrides.pushSender);
  const pipeline = new BallPipeline(sim, { kickRelay, predictions, commentary, summaries, push, log });
  const runner = new SimulatorRunner(pipeline, DEMO_MATCH_ID, env.BALL_INTERVAL_MS, log);

  let maintenance: NodeJS.Timeout | null = null;
  const leader = new LeaderLock(
    // Session-level advisory lock: must not go through a transaction-mode pooler.
    { url: sessionUrl, ssl: env.DATABASE_SSL, key: LEADER_LOCK_KEY },
    log,
    async () => {
      await relay.start();
      // Recovery after a crash or failover: finish work the previous leader committed but never completed.
      const scored = await predictions.scoreBacklog();
      const recovered = await commentary.recoverPending(DEMO_MATCH_ID, new Date(Date.now() - 15_000));
      if (scored || recovered) log.info({ scored, recovered }, 'recovered unfinished work');
      const fillSummaries = () => void summaries.fillMissing(DEMO_MATCH_ID).catch((err) => log.warn({ err }, 'missing summaries could not be written'));
      fillSummaries();
      if (env.SIMULATOR_ENABLED) runner.start();
      // Leader housekeeping: retry any unscored over and missing summary (a transient DB error must not leave
      // predictions pending until the next restart), keep the outbox small, apply ball retention.
      let tick = 0;
      maintenance = setInterval(() => {
        tick += 1;
        void predictions.scoreBacklog().then((n) => n && kickRelay()).catch((err) => log.warn({ err }, 'score backlog failed'));
        fillSummaries();
        if (tick % 20 === 0) {
          void relay.prune().catch(() => {});
          if (env.BALL_RETENTION_HOURS > 0) {
            void pruneBalls(db, env.BALL_RETENTION_HOURS)
              .then((n) => n && log.info({ deleted: n }, 'pruned old balls'))
              .catch((err) => log.warn({ err }, 'ball pruning failed'));
          }
        }
      }, 30_000);
    },
    async () => {
      runner.stop();
      if (maintenance) clearInterval(maintenance);
      await relay.stop();
    },
  );

  const close = async () => {
    if (presenceTimer) clearInterval(presenceTimer);
    runner.stop();
    await leader.stop();
    await relay.stop();
    await hub.close();
    await bus.close();
    if (redis) await redis.quit().catch(() => {});
    await database.close();
  };

  return {
    env,
    log,
    instanceId,
    database,
    bus,
    redis,
    auth,
    guards,
    matches,
    sim,
    predictions,
    ai,
    moderation,
    commentary,
    summaries,
    push,
    ask,
    chat,
    relay,
    hub,
    pipeline,
    runner,
    leader,
    limiters: {
      login: limiter('login', 20, 60_000),
      loginIp: limiter('login-ip', 100, 60_000),
      signup: limiter('signup', 200, 10 * 60_000),
      ask: limiter('ask', 20, 60_000),
      push: limiter('push', 30, 600_000), // tight: every subscription takes one of a limited number of places
      pushOff: limiter('push-off', 60, 60_000),
    },
    close,
  };
}

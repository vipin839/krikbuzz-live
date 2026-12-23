import { z } from 'zod';

/**
 * All configuration comes from environment variables and is validated once at startup.
 * A bad value fails fast with a readable message instead of surfacing later at runtime.
 */
const bool = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(8080),
  HOST: z.string().default('0.0.0.0'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  /** Direct (non-pooled) connection for session-level work: migrations, the leader advisory lock and
   *  LISTEN/NOTIFY. Required when DATABASE_URL goes through PgBouncer in transaction mode (Neon's
   *  "-pooler" host). Defaults to DATABASE_URL. */
  DATABASE_URL_UNPOOLED: z.string().optional(),
  DATABASE_SSL: bool.default(false),
  DATABASE_POOL_MAX: z.coerce.number().int().positive().default(10),
  /** Optional. When set, events fan out across instances through Redis pub/sub (G1). */
  REDIS_URL: z.string().optional(),

  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(14).default(10),

  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_PASSWORD: z.string().min(8).optional(),
  ADMIN_NAME: z.string().default('Match Admin'),
  DEMO_FAN_EMAIL: z.string().email().optional(),
  DEMO_FAN_PASSWORD: z.string().min(8).optional(),

  CORS_ORIGINS: z.string().default(''),
  /** Number of reverse proxies in front of the app (Render/Fly: 1). 0 = clients connect directly,
   *  so X-Forwarded-For is ignored and cannot be spoofed to dodge per-IP limits. */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  WEB_DIST_DIR: z.string().optional(),
  MIGRATIONS_DIR: z.string().optional(),
  RUN_MIGRATIONS: bool.default(true),

  SIMULATOR_ENABLED: bool.default(true),
  BALL_INTERVAL_MS: z.coerce.number().int().min(50).max(3000).default(2500),
  MATCH_OVERS: z.coerce.number().int().min(1).max(50).default(20),
  /** Delete balls of games that finished more than this many hours ago (bounds replay size). 0 = keep all. */
  BALL_RETENTION_HOURS: z.coerce.number().min(0).default(0),

  WS_HEARTBEAT_MS: z.coerce.number().int().min(1000).default(25000),
  /** Safety ceiling for one WebSocket replay; far above a retained history so "every missed ball" holds. */
  WS_MAX_REPLAY: z.coerce.number().int().min(1).default(50_000),
  WS_MAX_BUFFERED_BYTES: z.coerce.number().int().min(16_384).default(2 * 1024 * 1024),
  WS_MAX_CONNECTIONS: z.coerce.number().int().min(1).default(20000),
  WS_MAX_CONNECTIONS_PER_IP: z.coerce.number().int().min(1).default(1000),

  CHAT_RATE_LIMIT: z.coerce.number().int().min(1).default(5),
  CHAT_RATE_WINDOW_MS: z.coerce.number().int().min(1000).default(10_000),
  CHAT_MAX_LENGTH: z.coerce.number().int().min(1).max(2000).default(280),

  /** openai_compatible covers Groq, Gemini (OpenAI endpoint), OpenRouter, Together... */
  AI_PROVIDER: z.enum(['openai_compatible', 'mock', 'none']).default('none'),
  AI_BASE_URL: z.string().url().optional(),
  AI_API_KEY: z.string().optional(),
  AI_MODEL: z.string().optional(),
  /** Used when AI_MODEL is out of quota or overloaded. Free quotas are counted per model. Empty = none. */
  AI_FALLBACK_MODEL: z.string().optional(),
  /** The provider's free requests per day, for each model; shared equally between the day's games. */
  AI_DAILY_REQUESTS: z.coerce.number().int().min(0).default(500),
  /** Kept back from the games for chat moderation and Ask. */
  AI_DAILY_RESERVE: z.coerce.number().int().min(0).default(100),
  /** How long a ball may wait so that several balls share one commentary request. */
  AI_COMMENTARY_BATCH_WAIT_MS: z.coerce.number().int().min(0).max(12_000).default(8000),
  AI_TIMEOUT_MS: z.coerce.number().int().min(500).default(6000),
  AI_MAX_RETRIES: z.coerce.number().int().min(0).max(3).default(1),
  /** Client-side request budget so the free tier of the provider is never exceeded. */
  AI_MAX_RPM: z.coerce.number().int().min(1).default(12),
  /** Live AI commentary only while a fan is connected, AI summaries only for games a fan watched (saves quota). */
  AI_COMMENTARY_ONLY_WITH_VIEWERS: bool.default(true),
});

export type Env = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  const env = parsed.data;
  if (env.AI_PROVIDER === 'openai_compatible' && (!env.AI_BASE_URL || !env.AI_API_KEY || !env.AI_MODEL)) {
    throw new Error('AI_PROVIDER=openai_compatible requires AI_BASE_URL, AI_API_KEY and AI_MODEL');
  }
  if (env.NODE_ENV === 'production' && env.AI_PROVIDER === 'mock') {
    throw new Error('AI_PROVIDER=mock is for tests only and is refused in production');
  }
  return env;
}

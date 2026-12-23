import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import compression from 'compression';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { z } from 'zod';
import { BUCKETS, type Ball } from '@krikbuzz/shared';
import type { Context } from './context.js';
import { buildFacts } from './modules/ask/facts.js';
import { BALLS_PAGE } from './modules/matches/match.service.js';
import { isPushEndpoint } from './modules/push/push.service.js';
import { toPublicUser } from './modules/auth/auth.service.js';
import type { ForcedOutcome } from './simulator/engine.js';
import { HttpError, notFound } from './utils/errors.js';
import { parse } from './utils/validate.js';
import { stripPort } from './utils/client-ip.js';

const matchIdParam = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/, 'invalid match id');

const signupSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(40),
});
const loginSchema = z.object({ email: z.string().trim().email().max(254), password: z.string().min(1).max(128) });
const MAX_SEQ = 2_147_483_647; // balls.seq is a Postgres integer
/** Every ball after `since` (the contract). `limit` is an optional page size; without it the whole
 *  retained history after `since` is returned, bounded by a safety ceiling. */
const BALLS_CEILING = 50_000;
const ballsQuery = z.object({
  since: z.coerce.number().int().min(0).max(MAX_SEQ).default(0),
  limit: z.coerce.number().int().min(1).max(BALLS_CEILING).default(BALLS_CEILING),
});
/** JSON numbers, or digit strings (lenient for clients), but never booleans/arrays that z.coerce would accept. */
const intField = z.union([z.number().int(), z.string().regex(/^\d+$/).transform(Number)]);
const predictionSchema = z.object({
  innings: intField.pipe(z.number().min(1).max(2)),
  over: intField.pipe(z.number().min(1)),
  bucket: z.enum(BUCKETS),
});
const chatSchema = z.object({ text: z.string().max(2000) });
const askSchema = z.object({ question: z.string().trim().min(2, 'Ask a question').max(300) });
const endpointSchema = z.string().max(1000).refine(isPushEndpoint, 'not a browser push address');
const pushSchema = z.object({
  endpoint: endpointSchema,
  // An uncompressed P-256 point (65 bytes) and a 16-byte secret, base64url: what every browser sends.
  keys: z.object({ p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}=?$/), auth: z.string().regex(/^[A-Za-z0-9_-]{22}(==)?$/) }),
});
const simulateSchema = z.object({
  outcome: z.enum(['dot', '1', '2', '3', '4', '6', 'wicket', 'wide', 'no_ball', 'bye', 'leg_bye']).optional(),
  count: intField.pipe(z.number().min(1).max(12)).default(1),
});

function clientIp(req: Request): string {
  return stripPort(req.ip ?? req.socket.remoteAddress ?? 'unknown');
}

async function limit(limiter: { hit(k: string): Promise<number> }, key: string, message: string) {
  const wait = await limiter.hit(key);
  if (wait > 0) throw new HttpError(429, 'RATE_LIMITED', message, { retryAfterMs: wait });
}

export function buildApp(ctx: Context): express.Express {
  const { env, guards } = ctx;
  const app = express();
  app.disable('x-powered-by');
  // Only trust X-Forwarded-For when there really is a proxy in front (TRUST_PROXY_HOPS), otherwise a
  // client could forge it to dodge the per-IP rate limits.
  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
          fontSrc: ["'self'", 'data:'],
          connectSrc: ["'self'", 'ws:', 'wss:'],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          // Upgrading same-origin requests to https breaks the page whenever it is served over plain
          // http by IP; production TLS is handled by the platform and by HSTS below.
          upgradeInsecureRequests: null,
        },
      },
      hsts: env.NODE_ENV === 'production',
      crossOriginEmbedderPolicy: false,
    }),
  );

  // CORS for a frontend on another host (the Vercel web app). Entries are exact origins, or
  // "https://*.vercel.app" style patterns for preview deployments. Auth is a bearer header, not cookies.
  const entries = env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
  const exact = new Set(entries.filter((e) => !e.includes('*')));
  const suffixes = entries.filter((e) => e.includes('://*.')).map((e) => ({ scheme: e.split('://')[0] ?? 'https', suffix: e.split('://*')[1] ?? '' }));
  const corsAllowed = (origin: string) =>
    exact.has(origin) || suffixes.some((p) => origin.startsWith(`${p.scheme}://`) && origin.endsWith(p.suffix) && !origin.slice(p.scheme.length + 3).includes('/'));
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && corsAllowed(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      if (req.method === 'OPTIONS') return void res.sendStatus(204);
    }
    next();
  });
  // gzip/brotli for JSON and the SPA's assets (the 446 KB bundle is ~138 KB compressed).
  app.use(compression());
  app.use(express.json({ limit: '16kb' }));

  const api = express.Router();

  api.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // Operational detail (instance ids, leader, socket stats) is for admins only.
  api.get('/status', guards.requireAuth, guards.requireRole('admin'), async (_req, res) => {
    const m = await ctx.matches.get('demo').catch(() => null);
    res.json({
      instanceId: ctx.instanceId,
      leader: ctx.leader.isLeader,
      bus: ctx.bus.kind,
      simulator: { running: ctx.runner.active, lastBallAt: ctx.runner.lastBallAt, intervalMs: env.BALL_INTERVAL_MS, lastSeq: m?.lastSeq ?? null },
      websocket: { connections: ctx.hub.connections, ...ctx.hub.stats },
      ai: ctx.ai.status(),
      commentaryQueue: ctx.commentary.pending,
    });
  });

  api.get('/ai/status', (_req, res) => {
    // Public: only what the UI needs to label answers honestly; errors and timings stay internal.
    const s = ctx.ai.status();
    res.json({ state: s.state, provider: s.provider.split(':')[0] });
  });

  // ---- Auth ----
  api.post('/auth/signup', async (req, res) => {
    await limit(ctx.limiters.signup, clientIp(req), 'Too many sign-ups from this network, try again later');
    const body = parse(signupSchema, req.body);
    res.status(201).json(await ctx.auth.signup(body));
  });

  api.post('/auth/login', async (req, res) => {
    const body = parse(loginSchema, req.body);
    await limit(ctx.limiters.loginIp, clientIp(req), 'Too many login attempts from this network, wait a minute');
    await limit(ctx.limiters.login, `${clientIp(req)}:${body.email.toLowerCase()}`, 'Too many login attempts, wait a minute');
    res.json(await ctx.auth.login(body));
  });

  api.get('/auth/me', guards.requireAuth, async (req, res) => {
    const u = await ctx.auth.getUser(req.user!.id);
    if (!u) throw notFound();
    res.json({ user: toPublicUser(u) });
  });

  // ---- Matches ----
  api.get('/matches', async (_req, res) => {
    res.json({ matches: await ctx.matches.list() });
  });

  api.get('/matches/:id', async (req, res) => {
    res.json({ match: await ctx.matches.get(parse(matchIdParam, req.params.id)) });
  });

  api.get('/matches/:id/balls', async (req, res) => {
    const id = parse(matchIdParam, req.params.id);
    const q = parse(ballsQuery, req.query);
    const pages = ctx.matches.ballPages(id, q.since, q.limit);
    const first = (await pages.next()).value ?? [];
    if (first.length < BALLS_PAGE || q.limit <= BALLS_PAGE) {
      return void res.json({ balls: first, hasMore: first.length === q.limit, nextSince: first.at(-1)?.seq ?? q.since });
    }
    // A long history: the same JSON, sent in pieces as fast as the client reads it.
    const body = async function* () {
      const json = (page: Ball[]) => page.map((b) => JSON.stringify(b)).join(',');
      let count = first.length;
      let last = first.at(-1)!.seq;
      yield `{"balls":[${json(first)}`;
      for await (const page of pages) {
        count += page.length;
        last = page.at(-1)!.seq;
        yield `,${json(page)}`;
      }
      yield `],"hasMore":${count === q.limit},"nextSince":${last}}`;
    };
    res.type('json');
    try {
      await pipeline(Readable.from(body()), res);
    } catch (err) {
      // Too late for an error status: the connection is cut, so the client cannot take it for the whole history.
      if ((err as NodeJS.ErrnoException).code !== 'ERR_STREAM_PREMATURE_CLOSE') ctx.log.error({ err, path: req.path }, 'ball history failed');
    }
  });

  api.get('/matches/:id/scorecard', async (req, res) => {
    res.json({ scorecard: await ctx.matches.scorecard(parse(matchIdParam, req.params.id)) });
  });

  api.get('/matches/:id/summaries', async (req, res) => {
    const id = parse(matchIdParam, req.params.id);
    await ctx.matches.getRow(id);
    res.json({ summaries: await ctx.summaries.list(id) });
  });

  // ---- Predictions ----
  api.post('/matches/:id/predictions', guards.requireAuth, async (req, res) => {
    const id = parse(matchIdParam, req.params.id);
    const body = parse(predictionSchema, req.body);
    const prediction = await ctx.predictions.create(id, req.user!.id, body);
    res.status(201).json({ prediction });
  });

  api.get('/matches/:id/predictions/me', guards.requireAuth, async (req, res) => {
    const id = parse(matchIdParam, req.params.id);
    const match = await ctx.matches.get(id);
    res.json({ predictions: await ctx.predictions.mine(id, req.user!.id), window: match.predictionWindow });
  });

  api.get('/matches/:id/leaderboard', guards.optionalAuth, async (req, res) => {
    const id = parse(matchIdParam, req.params.id);
    await ctx.matches.getRow(id);
    const leaderboard = await ctx.predictions.leaderboard(id, 50);
    let me = req.user ? (leaderboard.find((e) => e.userId === req.user!.id) ?? null) : null;
    if (req.user && !me) me = await ctx.predictions.rankOf(id, req.user.id);
    res.json({ leaderboard, me });
  });

  // ---- Chat ----
  api.post('/matches/:id/chat', guards.requireAuth, async (req, res) => {
    const id = parse(matchIdParam, req.params.id);
    const body = parse(chatSchema, req.body);
    if (body.text.trim().length > env.CHAT_MAX_LENGTH) {
      throw new HttpError(400, 'BAD_REQUEST', `Messages can be at most ${env.CHAT_MAX_LENGTH} characters`);
    }
    const message = await ctx.chat.post(id, { id: req.user!.id, name: req.user!.name }, body.text);
    res.status(201).json({ message });
  });

  api.get('/matches/:id/chat', async (req, res) => {
    const id = parse(matchIdParam, req.params.id);
    await ctx.matches.getRow(id);
    res.json({ messages: await ctx.chat.recent(id, 50) });
  });

  // ---- Ask the match ----
  api.post('/matches/:id/ask', guards.optionalAuth, async (req, res) => {
    const id = parse(matchIdParam, req.params.id);
    const { question } = parse(askSchema, req.body);
    await limit(ctx.limiters.ask, req.user?.id ?? clientIp(req), 'Too many questions, wait a moment');
    const summary = await ctx.matches.get(id);
    const card = await ctx.matches.scorecard(id);
    const facts = await buildFacts(ctx.database.db, summary, card, env.MATCH_OVERS);
    const result = await ctx.ask.answer(question, facts);
    res.json({ ...result, asOfSeq: summary.lastSeq });
  });

  // ---- Wicket alerts (Web Push). No account needed: a subscription belongs to a browser. ----
  api.get('/push/key', async (_req, res) => {
    res.json({ publicKey: await ctx.push.publicKey() });
  });

  api.post('/matches/:id/push/subscribe', async (req, res) => {
    await limit(ctx.limiters.push, clientIp(req), 'Too many requests, wait a minute');
    const id = parse(matchIdParam, req.params.id);
    const body = parse(pushSchema, req.body);
    await ctx.matches.getRow(id);
    res.status(201).json(await ctx.push.subscribe(id, body));
  });

  api.post('/push/unsubscribe', async (req, res) => {
    await limit(ctx.limiters.pushOff, clientIp(req), 'Too many requests, wait a minute');
    await ctx.push.unsubscribe(parse(z.object({ endpoint: endpointSchema }), req.body).endpoint);
    res.status(204).end();
  });

  // ---- Admin ----
  api.post('/matches/:id/simulate', guards.requireAuth, guards.requireRole('admin'), async (req, res) => {
    const id = parse(matchIdParam, req.params.id);
    const body = parse(simulateSchema, req.body ?? {});
    const bowled = [];
    for (let i = 0; i < body.count; i++) {
      // Same code path as the automatic simulator; the match row lock serialises them.
      const out = await ctx.pipeline.bowl(id, body.outcome as ForcedOutcome | undefined);
      bowled.push(out.ball);
    }
    res.status(201).json({ balls: bowled });
  });

  api.use(() => {
    throw notFound('No such API endpoint');
  });

  app.use('/api', api);

  // ---- Web client (same origin) ----
  // Absolute either way: res.sendFile refuses relative paths.
  const webDir = path.resolve(env.WEB_DIST_DIR ?? path.join(process.cwd(), '../web/dist'));
  if (fs.existsSync(path.join(webDir, 'index.html'))) {
    // Source maps stay private (built as 'hidden' for local debugging only).
    app.get(/\.map$/, (_req, res) => {
      res.sendStatus(404);
    });
    app.use(express.static(webDir, { index: false, maxAge: '1h', setHeaders: (res, p) => {
      if (p.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      // A new release must reach installed apps at once.
      if (p.endsWith('sw.js') || p.endsWith('.webmanifest')) res.setHeader('Cache-Control', 'no-cache');
    } }));
    // A missing file is a 404, never the page: a browser must not store HTML under a script's name.
    app.get(/^\/assets\//, (_req, res) => {
      res.sendStatus(404);
    });
    app.get(/^\/(?!api\/|ws$).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(webDir, 'index.html'));
    });
  }

  // ---- Errors: one JSON shape everywhere ----
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      if (err.status === 429 && typeof (err.details as { retryAfterMs?: number })?.retryAfterMs === 'number') {
        res.setHeader('Retry-After', Math.ceil((err.details as { retryAfterMs: number }).retryAfterMs / 1000));
      }
      return void res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    }
    const e = err as { type?: string; status?: number };
    if (e?.type === 'entity.parse.failed') {
      return void res.status(400).json({ error: { code: 'BAD_JSON', message: 'Request body is not valid JSON' } });
    }
    if (e?.type === 'entity.too.large') {
      return void res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body too large' } });
    }
    ctx.log.error({ err, path: req.path }, 'unhandled error');
    res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong' } });
  });

  return app;
}

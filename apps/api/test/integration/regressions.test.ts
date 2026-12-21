/** Regression tests for defects found in the QA audit (docs/BACKEND_AUDIT.md). */
import net from 'node:net';
import pino from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LeaderLock } from '../../src/events/leader.js';
import { startHarness, sleep, TEST_DB, waitFor, type Harness } from '../helpers.js';

let h: Harness;
let fan = '';
let admin = '';
const api = () => request(h.baseUrl);

beforeAll(async () => {
  h = await startHarness();
  fan = (await api().post('/api/auth/signup').send({ email: `reg-${Date.now()}@test.io`, password: 'password123', name: 'Reg Fan' })).body.token;
  admin = (await api().post('/api/auth/login').send({ email: 'admin@test.io', password: 'adminpass123' })).body.token;
  await h.ctx.pipeline.bowl('demo');
});
afterAll(async () => h.close());

describe('QA regressions', () => {
  it('F1: a client resetting the connection mid-upgrade does not crash the server', async () => {
    const { port } = new URL(h.baseUrl);
    for (let i = 0; i < 20; i++) {
      const s = net.connect(Number(port), '127.0.0.1');
      s.on('error', () => {});
      s.write('GET /ws?matchId=demo HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n');
      s.resetAndDestroy();
    }
    await sleep(200);
    expect((await api().get('/api/health')).body).toEqual({ status: 'ok' });
    expect(h.ctx.hub.connections).toBe(0); // reserved slots were released
  });

  it('F3: a leader whose startup work fails gives leadership up and retries', async () => {
    let calls = 0;
    const lock = new LeaderLock({ url: TEST_DB, ssl: false, key: 99_003, retryMs: 100 }, pino({ level: 'silent' }), () => {
      calls += 1;
      if (calls === 1) throw new Error('transient');
    }, () => {});
    lock.start();
    await waitFor(() => calls >= 2 && lock.isLeader, 5000);
    await lock.stop();
  });

  it('F6: since beyond the integer range is a 400, not a 500', async () => {
    expect((await api().get('/api/matches/demo/balls?since=2147483648')).status).toBe(400);
  });

  it('F4: balls?since returns every ball after seq by default (no silent 1000 cap)', async () => {
    const res = await api().get('/api/matches/demo/balls?since=0');
    expect(res.body.balls.length).toBe((await h.ctx.matches.get('demo')).lastSeq);
    expect(res.body.hasMore).toBe(false);
  });

  it('F7: X-Forwarded-For is ignored when no proxy is trusted', async () => {
    const email = `xff-${Date.now()}@test.io`;
    let last = 0;
    for (let i = 0; i < 21; i++) last = (await api().post('/api/auth/login').send({ email, password: 'wrong-password' })).status;
    expect(last).toBe(429);
    const spoofed = await api().post('/api/auth/login').set('x-forwarded-for', '203.0.113.7').send({ email, password: 'wrong-password' });
    expect(spoofed.status).toBe(429);
  });

  it('F16: booleans and arrays are not accepted as numbers', async () => {
    const w = (await h.ctx.matches.get('demo')).predictionWindow!;
    expect((await api().post('/api/matches/demo/predictions').set('authorization', `Bearer ${fan}`).send({ innings: true, over: [w.over], bucket: '0-5' })).status).toBe(400);
  });

  it('F17: chat history of an unknown match is a 404', async () => {
    expect((await api().get('/api/matches/nope/chat')).status).toBe(404);
  });

  it('F18: /api/status is admin only; /api/ai/status exposes no error details', async () => {
    expect((await api().get('/api/status')).status).toBe(401);
    expect((await api().get('/api/status').set('authorization', `Bearer ${fan}`)).status).toBe(403);
    expect((await api().get('/api/status').set('authorization', `Bearer ${admin}`)).status).toBe(200);
    expect(Object.keys((await api().get('/api/ai/status')).body).sort()).toEqual(['provider', 'state']);
  });

  it('deploy: CORS allows configured exact origins and *.vercel.app previews only', async () => {
    const { buildApp } = await import('../../src/app.js');
    const app = buildApp({ ...h.ctx, env: { ...h.ctx.env, CORS_ORIGINS: 'https://krikbuzz.example,https://*.vercel.app' } });
    const get = (o: string) => request(app).get('/api/health').set('origin', o);
    expect((await get('https://krikbuzz.example')).headers['access-control-allow-origin']).toBe('https://krikbuzz.example');
    expect((await get('https://krikbuzz-git-x.vercel.app')).headers['access-control-allow-origin']).toBe('https://krikbuzz-git-x.vercel.app');
    expect((await get('https://evil.example')).headers['access-control-allow-origin']).toBeUndefined();
    expect((await get('http://x.vercel.app')).headers['access-control-allow-origin']).toBeUndefined();
  });

  it('F13: no upgrade-insecure-requests in the CSP (the app must load over plain http by IP)', async () => {
    const csp = (await api().get('/api/health')).headers['content-security-policy'] ?? '';
    expect(csp).not.toMatch(/upgrade-insecure-requests/);
  });
});

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Ball } from '@krikbuzz/shared';
import { startHarness, waitFor, type Harness } from '../helpers.js';

let h: Harness;
let fanToken = '';
let adminToken = '';

const api = () => request(h.baseUrl);
const auth = (t: string) => ({ authorization: `Bearer ${t}` });

async function signup(name: string) {
  const res = await api().post('/api/auth/signup').send({ email: `${name.toLowerCase().replace(/\W+/g, '-')}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@test.io`, password: 'password123', name });
  expect(res.status).toBe(201);
  return res.body.token as string;
}

beforeAll(async () => {
  h = await startHarness();
  fanToken = await signup('Fan One');
  adminToken = (await api().post('/api/auth/login').send({ email: 'admin@test.io', password: 'adminpass123' })).body.token;
});
afterAll(async () => h.close());

describe('health', () => {
  it('GET /api/health returns exactly {status: ok}', async () => {
    const res = await api().get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
  it('unknown API routes return a JSON 404', async () => {
    const res = await api().get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});

describe('M1 auth and roles', () => {
  it('signup returns token + user without password hash, always as fan', async () => {
    const res = await api().post('/api/auth/signup').send({ email: 'Mixed@Case.io', password: 'password123', name: 'Sneaky', role: 'admin' });
    expect(res.status).toBe(201);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({ email: 'mixed@case.io', name: 'Sneaky', role: 'fan' });
    expect(JSON.stringify(res.body)).not.toMatch(/password/i);
  });
  it('rejects duplicate emails (case-insensitive) with 409', async () => {
    const res = await api().post('/api/auth/signup').send({ email: 'MIXED@case.io', password: 'password123', name: 'Again' });
    expect(res.status).toBe(409);
  });
  it('validates input', async () => {
    const res = await api().post('/api/auth/signup').send({ email: 'not-an-email', password: 'short', name: '' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });
  it('login works and wrong password is 401 with the same message as unknown email', async () => {
    const ok = await api().post('/api/auth/login').send({ email: 'mixed@case.io', password: 'password123' });
    expect(ok.status).toBe(200);
    expect(ok.body.user.role).toBe('fan');
    const bad = await api().post('/api/auth/login').send({ email: 'mixed@case.io', password: 'wrong-password' });
    const unknown = await api().post('/api/auth/login').send({ email: 'nobody@case.io', password: 'wrong-password' });
    expect(bad.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(bad.body.error.message).toBe(unknown.body.error.message);
  });
  it('bearer token identifies the user; a tampered token is rejected', async () => {
    const me = await api().get('/api/auth/me').set(auth(fanToken));
    expect(me.status).toBe(200);
    expect(me.body.user.name).toBe('Fan One');
    expect((await api().get('/api/auth/me').set(auth(fanToken + 'x'))).status).toBe(401);
    expect((await api().get('/api/auth/me')).status).toBe(401);
  });
  it('simulate is admin only: 401 anonymous, 403 fan, 201 admin', async () => {
    expect((await api().post('/api/matches/demo/simulate').send({})).status).toBe(401);
    expect((await api().post('/api/matches/demo/simulate').set(auth(fanToken)).send({})).status).toBe(403);
    const res = await api().post('/api/matches/demo/simulate').set(auth(adminToken)).send({ outcome: '4' });
    expect(res.status).toBe(201);
    expect(res.body.balls[0]).toMatchObject({ seq: 1, batterRuns: 4, runs: 4 });
  });
});

describe('M2 live feed and data model', () => {
  it('GET /api/matches lists the demo match', async () => {
    const res = await api().get('/api/matches');
    expect(res.status).toBe(200);
    expect(res.body.matches.map((m: { id: string }) => m.id)).toContain('demo');
  });
  it('balls?since returns every later ball in ascending seq order', async () => {
    for (const o of ['1', 'wide', 'dot', 'no_ball', '6', 'wicket'] as const) await h.ctx.pipeline.bowl('demo', o);
    const all = (await api().get('/api/matches/demo/balls?since=0')).body.balls as Ball[];
    expect(all.map((b) => b.seq)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const after = (await api().get('/api/matches/demo/balls?since=4')).body.balls as Ball[];
    expect(after.map((b) => b.seq)).toEqual([5, 6, 7]);
    expect(after.every((b) => b.matchId === 'demo')).toBe(true);
  });
  it('the score snapshot on each ball is correct (legal balls only for overs)', async () => {
    const all = (await api().get('/api/matches/demo/balls?since=0')).body.balls as Ball[];
    // 4, 1, wide(1), dot, no-ball(1 + bat), 6, wicket
    const legal = all.filter((b) => b.isLegal).length;
    const runs = all.reduce((a, b) => a + b.runs, 0);
    const last = all[all.length - 1]!;
    expect(last.score.legalBalls).toBe(legal);
    expect(last.score.runs).toBe(runs);
    expect(last.score.wickets).toBe(1);
    expect(last.score.overs).toBe(`${Math.floor(legal / 6)}.${legal % 6}`);
    expect(all[2]!.extraType).toBe('wide');
    expect(all[2]!.isLegal).toBe(false);
    const match = (await api().get('/api/matches/demo')).body.match;
    expect(match.score).toMatchObject({ runs, wickets: 1, legalBalls: legal });
    expect(match.lastSeq).toBe(7);
  });
  it('scorecard agrees with the balls', async () => {
    const card = (await api().get('/api/matches/demo/scorecard')).body.scorecard;
    const inn = card.innings[0];
    const batRuns = inn.batting.reduce((a: number, b: { runs: number }) => a + b.runs, 0);
    expect(batRuns + inn.extras.total).toBe(inn.score.runs);
    expect(inn.fallOfWickets).toHaveLength(1);
    const bowlRuns = inn.bowling.reduce((a: number, b: { runs: number }) => a + b.runs, 0);
    expect(bowlRuns).toBe(inn.score.runs - inn.extras.byes - inn.extras.legByes);
  });
  it('rejects a bad since and returns 404 for an unknown match', async () => {
    expect((await api().get('/api/matches/demo/balls?since=-1')).status).toBe(400);
    expect((await api().get('/api/matches/nope/balls?since=0')).status).toBe(404);
  });
});

describe('M4 predictions and leaderboard', () => {
  it('requires auth and validates the bucket', async () => {
    expect((await api().post('/api/matches/demo/predictions').send({ innings: 1, over: 2, bucket: '6-10' })).status).toBe(401);
    expect((await api().post('/api/matches/demo/predictions').set(auth(fanToken)).send({ innings: 1, over: 2, bucket: '7-9' })).status).toBe(400);
  });

  it('locks at the first ball of the over, one per fan, scores 10 / 3 / 0 after the over', async () => {
    // Current state: over 2 of innings 1 has started (7 balls, 5 legal in over 1? compute from window).
    const w = (await api().get('/api/matches/demo')).body.match.predictionWindow;
    expect(w).toMatchObject({ innings: 1, status: 'open' });

    const exact = await signup('Exact');
    const near = await signup('Near');
    const far = await signup('Far');
    expect((await api().post('/api/matches/demo/predictions').set(auth(exact)).send({ innings: w.innings, over: w.over, bucket: '11+' })).status).toBe(201);
    expect((await api().post('/api/matches/demo/predictions').set(auth(near)).send({ innings: w.innings, over: w.over, bucket: '6-10' })).status).toBe(201);
    expect((await api().post('/api/matches/demo/predictions').set(auth(far)).send({ innings: w.innings, over: w.over, bucket: '0-5' })).status).toBe(201);
    const dup = await api().post('/api/matches/demo/predictions').set(auth(exact)).send({ innings: w.innings, over: w.over, bucket: '0-5' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_PREDICTION');

    // Finish the current over with dots, then bowl the predicted over: 4+6+1 = 11 runs -> bucket 11+.
    // Exact predicted 11+ (10 pts), Near 6-10 (adjacent, 3 pts), Far 0-5 (two buckets away, 0 pts).
    let m = (await api().get('/api/matches/demo')).body.match;
    while (m.predictionWindow.over !== w.over || m.score.legalBalls % 6 !== 0) {
      await h.ctx.pipeline.bowl('demo', 'dot');
      m = (await api().get('/api/matches/demo')).body.match;
    }
    await h.ctx.pipeline.bowl('demo', '4'); // over w.over starts -> locked
    const late = await api().post('/api/matches/demo/predictions').set(auth(await signup('Late'))).send({ innings: w.innings, over: w.over, bucket: '6-10' });
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe('PREDICTION_LOCKED');
    for (const o of ['6', '1', 'dot', 'dot', 'dot'] as const) await h.ctx.pipeline.bowl('demo', o);

    await waitFor(async () => (await api().get('/api/matches/demo/leaderboard')).body.leaderboard.some((e: { points: number }) => e.points > 0));
    const lb = (await api().get('/api/matches/demo/leaderboard').set(auth(far))).body;
    const pts = Object.fromEntries(lb.leaderboard.map((e: { name: string; points: number }) => [e.name, e.points]));
    expect(pts).toMatchObject({ Exact: 10, Near: 3, Far: 0 });
    expect(lb.leaderboard[0].name).toBe('Exact');
    expect(lb.leaderboard[0].rank).toBe(1);
    expect(lb.me.name).toBe('Far');

    const mine = (await api().get('/api/matches/demo/predictions/me').set(auth(exact))).body.predictions[0];
    expect(mine).toMatchObject({ status: 'scored', actualRuns: 11, actualBucket: '11+', points: 10 });
  });

  it('scoring the same over twice changes nothing (exactly once)', async () => {
    const before = (await api().get('/api/matches/demo/leaderboard')).body.leaderboard;
    const { rows } = await h.ctx.database.pool.query<{ id: number }>(`select id from overs where status='completed'`);
    for (const r of rows) expect(await h.ctx.predictions.scoreOver(r.id)).toBeNull();
    expect((await api().get('/api/matches/demo/leaderboard')).body.leaderboard).toEqual(before);
  });
});

describe('M5 chat', () => {
  it('posts, broadcasts and lists messages', async () => {
    const t = await signup('Chatter');
    const res = await api().post('/api/matches/demo/chat').set(auth(t)).send({ text: '  What a shot!  ' });
    expect(res.status).toBe(201);
    expect(res.body.message).toMatchObject({ text: 'What a shot!', user: { name: 'Chatter' } });
    expect(res.body.message.moment).toMatchObject({ cycle: expect.any(Number), innings: expect.any(Number), battingTeam: expect.any(String), overs: expect.stringMatching(/^\d+\.[0-5]$/) });
    const list = (await api().get('/api/matches/demo/chat')).body.messages;
    expect(list.at(-1)).toEqual(res.body.message);
  });
  it('requires auth', async () => {
    expect((await api().post('/api/matches/demo/chat').send({ text: 'hi' })).status).toBe(401);
  });
  it('blocks abuse with 422 and never stores it; cricket banter passes', async () => {
    const t = await signup('Moderated');
    for (const bad of ['you are a f*cking idiot', 'teri maa ki madarchod', 'I will kill you', 'MOCK_TOXIC you are worthless']) {
      const res = await api().post('/api/matches/demo/chat').set(auth(t)).send({ text: bad });
      expect(res.status, bad).toBe(422);
      expect(res.body.error.code).toBe('MESSAGE_REJECTED');
    }
    const list = (await api().get('/api/matches/demo/chat')).body.messages.map((m: { text: string }) => m.text);
    expect(list.some((x: string) => /idiot|kill|worthless|madarchod/.test(x))).toBe(false);
  });
  it('rate limits to 5 messages per 10 seconds with 429', async () => {
    const t = await signup('Spammer');
    const codes = [];
    for (let i = 0; i < 7; i++) codes.push((await api().post('/api/matches/demo/chat').set(auth(t)).send({ text: `msg ${i}` })).status);
    expect(codes).toEqual([201, 201, 201, 201, 201, 429, 429]);
  });
  it('rejects oversized and empty messages', async () => {
    const t = await signup('Long');
    expect((await api().post('/api/matches/demo/chat').set(auth(t)).send({ text: 'x'.repeat(500) })).status).toBe(400);
    expect((await api().post('/api/matches/demo/chat').set(auth(t)).send({ text: '   ' })).status).toBe(400);
  });
});

describe('M6 ask the match', () => {
  const ask = (question: string) => api().post('/api/matches/demo/ask').send({ question });

  it('answers the top scorer from stored data', async () => {
    const card = (await api().get('/api/matches/demo/scorecard')).body.scorecard;
    const top = card.innings.flatMap((i: { batting: { name: string; runs: number }[] }) => i.batting).sort((a: { runs: number }, b: { runs: number }) => b.runs - a.runs)[0];
    const res = await ask('Who is the top scorer?');
    expect(res.status).toBe(200);
    expect(res.body.answer).toContain(top.name);
    expect(res.body.answer).toContain(String(top.runs));
  });
  it('rejects an AI answer with an invented number and falls back to the grounded draft', async () => {
    const res = await ask('INVENT who is the top scorer?');
    expect(res.body.answer).not.toContain('9999');
    expect(res.body.source).toBe('rules');
  });
  it('refuses what the data cannot answer and refuses predictions', async () => {
    expect((await ask("What is Virat Kohli's career average?")).body.answer).toMatch(/don't have that information/);
    expect((await ask('Who will win the match?')).body.answer).toMatch(/not predict/);
  });
  it('still answers when the AI provider fails', async () => {
    const res = await ask('MOCK_FAIL how many wickets have fallen?');
    expect(res.status).toBe(200);
    expect(res.body.source).toBe('rules');
    expect(res.body.answer).toMatch(/wicket/);
  });
  it('validates the question', async () => {
    expect((await ask('')).status).toBe(400);
  });
});

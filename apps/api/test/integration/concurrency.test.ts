import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pino from 'pino';
import { LeaderLock } from '../../src/events/leader.js';
import { startHarness, TEST_DB, waitFor, type Harness } from '../helpers.js';

let h: Harness;

/** Bowl dots until we sit exactly between two overs with a prediction window open. */
async function toOverBoundary() {
  let m = await h.ctx.matches.get('demo');
  while (!m.predictionWindow || m.score.legalBalls % 6 !== 0) {
    await h.ctx.pipeline.bowl('demo', 'dot');
    m = await h.ctx.matches.get('demo');
  }
  return m.predictionWindow;
}

beforeAll(async () => {
  h = await startHarness();
});
afterAll(async () => h.close());

describe('race conditions', () => {
  it('concurrent bowlers (timer + admin) never repeat or skip a seq', async () => {
    const results = await Promise.all(Array.from({ length: 25 }, () => h.ctx.sim.bowlNext('demo')));
    const seqs = results.map((r) => r.ball.seq).sort((a, b) => a - b);
    expect(seqs).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    const { rows } = await h.ctx.database.pool.query(`select count(*)::int n, max(seq) m, count(distinct seq)::int d from balls`);
    expect(rows[0]).toEqual({ n: 25, m: 25, d: 25 });
    // innings totals equal the sum of stored balls
    const { rows: tot } = await h.ctx.database.pool.query(
      `select i.runs, i.legal_balls, (select sum(total_runs)::int from balls b where b.innings_id = i.id) s,
              (select count(*)::int from balls b where b.innings_id = i.id and is_legal) l from innings i`,
    );
    for (const r of tot) {
      expect(r.runs).toBe(r.s);
      expect(r.legal_balls).toBe(r.l);
    }
  });

  it('a prediction racing the first ball of its over is either accepted before it or locked — never accepted after', async () => {
    const signup = async (i: number) =>
      (
        await (
          await fetch(`${h.baseUrl}/api/auth/signup`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ email: `race${i}-${Date.now()}@test.io`, password: 'password123', name: `Racer ${i}` }),
          })
        ).json()
      ).token as string;
    const tokens = await Promise.all(Array.from({ length: 20 }, (_, i) => signup(i)));

    // Sit between overs so the next ball starts the over being predicted.
    const w = await toOverBoundary();
    const predict = (t: string) =>
      fetch(`${h.baseUrl}/api/matches/demo/predictions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` },
        body: JSON.stringify({ innings: w.innings, over: w.over, bucket: '0-5' }),
      }).then((r) => r.status);
    const [statuses, ball] = await Promise.all([Promise.all(tokens.map(predict)), h.ctx.sim.bowlNext('demo')]);
    expect(statuses.every((s) => s === 201 || s === 409)).toBe(true);
    const { rows } = await h.ctx.database.pool.query(
      `select count(*)::int n, bool_and(p.created_at <= b.created_at) ok from predictions p
       join balls b on b.seq = $1 where p.over_number = $2 and p.innings_number = $3`,
      [ball.ball.seq, w.over, w.innings],
    );
    expect(rows[0].n).toBe(statuses.filter((s) => s === 201).length);
    if (rows[0].n > 0) expect(rows[0].ok).toBe(true);
  });

  it('the same fan predicting the same over concurrently gets exactly one row', async () => {
    const res = await fetch(`${h.baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: `dup-${Date.now()}@test.io`, password: 'password123', name: 'Double' }),
    });
    const { token } = await res.json();
    const w = await toOverBoundary();
    const statuses = await Promise.all(
      Array.from({ length: 8 }, () =>
        fetch(`${h.baseUrl}/api/matches/demo/predictions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
          body: JSON.stringify({ innings: w.innings, over: w.over, bucket: '11+' }),
        }).then((r) => r.status),
      ),
    );
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(7);
  });

  it('scoring one over from many callers at once scores it once', async () => {
    let completed: number | null = null;
    while (completed === null) completed = (await h.ctx.sim.bowlNext('demo', 'dot')).completedOverId;
    const results = await Promise.all(Array.from({ length: 6 }, () => h.ctx.predictions.scoreOver(completed!)));
    expect(results.filter((r) => r !== null)).toHaveLength(1);
  });

  it('only one instance becomes simulator leader', async () => {
    const log = pino({ level: 'silent' });
    let leaders = 0;
    const locks = Array.from(
      { length: 3 },
      () => new LeaderLock({ url: TEST_DB, ssl: false, key: 99_001, retryMs: 100 }, log, () => void leaders++, () => void leaders--),
    );
    locks.forEach((l) => l.start());
    await waitFor(() => leaders === 1);
    await new Promise((r) => setTimeout(r, 300));
    expect(locks.filter((l) => l.isLeader)).toHaveLength(1);
    // Leader goes away -> another instance takes over.
    const current = locks.find((l) => l.isLeader)!;
    await current.stop();
    await waitFor(() => locks.filter((l) => l.isLeader).length === 1);
    expect(current.isLeader).toBe(false);
    await Promise.all(locks.map((l) => l.stop()));
  });

  it('a restart resumes from the saved state with the next seq', async () => {
    const before = await h.ctx.matches.get('demo');
    const { createContext } = await import('../../src/context.js');
    const { testEnv } = await import('../helpers.js');
    const second = await createContext(testEnv({ RUN_MIGRATIONS: 'false' }), { aiProvider: null, logger: pino({ level: 'silent' }) });
    try {
      const out = await second.sim.bowlNext('demo');
      expect(out.ball.seq).toBe(before.lastSeq + 1);
      expect(out.ball.cycle).toBeGreaterThanOrEqual(before.cycle);
    } finally {
      await second.close();
    }
  });
});

describe('full match cycle', () => {
  it('plays two innings, completes the cycle, stores summaries and starts the next cycle', async () => {
    // Earlier tests bowled through the raw simulator (no pipeline, so no summaries): finish that game
    // first, then play one complete game through the pipeline from its first ball.
    let guard = 0;
    const partial = (await h.ctx.matches.get('demo')).cycle;
    while ((await h.ctx.matches.get('demo')).cycle === partial && guard++ < 400) await h.ctx.pipeline.bowl('demo');
    const startCycle = (await h.ctx.matches.get('demo')).cycle;
    // The next game is opened as soon as the previous one ends, before its first ball:
    const opened = await h.ctx.matches.get('demo');
    expect(opened.predictionWindow).toMatchObject({ cycle: startCycle, innings: 1, over: 1 });
    guard = 0;
    while ((await h.ctx.matches.get('demo')).cycle === startCycle && guard++ < 400) await h.ctx.pipeline.bowl('demo');
    const now = await h.ctx.matches.get('demo');
    expect(now.cycle).toBe(startCycle + 1);
    const { rows } = await h.ctx.database.pool.query(`select status, result from match_cycles where cycle_number = $1`, [startCycle]);
    expect(rows[0].status).toBe('completed');
    expect(rows[0].result).toMatch(/won by|tied/);
    await waitFor(async () => (await h.ctx.summaries.list('demo')).filter((s) => s.cycle === startCycle).length === 2);
    const sums = (await h.ctx.summaries.list('demo')).filter((s) => s.cycle === startCycle);
    for (const s of sums) expect(s.highlights).toHaveLength(3);
    // no pending prediction is left behind for an innings that ended
    const { rows: pend } = await h.ctx.database.pool.query(
      `select count(*)::int n from predictions p join match_cycles c on c.id = p.cycle_id where c.cycle_number = $1 and p.status = 'pending'`,
      [startCycle],
    );
    expect(pend[0].n).toBe(0);
    // seq keeps increasing across cycles
    const { rows: s } = await h.ctx.database.pool.query(`select count(*)::int n, max(seq) m from balls`);
    expect(s[0].n).toBe(s[0].m);
  });
});

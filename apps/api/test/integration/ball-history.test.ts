import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { sql } from 'drizzle-orm';
import type { Ball } from '@krikbuzz/shared';
import { BALLS_PAGE } from '../../src/modules/matches/match.service.js';
import { startHarness, type Harness } from '../helpers.js';

interface Reply {
  balls: Ball[];
  hasMore: boolean;
  nextSince: number;
}

let h: Harness;
const TOTAL = BALLS_PAGE * 2 + 203;
const fetchBalls = (query: string) => fetch(`${h.baseUrl}/api/matches/demo/balls?${query}`);
const seqs = (r: Reply) => r.balls.map((b) => b.seq);
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

beforeAll(async () => {
  h = await startHarness();
  await h.ctx.pipeline.bowl('demo');
  // Copies of the first ball: enough history for several pages.
  await h.ctx.database.db.execute(sql`
    insert into balls select (jsonb_populate_record(b, jsonb_build_object('id', 100000 + g, 'seq', g))).*
    from balls b, generate_series(2, ${TOTAL}::int) g where b.seq = 1`);
});
afterAll(() => h.close());

describe('GET /balls with a long history', () => {
  it('returns every ball once, in order, across pages', async () => {
    const res = await fetchBalls('since=0');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    const all = (await res.json()) as Reply;
    expect(seqs(all)).toEqual(range(1, TOTAL));
    expect(all).toMatchObject({ hasMore: false, nextSince: TOTAL });
    // The pieces carry the same objects as a small, single-piece answer.
    const one = (await (await fetchBalls(`since=${BALLS_PAGE}&limit=1`)).json()) as Reply;
    expect(all.balls[BALLS_PAGE]).toEqual(one.balls[0]);
  });

  it.each([
    [0, 1, 1],
    [0, BALLS_PAGE, BALLS_PAGE],
    [0, BALLS_PAGE + 1, BALLS_PAGE + 1],
    [10, BALLS_PAGE * 2, BALLS_PAGE * 2],
    [0, TOTAL, TOTAL],
    [TOTAL - BALLS_PAGE, 50_000, BALLS_PAGE], // exactly one full page, then nothing
    [TOTAL - 1, 50_000, 1],
    [TOTAL, 50_000, 0],
  ])('since=%i limit=%i gives %i balls', async (since, limit, n) => {
    const r = (await (await fetchBalls(`since=${since}&limit=${limit}`)).json()) as Reply;
    expect(seqs(r)).toEqual(range(since + 1, since + n));
    expect(r.hasMore).toBe(n === limit);
    expect(r.nextSince).toBe(since + n);
  });

  it('never reads more than one page at a time', async () => {
    const sizes: number[] = [];
    for await (const page of h.ctx.matches.ballPages('demo', 0, 50_000)) sizes.push(page.length);
    expect(sizes).toEqual([BALLS_PAGE, BALLS_PAGE, 203]);
  });

  it('cuts the connection when the database fails halfway, instead of passing off a part as the whole', async () => {
    const real = h.ctx.matches.ballPages.bind(h.ctx.matches);
    const spy = vi.spyOn(h.ctx.matches, 'ballPages').mockImplementation(async function* (...args) {
      for await (const page of real(...args)) {
        if (page[0]!.seq > BALLS_PAGE) throw new Error('database went away');
        yield page;
      }
    });
    await expect(fetchBalls('since=0').then((r) => r.json())).rejects.toThrow();
    spy.mockRestore();
    expect((await fetchBalls('since=0&limit=5')).status).toBe(200);
  });

  it('stops reading when the client goes away', async () => {
    let pages = 0;
    let ended = false;
    const [page] = [(await h.ctx.matches.ballPages('demo', 0, BALLS_PAGE).next()).value!];
    const spy = vi.spyOn(h.ctx.matches, 'ballPages').mockImplementation(async function* () {
      try {
        for (; pages < 5000; pages++) yield page;
      } finally {
        ended = true;
      }
    });
    await new Promise<void>((resolve, reject) => {
      const req = http.get(`${h.baseUrl}/api/matches/demo/balls?since=0`, (res) => {
        res.once('data', () => {
          req.destroy();
          resolve();
        });
        res.on('error', () => {});
      });
      req.on('error', (e: NodeJS.ErrnoException) => (e.code === 'ECONNRESET' ? undefined : reject(e)));
    });
    await vi.waitFor(() => expect(ended).toBe(true));
    expect(pages).toBeLessThan(5000);
    spy.mockRestore();
  });
});

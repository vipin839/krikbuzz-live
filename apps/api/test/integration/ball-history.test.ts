import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { sql } from 'drizzle-orm';
import { WebSocket } from 'ws';
import type { Ball } from '@krikbuzz/shared';
import { BALLS_PAGE } from '../../src/modules/matches/match.service.js';
import { BLOCK, BallHistory } from '../../src/websocket/history.js';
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
  await h.ctx.database.db.execute(sql`update balls set commentary = 'A line.', commentary_status = 'ready', commentary_source = 'template'`);
  // Copies of the first ball: enough history for several pages.
  await h.ctx.database.db.execute(sql`
    insert into balls select (jsonb_populate_record(b, jsonb_build_object('id', 100000 + g, 'seq', g))).*
    from balls b, generate_series(2, ${TOTAL}::int) g where b.seq = 1`);
  await h.ctx.database.db.execute(sql`update matches set last_seq = ${TOTAL}`);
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

  it('cuts the connection when retention removes balls the download has not reached yet', async () => {
    const read = async () => {
      const seen: number[] = [];
      for await (const page of h.ctx.matches.ballPages('demo', 0, 50_000)) {
        seen.push(...page.map((b) => b.seq));
        if (seen.length === BALLS_PAGE) await h.ctx.database.db.execute(sql`update balls set match_id = 'gone' where seq between 1 and ${BALLS_PAGE + 100}`);
      }
    };
    await h.ctx.database.db.execute(sql`insert into matches select (jsonb_populate_record(m, '{"id":"gone"}')).* from matches m where m.id = 'demo'`);
    await expect(read()).rejects.toThrow('history was removed');
    await h.ctx.database.db.execute(sql`update balls set match_id = 'demo' where match_id = 'gone'`);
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

describe('WebSocket fans who ask for the whole history', () => {
  interface Fan {
    seqs: number[];
    types: string[];
    truncated: { requestedSince: number; resumedFrom: number } | null;
    ws: WebSocket;
  }
  const join = (since: number) =>
    new Promise<Fan>((resolve, reject) => {
      const fan: Fan = { seqs: [], types: [], truncated: null, ws: new WebSocket(`${h.wsUrl}?matchId=demo&since=${since}`) };
      fan.ws.on('error', reject);
      fan.ws.on('message', (raw, binary) => {
        const m = JSON.parse(String(raw));
        if (binary) reject(new Error('expected a text message'));
        if (m.type === 'ball') fan.seqs.push(m.seq);
        else fan.types.push(m.type);
        if (m.type === 'replay_truncated') fan.truncated = m;
        if (m.type === 'replay_complete') resolve(fan);
      });
    });

  it('50 fans together get every ball in order and share the database reads', async () => {
    const history = (h.ctx.hub as unknown as { history: BallHistory }).history;
    const before = history.stats.reads;
    const fans = await Promise.all(Array.from({ length: 50 }, () => join(0)));
    for (const f of fans) {
      expect(f.seqs).toEqual(range(1, TOTAL));
      expect(f.truncated).toBeNull();
      f.ws.terminate();
    }
    // Only the newest, unfinished block may be read again for fans who arrive later.
    expect(history.stats.reads - before).toBeLessThanOrEqual(2 * Math.ceil(TOTAL / BLOCK) + 50);
  });

  it('starts in the middle of a block, and at its edges', async () => {
    for (const since of [1, BLOCK - 1, BLOCK, BLOCK + 1, TOTAL - 1, TOTAL]) {
      const f = await join(since);
      expect(f.seqs).toEqual(range(since + 1, TOTAL));
      f.ws.terminate();
    }
  });

  it('keeps full, finished blocks only: a line still being written is read again', async () => {
    const history = new BallHistory(h.ctx.database.db);
    await history.block('demo', 1);
    await history.block('demo', BLOCK);
    expect(history.stats.reads).toBe(1);
    await history.block('demo', TOTAL); // the newest block is not full
    await history.block('demo', TOTAL);
    expect(history.stats.reads).toBe(3);

    const pending = (status: string) => h.ctx.database.db.execute(sql`update balls set commentary_status = ${status} where seq = ${BLOCK + 1}`);
    await pending('pending');
    const text = async () => String((await history.block('demo', BLOCK + 1))[0]!.data);
    expect(await text()).toContain('"commentaryStatus":"pending"');
    await pending('ready');
    expect(await text()).toContain('"commentaryStatus":"ready"');

    history.sweep(Date.now() + 120_000);
    await history.block('demo', 1);
    expect(history.stats.reads).toBe(6);
  });

  it('whoever arrives during a read shares a read that starts afterwards', async () => {
    const history = new BallHistory(h.ctx.database.db);
    const early = history.block('demo', TOTAL);
    const late = [history.block('demo', TOTAL), history.block('demo', TOTAL)];
    await Promise.all([early, ...late]);
    expect(history.stats.reads).toBe(2);
    expect(await late[0]).toBe(await late[1]);
    expect(await late[0]).not.toBe(await early);
  });

  it('a failed read is not kept', async () => {
    const history = new BallHistory(h.ctx.database.db);
    const spy = vi.spyOn(h.ctx.database.db, 'select').mockImplementationOnce(() => {
      throw new Error('database went away');
    });
    const [a, b] = await Promise.allSettled([history.block('demo', 1), history.block('demo', 1)]);
    spy.mockRestore();
    expect(a.status).toBe('rejected');
    expect(b.status).toBe('fulfilled');
    expect(await history.block('demo', 1)).toHaveLength(BLOCK);
  });

  it('says so when the oldest balls are no longer stored', async () => {
    await h.ctx.database.db.execute(sql`delete from balls where seq <= 120`);
    const f = await join(0);
    expect(f.truncated).toMatchObject({ requestedSince: 0, resumedFrom: 120 });
    // The removed balls may still be in memory: only what was promised is sent.
    expect(f.seqs).toEqual(range(121, TOTAL));
    f.ws.terminate();
  });

  it.each([
    ['part of a block is gone', 30, 30],
    ['the rest of a block is gone', 60, 30],
    ['more than a block is gone', 20, 150],
  ])('sends what is still stored after a short absence: %s', async (_name, behind, extra) => {
    // The cases build on each other: removed balls stay removed. They sit right after the last seen one; everything after them must still arrive.
    const db = h.ctx.database.db;
    const since = TOTAL - 203 - behind;
    const goneTo = TOTAL - 203 + extra;
    await db.execute(sql`delete from balls where seq > ${since} and seq <= ${goneTo}`);
    (h.ctx.hub as unknown as { history: BallHistory }).history.sweep(Date.now() + 120_000);
    const f = await join(since);
    f.ws.terminate();
    expect(f.seqs).toEqual(range(goneTo + 1, TOTAL));
    expect(f.truncated).toMatchObject({ requestedSince: since, resumedFrom: goneTo });
  });

  it('goes on when retention removes the next balls during the replay', async () => {
    const history = (h.ctx.hub as unknown as { history: BallHistory }).history;
    const last = TOTAL;
    const spy = vi.spyOn(history, 'firstAfter').mockResolvedValueOnce(131); // was true a moment ago
    await h.ctx.database.db.execute(sql`delete from balls where seq <= 350`);
    history.sweep(Date.now() + 120_000);
    const f = await join(130);
    spy.mockRestore();
    f.ws.terminate();
    expect(f.seqs[0]).toBe(351);
    expect(f.seqs.at(-1)).toBe(last);
  });
});

import { describe, expect, it } from 'vitest';
import pino from 'pino';
import type { Ball } from '@krikbuzz/shared';
import { commentaryAllowance, gameShare, quotaDay } from '../../src/modules/ai/budget.js';
import { validateCommentary } from '../../src/modules/ai/commentary-check.js';
import phrases from '../../src/modules/ai/phrasebook.json' with { type: 'json' };
import { fill, KINDS, phraseFor, type PhraseKind, sampleBall } from '../../src/modules/ai/phrasebook.js';
import { AiClient, retryAfterMs, type LlmProvider } from '../../src/modules/ai/provider.js';

const log = pino({ level: 'silent' });

describe('daily budget', () => {
  /** Plays every game of a quota day; `watched(game)` says whether live commentary is wanted. */
  function playDay(watched: (game: number) => boolean) {
    const gameMs = 600_000;
    const perGame: number[] = [];
    let otherGames = 0;
    for (let g = 0; g < 144; g++) {
      const share = gameShare({ dailyRequests: 500, reserve: 100, gameMs, msLeft: 86_400_000 - g * gameMs, used: { fan: 0, otherGames } });
      const used = Math.min(share, watched(g) ? share : 0);
      perGame.push(used);
      otherGames += used;
    }
    return { perGame, total: otherGames };
  }

  it('gives every game of the day the same share, within one request, and never exceeds the quota', () => {
    const { perGame, total } = playDay(() => true);
    expect(total).toBe(400);
    expect(Math.max(...perGame) - Math.min(...perGame)).toBe(1);
    expect(Math.min(...perGame)).toBeGreaterThanOrEqual(2); // both innings summaries, in every game
  });

  it('passes what unwatched games leave unused on to later games', () => {
    const { perGame, total } = playDay((g) => g >= 100);
    expect(perGame[120]).toBeGreaterThanOrEqual(9); // 400 requests over the last 44 games
    expect(total).toBe(400);
  });

  it('takes chat and Ask traffic above the reserve out of the games, not out of the quota', () => {
    const base = { dailyRequests: 500, reserve: 100, gameMs: 1, msLeft: 1 };
    expect(gameShare({ ...base, used: { fan: 50, otherGames: 0 } })).toBe(400);
    expect(gameShare({ ...base, used: { fan: 300, otherGames: 0 } })).toBe(200);
    expect(gameShare({ ...base, used: { fan: 600, otherGames: 0 } })).toBe(0);
  });

  it('spreads live commentary over the game after keeping two requests for the summaries', () => {
    expect(commentaryAllowance(2, 1)).toBe(0);
    expect([0.01, 0.3, 0.5, 0.76, 1].map((p) => commentaryAllowance(6, p))).toEqual([1, 2, 2, 4, 4]);
  });

  it('follows the Pacific quota day', () => {
    expect(quotaDay(new Date('2026-12-22T07:59:00Z'))).toEqual({ day: '2026-12-21', msLeft: 60_000 });
    expect(quotaDay(new Date('2026-12-22T08:00:00Z'))).toEqual({ day: '2026-12-22', msLeft: 86_400_000 });
  });
});

describe('model failover', () => {
  const model = (name: string, fn: () => Promise<string>) => {
    const p = { name, calls: 0, complete: () => (p.calls++, fn()) };
    return p satisfies LlmProvider & { calls: number };
  };
  const fail = (status: number, wait?: number) => async () => {
    throw Object.assign(new Error(`HTTP ${status}`), { status, retryAfterMs: wait });
  };
  const client = (...ps: LlmProvider[]) => {
    let requests = 0;
    const c = new AiClient(ps, { timeoutMs: 1000, maxRetries: 1, maxRpm: 1000, onRequest: () => requests++ }, log);
    return { c, requests: () => requests };
  };
  const req = { task: 'commentary' as const, system: 's', user: 'u', maxTokens: 10, priority: 'high' as const };

  it('moves to the second model when the first is out of quota, and leaves the first alone', async () => {
    const a = model('a', fail(429, 5_000_000));
    const b = model('b', async () => 'hello');
    const { c, requests } = client(a, b);
    expect(await c.complete(req)).toBe('hello');
    expect(await c.complete(req)).toBe('hello');
    expect([a.calls, b.calls, requests()]).toEqual([1, 2, 3]);
    expect(c.status()).toMatchObject({ provider: 'b', state: 'ok' });
  });

  it('is unavailable, without calling anyone, while every model refuses', async () => {
    const a = model('a', fail(429, 60_000));
    const b = model('b', fail(503));
    const { c } = client(a, b);
    await expect(c.complete(req)).rejects.toThrow(/unavailable/);
    expect(c.available).toBe(false);
    await expect(c.complete(req)).rejects.toThrow(/unavailable/);
    expect([a.calls, b.calls]).toEqual([1, 1]);
  });

  it('reads the wait the provider asks for', () => {
    expect(retryAfterMs(null, '{"retryDelay": "5929s"}')).toBe(5_929_000);
    expect(retryAfterMs('12', '')).toBe(12_000);
    expect(retryAfterMs(null, 'no hint')).toBeUndefined();
  });
});

describe('commentary library', () => {
  const ball = {
    seq: 1, over: 2, ballInOver: 3, batter: 'Aarav Mehta', nonStriker: 'Kabir Rao', bowler: 'Ayaan Sheikh', batterRuns: 0, extras: 0, extraType: null, runs: 0,
    wicket: { kind: 'caught', playerOut: 'Aarav Mehta', fielder: 'Om Pareek' },
  } as unknown as Ball;

  it('every line passes the same validator as live AI commentary', () => {
    for (const kind of Object.keys(KINDS) as PhraseKind[]) {
      const lines = phrases[kind];
      const ball = sampleBall(kind);
      expect(lines.length, kind).toBeGreaterThanOrEqual(5);
      expect(lines.length % 7, `${kind}: step 7 must reach every line`).not.toBe(0);
      for (const l of lines) {
        expect(validateCommentary(fill(l, ball), ball), l).not.toBeNull();
        expect(fill(l, ball)).not.toMatch(/[{}]/);
        for (const n of KINDS[kind].needs) expect(l).toContain(n);
      }
    }
  });

  it('two balls in a row never get the same line', () => {
    for (let seq = 1; seq < 200; seq++) {
      const at = (s: number) => phraseFor({ ...ball, wicket: null, seq: s } as Ball);
      expect(at(seq)).not.toBe(at(seq + 1));
    }
  });
});

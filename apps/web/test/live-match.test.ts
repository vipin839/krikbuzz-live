import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Ball, MatchSummary } from '@krikbuzz/shared';
import { predictionWindowFor } from '../src/lib/cricket';
import { LiveMatch } from '../src/stores/live-match';

class FakeSocket {
  static all: FakeSocket[] = [];
  static OPEN = 1;
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public url: string) {
    FakeSocket.all.push(this);
  }
  send(d: string) {
    this.sent.push(d);
  }
  close() {
    this.readyState = 3;
    this.onclose?.();
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  emit(msg: unknown) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
}

const ball = (seq: number, over = 1, ballInOver = 1): Ball => ({
  seq, matchId: 'demo', cycle: 1, innings: 1, battingTeam: 'A', bowlingTeam: 'B', over, ballInOver, deliveryInOver: ballInOver,
  batter: 'x', nonStriker: 'y', bowler: 'z', batterRuns: 1, extras: 0, extraType: null, runs: 1, isLegal: true, wicket: null,
  score: { runs: seq, wickets: 0, legalBalls: seq, overs: '0.1', runRate: 6, target: null },
  commentary: null, commentaryStatus: 'pending', commentarySource: null, timestamp: new Date().toISOString(),
});

beforeEach(() => {
  FakeSocket.all = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.includes('/balls')) return new Response(JSON.stringify({ balls: [ball(1), ball(2), ball(3)] }));
    return new Response(JSON.stringify({ match: { lastSeq: 3 } }));
  }));
});
afterEach(() => vi.unstubAllGlobals());

async function started() {
  const m = new LiveMatch('demo');
  const release = m.acquire();
  await vi.waitFor(() => expect(FakeSocket.all).toHaveLength(1));
  FakeSocket.all[0]!.open();
  return { m, release, ws: FakeSocket.all[0]! };
}

describe('LiveMatch store', () => {
  it.each([
    [404, 'NOT_FOUND'],
    [400, 'BAD_REQUEST'], // "foo.bar" cannot be a match id
  ])('a match that does not exist (%i): says so, asks once and never opens a socket', async (status, code) => {
    const ask = vi.fn(async () => new Response(JSON.stringify({ error: { code, message: 'no such match' } }), { status }));
    vi.stubGlobal('fetch', ask);
    vi.useFakeTimers();
    const m = new LiveMatch('nope');
    const release = m.acquire();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(m.getState()).toMatchObject({ notFound: true, loaded: false });
    expect(m.getState().status).not.toBe('reconnecting');
    expect(ask).toHaveBeenCalledTimes(1);
    expect(FakeSocket.all).toHaveLength(0);
    release();
    vi.useRealTimers();
  });

  it.each([
    ['503', 503, '{}'],
    ['a 404 page from the host while the app restarts', 404, '<h1>404 Web Site not found</h1>'],
  ])('%s is not "no such match": it keeps trying and recovers', async (_name, status, page) => {
    const good = globalThis.fetch;
    let failures = 2;
    vi.stubGlobal('fetch', vi.fn((...a: Parameters<typeof fetch>) => (failures-- > 0 ? Promise.resolve(new Response(page, { status })) : good(...a))));
    vi.useFakeTimers();
    const m = new LiveMatch('demo');
    const release = m.acquire();
    await vi.advanceTimersByTimeAsync(500);
    expect(m.getState()).toMatchObject({ notFound: false, loaded: false });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(m.getState()).toMatchObject({ notFound: false, loaded: true });
    release();
    vi.useRealTimers();
  });

  it('loads a snapshot, then connects with since = last seq', async () => {
    const { m, ws, release } = await started();
    expect(ws.url).toContain('matchId=demo&since=3');
    expect(m.getState().balls.map((b) => b.seq)).toEqual([1, 2, 3]);
    expect(m.getState().status).toBe('live');
    release();
  });

  it('opened offline, loads history before the live balls once the connection returns', async () => {
    const online = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockRejectedValue(new TypeError('offline'));
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const m = new LiveMatch('demo');
    const release = m.acquire();
    await vi.waitFor(() => expect(m.getState().status).toBe('offline'));
    expect(FakeSocket.all).toHaveLength(0);
    vi.mocked(fetch).mockImplementation(online);
    onLine.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(FakeSocket.all).toHaveLength(1));
    expect(FakeSocket.all[0]!.url).toContain('since=3');
    expect(m.getState().balls).toHaveLength(3);
    release();
    onLine.mockRestore();
  });

  it('server unreachable while the browser says online: never live without history', async () => {
    vi.useFakeTimers();
    const online = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockRejectedValue(new TypeError('no route'));
    const m = new LiveMatch('demo');
    const release = m.acquire();
    await vi.advanceTimersByTimeAsync(2000);
    expect(FakeSocket.all).toHaveLength(0);
    expect(m.getState().status).toBe('reconnecting');
    vi.mocked(fetch).mockImplementation(online);
    await vi.advanceTimersByTimeAsync(5000);
    expect(FakeSocket.all).toHaveLength(1);
    expect(FakeSocket.all[0]!.url).toContain('since=3');
    expect(m.getState().balls).toHaveLength(3);
    release();
    vi.useRealTimers();
  });

  it('applies the next ball, ignores duplicates', async () => {
    const { m, ws, release } = await started();
    ws.emit({ type: 'ball', ...ball(4) });
    ws.emit({ type: 'ball', ...ball(4) });
    ws.emit({ type: 'ball', ...ball(2) });
    expect(m.getState().balls.map((b) => b.seq)).toEqual([1, 2, 3, 4]);
    expect(m.getState().lastSeq).toBe(4);
    release();
  });

  it('on a seq gap it does not apply the ball and reconnects with since = last applied seq', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      const { m, ws, release } = await started();
      ws.emit({ type: 'ball', ...ball(6) }); // 4 and 5 missing
      expect(m.getState().lastSeq).toBe(3);
      expect(m.getState().status).toBe('reconnecting');
      await vi.advanceTimersByTimeAsync(2000);
      expect(FakeSocket.all).toHaveLength(2);
      expect(FakeSocket.all[1]!.url).toContain('since=3');
      release();
    } finally {
      vi.useRealTimers();
    }
  });

  it('attaches commentary to the right ball', async () => {
    const { m, ws, release } = await started();
    ws.emit({ type: 'commentary', matchId: 'demo', seq: 2, commentary: 'Lovely shot', commentarySource: 'ai' });
    const b = m.getState().balls.find((x) => x.seq === 2)!;
    expect(b).toMatchObject({ commentary: 'Lovely shot', commentaryStatus: 'ready', commentarySource: 'ai' });
    release();
  });
});

describe('LiveMatch lifecycle (QA regressions)', () => {
  it('P1: leaving while a reconnect is pending and coming back still reconnects on the next drop', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval'] });
    try {
      const { m, ws, release } = await started();
      ws.close(); // drop -> reconnect timer pending
      release(); // fan leaves the match pages
      const again = m.acquire(); // and comes back
      await vi.waitFor(() => expect(FakeSocket.all.length).toBeGreaterThanOrEqual(2));
      const second = FakeSocket.all.at(-1)!;
      second.open();
      second.close(); // the next drop
      await vi.advanceTimersByTimeAsync(16_000); // longer than the maximum back-off
      expect(FakeSocket.all.length).toBeGreaterThanOrEqual(3); // it reconnected
      again();
    } finally {
      vi.useRealTimers();
    }
  });

  it('P1: leaving and returning while the snapshot loads opens exactly one socket', async () => {
    const m = new LiveMatch('demo');
    const r1 = m.acquire();
    r1(); // leave before the snapshot resolves
    const r2 = m.acquire();
    await vi.waitFor(() => expect(FakeSocket.all.length).toBeGreaterThanOrEqual(1));
    await new Promise((r) => setTimeout(r, 50));
    const open = FakeSocket.all.filter((s) => s.readyState !== 3);
    expect(open).toHaveLength(1);
    r2();
  });

  it('applies a server replay in one update and does not mark replayed balls as fresh', async () => {
    const { m, ws, release } = await started();
    let updates = 0;
    const off = m.subscribe(() => updates++);
    ws.emit({ type: 'hello', matchId: 'demo', serverSeq: 6, replayFrom: 3, instanceId: 'x' });
    for (const s of [4, 5, 6]) ws.emit({ type: 'ball', ...ball(s) });
    expect(m.getState().lastSeq).toBe(3); // buffered, not yet applied
    ws.emit({ type: 'replay_complete', matchId: 'demo', lastSeq: 6, replayed: 3 });
    expect(m.getState().balls.map((b) => b.seq)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(updates).toBe(1);
    expect(m.getState().freshSeq).toBeNull();
    off();
    release();
  });

  it('resyncs from a snapshot when the server seq goes backwards (database reset)', async () => {
    const { m, ws, release } = await started();
    ws.emit({ type: 'hello', matchId: 'demo', serverSeq: 1, replayFrom: 1, instanceId: 'x' });
    await vi.waitFor(() => expect(m.getState().loaded).toBe(true));
    expect(m.getState().balls.map((b) => b.seq)).toEqual([1, 2, 3]); // reloaded snapshot
    release();
  });
});

describe('predictionWindowFor', () => {
  const match = { lastSeq: 0, matchOvers: 20, predictionWindow: { cycle: 1, innings: 1, over: 1, status: 'open' } } as unknown as MatchSummary;
  it('during or right after over N the open over is N + 1', () => {
    expect(predictionWindowFor(ball(5, 3, 2), match)).toMatchObject({ innings: 1, over: 4 });
    expect(predictionWindowFor(ball(6, 3, 6), match)).toMatchObject({ innings: 1, over: 4 });
  });
  it('after the last over of the first innings it is innings 2 over 1', () => {
    expect(predictionWindowFor(ball(130, 20, 6), match)).toMatchObject({ innings: 2, over: 1 });
  });
  it('after the chase ends the next game opens at innings 1 over 1', () => {
    const end = { ...ball(250, 15, 2), innings: 2, score: { runs: 150, wickets: 4, legalBalls: 86, overs: '14.2', runRate: 10, target: 150 } };
    expect(predictionWindowFor(end, match)).toMatchObject({ cycle: 2, innings: 1, over: 1 });
  });
  it('uses the server window when the summary is newer than the last ball', () => {
    expect(predictionWindowFor(ball(5, 3, 2), { ...match, lastSeq: 9 } as MatchSummary)).toMatchObject({ over: 1 });
  });
});

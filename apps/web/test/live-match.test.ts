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
  it('loads a snapshot, then connects with since = last seq', async () => {
    const { m, ws, release } = await started();
    expect(ws.url).toContain('matchId=demo&since=3');
    expect(m.getState().balls.map((b) => b.seq)).toEqual([1, 2, 3]);
    expect(m.getState().status).toBe('live');
    release();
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
    const { m, ws, release } = await started();
    ws.emit({ type: 'ball', ...ball(6) }); // 4 and 5 missing
    expect(m.getState().lastSeq).toBe(3);
    expect(m.getState().status).toBe('reconnecting');
    await vi.runAllTimersAsync();
    expect(FakeSocket.all).toHaveLength(2);
    expect(FakeSocket.all[1]!.url).toContain('since=3');
    vi.useRealTimers();
    release();
  });

  it('attaches commentary to the right ball', async () => {
    const { m, ws, release } = await started();
    ws.emit({ type: 'commentary', matchId: 'demo', seq: 2, commentary: 'Lovely shot', commentarySource: 'ai' });
    const b = m.getState().balls.find((x) => x.seq === 2)!;
    expect(b).toMatchObject({ commentary: 'Lovely shot', commentaryStatus: 'ready', commentarySource: 'ai' });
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
  it('uses the server window when the summary is newer than the last ball', () => {
    expect(predictionWindowFor(ball(5, 3, 2), { ...match, lastSeq: 9 } as MatchSummary)).toMatchObject({ over: 1 });
  });
});

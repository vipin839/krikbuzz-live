import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import WebSocket from 'ws';
import type { ServerMessage } from '@krikbuzz/shared';
import { outbox } from '../../src/database/schema.js';
import { startHarness, sleep, waitFor, type Harness } from '../helpers.js';

let h: Harness;
const open: WebSocket[] = [];

interface Fan {
  ws: WebSocket;
  messages: ServerMessage[];
  seqs: () => number[];
  opened: Promise<void>;
}

function connect(query: string): Fan {
  const ws = new WebSocket(`${h.wsUrl}?${query}`);
  open.push(ws);
  const messages: ServerMessage[] = [];
  ws.on('message', (d) => messages.push(JSON.parse(String(d))));
  const opened = new Promise<void>((res, rej) => {
    ws.once('open', () => res());
    ws.once('error', rej);
  });
  return { ws, messages, opened, seqs: () => messages.filter((m) => m.type === 'ball').map((m) => (m as { seq: number }).seq) };
}

const bowl = (n: number) => (async () => {
  for (let i = 0; i < n; i++) await h.ctx.pipeline.bowl('demo');
})();

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

beforeAll(async () => {
  h = await startHarness();
});
afterEach(() => {
  for (const ws of open.splice(0)) ws.terminate();
});
afterAll(async () => h.close());

describe('M3 websocket', () => {
  it('rejects a bad path, unknown match and invalid since', async () => {
    for (const q of ['matchId=nope', 'matchId=demo&since=-3', 'matchId=demo&since=abc']) {
      const fan = connect(q);
      await expect(fan.opened).rejects.toThrow();
    }
  });

  it('a fresh client gets hello and then live balls with type "ball" and increasing seq', async () => {
    const fan = connect('matchId=demo');
    await fan.opened;
    await waitFor(() => fan.messages.some((m) => m.type === 'hello'));
    await bowl(3);
    await waitFor(() => fan.seqs().length === 3);
    expect(fan.seqs()).toEqual([1, 2, 3]);
    const ball = fan.messages.find((m) => m.type === 'ball')!;
    expect(ball).toMatchObject({ type: 'ball', seq: 1, matchId: 'demo', innings: 1, over: 1 });
    expect(ball).toHaveProperty('score.overs');
    expect(ball).toHaveProperty('timestamp');
  });

  it('every ball arrives with a line; the AI line follows as a separate message', async () => {
    const fan = connect('matchId=demo');
    await fan.opened;
    await waitFor(() => fan.messages.some((m) => m.type === 'hello'));
    await bowl(1);
    // Late lines of the previous test's balls may arrive first: wait for this ball's own line.
    const own = () => fan.messages.find((m) => m.type === 'commentary' && m.seq === fan.seqs()[0]);
    await waitFor(() => own() !== undefined);
    const ball = fan.messages.find((m) => m.type === 'ball') as { seq: number; commentary: string; commentaryStatus: string; commentarySource: string };
    const c = own() as { seq: number; commentary: string; commentarySource: string };
    expect(ball.commentaryStatus).toBe('pending'); // the ball did not wait for the LLM
    expect(ball.commentary.length).toBeGreaterThan(5); // and is never shown without text
    expect(ball.commentarySource).toBe('template');
    expect(c.seq).toBe(ball.seq);
    expect(c.commentary.length).toBeGreaterThan(5);
    expect(c.commentarySource).toBe('ai');
  });

  it('reconnect with since replays every missed ball in order, then continues live, no duplicates', async () => {
    const last = (await h.ctx.matches.get('demo')).lastSeq;
    const first = connect('matchId=demo');
    await first.opened;
    await bowl(2);
    await waitFor(() => first.seqs().length === 2);
    const lastSeen = first.seqs().at(-1)!;
    first.ws.terminate();

    await bowl(5); // missed while offline
    const back = connect(`matchId=demo&since=${lastSeen}`);
    await back.opened;
    await waitFor(() => back.messages.some((m) => m.type === 'replay_complete'));
    await bowl(2); // live again
    await waitFor(() => back.seqs().length === 7);
    expect(back.seqs()).toEqual(range(lastSeen + 1, last + 9));
    const types = back.messages.map((m) => m.type);
    expect(types.indexOf('replay_complete')).toBeGreaterThan(types.indexOf('hello'));
  });

  it('no ball is lost or duplicated when balls are committed during the replay (race)', async () => {
    await bowl(20);
    const start = (await h.ctx.matches.get('demo')).lastSeq;
    // Connect asking for a long history while the simulator keeps bowling concurrently.
    const fans = Array.from({ length: 10 }, () => connect(`matchId=demo&since=${start - 20}`));
    const bowling = bowl(15);
    await Promise.all(fans.map((f) => f.opened));
    await bowling;
    const end = start + 15;
    await waitFor(() => fans.every((f) => f.seqs().at(-1) === end));
    for (const f of fans) expect(f.seqs()).toEqual(range(start - 19, end));
  });

  it('50 clients each receive every ball', async () => {
    const fans = Array.from({ length: 50 }, () => connect('matchId=demo'));
    await Promise.all(fans.map((f) => f.opened));
    await waitFor(() => fans.every((f) => f.messages.some((m) => m.type === 'hello')));
    const from = (await h.ctx.matches.get('demo')).lastSeq + 1;
    await bowl(5);
    await waitFor(() => fans.every((f) => f.seqs().length === 5));
    for (const f of fans) expect(f.seqs()).toEqual(range(from, from + 4));
  });

  it('repairs a gap from the database if a published event is lost', async () => {
    const fan = connect('matchId=demo');
    await fan.opened;
    await waitFor(() => fan.messages.some((m) => m.type === 'hello'));
    await bowl(1);
    await waitFor(() => fan.seqs().length === 1);

    // Simulate a lost pub/sub message: stop the relay, bowl, and mark the ball's outbox row as
    // already published so it is never sent. Only the next ball reaches the hub.
    await h.ctx.relay.stop();
    const lost = await h.ctx.sim.bowlNext('demo');
    await h.ctx.database.db.update(outbox).set({ publishedAt: new Date() }).where(sql`${outbox.publishedAt} is null`);
    await h.ctx.relay.start();
    await bowl(1);

    await waitFor(() => fan.seqs().length === 3);
    expect(fan.seqs()).toEqual([lost.ball.seq - 1, lost.ball.seq, lost.ball.seq + 1]);
    expect(h.ctx.hub.stats.gapsRepaired).toBeGreaterThan(0);
  });

  it('caps very long replays and tells the client', async () => {
    const res = await fetch(`${h.baseUrl}/api/matches/demo`);
    const lastSeq = (await res.json()).match.lastSeq as number;
    // maxReplay defaults to 2000, so ask from 0 after shrinking the cap via a fresh hub option.
    (h.ctx.hub as unknown as { opts: { maxReplay: number } }).opts.maxReplay = 10;
    try {
      const fan = connect('matchId=demo&since=0');
      await fan.opened;
      await waitFor(() => fan.messages.some((m) => m.type === 'replay_complete'));
      const t = fan.messages.find((m) => m.type === 'replay_truncated') as { resumedFrom: number };
      expect(t.resumedFrom).toBe(lastSeq - 10);
      expect(fan.seqs()).toEqual(range(lastSeq - 9, lastSeq));
    } finally {
      (h.ctx.hub as unknown as { opts: { maxReplay: number } }).opts.maxReplay = 2000;
    }
  });

  it('responds to application-level ping', async () => {
    const fan = connect('matchId=demo');
    await fan.opened;
    fan.ws.send(JSON.stringify({ type: 'ping' }));
    await waitFor(() => fan.messages.some((m) => m.type === 'pong'));
  });

  it('chat messages are broadcast to the match room', async () => {
    const fan = connect('matchId=demo');
    await fan.opened;
    await waitFor(() => fan.messages.some((m) => m.type === 'hello'));
    const { token } = await (
      await fetch(`${h.baseUrl}/api/auth/signup`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: `ws-chat-${Date.now()}@test.io`, password: 'password123', name: 'Socket Fan' }),
      })
    ).json();
    await fetch(`${h.baseUrl}/api/matches/demo/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ text: 'hello stadium' }),
    });
    await waitFor(() => fan.messages.some((m) => m.type === 'chat'));
    const chat = fan.messages.find((m) => m.type === 'chat') as { message: { text: string } };
    expect(chat.message.text).toBe('hello stadium');
    await sleep(10);
  });
});

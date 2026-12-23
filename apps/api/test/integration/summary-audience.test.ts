import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { ServerMessage } from '@krikbuzz/shared';
import { MockProvider } from '../../src/modules/ai/mock-provider.js';
import type { CompletionRequest } from '../../src/modules/ai/provider.js';
import { sleep, startHarness, waitFor, type Harness } from '../helpers.js';

/** Writes valid summaries from the facts it is given; `bad` makes it invent a number. */
class Writer extends MockProvider {
  bad = false;
  /** how many of the next requests to refuse as a busy model does */
  refuse = 0;
  gate: Promise<void> | null = null;
  override async complete(req: CompletionRequest): Promise<string> {
    const out = await super.complete(req);
    if (!req.system.includes('[task:summary]')) return out;
    if (this.gate) await this.gate;
    if (this.refuse > 0) {
      this.refuse -= 1;
      throw Object.assign(new Error('HTTP 429'), { status: 429, retryAfterMs: 1000 });
    }
    const f = JSON.parse(req.user.replace('FACTS:\n', '')) as { batting_team: string; runs: number; wickets: number; fours: number };
    return JSON.stringify({
      summary: `${f.batting_team} finished on ${this.bad ? 98765 : f.runs} for ${f.wickets}.`,
      highlights: [`The total was ${f.runs}.`, `They lost ${f.wickets} wickets.`, `They hit ${f.fours} fours.`],
    });
  }
  get asked() {
    return this.calls.filter((c) => c.system.includes('[task:summary]')).length;
  }
}

let h: Harness;
let ai: Writer;
const fans: WebSocket[] = [];

async function start() {
  ai = new Writer();
  h = await startHarness({ AI_COMMENTARY_ONLY_WITH_VIEWERS: 'true' }, { aiProvider: ai });
}
async function arrive() {
  const ws = new WebSocket(`${h.wsUrl}?matchId=demo`);
  const messages: ServerMessage[] = [];
  ws.on('message', (d) => messages.push(JSON.parse(String(d)) as ServerMessage));
  fans.push(ws);
  await waitFor(() => messages.some((m) => m.type === 'hello'));
  return messages;
}
async function leave() {
  for (const ws of fans.splice(0)) ws.terminate();
  await waitFor(() => h.ctx.hub.viewers('demo') === 0);
}
const bowl = () => h.ctx.pipeline.bowl('demo');
const list = () => h.ctx.summaries.list('demo');
/** Bowls to the end of the current innings and waits for its summary. */
async function finishInnings() {
  const count = async () => (await h.ctx.summaries.list('demo', 100)).length;
  const before = await count();
  while ((await bowl()).completedInningsId === null);
  await waitFor(async () => (await count()) > before);
}

afterEach(async () => {
  await leave();
  await h.close();
});

describe('AI summaries only for games somebody watched', () => {
  it('spends nothing on an unwatched game, then rewrites the two newest summaries once a fan arrives', async () => {
    await start();
    for (let i = 0; i < 3; i++) await finishInnings();
    expect((await list()).map((s) => s.source)).toEqual(['template', 'template', 'template']);
    expect(ai.asked).toBe(0);

    const messages = await arrive();
    await bowl();
    await waitFor(() => messages.filter((m) => m.type === 'innings_summary').length === 2);
    const after = await list();
    expect(after.map((s) => s.source)).toEqual(['ai', 'ai', 'template']);
    expect(after[0]!.summary).toContain('finished on');
    expect(messages.filter((m) => m.type === 'innings_summary').map((m) => (m as { summary: unknown }).summary)).toEqual(after.slice(0, 2));
    expect(ai.asked).toBe(2);

    // Coming and going costs nothing more.
    for (let i = 0; i < 3; i++) {
      await leave();
      await bowl();
      await arrive();
      await bowl();
    }
    await sleep(100);
    const all = await h.ctx.summaries.list('demo', 100);
    expect(ai.asked).toBe(all.filter((s) => s.source === 'ai').length); // one request per innings, ever

    // The next fan, after more unwatched games, gets the same.
    await leave();
    await bowl();
    for (let i = 0; i < 4; i++) await finishInnings();
    expect((await list()).slice(0, 2).map((s) => s.source)).toEqual(['template', 'template']);
    const later = await arrive();
    await bowl();
    await waitFor(() => later.filter((m) => m.type === 'innings_summary').length === 2);
    expect((await list()).slice(0, 2).map((s) => s.source)).toEqual(['ai', 'ai']);
  });

  it('never holds back a ball while the model is writing', async () => {
    await start();
    await finishInnings();
    let release = () => {};
    ai.gate = new Promise((r) => (release = r));
    const messages = await arrive();
    const seqs = [];
    for (let i = 0; i < 3; i++) seqs.push((await bowl()).ball.seq);
    await waitFor(() => messages.filter((m) => m.type === 'ball').length === 3);
    expect(messages.filter((m) => m.type === 'ball').map((m) => (m as { seq: number }).seq)).toEqual(seqs);
    expect((await list())[0]!.source).toBe('template');
    expect(ai.asked).toBe(1); // and the balls did not start a second rewrite
    release();
    await waitFor(async () => (await list())[0]!.source === 'ai');
  });

  it('tries once more, for the same fan, after the model was busy', async () => {
    await start();
    await finishInnings();
    ai.refuse = 1;
    await arrive();
    await bowl();
    await waitFor(() => ai.asked === 1 && !h.ctx.ai.available);
    await bowl();
    await sleep(100);
    expect(ai.asked).toBe(1); // a refusing model is left alone
    await waitFor(() => h.ctx.ai.available);
    await bowl();
    await waitFor(async () => (await list())[0]!.source === 'ai');
    expect(ai.asked).toBe(2);
  });

  it('fills in a summary that a restart or a database error left out', async () => {
    await start();
    // Bowled without the pipeline: what is stored when the server stops right after the last ball.
    while ((await h.ctx.sim.bowlNext('demo')).completedInningsId === null);
    expect(await list()).toEqual([]);
    await h.ctx.leader.start();
    await waitFor(async () => (await list()).length === 1);
    expect((await list())[0]).toMatchObject({ cycle: 1, innings: 1, source: 'template' });

    // Not while the summary is already being written.
    let release = () => {};
    ai.gate = new Promise((r) => (release = r));
    await arrive();
    while ((await bowl()).completedInningsId === null);
    await waitFor(() => ai.asked === 2); // the rewrite of the first innings, then this one
    await h.ctx.summaries.fillMissing('demo');
    expect(ai.asked).toBe(2);
    release();
    await waitFor(async () => (await list()).filter((s) => s.source === 'ai').length === 2);
    expect((await list()).map((s) => s.innings)).toEqual([2, 1]);
    expect(ai.asked).toBe(2);
  });

  it('gives up after two unanswered requests, saves quota during an outage, and catches up afterwards', async () => {
    await start();
    await finishInnings();
    ai.refuse = 100;
    await arrive();
    for (let i = 0; i < 4; i++) {
      await bowl();
      await sleep(50);
      await waitFor(() => h.ctx.ai.available);
    }
    expect(ai.asked).toBe(2);
    expect((await list())[0]!.source).toBe('template');

    // Still refusing: the next innings gets one request, not two.
    await finishInnings();
    for (let i = 0; i < 3; i++) {
      await waitFor(() => h.ctx.ai.available);
      await bowl();
      await sleep(50);
    }
    expect(ai.asked).toBe(3);

    // Back again: the next innings is written by the AI, and so is the one the outage skipped.
    ai.refuse = 0;
    await finishInnings();
    await bowl();
    await waitFor(async () => (await list()).slice(0, 2).every((s) => s.source === 'ai'));
    expect(ai.asked).toBe(5);
    expect((await list()).map((s) => s.source)).toEqual(['ai', 'ai', 'template']);
  });

  it('writes an AI summary at the end of both innings, even when the fan left early in the game', async () => {
    await start();
    await arrive();
    await finishInnings();
    await bowl();
    await leave();
    await finishInnings();
    expect((await list()).map((s) => s.source)).toEqual(['ai', 'ai']);
    await finishInnings(); // first innings of the next game: nobody watched it
    expect((await list()).map((s) => s.source)).toEqual(['template', 'ai', 'ai']);
    expect(ai.asked).toBe(2);
  });

  it('keeps the checked summary when the AI invents a number, and does not ask again', async () => {
    await start();
    ai.bad = true;
    await finishInnings();
    const [before] = await list();
    for (let i = 0; i < 3; i++) {
      await arrive();
      await bowl();
      await waitFor(() => ai.asked === 1);
      await leave();
      await bowl();
    }
    await sleep(100);
    expect(ai.asked).toBe(1);
    expect(await list()).toEqual([before]);
  });
});

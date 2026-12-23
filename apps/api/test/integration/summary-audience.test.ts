import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { ServerMessage } from '@krikbuzz/shared';
import { MockProvider } from '../../src/modules/ai/mock-provider.js';
import type { CompletionRequest } from '../../src/modules/ai/provider.js';
import { sleep, startHarness, waitFor, type Harness } from '../helpers.js';

/** Writes valid summaries from the facts it is given; `bad` makes it invent a number. */
class Writer extends MockProvider {
  bad = false;
  override async complete(req: CompletionRequest): Promise<string> {
    const out = await super.complete(req);
    if (!req.system.includes('[task:summary]')) return out;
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
  const before = (await list()).length;
  while ((await bowl()).completedInningsId === null);
  await waitFor(async () => (await h.ctx.summaries.list('demo', 100)).length > before);
}

afterEach(async () => {
  await leave();
  await h.close();
});

describe('AI summaries only for games somebody watched', () => {
  it('spends nothing on an unwatched game, then rewrites the two shown summaries once a fan arrives', async () => {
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

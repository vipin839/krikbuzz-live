import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { aiUsage, balls } from '../../src/database/schema.js';
import { startHarness, type Harness } from '../helpers.js';

let h: Harness;
beforeAll(async () => {
  // A budget of almost nothing: the two summaries of a game use all of its share.
  h = await startHarness({ AI_DAILY_REQUESTS: '10', AI_DAILY_RESERVE: '0' });
});
afterAll(() => h.close());

const settled = async (n: number) => {
  for (let i = 0; i < 100; i++) {
    const rows = await h.ctx.database.db.select().from(balls).where(eq(balls.commentaryStatus, 'ready'));
    if (rows.length >= n) return rows;
    await new Promise((r) => setTimeout(r, 30));
  }
  throw new Error('commentary did not settle');
};

describe('AI budget with the real pipeline', () => {
  it('gives every ball a line without calling the model once the share is spent, and still counts fan requests', async () => {
    for (let i = 0; i < 8; i++) await h.ctx.pipeline.bowl('demo');
    const rows = await settled(8);
    expect(rows.every((r) => r.commentary && r.commentarySource === 'template')).toBe(true);
    expect(h.mock.calls.filter((c) => c.system.includes('commentary'))).toHaveLength(0);

    await h.ctx.moderation.check('what a match');
    await h.ctx.moderation.check('come on Cyclones');
    await expect
      .poll(async () => (await h.ctx.database.db.select().from(aiUsage).where(eq(aiUsage.kind, 'fan')))[0]?.requests)
      .toBe(2);
  });
});

describe('batching', () => {
  it('sends four balls in one request, and does not hold a lone ball past the wait', async () => {
    await h.close();
    h = await startHarness({ AI_COMMENTARY_BATCH_WAIT_MS: '600' });
    const requests = () => h.mock.calls.filter((c) => c.system.includes('commentary')).map((c) => (JSON.parse(c.user) as unknown[]).length);
    for (let i = 0; i < 4; i++) await h.ctx.pipeline.bowl('demo');
    const rows = await settled(4);
    expect(requests()).toEqual([4]);
    expect(rows.every((r) => r.commentarySource === 'ai')).toBe(true);

    await h.ctx.pipeline.bowl('demo');
    await settled(5);
    expect(requests()).toEqual([4, 1]);
  });
});

/**
 * Writes src/modules/ai/phrasebook.json: commentary lines created in advance by the configured model, for
 * balls that do not get a live AI line. Every line is filled in with sample names and must pass the same
 * validator as live commentary; invented details, digits and duplicates are dropped. Review the
 * result by hand: remove lines that claim more than one ball can tell ("once again", "another").
 *
 *   pnpm --filter @krikbuzz/api phrasebook        (reads AI_* from ../../.env)
 */
import { writeFileSync } from 'node:fs';
import type { Ball } from '@krikbuzz/shared';
import { loadEnv } from '../src/config/env.js';
import { validateCommentary } from '../src/modules/ai/commentary.js';
import { fill, KINDS } from '../src/modules/ai/phrasebook.js';
import { OpenAICompatibleProvider, parseJsonObject } from '../src/modules/ai/provider.js';

const env = loadEnv();
const provider = new OpenAICompatibleProvider(env.AI_BASE_URL!, env.AI_API_KEY!, env.AI_MODEL!);
const system = `You are a lively but strictly factual TV cricket commentator writing reusable one-line commentary (4-14 words).
Use the placeholders {bat} (batter's surname), {bowl} (bowler's surname) and, only if told, {fielder}. Never write real names or digits.
Say only what the described outcome tells you. Never mention the shot, line, length, pace, spin, edges, where the ball went, fielding positions,
the crowd, the score, the over, records, form, earlier balls or what happens next. Vary openings and rhythm. No emojis or quotes.
Reply with JSON only: {"lines":["...", ...]}.`;
const sample = { batter: 'Aarav Mehta', bowler: 'Ayaan Sheikh', nonStriker: 'Kabir Rao', batterRuns: 0, extras: 0, runs: 0, over: 4, ballInOver: 3, seq: 1, wicket: { kind: 'caught', playerOut: 'Aarav Mehta', fielder: 'Om Pareek' } } as unknown as Ball;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function ask(user: string): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await provider.complete({ system, user, maxTokens: 2500, temperature: 1, json: true, priority: 'low' }, AbortSignal.timeout(50_000));
    } catch (err) {
      if (attempt === 4) throw err;
      await sleep((err as { retryAfterMs?: number }).retryAfterMs ?? 3000);
    }
  }
}

const out: Record<string, string[]> = {};
// One at a time: free tiers also limit requests per minute.
for (const [kind, { describe, want, needs }] of Object.entries(KINDS)) {
  const raw = await ask(`Outcome: ${describe}. Write ${want + 8} different lines.${needs.length ? ` Each line must contain ${needs.join(' and ')}.` : ''}`);
  const lines = (parseJsonObject(raw)?.lines ?? []) as string[];
  const bare = (l: string) => l.replace(/\{(bat|bowl|fielder)\}/g, '');
  const good = [...new Set(lines.map((l) => l.trim()))].filter(
    (l) =>
      needs.every((n) => l.includes(n)) &&
      (needs.includes('{fielder}') || !l.includes('{fielder}')) &&
      !/[\d{}]/.test(bare(l)) &&
      validateCommentary(fill(l, sample), sample),
  );
  out[kind] = good.slice(0, want);
  console.log(kind, `${good.length} usable of ${lines.length}`);
}
const sorted = Object.fromEntries(Object.keys(KINDS).map((k) => [k, out[k]]));
writeFileSync(new URL('../src/modules/ai/phrasebook.json', import.meta.url), `${JSON.stringify(sorted, null, 2)}\n`);

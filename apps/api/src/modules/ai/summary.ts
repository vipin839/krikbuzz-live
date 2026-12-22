/**
 * G2: when an innings ends, store a short summary and exactly three highlights.
 * Facts come from the stored balls through the scorecard builder; the LLM may only rephrase them,
 * and its JSON is rejected if it contains a number or player that is not in the facts.
 */
import { asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { InningsSummary } from '@krikbuzz/shared';
import type { Db } from '../../database/client.js';
import { balls, innings, inningsSummaries, matchCycles } from '../../database/schema.js';
import { writeOutbox } from '../../events/outbox.js';
import type { Logger } from '../../utils/logger.js';
import { validateAnswer } from '../ask/ask.service.js';
import { buildInningsScorecard } from '../matches/scorecard.js';
import { AiUnavailableError, parseJsonObject, type AiClient } from './provider.js';

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

const SYSTEM = `[task:summary]
Summarise ONE completed cricket innings using ONLY the FACTS JSON.
Return JSON: {"summary": "<max 2 sentences>", "highlights": ["<h1>", "<h2>", "<h3>"]}
Exactly 3 highlights, each one sentence, each based on a different fact. Quote numbers exactly as given.
Never invent players, numbers, shots or events not present in FACTS.`;

const schema = z.object({ summary: z.string().min(10).max(400), highlights: z.array(z.string().min(5).max(200)).length(3) });

type SummaryFacts = Awaited<ReturnType<SummaryService['facts']>>;

export function deterministicSummary(f: NonNullable<SummaryFacts>): { summary: string; highlights: string[] } {
  const top = f.top_batters[0];
  const bowl = f.top_bowlers[0];
  const summary =
    `${f.batting_team} made ${f.runs}/${f.wickets} in ${f.overs} overs at ${f.run_rate} an over.` +
    (f.result ? ` ${f.result}.` : f.target_set ? ` Target: ${f.target_set}.` : '');
  const highlights = [
    top ? `${top.name} top-scored with ${top.runs} off ${top.balls} balls.` : `No batter passed zero.`,
    bowl && bowl.wickets > 0 ? `${bowl.name} took ${plural(bowl.wickets, 'wicket')} for ${bowl.runs} runs.` : `No bowler took a wicket.`,
    f.best_over
      ? `The biggest over was over ${f.best_over.over}, bowled by ${f.best_over.bowler}, which went for ${plural(f.best_over.runs, 'run')}.`
      : `${plural(f.fours, 'four')} and ${f.sixes} six${f.sixes === 1 ? '' : 'es'} were hit.`,
  ];
  return { summary, highlights };
}

export class SummaryService {
  constructor(
    private db: Db,
    private ai: AiClient,
    private log: Logger,
    private onWritten: () => void,
  ) {}

  async facts(inningsId: number) {
    const [inn] = await this.db.select().from(innings).where(eq(innings.id, inningsId));
    if (!inn || inn.status !== 'completed') return null;
    const [cycle] = await this.db.select().from(matchCycles).where(eq(matchCycles.id, inn.cycleId));
    const rows = await this.db.select().from(balls).where(eq(balls.inningsId, inningsId)).orderBy(asc(balls.seq));
    const card = buildInningsScorecard({ ...inn }, rows, null);
    const perOver = new Map<number, { runs: number; bowler: string }>();
    for (const r of rows) {
      const o = perOver.get(r.overNumber) ?? { runs: 0, bowler: r.bowler };
      o.runs += r.totalRuns;
      perOver.set(r.overNumber, o);
    }
    const best = [...perOver.entries()].sort((a, b) => b[1].runs - a[1].runs)[0];
    return {
      inn,
      cycleNumber: cycle?.cycleNumber ?? 0,
      batting_team: inn.battingTeam,
      bowling_team: inn.bowlingTeam,
      innings: inn.inningsNumber,
      runs: inn.runs,
      wickets: inn.wickets,
      overs: card.score.overs,
      run_rate: card.score.runRate,
      extras: card.extras.total,
      fours: card.batting.reduce((a, b) => a + b.fours, 0),
      sixes: card.batting.reduce((a, b) => a + b.sixes, 0),
      target_set: inn.inningsNumber === 1 ? inn.runs + 1 : null,
      result: inn.inningsNumber === 2 ? (cycle?.result ?? null) : null,
      top_batters: [...card.batting].sort((a, b) => b.runs - a.runs).slice(0, 3).map((b) => ({ name: b.name, runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes })),
      top_bowlers: [...card.bowling].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs).slice(0, 3).map((b) => ({ name: b.name, wickets: b.wickets, runs: b.runs, overs: b.overs })),
      best_over: best ? { over: best[0], bowler: best[1].bowler, runs: best[1].runs } : null,
    };
  }

  async generate(inningsId: number): Promise<void> {
    const [existing] = await this.db.select({ id: inningsSummaries.id }).from(inningsSummaries).where(eq(inningsSummaries.inningsId, inningsId));
    if (existing) return;
    const f = await this.facts(inningsId);
    if (!f) return;
    const { inn, cycleNumber, ...promptFacts } = f;

    let out = deterministicSummary(f);
    let source: 'ai' | 'template' = 'template';
    if (this.ai.enabled) {
      try {
        const raw = await this.ai.complete({
          system: SYSTEM,
          user: `FACTS:\n${JSON.stringify(promptFacts)}`,
          maxTokens: 300,
          temperature: 0.5,
          json: true,
          priority: 'high',
          timeoutMs: 10_000,
          usage: { kind: 'summary', matchId: inn.matchId, cycle: cycleNumber },
        });
        const parsed = schema.safeParse(parseJsonObject(raw));
        const asFacts = promptFacts as unknown as Parameters<typeof validateAnswer>[1];
        if (parsed.success && [parsed.data.summary, ...parsed.data.highlights].every((t) => validateAnswer(t, asFacts, ''))) {
          out = parsed.data;
          source = 'ai';
        } else {
          this.log.warn({ inningsId }, 'innings summary failed validation, using deterministic summary');
        }
      } catch (err) {
        if (!(err instanceof AiUnavailableError)) throw err;
      }
    }

    const summary: InningsSummary = {
      matchId: inn.matchId,
      cycle: cycleNumber,
      innings: inn.inningsNumber,
      battingTeam: inn.battingTeam,
      summary: out.summary,
      highlights: out.highlights,
      source,
      createdAt: new Date().toISOString(),
    };
    const inserted = await this.db.transaction(async (tx) => {
      const rows = await tx
        .insert(inningsSummaries)
        .values({
          inningsId,
          matchId: inn.matchId,
          cycleNumber,
          inningsNumber: inn.inningsNumber,
          battingTeam: inn.battingTeam,
          summary: out.summary,
          highlights: out.highlights,
          source,
        })
        .onConflictDoNothing()
        .returning({ id: inningsSummaries.id });
      if (rows.length) await writeOutbox(tx, inn.matchId, { type: 'innings_summary', summary });
      return rows.length > 0;
    });
    if (inserted) this.onWritten();
  }

  async list(matchId: string, limit = 6): Promise<InningsSummary[]> {
    const rows = await this.db.select().from(inningsSummaries).where(eq(inningsSummaries.matchId, matchId)).orderBy(desc(inningsSummaries.id)).limit(limit);
    return rows.map((r) => ({
      matchId: r.matchId,
      cycle: r.cycleNumber,
      innings: r.inningsNumber,
      battingTeam: r.battingTeam,
      summary: r.summary,
      highlights: r.highlights,
      source: r.source === 'ai' ? 'ai' : 'template',
      createdAt: r.createdAt.toISOString(),
    }));
  }
}


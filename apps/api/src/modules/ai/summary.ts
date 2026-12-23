/**
 * G2: when an innings ends, store a short summary and exactly three highlights.
 * Facts come from the stored balls through the scorecard builder; the LLM may only rephrase them,
 * and its JSON is rejected if it contains a number or player that is not in the facts.
 *
 * The free AI quota is spent on games somebody watched. An innings of an unwatched game gets the
 * deterministic summary; when a fan arrives, the two newest summaries are rewritten by the LLM.
 */
import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Ball, InningsSummary } from '@krikbuzz/shared';
import type { Db } from '../../database/client.js';
import { balls, innings, inningsSummaries, matchCycles } from '../../database/schema.js';
import { writeOutbox } from '../../events/outbox.js';
import type { Logger } from '../../utils/logger.js';
import { validateAnswer } from '../ask/ask.service.js';
import { buildInningsScorecard } from '../matches/scorecard.js';
import { AiUnavailableError, parseJsonObject, type AiClient } from './provider.js';

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

const SYSTEM = `Summarise ONE completed cricket innings using ONLY the FACTS JSON.
Return JSON: {"summary": "<max 2 sentences>", "highlights": ["<h1>", "<h2>", "<h3>"]}
Exactly 3 highlights, each one sentence, each based on a different fact. Quote numbers exactly as given.
Never invent players, numbers, shots or events not present in FACTS.`;

/** Rewritten when a fan arrives: the newest summaries, as many as the Live page shows (the Ask page lists older ones too). */
const NEWEST = 2;
/** Requests per innings. The second is only for when the first got no answer (model busy or timed out). */
const MAX_ASKS = 2;

const schema = z.object({ summary: z.string().min(10).max(400), highlights: z.array(z.string().min(5).max(200)).length(3) });

type SummaryFacts = Awaited<ReturnType<SummaryService['facts']>>;

function deterministicSummary(f: NonNullable<SummaryFacts>): { summary: string; highlights: string[] } {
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

const toDto = (r: typeof inningsSummaries.$inferSelect): InningsSummary => ({
  matchId: r.matchId,
  cycle: r.cycleNumber,
  innings: r.inningsNumber,
  battingTeam: r.battingTeam,
  summary: r.summary,
  highlights: r.highlights,
  source: r.source === 'ai' ? 'ai' : 'template',
  createdAt: r.createdAt.toISOString(),
});

export class SummaryService {
  /** The latest game of each match that somebody watched. */
  private watchedGame = new Map<string, number>();
  /** Matches being watched whose newest summaries need no more work until the next arrival. */
  private upToDate = new Set<string>();
  private rewriting = new Set<string>();
  /** Requests spent per innings, so fans coming and going never cost more than MAX_ASKS. */
  private asks = new Map<number, number>();
  /** A second request got no answer either: only first requests until the model answers again, to save the quota. */
  private outage = false;
  /** Innings whose summary is being written right now. */
  private generating = new Set<number>();

  constructor(
    private db: Db,
    private ai: AiClient,
    private log: Logger,
    private opts: {
      /** AI only for games somebody watched: saves the provider quota */
      onlyWithViewers: boolean;
      hasViewers: (matchId: string) => boolean;
      onWritten: () => void;
    },
  ) {}

  /** Called after every ball, before `generate`: notes who is watching. */
  async onBall(ball: Ball): Promise<void> {
    if (!this.opts.onlyWithViewers) return;
    if (!this.opts.hasViewers(ball.matchId)) {
      this.upToDate.delete(ball.matchId);
      return;
    }
    this.watchedGame.set(ball.matchId, ball.cycle);
    // While every model refuses, the next balls try again.
    if (this.upToDate.has(ball.matchId) || this.rewriting.has(ball.matchId) || !this.ai.available) return;
    this.rewriting.add(ball.matchId);
    this.upToDate.add(ball.matchId);
    let done = false;
    try {
      done = await this.rewriteNewest(ball.matchId);
    } finally {
      this.rewriting.delete(ball.matchId);
      if (!done) this.upToDate.delete(ball.matchId);
    }
  }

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

  /** Writes the summary of a completed innings, once. */
  async generate(inningsId: number): Promise<void> {
    if (this.generating.has(inningsId)) return;
    this.generating.add(inningsId);
    try {
      await this.write(inningsId);
    } finally {
      this.generating.delete(inningsId);
    }
  }

  /** Housekeeping: a restart or a database error at the end of an innings must not leave it without a summary. */
  async fillMissing(matchId: string): Promise<void> {
    const newest = await this.db
      .select({ id: innings.id, summaryId: inningsSummaries.id })
      .from(innings)
      .leftJoin(inningsSummaries, eq(inningsSummaries.inningsId, innings.id))
      .where(and(eq(innings.matchId, matchId), eq(innings.status, 'completed')))
      .orderBy(desc(innings.id))
      .limit(NEWEST);
    for (const i of newest.reverse()) if (i.summaryId === null) await this.generate(i.id);
  }

  private async write(inningsId: number): Promise<void> {
    const [existing] = await this.db.select({ id: inningsSummaries.id }).from(inningsSummaries).where(eq(inningsSummaries.inningsId, inningsId));
    if (existing) return;
    const f = await this.facts(inningsId);
    if (!f) return;
    const { inn, cycleNumber } = f;

    // ">=": the first ball of the next game may already have been bowled while the facts were read.
    const watched = !this.opts.onlyWithViewers || (this.watchedGame.get(inn.matchId) ?? -1) >= cycleNumber;
    const written = watched ? await this.askModel(f) : null;
    const out = written ?? deterministicSummary(f);
    const source = written ? 'ai' : 'template';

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
    if (!written) this.upToDate.delete(inn.matchId); // let the next watched ball look again: see onBall
    if (inserted) this.opts.onWritten();
  }

  /** The LLM's summary of these facts, or null if it is unavailable or says something the facts do not. */
  private async askModel(f: NonNullable<SummaryFacts>) {
    const { inn, cycleNumber, ...promptFacts } = f;
    const asks = this.asks.get(inn.id) ?? 0;
    if (!this.ai.available || this.spent(inn.id)) return null;
    this.asks.set(inn.id, asks + 1);
    try {
      const raw = await this.ai.complete({
        task: 'summary',
        system: SYSTEM,
        user: `FACTS:\n${JSON.stringify(promptFacts)}`,
        maxTokens: 300,
        temperature: 0.5,
        json: true,
        priority: 'high',
        timeoutMs: 10_000,
        usage: { kind: 'summary', matchId: inn.matchId, cycle: cycleNumber },
      });
      if (this.outage) {
        this.outage = false;
        this.upToDate.delete(inn.matchId); // summaries skipped during the outage get their second request
      }
      const parsed = schema.safeParse(parseJsonObject(raw));
      const asFacts = promptFacts as unknown as Parameters<typeof validateAnswer>[1];
      if (parsed.success && [parsed.data.summary, ...parsed.data.highlights].every((t) => validateAnswer(t, asFacts, ''))) return parsed.data;
      this.asks.set(inn.id, MAX_ASKS); // it answered: asking again would only spend more
      this.log.warn({ inningsId: inn.id }, 'innings summary failed validation, using deterministic summary');
    } catch (err) {
      if (!(err instanceof AiUnavailableError)) throw err;
      if (!err.sent) this.asks.set(inn.id, asks);
      else if (asks > 0) this.outage = true;
    }
    return null;
  }

  private spent(inningsId: number): boolean {
    return (this.asks.get(inningsId) ?? 0) >= (this.outage ? 1 : MAX_ASKS);
  }

  /** Somebody started watching: give the newest summaries the LLM's wording. False = try again at the next ball. */
  private async rewriteNewest(matchId: string): Promise<boolean> {
    let done = true;
    const newest = await this.db.select().from(inningsSummaries).where(eq(inningsSummaries.matchId, matchId)).orderBy(desc(inningsSummaries.inningsId)).limit(NEWEST);
    for (const row of newest) {
      if (row.source === 'ai' || this.spent(row.inningsId)) continue;
      const f = await this.facts(row.inningsId);
      const out = f && (await this.askModel(f));
      if (!out) {
        if (f && !this.spent(row.inningsId)) done = false;
        continue;
      }
      const updated = await this.db.transaction(async (tx) => {
        const [r] = await tx
          .update(inningsSummaries)
          .set({ summary: out.summary, highlights: out.highlights, source: 'ai' })
          .where(and(eq(inningsSummaries.id, row.id), eq(inningsSummaries.source, 'template')))
          .returning();
        if (r) await writeOutbox(tx, matchId, { type: 'innings_summary', summary: toDto(r) });
        return r !== undefined;
      });
      if (updated) this.opts.onWritten();
    }
    return done;
  }

  async list(matchId: string, limit = 6): Promise<InningsSummary[]> {
    const rows = await this.db.select().from(inningsSummaries).where(eq(inningsSummaries.matchId, matchId)).orderBy(desc(inningsSummaries.inningsId)).limit(limit);
    return rows.map(toDto);
  }
}


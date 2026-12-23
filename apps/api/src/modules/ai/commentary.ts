/**
 * One line of commentary per ball, generated AFTER the ball has been committed and broadcast.
 * Nothing here is on the live path: the ball reaches fans first, the line follows as a
 * `commentary` message.
 *
 * The free quota cannot pay for a request per ball (about 34,000 balls a day), so:
 *  - live lines: a few balls travel in ONE request, as often as the game's share of the daily quota
 *    allows (budget.ts) and only while someone is watching;
 *  - every other ball gets a line at once from a library of lines written by AI in advance
 *    (phrasebook.ts), filled in with that ball's names and shown as "Auto", never as live AI.
 *
 * Each line may only say what its own ball records (commentary-check.ts). Rejected, failed or stale balls get
 * their library line instead.
 */
import { and, eq, lt, sql } from 'drizzle-orm';
import type { Ball, CommentarySource } from '@krikbuzz/shared';
import type { Db } from '../../database/client.js';
import { balls } from '../../database/schema.js';
import { writeOutbox } from '../../events/outbox.js';
import { toBallDto } from '../matches/ball-dto.js';
import type { Logger } from '../../utils/logger.js';
import { z } from 'zod';
import { validateCommentary } from './commentary-check.js';
import { phraseFor } from './phrasebook.js';
import { AiUnavailableError, parseJsonObject, type AiClient } from './provider.js';

export const COMMENTARY_SYSTEM = `You are a lively but strictly factual TV cricket commentator. You receive a JSON array of deliveries.
For EACH delivery write ONE line (6-18 words) about that delivery only, using only that object's fields.
Reply with JSON only: {"lines":[{"id":<id>,"line":"..."}]} with one entry per input id.
You know ONLY: the bowler, the batter, runs off the bat, extras and their type, and the wicket (how, who, fielder).
Never describe the shot, line, length or pace of the ball, where it went, fielding positions, the score, the over,
records, form, or anything else that is not in that delivery's object.
You do not know what happened before this ball or what comes next, so never write "off the mark", "get going", "another",
"again", "more", "remains", "finally", "new batter", "welcomed", "starts" or anything about the over, spell or pressure.
Never say how it was played, run or bowled (no "pushes", "works", "beats", "quick", "easily", "cleanly"): say takes, scores,
hits or cannot score. The bowler bowls, the batter faces. Extras belong to the team, not to the batter.
A batter who is out may have many runs, so never "out without scoring".
Use surnames. Vary your wording. No emojis, hashtags or quotes.
Examples:
{"batter":"Kabir Rao","bowler":"Laksh Chauhan","runs_off_bat":4} -> FOUR! Rao finds the rope off Chauhan.
{"batter":"Aarav Mehta","bowler":"Om Pareek","runs_off_bat":0} -> Pareek keeps Mehta quiet, dot ball.
{"batter":"Ishaan Kulkarni","bowler":"Veer Bishnoi","wicket":{"how":"bowled"}} -> Bowled him! Bishnoi breaks through and Kulkarni has to go.
{"bowler":"Ayaan Sheikh","extra_type":"wide","extras":1} -> Sheikh loses his radar, wide called.`;

/** Only what this ball records. No over or score, so the model cannot misread them. */
export function promptFields(b: Ball) {
  return {
    batter: b.batter,
    bowler: b.bowler,
    runs_off_bat: b.batterRuns,
    ...(b.extraType ? { extra_type: b.extraType, extras: b.extras } : {}),
    ...(b.wicket ? { wicket: { how: b.wicket.kind.replace('_', ' '), batter_out: b.wicket.playerOut, fielder: b.wicket.fielder } } : {}),
  };
}

interface Job {
  ball: Ball;
  queuedAt: number;
}

/** Four balls are ten seconds of play: more would save quota but leave the first ball without a line for too long. */
const BATCH_TARGET = 4;
const BATCH_MAX = 8;
const STALE_MS = 15_000;

const batchReply = z.object({ lines: z.array(z.object({ id: z.coerce.number(), line: z.string() })) });

export class CommentaryService {
  private queue: Job[] = [];
  private working = false;
  private retryTimer: NodeJS.Timeout | null = null;

  constructor(
    private db: Db,
    private ai: AiClient,
    private log: Logger,
    private opts: {
      /** AI only while someone is watching: saves the provider quota */
      onlyWithViewers: boolean;
      hasViewers: (matchId: string) => boolean;
      /** how long the first ball may wait for others to share its request */
      batchWaitMs: number;
      withinBudget: (ball: Ball) => Promise<boolean>;
      onWritten: () => void;
    },
  ) {}

  enqueue(ball: Ball): void {
    this.queue.push({ ball, queuedAt: Date.now() });
    this.pump();
  }

  private pump() {
    if (this.working || this.queue.length === 0) return;
    this.working = true;
    void this.drain()
      .catch((err) => this.log.error({ err }, 'commentary worker failed'))
      .finally(() => {
        this.working = false;
        if (this.queue.length > 0 && !this.retryTimer) this.pump();
      });
  }

  /** One batch per pass. Called again by pump() while balls are waiting. */
  private async drain() {
    // Stale balls never wait for the model: they get their template line now.
    const now = Date.now();
    const stale = this.queue.filter((j) => now - j.queuedAt > STALE_MS);
    this.queue = this.queue.filter((j) => now - j.queuedAt <= STALE_MS);
    for (const j of stale) await this.write(j.ball, phraseFor(j.ball), 'template');

    const batch = this.queue.slice(0, BATCH_MAX);
    if (batch.length === 0) return;
    const matchId = batch[0]!.ball.matchId;
    const watched = !this.opts.onlyWithViewers || this.opts.hasViewers(matchId);
    const useAi = this.ai.available && watched && (await this.opts.withinBudget(batch[0]!.ball));
    if (!useAi) {
      this.queue = this.queue.slice(batch.length);
      for (const j of batch) await this.write(j.ball, phraseFor(j.ball), 'template');
      return;
    }

    const waited = Date.now() - batch[0]!.queuedAt;
    if (batch.length < BATCH_TARGET && waited < this.opts.batchWaitMs) return this.retryIn(this.opts.batchWaitMs - waited);

    let lines: Map<number, string>;
    try {
      lines = await this.generate(batch.map((j) => j.ball));
    } catch (err) {
      if (!(err instanceof AiUnavailableError)) throw err;
      if (/budget/.test(err.message)) {
        // Out of request budget: keep the balls queued and try again shortly (they go stale to templates).
        return this.retryIn(1500);
      }
      lines = new Map(); // provider failure: templates for this batch
    }
    this.queue = this.queue.slice(batch.length);
    for (const { ball } of batch) {
      const line = lines.get(ball.seq);
      const valid = line ? validateCommentary(line, ball) : null;
      if (line && !valid) this.log.info({ seq: ball.seq, line }, 'commentary rejected by validator, using template');
      await this.write(ball, valid ?? phraseFor(ball), valid ? 'ai' : 'template');
    }
  }

  private retryIn(ms: number) {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.pump();
    }, ms);
  }

  private async generate(batch: Ball[]): Promise<Map<number, string>> {
    const out = await this.ai.complete({
      task: 'commentary',
      system: COMMENTARY_SYSTEM,
      user: JSON.stringify(batch.map((b) => ({ id: b.seq, ...promptFields(b) }))),
      maxTokens: 60 * batch.length,
      temperature: 0.8,
      json: true,
      priority: 'low',
      timeoutMs: 6000,
      usage: { kind: 'commentary', matchId: batch[0]!.matchId, cycle: batch[0]!.cycle },
    });
    const parsed = batchReply.safeParse(parseJsonObject(out));
    if (!parsed.success) {
      this.log.info({ out: out.slice(0, 300) }, 'commentary batch reply unusable');
      return new Map();
    }
    return new Map(parsed.data.lines.map((l) => [l.id, l.line]));
  }

  private async write(ball: Ball, line: string, source: CommentarySource) {
    const updated = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(balls)
        .set({
          commentary: line,
          commentaryStatus: 'ready',
          commentarySource: source,
          commentaryAttempts: sql`${balls.commentaryAttempts} + 1`,
        })
        .where(and(eq(balls.matchId, ball.matchId), eq(balls.seq, ball.seq), eq(balls.commentaryStatus, 'pending')))
        .returning({ id: balls.id });
      if (rows.length === 0) return false; // already written (e.g. recovery raced us)
      await writeOutbox(tx, ball.matchId, { type: 'commentary', matchId: ball.matchId, seq: ball.seq, commentary: line, commentarySource: source });
      return true;
    });
    if (updated) this.opts.onWritten();
  }

  async recoverPending(matchId: string, olderThan: Date): Promise<number> {
    const rows = await this.db
      .select()
      .from(balls)
      .where(and(eq(balls.matchId, matchId), eq(balls.commentaryStatus, 'pending'), lt(balls.createdAt, olderThan)))
      .limit(500);
    for (const r of rows) {
      const b = toBallDto(r);
      await this.write(b, phraseFor(b), 'template');
    }
    return rows.length;
  }

  get pending(): number {
    return this.queue.length;
  }
}


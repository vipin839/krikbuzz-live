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
 * Grounding: each line is generated from its own ball's fields only and validated on its own — a line
 * that mentions a number, a player or a detail (shot, length, field position) not in that ball, or claims
 * something about earlier balls, is rejected. Rejected, failed or stale balls get their library line instead.
 */
import { and, eq, lt, sql } from 'drizzle-orm';
import type { Ball, CommentarySource } from '@krikbuzz/shared';
import type { Db } from '../../database/client.js';
import { balls } from '../../database/schema.js';
import { writeOutbox } from '../../events/outbox.js';
import { ALL_PLAYERS } from '../../simulator/teams.js';
import { toBallDto } from '../matches/ball-dto.js';
import type { Logger } from '../../utils/logger.js';
import { z } from 'zod';
import { phraseFor } from './phrasebook.js';
import { AiUnavailableError, parseJsonObject, type AiClient } from './provider.js';

const SYSTEM = `[task:commentary]
You are a lively but strictly factual TV cricket commentator. You receive a JSON array of deliveries.
For EACH delivery write ONE line (6-18 words) about that delivery only, using only that object's fields.
Reply with JSON only: {"lines":[{"id":<id>,"line":"..."}]} with one entry per input id.
You know ONLY: the bowler, the batter, runs off the bat, extras and their type, and the wicket (how, who, fielder).
Never describe the shot, line, length or pace of the ball, where it went, fielding positions, the score, the over,
records, form, or anything else that is not in that delivery's object.
You do not know what happened before this ball or what comes next, so never write "off the mark", "get going", "another", "again",
"more", "remains", "finally", "new batter", "welcomed", "starts" or anything about the over, spell or pressure. The bowler bowls, the batter faces. Use surnames. Vary your wording. No emojis, hashtags or quotes.
Examples:
{"batter":"Kabir Rao","bowler":"Laksh Chauhan","runs_off_bat":4} -> FOUR! Rao finds the rope off Chauhan.
{"batter":"Aarav Mehta","bowler":"Om Pareek","runs_off_bat":0} -> Pareek keeps Mehta quiet, dot ball.
{"batter":"Ishaan Kulkarni","bowler":"Veer Bishnoi","wicket":{"how":"bowled"}} -> Bowled him! Bishnoi breaks through and Kulkarni has to go.
{"bowler":"Ayaan Sheikh","extra_type":"wide","extras":1} -> Sheikh loses his radar, wide called.`;

/** A line from the library for this kind of ball, filled in with this ball's names and runs. */
export const templateCommentary = phraseFor;

/**
 * Words that describe things the ball data cannot know (shot type, length, field position).
 * A line using them is an invention, so it is rejected and the template is used instead.
 */
const INVENTED_DETAIL =
  /\b(cover|covers|mid-?wicket|mid-?on|mid-?off|point|square|fine leg|third man|long-?on|long-?off|slip|slips|gully|keeper's|yorker|bouncer|length|full toss|half-volley|short (?:ball|one|of)|drives?|driven|pull(?:s|ed)?|cuts?|sweeps?|swept|flick(?:s|ed)?|edge[sd]?|lofted|outside off|leg side|off side|straight|pace|spin|turn|over the bowler)\b/i;

/**
 * Claims about what happened before this ball (or comes after it). The model sees one ball, so it cannot know:
 * on the live link it wrote "off the mark" for a batter on 29.
 */
const OTHER_BALLS =
  /\b(off the mark|going|start(?:s|ed|ing)?|beg[iau]n(?:s|ning)?|open(?:s|ed|ing)|another|again|more|yet|still|finally|at last|remain(?:s|ed|ing)?|stay(?:s|ed|ing)|continu(?:es|ed|ing)|spell|sequence|innings|(?:the|this|that|his|an|new|last) over|welcom(?:es|ed|ing)|greet(?:s|ed|ing)|new|incoming|pressure|momentum|milestone|maiden|hat-?trick|half-century|century|fifty|duck|partnership|consecutive|successive|in a row|back[- ]to[- ]back|(?:bounce|fight|hit|come|storm)(?:s|ing)? back|first|second|third)\b(?! man)/i;
/** What the batter did with the ball beyond the runs: as unknown as the shot itself. */
const INVENTED_ACTION = /\b(push(?:es|ed|ing)?|punch(?:es|ed|ing)?|nudg(?:es|ed|ing)|clip(?:s|ped|ping)|block(?:s|ed|ing)?|defend(?:s|ed|ing)?|defensive(?:ly)?|works|worked|beats|beaten|miss(?:es|ed))\b/i;

const names = (full: string, not: string) => [full, ...full.split(' ').filter((p) => !not.split(' ').includes(p))].join('|');
/** "Iyer faces Chauhan" when Iyer is the bowler: batter and bowler swapped. */
function rolesSwapped(text: string, b: Ball): boolean {
  const bat = names(b.batter, b.bowler);
  const bowl = names(b.bowler, b.batter);
  return (
    new RegExp(`\\b(?:face|faces|faced|facing) (?:${bat})\\b`).test(text) ||
    new RegExp(`\\b(?:${bowl}) (?:faces|scores|collects|plays|rotates|picks up|takes (?:a (?:quick )?single|(?:one|two|three|four|six) runs?))\\b`).test(text) ||
    new RegExp(`\\b(?:${bat}) (?:bowls|delivers|concedes|restricts|yields)\\b`).test(text)
  );
}

/** Reject lines that state numbers, names or details that are not in this ball. */
export { promptFields, SYSTEM as COMMENTARY_SYSTEM };

export function validateCommentary(line: string, b: Ball): string | null {
  const trimmed = line.trim();
  if (trimmed.includes('\n')) return null; // one line only
  const text = trimmed.replace(/\s+/g, ' ').replace(/^["'“]|["'”]$/g, '').trim();
  if (!text || text.length > 200) return null;
  if (INVENTED_DETAIL.test(text) || INVENTED_ACTION.test(text) || OTHER_BALLS.test(text) || rolesSwapped(text, b)) return null;
  const allowedNumbers = new Set(
    [b.batterRuns, b.extras, b.runs, b.over, b.ballInOver, b.over - 1].map(String).concat([`${b.over - 1}.${b.ballInOver}`]),
  );
  for (const n of text.match(/\d+(?:\.\d+)?/g) ?? []) if (!allowedNumbers.has(n)) return null;
  const allowedPeople = [b.batter, b.bowler, b.nonStriker, b.wicket?.fielder].filter(Boolean) as string[];
  const allowedParts = new Set(allowedPeople.flatMap((p) => p.split(' ')));
  for (const player of ALL_PLAYERS) {
    if (allowedPeople.includes(player)) continue;
    // any surname of another player appearing as a word is an invention
    const parts = player.split(' ').filter((p) => !allowedParts.has(p));
    if (parts.some((p) => new RegExp(`\\b${p}\\b`).test(text))) return null;
  }
  return text;
}

function promptFields(b: Ball) {
  // Deliberately minimal: only what this ball records. No over/score context, so none can be misread.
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
    for (const j of stale) await this.write(j.ball, templateCommentary(j.ball), 'template');

    const batch = this.queue.slice(0, BATCH_MAX);
    if (batch.length === 0) return;
    const matchId = batch[0]!.ball.matchId;
    const watched = !this.opts.onlyWithViewers || this.opts.hasViewers(matchId);
    const useAi = this.ai.available && watched && (await this.opts.withinBudget(batch[0]!.ball));
    if (!useAi) {
      this.queue = this.queue.slice(batch.length);
      for (const j of batch) await this.write(j.ball, templateCommentary(j.ball), 'template');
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
      await this.write(ball, valid ?? templateCommentary(ball), valid ? 'ai' : 'template');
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
      system: SYSTEM,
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
      await this.write(b, templateCommentary(b), 'template');
    }
    return rows.length;
  }

  get pending(): number {
    return this.queue.length;
  }
}


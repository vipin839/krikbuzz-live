/**
 * One line of commentary per ball, generated AFTER the ball has been committed and broadcast.
 * Nothing here is on the live path: the ball reaches fans first, the line follows as a
 * `commentary` message.
 *
 * Adaptive micro-batching: a single worker sends every ball still waiting (up to 8) in ONE request
 * and gets one line per ball back. At 24 balls a minute a free-tier quota cannot afford one call per
 * ball; batching keeps AI lines on every ball while the request rate stays inside the budget (when
 * the budget is tight, the queue grows and the next request simply carries more balls).
 *
 * Grounding: each line is generated from its own ball's fields only and validated on its own — a line
 * that mentions a number, a player or a detail (shot, length, field position) not in that ball is
 * rejected. Rejected, failed or stale (> 12 s) balls get a deterministic template line, stored and
 * shown as "template", never as AI.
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
import { AiUnavailableError, parseJsonObject, type AiClient } from './provider.js';

const SYSTEM = `[task:commentary]
You are a lively but strictly factual TV cricket commentator. You receive a JSON array of deliveries.
For EACH delivery write ONE line (6-18 words) about that delivery only, using only that object's fields.
Reply with JSON only: {"lines":[{"id":<id>,"line":"..."}]} with one entry per input id.
You know ONLY: the bowler, the batter, runs off the bat, extras and their type, and the wicket (how, who, fielder).
Never describe the shot, line, length or pace of the ball, where it went, fielding positions, the score, the over,
records, form, earlier balls or anything else that is not in that delivery's object. Use surnames. Vary your wording. No emojis, hashtags or quotes.
Examples:
{"batter":"Kabir Rao","bowler":"Laksh Chauhan","runs_off_bat":4} -> FOUR! Rao finds the rope off Chauhan.
{"batter":"Aarav Mehta","bowler":"Om Pareek","runs_off_bat":0} -> Pareek keeps Mehta quiet, dot ball.
{"batter":"Ishaan Kulkarni","bowler":"Veer Bishnoi","wicket":{"how":"bowled"}} -> Bowled him! Bishnoi breaks through and Kulkarni has to go.
{"bowler":"Ayaan Sheikh","extra_type":"wide","extras":1} -> Sheikh loses his radar, wide called.`;

function shortName(full: string): string {
  return full.split(' ').slice(-1)[0] ?? full;
}

/** Deterministic, varied fallback line built from the ball alone. */
export function templateCommentary(b: Ball): string {
  const bat = shortName(b.batter);
  const bowl = shortName(b.bowler);
  const pick = (xs: string[]) => xs[b.seq % xs.length]!;
  if (b.wicket) {
    const how: Record<string, string> = {
      bowled: `${bowl} hits the stumps! ${bat} is bowled.`,
      caught: `${bat} goes for it and is caught by ${shortName(b.wicket.fielder ?? 'the fielder')}. ${bowl} strikes!`,
      lbw: `Trapped in front! ${bat} is out lbw to ${bowl}.`,
      run_out: `Mix-up in the middle and ${bat} is run out.`,
      stumped: `${bat} is beaten and stumped. Sharp work behind the stumps off ${bowl}.`,
    };
    return how[b.wicket.kind] ?? `${bat} is out.`;
  }
  switch (b.extraType) {
    case 'wide':
      return b.extras > 1 ? `Wide from ${bowl} and it runs away for ${b.extras} wides.` : pick([`${bowl} strays down the leg side. Wide.`, `Too wide from ${bowl}, the umpire signals a wide.`]);
    case 'no_ball':
      return b.batterRuns > 0 ? `No-ball from ${bowl}, and ${bat} takes ${b.batterRuns} off it.` : `${bowl} oversteps. No-ball.`;
    case 'bye':
      return `Past everyone for ${b.extras} bye${b.extras === 1 ? '' : 's'}.`;
    case 'leg_bye':
      return `Off the pad, ${b.extras} leg bye${b.extras === 1 ? '' : 's'}.`;
  }
  switch (b.batterRuns) {
    case 0:
      return pick([`${bowl} to ${bat}, no run.`, `Good ball from ${bowl}, ${bat} defends. Dot ball.`, `${bat} cannot get it away. Dot.`]);
    case 1:
      return pick([`${bat} works it away for a single.`, `Pushed into the gap, one run for ${bat}.`, `${bowl} to ${bat}, quick single.`]);
    case 2:
      return pick([`${bat} finds the gap and comes back for two.`, `Two runs, good running from ${bat}.`]);
    case 3:
      return `${bat} places it well, they run three.`;
    case 4:
      return pick([`FOUR! ${bat} finds the boundary off ${bowl}.`, `Cracking shot from ${bat}, four runs.`, `${bat} beats the field, FOUR.`]);
    case 6:
      return pick([`SIX! ${bat} launches ${bowl} over the rope.`, `That is huge from ${bat}, six runs!`]);
    default:
      return `${bat} scores ${b.batterRuns}.`;
  }
}

/**
 * Words that describe things the ball data cannot know (shot type, length, field position).
 * A line using them is an invention, so it is rejected and the template is used instead.
 */
const INVENTED_DETAIL =
  /\b(cover|covers|mid-?wicket|mid-?on|mid-?off|point|square|fine leg|third man|long-?on|long-?off|slip|slips|gully|keeper's|yorker|bouncer|length|full toss|half-volley|short (?:ball|one|of)|drives?|driven|pull(?:s|ed)?|cuts?|sweeps?|swept|flick(?:s|ed)?|edge[sd]?|lofted|outside off|leg side|off side|straight|pace|spin|turn|over the bowler)\b/i;

/** Reject lines that state numbers, names or details that are not in this ball. */
export { promptFields, SYSTEM as COMMENTARY_SYSTEM };

export function validateCommentary(line: string, b: Ball): string | null {
  const trimmed = line.trim();
  if (trimmed.includes('\n')) return null; // one line only
  const text = trimmed.replace(/\s+/g, ' ').replace(/^["'“]|["'”]$/g, '').trim();
  if (!text || text.length > 200) return null;
  if (INVENTED_DETAIL.test(text)) return null;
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

const BATCH_MAX = 8;
const STALE_MS = 12_000;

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
    const useAi = this.ai.enabled && (!this.opts.onlyWithViewers || this.opts.hasViewers(matchId));
    if (!useAi) {
      this.queue = this.queue.slice(batch.length);
      for (const j of batch) await this.write(j.ball, templateCommentary(j.ball), 'template');
      return;
    }

    let lines: Map<number, string>;
    try {
      lines = await this.generate(batch.map((j) => j.ball));
    } catch (err) {
      if (!(err instanceof AiUnavailableError)) throw err;
      if (/budget/.test(err.message)) {
        // Out of request budget: keep the balls queued and try again shortly (they go stale to templates).
        this.retryTimer = setTimeout(() => {
          this.retryTimer = null;
          this.pump();
        }, 1500);
        return;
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

  private async generate(batch: Ball[]): Promise<Map<number, string>> {
    const out = await this.ai.complete({
      system: SYSTEM,
      user: JSON.stringify(batch.map((b) => ({ id: b.seq, ...promptFields(b) }))),
      maxTokens: 60 * batch.length,
      temperature: 0.8,
      json: true,
      priority: 'low',
      timeoutMs: 6000,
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


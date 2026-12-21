/**
 * One line of commentary per ball, generated AFTER the ball has been committed and broadcast.
 * Nothing here is on the live path: the ball reaches fans first, the line follows as a
 * `commentary` message. The model sees only this ball's fields; its output is rejected if it
 * mentions a number or a player that is not in those fields. Failures fall back to a
 * deterministic template that is stored and shown as "template", never as AI.
 */
import { and, eq, lt, sql } from 'drizzle-orm';
import type { Ball, CommentarySource } from '@krikbuzz/shared';
import type { Db } from '../../database/client.js';
import { balls } from '../../database/schema.js';
import { writeOutbox } from '../../events/outbox.js';
import { ALL_PLAYERS } from '../../simulator/teams.js';
import { toBallDto } from '../matches/ball-dto.js';
import type { Logger } from '../../utils/logger.js';
import { AiUnavailableError, type AiClient } from './provider.js';

const SYSTEM = `[task:commentary]
You are a cricket commentator. Write ONE line (max 22 words) describing ONLY the delivery in the JSON.
Rules: use only the facts given; do not mention the score, the match situation, previous balls, records, careers or any number that is not in the JSON; do not invent fielding positions, shot names for extras, or player history. No hashtags, no emojis, no quotes.`;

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

/** Reject lines that state numbers or names that are not in this ball. */
export function validateCommentary(line: string, b: Ball): string | null {
  const trimmed = line.trim();
  if (trimmed.includes('\n')) return null; // one line only
  const text = trimmed.replace(/\s+/g, ' ').replace(/^["'“]|["'”]$/g, '').trim();
  if (!text || text.length > 200) return null;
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
  return {
    over_and_ball: `${b.over - 1}.${b.ballInOver}`,
    batter: b.batter,
    bowler: b.bowler,
    runs_off_bat: b.batterRuns,
    extras: b.extras,
    extra_type: b.extraType,
    legal_delivery: b.isLegal,
    wicket: b.wicket ? { how: b.wicket.kind, batter_out: b.wicket.playerOut, fielder: b.wicket.fielder } : null,
  };
}

interface Job {
  ball: Ball;
  queuedAt: number;
}

export class CommentaryService {
  private queue: Job[] = [];
  private active = 0;

  constructor(
    private db: Db,
    private ai: AiClient,
    private log: Logger,
    private opts: {
      concurrency: number;
      /** AI only while someone is watching: saves the provider quota */
      onlyWithViewers: boolean;
      hasViewers: (matchId: string) => boolean;
      onWritten: () => void;
    },
  ) {}

  enqueue(ball: Ball): void {
    this.queue.push({ ball, queuedAt: Date.now() });
    if (this.queue.length > 50) {
      // Backlog (provider slow): oldest jobs go straight to the template so lines never lag far behind.
      const dropped = this.queue.splice(0, this.queue.length - 50);
      for (const j of dropped) void this.write(j.ball, templateCommentary(j.ball), 'template');
    }
    this.pump();
  }

  private pump() {
    while (this.active < this.opts.concurrency && this.queue.length > 0) {
      const job = this.queue.shift()!;
      this.active += 1;
      void this.run(job)
        .catch((err) => this.log.error({ err, seq: job.ball.seq }, 'commentary job failed'))
        .finally(() => {
          this.active -= 1;
          this.pump();
        });
    }
  }

  private async run({ ball, queuedAt }: Job) {
    const useAi =
      this.ai.enabled && (!this.opts.onlyWithViewers || this.opts.hasViewers(ball.matchId)) && Date.now() - queuedAt < 10_000;
    if (useAi) {
      try {
        const out = await this.ai.complete({
          system: SYSTEM,
          user: JSON.stringify(promptFields(ball)),
          maxTokens: 60,
          temperature: 0.8,
          priority: 'low',
          timeoutMs: 4000,
        });
        const line = validateCommentary(out, ball);
        if (line) return this.write(ball, line, 'ai');
        this.log.info({ seq: ball.seq, out }, 'commentary rejected by validator, using template');
      } catch (err) {
        if (!(err instanceof AiUnavailableError)) throw err;
      }
    }
    await this.write(ball, templateCommentary(ball), 'template');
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

  /** Startup recovery: balls left pending by a crash get a template line (no AI spend on stale balls). */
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
    return this.queue.length + this.active;
  }
}


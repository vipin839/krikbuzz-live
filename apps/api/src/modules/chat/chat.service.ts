import { desc, eq } from 'drizzle-orm';
import { formatOvers, type ChatMessage, type MatchMoment } from '@krikbuzz/shared';
import type { Db } from '../../database/client.js';
import { chatMessages, matches, users } from '../../database/schema.js';
import { writeOutbox } from '../../events/outbox.js';
import type { RateLimiter } from '../../middleware/rate-limit.js';
import { teamsFor } from '../../simulator/engine.js';
import type { StoredSimState } from '../../simulator/service.js';
import { HttpError, notFound } from '../../utils/errors.js';
import type { ModerationService } from '../ai/moderation.js';

/** Strip control characters and collapse whitespace. React escapes on render; we never store HTML. */
export function cleanText(text: string): string {
  return text
    .normalize('NFC')
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function momentOf(state: StoredSimState | null): MatchMoment | null {
  if (!state) return null;
  const e = state.engine;
  return { cycle: e.cycleNumber, innings: e.inningsNumber, battingTeam: teamsFor(e).bat.name, overs: formatOvers(e.legalBalls), runs: e.runs, wickets: e.wickets };
}

export class ChatService {
  constructor(
    private db: Db,
    private limiter: RateLimiter,
    private moderation: ModerationService,
    private onWritten: () => void,
  ) {}

  /**
   * Order: rate limit (429) -> moderation (422) -> store + outbox in one transaction.
   * A rejected message is never stored or broadcast. Every attempt counts toward the rate limit,
   * so a spammer cannot use the moderation model as a free classifier.
   */
  async post(matchId: string, user: { id: string; name: string }, rawText: string): Promise<ChatMessage> {
    const [m] = await this.db.select({ state: matches.simState }).from(matches).where(eq(matches.id, matchId));
    if (!m) throw notFound(`Match "${matchId}" not found`);
    const moment = momentOf(m.state as StoredSimState | null);
    const text = cleanText(rawText);
    if (!text) throw new HttpError(400, 'BAD_REQUEST', 'Message is empty');

    const waitMs = await this.limiter.hit(`${matchId}:${user.id}`);
    if (waitMs > 0) {
      throw new HttpError(429, 'RATE_LIMITED', 'Slow down: at most 5 messages every 10 seconds', { retryAfterMs: waitMs });
    }

    const verdict = await this.moderation.check(text);
    if (!verdict.allowed) {
      throw new HttpError(422, 'MESSAGE_REJECTED', verdict.reason, { category: verdict.category, checkedBy: verdict.checkedBy });
    }

    const message = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(chatMessages)
        .values({ matchId, userId: user.id, text, moderation: verdict.checkedBy, moment })
        .returning();
      const msg: ChatMessage = { id: row!.id, matchId, user: { id: user.id, name: user.name }, text, createdAt: row!.createdAt.toISOString(), moment };
      await writeOutbox(tx, matchId, { type: 'chat', message: msg });
      return msg;
    });
    this.onWritten();
    return message;
  }

  async recent(matchId: string, limit = 50): Promise<ChatMessage[]> {
    const rows = await this.db
      .select({ c: chatMessages, name: users.name })
      .from(chatMessages)
      .innerJoin(users, eq(users.id, chatMessages.userId))
      .where(eq(chatMessages.matchId, matchId))
      .orderBy(desc(chatMessages.createdAt))
      .limit(limit);
    return rows
      .reverse()
      .map(({ c, name }) => ({ id: c.id, matchId: c.matchId, user: { id: c.userId, name }, text: c.text, createdAt: c.createdAt.toISOString(), moment: c.moment }));
  }
}

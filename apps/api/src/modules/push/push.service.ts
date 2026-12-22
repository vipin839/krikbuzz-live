/**
 * Wicket alerts through Web Push: they arrive even when the page is closed.
 *
 * Sending starts after the ball is committed and is never awaited by the live path. The payload is encrypted
 * for the browser (RFC 8291) by the web-push library. The key pair that identifies this server is created
 * once and stored in the database, so there is nothing to configure.
 */
import { and, eq, gt, inArray, lt, sql } from 'drizzle-orm';
import * as webpush from 'web-push';
import type { Ball, DismissalType } from '@krikbuzz/shared';
import type { Db } from '../../database/client.js';
import { pushKeys, pushSubscriptions } from '../../database/schema.js';
import { HttpError } from '../../utils/errors.js';
import type { Logger } from '../../utils/logger.js';

/** About three games of the demo match. A wicket falls almost every minute there, so alerts must not run for ever. */
const DURATION_MS = 30 * 60_000;
const MAX_SUBSCRIPTIONS = 5000;
const BATCH = 50;
/** A wicket is only news for a moment: the push service drops the alert if the phone is unreachable for longer. */
const TTL_SECONDS = 60;
const CONTACT = 'https://github.com/vipin839/krikbuzz-live';

/** The browser vendors' push services. The server only ever posts to these, never to an address a client made up. */
const PUSH_HOSTS = /^(fcm\.googleapis\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)$/;

export function isPushEndpoint(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && u.port === '' && u.username === '' && PUSH_HOSTS.test(u.hostname);
  } catch {
    return false;
  }
}

export interface PushTarget {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}
export interface Vapid {
  publicKey: string;
  privateKey: string;
}
/** Resolves when delivered to the push service; rejects with `statusCode` when it refuses. */
export type PushSender = (target: PushTarget, payload: string, vapid: Vapid) => Promise<unknown>;

const webPushSender: PushSender = (target, payload, vapid) =>
  webpush.sendNotification(target, payload, { vapidDetails: { subject: CONTACT, ...vapid }, TTL: TTL_SECONDS, urgency: 'high', topic: 'wicket', timeout: 10_000 });

export function wicketMessage(ball: Ball): { title: string; body: string; url: string; tag: string } {
  const w = ball.wicket!;
  const how: Record<DismissalType, string> = {
    bowled: `Bowled by ${ball.bowler}`,
    caught: w.fielder === ball.bowler ? `Caught and bowled by ${ball.bowler}` : `Caught by ${w.fielder}, bowled by ${ball.bowler}`,
    lbw: `LBW to ${ball.bowler}`,
    run_out: 'Run out',
    stumped: `Stumped by ${w.fielder}, bowled by ${ball.bowler}`,
  };
  return {
    title: `WICKET! ${w.playerOut} is out`,
    body: `${how[w.kind]}. ${ball.battingTeam} ${ball.score.runs}/${ball.score.wickets} after ${ball.score.overs} overs.`,
    url: `/match/${ball.matchId}`,
    tag: `wicket-${ball.matchId}`, // a newer wicket replaces the older alert instead of piling up
  };
}

export class PushService {
  private vapid: Promise<Vapid> | null = null;
  private newest = new Map<string, number>();

  constructor(
    private db: Db,
    private log: Logger,
    private send: PushSender = webPushSender,
  ) {}

  private keys(): Promise<Vapid> {
    this.vapid ??= this.loadKeys().catch((err) => {
      this.vapid = null; // try again next time
      throw err;
    });
    return this.vapid;
  }

  private async loadKeys(): Promise<Vapid> {
    const read = async () => (await this.db.select().from(pushKeys).where(eq(pushKeys.id, 1)))[0];
    const existing = await read();
    if (existing) return existing;
    // Several instances may start together: the first insert wins and everyone reads that one.
    await this.db.insert(pushKeys).values({ id: 1, ...webpush.generateVAPIDKeys() }).onConflictDoNothing();
    return (await read())!;
  }

  async publicKey(): Promise<string> {
    return (await this.keys()).publicKey;
  }

  /** Adds this browser, or extends its time. */
  async subscribe(matchId: string, target: PushTarget): Promise<{ expiresAt: string }> {
    const now = new Date();
    await this.db.delete(pushSubscriptions).where(lt(pushSubscriptions.expiresAt, now));
    const [{ n } = { n: 0 }] = await this.db.select({ n: sql<number>`count(*)::int` }).from(pushSubscriptions);
    if (n >= MAX_SUBSCRIPTIONS) throw new HttpError(503, 'ALERTS_FULL', 'Wicket alerts are full right now, try again later');
    const row = { matchId, p256dh: target.keys.p256dh, auth: target.keys.auth, expiresAt: new Date(now.getTime() + DURATION_MS) };
    await this.db
      .insert(pushSubscriptions)
      .values({ endpoint: target.endpoint, ...row })
      .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: row });
    return { expiresAt: row.expiresAt.toISOString() };
  }

  async unsubscribe(endpoint: string): Promise<void> {
    await this.db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
  }

  async notifyWicket(ball: Ball): Promise<{ sent: number; failed: number }> {
    this.newest.set(ball.matchId, ball.seq);
    const rows = await this.db
      .select()
      .from(pushSubscriptions)
      .where(and(eq(pushSubscriptions.matchId, ball.matchId), gt(pushSubscriptions.expiresAt, new Date())));
    const out = { sent: 0, failed: 0 };
    const gone: string[] = [];
    if (rows.length === 0) return out;
    const vapid = await this.keys();
    const payload = JSON.stringify(wicketMessage(ball));
    for (let i = 0; i < rows.length; i += BATCH) {
      if (this.newest.get(ball.matchId) !== ball.seq) break; // a newer wicket is on its way: don't overwrite it with this one
      await Promise.all(
        rows.slice(i, i + BATCH).map(async (r) => {
          try {
            await this.send({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }, payload, vapid);
            out.sent += 1;
          } catch (err) {
            out.failed += 1;
            const status = (err as { statusCode?: number }).statusCode;
            // 404/410: the browser removed the subscription. Anything else may work next time.
            if (status === 404 || status === 410) gone.push(r.endpoint);
            else this.log.warn({ status, host: new URL(r.endpoint).host }, 'wicket alert not delivered');
          }
        }),
      );
    }
    if (gone.length > 0) await this.db.delete(pushSubscriptions).where(inArray(pushSubscriptions.endpoint, gone));
    return out;
  }
}

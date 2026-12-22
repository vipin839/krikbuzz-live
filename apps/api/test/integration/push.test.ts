import { createECDH, randomBytes } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import * as webpush from 'web-push';
import { pushSubscriptions } from '../../src/database/schema.js';
import { isPushEndpoint, PushService, wicketMessage, type PushTarget, type Vapid } from '../../src/modules/push/push.service.js';
import { sleep, startHarness, waitFor, type Harness } from '../helpers.js';

let h: Harness;
let sent: { target: PushTarget; payload: string; vapid: Vapid }[] = [];
let refuseWith: number | null = null;
let hang = false;

const browser = () => {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/${randomBytes(12).toString('hex')}`,
    keys: { p256dh: ecdh.getPublicKey('base64url'), auth: randomBytes(16).toString('base64url') },
  };
};
const subscribe = (body: object, match = 'demo') => request(h.baseUrl).post(`/api/matches/${match}/push/subscribe`).send(body);
const db = () => h.ctx.database.db;

beforeAll(async () => {
  h = await startHarness({}, {
    pushSender: async (target, payload, vapid) => {
      if (hang) await sleep(1500);
      if (refuseWith) throw Object.assign(new Error('refused'), { statusCode: refuseWith });
      sent.push({ target, payload, vapid });
    },
  });
});
beforeEach(async () => {
  sent = [];
  refuseWith = null;
  hang = false;
  await db().delete(pushSubscriptions);
});
afterAll(() => h.close());

describe('wicket alerts', () => {
  it('sends one alert per wicket, with the player and score from the stored ball, and none for other balls', async () => {
    const b = browser();
    const res = await subscribe(b);
    expect(res.status).toBe(201);
    expect(Date.parse(res.body.expiresAt) - Date.now()).toBeGreaterThan(1_700_000);

    await h.ctx.pipeline.bowl('demo', '4');
    const { ball } = await h.ctx.pipeline.bowl('demo', 'wicket');
    await waitFor(() => sent.length > 0);
    await sleep(100);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.target).toEqual(b);
    const msg = JSON.parse(sent[0]!.payload);
    expect(msg.title).toContain(ball.wicket!.playerOut);
    expect(msg.body).toContain(`${ball.score.runs}/${ball.score.wickets} after ${ball.score.overs}`);
    expect(msg.body).not.toMatch(/undefined|null/);
    expect(msg.url).toBe('/match/demo');
    expect(sent[0]!.vapid.publicKey).toBe((await request(h.baseUrl).get('/api/push/key')).body.publicKey);
  });

  it('words every kind of dismissal', async () => {
    const { ball } = await h.ctx.pipeline.bowl('demo', 'wicket');
    const body = (kind: 'bowled' | 'caught' | 'lbw' | 'run_out' | 'stumped', fielder: string | null) =>
      wicketMessage({ ...ball, bowler: 'Bo', wicket: { kind, playerOut: 'Al', fielder } }).body.split('. ')[0];
    expect([body('bowled', null), body('caught', 'Fi'), body('caught', 'Bo'), body('lbw', null), body('run_out', 'Fi'), body('stumped', 'Fi')]).toEqual([
      'Bowled by Bo', 'Caught by Fi, bowled by Bo', 'Caught and bowled by Bo', 'LBW to Bo', 'Run out', 'Stumped by Fi, bowled by Bo',
    ]);
  });

  it('never delays the ball, even when the push service hangs', async () => {
    await subscribe(browser());
    hang = true;
    const t = Date.now();
    await h.ctx.pipeline.bowl('demo', 'wicket');
    expect(Date.now() - t).toBeLessThan(700);
    await waitFor(() => sent.length === 1);
  });

  it('forgets a browser that removed its subscription, keeps one that failed for another reason', async () => {
    await subscribe(browser());
    refuseWith = 500;
    const { ball } = await h.ctx.pipeline.bowl('demo', 'wicket');
    await sleep(100);
    expect(await db().select().from(pushSubscriptions)).toHaveLength(1);
    refuseWith = 410;
    expect(await h.ctx.push.notifyWicket(ball)).toEqual({ sent: 0, failed: 1 });
    expect(await db().select().from(pushSubscriptions)).toHaveLength(0);
  });

  it('drops the rest of an older alert when a newer wicket falls', async () => {
    await db().insert(pushSubscriptions).values(Array.from({ length: 60 }, () => { const b = browser(); return { endpoint: b.endpoint, matchId: 'demo', ...b.keys, expiresAt: new Date(Date.now() + 60_000) }; }));
    const { ball } = await h.ctx.pipeline.bowl('demo', 'wicket');
    await waitFor(() => sent.length === 60);
    hang = true;
    const older = h.ctx.push.notifyWicket(ball);
    await sleep(100);
    hang = false;
    expect((await h.ctx.push.notifyWicket({ ...ball, seq: ball.seq + 1 })).sent).toBe(60);
    expect((await older).sent).toBe(50); // the batch already on its way, not the next one
  });

  it('stops after its time, unsubscribes on request, and one browser is one row', async () => {
    const b = browser();
    await subscribe(b);
    await subscribe(b);
    expect(await db().select().from(pushSubscriptions)).toHaveLength(1);
    const { ball } = await h.ctx.pipeline.bowl('demo', 'wicket');
    await waitFor(() => sent.length === 1);
    await db().update(pushSubscriptions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(pushSubscriptions.endpoint, b.endpoint));
    expect(await h.ctx.push.notifyWicket(ball)).toEqual({ sent: 0, failed: 0 });

    await subscribe(b);
    expect((await request(h.baseUrl).post('/api/push/unsubscribe').send({ endpoint: b.endpoint })).status).toBe(204);
    expect(await h.ctx.push.notifyWicket(ball)).toEqual({ sent: 0, failed: 0 });
  });

  it('only accepts real push services, so the server cannot be pointed at another address', async () => {
    const b = browser();
    for (const endpoint of ['http://fcm.googleapis.com/x', 'https://169.254.169.254/metadata', 'https://localhost/x', 'https://fcm.googleapis.com.evil.io/x', 'https://evil.io/fcm.googleapis.com', 'https://fcm.googleapis.com:8443/x', 'https://a@fcm.googleapis.com/x', 'nope'])
      expect((await subscribe({ ...b, endpoint })).status, endpoint).toBe(400);
    expect((await subscribe({ ...b, keys: { p256dh: 'short', auth: 'x' } })).status).toBe(400);
    expect((await subscribe(b, 'other')).status).toBe(404);
    for (const ok of ['https://updates.push.services.mozilla.com/wpush/v2/a', 'https://web.push.apple.com/a', 'https://wns2-by3p.notify.windows.com/w/?token=a']) expect(isPushEndpoint(ok)).toBe(true);
  });

  it('several instances agree on one key pair', async () => {
    const all = await Promise.all(Array.from({ length: 5 }, () => new PushService(db(), h.ctx.log).publicKey()));
    expect(new Set(all).size).toBe(1);
  });

  it('the stored keys really encrypt for a browser', async () => {
    await subscribe(browser());
    await h.ctx.pipeline.bowl('demo', 'wicket');
    await waitFor(() => sent.length === 1);
    const { target, payload, vapid } = sent[0]!;
    const d = webpush.generateRequestDetails(target, payload, { vapidDetails: { subject: 'https://example.com', ...vapid } });
    expect(d.headers['Content-Encoding']).toBe('aes128gcm');
    expect(d.body!.toString('latin1')).not.toContain('WICKET');
  });
});

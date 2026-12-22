/** Turning wicket alerts on and off for this browser (Web Push). */
import { api } from './api';

const KEY = 'krikbuzz.alerts-until.';

/** Something the fan can act on, in words that can be shown as they are. */
export class AlertsError extends Error {}

/** When this browser's alerts for the match end, or null when they are off. */
export function alertsUntil(matchId: string, now = Date.now()): string | null {
  try {
    const until = localStorage.getItem(KEY + matchId);
    const on = until && Date.parse(until) > now && 'Notification' in window && Notification.permission === 'granted';
    return on ? until : null;
  } catch {
    return null;
  }
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const raw = atob(base64url.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Browsers can wait for ever here, for example on a network that blocks their push service. */
function within<T>(ms: number, work: Promise<T>, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new AlertsError(message)), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

const registration = () => within(10_000, navigator.serviceWorker.ready, "Alerts aren't ready yet. Reload the page and try again.");
const NO_PUSH_SERVICE = "Your browser's notification service didn't answer. It may be blocked on this network. Try again, or use another connection.";

/** iPads present themselves as Macs; no Mac has a touch screen. */
const isAppleMobile = () => /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export async function turnOnAlerts(matchId: string): Promise<string> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    throw new AlertsError(
      isAppleMobile()
        ? 'On iPhone and iPad, first add Krikbuzz Live to your Home Screen (Share, then Add to Home Screen) and turn alerts on there.'
        : "This browser can't show alerts. Try Chrome, Edge, Firefox or Safari.",
    );
  }
  // First, while the click still counts as the fan's own action (Safari requires it).
  if ((await Notification.requestPermission()) !== 'granted') {
    throw new AlertsError("Notifications are blocked for this site. Allow them in your browser's site settings, then try again.");
  }
  const reg = await registration();
  const { publicKey } = await api<{ publicKey: string }>('/push/key');
  let sub: PushSubscription;
  try {
    await (await reg.pushManager.getSubscription())?.unsubscribe(); // it may belong to an older server key
    sub = await within(15_000, reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }), NO_PUSH_SERVICE);
  } catch {
    throw new AlertsError(NO_PUSH_SERVICE);
  }
  const { endpoint, keys } = sub.toJSON();
  const { expiresAt } = await api<{ expiresAt: string }>(`/matches/${encodeURIComponent(matchId)}/push/subscribe`, { method: 'POST', body: { endpoint, keys } });
  try {
    localStorage.setItem(KEY + matchId, expiresAt);
  } catch {
    /* alerts work, the button just won't remember it after a reload */
  }
  return expiresAt;
}

export async function turnOffAlerts(matchId: string): Promise<void> {
  const sub = await (await registration()).pushManager.getSubscription();
  if (sub) {
    // Either one stops the alerts, so a failure of one is not a failure to turn them off.
    const [server, browser] = await Promise.allSettled([api('/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }), sub.unsubscribe()]);
    if (server.status === 'rejected' && browser.status === 'rejected') throw new AlertsError("Alerts couldn't be turned off. Check your connection and try again.");
  }
  try {
    localStorage.removeItem(KEY + matchId); // last: while alerts may still arrive, the button must say "on"
  } catch {
    /* nothing stored */
  }
}

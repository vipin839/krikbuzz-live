/**
 * Live state of one match, fed by REST (snapshot) and the WebSocket (deltas).
 *
 * Correctness rules, mirrored from the server contract (docs/FRONTEND_INTEGRATION.md):
 *  - `lastSeq` is the highest ball applied. A ball with seq <= lastSeq is a duplicate and ignored.
 *  - A ball with seq > lastSeq + 1 means something was missed: reconnect with since=lastSeq and the
 *    server replays the gap in order before anything live.
 *  - Every reconnect sends since=lastSeq, so an outage never loses a ball and never shows one twice.
 *  - The score on screen is the `score` snapshot of the newest ball: the server stays authoritative.
 * One instance per match, shared by every component through useSyncExternalStore.
 */
import type { Ball, ServerMessage } from '@krikbuzz/shared';
import { api } from '../lib/api';

export type ConnectionStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

export interface LiveState {
  status: ConnectionStatus;
  /** ascending by seq, newest last, capped */
  balls: Ball[];
  lastSeq: number;
  loaded: boolean;
  error: string | null;
  lastEventAt: number | null;
  /** the newest ball that arrived live (not from the initial snapshot), for subtle highlighting */
  freshSeq: number | null;
}

type Listener = () => void;
type EventListener = (msg: ServerMessage) => void;

const MAX_BALLS = 360;
const SNAPSHOT_BALLS = 180;
const PING_MS = 20_000;
const SILENCE_MS = 45_000;

export class LiveMatch {
  private state: LiveState = { status: 'connecting', balls: [], lastSeq: 0, loaded: false, error: null, lastEventAt: null, freshSeq: null };
  private listeners = new Set<Listener>();
  private eventListeners = new Set<EventListener>();
  private ws: WebSocket | null = null;
  private attempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private refs = 0;
  private closed = true;

  constructor(readonly matchId: string) {}

  getState = (): LiveState => this.state;

  subscribe = (l: Listener): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  onEvent(l: EventListener): () => void {
    this.eventListeners.add(l);
    return () => this.eventListeners.delete(l);
  }

  private set(patch: Partial<LiveState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  acquire(): () => void {
    this.refs += 1;
    if (this.refs === 1) void this.start();
    return () => {
      this.refs -= 1;
      if (this.refs === 0) this.stop();
    };
  }

  private async start() {
    this.closed = false;
    window.addEventListener('online', this.handleOnline);
    window.addEventListener('offline', this.handleOffline);
    await this.loadSnapshot();
    this.connect();
  }

  private stop() {
    this.closed = true;
    window.removeEventListener('online', this.handleOnline);
    window.removeEventListener('offline', this.handleOffline);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.ws?.close(1000);
    this.ws = null;
  }

  /** Recent history over REST, so the page has content before the socket opens. */
  private async loadSnapshot() {
    try {
      const { match } = await api<{ match: { lastSeq: number } }>(`/matches/${encodeURIComponent(this.matchId)}`);
      const since = Math.max(0, match.lastSeq - SNAPSHOT_BALLS);
      const { balls } = await api<{ balls: Ball[] }>(`/matches/${encodeURIComponent(this.matchId)}/balls?since=${since}&limit=${SNAPSHOT_BALLS}`);
      // Keep anything newer that the socket already delivered (reconnect after a truncated replay).
      const merged = mergeBalls(balls, this.state.balls);
      this.set({ balls: merged, lastSeq: merged.at(-1)?.seq ?? match.lastSeq, loaded: true, error: null });
    } catch (err) {
      this.set({ loaded: this.state.balls.length > 0, error: (err as Error).message || 'Could not load the match' });
    }
  }

  private connect() {
    if (this.closed) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.set({ status: 'offline' });
      return;
    }
    this.set({ status: this.attempts === 0 && !this.state.loaded ? 'connecting' : this.attempts === 0 ? this.state.status : 'reconnecting' });
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const since = this.state.lastSeq > 0 || this.state.loaded ? `&since=${this.state.lastSeq}` : '';
    const ws = new WebSocket(`${proto}://${location.host}/ws?matchId=${encodeURIComponent(this.matchId)}${since}`);
    this.ws = ws;

    ws.onopen = () => {
      this.attempts = 0;
      this.set({ status: 'live', error: null, lastEventAt: Date.now() });
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => {
        if (this.state.lastEventAt && Date.now() - this.state.lastEventAt > SILENCE_MS) {
          ws.close(4000, 'silent'); // dead connection: reconnect
          return;
        }
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'ping' }));
      }, PING_MS);
    };
    ws.onmessage = (ev) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(ev.data)) as ServerMessage;
      } catch {
        return;
      }
      this.state.lastEventAt = Date.now();
      this.handle(msg);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.pingTimer) clearInterval(this.pingTimer);
      if (this.closed) return;
      this.scheduleReconnect();
    };
    ws.onerror = () => {
      /* onclose follows */
    };
  }

  private scheduleReconnect() {
    if (this.closed || this.reconnectTimer) return;
    if (navigator.onLine === false) {
      this.set({ status: 'offline' });
      return;
    }
    this.set({ status: 'reconnecting' });
    // Exponential back-off with jitter, 0.5 s up to 15 s, so 100k fans do not reconnect in lockstep.
    const base = Math.min(15_000, 500 * 2 ** this.attempts);
    const delay = base / 2 + Math.random() * (base / 2);
    this.attempts += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private reconnectNow() {
    this.ws?.close(4001, 'resync');
  }

  private handleOnline = () => {
    this.attempts = 0;
    if (!this.ws) this.connect();
  };

  private handleOffline = () => {
    this.set({ status: 'offline' });
    this.ws?.close(4002, 'offline');
  };

  private handle(msg: ServerMessage) {
    switch (msg.type) {
      case 'ball': {
        const { type: _t, ...ball } = msg;
        const last = this.state.lastSeq;
        if (ball.seq <= last && this.state.balls.length > 0) return; // duplicate
        if (last > 0 && ball.seq > last + 1) {
          this.reconnectNow(); // gap: let the server replay from lastSeq
          return;
        }
        const balls = [...this.state.balls, ball];
        this.set({ balls: balls.length > MAX_BALLS ? balls.slice(-MAX_BALLS) : balls, lastSeq: ball.seq, loaded: true, freshSeq: ball.seq });
        break;
      }
      case 'commentary': {
        const i = this.state.balls.findIndex((b) => b.seq === msg.seq);
        if (i === -1) break;
        const balls = this.state.balls.slice();
        balls[i] = { ...balls[i]!, commentary: msg.commentary, commentarySource: msg.commentarySource, commentaryStatus: 'ready' };
        this.set({ balls });
        break;
      }
      case 'replay_truncated':
        // Too far behind for a replay: take a fresh snapshot instead.
        this.set({ balls: [], lastSeq: 0 });
        void this.loadSnapshot();
        break;
      default:
        break;
    }
    this.eventListeners.forEach((l) => l(msg));
  }
}

function mergeBalls(a: Ball[], b: Ball[]): Ball[] {
  const bySeq = new Map<number, Ball>();
  for (const x of a) bySeq.set(x.seq, x);
  for (const x of b) bySeq.set(x.seq, x);
  return [...bySeq.values()].sort((x, y) => x.seq - y.seq).slice(-MAX_BALLS);
}

const registry = new Map<string, LiveMatch>();
export function liveMatch(matchId: string): LiveMatch {
  let m = registry.get(matchId);
  if (!m) registry.set(matchId, (m = new LiveMatch(matchId)));
  return m;
}

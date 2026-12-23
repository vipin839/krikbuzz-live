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
import { api, ApiError, isFinal } from '../lib/api';

export type ConnectionStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

export interface LiveState {
  status: ConnectionStatus;
  /** ascending by seq, newest last, capped */
  balls: Ball[];
  lastSeq: number;
  loaded: boolean;
  error: string | null;
  /** the server says there is no such match */
  notFound: boolean;
  lastEventAt: number | null;
  /** the newest ball that arrived live (not from a snapshot or a replay), for subtle highlighting */
  freshSeq: number | null;
}

type Listener = () => void;
type EventListener = (msg: ServerMessage) => void;

const MAX_BALLS = 360;
const SNAPSHOT_BALLS = 180;
const PING_MS = 20_000;
const SILENCE_MS = 45_000;

const enc = encodeURIComponent;

export class LiveMatch {
  private state: LiveState = { status: 'connecting', balls: [], lastSeq: 0, loaded: false, error: null, notFound: false, lastEventAt: null, freshSeq: null };
  private listeners = new Set<Listener>();
  private eventListeners = new Set<EventListener>();
  private resyncListeners = new Set<() => void>();
  private ws: WebSocket | null = null;
  private attempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private snapshotTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private refs = 0;
  private closed = true;
  /** bumps on every start/stop so async work from an earlier start cannot act on a later one */
  private generation = 0;
  /** balls received during a server replay, applied in one update when the replay completes */
  private replayBuffer: Ball[] | null = null;
  private connectedBefore = false;
  private unfilledGaps = 0;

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

  /** Called after a reconnect has caught up: anything that is not a ball may have been missed. */
  onResync(l: () => void): () => void {
    this.resyncListeners.add(l);
    return () => this.resyncListeners.delete(l);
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
    const gen = ++this.generation;
    this.closed = false;
    window.addEventListener('online', this.handleOnline);
    window.addEventListener('offline', this.handleOffline);
    // Returning to the match with balls already in memory: the server's replay (since=lastSeq) fills
    // whatever was missed, in order — merging a fresh snapshot instead would leave a silent hole.
    if (!this.state.loaded) await this.loadSnapshot(gen);
    if (gen === this.generation) this.connect();
  }

  private stop() {
    this.generation += 1;
    this.closed = true;
    window.removeEventListener('online', this.handleOnline);
    window.removeEventListener('offline', this.handleOffline);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.snapshotTimer) clearTimeout(this.snapshotTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.reconnectTimer = null;
    this.snapshotTimer = null;
    this.pingTimer = null;
    this.attempts = 0;
    this.replayBuffer = null;
    const ws = this.ws;
    this.ws = null;
    ws?.close(1000);
  }

  /** Recent history over REST, so the page has content before the socket opens. Retries on failure. */
  private async loadSnapshot(gen: number, attempt = 0): Promise<void> {
    try {
      const { match } = await api<{ match: { lastSeq: number } }>(`/matches/${enc(this.matchId)}`);
      const since = Math.max(0, match.lastSeq - SNAPSHOT_BALLS);
      const { balls } = await api<{ balls: Ball[] }>(`/matches/${enc(this.matchId)}/balls?since=${since}&limit=${SNAPSHOT_BALLS}`);
      if (gen !== this.generation) return;
      this.set({ balls: balls.slice(-MAX_BALLS), lastSeq: balls.at(-1)?.seq ?? match.lastSeq, loaded: true, error: null, notFound: false });
    } catch (err) {
      if (gen !== this.generation) return;
      // 400: an address that cannot be a match id. A 404 page from the host while the app restarts does not count.
      const notFound = isFinal(err) && [400, 404].includes((err as ApiError).status);
      this.set({ error: (err as Error).message || 'Could not load the match', notFound });
      if (notFound) return; // asking again cannot help
      const delay = Math.min(15_000, 1000 * 2 ** attempt);
      this.snapshotTimer = setTimeout(() => {
        this.snapshotTimer = null;
        if (gen !== this.generation || this.state.loaded) return;
        void this.loadSnapshot(gen, attempt + 1).then(() => {
          if (gen === this.generation) this.connect();
        });
      }, delay);
    }
  }

  private connect() {
    if (this.closed || this.state.notFound || (this.ws && this.ws.readyState <= WebSocket.OPEN)) return; // one socket per match
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.set({ status: 'offline' });
      return;
    }
    if (!this.state.loaded) {
      // No history yet: a live ball now would become the whole feed. The snapshot retry connects when it succeeds.
      this.set({ status: 'reconnecting' });
      return;
    }
    if (this.attempts > 0 || this.connectedBefore) this.set({ status: 'reconnecting' });
    const base = apiSocketBase();
    const ws = new WebSocket(`${base}/ws?matchId=${enc(this.matchId)}&since=${this.state.lastSeq}`);
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.attempts = 0;
      this.set({ status: 'live', error: this.state.loaded ? null : this.state.error, lastEventAt: Date.now() });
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
      if (this.ws !== ws) return;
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
      this.replayBuffer = null;
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = null;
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
    const gen = this.generation;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (gen === this.generation) this.connect();
    }, delay);
  }

  /** Manual retry from an error state: reload the snapshot and reconnect now. */
  retry(): void {
    this.attempts = 0;
    if (this.snapshotTimer) clearTimeout(this.snapshotTimer);
    this.snapshotTimer = null;
    const gen = this.generation;
    void this.loadSnapshot(gen).then(() => {
      if (gen === this.generation) this.connect();
    });
  }

  private resync(reason: string) {
    // Server history no longer matches ours (DB reset, pruned gap): start again from a snapshot.
    console.warn(`[live] resync: ${reason}`);
    const gen = this.generation;
    this.set({ balls: [], lastSeq: 0, loaded: false, freshSeq: null });
    this.ws?.close(4003, 'resync');
    void this.loadSnapshot(gen).then(() => {
      if (gen === this.generation) this.connect();
    });
  }

  private handleOnline = () => {
    this.attempts = 0;
    // Opened offline: history first, or the feed would start at the next ball.
    if (!this.state.loaded) this.retry();
    else if (!this.ws) this.connect();
  };

  private handleOffline = () => {
    this.set({ status: 'offline' });
    this.ws?.close(4002, 'offline');
  };

  private applyBalls(incoming: Ball[], live: boolean) {
    let last = this.state.lastSeq;
    const fresh: Ball[] = [];
    for (const b of incoming) {
      if (b.seq <= last && this.state.balls.length > 0) continue; // duplicate
      if (last > 0 && b.seq > last + 1) {
        // Gap: let the server replay from lastSeq. Twice in a row means it cannot be filled.
        this.unfilledGaps += 1;
        if (this.unfilledGaps > 2) this.resync('gap the server cannot fill');
        else this.ws?.close(4001, 'gap');
        break;
      }
      fresh.push(b);
      last = b.seq;
    }
    if (fresh.length === 0) return;
    this.unfilledGaps = 0;
    const balls = [...this.state.balls, ...fresh];
    this.set({
      balls: balls.length > MAX_BALLS ? balls.slice(-MAX_BALLS) : balls,
      lastSeq: last,
      loaded: true,
      freshSeq: live && fresh.length === 1 ? last : this.state.freshSeq,
    });
  }

  private handle(msg: ServerMessage) {
    switch (msg.type) {
      case 'hello':
        if (msg.serverSeq < this.state.lastSeq) {
          this.resync(`server seq ${msg.serverSeq} is behind ours (${this.state.lastSeq})`);
          return;
        }
        // A replay follows when we asked for history and the server has newer balls.
        this.replayBuffer = msg.replayFrom !== null && msg.serverSeq > msg.replayFrom ? [] : null;
        break;
      case 'ball': {
        const { type: _t, ...ball } = msg;
        if (this.replayBuffer) this.replayBuffer.push(ball);
        else this.applyBalls([ball], true);
        break;
      }
      case 'replay_complete': {
        const replayed = this.replayBuffer ?? [];
        this.replayBuffer = null;
        this.applyBalls(replayed, false); // one update for the whole replay; nothing flashes
        if (this.connectedBefore) {
          void this.refreshPendingCommentary();
          this.resyncListeners.forEach((l) => l());
        }
        this.connectedBefore = true;
        break;
      }
      case 'commentary': {
        const patch = { commentary: msg.commentary, commentarySource: msg.commentarySource, commentaryStatus: 'ready' as const };
        if (this.replayBuffer) this.replayBuffer = this.replayBuffer.map((b) => (b.seq === msg.seq ? { ...b, ...patch } : b));
        const i = this.state.balls.findIndex((b) => b.seq === msg.seq);
        if (i === -1) break;
        const balls = this.state.balls.slice();
        balls[i] = { ...balls[i]!, ...patch };
        this.set({ balls });
        break;
      }
      case 'replay_truncated':
        // Too far behind for a replay: take a fresh snapshot instead.
        this.resync('replay truncated by the server');
        return;
      default:
        break;
    }
    if (msg.type === 'hello' && !this.connectedBefore && msg.replayFrom === null) this.connectedBefore = true;
    this.eventListeners.forEach((l) => l(msg));
  }

  /** Commentary lines written while we were disconnected never reach us as events: fetch them. */
  private async refreshPendingCommentary() {
    const pending = this.state.balls.filter((b) => b.commentaryStatus === 'pending');
    if (pending.length === 0) return;
    try {
      const from = pending[0]!.seq - 1;
      const { balls } = await api<{ balls: Ball[] }>(`/matches/${enc(this.matchId)}/balls?since=${from}&limit=${this.state.lastSeq - from}`);
      const bySeq = new Map(balls.map((b) => [b.seq, b]));
      this.set({ balls: this.state.balls.map((b) => (b.commentaryStatus === 'pending' && bySeq.get(b.seq)?.commentary ? { ...b, ...pick(bySeq.get(b.seq)!) } : b)) });
    } catch {
      /* the next commentary event or reconnect will try again */
    }
  }
}

function pick(b: Ball): Pick<Ball, 'commentary' | 'commentarySource' | 'commentaryStatus'> {
  return { commentary: b.commentary, commentarySource: b.commentarySource, commentaryStatus: b.commentaryStatus };
}

/**
 * Where the socket lives. Same origin by default; VITE_API_URL points the web app at an API on
 * another host (e.g. a static frontend on one platform, the realtime server on another).
 */
function apiSocketBase(): string {
  const configured = import.meta.env.VITE_API_URL as string | undefined;
  if (configured) return configured.replace(/^http/, 'ws').replace(/\/$/, '');
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;
}

const registry = new Map<string, LiveMatch>();
export function liveMatch(matchId: string): LiveMatch {
  let m = registry.get(matchId);
  if (!m) registry.set(matchId, (m = new LiveMatch(matchId)));
  return m;
}

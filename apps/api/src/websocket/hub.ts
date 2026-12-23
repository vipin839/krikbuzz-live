/**
 * WebSocket hub at /ws?matchId=<id>&since=<seq>.
 *
 * Gap-free reconnect — the order is what makes it correct:
 *   1. register the socket in the match room in CATCH-UP mode: live events are buffered, not sent
 *   2. read the high-water seq from Postgres
 *   3. replay balls (since, highWater] in seq order, 100 at a time (history.ts), waiting for the socket to drain
 *   4. flush the buffer: drop balls with seq <= last sent (duplicates), send the rest in order
 *   5. switch to LIVE mode
 * A ball committed during replay is either <= highWater (in the query) or published after we
 * registered (in the buffer). It cannot be in neither, and dedupe by seq removes it if in both.
 *
 * In LIVE mode a ball whose seq skips ahead (a pub/sub message was lost) puts the socket back into
 * catch-up and backfills the gap from Postgres, so the database is always the recovery path.
 */
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { eq } from 'drizzle-orm';
import { WebSocket, WebSocketServer } from 'ws';
import type { ServerMessage } from '@krikbuzz/shared';
import type { Db } from '../database/client.js';
import { matches } from '../database/schema.js';
import type { BusEvent, EventBus } from '../events/bus.js';
import { stripPort } from '../utils/client-ip.js';
import type { Logger } from '../utils/logger.js';
import { BLOCK, BallHistory } from './history.js';

/**
 * Client IP for per-IP limits. Behind `trustProxyHops` trusted proxies the real client is the entry
 * that many hops from the right of X-Forwarded-For (the left-most entry is client-controlled).
 */
export function clientIp(req: IncomingMessage, trustProxyHops: number): string {
  const direct = req.socket.remoteAddress ?? 'unknown';
  if (trustProxyHops <= 0) return direct;
  const chain = String(req.headers['x-forwarded-for'] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return stripPort(chain[chain.length - trustProxyHops] ?? chain[0] ?? direct);
}

export interface HubOptions {
  trustProxyHops: number;
  heartbeatMs: number;
  maxReplay: number;
  maxBufferedBytes: number;
  maxConnections: number;
  maxConnectionsPerIp: number;
  instanceId: string;
}

interface Client {
  id: number;
  ws: WebSocket;
  /** the connection under `ws`, to send many balls in one network write */
  socket: Duplex;
  matchId: string;
  ip: string;
  mode: 'catchup' | 'live';
  /** highest ball seq delivered to this socket */
  lastSeq: number;
  buffer: ServerMessage[];
  alive: boolean;
}

const MAX_CATCHUP_BUFFER = 10_000;

export class WsHub {
  private wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 });
  private rooms = new Map<string, Set<Client>>();
  private perIp = new Map<string, number>();
  private seenOutbox = new Set<number>();
  private seenOrder: number[] = [];
  private heartbeat: NodeJS.Timeout | null = null;
  private unsubscribe: (() => void) | null = null;
  private nextId = 1;
  private history: BallHistory;
  private turns: Promise<void> = Promise.resolve();
  private total = 0;
  stats = { delivered: 0, replayed: 0, slowConsumersDropped: 0, gapsRepaired: 0 };

  constructor(
    private db: Db,
    private bus: EventBus,
    private log: Logger,
    private opts: HubOptions,
  ) {
    this.history = new BallHistory(db);
  }

  attach(server: Server): void {
    server.on('upgrade', (req, socket, head) => void this.onUpgrade(req, socket, head));
    this.unsubscribe = this.bus.subscribe((e) => this.onBusEvent(e));
    this.heartbeat = setInterval(() => this.beat(), this.opts.heartbeatMs);
  }

  viewers(matchId: string): number {
    return this.rooms.get(matchId)?.size ?? 0;
  }

  get connections(): number {
    return this.total;
  }

  private async onUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    // Node removes its socket 'error' listener before emitting 'upgrade', and ws only adds one inside
    // handleUpgrade. Without this guard a client resetting the connection while we await the DB
    // throws an uncaught ECONNRESET and takes the whole process down.
    const onSocketError = () => socket.destroy();
    socket.on('error', onSocketError);
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    const reject = (status: number, text: string) => {
      if (!socket.destroyed) socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Type: text/plain\r\n\r\n${text}`);
      socket.destroy();
    };
    const matchId = url.searchParams.get('matchId') ?? '';
    const sinceRaw = url.searchParams.get('since');
    const since = sinceRaw === null || sinceRaw === '' ? null : Number(sinceRaw);
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(matchId)) return reject(400, 'Bad Request');
    if (since !== null && (!Number.isSafeInteger(since) || since < 0)) return reject(400, 'Bad Request');

    const ip = clientIp(req, this.opts.trustProxyHops);
    if (this.total >= this.opts.maxConnections || (this.perIp.get(ip) ?? 0) >= this.opts.maxConnectionsPerIp) {
      return reject(503, 'Service Unavailable');
    }
    // Reserve the slot now, before the await, so parallel upgrades cannot all pass the cap check.
    this.total += 1;
    this.perIp.set(ip, (this.perIp.get(ip) ?? 0) + 1);
    const release = () => this.releaseSlot(ip);
    let exists: boolean;
    try {
      const [m] = await this.db.select({ id: matches.id }).from(matches).where(eq(matches.id, matchId));
      exists = Boolean(m);
    } catch {
      release();
      return reject(503, 'Service Unavailable');
    }
    if (!exists || socket.destroyed) {
      release();
      return exists ? undefined : reject(404, 'Not Found');
    }
    socket.removeListener('error', onSocketError);
    // If the socket dies during the handshake, onConnection never runs: release the slot here.
    let handedOver = false;
    socket.once('close', () => {
      if (!handedOver) release();
    });
    this.wss.handleUpgrade(req, socket, head, (ws) => {
      handedOver = true;
      this.onConnection(ws, socket, matchId, since, ip);
    });
  }

  private releaseSlot(ip: string) {
    this.total -= 1;
    const n = (this.perIp.get(ip) ?? 1) - 1;
    if (n <= 0) this.perIp.delete(ip);
    else this.perIp.set(ip, n);
  }

  private onConnection(ws: WebSocket, socket: Duplex, matchId: string, since: number | null, ip: string) {
    const client: Client = { id: this.nextId++, ws, socket, matchId, ip, mode: 'catchup', lastSeq: since ?? 0, buffer: [], alive: true };
    // Step 1: register BEFORE reading the database.
    let room = this.rooms.get(matchId);
    if (!room) this.rooms.set(matchId, (room = new Set()));
    room.add(client); // the connection slot was already reserved in onUpgrade

    ws.on('pong', () => (client.alive = true));
    ws.on('message', (raw) => {
      client.alive = true;
      try {
        const msg = JSON.parse(String(raw)) as { type?: string };
        if (msg.type === 'ping') this.sendRaw(client, JSON.stringify({ type: 'pong', t: Date.now() }));
      } catch {
        /* ignore non-JSON frames */
      }
    });
    ws.on('close', () => this.remove(client));
    ws.on('error', () => this.remove(client));

    void this.catchUp(client, since, true).catch((err) => {
      this.log.error({ err }, 'ws catch-up failed');
      ws.close(1011, 'replay failed');
    });
  }

  private remove(c: Client) {
    const room = this.rooms.get(c.matchId);
    if (!room?.delete(c)) return;
    if (room.size === 0) this.rooms.delete(c.matchId);
    this.releaseSlot(c.ip);
  }

  /** Replay from Postgres, then flush what was buffered meanwhile, then go live. */
  private async catchUp(c: Client, since: number | null, first: boolean): Promise<void> {
    const [m] = await this.db.select({ lastSeq: matches.lastSeq }).from(matches).where(eq(matches.id, c.matchId));
    const highWater = m?.lastSeq ?? 0;

    let cursor: number;
    let truncatedFrom: number | null = null;
    if (since === null) {
      // Fresh client that asked for no history: live from "now".
      cursor = highWater;
    } else {
      cursor = Math.min(since, highWater); // a client ahead of the server (DB reset) is pulled back
      if (highWater - cursor > this.opts.maxReplay) {
        truncatedFrom = cursor;
        cursor = highWater - this.opts.maxReplay;
      }
      if (highWater - cursor > BLOCK) {
        // A long way back: retention may have removed the oldest balls. Say so instead of skipping them silently.
        const oldest = (await this.history.firstAfter(c.matchId, cursor)) ?? highWater + 1;
        if (oldest > cursor + 1) {
          truncatedFrom ??= cursor;
          cursor = Math.min(oldest - 1, highWater);
        }
      }
    }
    if (first) {
      this.sendJson(c, { type: 'hello', matchId: c.matchId, serverSeq: highWater, replayFrom: since === null ? null : cursor, instanceId: this.opts.instanceId });
    }
    if (truncatedFrom !== null) {
      // Not everything can be replayed: the client is told to reload a snapshot.
      this.sendJson(c, { type: 'replay_truncated', matchId: c.matchId, requestedSince: truncatedFrom, resumedFrom: cursor });
    }
    c.lastSeq = cursor;

    let replayed = 0;
    while (cursor < highWater) {
      const block = await this.history.block(c.matchId, cursor + 1);
      const missed = block.filter((b) => b.seq > cursor && b.seq <= highWater);
      const next = missed[0]?.seq ?? (await this.history.firstAfter(c.matchId, cursor));
      if (next === null || next > highWater) break;
      if (next > cursor + 1) {
        // The next balls were removed by retention: say so, and go on with the oldest one still stored.
        this.sendJson(c, { type: 'replay_truncated', matchId: c.matchId, requestedSince: cursor, resumedFrom: next - 1 });
        cursor = next - 1;
      }
      if (missed.length === 0) continue;
      await this.myTurn();
      c.socket.cork();
      for (const b of missed) {
        this.sendRaw(c, b.data);
        c.lastSeq = b.seq;
      }
      c.socket.uncork();
      replayed += missed.length;
      cursor = missed[missed.length - 1]!.seq;
      if (!(await this.drained(c))) return;
    }
    if (c.lastSeq < highWater) c.lastSeq = highWater;
    this.stats.replayed += replayed;

    // Flush the buffer synchronously: no await between here and mode = 'live'.
    const buffered = c.buffer;
    c.buffer = [];
    for (let i = 0; i < buffered.length; i++) {
      const msg = buffered[i]!;
      if (msg.type === 'ball') {
        if (msg.seq <= c.lastSeq) continue; // already sent by replay
        if (msg.seq > c.lastSeq + 1) {
          // Something between is missing from the buffer: backfill from the database again.
          c.buffer = buffered.slice(i);
          this.stats.gapsRepaired += 1;
          return this.catchUp(c, c.lastSeq, false);
        }
        this.sendRaw(c, JSON.stringify(msg));
        c.lastSeq = msg.seq;
      } else {
        this.sendRaw(c, JSON.stringify(msg));
      }
    }
    if (since !== null || !first) {
      this.sendJson(c, { type: 'replay_complete', matchId: c.matchId, lastSeq: c.lastSeq, replayed });
    }
    c.mode = 'live';
  }

  /** One block per event-loop round, whoever is catching up, so live balls go out in between. */
  private myTurn(): Promise<void> {
    return (this.turns = this.turns.then(() => new Promise((r) => setImmediate(r))));
  }

  /** Wait until the socket's send buffer is small again (back-pressure during long replays). */
  private async drained(c: Client): Promise<boolean> {
    for (let i = 0; i < 200 && c.ws.readyState === WebSocket.OPEN && c.ws.bufferedAmount > 256 * 1024; i++) {
      await new Promise((r) => setTimeout(r, 25));
    }
    return c.ws.readyState === WebSocket.OPEN;
  }

  private onBusEvent(e: BusEvent) {
    // At-least-once relay: drop events we have already fanned out.
    if (this.seenOutbox.has(e.outboxId)) return;
    this.seenOutbox.add(e.outboxId);
    this.seenOrder.push(e.outboxId);
    if (this.seenOrder.length > 20_000) {
      for (const id of this.seenOrder.splice(0, 10_000)) this.seenOutbox.delete(id);
    }
    const room = this.rooms.get(e.matchId);
    if (!room || room.size === 0) return;
    const data = JSON.stringify(e.message); // serialise once, send to everyone
    for (const c of room) this.deliver(c, e.message, data);
  }

  private deliver(c: Client, msg: ServerMessage, data: string) {
    if (c.mode === 'catchup') {
      c.buffer.push(msg);
      if (c.buffer.length > MAX_CATCHUP_BUFFER) c.ws.close(1013, 'catch-up overflow, reconnect');
      return;
    }
    if (msg.type === 'ball') {
      if (msg.seq <= c.lastSeq) return; // duplicate
      if (msg.seq > c.lastSeq + 1) {
        // Gap: re-enter catch-up and backfill from Postgres.
        c.mode = 'catchup';
        c.buffer.push(msg);
        this.stats.gapsRepaired += 1;
        void this.catchUp(c, c.lastSeq, false).catch(() => c.ws.close(1011, 'replay failed'));
        return;
      }
      c.lastSeq = msg.seq;
    }
    this.sendRaw(c, data);
  }

  private sendJson(c: Client, msg: ServerMessage) {
    this.sendRaw(c, JSON.stringify(msg));
  }

  private sendRaw(c: Client, data: string | Buffer) {
    if (c.ws.readyState !== WebSocket.OPEN) return;
    if (c.mode === 'live' && c.ws.bufferedAmount > this.opts.maxBufferedBytes) {
      // Slow consumer: drop it instead of growing memory. It reconnects with `since` and replays.
      this.stats.slowConsumersDropped += 1;
      c.ws.terminate();
      return;
    }
    c.ws.send(data, { binary: false });
    this.stats.delivered += 1;
  }

  private beat() {
    this.history.sweep();
    for (const room of this.rooms.values()) {
      for (const c of room) {
        if (!c.alive) {
          c.ws.terminate();
          continue;
        }
        c.alive = false;
        try {
          c.ws.ping();
        } catch {
          /* socket already closing */
        }
      }
    }
  }

  async close(): Promise<void> {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.unsubscribe?.();
    for (const room of this.rooms.values()) for (const c of room) c.ws.close(1001, 'server shutting down');
    this.rooms.clear();
    await new Promise<void>((r) => this.wss.close(() => r()));
  }
}

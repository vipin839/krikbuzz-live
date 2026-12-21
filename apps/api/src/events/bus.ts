import { EventEmitter } from 'node:events';
import { Redis } from 'ioredis';
import type { ServerMessage } from '@krikbuzz/shared';
import type { Logger } from '../utils/logger.js';

/** One published event. `outboxId` lets receivers drop duplicates after a relay retry. */
export interface BusEvent {
  outboxId: number;
  matchId: string;
  message: ServerMessage;
}

export interface EventBus {
  readonly kind: 'memory' | 'redis';
  publish(event: BusEvent): Promise<void>;
  subscribe(handler: (event: BusEvent) => void): () => void;
  close(): Promise<void>;
}

/** Single-process bus. Used when REDIS_URL is not set (one instance). */
export class MemoryBus implements EventBus {
  readonly kind = 'memory' as const;
  private emitter = new EventEmitter().setMaxListeners(0);
  async publish(event: BusEvent) {
    this.emitter.emit('event', event);
  }
  subscribe(handler: (event: BusEvent) => void) {
    this.emitter.on('event', handler);
    return () => void this.emitter.off('event', handler);
  }
  async close() {
    this.emitter.removeAllListeners();
  }
}

const CHANNEL = 'krikbuzz:events';

/**
 * Redis pub/sub bus (G1). Every instance subscribes; the relay on the leader publishes once and each
 * instance fans out to its own sockets. Pub/sub is fire-and-forget, so the database stays the source
 * of truth: a socket that misses a message detects the seq gap and is backfilled from Postgres.
 */
export class RedisBus implements EventBus {
  readonly kind = 'redis' as const;
  private pub: Redis;
  private sub: Redis;
  private emitter = new EventEmitter().setMaxListeners(0);

  constructor(url: string, log: Logger) {
    this.pub = new Redis(url, { maxRetriesPerRequest: 3, lazyConnect: false });
    this.sub = new Redis(url, { maxRetriesPerRequest: null });
    for (const c of [this.pub, this.sub]) c.on('error', (err) => log.warn({ err: err.message }, 'redis error'));
    this.sub.subscribe(CHANNEL).catch((err) => log.error({ err }, 'redis subscribe failed'));
    this.sub.on('message', (_channel, raw) => {
      try {
        this.emitter.emit('event', JSON.parse(raw) as BusEvent);
      } catch (err) {
        log.warn({ err }, 'bad bus message');
      }
    });
  }
  async publish(event: BusEvent) {
    await this.pub.publish(CHANNEL, JSON.stringify(event));
  }
  subscribe(handler: (event: BusEvent) => void) {
    this.emitter.on('event', handler);
    return () => void this.emitter.off('event', handler);
  }
  async close() {
    this.emitter.removeAllListeners();
    await Promise.allSettled([this.pub.quit(), this.sub.quit()]);
  }
}

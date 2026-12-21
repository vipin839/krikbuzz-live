import type { Redis } from 'ioredis';

/**
 * Sliding-window rate limiter: at most `limit` hits per `windowMs` per key.
 * Memory implementation for one instance; Redis implementation shares the window across instances.
 */
export interface RateLimiter {
  /** Records a hit. Returns 0 if allowed, otherwise ms until the next hit is allowed. */
  hit(key: string): Promise<number>;
}

export class MemoryRateLimiter implements RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(
    private limit: number,
    private windowMs: number,
    private now: () => number = Date.now,
  ) {}
  async hit(key: string): Promise<number> {
    const t = this.now();
    const recent = (this.hits.get(key) ?? []).filter((x) => t - x < this.windowMs);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return this.windowMs - (t - recent[0]!);
    }
    recent.push(t);
    this.hits.set(key, recent);
    if (this.hits.size > 50_000) this.sweep(t);
    return 0;
  }
  private sweep(t: number) {
    for (const [k, v] of this.hits) if (v.every((x) => t - x >= this.windowMs)) this.hits.delete(k);
  }
}

export class RedisRateLimiter implements RateLimiter {
  constructor(
    private redis: Redis,
    private prefix: string,
    private limit: number,
    private windowMs: number,
  ) {}
  async hit(key: string): Promise<number> {
    const k = `${this.prefix}:${key}`;
    const t = Date.now();
    // Atomic: drop old hits, count, add if under the limit.
    const script = `
      redis.call('ZREMRANGEBYSCORE', KEYS[1], 0, ARGV[1] - ARGV[2])
      local n = redis.call('ZCARD', KEYS[1])
      if n >= tonumber(ARGV[3]) then
        local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
        return tonumber(ARGV[2]) - (tonumber(ARGV[1]) - tonumber(oldest[2]))
      end
      redis.call('ZADD', KEYS[1], ARGV[1], ARGV[1] .. '-' .. math.random())
      redis.call('PEXPIRE', KEYS[1], ARGV[2])
      return 0`;
    const wait = (await this.redis.eval(script, 1, k, t, this.windowMs, this.limit)) as number;
    return Math.max(0, Number(wait));
  }
}

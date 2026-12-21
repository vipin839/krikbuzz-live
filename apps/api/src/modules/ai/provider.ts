/**
 * LLM access. Every AI feature goes through `AiClient.complete`, which adds:
 *  - a request budget (token bucket, requests per minute) so the free tier is never exceeded;
 *    low-priority work (commentary) gives way before high-priority work (moderation, ask)
 *  - a hard timeout and limited retries
 *  - a health status the UI can show ("AI offline") instead of pretending
 * Callers must always have a deterministic fallback: no core feature depends on the LLM.
 */
import type { Logger } from '../../utils/logger.js';

export interface CompletionRequest {
  system: string;
  user: string;
  maxTokens: number;
  temperature?: number;
  /** ask the provider for a JSON object response */
  json?: boolean;
  priority: 'high' | 'low';
  timeoutMs?: number;
}

export interface LlmProvider {
  readonly name: string;
  complete(req: CompletionRequest, signal: AbortSignal): Promise<string>;
}

export class AiUnavailableError extends Error {
  constructor(reason: string) {
    super(`AI unavailable: ${reason}`);
  }
}

/** Any provider exposing POST {base}/chat/completions (Groq, Gemini's OpenAI endpoint, OpenRouter...). */
export class OpenAICompatibleProvider implements LlmProvider {
  readonly name: string;
  constructor(
    private baseUrl: string,
    private apiKey: string,
    private model: string,
  ) {
    this.name = `openai_compatible:${model}`;
  }
  async complete(req: CompletionRequest, signal: AbortSignal): Promise<string> {
    const res = await fetch(`${this.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${this.apiKey}` },
      body: JSON.stringify({
        model: this.model,
        temperature: req.temperature ?? 0.4,
        max_tokens: req.maxTokens,
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content: req.user },
        ],
        ...(req.json ? { response_format: { type: 'json_object' } } : {}),
      }),
    });
    if (!res.ok) {
      // Body may echo the request; keep only a short, key-free excerpt.
      const text = (await res.text().catch(() => '')).slice(0, 200);
      const err = new Error(`provider HTTP ${res.status}: ${text}`) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || content.trim() === '') throw new Error('provider returned empty content');
    return content.trim();
  }
}

export type AiState = 'disabled' | 'ok' | 'degraded' | 'unavailable';

export interface AiStatus {
  provider: string;
  state: AiState;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastError: string | null;
  budgetPerMinute: number;
}

export class AiClient {
  private tokens: number;
  private lastRefill = Date.now();
  private consecutiveFailures = 0;
  private lastSuccessAt: Date | null = null;
  private lastErrorAt: Date | null = null;
  private lastError: string | null = null;
  /** Circuit breaker: after a 429 or repeated failures, stop calling the provider until this time. */
  private openUntil = 0;

  constructor(
    private provider: LlmProvider | null,
    private opts: { timeoutMs: number; maxRetries: number; maxRpm: number },
    private log: Logger,
  ) {
    this.tokens = opts.maxRpm;
  }

  get enabled(): boolean {
    return this.provider !== null;
  }

  status(): AiStatus {
    let state: AiState = 'disabled';
    if (this.provider) state = this.consecutiveFailures === 0 ? 'ok' : this.consecutiveFailures < 3 ? 'degraded' : 'unavailable';
    return {
      provider: this.provider?.name ?? 'none',
      state,
      lastSuccessAt: this.lastSuccessAt?.toISOString() ?? null,
      lastErrorAt: this.lastErrorAt?.toISOString() ?? null,
      lastError: this.lastError,
      budgetPerMinute: this.opts.maxRpm,
    };
  }

  private refill() {
    const now = Date.now();
    const elapsed = now - this.lastRefill;
    this.tokens = Math.min(this.opts.maxRpm, this.tokens + (elapsed / 60_000) * this.opts.maxRpm);
    this.lastRefill = now;
  }

  /** Low-priority work keeps 30% of the budget free for moderation and questions. */
  private take(priority: 'high' | 'low'): boolean {
    this.refill();
    const reserve = priority === 'low' ? this.opts.maxRpm * 0.3 : 0;
    if (this.tokens - 1 < reserve) return false;
    this.tokens -= 1;
    return true;
  }

  async complete(req: CompletionRequest): Promise<string> {
    if (!this.provider) throw new AiUnavailableError('no provider configured');
    if (Date.now() < this.openUntil) throw new AiUnavailableError('circuit open (provider recently refused or failed)');
    let lastErr: unknown;
    for (let attempt = 0; attempt <= this.opts.maxRetries; attempt++) {
      if (!this.take(req.priority)) throw new AiUnavailableError('request budget exhausted');
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), req.timeoutMs ?? this.opts.timeoutMs);
      try {
        const out = await this.provider.complete(req, ac.signal);
        this.consecutiveFailures = 0;
        this.lastSuccessAt = new Date();
        return out;
      } catch (err) {
        lastErr = err;
        this.consecutiveFailures += 1;
        this.lastErrorAt = new Date();
        this.lastError = ac.signal.aborted ? 'timeout' : (err as Error).message.slice(0, 160);
        const status = (err as { status?: number }).status;
        this.log.warn({ attempt, error: this.lastError }, 'llm call failed');
        // Do not hammer a provider that is rate limiting us or rejecting the request: open the breaker.
        if (status === 429) {
          this.openUntil = Date.now() + 30_000;
          break;
        }
        if (status !== undefined && status < 500) break;
        if (this.consecutiveFailures >= 5) this.openUntil = Date.now() + 15_000;
      } finally {
        clearTimeout(timer);
      }
    }
    throw new AiUnavailableError((lastErr as Error)?.message ?? 'unknown error');
  }
}

/** Parse a JSON object out of model output, tolerating code fences. */
export function parseJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const v = JSON.parse(cleaned.slice(start, end + 1));
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

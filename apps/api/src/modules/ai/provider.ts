/**
 * LLM access. Every AI feature goes through `AiClient.complete`, which adds:
 *  - a request budget (token bucket, requests per minute) so the free tier is never exceeded;
 *    low-priority work (commentary) gives way before high-priority work (moderation, ask)
 *  - a hard timeout and limited retries
 *  - failover: when a model is rate limited, out of its daily quota or overloaded, the next one is used
 *  - a health status the UI can show ("AI offline") instead of pretending
 * Callers must always have a deterministic fallback: no core feature depends on the LLM.
 */
import type { Logger } from '../../utils/logger.js';

export interface CompletionRequest {
  task: 'commentary' | 'summary' | 'ask' | 'moderation';
  system: string;
  user: string;
  maxTokens: number;
  temperature?: number;
  /** ask the provider for a JSON object response */
  json?: boolean;
  priority: 'high' | 'low';
  timeoutMs?: number;
  /** what the request is counted against in the daily budget (default: fan chat and questions) */
  usage?: UsageKey;
}

export interface UsageKey {
  kind: 'fan' | 'commentary' | 'summary';
  matchId: string;
  /** which game of the looping match */
  cycle: number;
}

interface ProviderError extends Error {
  status?: number;
  retryAfterMs?: number;
}

/** How long the provider asks us to wait, from the Retry-After header or Google's `retryDelay`. */
export function retryAfterMs(header: string | null, body: string): number | undefined {
  const s = Number(header) || Number(/"retryDelay":\s*"(\d+(?:\.\d+)?)s"/.exec(body)?.[1]);
  return s > 0 ? Math.ceil(s * 1000) : undefined;
}

export interface LlmProvider {
  readonly name: string;
  complete(req: CompletionRequest, signal: AbortSignal): Promise<string>;
}

export class AiUnavailableError extends Error {
  constructor(
    reason: string,
    /** false when no request reached a provider, so nothing was spent */
    readonly sent = false,
  ) {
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
      const text = await res.text().catch(() => '');
      const err = new Error(`provider HTTP ${res.status}: ${text.slice(0, 200)}`) as ProviderError;
      err.status = res.status;
      err.retryAfterMs = retryAfterMs(res.headers.get('retry-after'), text);
      throw err;
    }
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || content.trim() === '') throw new Error('provider returned empty content');
    return content.trim();
  }
}

type AiState = 'disabled' | 'ok' | 'degraded' | 'unavailable';

interface AiStatus {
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
  /** In order of preference. `openUntil` is a circuit breaker: after a 429 or repeated failures the model is skipped. */
  private models: { provider: LlmProvider; openUntil: number; failures: number }[];

  constructor(
    providers: LlmProvider | LlmProvider[] | null,
    private opts: { timeoutMs: number; maxRetries: number; maxRpm: number; onRequest?: (usage: UsageKey | undefined) => void },
    private log: Logger,
  ) {
    this.models = (providers ? [providers].flat() : []).map((provider) => ({ provider, openUntil: 0, failures: 0 }));
    this.tokens = opts.maxRpm;
  }

  get enabled(): boolean {
    return this.models.length > 0;
  }

  status(): AiStatus {
    let state: AiState = 'disabled';
    if (this.enabled) state = this.consecutiveFailures === 0 ? 'ok' : this.consecutiveFailures < 3 ? 'degraded' : 'unavailable';
    return {
      provider: (this.nextModel() ?? this.models[0])?.provider.name ?? 'none',
      state,
      lastSuccessAt: this.lastSuccessAt?.toISOString() ?? null,
      lastErrorAt: this.lastErrorAt?.toISOString() ?? null,
      lastError: this.lastError,
      budgetPerMinute: this.opts.maxRpm,
    };
  }

  /** false while every model is refusing: callers go straight to their fallback */
  get available(): boolean {
    return this.nextModel() !== undefined;
  }

  private nextModel() {
    return this.models.find((m) => Date.now() >= m.openUntil);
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
    if (!this.enabled) throw new AiUnavailableError('no provider configured');
    let lastErr: Error | null = null;
    // One attempt per model, plus the configured retries.
    for (let attempt = 0; attempt < this.models.length + this.opts.maxRetries; attempt++) {
      const model = this.nextModel();
      if (!model) break;
      if (!this.take(req.priority)) throw new AiUnavailableError('request budget exhausted', attempt > 0);
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), req.timeoutMs ?? this.opts.timeoutMs);
      try {
        this.opts.onRequest?.(req.usage);
        const out = await model.provider.complete(req, ac.signal);
        this.consecutiveFailures = 0;
        model.failures = 0;
        this.lastSuccessAt = new Date();
        return out;
      } catch (err) {
        lastErr = err as Error;
        this.consecutiveFailures += 1;
        model.failures += 1;
        this.lastErrorAt = new Date();
        this.lastError = ac.signal.aborted ? 'timeout' : lastErr.message.slice(0, 160);
        const { status, retryAfterMs: wait } = lastErr as ProviderError;
        this.log.warn({ attempt, model: model.provider.name, error: this.lastError }, 'llm call failed');
        // Never hammer a model that refuses: leave it alone for as long as it asks (a used-up daily quota
        // can mean hours; re-checked at least hourly) and let the next model take over.
        if (status === 429) model.openUntil = Date.now() + Math.min(Math.max(wait ?? 30_000, 1000), 3_600_000);
        else if (status === 503) model.openUntil = Date.now() + 15_000;
        else if (status !== undefined && status < 500) break; // our request is wrong; another try cannot help
        else if (model.failures >= 5) model.openUntil = Date.now() + 15_000;
        // A caller that is waiting has waited long enough after one timeout.
        if (ac.signal.aborted) break;
      } finally {
        clearTimeout(timer);
      }
    }
    throw new AiUnavailableError(lastErr?.message ?? 'circuit open (provider recently refused or failed)', lastErr !== null);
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

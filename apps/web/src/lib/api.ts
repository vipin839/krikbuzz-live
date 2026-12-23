/** One place for HTTP: bearer token, JSON, and errors normalised to ApiError. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
  get retryAfterMs(): number | null {
    const d = this.details as { retryAfterMs?: number } | undefined;
    return typeof d?.retryAfterMs === 'number' ? d.retryAfterMs : null;
  }
}

/** An error page from something in front of the API (a host restarting, a proxy), not an answer from the API itself. */
const NOT_OURS = 'HTTP_ERROR';

/** The server answered and will answer the same again (no such match, not allowed): trying again cannot help. */
export const isFinal = (err: unknown): boolean =>
  err instanceof ApiError && err.code !== NOT_OURS && err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429;

let getToken: () => string | null = () => null;
let onUnauthorized: () => void = () => {};

export function configureApi(opts: { getToken: () => string | null; onUnauthorized: () => void }) {
  getToken = opts.getToken;
  onUnauthorized = opts.onUnauthorized;
}

/** Same origin by default; VITE_API_URL points the web app at an API on another host. */
const API_BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/$/, '');

export async function api<T>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  const token = getToken();
  if (token) headers.authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: init.signal,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError(0, 'NETWORK', "Can't reach Krikbuzz Live. Check your connection.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const e = (data as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error;
    if (res.status === 401 && token) onUnauthorized();
    throw new ApiError(res.status, e?.code ?? NOT_OURS, e?.message ?? `Request failed (${res.status})`, e?.details);
  }
  return data as T;
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  return 'Something went wrong. Please try again.';
}

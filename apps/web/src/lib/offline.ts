import { ApiError } from './api';

/** `savedAt` is set only when the data came from this device because the server could not be reached. */
export type Saved<T> = T & { savedAt?: string };

const PREFIX = 'krikbuzz.saved.';
const RETRY_MS = 600;

/** Copies made in this visit: newer than the stored one when the browser's storage is full or blocked. */
const inMemory = new Map<string, Copy<unknown>>();
interface Copy<T> {
  savedAt: string;
  data: T;
}

const unreachable = (err: unknown) => err instanceof ApiError && (err.status === 0 || err.status >= 500);

/** One failed request is not "offline": try again before showing an old copy. */
async function persistent<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (err) {
    if (!unreachable(err) || navigator.onLine === false) throw err;
    await new Promise((r) => setTimeout(r, RETRY_MS));
  }
  return load();
}

/**
 * Loads from the server and keeps a copy on this device. When the server can't be reached, returns the copy
 * marked with the time it was saved, so the page can say how old it is instead of passing it off as live.
 */
export async function withSavedCopy<T extends object>(key: string, load: () => Promise<T>): Promise<Saved<T>> {
  try {
    const data = await persistent(load);
    const copy: Copy<T> = { savedAt: new Date().toISOString(), data };
    inMemory.set(key, copy);
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(copy));
    } catch {
      /* storage is full or blocked: the live page still works */
    }
    return data;
  } catch (err) {
    const copy = unreachable(err) ? read<T>(key) : null;
    if (!copy) throw err;
    return { ...copy.data, savedAt: copy.savedAt };
  }
}

function read<T>(key: string): Copy<T> | null {
  const recent = inMemory.get(key) as Copy<T> | undefined;
  if (recent) return recent;
  try {
    const v = JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null') as Copy<T> | null;
    return v?.data && v.savedAt ? v : null;
  } catch {
    return null;
  }
}

export function registerServiceWorker(): void {
  // The development server has no built files to store.
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('/sw.js').catch((err: unknown) => console.warn('[pwa] service worker not registered', err));
}

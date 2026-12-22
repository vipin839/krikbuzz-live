import { ApiError } from './api';

/** `savedAt` is set only when the data came from this device because the server could not be reached. */
export type Saved<T> = T & { savedAt?: string };

const PREFIX = 'krikbuzz.saved.';

/**
 * Loads from the server and keeps a copy on this device. When the server can't be reached, returns the copy
 * marked with the time it was saved, so the page can say how old it is instead of passing it off as live.
 */
export async function withSavedCopy<T extends object>(key: string, load: () => Promise<T>): Promise<Saved<T>> {
  try {
    const data = await load();
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify({ savedAt: new Date().toISOString(), data }));
    } catch {
      /* storage is full or blocked: the live page still works */
    }
    return data;
  } catch (err) {
    const unreachable = err instanceof ApiError && (err.status === 0 || err.status >= 500);
    const copy = unreachable ? read<T>(key) : null;
    if (!copy) throw err;
    return { ...copy.data, savedAt: copy.savedAt };
  }
}

function read<T>(key: string): { savedAt: string; data: T } | null {
  try {
    const v = JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null') as { savedAt: string; data: T } | null;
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

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/lib/api';
import { withSavedCopy } from '../src/lib/offline';

const offline = () => Promise.reject(new ApiError(0, 'NETWORK', 'offline'));
beforeEach(() => localStorage.clear());

describe('saved copy for offline use', () => {
  it('live data is never marked as saved', async () => {
    expect(await withSavedCopy('scorecard.demo', async () => ({ cycle: 7 }))).toEqual({ cycle: 7 });
  });

  it('without a connection, returns the last data with the time it was saved', async () => {
    vi.setSystemTime('2026-12-22T10:00:00Z');
    await withSavedCopy('scorecard.demo', async () => ({ cycle: 7 }));
    vi.setSystemTime('2026-12-22T12:30:00Z');
    expect(await withSavedCopy('scorecard.demo', offline)).toEqual({ cycle: 7, savedAt: '2026-12-22T10:00:00.000Z' });
    expect(await withSavedCopy('scorecard.demo', () => Promise.reject(new ApiError(503, 'HTTP_ERROR', 'restarting')))).toHaveProperty('savedAt');
    vi.useRealTimers();
  });

  it('a real answer from the server, such as 404, is not hidden by an old copy', async () => {
    await withSavedCopy('match.demo', async () => ({ id: 'demo' }));
    await expect(withSavedCopy('match.demo', () => Promise.reject(new ApiError(404, 'NOT_FOUND', 'gone')))).rejects.toThrow('gone');
  });

  it('nothing saved, damaged data and another match all give the original error', async () => {
    await expect(withSavedCopy('scorecard.demo', offline)).rejects.toThrow('offline');
    localStorage.setItem('krikbuzz.saved.scorecard.demo', '{broken');
    await expect(withSavedCopy('scorecard.demo', offline)).rejects.toThrow('offline');
  });

  it('still works when the browser blocks storage', async () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(await withSavedCopy('x', async () => ({ a: 1 }))).toEqual({ a: 1 });
    spy.mockRestore();
  });
});

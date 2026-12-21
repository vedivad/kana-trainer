// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// When sync runs: the server and the database are replaced, only the timing is tested.
const syncOnce = vi.fn();
vi.mock('../db/sync.ts', () => ({ syncOnce, httpTransport: () => ({}), forgetSpace: vi.fn() }));
vi.mock('../db/instance.ts', () => ({ db: {} }));


async function load() {
  vi.resetModules();
  vi.stubEnv('VITE_SYNC_URL', 'https://sync.test');
  const { encodeSyncCode } = await import('../engine/sync.ts');
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
  vi.stubGlobal('window', { dispatchEvent: vi.fn() });
  localStorage.setItem('kana-trainer:sync', JSON.stringify({ code: encodeSyncCode(new Uint8Array(16)), cursor: 0, pushedUntil: null, lastSyncAt: null }));
  return import('./sync.ts');
}

describe('when sync runs', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    syncOnce.mockReset().mockResolvedValue({ cursor: 1, pushedUntil: null, changed: false });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('runs on a moment that matters even right after another run; a tab switch waits a minute', async () => {
    const sync = await load();
    sync.syncSoon('now');
    await vi.waitFor(() => expect(syncOnce).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(10_000);
    sync.syncSoon();
    expect(syncOnce).toHaveBeenCalledTimes(1);
    // Back from a session, or the app comes into view: it runs again.
    sync.syncSoon('now');
    await vi.waitFor(() => expect(syncOnce).toHaveBeenCalledTimes(2));
    // But not twice within seconds.
    sync.syncSoon('now');
    expect(syncOnce).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(60_000);
    sync.syncSoon();
    await vi.waitFor(() => expect(syncOnce).toHaveBeenCalledTimes(3));
  });

  it('is tried again soon after a failure, waiting longer each time, and not after a success', async () => {
    const sync = await load();
    expect(sync.retryDelay()).toBeNull();
    syncOnce.mockRejectedValue(new TypeError('offline'));
    await sync.syncNow();
    expect(sync.retryDelay()).toBe(sync.RETRY_MS[0]);
    await sync.syncNow();
    expect(sync.retryDelay()).toBe(sync.RETRY_MS[1]);
    await sync.syncNow();
    await sync.syncNow();
    expect(sync.retryDelay()).toBe(sync.RETRY_MS[2]);
    syncOnce.mockResolvedValue({ cursor: 2, pushedUntil: null, changed: false });
    await sync.syncNow();
    expect(sync.retryDelay()).toBeNull();
  });
});

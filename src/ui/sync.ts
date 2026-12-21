import { useSyncExternalStore } from 'react';
import { db } from '../db/instance.ts';
import { forgetSpace, httpTransport, syncOnce } from '../db/sync.ts';
import { decodeSyncCode, encodeSyncCode, normalizeSyncCode, syncCodeFrom } from '../engine/sync.ts';

// Sync on this device: whether it is on, its code and cursor (kept in
// localStorage, since they belong to the device and are never synced or
// exported), when it runs, and the status the Settings card shows.
//
// It runs as soon as the tabs show (at launch, and back from a session, so
// what was just practised goes up), when the app comes into view or goes out
// of it, when the connection comes back, and every few minutes while a tab is
// open; never in a session, so cards don't change under a test. Switching
// tabs and the timer run it at most once a minute. A run that failed is tried
// again after 15 s, a minute, then five. A run that pulled changes reloads the tab.

/** The sync Worker's address; sync is offered only when the build has one. */
export const SYNC_URL: string | undefined = import.meta.env.VITE_SYNC_URL || undefined;

const KEY = 'kana-trainer:sync';
/** Runs started by switching tabs or by the timer are at least this far apart. */
const MIN_GAP_MS = 60_000;
/** Runs on a moment that matters (launch, coming into view, back online) are only kept from piling up. */
const PROMPT_GAP_MS = 3_000;
/** After a failed run, the next tries: then every five minutes, with the timer. */
export const RETRY_MS = [15_000, 60_000, 5 * 60_000] as const;
export const SYNC_INTERVAL_MS = 5 * 60_000;
/** Dispatched on window after a run that changed this device's data. */
export const SYNC_CHANGED_EVENT = 'kana-sync-changed';

interface Stored {
  code: string;
  cursor: number;
  pushedUntil: string | null;
  lastSyncAt: string | null;
}

export interface SyncStatus {
  /** Sync is offered at all (the build knows the server). */
  available: boolean;
  on: boolean;
  code: string | null;
  syncing: boolean;
  lastSyncAt: string | null;
  error: string | null;
}

function load(): Stored | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Stored> | null;
    if (!raw || typeof raw.code !== 'string' || !decodeSyncCode(raw.code)) return null;
    return {
      code: raw.code,
      cursor: typeof raw.cursor === 'number' ? raw.cursor : 0,
      pushedUntil: typeof raw.pushedUntil === 'string' ? raw.pushedUntil : null,
      lastSyncAt: typeof raw.lastSyncAt === 'string' ? raw.lastSyncAt : null,
    };
  } catch {
    return null;
  }
}

function store(value: Stored | null) {
  if (value) localStorage.setItem(KEY, JSON.stringify(value));
  else localStorage.removeItem(KEY);
}

// ---- Status, for the Settings card ----

let status: SyncStatus = statusFrom(load(), false, null);
const listeners = new Set<() => void>();

function statusFrom(stored: Stored | null, syncing: boolean, error: string | null): SyncStatus {
  return { available: SYNC_URL !== undefined, on: stored !== null, code: stored?.code ?? null, syncing, lastSyncAt: stored?.lastSyncAt ?? null, error };
}

function setStatus(syncing: boolean, error: string | null) {
  status = statusFrom(load(), syncing, error);
  for (const l of listeners) l();
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => status,
  );
}

/** Whether this device syncs: reset and import then leave tombstones for the others. */
export function isSyncOn(): boolean {
  return SYNC_URL !== undefined && load() !== null;
}

// ---- Running ----

let running: Promise<void> | null = null;
let lastStart = 0;
/** Failed runs in a row, for the retry delay. */
let failures = 0;

/** Runs a sync now (or joins the one under way). Errors end up in the status, not thrown. */
export function syncNow(): Promise<void> {
  if (running) return running;
  const stored = load();
  if (!SYNC_URL || !stored) return Promise.resolve();
  lastStart = Date.now();
  setStatus(true, null);
  running = (async () => {
    try {
      const result = await syncOnce(db, stored.code, stored, httpTransport(SYNC_URL));
      // Stopped or given a new code meanwhile: don't bring the old one back.
      if (load()?.code !== stored.code) return;
      store({ code: stored.code, cursor: result.cursor, pushedUntil: result.pushedUntil, lastSyncAt: new Date().toISOString() });
      failures = 0;
      setStatus(false, null);
      if (result.changed) window.dispatchEvent(new Event(SYNC_CHANGED_EVENT));
    } catch (e) {
      failures++;
      setStatus(false, e instanceof TypeError ? 'Couldn’t reach the sync server. It will try again later.' : e instanceof Error ? e.message : 'Sync failed.');
    } finally {
      running = null;
    }
  })();
  return running;
}

/**
 * A sync on a trigger: `soon` (a tab switched to, the timer) is skipped if
 * one ran less than a minute ago; `now` (the tabs appearing, the app coming
 * into view or going out of it, back online) only if one started seconds ago.
 */
export function syncSoon(when: 'soon' | 'now' = 'soon'): void {
  if (!isSyncOn() || running || Date.now() - lastStart < (when === 'now' ? PROMPT_GAP_MS : MIN_GAP_MS)) return;
  void syncNow();
}

/** How long to wait before trying a failed run again; null when the last run didn't fail. */
export function retryDelay(): number | null {
  return failures === 0 ? null : RETRY_MS[Math.min(failures, RETRY_MS.length) - 1]!;
}

// ---- Turning it on and off ----

/** Turns sync on with a new code: this device's progress goes up first. */
export async function startSync(): Promise<string> {
  const code = encodeSyncCode(crypto.getRandomValues(new Uint8Array(16)));
  store({ code, cursor: 0, pushedUntil: null, lastSyncAt: null });
  await syncNow();
  return code;
}

/** Joins the devices of a code (typed, or a pasted link): their progress and this one's are merged. Null if it isn't a code. */
export async function joinSync(input: string): Promise<boolean> {
  const code = normalizeSyncCode(syncCodeFrom(input));
  if (!code || !decodeSyncCode(code)) return false;
  store({ code: code.match(/.{1,4}/g)!.join('-'), cursor: 0, pushedUntil: null, lastSyncAt: null });
  await syncNow();
  return true;
}

/** Stops syncing on this device; its progress stays, and the other devices go on syncing. */
export async function stopSync(): Promise<void> {
  store(null);
  await db.syncTombstones.clear();
  setStatus(false, null);
}

/**
 * Moves to a new code (if the old one was shared by mistake): the old space
 * is deleted from the server and this device's progress goes up under the
 * new one. Other devices have to join again with the new code.
 */
export async function newSyncCode(): Promise<void> {
  const old = load();
  if (!SYNC_URL || !old) return;
  await forgetSpace(old.code, httpTransport(SYNC_URL));
  await startSync();
}

/** The link that opens the app on another device and joins it. */
export function joinLink(code: string): string {
  return `${location.origin}${import.meta.env.BASE_URL}#/sync/${code}`;
}

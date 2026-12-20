import { decodeSyncCode, incomingWins, chunk } from '../engine/sync.ts';
import { type KanaDb, PRIMARY_KEYS, TABLE_NAMES, type TableName } from './schema.ts';

// Sync with the server (sync-worker/): pull what other devices changed,
// merge it, then push what changed here.
//
// Everything the server sees is derived from the sync code with HKDF: a
// token that names the space, an AES-GCM key that encrypts every record, and
// an HMAC key that turns a record's table and id into an opaque id. The
// server stores ciphertext under that id with the record's updatedAt, which
// decides which copy wins, here and there alike.

/** How the server is reached; swapped for an in-memory one in tests. */
export interface SyncTransport {
  push(token: string, records: readonly SyncWireRecord[]): Promise<void>;
  pull(token: string, since: number): Promise<{ records: SyncWireRecord[]; cursor: number; more: boolean }>;
  deleteSpace(token: string): Promise<void>;
}

/** A record as it travels: opaque id, ciphertext, and the time that decides which copy wins. */
export interface SyncWireRecord {
  rid: string;
  data: string;
  updatedAt: string;
}

/** What a device remembers about its sync, between runs. */
export interface SyncCursor {
  /** The server's change number up to which this device has pulled. */
  cursor: number;
  /** Records changed after this time are pushed next time; null pushes everything. */
  pushedUntil: string | null;
}

export interface SyncResult extends SyncCursor {
  /** Whether anything pulled changed this device's data (the screens then reload). */
  changed: boolean;
  pulled: number;
  pushed: number;
}

/** Records changed this long before a run's start are pushed again next time, in case a write landed late. */
const PUSH_OVERLAP_MS = 10 * 60_000;
const PUSH_BATCH = 500;

interface Keys {
  token: string;
  encrypt: CryptoKey;
  recordId: CryptoKey;
}

/** What a sync code gives: the token, the encryption key and the record-id key. */
export async function deriveKeys(code: string): Promise<Keys> {
  const secret = decodeSyncCode(code);
  if (!secret) throw new Error('Not a sync code.');
  const base = await crypto.subtle.importKey('raw', secret as BufferSource, 'HKDF', false, ['deriveBits', 'deriveKey']);
  const params = (info: string): HkdfParams => ({
    name: 'HKDF',
    hash: 'SHA-256',
    salt: new TextEncoder().encode('kana-trainer sync v1'),
    info: new TextEncoder().encode(info),
  });
  const token = base64url(new Uint8Array(await crypto.subtle.deriveBits(params('token'), base, 256)));
  const encrypt = await crypto.subtle.deriveKey(params('encrypt'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const recordId = await crypto.subtle.deriveKey(params('record id'), base, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']);
  return { token, encrypt, recordId };
}

/** One sync run: pull and merge, then push. Throws on a network or server error; nothing is lost, the next run picks up. */
export async function syncOnce(db: KanaDb, code: string, state: SyncCursor, transport: SyncTransport, now: () => Date = () => new Date()): Promise<SyncResult> {
  const keys = await deriveKeys(code);

  // Pull everything after the cursor, page by page.
  let cursor = state.cursor;
  let changed = false;
  let pulled = 0;
  for (;;) {
    const page = await transport.pull(keys.token, cursor);
    const payloads = await Promise.all(page.records.map((r) => open(keys, r)));
    changed = (await applyPulled(db, payloads.filter((p): p is Payload => p !== null))) || changed;
    pulled += page.records.length;
    cursor = page.cursor;
    if (!page.more) break;
  }

  // Push what changed here since the last push (and the tombstones).
  const startedAt = now();
  const outgoing = await collectOutgoing(db, state.pushedUntil);
  const sealed = await Promise.all(outgoing.map((p) => seal(keys, p)));
  for (const batch of chunk(sealed, PUSH_BATCH)) await transport.push(keys.token, batch);
  // The server has them now: the tombstones have done their job here.
  const sent = outgoing.filter((p) => p.record === null).map((p) => `${p.table}/${p.id}`);
  if (sent.length > 0) await db.syncTombstones.bulkDelete(sent);

  return {
    cursor,
    pushedUntil: new Date(startedAt.getTime() - PUSH_OVERLAP_MS).toISOString(),
    changed,
    pulled,
    pushed: outgoing.length,
  };
}

/** Removes everything stored under a code from the server (when a new code replaces it). */
export async function forgetSpace(code: string, transport: SyncTransport): Promise<void> {
  const { token } = await deriveKeys(code);
  await transport.deleteSpace(token);
}

// ---- Records in and out ----

/** A record with what identifies it; `record` null is a deletion. */
interface Payload {
  table: TableName;
  id: string;
  updatedAt: string;
  record: Record<string, unknown> | null;
}

const isTable = (t: unknown): t is TableName => typeof t === 'string' && (TABLE_NAMES as readonly string[]).includes(t);

async function collectOutgoing(db: KanaDb, since: string | null): Promise<Payload[]> {
  const out: Payload[] = [];
  for (const table of TABLE_NAMES) {
    const t = db.table(table);
    // Settings is one record without an updatedAt index.
    const rows = (since === null || table === 'settings' ? await t.toArray() : await t.where('updatedAt').above(since).toArray()) as Record<string, unknown>[];
    for (const row of rows) {
      const updatedAt = row.updatedAt as string;
      if (since !== null && !(updatedAt > since)) continue;
      out.push({ table, id: row[PRIMARY_KEYS[table]] as string, updatedAt, record: row });
    }
  }
  const tombstones = since === null ? await db.syncTombstones.toArray() : await db.syncTombstones.where('updatedAt').above(since).toArray();
  for (const t of tombstones) {
    // Made again since (a card of a set learned after a reset): the record goes instead.
    if ((await db.table(t.table).get(t.id)) !== undefined) {
      await db.syncTombstones.delete(t.key);
      continue;
    }
    out.push({ table: t.table, id: t.id, updatedAt: t.updatedAt, record: null });
  }
  return out;
}

/** Applies pulled records where they win (`incomingWins`), in one transaction. Returns whether anything changed. */
async function applyPulled(db: KanaDb, payloads: readonly Payload[]): Promise<boolean> {
  if (payloads.length === 0) return false;
  let changed = false;
  await db.transaction('rw', [...TABLE_NAMES.map((t) => db.table(t)), db.syncTombstones], async () => {
    for (const p of payloads) {
      const table = db.table(p.table);
      const key = `${p.table}/${p.id}`;
      const local = (await table.get(p.id)) as Record<string, unknown> | undefined;
      const tombstone = local ? undefined : await db.syncTombstones.get(key);
      const mine = local
        ? { updatedAt: local.updatedAt as string, same: p.record !== null && JSON.stringify(local) === JSON.stringify(p.record) }
        : tombstone
          ? { updatedAt: tombstone.updatedAt, same: p.record === null }
          : null;
      if (!incomingWins(mine, p.updatedAt)) continue;
      if (p.record === null) {
        if (local) {
          await table.delete(p.id);
          changed = true;
        }
      } else {
        await table.put(p.record);
        if (tombstone) await db.syncTombstones.delete(key);
        changed = true;
      }
    }
  });
  return changed;
}

// ---- Encryption ----

async function recordIdOf(keys: Keys, table: string, id: string): Promise<string> {
  const mac = await crypto.subtle.sign('HMAC', keys.recordId, new TextEncoder().encode(`${table}/${id}`));
  return base64url(new Uint8Array(mac).slice(0, 24));
}

async function seal(keys: Keys, p: Payload): Promise<SyncWireRecord> {
  const rid = await recordIdOf(keys, p.table, p.id);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify({ t: p.table, k: p.id, r: p.record }));
  // The record id is authenticated with the data, so the server can't swap two records.
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(rid) }, keys.encrypt, plain));
  const data = new Uint8Array(iv.length + sealed.length);
  data.set(iv);
  data.set(sealed, iv.length);
  return { rid, data: base64url(data), updatedAt: p.updatedAt };
}

/** The record inside, or null if it can't be read (damaged, or a table this version doesn't know). */
async function open(keys: Keys, wire: SyncWireRecord): Promise<Payload | null> {
  try {
    const bytes = fromBase64url(wire.data);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: new TextEncoder().encode(wire.rid) },
      keys.encrypt,
      bytes.slice(12),
    );
    const { t, k, r } = JSON.parse(new TextDecoder().decode(plain)) as { t: unknown; k: unknown; r: unknown };
    if (!isTable(t) || typeof k !== 'string') return null;
    const record = r === null ? null : (r as Record<string, unknown>);
    if (record !== null && record[PRIMARY_KEYS[t]] !== k) return null;
    return { table: t, id: k, updatedAt: wire.updatedAt, record };
  } catch {
    return null;
  }
}

function base64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64url(text: string): Uint8Array {
  const s = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

// ---- The real server ----

/** Reaches the sync Worker at `baseUrl` over HTTPS. */
export function httpTransport(baseUrl: string): SyncTransport {
  const call = async (token: string, path: string, init?: RequestInit) => {
    const res = await fetch(new URL(path, baseUrl), {
      ...init,
      headers: { Authorization: `Bearer ${token}`, ...(init?.body ? { 'Content-Type': 'application/json' } : {}) },
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(body?.error ?? `The sync server answered ${res.status}.`);
    }
    return res;
  };
  return {
    async push(token, records) {
      await call(token, '/push', { method: 'POST', body: JSON.stringify({ records }) });
    },
    async pull(token, since) {
      return (await call(token, `/pull?since=${since}`)).json() as Promise<{ records: SyncWireRecord[]; cursor: number; more: boolean }>;
    },
    async deleteSpace(token) {
      await call(token, '/space', { method: 'DELETE' });
    },
  };
}

import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createCardRecord } from '../engine/cards.ts';
import { NOW } from '../engine/testing.ts';
import { encodeSyncCode } from '../engine/sync.ts';
import { exportAll, importAll } from './exportImport.ts';
import { addWordAttempt, getCards, getSettings, getWordAttempts, introduceKana, resetProgress, saveCards, saveSettings } from './repo.ts';
import { type KanaDb, openDb } from './schema.ts';
import { type SyncCursor, type SyncTransport, type SyncWireRecord, deriveKeys, forgetSpace, syncOnce } from './sync.ts';

/** The Worker's rules in memory: one space per token, the newer copy wins, a change number per space. */
class FakeServer implements SyncTransport {
  spaces = new Map<string, Map<string, SyncWireRecord & { seq: number }>>();
  pageSize = 1000;
  private space(token: string) {
    let s = this.spaces.get(token);
    if (!s) this.spaces.set(token, (s = new Map()));
    return s;
  }
  async push(token: string, records: readonly SyncWireRecord[]) {
    const space = this.space(token);
    for (const r of records) {
      const old = space.get(r.rid);
      if (old && !(r.updatedAt > old.updatedAt)) continue;
      const seq = Math.max(0, ...[...space.values()].map((x) => x.seq)) + 1;
      space.set(r.rid, { ...r, seq });
    }
  }
  async pull(token: string, since: number) {
    const page = [...this.space(token).values()].filter((r) => r.seq > since).sort((a, b) => a.seq - b.seq).slice(0, this.pageSize);
    return { records: page.map(({ rid, data, updatedAt }) => ({ rid, data, updatedAt })), cursor: page.at(-1)?.seq ?? since, more: page.length === this.pageSize };
  }
  async deleteSpace(token: string) {
    this.spaces.delete(token);
  }
}

const CODE = encodeSyncCode(Uint8Array.from({ length: 16 }, (_, i) => i * 7 + 3));
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

let server: FakeServer;
let phone: KanaDb;
let laptop: KanaDb;
const state = new Map<KanaDb, SyncCursor>();

/** One sync run for a device, at a given time, remembering its cursor. */
async function sync(device: KanaDb, minutes = 0) {
  const result = await syncOnce(device, CODE, state.get(device) ?? { cursor: 0, pushedUntil: null }, server, () => at(minutes));
  state.set(device, { cursor: result.cursor, pushedUntil: result.pushedUntil });
  return result;
}

beforeEach(() => {
  server = new FakeServer();
  phone = openDb(`phone-${crypto.randomUUID()}`);
  laptop = openDb(`laptop-${crypto.randomUUID()}`);
  state.clear();
});
afterEach(async () => {
  await phone.delete();
  await laptop.delete();
});

describe('sync between two devices', () => {
  it('brings one device’s progress to the other', async () => {
    await introduceKana(phone, 'h-a', [createCardRecord('h-a', 'recognition', at(0))], at(0));
    await addWordAttempt(phone, { wordId: 'wh-ai', correct: true, answer: 'ai' }, at(1));
    await sync(phone, 2);
    const result = await sync(laptop, 3);

    expect(result.changed).toBe(true);
    expect((await getCards(laptop)).map((c) => c.id)).toEqual(['h-a:recognition']);
    expect(await laptop.introduced.get('h-a')).toMatchObject({ kanaId: 'h-a' });
    expect((await getWordAttempts(laptop)).map((a) => a.answer)).toEqual(['ai']);
  });

  it('merges what both did, and the later change to the same record wins', async () => {
    await saveCards(phone, [createCardRecord('h-a', 'recognition', at(0))], at(0));
    await sync(phone, 1);
    await sync(laptop, 2);

    // Both change the same card offline; the laptop's change is later.
    const card = (await getCards(phone))[0]!;
    await saveCards(phone, [{ ...card, fsrs: { ...card.fsrs, reps: 1 } }], at(10));
    await saveCards(laptop, [{ ...card, fsrs: { ...card.fsrs, reps: 2 } }], at(20));
    // And each adds something of its own.
    await addWordAttempt(phone, { wordId: 'wh-ai', correct: true, answer: 'ai' }, at(11));
    await addWordAttempt(laptop, { wordId: 'wh-ue', correct: false, answer: 'oe' }, at(21));

    await sync(phone, 30);
    await sync(laptop, 31);
    await sync(phone, 32);

    for (const device of [phone, laptop]) {
      expect((await getCards(device))[0]!.fsrs.reps).toBe(2);
      expect((await getWordAttempts(device)).map((a) => a.answer).sort()).toEqual(['ai', 'oe']);
    }
  });

  it('syncs the settings', async () => {
    await saveSettings(phone, { theme: 'dark', newWordsPerDay: 15 }, at(0));
    await sync(phone, 1);
    await sync(laptop, 2);
    expect(await getSettings(laptop)).toMatchObject({ theme: 'dark', newWordsPerDay: 15 });
  });

  it('says nothing changed when there was nothing new', async () => {
    await saveCards(phone, [createCardRecord('h-a', 'recognition', at(0))], at(0));
    await sync(phone, 1);
    await sync(laptop, 2);
    expect((await sync(laptop, 3)).changed).toBe(false);
    // Its own records coming back change nothing either.
    expect((await sync(phone, 4)).changed).toBe(false);
  });

  it('pushes only what changed since the last run', async () => {
    await saveCards(phone, [createCardRecord('h-a', 'recognition', at(0))], at(0));
    await saveSettings(phone, { theme: 'dark' }, at(0));
    expect((await sync(phone, 60)).pushed).toBe(2); // the card and the settings
    await addWordAttempt(phone, { wordId: 'wh-ai', correct: true, answer: 'ai' }, at(120));
    expect((await sync(phone, 180)).pushed).toBe(1); // only the attempt
  });

  it('pulls in pages', async () => {
    server.pageSize = 3;
    for (let i = 0; i < 10; i++) await addWordAttempt(phone, { wordId: `w${i}`, correct: true, answer: `a${i}` }, at(i));
    await sync(phone, 20);
    await sync(laptop, 21);
    expect(await getWordAttempts(laptop)).toHaveLength(10);
  });
});

describe('deletions', () => {
  it('a reset on one device resets the others, and what is learned afterwards still syncs', async () => {
    await introduceKana(phone, 'h-a', [createCardRecord('h-a', 'recognition', at(0))], at(0));
    await addWordAttempt(phone, { wordId: 'wh-ai', correct: true, answer: 'ai' }, at(1));
    await sync(phone, 2);
    await sync(laptop, 3);

    await resetProgress(laptop, at(10));
    expect(await laptop.syncTombstones.count()).toBe(3);
    await sync(laptop, 11);
    expect(await laptop.syncTombstones.count()).toBe(0); // pushed, so done with

    const result = await sync(phone, 12);
    expect(result.changed).toBe(true);
    expect(await getCards(phone)).toEqual([]);
    expect(await phone.introduced.count()).toBe(0);
    expect(await getWordAttempts(phone)).toEqual([]);

    // The same card made again after the reset reaches the other device.
    await introduceKana(phone, 'h-a', [createCardRecord('h-a', 'recognition', at(20))], at(20));
    await sync(phone, 21);
    await sync(laptop, 22);
    expect((await getCards(laptop)).map((c) => c.id)).toEqual(['h-a:recognition']);
  });

  it('a reset without sync leaves no tombstones', async () => {
    await saveCards(phone, [createCardRecord('h-a', 'recognition', at(0))], at(0));
    await resetProgress(phone);
    expect(await phone.syncTombstones.count()).toBe(0);
  });

  it('a record changed after the reset elsewhere survives it', async () => {
    await saveCards(phone, [createCardRecord('h-a', 'recognition', at(0))], at(0));
    await sync(phone, 1);
    await sync(laptop, 2);
    await resetProgress(laptop, at(10));
    const card = (await getCards(phone))[0]!;
    await saveCards(phone, [{ ...card, fsrs: { ...card.fsrs, reps: 5 } }], at(15)); // later than the reset
    await sync(laptop, 20);
    await sync(phone, 21);
    await sync(laptop, 22);
    expect((await getCards(laptop))[0]?.fsrs.reps).toBe(5);
  });

  it('an import wins everywhere: its records replace the others, and what it lacks goes', async () => {
    await saveCards(phone, [createCardRecord('h-a', 'recognition', at(0))], at(0));
    await sync(phone, 1);
    await sync(laptop, 2);

    // An older backup that has a different card.
    const backupDb = openDb(`backup-${crypto.randomUUID()}`);
    await saveCards(backupDb, [createCardRecord('h-i', 'recognition', at(-100))], at(-100));
    const backup = await exportAll(backupDb, at(-100));
    await backupDb.delete();

    await importAll(laptop, backup, at(30));
    await sync(laptop, 31);
    await sync(phone, 32);
    expect((await getCards(phone)).map((c) => c.id)).toEqual(['h-i:recognition']);
  });
});

describe('what the server sees', () => {
  it('only opaque ids and ciphertext', async () => {
    await introduceKana(phone, 'h-a', [createCardRecord('h-a', 'recognition', at(0))], at(0));
    await sync(phone, 1);
    const stored = JSON.stringify([...server.spaces.values()].flatMap((s) => [...s.values()]));
    for (const leak of ['h-a', 'recognition', 'cards', 'introduced', 'fsrs', 'kanaId']) expect(stored).not.toContain(leak);
    // And the space is named by the token, not the code.
    const { token } = await deriveKeys(CODE);
    expect([...server.spaces.keys()]).toEqual([token]);
    expect(token).not.toContain(CODE.replace(/-/g, ''));
  });

  it('another code reads nothing, and a damaged record is skipped', async () => {
    await saveCards(phone, [createCardRecord('h-a', 'recognition', at(0))], at(0));
    await saveSettings(phone, { theme: 'dark' }, at(0));
    await sync(phone, 1);
    const { token } = await deriveKeys(CODE);
    const space = server.spaces.get(token)!;
    const [first] = [...space.values()];
    space.set(first!.rid, { ...first!, data: first!.data.slice(0, -4) + 'AAAA' });
    await sync(laptop, 2);
    expect((await getCards(laptop)).length + (await laptop.settings.count())).toBe(1);

    const other = encodeSyncCode(new Uint8Array(16).fill(9));
    const result = await syncOnce(laptop, other, { cursor: 0, pushedUntil: null }, server, () => at(3));
    expect(result.pulled).toBe(0);
  });

  it('a new code forgets the old space', async () => {
    await saveCards(phone, [createCardRecord('h-a', 'recognition', at(0))], at(0));
    await sync(phone, 1);
    await forgetSpace(CODE, server);
    expect(server.spaces.size).toBe(0);
  });
});

import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NEW_COURSE } from '../data/newCourse.ts';
import { type KanaDb, openDb } from '../db/schema.ts';
import { loadCourseProgress, markPoint, saveLessonPlace } from './grammarProgress.ts';

let db: KanaDb;
let storage: Map<string, string>;

beforeEach(() => {
  db = openDb(`test-${crypto.randomUUID()}`);
  storage = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => void storage.set(k, v),
    removeItem: (k: string) => void storage.delete(k),
  });
});
afterEach(async () => {
  vi.unstubAllGlobals();
  db.close();
  await db.delete();
});

const place = { screen: 2, outcomes: { 1: { correct: true, answer: 'に', missed: [] } } };

describe('grammar progress', () => {
  it('is kept in the database: lessons read, guided questions and where a lesson was left', async () => {
    await markPoint(db, 'intro-ka', 'read');
    await saveLessonPlace(db, 'go-ni-he', place);
    const progress = await loadCourseProgress(db, NEW_COURSE);
    expect(progress.get('intro-ka')).toMatchObject({ read: true, place: null });
    expect(progress.get('go-ni-he')).toMatchObject({ read: false, place });
    await saveLessonPlace(db, 'go-ni-he', null);
    expect((await loadCourseProgress(db, NEW_COURSE)).get('go-ni-he')?.place).toBeNull();
  });

  it('moves what an earlier version kept on this device into the database, once', async () => {
    storage.set('kana-trainer:grammar-progress', JSON.stringify({ 'intro-wa-desu': { read: true }, 'intro-ja-nai': { tried: true, triedWell: true } }));
    storage.set('kana-trainer:lesson-place', JSON.stringify({ 'intro-ka': place }));
    const progress = await loadCourseProgress(db, NEW_COURSE);
    expect(progress.get('intro-wa-desu')).toMatchObject({ read: true });
    expect(progress.get('intro-ja-nai')).toMatchObject({ tried: true, triedWell: true });
    expect(progress.get('intro-ka')).toMatchObject({ read: false, place });
    expect(storage.size).toBe(0);
    expect(await db.grammarProgress.count()).toBe(3);
  });
});

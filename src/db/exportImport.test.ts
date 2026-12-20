import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createCardRecord } from '../engine/cards.ts';
import { RATING, newFsrsCard, reviewFsrsCard } from '../engine/scheduler.ts';
import { NOW } from '../engine/testing.ts';
import {
  EXPORT_FORMAT,
  EXPORT_VERSION,
  type ExportFile,
  ImportError,
  exportAll,
  exportToJson,
  importAll,
  parseExport,
} from './exportImport.ts';
import {
  addGameRun,
  addSentenceAttempt,
  addCounterAttempt,
  addDateAttempt,
  addNumberAttempt,
  addTimeAttempt,
  addVerbAttempt,
  addAdjectiveAttempt,
  addParticleAttempt,
  addVocabMiss,
  updateGrammarProgress,
  addVocabReview,
  saveVocabCards,
  addWordAttempt,
  getCards,
  getSettings,
  introduceKana,
  recordReview,
  saveCards,
  saveSettings,
  softDelete,
  unlockSets,
} from './repo.ts';
import { type KanaDb, TABLE_NAMES, openDb } from './schema.ts';

let source: KanaDb;
let target: KanaDb;
beforeEach(() => {
  source = openDb(`src-${crypto.randomUUID()}`);
  target = openDb(`dst-${crypto.randomUUID()}`);
});
afterEach(async () => {
  await source.delete();
  await target.delete();
});

const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

async function populate(db: KanaDb) {
  const cards = [createCardRecord('h-a', 'recognition', at(0)), createCardRecord('h-a', 'listening', at(0))];
  await introduceKana(db, 'h-a', cards, at(0));
  await unlockSets(db, ['h-a-row'], false, at(1));
  const reviewed = { ...cards[0]!, fsrs: reviewFsrsCard(cards[0]!.fsrs, RATING.Again, at(2)) };
  await recordReview(db, { card: reviewed, rating: RATING.Again, correct: false, responseMs: 900, answer: 'o', chosenKanaId: 'h-o' }, at(2));
  await addWordAttempt(db, { wordId: 'w-ai', correct: true, answer: 'ai' }, at(3));
  await addSentenceAttempt(db, { sentenceId: 'sh-001', mode: 'type', correct: true, answer: 'sorawaaoi' }, at(3));
  await addGameRun(db, { script: 'hiragana', score: 120, level: 2, cleared: 11, missed: 3, seconds: 64 }, at(3));
  await addTimeAttempt(db, { time: '4:15', level: 'five', mode: 'type', correct: false, answer: 'yonji juugofun', keys: ['h4', 'u5'], missed: ['h4'] }, at(3));
  await addNumberAttempt(db, { number: 305, level: 'hundreds', mode: 'type', correct: false, answer: 'sanhyaku go', keys: ['h3', 'o5'], missed: ['h3'] }, at(3));
  await addDateAttempt(db, { date: '4/14/', level: 'full', mode: 'type', correct: false, answer: 'yongatsu juuyokka', keys: ['m4', 'd14'], missed: ['m4'] }, at(3));
  await addCounterAttempt(db, { count: 'hon3', level: 'long', mode: 'type', correct: false, answer: 'sanhon', keys: ['hon3'], missed: ['hon3'] }, at(3));
  await addVerbAttempt(db, { verb: 'tabemasu', form: 'mashita', level: 'past', mode: 'sentence', correct: false, answer: 'tabemasu', keys: ['form:mashita', 'cue:kinou'], missed: ['cue:kinou'] }, at(3));
  await addAdjectiveAttempt(db, { adjective: 'takai', form: 'past', level: 'iPast', mode: 'sentence', correct: false, answer: 'takai deshita', keys: ['form:i:past', 'cue:kinou'], missed: ['form:i:past'] }, at(3));
  await addParticleAttempt(db, { sentence: 'うちで すしを たべます', level: 'doing', correct: false, answer: 'に を', keys: ['de:place', 'o:object'], missed: ['de:place'] }, at(3));
  await saveVocabCards(db, [{ id: 'wh-neko:understand', wordId: 'wh-neko', side: 'understand', fsrs: newFsrsCard(at(3)), createdAt: at(3).toISOString() }], at(3));
  await addVocabReview(db, { cardId: 'wh-neko:understand', wordId: 'wh-neko', side: 'understand', rating: 3, correct: true, responseMs: 1200, answer: 'cat' }, at(3));
  await addVocabMiss(db, { wordId: 'wh-neko', form: 'build', answer: 'ねこ' }, at(3));
  await updateGrammarProgress(db, 'go-ni-he', { read: true, place: { screen: 3, outcomes: { 2: { correct: true, answer: 'に', missed: [] } } } }, at(3));
  await saveSettings(db, { newSetsPerDay: 2, theme: 'dark' }, at(4));
  await softDelete(db, 'cards', 'h-a:listening', at(5));
}

const sortTables = (file: ExportFile) =>
  Object.fromEntries(
    TABLE_NAMES.map((t) => [t, [...file.tables[t]].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))]),
  );

describe('export/import', () => {
  it('round-trips every table, including soft-deleted records', async () => {
    await populate(source);
    const exported = await exportAll(source, at(10));
    expect(exported).toMatchObject({ format: EXPORT_FORMAT, version: EXPORT_VERSION, exportedAt: at(10).toISOString() });
    for (const t of TABLE_NAMES) expect(exported.tables[t].length, t).toBeGreaterThan(0);

    await importAll(target, parseExport(exportToJson(exported)));
    const reExported = await exportAll(target, at(20));
    expect(sortTables(reExported)).toEqual(sortTables(exported));

    // Soft-deleted records survive the trip but stay hidden.
    expect((await getCards(target)).map((c) => c.id)).toEqual(['h-a:recognition']);
    expect((await getSettings(target)).theme).toBe('dark');
  });

  it('preserves updatedAt from the export instead of re-stamping', async () => {
    await populate(source);
    const exported = await exportAll(source, at(10));
    await importAll(target, exported);
    const card = await target.cards.get('h-a:recognition');
    expect(card!.updatedAt).toBe(at(2).toISOString());
  });

  it('replaces all existing data', async () => {
    await saveCards(target, [createCardRecord('k-ka', 'recognition', NOW)], NOW);
    await saveSettings(target, { newSetsPerDay: 3 }, NOW);
    await populate(source);
    await importAll(target, await exportAll(source, NOW));
    expect((await target.cards.toArray()).map((c) => c.id).sort()).toEqual(['h-a:listening', 'h-a:recognition']);
    expect((await getSettings(target)).newSetsPerDay).toBe(2);
  });

  it('imports an empty export as a full reset', async () => {
    await populate(target);
    await importAll(target, await exportAll(source, NOW));
    for (const t of TABLE_NAMES) expect(await target.table(t).count(), t).toBe(0);
  });
});

describe('parseExport validation', () => {
  const valid = (): ExportFile => ({
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: NOW.toISOString(),
    tables: { cards: [], reviewLogs: [], confusions: [], introduced: [], setUnlocks: [], wordAttempts: [], sentenceAttempts: [], gameRuns: [], timeAttempts: [], numberAttempts: [], dateAttempts: [], counterAttempts: [], verbAttempts: [], adjectiveAttempts: [], particleAttempts: [], vocabCards: [], vocabReviews: [], vocabMisses: [], grammarProgress: [], settings: [] },
  });
  const rejects = (data: unknown, message: RegExp) => {
    const json = typeof data === 'string' ? data : JSON.stringify(data);
    expect(() => parseExport(json)).toThrow(ImportError);
    expect(() => parseExport(json)).toThrow(message);
  };

  it('accepts a valid export', () => {
    expect(parseExport(JSON.stringify(valid()))).toEqual(valid());
  });

  it('accepts files from before sentence reading, the game and the time, number and date drills, without those tables', () => {
    const { sentenceAttempts: _s, gameRuns: _g, timeAttempts: _t, numberAttempts: _n, dateAttempts: _d, counterAttempts: _c, verbAttempts: _v, adjectiveAttempts: _a, particleAttempts: _p, vocabCards: _vc, vocabReviews: _vr, vocabMisses: _vm, grammarProgress: _gp, ...older } = valid().tables;
    const parsed = parseExport(JSON.stringify({ ...valid(), tables: older }));
    expect(parsed.tables.sentenceAttempts).toEqual([]);
    expect(parsed.tables.gameRuns).toEqual([]);
    expect(parsed.tables.timeAttempts).toEqual([]);
    expect(parsed.tables.numberAttempts).toEqual([]);
    expect(parsed.tables.dateAttempts).toEqual([]);
    expect(parsed.tables.counterAttempts).toEqual([]);
    expect(parsed.tables.verbAttempts).toEqual([]);
    expect(parsed.tables.adjectiveAttempts).toEqual([]);
    expect(parsed.tables.particleAttempts).toEqual([]);
    expect(parsed.tables.vocabCards).toEqual([]);
    expect(parsed.tables.vocabReviews).toEqual([]);
    expect(parsed.tables.vocabMisses).toEqual([]);
    expect(parsed.tables.grammarProgress).toEqual([]);
  });

  it('rejects malformed files with readable messages', () => {
    rejects('{nope', /not valid JSON/);
    rejects({ ...valid(), format: 'other' }, /not a Kana Trainer export/);
    rejects([], /not a Kana Trainer export/);
    rejects({ ...valid(), version: EXPORT_VERSION + 1 }, /newer version/);
    rejects({ ...valid(), tables: null }, /no tables/);
    const { introduced: _omit, ...missing } = valid().tables;
    rejects({ ...valid(), tables: missing }, /missing the "introduced" table/);
    rejects({ ...valid(), tables: { ...valid().tables, introduced: [{ at: 'x' }] } }, /introduced\[0\] has no kanaId/);
    rejects({ ...valid(), tables: { ...valid().tables, setUnlocks: [{ setId: 'h-a-row', updatedAt: 5 }] } }, /invalid updatedAt/);
    const card = { ...createCardRecord('h-a', 'recognition', NOW) };
    rejects({ ...valid(), tables: { ...valid().tables, cards: [{ ...card, fsrs: { ...card.fsrs, state: 'Bogus' } }] } }, /cards\[0\] has invalid scheduling data/);
  });
});

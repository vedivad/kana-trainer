import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createCardRecord } from '../engine/cards.ts';
import { DEFAULT_SETTINGS } from '../engine/config.ts';
import { RATING, newFsrsCard, reviewFsrsCard } from '../engine/scheduler.ts';
import { NOW, daysFrom } from '../engine/testing.ts';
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
  getGrammarProgress,
  updateGrammarProgress,
  addVocabReview,
  clearVocabMisses,
  getVocabMisses,
  saveVocabCards,
  addWordAttempt,
  countReviewsToday,
  getCards,
  getConfusions,
  getIntroduced,
  getReviewLogs,
  getSetUnlocks,
  getSettings,
  getGameRuns,
  getSentenceAttempts,
  getCounterAttempts,
  getDateAttempts,
  getNumberAttempts,
  getTimeAttempts,
  getVerbAttempts,
  getWordAttempts,
  introduceKana,
  recordPlacement,
  recordReview,
  resetProgress,
  saveCards,
  saveSettings,
  softDelete,
  unlockSets,
} from './repo.ts';
import { type KanaDb, TABLE_NAMES, openDb } from './schema.ts';

let db: KanaDb;
beforeEach(() => {
  db = openDb(`test-${crypto.randomUUID()}`);
});
afterEach(async () => {
  await db.delete();
});

const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

async function allRecords(): Promise<{ table: string; record: Record<string, unknown> }[]> {
  const out = [];
  for (const table of TABLE_NAMES) {
    for (const record of await db.table(table).toArray()) out.push({ table, record });
  }
  return out;
}

/** Introduces あ and reviews its recognition card wrongly (picking お), then correctly. */
async function populate() {
  const cards = [createCardRecord('h-a', 'recognition', at(0)), createCardRecord('h-a', 'listening', at(0))];
  await introduceKana(db, 'h-a', cards, at(0));
  await unlockSets(db, ['h-a-row'], false, at(1));
  const reviewed = { ...cards[0]!, fsrs: reviewFsrsCard(cards[0]!.fsrs, RATING.Again, at(2)) };
  await recordReview(db, { card: reviewed, rating: RATING.Again, correct: false, responseMs: 2000, answer: 'o', chosenKanaId: 'h-o' }, at(2));
  const again = { ...reviewed, fsrs: reviewFsrsCard(reviewed.fsrs, RATING.Good, at(3)) };
  await recordReview(db, { card: again, rating: RATING.Good, correct: true, responseMs: 1500, answer: 'a' }, at(3));
  await addWordAttempt(db, { wordId: 'w-ai', correct: true, answer: 'ai' }, at(4));
  await addSentenceAttempt(db, { sentenceId: 'sh-001', mode: 'listen', correct: false, answer: 'sh-002' }, at(4));
  await addGameRun(db, { script: 'hiragana', score: 120, level: 2, cleared: 11, missed: 3, seconds: 64 }, at(4));
  await addTimeAttempt(db, { time: '4:15', level: 'five', mode: 'type', correct: false, answer: 'yonji juugofun', keys: ['h4', 'u5'], missed: ['h4'] }, at(4));
  await addNumberAttempt(db, { number: 305, level: 'hundreds', mode: 'type', correct: false, answer: 'sanhyaku go', keys: ['h3', 'o5'], missed: ['h3'] }, at(4));
  await addDateAttempt(db, { date: '4/14/', level: 'full', mode: 'type', correct: false, answer: 'yongatsu juuyokka', keys: ['m4', 'd14'], missed: ['m4'] }, at(4));
  await addCounterAttempt(db, { count: 'hon3', level: 'long', mode: 'type', correct: false, answer: 'sanhon', keys: ['hon3'], missed: ['hon3'] }, at(4));
  await addVerbAttempt(db, { verb: 'tabemasu', form: 'mashita', level: 'past', mode: 'sentence', correct: false, answer: 'tabemasu', keys: ['form:mashita', 'cue:kinou'], missed: ['cue:kinou'] }, at(4));
  await addAdjectiveAttempt(db, { adjective: 'takai', form: 'past', level: 'iPast', mode: 'sentence', correct: false, answer: 'takai deshita', keys: ['form:i:past', 'cue:kinou'], missed: ['form:i:past'] }, at(4));
  await addParticleAttempt(db, { sentence: 'うちで すしを たべます', level: 'doing', correct: false, answer: 'に を', keys: ['de:place', 'o:object'], missed: ['de:place'] }, at(4));
  await saveVocabCards(db, [{ id: 'wh-neko:understand', wordId: 'wh-neko', side: 'understand', fsrs: newFsrsCard(at(4)), createdAt: at(4).toISOString() }], at(4));
  await addVocabReview(db, { cardId: 'wh-neko:understand', wordId: 'wh-neko', side: 'understand', rating: 3, correct: true, responseMs: 1200, answer: 'cat' }, at(4));
  await addVocabMiss(db, { wordId: 'wh-neko', form: 'build', answer: 'ぬこ' }, at(4));
  await updateGrammarProgress(db, 'intro-ka', { read: true }, at(4));
  await saveSettings(db, { newSetsPerDay: 2 }, at(5));
}

describe('settings', () => {
  it('returns defaults until saved, then merges saved values over defaults', async () => {
    expect(await getSettings(db)).toEqual(DEFAULT_SETTINGS);
    await saveSettings(db, { newSetsPerDay: 2, theme: 'dark' }, NOW);
    await saveSettings(db, { audioEnabled: false }, NOW);
    expect(await getSettings(db)).toEqual({ ...DEFAULT_SETTINGS, newSetsPerDay: 2, theme: 'dark', audioEnabled: false });
  });
});

describe('repository writes', () => {
  it('introduces a character together with its cards', async () => {
    await introduceKana(db, 'h-a', [createCardRecord('h-a', 'recognition', NOW)], NOW);
    expect(await getIntroduced(db)).toEqual([{ kanaId: 'h-a', at: NOW.toISOString(), updatedAt: NOW.toISOString() }]);
    expect((await getCards(db)).map((c) => c.id)).toEqual(['h-a:recognition']);
  });

  it('records a placement: the character marked as placed, its cards, the review and its set', async () => {
    const answeredAt = at(-2);
    const fresh = createCardRecord('h-ka', 'recognition', answeredAt);
    const recognition = { ...fresh, fsrs: reviewFsrsCard(fresh.fsrs, RATING.Easy, answeredAt) };
    const others = [createCardRecord('h-ka', 'recall', NOW)];
    await unlockSets(db, ['h-a-row'], false, at(-5));
    await recordPlacement(db, [{ kanaId: 'h-ka', recognition, others, answer: 'ka', responseMs: 1200, at: answeredAt }], ['h-a-row', 'h-ka-row'], NOW);

    expect(await getIntroduced(db)).toEqual([{ kanaId: 'h-ka', at: answeredAt.toISOString(), placed: true, updatedAt: NOW.toISOString() }]);
    const cards = await getCards(db);
    expect(cards.map((c) => c.id).sort()).toEqual(['h-ka:recall', 'h-ka:recognition']);
    expect(cards.every((c) => c.updatedAt === NOW.toISOString())).toBe(true);
    expect(await getReviewLogs(db)).toMatchObject([
      { cardId: 'h-ka:recognition', rating: RATING.Easy, correct: true, answer: 'ka', responseMs: 1200, reviewedAt: answeredAt.toISOString(), updatedAt: NOW.toISOString() },
    ]);
    // A set that was already open keeps its record; the other is opened by hand.
    const unlocks = await getSetUnlocks(db);
    expect(unlocks.find((u) => u.setId === 'h-a-row')).toMatchObject({ manual: false, at: at(-5).toISOString() });
    expect(unlocks.find((u) => u.setId === 'h-ka-row')).toMatchObject({ manual: true, at: NOW.toISOString() });
  });

  it('records a review with its log, and a confusion only for a wrong MC answer', async () => {
    await populate();
    const [card] = (await getCards(db)).filter((c) => c.id === 'h-a:recognition');
    expect(card!.fsrs.reps).toBe(2);
    expect(card!.updatedAt).toBe(at(3).toISOString());
    const logs = await getReviewLogs(db);
    expect(logs.map((l) => [l.cardId, l.rating, l.correct, l.answer])).toEqual(
      expect.arrayContaining([
        ['h-a:recognition', RATING.Again, false, 'o'],
        ['h-a:recognition', RATING.Good, true, 'a'],
      ]),
    );
    const confusions = await getConfusions(db);
    expect(confusions).toHaveLength(1);
    expect(confusions[0]).toMatchObject({ targetKanaId: 'h-a', chosenKanaId: 'h-o', mode: 'recognition' });
  });

  it('keeps the original record when a set is unlocked again', async () => {
    await unlockSets(db, ['h-a-row'], false, at(0));
    await unlockSets(db, ['h-a-row', 'h-ka-row'], true, at(10));
    const records = await getSetUnlocks(db);
    expect(records.find((r) => r.setId === 'h-a-row')).toMatchObject({ manual: false, at: at(0).toISOString() });
    expect(records.find((r) => r.setId === 'h-ka-row')).toMatchObject({ manual: true, at: at(10).toISOString() });
  });

  it("counts only today's reviews", async () => {
    const card = createCardRecord('h-a', 'recognition', NOW);
    const review = (when: Date) =>
      recordReview(db, { card, rating: RATING.Good, correct: true, responseMs: 1000, answer: 'a' }, when);
    await review(new Date('2026-10-07T23:59:59Z'));
    await review(new Date('2026-10-08T00:00:00Z'));
    await review(new Date('2026-10-08T23:59:59Z'));
    await review(new Date('2026-10-09T00:00:00Z'));
    expect(await countReviewsToday(db, NOW)).toBe(2);
  });

  it('soft-deletes records, hiding them from reads', async () => {
    await saveCards(db, [createCardRecord('h-a', 'recognition', NOW), createCardRecord('h-i', 'recognition', NOW)], NOW);
    await softDelete(db, 'cards', 'h-a:recognition', at(1));
    expect((await getCards(db)).map((c) => c.id)).toEqual(['h-i:recognition']);
    const deleted = await db.cards.get('h-a:recognition');
    expect(deleted).toMatchObject({ deletedAt: at(1).toISOString(), updatedAt: at(1).toISOString() });
  });
});

describe('updatedAt on every write', () => {
  it('is stamped with the write time by every repository write', async () => {
    await populate();
    const records = await allRecords();
    // Every table was written to.
    expect(new Set(records.map((r) => r.table))).toEqual(new Set(TABLE_NAMES));
    for (const { table, record } of records) {
      expect(typeof record.updatedAt, `${table} ${JSON.stringify(record)}`).toBe('string');
    }
    const byTable = (t: string) => records.filter((r) => r.table === t).map((r) => r.record.updatedAt);
    expect(byTable('introduced')).toEqual([at(0).toISOString()]);
    expect(byTable('setUnlocks')).toEqual([at(1).toISOString()]);
    expect(byTable('confusions')).toEqual([at(2).toISOString()]);
    expect(byTable('reviewLogs').sort()).toEqual([at(2).toISOString(), at(3).toISOString()]);
    expect(byTable('cards').sort()).toEqual([at(0).toISOString(), at(3).toISOString()]);
    expect(byTable('wordAttempts')).toEqual([at(4).toISOString()]);
    expect(byTable('sentenceAttempts')).toEqual([at(4).toISOString()]);
    expect(byTable('gameRuns')).toEqual([at(4).toISOString()]);
    expect(byTable('timeAttempts')).toEqual([at(4).toISOString()]);
    expect(byTable('numberAttempts')).toEqual([at(4).toISOString()]);
    expect(byTable('dateAttempts')).toEqual([at(4).toISOString()]);
    expect(byTable('counterAttempts')).toEqual([at(4).toISOString()]);
    expect(byTable('verbAttempts')).toEqual([at(4).toISOString()]);
    expect(byTable('adjectiveAttempts')).toEqual([at(4).toISOString()]);
    expect(byTable('particleAttempts')).toEqual([at(4).toISOString()]);
    expect(byTable('vocabCards')).toEqual([at(4).toISOString()]);
    expect(byTable('vocabReviews')).toEqual([at(4).toISOString()]);
    expect(byTable('vocabMisses')).toEqual([at(4).toISOString()]);
    expect(byTable('grammarProgress')).toEqual([at(4).toISOString()]);
    expect(byTable('settings')).toEqual([at(5).toISOString()]);
  });

  it('is filled in by the schema hooks for writes that bypass the repository', async () => {
    const card = createCardRecord('h-a', 'recognition', daysFrom(NOW, -10));
    const { updatedAt: _omit, ...withoutStamp } = card;
    await db.cards.add(withoutStamp as typeof card);
    const added = (await db.cards.get(card.id))!.updatedAt;
    expect(added).toMatch(/^\d{4}-\d\d-\d\dT/);

    await db.cards.update(card.id, { 'fsrs.reps': 5 });
    const updated = (await db.cards.get(card.id))!.updatedAt;
    expect(updated >= added).toBe(true);
    expect(updated).not.toBe(card.updatedAt);
  });
});

describe('word attempts', () => {
  it('logs attempts with ids and timestamps', async () => {
    const a = await addWordAttempt(db, { wordId: 'w-1', correct: false, answer: 'x' }, NOW);
    expect(a.id).toBeTruthy();
    expect(await getWordAttempts(db)).toEqual([a]);
  });
});

describe('sentence attempts', () => {
  it('logs attempts with their mode, ids and timestamps', async () => {
    const a = await addSentenceAttempt(db, { sentenceId: 'sh-001', mode: 'type', correct: true, answer: 'sorawaaoi' }, NOW);
    expect(a).toMatchObject({ sentenceId: 'sh-001', mode: 'type', at: NOW.toISOString(), updatedAt: NOW.toISOString() });
    expect(await getSentenceAttempts(db)).toEqual([a]);
  });
});

describe('game runs', () => {
  it('keeps each game with its script, score and end time', async () => {
    const run = await addGameRun(db, { script: 'hiragana', score: 120, level: 2, cleared: 11, missed: 3, seconds: 64 }, NOW);
    expect(run).toMatchObject({ script: 'hiragana', score: 120, at: NOW.toISOString(), updatedAt: NOW.toISOString() });
    expect(await getGameRuns(db)).toEqual([run]);
  });
});

describe('time attempts', () => {
  it('logs attempts with the pieces asked and missed', async () => {
    const a = await addTimeAttempt(db, { time: '4:15', level: 'five', mode: 'type', correct: false, answer: 'yonji juugofun', keys: ['h4', 'u5'], missed: ['h4'] }, NOW);
    expect(a).toMatchObject({ time: '4:15', missed: ['h4'], at: NOW.toISOString(), updatedAt: NOW.toISOString() });
    expect(await getTimeAttempts(db)).toEqual([a]);
  });
});

describe('number attempts', () => {
  it('logs attempts with the pieces asked and missed', async () => {
    const a = await addNumberAttempt(db, { number: 305, level: 'hundreds', mode: 'type', correct: false, answer: 'sanhyaku go', keys: ['h3', 'o5'], missed: ['h3'] }, NOW);
    expect(a).toMatchObject({ number: 305, missed: ['h3'], at: NOW.toISOString(), updatedAt: NOW.toISOString() });
    expect(await getNumberAttempts(db)).toEqual([a]);
  });
});

describe('date attempts', () => {
  it('logs attempts with the pieces asked and missed', async () => {
    const a = await addDateAttempt(db, { date: '4/14/', level: 'full', mode: 'type', correct: false, answer: 'yongatsu juuyokka', keys: ['m4', 'd14'], missed: ['m4'] }, NOW);
    expect(a).toMatchObject({ date: '4/14/', missed: ['m4'], at: NOW.toISOString(), updatedAt: NOW.toISOString() });
    expect(await getDateAttempts(db)).toEqual([a]);
  });
});

describe('counter attempts', () => {
  it('logs attempts with the count asked and missed', async () => {
    const a = await addCounterAttempt(db, { count: 'hon3', level: 'long', mode: 'type', correct: false, answer: 'sanhon', keys: ['hon3'], missed: ['hon3'] }, NOW);
    expect(a).toMatchObject({ count: 'hon3', missed: ['hon3'], at: NOW.toISOString(), updatedAt: NOW.toISOString() });
    expect(await getCounterAttempts(db)).toEqual([a]);
  });
});

describe('verb attempts', () => {
  it('logs attempts with the form and cue words asked and missed', async () => {
    const a = await addVerbAttempt(db, { verb: 'tabemasu', form: 'mashita', level: 'past', mode: 'sentence', correct: false, answer: 'tabemasu', keys: ['form:mashita', 'cue:kinou'], missed: ['cue:kinou'] }, NOW);
    expect(a).toMatchObject({ verb: 'tabemasu', missed: ['cue:kinou'], at: NOW.toISOString(), updatedAt: NOW.toISOString() });
    expect(await getVerbAttempts(db)).toEqual([a]);
  });
});

describe('resetProgress', () => {
  it('deletes all progress and keeps the settings', async () => {
    await saveSettings(db, { newSetsPerDay: 3, activeScript: 'katakana' }, NOW);
    await introduceKana(db, 'h-a', [createCardRecord('h-a', 'recognition', NOW)], NOW);
    await unlockSets(db, ['h-a-row'], false, NOW);
    await addWordAttempt(db, { wordId: 'wh-ai', correct: true, answer: 'ai' }, NOW);
    await addSentenceAttempt(db, { sentenceId: 'sh-001', mode: 'type', correct: true, answer: 'x' }, NOW);
    await addGameRun(db, { script: 'hiragana', score: 120, level: 2, cleared: 11, missed: 3, seconds: 64 }, NOW);
    await addTimeAttempt(db, { time: '4:15', level: 'five', mode: 'type', correct: false, answer: 'yonji juugofun', keys: ['h4', 'u5'], missed: ['h4'] }, NOW);
    await addNumberAttempt(db, { number: 305, level: 'hundreds', mode: 'type', correct: false, answer: 'sanhyaku go', keys: ['h3', 'o5'], missed: ['h3'] }, NOW);
    await addDateAttempt(db, { date: '4/14/', level: 'full', mode: 'type', correct: false, answer: 'yongatsu juuyokka', keys: ['m4', 'd14'], missed: ['m4'] }, NOW);
    await addCounterAttempt(db, { count: 'hon3', level: 'long', mode: 'type', correct: false, answer: 'sanhon', keys: ['hon3'], missed: ['hon3'] }, NOW);
    await addVerbAttempt(db, { verb: 'tabemasu', form: 'mashita', level: 'past', mode: 'sentence', correct: false, answer: 'tabemasu', keys: ['form:mashita', 'cue:kinou'], missed: ['cue:kinou'] }, NOW);
    await addAdjectiveAttempt(db, { adjective: 'takai', form: 'past', level: 'iPast', mode: 'sentence', correct: false, answer: 'takai deshita', keys: ['form:i:past', 'cue:kinou'], missed: ['form:i:past'] }, NOW);
    await addParticleAttempt(db, { sentence: 'うちで すしを たべます', level: 'doing', correct: false, answer: 'に を', keys: ['de:place', 'o:object'], missed: ['de:place'] }, NOW);
    await saveVocabCards(db, [{ id: 'wh-neko:understand', wordId: 'wh-neko', side: 'understand', fsrs: newFsrsCard(NOW), createdAt: NOW.toISOString() }], NOW);
    await addVocabReview(db, { cardId: 'wh-neko:understand', wordId: 'wh-neko', side: 'understand', rating: 3, correct: true, responseMs: 1200, answer: 'cat' }, NOW);
    await addVocabMiss(db, { wordId: 'wh-neko', form: 'pairs', answer: 'dog' }, NOW);
    await updateGrammarProgress(db, 'intro-ka', { read: true }, NOW);
    await resetProgress(db);
    for (const table of TABLE_NAMES.filter((t) => t !== 'settings')) expect(await db.table(table).count(), table).toBe(0);
    expect(await getSettings(db)).toMatchObject({ newSetsPerDay: 3, activeScript: 'katakana' });
  });
});

describe('grammar progress', () => {
  it('keeps what a change leaves alone, and a good go at the guided questions', async () => {
    const place = { screen: 4, outcomes: { 3: { correct: false, answer: 'で', missed: [0] } } };
    await updateGrammarProgress(db, 'go-ni-he', { place }, at(0));
    await updateGrammarProgress(db, 'go-ni-he', { tried: true, triedWell: true }, at(1));
    await updateGrammarProgress(db, 'go-ni-he', { read: true, tried: true, triedWell: false }, at(2));
    expect(await getGrammarProgress(db)).toEqual([{ pointId: 'go-ni-he', read: true, tried: true, triedWell: true, place, updatedAt: at(2).toISOString() }]);
    await updateGrammarProgress(db, 'go-ni-he', { place: null }, at(3));
    expect((await getGrammarProgress(db))[0]).toMatchObject({ read: true, place: null, updatedAt: at(3).toISOString() });
  });
});

describe('words missed in vocabulary practice', () => {
  it('are kept until the word is answered right again, then soft-deleted', async () => {
    await addVocabMiss(db, { wordId: 'wh-neko', form: 'meaning', answer: 'dog' }, at(0));
    await addVocabMiss(db, { wordId: 'wh-neko', form: 'build', answer: 'ぬこ' }, at(1));
    await addVocabMiss(db, { wordId: 'wh-inu', form: 'type', answer: '' }, at(1));
    expect((await getVocabMisses(db)).map((m) => m.wordId).sort()).toEqual(['wh-inu', 'wh-neko', 'wh-neko']);

    await clearVocabMisses(db, 'wh-neko', at(2));
    expect(await getVocabMisses(db)).toMatchObject([{ wordId: 'wh-inu', form: 'type', answer: '', at: at(1).toISOString() }]);
    // Soft-deleted, so the deletion can sync later.
    const gone = (await db.vocabMisses.toArray()).filter((m) => m.wordId === 'wh-neko');
    expect(gone).toHaveLength(2);
    for (const m of gone) expect(m).toMatchObject({ deletedAt: at(2).toISOString(), updatedAt: at(2).toISOString() });
  });
});

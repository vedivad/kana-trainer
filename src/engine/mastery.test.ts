import { describe, expect, it } from 'vitest';
import { kanaForScript } from '../data/kana.ts';
import { SETS_BY_ID } from '../data/sets.ts';
import type { CardRecord } from '../types.ts';
import { type CardsByMode, indexCardsByKana } from './cards.ts';
import {
  charScore,
  computeSetUnlocks,
  isCardLearned,
  isCharLearned,
  isCharMastered,
  isKatakanaUnlocked,
  setReadiness,
  setStatus,
} from './mastery.ts';
import { NOW, type FakeCardOptions, daysFrom, fakeCard, unlockRecord } from './testing.ts';

/** Recognition + recall cards for each kana with the given state. */
function charCards(kanaIds: readonly string[], opts: FakeCardOptions): CardRecord[] {
  return kanaIds.flatMap((id) => [fakeCard(id, 'recognition', opts), fakeCard(id, 'recall', opts)]);
}
const LEARNED: FakeCardOptions = { state: 'Review', stability: 5 };
const MASTERED: FakeCardOptions = { state: 'Review', stability: 20 };
const setKana = (setId: string) => SETS_BY_ID.get(setId)!.kanaIds;

describe('learned and mastered', () => {
  it('a card is learned in Review state with stability ≥ 3 days', () => {
    expect(isCardLearned(fakeCard('h-a', 'recognition', { state: 'Review', stability: 3 }))).toBe(true);
    expect(isCardLearned(fakeCard('h-a', 'recognition', { state: 'Review', stability: 2.9 }))).toBe(false);
    expect(isCardLearned(fakeCard('h-a', 'recognition', { state: 'Learning', stability: 5 }))).toBe(false);
    expect(isCardLearned(fakeCard('h-a', 'recognition', { state: 'Relearning', stability: 5 }))).toBe(false);
    expect(isCardLearned(undefined)).toBe(false);
  });

  it('a character is learned when recognition and recall are learned', () => {
    const rec = fakeCard('h-a', 'recognition', LEARNED);
    const recall = fakeCard('h-a', 'recall', LEARNED);
    expect(isCharLearned({ recognition: rec, recall })).toBe(true);
    expect(isCharLearned({ recognition: rec })).toBe(false);
    expect(isCharLearned({ recognition: rec, recall: fakeCard('h-a', 'recall', { state: 'Learning' }) })).toBe(false);
  });

  it('a character is mastered at recognition and recall stability ≥ 14 days', () => {
    const cards = (r: number, c: number): CardsByMode => ({
      recognition: fakeCard('h-a', 'recognition', { stability: r }),
      recall: fakeCard('h-a', 'recall', { stability: c }),
    });
    expect(isCharMastered(cards(14, 14))).toBe(true);
    expect(isCharMastered(cards(14, 13.9))).toBe(false);
    expect(isCharMastered(cards(30, 5))).toBe(false);
    expect(isCharMastered(undefined)).toBe(false);
  });

  it('scores 0–100 from mean retrievability, null if not introduced', () => {
    expect(charScore(false, undefined, NOW)).toBeNull();
    expect(charScore(true, {}, NOW)).toBe(0);
    const fresh = { recognition: fakeCard('h-a', 'recognition', { stability: 10, lastReviewDaysAgo: 0 }) };
    expect(charScore(true, fresh, NOW)).toBe(100);
    expect(charScore(true, fresh, daysFrom(NOW, 10))).toBe(90);
    const mixed = { ...fresh, listening: fakeCard('h-a', 'listening', { state: 'New' }) };
    expect(charScore(true, mixed, NOW)).toBe(50);
  });
});

describe('set unlocks', () => {
  const unlocks = (cards: CardRecord[], records = [unlockRecord('h-a-row')], katakana = false) =>
    computeSetUnlocks(indexCardsByKana(cards), records, katakana);

  it('always unlocks the first hiragana set', () => {
    const state = unlocks([], []);
    expect([...state.unlocked]).toEqual(['h-a-row']);
    expect(state.newlyUnlocked).toEqual(['h-a-row']);
  });

  it('unlocks the next set when every character in the current set is learned', () => {
    const state = unlocks(charCards(setKana('h-a-row'), LEARNED));
    expect(state.unlocked.has('h-ka-row')).toBe(true);
    expect(state.newlyUnlocked).toEqual(['h-ka-row']);
    expect(state.unlocked.has('h-sa-row')).toBe(false);
  });

  it('does not unlock the next set while any character is unlearned', () => {
    const [first, ...rest] = setKana('h-a-row');
    const cards = [...charCards(rest, LEARNED), ...charCards([first!], { state: 'Review', stability: 2 })];
    expect(unlocks(cards).unlocked.has('h-ka-row')).toBe(false);
  });

  it('honours manual unlocks and cascades from them', () => {
    const records = [unlockRecord('h-a-row'), unlockRecord('h-sa-row', true)];
    const state = unlocks(charCards(setKana('h-sa-row'), LEARNED), records);
    expect(state.unlocked.has('h-ka-row')).toBe(false);
    expect(state.unlocked.has('h-sa-row')).toBe(true);
    expect(state.newlyUnlocked).toEqual(['h-ta-row']);
  });

  it('keeps recorded unlocks even after characters lapse', () => {
    const records = [unlockRecord('h-a-row'), unlockRecord('h-ka-row')];
    const state = unlocks(charCards(setKana('h-a-row'), { state: 'Relearning', stability: 1 }), records);
    expect(state.unlocked.has('h-ka-row')).toBe(true);
    expect(state.newlyUnlocked).toEqual([]);
  });

  it('unlocks katakana sets only once katakana is unlocked', () => {
    expect([...unlocks([]).unlocked].some((id) => id.startsWith('k-'))).toBe(false);
    const state = unlocks([], [unlockRecord('h-a-row')], true);
    expect(state.newlyUnlocked).toEqual(['k-a-row']);
  });
});

describe('katakana unlock', () => {
  const baseHiragana = kanaForScript('hiragana')
    .filter((k) => k.kind === 'base')
    .map((k) => k.id);

  it('unlocks when all hiragana sets 1–10 are mastered', () => {
    const index = indexCardsByKana(charCards(baseHiragana, MASTERED));
    expect(isKatakanaUnlocked(index, { katakanaUnlockedManually: false })).toBe(true);
  });

  it('stays locked if any base hiragana is not mastered', () => {
    const [first, ...rest] = baseHiragana;
    const cards = [...charCards(rest, MASTERED), ...charCards([first!], LEARNED)];
    expect(isKatakanaUnlocked(indexCardsByKana(cards), { katakanaUnlockedManually: false })).toBe(false);
  });

  it('unlocks via the manual override', () => {
    expect(isKatakanaUnlocked(new Map(), { katakanaUnlockedManually: true })).toBe(true);
  });
});

describe('set status', () => {
  const set = SETS_BY_ID.get('h-a-row')!;
  const status = (unlocked: string[], introduced: string[], cards: CardRecord[]) =>
    setStatus(set, new Set(unlocked), new Set(introduced), indexCardsByKana(cards));

  it('is locked, new or in progress before every character is learned', () => {
    expect(status([], [], [])).toBe('locked');
    expect(status(['h-a-row'], [], [])).toBe('new');
    expect(status(['h-a-row'], ['h-a'], charCards(['h-a'], LEARNED))).toBe('in-progress');
  });

  it('is learned or mastered when every character is', () => {
    expect(status(['h-a-row'], [...set.kanaIds], charCards(set.kanaIds, LEARNED))).toBe('learned');
    expect(status(['h-a-row'], [...set.kanaIds], charCards(set.kanaIds, MASTERED))).toBe('mastered');
  });
});

describe('set readiness', () => {
  const kaRow = SETS_BY_ID.get('h-ka-row')!;

  it('is null for unlocked sets and for the first set of a script', () => {
    expect(setReadiness(kaRow, new Set(['h-ka-row']), new Map())).toBeNull();
    expect(setReadiness(SETS_BY_ID.get('h-a-row')!, new Set(), new Map())).toBeNull();
    expect(setReadiness(SETS_BY_ID.get('k-a-row')!, new Set(), new Map())).toBeNull();
  });

  it('reports how much of the previous set is learned when a set is still locked', () => {
    const [a, i] = setKana('h-a-row');
    const cards = indexCardsByKana(charCards([a!, i!], LEARNED));
    expect(setReadiness(kaRow, new Set(['h-a-row']), cards)).toMatchObject({
      previousSet: { id: 'h-a-row' },
      learned: 2,
      total: 5,
    });
  });
});

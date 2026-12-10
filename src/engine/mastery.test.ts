import { describe, expect, it } from 'vitest';
import { kanaForScript } from '../data/kana.ts';
import { SETS_BY_ID } from '../data/sets.ts';
import type { CardRecord } from '../types.ts';
import { type CardsByMode, indexCardsByKana } from './cards.ts';
import {
  charScore,
  baseHiraganaMastery,
  computeSetUnlocks,
  isCardLearned,
  isCharLearned,
  isCharMastered,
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

  it('scores 0–100 by how solid the character is, null if not introduced', () => {
    expect(charScore(false, undefined, NOW)).toBeNull();
    expect(charScore(true, {}, NOW)).toBe(0);
    const solid = (stability: number) => ({ recognition: fakeCard('h-a', 'recognition', { stability, lastReviewDaysAgo: 0 }) });
    // Just learned, learned, mastered, fully solid: clearly different, rising.
    const scores = [1, 3, 14, 30, 90].map((s) => charScore(true, solid(s), NOW)!);
    expect(scores).toEqual([...scores].sort((a, b) => a - b));
    expect(scores[0]).toBeLessThan(25);
    expect(scores[1]).toBeGreaterThan(35);
    expect(scores[1]).toBeLessThan(45);
    expect(scores[2]).toBeGreaterThan(75);
    expect(scores[3]).toBe(100);
    expect(scores[4]).toBe(100);
    // Left unreviewed, it fades.
    expect(charScore(true, solid(10), daysFrom(NOW, 30))!).toBeLessThan(charScore(true, solid(10), NOW)!);
    const fresh = solid(30);
    expect(charScore(true, fresh, NOW)).toBe(100);
    // A card not reviewed yet (a mode just unlocked) doesn't pull the score down.
    const withNew = { ...fresh, listening: fakeCard('h-a', 'listening', { state: 'New' }) };
    expect(charScore(true, withNew, NOW)).toBe(100);
    expect(charScore(true, { listening: fakeCard('h-a', 'listening', { state: 'New' }) }, NOW)).toBe(0);
  });
});

describe('set unlocks', () => {
  const unlocks = (cards: CardRecord[], records = [unlockRecord('h-a-row'), unlockRecord('k-a-row')]) =>
    computeSetUnlocks(indexCardsByKana(cards), records);

  it('always unlocks the first set of each script: katakana is open from the start', () => {
    const state = unlocks([], []);
    expect([...state.unlocked]).toEqual(['h-a-row', 'k-a-row']);
    expect(state.newlyUnlocked).toEqual(['h-a-row', 'k-a-row']);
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
    const records = [unlockRecord('h-a-row'), unlockRecord('k-a-row'), unlockRecord('h-sa-row', true)];
    const state = unlocks(charCards(setKana('h-sa-row'), LEARNED), records);
    expect(state.unlocked.has('h-ka-row')).toBe(false);
    expect(state.unlocked.has('h-sa-row')).toBe(true);
    expect(state.newlyUnlocked).toEqual(['h-ta-row']);
  });

  it('keeps recorded unlocks even after characters lapse', () => {
    const records = [unlockRecord('h-a-row'), unlockRecord('k-a-row'), unlockRecord('h-ka-row')];
    const state = unlocks(charCards(setKana('h-a-row'), { state: 'Relearning', stability: 1 }), records);
    expect(state.unlocked.has('h-ka-row')).toBe(true);
    expect(state.newlyUnlocked).toEqual([]);
  });

  it('unlocks a script’s sets by its own characters only', () => {
    const state = unlocks(charCards(setKana('k-a-row'), LEARNED));
    expect(state.newlyUnlocked).toEqual(['k-ka-row']);
  });
});

describe('basic hiragana mastered (for the advice on starting katakana)', () => {
  const baseHiragana = kanaForScript('hiragana')
    .filter((k) => k.kind === 'base')
    .map((k) => k.id);

  it('counts the mastered ones among the 46', () => {
    expect(baseHiraganaMastery(new Map())).toEqual({ mastered: 0, total: 46 });
    const [first, ...rest] = baseHiragana;
    const cards = [...charCards(rest, MASTERED), ...charCards([first!], LEARNED)];
    expect(baseHiraganaMastery(indexCardsByKana(cards))).toEqual({ mastered: 45, total: 46 });
    expect(baseHiraganaMastery(indexCardsByKana(charCards(baseHiragana, MASTERED)))).toEqual({ mastered: 46, total: 46 });
  });

  it('ignores the voiced rows and katakana', () => {
    const cards = charCards([...setKana('h-ga-row'), ...setKana('k-a-row')], MASTERED);
    expect(baseHiraganaMastery(indexCardsByKana(cards)).mastered).toBe(0);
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

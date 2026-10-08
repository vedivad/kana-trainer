import { describe, expect, it } from 'vitest';
import { MC_FAST_THRESHOLD_MS } from './config.ts';
import { levenshtein, normalizeTypedAnswer, rateMultipleChoice, rateTyped, rateWriting } from './rating.ts';
import { RATING } from './scheduler.ts';

describe('rateMultipleChoice', () => {
  it('uses 3000 / 3500 / 4000 ms thresholds', () => {
    expect(MC_FAST_THRESHOLD_MS).toEqual({ recognition: 3000, listening: 3500, recall: 4000 });
  });

  it.each(['recognition', 'listening', 'recall'] as const)('%s: fast → Good, slow → Hard, wrong → Again', (mode) => {
    const t = MC_FAST_THRESHOLD_MS[mode];
    expect(rateMultipleChoice(mode, true, 0)).toBe(RATING.Good);
    expect(rateMultipleChoice(mode, true, t)).toBe(RATING.Good);
    expect(rateMultipleChoice(mode, true, t + 1)).toBe(RATING.Hard);
    expect(rateMultipleChoice(mode, true, 60_000)).toBe(RATING.Hard);
    expect(rateMultipleChoice(mode, false, 0)).toBe(RATING.Again);
    expect(rateMultipleChoice(mode, false, t + 1)).toBe(RATING.Again);
  });

  it('never rates Easy', () => {
    for (const mode of ['recognition', 'listening', 'recall'] as const) {
      for (let ms = 0; ms <= 10_000; ms += 250) {
        expect(rateMultipleChoice(mode, true, ms)).not.toBe(RATING.Easy);
      }
    }
  });
});

describe('rateTyped', () => {
  it('exact match (after lowercasing and trimming) → Good', () => {
    expect(rateTyped('shi', 'shi')).toEqual({ rating: RATING.Good, correct: true, exact: true });
    expect(rateTyped('  SHI \n', 'shi')).toEqual({ rating: RATING.Good, correct: true, exact: true });
    expect(normalizeTypedAnswer(' Kan\'I ')).toBe("kan'i");
  });

  it('a typo (distance 1) in a 4+ letter answer → Hard, counted correct but not exact', () => {
    const typo = { rating: RATING.Hard, correct: true, exact: false };
    expect(rateTyped('macha', 'matcha')).toEqual(typo);
    expect(rateTyped('gakou', 'gakkou')).toEqual(typo);
    expect(rateTyped('koohi', 'koohii')).toEqual(typo);
    expect(rateTyped('kyaaa', 'kyaa')).toEqual(typo);
  });

  it('gives no typo leniency for answers shorter than 4 letters (all single kana)', () => {
    for (const [answer, expected] of [['ki', 'ka'], ['chi', 'shi'], ['o', 'a'], ['si', 'shi'], ['tsuu', 'tsu'], ['kua', 'kya']]) {
      expect(rateTyped(answer!, expected!), `${answer} for ${expected}`).toEqual({
        rating: RATING.Again,
        correct: false,
        exact: false,
      });
    }
  });

  it('treats a near miss that is another kana romaji as a confusion, not a typo', () => {
    expect(rateTyped('kya', 'kyaa').rating).toBe(RATING.Again);
  });

  it('distance ≥ 2 or empty → Again', () => {
    expect(rateTyped('tsu', 'shi').rating).toBe(RATING.Again);
    expect(rateTyped('su', 'shi').rating).toBe(RATING.Again);
    expect(rateTyped('', 'tsu').rating).toBe(RATING.Again);
    expect(rateTyped('', 'tsu').correct).toBe(false);
  });

  it('computes Levenshtein distance', () => {
    expect(levenshtein('', '')).toBe(0);
    expect(levenshtein('abc', '')).toBe(3);
    expect(levenshtein('kitten', 'sitting')).toBe(3);
    expect(levenshtein('matcha', 'macha')).toBe(1);
  });
});

describe('rateWriting', () => {
  it('maps corrections and "show me" to ratings', () => {
    expect(rateWriting({ corrections: 0, usedShowMe: false })).toBe(RATING.Good);
    expect(rateWriting({ corrections: 1, usedShowMe: false })).toBe(RATING.Hard);
    expect(rateWriting({ corrections: 2, usedShowMe: false })).toBe(RATING.Hard);
    expect(rateWriting({ corrections: 3, usedShowMe: false })).toBe(RATING.Again);
    expect(rateWriting({ corrections: 0, usedShowMe: true })).toBe(RATING.Again);
  });
});

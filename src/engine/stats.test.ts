import { describe, expect, it } from 'vitest';
import type { ConfusionRecord, Mode, ReviewLogRecord } from '../types.ts';
import { indexCardsByKana } from './cards.ts';
import { accuracyByMode, activityByDay, activityTrend, logsForScript, progressOf, topConfusionPairs } from './stats.ts';
import { NOW, daysFrom, fakeCard } from './testing.ts';

let seq = 0;
const log = (at: Date, correct: boolean, cardId = 'h-a:recognition'): ReviewLogRecord => ({
  id: `log-${seq++}`,
  cardId,
  rating: correct ? 3 : 1,
  correct,
  responseMs: 1000,
  answer: 'a',
  reviewedAt: at.toISOString(),
  updatedAt: at.toISOString(),
});

const confusion = (targetKanaId: string, chosenKanaId: string, mode: Mode = 'recognition'): ConfusionRecord => ({
  id: `c-${seq++}`,
  targetKanaId,
  chosenKanaId,
  mode,
  at: NOW.toISOString(),
  updatedAt: NOW.toISOString(),
});

describe('activityByDay', () => {
  it('counts reviews and correct answers per local day, oldest first, including empty days', () => {
    const logs = [log(NOW, true), log(NOW, false), log(daysFrom(NOW, -2), true), log(daysFrom(NOW, -9), true)];
    const week = activityByDay(logs, NOW, 7);
    expect(week).toHaveLength(7);
    expect(week.map((d) => d.reviews)).toEqual([0, 0, 0, 0, 1, 0, 2]);
    expect(week.map((d) => d.correct)).toEqual([0, 0, 0, 0, 1, 0, 1]);
    expect(week.at(-1)!.day.getTime()).toBeLessThanOrEqual(NOW.getTime());
  });
});

describe('activityTrend', () => {
  it('adds a rolling accuracy that reaches back before the range and is null without reviews', () => {
    // 4 days shown with a 3-day window: the first day's window reaches back to 5 days ago.
    const logs = [log(daysFrom(NOW, -5), true), log(daysFrom(NOW, -1), true), log(daysFrom(NOW, -1), false), log(NOW, false)];
    const trend = activityTrend(logs, NOW, 4, 3);
    expect(trend).toHaveLength(4);
    expect(trend.map((d) => d.reviews)).toEqual([0, 0, 2, 1]);
    // Windows: [-5,-4,-3] → 1/1, [-4,-3,-2] → none, [-3,-2,-1] → 1/2, [-2,-1,0] → 1/3.
    expect(trend.map((d) => d.accuracy)).toEqual([1, null, 0.5, 1 / 3]);
  });
});

describe('logsForScript', () => {
  it('keeps only logs of cards in the script', () => {
    const logs = [log(NOW, true, 'h-a:recognition'), log(NOW, true, 'k-a:recall'), log(NOW, true, 'h-shi:typed')];
    expect(logsForScript(logs, 'hiragana').map((l) => l.cardId)).toEqual(['h-a:recognition', 'h-shi:typed']);
    expect(logsForScript(logs, 'katakana').map((l) => l.cardId)).toEqual(['k-a:recall']);
  });
});

describe('accuracyByMode', () => {
  it('tallies per mode in the given order and leaves out modes without reviews', () => {
    const logs = [
      log(NOW, true, 'h-a:recall'),
      log(NOW, false, 'h-i:recall'),
      log(NOW, true, 'h-a:recognition'),
      log(NOW, true, 'h-a:writing'),
    ];
    expect(accuracyByMode(logs, ['recognition', 'recall', 'listening', 'typed'])).toEqual([
      { mode: 'recognition', reviews: 1, correct: 1 },
      { mode: 'recall', reviews: 2, correct: 1 },
    ]);
  });
});

describe('topConfusionPairs', () => {
  it('counts both directions as one pair in course order, most frequent first, with each direction', () => {
    const confusions = [
      confusion('h-a', 'h-o'),
      confusion('h-o', 'h-a'),
      confusion('h-o', 'h-a'),
      confusion('h-nu', 'h-me'),
      confusion('h-ru', 'h-ro'),
      confusion('h-ru', 'h-ro'),
    ];
    const pairs = topConfusionPairs(confusions, 'hiragana', 10);
    expect(pairs.map((p) => [p.a, p.b, p.count])).toEqual([
      ['h-a', 'h-o', 3],
      ['h-ru', 'h-ro', 2],
      ['h-nu', 'h-me', 1],
    ]);
    expect(pairs[0]).toMatchObject({ aAsB: 1, bAsA: 2 });
    expect(pairs[2]).toMatchObject({ aAsB: 1, bAsA: 0 });
  });

  it('keeps targets of the script only, puts the script’s kana first in cross-script pairs, and limits', () => {
    const confusions = [confusion('h-he', 'k-he', 'recall'), confusion('k-he', 'h-he', 'recall'), confusion('k-shi', 'k-tsu')];
    expect(topConfusionPairs(confusions, 'hiragana', 10)).toEqual([{ a: 'h-he', b: 'k-he', count: 1, aAsB: 1, bAsA: 0 }]);
    expect(topConfusionPairs(confusions, 'katakana', 10).map((p) => [p.a, p.b])).toEqual([
      ['k-shi', 'k-tsu'],
      ['k-he', 'h-he'],
    ]);
    expect(topConfusionPairs(confusions, 'katakana', 1)).toHaveLength(1);
  });
});

describe('progressOf', () => {
  it('counts introduced, learned and mastered characters', () => {
    const cards = indexCardsByKana([
      fakeCard('h-a', 'recognition', { stability: 20 }),
      fakeCard('h-a', 'recall', { stability: 20 }),
      fakeCard('h-i', 'recognition', { stability: 5 }),
      fakeCard('h-i', 'recall', { stability: 5 }),
      fakeCard('h-u', 'recognition', { state: 'Learning', stability: 1 }),
    ]);
    const introduced = new Set(['h-a', 'h-i', 'h-u']);
    expect(progressOf(['h-a', 'h-i', 'h-u', 'h-e', 'h-o'], introduced, cards)).toEqual({
      total: 5,
      introduced: 3,
      learned: 2,
      mastered: 1,
    });
  });
});

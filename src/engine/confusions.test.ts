import { describe, expect, it } from 'vitest';
import type { ConfusionRecord, Mode } from '../types.ts';
import { topConfusionPairs } from './confusions.ts';
import { NOW } from './testing.ts';

let seq = 0;
const confusion = (targetKanaId: string, chosenKanaId: string, mode: Mode = 'recognition'): ConfusionRecord => ({
  id: `c-${seq++}`,
  targetKanaId,
  chosenKanaId,
  mode,
  at: NOW.toISOString(),
  updatedAt: NOW.toISOString(),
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

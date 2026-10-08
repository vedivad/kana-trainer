import { describe, expect, it } from 'vitest';
import { KANA } from '../data/kana.ts';
import { homophoneGroups, listeningExcludedIds } from './homophones.ts';

describe('homophones', () => {
  it('detects exactly じ/ぢ, ず/づ, お/を and their katakana equivalents', () => {
    const groups = homophoneGroups(KANA).map((g) => g.map((k) => k.char));
    expect(groups).toEqual(
      expect.arrayContaining([
        ['じ', 'ぢ'],
        ['ず', 'づ'],
        ['お', 'を'],
        ['ジ', 'ヂ'],
        ['ズ', 'ヅ'],
        ['オ', 'ヲ'],
      ]),
    );
    expect(groups).toHaveLength(6);
  });

  it('does not group across scripts', () => {
    for (const g of homophoneGroups(KANA)) {
      expect(new Set(g.map((k) => k.script)).size).toBe(1);
    }
  });

  it('excludes ぢ づ を ヂ ヅ ヲ from listening cards', () => {
    expect([...listeningExcludedIds(KANA)].sort()).toEqual(
      ['h-dji', 'h-dzu', 'h-wo', 'k-dji', 'k-dzu', 'k-wo'].sort(),
    );
  });
});

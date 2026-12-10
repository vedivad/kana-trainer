import { describe, expect, it } from 'vitest';
import { KANA } from '../data/kana.ts';
import { homophoneGroups, listeningExcludedIds, otherSpelling } from './homophones.ts';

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
  it('gives every kana that sounds like an earlier one a second spelling, and no other kana', () => {
    const later = new Set(homophoneGroups(KANA).flatMap((g) => g.slice(1).map((k) => k.id)));
    for (const kana of KANA) {
      if (later.has(kana.id)) expect(otherSpelling(kana), kana.char).not.toBeNull();
      else expect(otherSpelling(kana), kana.char).toBeNull();
    }
  });

  it('spells を wo, ぢ di and づ du, in both scripts', () => {
    const spelling = (char: string) => otherSpelling(KANA.find((k) => k.char === char)!);
    expect(['を', 'ぢ', 'づ', 'ヲ', 'ヂ', 'ヅ'].map(spelling)).toEqual(['wo', 'di', 'du', 'wo', 'di', 'du']);
  });

  it('keeps the questions of a homophone pair apart', () => {
    for (const group of homophoneGroups(KANA)) {
      const shown = group.map((k) => `${k.romaji} ${otherSpelling(k) ?? ''}`);
      expect(new Set(shown).size).toBe(group.length);
    }
  });
});

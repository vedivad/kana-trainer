import { describe, expect, it } from 'vitest';
import type { Word } from '../types.ts';
import { isWordEligible, requiredKanaIds, validateWords } from './words.ts';

function word(kana: string, romaji: string, script: Word['script'] = 'katakana', id = kana): Word {
  return { id, kana, romaji, meaning: '', script, category: 'test' };
}

describe('requiredKanaIds', () => {
  it('maps combos and extended kana to their own cards', () => {
    expect(requiredKanaIds('キャベツ')).toEqual(['k-kya', 'k-be', 'k-tsu']);
    expect(requiredKanaIds('フォーク')).toEqual(['k-fo', 'k-ku']);
  });

  it('needs no card for っ/ッ or ー, and lists each kana once', () => {
    expect(requiredKanaIds('きって')).toEqual(['h-ki', 'h-te']);
    expect(requiredKanaIds('コーヒー')).toEqual(['k-ko', 'k-hi']);
    expect(requiredKanaIds('ここ')).toEqual(['h-ko']);
  });

  it('splits loanword digraphs into base + エ/え', () => {
    expect(requiredKanaIds('シェフ')).toEqual(['k-shi', 'k-e', 'k-fu']);
    expect(requiredKanaIds('チェック')).toEqual(['k-chi', 'k-e', 'k-ku']);
    expect(requiredKanaIds('ジェット')).toEqual(['k-ji', 'k-e', 'k-to']);
    expect(requiredKanaIds('しぇ')).toEqual(['h-shi', 'h-e']);
    expect(requiredKanaIds('ちぇ')).toEqual(['h-chi', 'h-e']);
    expect(requiredKanaIds('じぇ')).toEqual(['h-ji', 'h-e']);
  });

  it('throws on units that are not content kana', () => {
    expect(() => requiredKanaIds('ヴァ')).toThrow();
    expect(() => requiredKanaIds('山')).toThrow();
  });
});

describe('isWordEligible', () => {
  const shefu = { kana: 'シェフ' };

  it('シェフ is ineligible with only シ (and フ) learned', () => {
    expect(isWordEligible(shefu, new Set(['k-shi', 'k-fu']))).toBe(false);
  });

  it('シェフ is ineligible with only エ (and フ) learned', () => {
    expect(isWordEligible(shefu, new Set(['k-e', 'k-fu']))).toBe(false);
  });

  it('シェフ is eligible with シ, エ and フ learned', () => {
    expect(isWordEligible(shefu, new Set(['k-shi', 'k-e', 'k-fu']))).toBe(true);
  });

  it('does not accept the other script as learned', () => {
    expect(isWordEligible(shefu, new Set(['h-shi', 'h-e', 'h-fu']))).toBe(false);
  });
});

describe('validateWords', () => {
  it('accepts valid words, including loanword digraphs', () => {
    expect(
      validateWords([
        word('シェフ', 'shefu'),
        word('チェック', 'chekku'),
        word('まっちゃ', 'matcha', 'hiragana'),
      ]),
    ).toEqual([]);
  });

  it('reports wrong romaji, duplicate ids, unsupported kana and mixed scripts', () => {
    const errors = validateWords([
      word('シェフ', 'sefu', 'katakana', 'a'),
      word('ケーキ', 'keeki', 'katakana', 'a'),
      word('ヴァイオリン', 'vaiorin', 'katakana', 'b'),
      word('ケーき', 'keeki', 'katakana', 'c'),
      word('ケーキ', 'keeki', 'hiragana', 'd'),
    ]);
    expect(errors).toHaveLength(5);
    expect(errors[0]).toMatch(/^a: romaji "sefu" should be "shefu"/);
    expect(errors[1]).toMatch(/^a: duplicate id/);
    expect(errors[2]).toMatch(/^b: .*unsupported character/);
    expect(errors[3]).toMatch(/^c: .*outside katakana/);
    expect(errors[4]).toMatch(/^d: .*outside hiragana/);
  });
});

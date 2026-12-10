import { describe, expect, it } from 'vitest';
import { SETS_BY_ID } from '../data/sets.ts';
import wordsJson from '../data/words.json';
import type { Word } from '../types.ts';
import { indexCardsByKana } from './cards.ts';
import { learnedKanaIds } from './mastery.ts';
import { mulberry32 } from './rng.ts';
import { NOW, daysFrom, fakeCard, introducedAt } from './testing.ts';
import { IRREGULAR_READINGS, eligibleWords, isWordEligible, pickWordRound, requiredKanaIds, validateWords, wordRomaji } from './words.ts';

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

  it('reads は as "wa" in こんにちは and こんばんは, and nowhere else', () => {
    expect(wordRomaji('こんにちは')).toBe('konnichiwa');
    expect(wordRomaji('こんばんは')).toBe('konbanwa');
    expect(wordRomaji('はな')).toBe('hana');
    expect(Object.keys(IRREGULAR_READINGS)).toHaveLength(2);
    expect(
      validateWords([word('こんにちは', 'konnichiwa', 'hiragana', 'a'), word('こんばんは', 'konbanha', 'hiragana', 'b'), word('にわ', 'niha', 'hiragana', 'c')]),
    ).toEqual(['b: romaji "konbanha" should be "konbanwa"', 'c: romaji "niha" should be "niwa"']);
  });
});

describe('word eligibility (real word list)', () => {
  const all = wordsJson as Word[];
  const learned = new Set([...SETS_BY_ID.get('h-a-row')!.kanaIds, ...SETS_BY_ID.get('h-ka-row')!.kanaIds]);

  it('returns only words made entirely of the given (introduced) characters, in the asked script', () => {
    const eligible = eligibleWords(all, learned, 'hiragana');
    expect(eligible.length).toBeGreaterThan(0);
    for (const w of eligible) {
      expect(w.script).toBe('hiragana');
      expect(requiredKanaIds(w.kana).every((id) => learned.has(id)), w.kana).toBe(true);
    }
    // And nothing is missed: every hiragana word made of these characters is returned.
    const expected = all.filter((w) => w.script === 'hiragana' && requiredKanaIds(w.kana).every((id) => learned.has(id)));
    expect(eligible).toEqual(expected);
    expect(eligibleWords(all, learned, 'katakana')).toEqual([]);
  });

  it('counts a character as learned only when its recognition and recall are learned', () => {
    const solid = { stability: 5 } as const;
    const cards = indexCardsByKana([
      fakeCard('h-a', 'recognition', solid),
      fakeCard('h-a', 'recall', solid),
      fakeCard('h-i', 'recognition', solid), // no recall yet
      fakeCard('h-u', 'recognition', { state: 'Learning', stability: 5 }),
      fakeCard('h-u', 'recall', solid),
    ]);
    expect([...learnedKanaIds(cards)]).toEqual(['h-a']);
  });
});

describe('pickWordRound', () => {
  const all = (wordsJson as Word[]).filter((w) => w.script === 'hiragana');

  it('picks distinct words, up to the round size', () => {
    const round = pickWordRound({ words: all, introduced: [], now: NOW, rng: mulberry32(1) });
    expect(round).toHaveLength(10);
    expect(new Set(round.map((w) => w.id)).size).toBe(10);
    expect(pickWordRound({ words: all.slice(0, 3), introduced: [], now: NOW, rng: mulberry32(1) })).toHaveLength(3);
  });

  it('prefers words with recently learned characters (statistical)', () => {
    const recent = [introducedAt('h-ne', daysFrom(NOW, -1)), introducedAt('h-ko', daysFrom(NOW, -1))];
    const old = [introducedAt('h-ne', daysFrom(NOW, -30)), introducedAt('h-ko', daysFrom(NOW, -30))];
    const hits = (introduced: typeof recent) => {
      let n = 0;
      for (let seed = 1; seed <= 300; seed++) {
        if (pickWordRound({ words: all, introduced, now: NOW, rng: mulberry32(seed) }).some((w) => w.kana === 'ねこ')) n++;
      }
      return n / 300;
    };
    expect(hits(recent)).toBeGreaterThan(hits(old) * 2);
  });
});

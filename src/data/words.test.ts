import { describe, expect, it } from 'vitest';
import { isWordEligible, validateWords } from '../engine/words.ts';
import type { Word } from '../types.ts';
import { setsForScript } from './sets.ts';
import wordsJson from './words.json';

const words = wordsJson as Word[];
const PARTICLES = new Set(['は', 'を', 'へ', 'が', 'に', 'で', 'と', 'も', 'の', 'か', 'や', 'よ', 'ね']);

/** Words of a script made only of the first `n` sets' kana. */
function eligibleAfter(script: Word['script'], n: number): Word[] {
  const learned = new Set(setsForScript(script).slice(0, n).flatMap((s) => s.kanaIds));
  return words.filter((w) => w.script === script && isWordEligible(w, learned));
}

describe('word list content (CLAUDE.md §3.4)', () => {
  it('passes validation: romaji === toRomaji(kana), unique ids, valid units, one script per word', () => {
    expect(validateWords(words)).toEqual([]);
  });

  it('has about 300 hiragana and 150 katakana words', () => {
    expect(words.filter((w) => w.script === 'hiragana').length).toBeGreaterThanOrEqual(280);
    expect(words.filter((w) => w.script === 'katakana').length).toBeGreaterThanOrEqual(140);
  });

  it('has every field filled in, ids that are safe file names, and no particles', () => {
    for (const w of words) {
      expect(w.id, w.kana).toMatch(/^w[hk]-[a-z0-9-]+$/);
      expect(w.meaning.trim(), w.id).not.toBe('');
      expect(w.category.trim(), w.id).not.toBe('');
      expect(PARTICLES.has(w.kana), w.id).toBe(false);
      if (w.script === 'katakana') expect(w.kanji, w.id).toBeUndefined();
    }
  });

  it('covers the spec categories', () => {
    const categories = (script: Word['script']) => new Set(words.filter((w) => w.script === script).map((w) => w.category));
    for (const c of ['greetings', 'food', 'animals', 'household', 'body', 'family', 'nature', 'colors', 'numbers', 'time', 'places', 'verbs', 'adjectives']) {
      expect(categories('hiragana').has(c), c).toBe(true);
    }
    for (const c of ['food', 'drinks', 'technology', 'sports', 'clothing', 'countries', 'objects']) {
      expect(categories('katakana').has(c), c).toBe(true);
    }
  });

  it('gives early learners some words: several after the first few sets', () => {
    expect(eligibleAfter('hiragana', 2).length).toBeGreaterThanOrEqual(10);
    expect(eligibleAfter('hiragana', 4).length).toBeGreaterThanOrEqual(40);
    expect(eligibleAfter('katakana', 2).length).toBeGreaterThanOrEqual(3);
    expect(eligibleAfter('katakana', 4).length).toBeGreaterThanOrEqual(20);
  });

  it('includes many short words', () => {
    const short = words.filter((w) => [...w.kana].length <= 3).length;
    expect(short / words.length).toBeGreaterThan(0.4);
  });
});

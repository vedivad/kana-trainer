import { describe, expect, it } from 'vitest';
import { isSentenceEligible, validateSentences } from '../engine/sentences.ts';
import { sentenceWords } from '../engine/sentences.ts';
import type { Sentence } from '../types.ts';
import { setsForScript } from './sets.ts';
import sentencesJson from './sentences.json';

const sentences = sentencesJson as Sentence[];
const PARTICLES = new Set(['は', 'が', 'を', 'に', 'へ', 'で', 'と', 'の', 'も', 'か']);

describe('sentence list content (Phase 10)', () => {
  it('passes validation: romaji rule, ids, units, script, spacing, length', () => {
    expect(validateSentences(sentences)).toEqual([]);
  });

  it('has about 120 hiragana sentences and some with loanwords for katakana mode', () => {
    expect(sentences.filter((s) => s.script === 'hiragana').length).toBeGreaterThanOrEqual(110);
    expect(sentences.filter((s) => s.script === 'katakana').length).toBeGreaterThanOrEqual(30);
  });

  it('uses every particle from the spec, and no は/へ inside a word read as wa/e', () => {
    const used = new Set(sentences.flatMap((s) => sentenceWords(s.kana)).filter((w) => PARTICLES.has(w)));
    for (const p of ['は', 'が', 'を', 'に', 'へ', 'で', 'と', 'の', 'も']) expect(used.has(p), p).toBe(true);
    // Compound particles (では, には, とは) would hide a は read as wa inside a word.
    for (const s of sentences) expect(s.kana, s.id).not.toMatch(/(^| )(では|には|とは|へは|こんにちは|こんばんは)( |$)/);
  });

  it('writes the kanji version as a sentence, without spaces', () => {
    for (const s of sentences) expect(s.kanji, s.id).toMatch(/^\S+。$/);
  });

  it('gives learners sentences soon after the first sets, not only once です and を are readable', () => {
    const after = (n: number) => new Set(setsForScript('hiragana').slice(0, n).flatMap((set) => set.kanaIds));
    // ha-row (6): は makes plain adjective sentences readable; ma-row (7): ます.
    expect(sentences.filter((s) => isSentenceEligible(s, after(6))).length).toBeGreaterThanOrEqual(10);
    expect(sentences.filter((s) => isSentenceEligible(s, after(7))).length).toBeGreaterThanOrEqual(25);
  });

  it('gives learners some sentences before the voiced rows', () => {
    const basic = new Set(setsForScript('hiragana').slice(0, 10).flatMap((set) => set.kanaIds));
    expect(sentences.filter((s) => isSentenceEligible(s, basic)).length).toBeGreaterThanOrEqual(25);
  });
});

import { KANA_BY_CHAR } from '../data/kana.ts';
import type { Word } from '../types.ts';
import { splitKana, toRomaji } from './romaji.ts';
import { hiraganaToKatakana, katakanaToHiragana } from './script.ts';

/**
 * Ids of the content kana a word is made of, in order of first appearance.
 * Uses the same tokenizer as toRomaji, so word validation and eligibility can
 * never disagree with the romaji. っ/ッ and ー need no card; loanword digraphs
 * (シェ チェ ジェ) need both component kana (シェ → シ + エ).
 * Throws if a unit is not content kana.
 */
export function requiredKanaIds(kana: string): string[] {
  const ids = new Set<string>();
  for (const token of splitKana(kana)) {
    if (token.type !== 'syllable') continue;
    for (const part of token.parts) {
      const k = KANA_BY_CHAR.get(part);
      if (!k) throw new Error(`"${token.text}" in "${kana}" is not a content kana`);
      ids.add(k.id);
    }
  }
  return [...ids];
}

/** A word is eligible when every kana it is made of is learned. */
export function isWordEligible(word: Pick<Word, 'kana'>, learnedKanaIds: ReadonlySet<string>): boolean {
  return requiredKanaIds(word.kana).every((id) => learnedKanaIds.has(id));
}

/** Content checks for the word list (CLAUDE.md §3.4). Returns error messages; empty means valid. */
export function validateWords(words: readonly Word[]): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const w of words) {
    if (seen.has(w.id)) errors.push(`${w.id}: duplicate id`);
    seen.add(w.id);

    const sameScript =
      w.script === 'hiragana' ? katakanaToHiragana(w.kana) === w.kana : hiraganaToKatakana(w.kana) === w.kana;
    if (!sameScript) errors.push(`${w.id}: "${w.kana}" mixes in kana from outside ${w.script}`);

    try {
      const expected = toRomaji(w.kana);
      if (w.romaji !== expected) errors.push(`${w.id}: romaji "${w.romaji}" should be "${expected}"`);
      requiredKanaIds(w.kana);
    } catch (e) {
      errors.push(`${w.id}: ${(e as Error).message}`);
    }
  }
  return errors;
}

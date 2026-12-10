import { KANA_BY_CHAR } from '../data/kana.ts';
import type { IntroducedRecord, Script, Word } from '../types.ts';
import { WORDS } from './config.ts';
import type { Rng } from './rng.ts';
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

/** A word is eligible when every kana it is made of is among `knownKanaIds` (the introduced ones). */
export function isWordEligible(word: Pick<Word, 'kana'>, knownKanaIds: ReadonlySet<string>): boolean {
  return requiredKanaIds(word.kana).every((id) => knownKanaIds.has(id));
}

/**
 * The two set phrases whose は is read "wa": the only words whose romaji isn't
 * their kana read literally. Too basic to leave out of the vocabulary.
 */
export const IRREGULAR_READINGS: Readonly<Record<string, string>> = { こんにちは: 'konnichiwa', こんばんは: 'konbanwa' };

/** A word's romaji: toRomaji of its kana, apart from IRREGULAR_READINGS. */
export function wordRomaji(kana: string): string {
  return IRREGULAR_READINGS[kana] ?? toRomaji(kana);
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
      const expected = wordRomaji(w.kana);
      if (w.romaji !== expected) errors.push(`${w.id}: romaji "${w.romaji}" should be "${expected}"`);
      requiredKanaIds(w.kana);
    } catch (e) {
      errors.push(`${w.id}: ${(e as Error).message}`);
    }
  }
  return errors;
}

/** Words of a script built only from characters the learner has been taught (introduced; §7.3). */
export function eligibleWords(words: readonly Word[], knownKanaIds: ReadonlySet<string>, script: Script): Word[] {
  return words.filter((w) => w.script === script && isWordEligible(w, knownKanaIds));
}

export interface WordRoundInput {
  /** Already eligible words. */
  words: readonly Word[];
  introduced: readonly IntroducedRecord[];
  now: Date;
  rng: Rng;
  size?: number;
}

/**
 * A round of word practice: up to WORDS.roundSize words sampled without
 * replacement, preferring words with recently introduced characters: weight
 * 1 + recentBonus × (characters introduced in the last recentDays days).
 */
export function pickWordRound({ words, introduced, now, rng, size = WORDS.roundSize }: WordRoundInput): Word[] {
  return pickRecentWeighted(words, (w) => requiredKanaIds(w.kana), introduced, now, rng, size);
}

/** Samples up to `size` items without replacement, weighted towards recently introduced characters (as pickWordRound). */
export function pickRecentWeighted<T>(
  items: readonly T[],
  kanaIdsOf: (item: T) => readonly string[],
  introduced: readonly IntroducedRecord[],
  now: Date,
  rng: Rng,
  size: number,
): T[] {
  const since = now.getTime() - WORDS.recentDays * 24 * 60 * 60 * 1000;
  const recent = new Set(introduced.filter((r) => new Date(r.at).getTime() >= since).map((r) => r.kanaId));
  const pool = items.map((item) => ({
    item,
    weight: 1 + WORDS.recentBonus * kanaIdsOf(item).filter((id) => recent.has(id)).length,
  }));
  const round: T[] = [];
  while (round.length < size && pool.length > 0) {
    const total = pool.reduce((sum, x) => sum + x.weight, 0);
    let r = rng() * total;
    let i = 0;
    while (i < pool.length - 1 && (r -= pool[i]!.weight) >= 0) i++;
    round.push(pool.splice(i, 1)[0]!.item);
  }
  return round;
}

import type { IntroducedRecord, KanaSet, Script, Sentence } from '../types.ts';
import { SENTENCES } from './config.ts';
import { rateTyped } from './rating.ts';
import { type Rng, shuffle } from './rng.ts';
import { toRomaji } from './romaji.ts';
import { katakanaToHiragana } from './script.ts';
import { pickRecentWeighted, requiredKanaIds } from './words.ts';

// Sentence reading (Phase 10): sentences are written in kana with spaces
// between words, so they can be romanized and graded word by word.

/** Standalone particles read differently from their spelling. */
const PARTICLES: Readonly<Record<string, { romaji: string; spelled: string }>> = {
  は: { romaji: 'wa', spelled: 'ha' },
  へ: { romaji: 'e', spelled: 'he' },
  を: { romaji: 'o', spelled: 'wo' },
};

export function sentenceWords(kana: string): string[] {
  return kana.split(' ');
}

/** Each word's toRomaji, a standalone は/へ/を as the particle (wa/e/o); words separated by single spaces. */
export function sentenceRomaji(kana: string): string {
  return sentenceWords(kana)
    .map((w) => PARTICLES[w]?.romaji ?? toRomaji(w))
    .join(' ');
}

/** Ids of the kana a sentence needs, as requiredKanaIds for words (so eligibility can't drift from validation). */
export function sentenceKanaIds(kana: string): string[] {
  return [...new Set(sentenceWords(kana).flatMap((w) => requiredKanaIds(w)))];
}

export function isSentenceEligible(sentence: Pick<Sentence, 'kana'>, knownKanaIds: ReadonlySet<string>): boolean {
  return sentenceKanaIds(sentence.kana).every((id) => knownKanaIds.has(id));
}

/** Sentences of a mode made only of characters the learner has been taught (introduced). */
export function eligibleSentences(sentences: readonly Sentence[], knownKanaIds: ReadonlySet<string>, script: Script): Sentence[] {
  return sentences.filter((s) => s.script === script && isSentenceEligible(s, knownKanaIds));
}

/** Content checks for the sentence list. Returns error messages; empty means valid. */
export function validateSentences(sentences: readonly Sentence[]): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  const texts = new Set<string>();
  for (const s of sentences) {
    const prefix = s.script === 'hiragana' ? 'sh' : 'sk';
    if (!new RegExp(`^${prefix}-\\d{3}$`).test(s.id)) errors.push(`${s.id}: id should look like ${prefix}-001`);
    if (ids.has(s.id)) errors.push(`${s.id}: duplicate id`);
    ids.add(s.id);
    if (texts.has(s.kana)) errors.push(`${s.id}: duplicate sentence "${s.kana}"`);
    texts.add(s.kana);

    if (!/^\S+( \S+)*$/.test(s.kana)) errors.push(`${s.id}: words must be separated by single spaces`);
    const words = sentenceWords(s.kana);
    if (words.length < SENTENCES.minWords || words.length > SENTENCES.maxWords) {
      errors.push(`${s.id}: ${words.length} words (${SENTENCES.minWords}–${SENTENCES.maxWords} expected)`);
    }

    const hasKatakana = katakanaToHiragana(s.kana) !== s.kana;
    if (s.script === 'hiragana' && hasKatakana) errors.push(`${s.id}: a hiragana sentence contains katakana`);
    if (s.script === 'katakana' && !hasKatakana) errors.push(`${s.id}: a katakana-mode sentence needs a katakana word`);

    for (const w of words) {
      if (w.length > 1 && w.includes('を')) errors.push(`${s.id}: を must stand alone as the particle ("${w}")`);
    }
    try {
      sentenceKanaIds(s.kana);
      const expected = sentenceRomaji(s.kana);
      if (s.romaji !== expected) errors.push(`${s.id}: romaji "${s.romaji}" should be "${expected}"`);
    } catch (e) {
      errors.push(`${s.id}: ${(e as Error).message}`);
    }
    if (!s.meaning.trim()) errors.push(`${s.id}: missing meaning`);
    if (!s.kanji.trim()) errors.push(`${s.id}: missing kanji version`);
  }
  return errors;
}

export interface SentenceRoundInput {
  /** Already eligible sentences. */
  sentences: readonly Sentence[];
  introduced: readonly IntroducedRecord[];
  now: Date;
  rng: Rng;
  size?: number;
}

/** A round of sentences, preferring ones with recently introduced characters (as word practice). */
export function pickSentenceRound({ sentences, introduced, now, rng, size = SENTENCES.roundSize }: SentenceRoundInput): Sentence[] {
  return pickRecentWeighted(sentences, (s) => sentenceKanaIds(s.kana), introduced, now, rng, size);
}

// ---- Type it ----

export interface SentenceWordResult {
  /** The word's romaji. */
  expected: string;
  /** What was typed for it. */
  typed: string;
  /** Accepted with a one-letter typo (as for typed answers: 4+ letters). */
  typo: boolean;
}

export interface SentenceGrade {
  correct: boolean;
  /** Correct without typos. */
  exact: boolean;
  /** When correct: the answer split into the sentence's words. */
  words: SentenceWordResult[] | null;
  /** Wrong only because a particle was typed as it's spelled (ha/he/wo for は/へ/を). */
  particleSlip: boolean;
}

/** Lowercase, without spaces or punctuation; phone keyboards' curly apostrophes count as '. */
export function normalizeSentenceAnswer(answer: string): string {
  return answer
    .toLowerCase()
    .replace(/[‘’`´]/g, "'")
    .replace(/[\s.,!?。、？！]/g, '');
}

/**
 * Splits the typed answer (spaces ignored) into the expected words, allowing
 * each word the typed answers' one-letter typo leniency; fewest typos wins.
 * Null when no split matches.
 */
function matchWords(typed: string, expected: readonly string[]): SentenceWordResult[] | null {
  const n = expected.length;
  // best[k][i]: fewest typos matching the first k words to typed[0, i).
  const best = Array.from({ length: n + 1 }, () => new Array<number>(typed.length + 1).fill(Infinity));
  const from = Array.from({ length: n + 1 }, () => new Array<number>(typed.length + 1).fill(-1));
  best[0]![0] = 0;
  for (let k = 0; k < n; k++) {
    const word = expected[k]!;
    for (let i = 0; i <= typed.length; i++) {
      if (best[k]![i] === Infinity) continue;
      for (let len = Math.max(1, word.length - 1); len <= word.length + 1 && i + len <= typed.length; len++) {
        const { correct, exact } = rateTyped(typed.slice(i, i + len), word);
        if (!correct) continue;
        const cost = best[k]![i]! + (exact ? 0 : 1);
        if (cost < best[k + 1]![i + len]!) {
          best[k + 1]![i + len] = cost;
          from[k + 1]![i + len] = i;
        }
      }
    }
  }
  if (best[n]![typed.length] === Infinity) return null;
  const words: SentenceWordResult[] = [];
  for (let k = n, j = typed.length; k > 0; k--) {
    const i = from[k]![j]!;
    const part = typed.slice(i, j);
    words.unshift({ expected: expected[k - 1]!, typed: part, typo: part !== expected[k - 1] });
    j = i;
  }
  return words;
}

const typos = (words: readonly SentenceWordResult[] | null) => (words ? words.filter((w) => w.typo).length : Infinity);

/**
 * Type it: spacing doesn't matter, and each word gets the typed answers' typo
 * leniency. Particles must be wa/e/o; typing them as spelled is wrong, but
 * flagged so the UI can explain. That includes an answer that would only pass
 * by counting the spelled particle as a typo of the word next to it
 * ("namae wo" read as "namaew o").
 */
export function gradeSentence(answer: string, sentence: Pick<Sentence, 'kana' | 'romaji'>): SentenceGrade {
  const typed = normalizeSentenceAnswer(answer);
  if (typed === '') return { correct: false, exact: false, words: null, particleSlip: false };
  const expected = sentence.romaji.split(' ');
  const words = matchWords(typed, expected);

  const kanaWords = sentenceWords(sentence.kana);
  const spelled = expected.map((r, i) => PARTICLES[kanaWords[i]!]?.spelled ?? r);
  const asSpelled = spelled.some((r, i) => r !== expected[i]) ? matchWords(typed, spelled) : null;
  const particleSlip = typos(asSpelled) < typos(words);
  if (words && !particleSlip) return { correct: true, exact: typos(words) === 0, words, particleSlip: false };
  return { correct: false, exact: false, words: null, particleSlip };
}

// ---- Listen and pick ----

/** Word-level edit distance: how many words differ between two sentences. */
function wordDistance(a: readonly string[], b: readonly string[]): number {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = prev[j]!;
      prev[j] = Math.min(up + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = up;
    }
  }
  return prev[b.length]!;
}

/**
 * The target and up to n − 1 similar sentences from `pool` (readable ones),
 * shuffled: distractors are sampled from the SENTENCES.similarPool sentences
 * that share the most words with it. Fewer options when the pool is small.
 */
export function buildSentenceOptions(target: Sentence, pool: readonly Sentence[], rng: Rng, n: number = SENTENCES.options): Sentence[] {
  const words = sentenceWords(target.kana);
  const ranked = pool
    .filter((s) => s.id !== target.id && s.kana !== target.kana)
    .map((s) => {
      const other = sentenceWords(s.kana);
      return { s, distance: wordDistance(words, other), lengthGap: Math.abs(other.length - words.length) };
    })
    .sort((x, y) => x.distance - y.distance || x.lengthGap - y.lengthGap || x.s.id.localeCompare(y.s.id));
  const similar = ranked.slice(0, SENTENCES.similarPool).map((r) => r.s);
  const distractors = shuffle(rng, similar).slice(0, n - 1);
  return shuffle(rng, [target, ...distractors]);
}

/**
 * The first set (in course order) after which some sentence of the mode
 * becomes readable, for "Sentences unlock with …". Null if one is readable
 * already, or none would be by learning the mode's sets alone.
 */
export function firstSentenceSet(
  sentences: readonly Sentence[],
  knownKanaIds: ReadonlySet<string>,
  script: Script,
  sets: readonly KanaSet[],
): KanaSet | null {
  const ofScript = sentences.filter((s) => s.script === script);
  if (ofScript.some((s) => isSentenceEligible(s, knownKanaIds))) return null;
  const known = new Set(knownKanaIds);
  for (const set of sets) {
    for (const id of set.kanaIds) known.add(id);
    if (ofScript.some((s) => isSentenceEligible(s, known))) return set;
  }
  return null;
}

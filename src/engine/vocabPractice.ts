import { KANA_BY_CHAR, KANA_BY_ID, kanaForScript } from '../data/kana.ts';
import { VOCAB, VOCAB_PRACTICE } from './config.ts';
import { pickWeightedRound } from './pieces.ts';
import { type Relation, relatedKanaIds } from './relations.ts';
import { type Rng, shuffle } from './rng.ts';
import { splitKana } from './romaji.ts';
import { retrievability } from './scheduler.ts';
import { isSentenceEligible, sentenceWords } from './sentences.ts';
import type { Sentence, VocabPracticeForm } from '../types.ts';
import { type VocabOption, type VocabState, type VocabWord, VOCAB_SIDES, buildVocabOptions, cardId } from './vocab.ts';

// Vocabulary practice (a prototype): free rounds on the words already
// learned. Nothing here touches a card: practice never changes the schedule
// (the screen keeps only the words missed).
// A round is put together from the forms switched on: four kinds of single
// question, boards of pairs, words to build from kana tiles, and sentences
// with the word missing.

/** The single questions: pick the meaning, pick the word, hear it and pick the meaning, type the word. */
export type QuestionForm = 'meaning' | 'word' | 'listen' | 'type';
/** Everything a round can hold. */
export type PracticeForm = VocabPracticeForm;
export const PRACTICE_FORMS: readonly PracticeForm[] = ['meaning', 'word', 'listen', 'type', 'pairs', 'build', 'gap'];

export type PracticeStep =
  | { kind: 'question'; form: QuestionForm; wordId: string; comebacks: number }
  /** A board of words to match with their meanings. */
  | { kind: 'pairs'; wordIds: string[] }
  /** The meaning is shown and the word is put together from kana tiles. */
  | { kind: 'build'; wordId: string; comebacks: number }
  /** A sentence with the word missing, and its English: the word is picked among four. */
  | { kind: 'gap'; wordId: string; sentenceId: string; comebacks: number };

/** The learned words, of some lessons only if given. */
export function practicePool(words: readonly VocabWord[], state: VocabState, lessons?: ReadonlySet<number>): VocabWord[] {
  return words.filter((w) => state.learned[w.id] && (!lessons || lessons.has(w.lesson)));
}

/** Weak words come up more often: those all but forgotten, and those missed last time. */
export function practiceWeight(word: VocabWord, state: VocabState, missed: ReadonlySet<string>, now: Date): number {
  const recall = Math.min(
    ...VOCAB_SIDES.map((side) => {
      const card = state.cards[cardId(word.id, side)];
      return card ? retrievability(card.fsrs, now) : 1;
    }),
  );
  return 1 + VOCAB_PRACTICE.weakBonus * (1 - recall) + (missed.has(word.id) ? VOCAB_PRACTICE.missedBonus : 0);
}

export interface PracticeInput {
  /** The words to draw from (`practicePool`). */
  pool: readonly VocabWord[];
  state: VocabState;
  /** Words missed last time (`missedLast`). */
  missed: ReadonlySet<string>;
  /** The forms switched on; all of them if empty. */
  forms: readonly PracticeForm[];
  /** For the words that can be asked as a gap: the sentences to ask them in (`gapSentences`). Without it there are no gaps. */
  gaps?: ReadonlyMap<string, readonly string[]>;
  now: Date;
  rng: Rng;
}

/**
 * Boards of words to pair up: no two words on a board share a meaning or a
 * spelling, since either would make two pairs right. A board too small to be
 * worth it is left out.
 */
export function pairBoards(words: readonly VocabWord[], size: number = VOCAB_PRACTICE.pairSize, boards: number = VOCAB_PRACTICE.pairBoards): VocabWord[][] {
  const out: VocabWord[][] = Array.from({ length: boards }, () => []);
  for (const word of words) {
    const board = out.find((b) => b.length < size && !b.some((w) => w.id === word.id || w.meaning === word.meaning || w.kana === word.kana));
    board?.push(word);
  }
  return out.filter((b) => b.length >= VOCAB_PRACTICE.pairMin);
}

/**
 * A round of practice from the forms switched on. Pairs alone: a few boards.
 * Otherwise ten steps: the other forms in turn, with one board in the middle
 * if pairs are on. A gap needs a word that has a sentence: such words are
 * brought in for the gaps' turns, and turns left without one go to the other
 * forms (gaps alone: a shorter round). Empty when there are too few words.
 */
export function buildPracticeRound({ pool, state, missed, forms, gaps, now, rng }: PracticeInput): PracticeStep[] {
  if (pool.length === 0) return [];
  const canGap = (w: VocabWord) => (gaps?.get(w.id)?.length ?? 0) > 0;
  const on = (forms.length ? forms : PRACTICE_FORMS).filter((f) => f !== 'gap' || pool.some(canGap));
  const singles = on.filter((f) => f !== 'pairs');
  const weighted = pool.map((item) => ({ item, weight: practiceWeight(item, state, missed, now) }));
  const draw = (count: number) => pickWeightedRound(weighted, count, rng, (w) => w.id);
  /** Without repeats: at most the whole pool. */
  const drawDistinct = (count: number) => draw(Math.min(count, pool.length));
  const boardStep = (board: readonly VocabWord[]): PracticeStep => ({ kind: 'pairs', wordIds: board.map((w) => w.id) });

  if (singles.length === 0) return on.includes('pairs') ? pairBoards(drawDistinct(VOCAB_PRACTICE.pairSize * VOCAB_PRACTICE.pairBoards)).map(boardStep) : [];

  const [board] = on.includes('pairs') ? pairBoards(drawDistinct(VOCAB_PRACTICE.pairSize), VOCAB_PRACTICE.pairSize, 1) : [];
  const count = VOCAB_PRACTICE.roundSize - (board ? 1 : 0);
  // One form alone never asks a word twice; several may, in another form, once the words run out.
  const words = singles.length === 1 ? drawDistinct(count) : draw(count);
  // The forms in turn, in a shuffled order.
  const order = shuffle(rng, singles);
  const others = order.filter((f) => f !== 'gap');

  // The gaps' turns: as many as a form in turn gets. They go to words of the round that have a sentence;
  // where those are too few, words that have one take the place of words that don't.
  const turns = words.filter((_, i) => order[i % order.length] === 'gap').length;
  const gapAt = new Set<number>();
  const asGap = new Set<string>();
  for (const i of shuffle(rng, words.map((_, at) => at))) {
    if (gapAt.size >= turns) break;
    if (!canGap(words[i]!) || asGap.has(words[i]!.id)) continue;
    gapAt.add(i);
    asGap.add(words[i]!.id);
  }
  if (gapAt.size < turns) {
    const inRound = new Set(words.map((w) => w.id));
    const spare = weighted.filter((x) => canGap(x.item) && !inRound.has(x.item.id));
    const brought = pickWeightedRound(spare, Math.min(turns - gapAt.size, spare.length), rng, (w) => w.id);
    const free = shuffle(rng, words.map((_, at) => at)).filter((i) => !gapAt.has(i));
    for (const word of brought) {
      const i = free.shift()!;
      words[i] = word;
      gapAt.add(i);
    }
  }

  const steps: PracticeStep[] = [];
  let turn = 0;
  for (const [i, w] of words.entries()) {
    if (gapAt.has(i)) {
      const sentences = gaps!.get(w.id)!;
      steps.push({ kind: 'gap', wordId: w.id, sentenceId: sentences[Math.floor(rng() * sentences.length)]!, comebacks: 0 });
      continue;
    }
    // Gaps alone: a word without a sentence is left out.
    if (others.length === 0) continue;
    const form = others[turn++ % others.length]!;
    steps.push(form === 'build' ? { kind: 'build', wordId: w.id, comebacks: 0 } : { kind: 'question', form: form as QuestionForm, wordId: w.id, comebacks: 0 });
  }
  // The board sits in the middle of the round, as a change of pace.
  if (board && steps.length > 0) steps.splice(Math.ceil(steps.length / 2), 0, boardStep(board));
  return steps;
}

/** After a miss at `index`: the step comes back a few steps later, at most `maxComebacks` times (a pairs board doesn't). */
export function withPracticeComeback(steps: readonly PracticeStep[], index: number): PracticeStep[] {
  const step = steps[index];
  if (!step || step.kind === 'pairs' || step.comebacks >= VOCAB.maxComebacks) return [...steps];
  const at = Math.min(steps.length, index + 1 + VOCAB.comebackGap);
  return [...steps.slice(0, at), { ...step, comebacks: step.comebacks + 1 }, ...steps.slice(at)];
}

// ---- Pairs ----

export interface PairBoard {
  /** The words, top to bottom, and their meanings (by word id) in another order. */
  words: string[];
  meanings: string[];
}

export function pairBoard(wordIds: readonly string[], rng: Rng): PairBoard {
  const words = shuffle(rng, wordIds);
  let meanings = shuffle(rng, wordIds);
  // Not the same order on both sides, where there is another.
  if (words.length > 1 && meanings.every((id, i) => id === words[i])) meanings = [...meanings.slice(1), meanings[0]!];
  return { words, meanings };
}

// ---- Building a word ----

export interface BuildTile {
  id: number;
  /** One unit of a word, as it is split for romaji: a kana, a combination (きゃ), っ or ー. */
  text: string;
}

/** The units a word is built from. */
export function wordUnits(kana: string): string[] {
  return splitKana(kana).map((t) => t.text);
}

const CLOSE: readonly Relation[] = ['visual1', 'sound', 'dakuten', 'visual2'];

/** Kana easily taken for a unit: its look-alikes, sound-alikes and voiced siblings, in the same script. */
function alikes(unit: string): string[] {
  if (unit === 'っ') return ['つ'];
  if (unit === 'ッ') return ['ツ'];
  const kana = KANA_BY_CHAR.get(unit);
  if (!kana) return [];
  return CLOSE.flatMap((relation) => relatedKanaIds(kana.id, relation)).map((id) => KANA_BY_ID.get(id)!.char);
}

/**
 * The tiles a word is built from: its own units and a few wrong ones, mixed.
 * The wrong ones are kana easily taken for one of the word's, topped up with
 * other kana of its script; only kana the learner has met (`knownKanaIds`),
 * where there are enough of those.
 */
export function buildTiles(word: VocabWord, rng: Rng, knownKanaIds?: ReadonlySet<string>, extra: number = VOCAB_PRACTICE.extraTiles): BuildTile[] {
  const units = wordUnits(word.kana);
  const own = new Set(units);
  const met = (char: string) => !knownKanaIds || knownKanaIds.has(KANA_BY_CHAR.get(char)?.id ?? '');
  const close = shuffle(rng, [...new Set(units.flatMap(alikes))].filter((c) => !own.has(c)));
  const script = /[ァ-ヺー]/.test(word.kana) && !/[ぁ-ゖ]/.test(word.kana) ? 'katakana' : 'hiragana';
  const others = shuffle(rng, kanaForScript(script).filter((k) => k.kind === 'base').map((k) => k.char)).filter((c) => !own.has(c) && !close.includes(c));
  const ranked = [...close, ...others];
  // Kana already met first; the rest only fill up what is missing.
  const wrong = [...ranked.filter(met), ...ranked.filter((c) => !met(c))].slice(0, extra);
  return shuffle(rng, [...units, ...wrong]).map((text, id) => ({ id, text }));
}

export interface BuildGrade {
  correct: boolean;
  /** Per slot: whether the tile put there is the right one. */
  slots: boolean[];
}

/** Grades the tiles placed, in order. Tiles that read the same are the same. */
export function gradeBuild(word: VocabWord, placed: readonly string[]): BuildGrade {
  const units = wordUnits(word.kana);
  const slots = units.map((unit, i) => placed[i] === unit);
  return { correct: placed.length === units.length && slots.every(Boolean), slots };
}

// ---- A sentence with the word missing ----

/**
 * Whether a sentence can ask for a word: the word stands in it as a word of
 * its own, and in the sense meant. あめ is candy in the list (飴) and rain in
 * あめ が ふって います (雨が…): a word that has a written form must be found
 * in the written sentence, in that form or in kana. A word listed in kana
 * only can't be checked this way (the sentence may write 誰 for だれ).
 */
export function fitsSentence(word: VocabWord, sentence: Pick<Sentence, 'kana' | 'kanji'>): boolean {
  if (!sentenceWords(sentence.kana).includes(word.kana)) return false;
  return word.written === undefined || sentence.kanji.includes(word.written) || sentence.kanji.includes(word.kana);
}

/** For each word that can be asked as a gap: the ids of the sentences it can be asked in, among those the learner can read. */
export function gapSentences(words: readonly VocabWord[], sentences: readonly Sentence[], knownKanaIds: ReadonlySet<string>): Map<string, string[]> {
  const readable = sentences.filter((s) => isSentenceEligible(s, knownKanaIds));
  const out = new Map<string, string[]>();
  for (const word of words) {
    const ids = readable.filter((s) => fitsSentence(word, s)).map((s) => s.id);
    if (ids.length) out.set(word.id, ids);
  }
  return out;
}

export interface GapPart {
  text: string;
  /** The word asked for stands here. */
  gap: boolean;
}

/** The sentence's words in order, the word asked for marked. */
export function gapParts(sentence: Pick<Sentence, 'kana'>, word: VocabWord): GapPart[] {
  return sentenceWords(sentence.kana).map((text) => ({ text, gap: text === word.kana }));
}

/**
 * Four words for a gap, as for "which word is it": wrong ones from `pool`,
 * the same lesson and kind of word first, and none that stands elsewhere in
 * the sentence.
 */
export function buildGapOptions(word: VocabWord, sentence: Pick<Sentence, 'kana'>, pool: readonly VocabWord[], rng: Rng): VocabOption[] {
  const inSentence = new Set(sentenceWords(sentence.kana));
  return buildVocabOptions(word, 'produce', pool.filter((w) => w.id === word.id || !inSentence.has(w.kana)), rng);
}

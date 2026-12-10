import type { VerbGroup } from './verbGroups.ts';
import type { Rating, SerializedFsrsCard, VocabCardRecord, VocabMissRecord, VocabReviewRecord, VocabSide } from '../types.ts';
import { VOCAB } from './config.ts';
import { normalizeTypedAnswer, rateTyped } from './rating.ts';
import { type Rng, shuffle } from './rng.ts';
import { splitKana } from './romaji.ts';
import { RATING, isDue, newFsrsCard, retrievability, reviewFsrsCard } from './scheduler.ts';
import { startOfLocalDay } from './time.ts';
import { requiredKanaIds } from './words.ts';

// Vocabulary: what the words mean. A word has two cards, one
// per direction; both are made when the word is learned and then reviewed on
// the kana cards' schedule.

export interface VocabWord {
  id: string;
  kana: string;
  romaji: string;
  meaning: string;
  /** As it is usually written, if not in kana. */
  written?: string;
  /** The course lesson it belongs to (1–18). */
  lesson: number;
  /** For a verb (always in its dictionary form): its group, which decides how its other forms are made. */
  group?: VerbGroup;
}

export type { VocabSide };
export const VOCAB_SIDES: readonly VocabSide[] = ['understand', 'produce'];

export interface VocabCard {
  wordId: string;
  side: VocabSide;
  fsrs: SerializedFsrsCard;
}

export interface VocabState {
  /** By `cardId`. */
  cards: Record<string, VocabCard>;
  /** When each word was learned (ISO), by word id. */
  learned: Record<string, string>;
}

export const EMPTY_VOCAB: VocabState = { cards: {}, learned: {} };

export const cardId = (wordId: string, side: VocabSide): string => `${wordId}:${side}`;

/** Every kana of the word has been introduced, in whichever script. */
export function isReadable(word: VocabWord, knownKanaIds: ReadonlySet<string>): boolean {
  return requiredKanaIds(word.kana).every((id) => knownKanaIds.has(id));
}

/** The next words to learn: in course order, those that can be read and aren't learned yet. */
export function nextWords(words: readonly VocabWord[], state: VocabState, knownKanaIds: ReadonlySet<string>, count: number = VOCAB.batchSize): VocabWord[] {
  return words.filter((w) => !state.learned[w.id] && isReadable(w, knownKanaIds)).slice(0, count);
}

/** Words learned on the local day of `now`. */
export function learnedToday(state: VocabState, now: Date): number {
  const start = startOfLocalDay(now).getTime();
  return Object.values(state.learned).filter((at) => new Date(at).getTime() >= start).length;
}

/** Learns a word: both its cards exist from now on, new and due at once. */
export function learnWord(state: VocabState, wordId: string, now: Date): VocabState {
  if (state.learned[wordId]) return state;
  const cards = { ...state.cards };
  for (const side of VOCAB_SIDES) cards[cardId(wordId, side)] = { wordId, side, fsrs: newFsrsCard(now) };
  return { cards, learned: { ...state.learned, [wordId]: now.toISOString() } };
}

/** Multiple choice is never Easy: wrong is Again, right is Good, or Hard when slow. */
export function rateVocab(side: VocabSide, correct: boolean, responseMs: number): Rating {
  if (!correct) return RATING.Again;
  return responseMs <= VOCAB.slowMs[side] ? RATING.Good : RATING.Hard;
}

/** Applies a graded answer to its card. */
export function reviewVocab(state: VocabState, wordId: string, side: VocabSide, rating: Rating, now: Date): VocabState {
  const id = cardId(wordId, side);
  const card = state.cards[id];
  if (!card) return state;
  return { ...state, cards: { ...state.cards, [id]: { ...card, fsrs: reviewFsrsCard(card.fsrs, rating, now) } } };
}

/** How many cards are due. */
export function dueCount(state: VocabState, now: Date): number {
  return Object.values(state.cards).filter((c) => isDue(c.fsrs, now)).length;
}

/** When the next card comes due, or null without cards. */
export function nextDue(state: VocabState): Date | null {
  const times = Object.values(state.cards).map((c) => new Date(c.fsrs.due).getTime());
  return times.length ? new Date(Math.min(...times)) : null;
}

/**
 * A words test: the due cards, the most forgotten first, at most `testSize`.
 * A word's two cards are kept apart where there is something to put between.
 */
export function buildVocabTest(state: VocabState, now: Date, size: number = VOCAB.testSize): VocabCard[] {
  const due = Object.values(state.cards)
    .filter((c) => isDue(c.fsrs, now))
    .sort((a, b) => retrievability(a.fsrs, now) - retrievability(b.fsrs, now) || cardId(a.wordId, a.side).localeCompare(cardId(b.wordId, b.side)))
    .slice(0, size);
  return spreadWords(due);
}

/** Reorders so the same word doesn't come twice within three cards, where avoidable. */
export function spreadWords<T extends { wordId: string }>(cards: readonly T[]): T[] {
  const left = [...cards];
  const out: T[] = [];
  while (left.length) {
    const recent = out.slice(-2).map((c) => c.wordId);
    let i = left.findIndex((c) => !recent.includes(c.wordId));
    if (i < 0) i = left.findIndex((c) => c.wordId !== out.at(-1)?.wordId);
    out.push(...left.splice(Math.max(i, 0), 1));
  }
  return out;
}

/** A word is solid once both its cards are in review with `solidDays` of stability, as a kana card is learned. */
export function isWordKnown(state: VocabState, wordId: string): boolean {
  return VOCAB_SIDES.every((side) => {
    const card = state.cards[cardId(wordId, side)];
    return card?.fsrs.state === 'Review' && card.fsrs.stability >= VOCAB.solidDays;
  });
}

export interface VocabOption {
  wordId: string;
  label: string;
  correct: boolean;
}

const isVerb = (w: VocabWord) => w.meaning.startsWith('to ');

/**
 * Four choices for a word. `understand`: meanings; `produce`: words in kana.
 * Wrong ones come from `pool` (for `produce`, words the learner has met), the
 * same lesson and kind of word first, never one that is also right (same
 * meaning or same spelling).
 */
export function buildVocabOptions(word: VocabWord, side: VocabSide, pool: readonly VocabWord[], rng: Rng, count = 4): VocabOption[] {
  const label = (w: VocabWord) => (side === 'understand' ? w.meaning : w.kana);
  const taken = new Set([label(word)]);
  const candidates = shuffle(rng, pool.filter((w) => w.id !== word.id && w.kana !== word.kana && w.meaning !== word.meaning));
  const closeness = (w: VocabWord) => (isVerb(w) === isVerb(word) ? 2 : 0) + (w.lesson === word.lesson ? 2 : Math.abs(w.lesson - word.lesson) === 1 ? 1 : 0);
  const ranked = [...candidates].sort((a, b) => closeness(b) - closeness(a));
  const wrong: VocabWord[] = [];
  // Two close ones, the rest from anywhere, so the right answer isn't the odd one out of a lesson.
  for (const list of [ranked.slice(0, 6), candidates]) {
    for (const w of shuffle(rng, list)) {
      if (wrong.length >= (list === candidates ? count - 1 : 2)) break;
      if (taken.has(label(w))) continue;
      taken.add(label(w));
      wrong.push(w);
    }
  }
  const options = [{ wordId: word.id, label: label(word), correct: true }, ...wrong.map((w) => ({ wordId: w.id, label: label(w), correct: false }))];
  return shuffle(rng, options);
}

/** Progress of a list of words: learned (met) and known (both cards solid). */
export function vocabProgress(words: readonly VocabWord[], state: VocabState): { total: number; learned: number; known: number } {
  return {
    total: words.length,
    learned: words.filter((w) => state.learned[w.id]).length,
    known: words.filter((w) => isWordKnown(state, w.id)).length,
  };
}

// ---- Stored cards ----

/** The state the stored cards describe; a word was learned when its cards were made. */
export function vocabStateFrom(records: readonly VocabCardRecord[]): VocabState {
  const cards: Record<string, VocabCard> = {};
  const learned: Record<string, string> = {};
  for (const r of records) {
    cards[r.id] = { wordId: r.wordId, side: r.side, fsrs: r.fsrs };
    if (!learned[r.wordId] || r.createdAt < learned[r.wordId]!) learned[r.wordId] = r.createdAt;
  }
  return { cards, learned };
}

/** The cards that are new or different in `after`, as records to store. */
export function changedCards(before: VocabState, after: VocabState): Omit<VocabCardRecord, 'updatedAt' | 'deletedAt'>[] {
  return Object.entries(after.cards)
    .filter(([id, card]) => before.cards[id] !== card)
    .map(([id, card]) => ({ id, wordId: card.wordId, side: card.side, fsrs: card.fsrs, createdAt: after.learned[card.wordId]! }));
}

// ---- Building and typing the word ----

/** How a card is asked in the test. `pick`: among four. `build`: put together from kana tiles. `type`: typed in romaji. */
export type TestForm = 'pick' | 'build' | 'type';

/**
 * "Which word is it" gets harder as its card gets stronger: picked while the
 * card is new or being (re)learned, built from kana tiles once it is in
 * review, typed once it has `typeFromDays` of stability. A meaning is always
 * picked.
 */
export function testForm(card: VocabCard | undefined): TestForm {
  if (card?.side !== 'produce' || card.fsrs.state !== 'Review') return 'pick';
  return card.fsrs.stability >= VOCAB.typeFromDays ? 'type' : 'build';
}

/** "Which word is it" is typed once the card is in review with `typeFromDays` of stability. */
export function isTyped(card: VocabCard | undefined): boolean {
  return testForm(card) === 'type';
}

/** A built word: wrong is Again, right is Good, or Hard when slow for a word of its length. */
export function rateBuild(word: Pick<VocabWord, 'kana'>, correct: boolean, responseMs: number): Rating {
  if (!correct) return RATING.Again;
  const limit = VOCAB.buildSlowMs.base + VOCAB.buildSlowMs.perTile * splitKana(word.kana).length;
  return responseMs <= limit ? RATING.Good : RATING.Hard;
}

export interface TypedWordResult {
  rating: Rating;
  correct: boolean;
  /** False for an accepted typo (as for typed kana and words). */
  exact: boolean;
  /** Another word with the same meaning was typed (だいどころ for キッチン): right, and said so. */
  other?: VocabWord;
}

/** Grades a word typed in romaji for its meaning. Any word of the list with that meaning is right. */
export function gradeTypedWord(word: VocabWord, answer: string, words: readonly VocabWord[]): TypedWordResult {
  const result = rateTyped(answer, word.romaji);
  if (result.correct) return result;
  const typed = normalizeTypedAnswer(answer);
  const other = words.find((w) => w.id !== word.id && w.meaning === word.meaning && w.romaji === typed);
  return other ? { rating: RATING.Good, correct: true, exact: true, other } : result;
}

// ---- Stats ----

export interface VocabStats {
  total: number;
  learned: number;
  solid: number;
  /** Graded answers in the last `days` days, and the share that were right (null without any). */
  reviews: number;
  accuracy: number | null;
}

export function vocabStats(words: readonly VocabWord[], state: VocabState, reviews: readonly Pick<VocabReviewRecord, 'correct' | 'reviewedAt'>[], now: Date, days: number): VocabStats {
  const since = startOfLocalDay(now).getTime() - (days - 1) * 24 * 60 * 60 * 1000;
  const recent = reviews.filter((r) => new Date(r.reviewedAt).getTime() >= since);
  const progress = vocabProgress(words, state);
  return {
    total: progress.total,
    learned: progress.learned,
    solid: progress.known,
    reviews: recent.length,
    accuracy: recent.length ? recent.filter((r) => r.correct).length / recent.length : null,
  };
}

// ---- The word list on the Vocabulary tab ----

/** solid / learning: learned. new: can be learned now. locked: some of its kana haven't been introduced. */
export type WordStatus = 'solid' | 'learning' | 'new' | 'locked';

export function wordStatus(word: VocabWord, state: VocabState, knownKanaIds: ReadonlySet<string>): WordStatus {
  if (isWordKnown(state, word.id)) return 'solid';
  if (state.learned[word.id]) return 'learning';
  return isReadable(word, knownKanaIds) ? 'new' : 'locked';
}

/** When a learned word is next asked: the earlier of its two cards. */
export function wordDue(state: VocabState, wordId: string): Date | null {
  const due = VOCAB_SIDES.flatMap((side) => {
    const card = state.cards[cardId(wordId, side)];
    return card ? [new Date(card.fsrs.due).getTime()] : [];
  });
  return due.length ? new Date(Math.min(...due)) : null;
}

/** The words whose latest graded answer, on either card, was wrong. */
export function missedLast(reviews: readonly Pick<VocabReviewRecord, 'cardId' | 'wordId' | 'correct' | 'reviewedAt'>[]): Set<string> {
  const latest = new Map<string, { wordId: string; correct: boolean; reviewedAt: string }>();
  for (const r of reviews) {
    const seen = latest.get(r.cardId);
    if (!seen || r.reviewedAt >= seen.reviewedAt) latest.set(r.cardId, r);
  }
  return new Set([...latest.values()].filter((r) => !r.correct).map((r) => r.wordId));
}

/**
 * The words to mark as missed: those whose latest graded answer was wrong, and
 * those missed in practice and not answered right in a test since. (A right
 * answer in a later practice round removes the practice miss itself.)
 */
export function missedWords(
  reviews: readonly Pick<VocabReviewRecord, 'cardId' | 'wordId' | 'correct' | 'reviewedAt'>[],
  misses: readonly Pick<VocabMissRecord, 'wordId' | 'at'>[],
): Set<string> {
  const lastRight = new Map<string, string>();
  for (const r of reviews) if (r.correct && r.reviewedAt > (lastRight.get(r.wordId) ?? '')) lastRight.set(r.wordId, r.reviewedAt);
  const missed = missedLast(reviews);
  for (const m of misses) if (m.at > (lastRight.get(m.wordId) ?? '')) missed.add(m.wordId);
  return missed;
}

/** The learned words: those missed last time first, then the most recently learned. */
export function learnedWords(words: readonly VocabWord[], state: VocabState, missed: ReadonlySet<string>): VocabWord[] {
  return words
    .filter((w) => state.learned[w.id])
    .map((word, index) => ({ word, index }))
    .sort(
      (a, b) =>
        Number(missed.has(b.word.id)) - Number(missed.has(a.word.id)) ||
        state.learned[b.word.id]!.localeCompare(state.learned[a.word.id]!) ||
        a.index - b.index,
    )
    .map((x) => x.word);
}

/**
 * Looks a word up by its meaning, romaji, kana or written form. Best matches
 * first: the whole word, then its beginning, then (not for meanings) anywhere
 * in it; ties keep the course's order.
 */
export function searchWords(words: readonly VocabWord[], query: string): VocabWord[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const rank = (w: VocabWord): number => {
    const meaning = w.meaning.toLowerCase();
    const meaningWords = meaning.split(/[^a-z']+/).filter((part) => part && part !== 'to');
    if (meaning === q || meaningWords.includes(q) || w.romaji === q || w.kana === q || w.written === q) return 0;
    // In a meaning only the beginning of a word counts ("eat" is not in "weather").
    if (` ${meaning}`.includes(` ${q}`) || meaningWords.some((part) => part.startsWith(q)) || w.romaji.startsWith(q) || w.kana.startsWith(q) || w.written?.startsWith(q)) return 1;
    if (w.romaji.includes(q) || w.kana.includes(q) || w.written?.includes(q)) return 2;
    return 3;
  };
  return words
    .map((word, index) => ({ word, index, rank: rank(word) }))
    .filter((x) => x.rank < 3)
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((x) => x.word);
}

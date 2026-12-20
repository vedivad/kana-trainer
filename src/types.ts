export type Script = 'hiragana' | 'katakana';

export type Mode = 'recognition' | 'recall' | 'listening' | 'typed' | 'writing';

export type KanaKind = 'base' | 'voiced' | 'combo' | 'extended';

/** Static content from src/data; not stored in the DB. */
export interface Kana {
  id: string; // 'h-ka', 'k-kya', ...
  char: string;
  romaji: string;
  script: Script;
  setId: string; // 'h-ka-row'
  kind: KanaKind;
}

export interface KanaSet {
  id: string; // 'h-ka-row'
  script: Script;
  order: number; // 1-based learning order within the script
  name: string; // 'ka-row', 'combos I', ...
  kind: KanaKind;
  kanaIds: readonly string[];
}

export interface Word {
  id: string;
  kana: string; // as it would be typed in kana
  romaji: string; // MUST equal wordRomaji(kana): toRomaji(kana), apart from こんにちは and こんばんは
  meaning: string; // short English gloss
  kanji?: string; // shown after answering, if the word is usually written in kanji
  script: Script;
  category: string;
}

/** A reading sentence (§10, Phase 10). */
export interface Sentence {
  id: string; // 'sh-001' (hiragana) / 'sk-001' (katakana mode, with loanwords); also the audio file name
  kana: string; // words separated by single spaces
  romaji: string; // MUST equal sentenceRomaji(kana): each word's toRomaji, standalone は/へ/を as wa/e/o
  meaning: string; // English translation
  kanji: string; // the sentence as it's usually written, shown after answering
  script: Script; // the mode it belongs to; katakana sentences mix in hiragana
}

// ---- Persisted records (CLAUDE.md §4). Defined here so the pure engine can
// use them without importing src/db. Every record carries updatedAt and an
// optional deletedAt (soft delete) for future sync. IntroducedRecord and
// SetUnlockRecord are keyed by kanaId / setId. ----

export type Rating = 1 | 2 | 3 | 4; // Again | Hard | Good | Easy

export type CardState = 'New' | 'Learning' | 'Review' | 'Relearning';

/** ts-fsrs card state with dates as ISO strings. */
export interface SerializedFsrsCard {
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: CardState;
  last_review?: string;
}

export interface CardRecord {
  id: string; // `${kanaId}:${mode}` (deterministic)
  kanaId: string;
  mode: Mode;
  fsrs: SerializedFsrsCard;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export interface ReviewLogRecord {
  id: string;
  cardId: string;
  rating: Rating;
  correct: boolean;
  responseMs: number;
  answer: string; // what the user chose/typed
  reviewedAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export interface ConfusionRecord {
  id: string;
  targetKanaId: string;
  chosenKanaId: string;
  mode: Mode;
  at: string;
  updatedAt: string;
  deletedAt?: string;
}

export interface IntroducedRecord {
  kanaId: string;
  at: string;
  /** Introduced by a placement check (already known), not taught by Learn; doesn't count towards the day's pace. */
  placed?: boolean;
  updatedAt: string;
  deletedAt?: string;
}

export interface SetUnlockRecord {
  setId: string;
  at: string;
  manual: boolean;
  updatedAt: string;
  deletedAt?: string;
}

export interface WordAttemptRecord {
  id: string;
  wordId: string;
  correct: boolean;
  answer: string;
  at: string;
  updatedAt: string;
  deletedAt?: string;
}

/** Sentence reading: type the romaji, or hear it and pick the sentence. */
export type SentenceMode = 'type' | 'listen';

export interface SentenceAttemptRecord {
  id: string;
  sentenceId: string;
  mode: SentenceMode;
  correct: boolean;
  /** What was typed (normalized), or the id of the sentence picked. */
  answer: string;
  at: string;
  updatedAt: string;
  deletedAt?: string;
}

/** Counting: type the number shown in romaji, or type the digits of a spoken number. */
export type NumberMode = 'type' | 'hear';

export interface NumberAttemptRecord {
  id: string;
  /** The number asked. */
  number: number;
  /** The level it was asked at (engine/numbers.ts `NumberLevel`). */
  level: string;
  mode: NumberMode;
  correct: boolean;
  /** What was typed: the romaji (normalized), or the digits. */
  answer: string;
  /** Keys of the pieces asked and of those answered wrong, for weak spots. */
  keys: string[];
  missed: string[];
  at: string;
  updatedAt: string;
  deletedAt?: string;
}

/** Verb forms: change a verb into the form asked for, or type the form a sentence needs. */
/** 'group': the verb's group is picked, not a form typed. */
/** 'ending': the て-form's ending picked for a verb (engine/verbTe.ts). */
/** 'casual' and 'pick': a plain form typed from its polite twin, or picked among three (engine/verbPlain.ts). */
export type VerbMode = 'change' | 'sentence' | 'group' | 'ending' | 'casual' | 'pick';

export interface VerbAttemptRecord {
  id: string;
  /** The verb's id (data/verbs.ts): the romaji of its ます form. */
  verb: string;
  /** The form asked for (engine/verbs.ts `VerbForm`); 'group' where the group itself was asked; 'te' for the て-form; 'plain-nai' and the like for a plain form (engine/verbPlain.ts `PlainForm`). */
  form: string;
  /** The level it was asked at (engine/verbs.ts `VerbLevel`, engine/verbTe.ts `TeLevel`, engine/verbPlain.ts `PlainLevel`). */
  level: string;
  mode: VerbMode;
  correct: boolean;
  /** What was typed (normalized). */
  answer: string;
  /** Keys of the form and cue words asked and of those answered wrong, for weak spots. */
  keys: string[];
  missed: string[];
  at: string;
  updatedAt: string;
  deletedAt?: string;
}

/** Counters: type how many things a picture shows, or pick the picture for a spoken count. */
export type CounterMode = 'type' | 'pick';

export interface CounterAttemptRecord {
  id: string;
  /** The count asked, as `countKey` writes it: counter and number ("hon3"). */
  count: string;
  /** The level it was asked at (engine/counters.ts `CounterLevel`). */
  level: string;
  mode: CounterMode;
  correct: boolean;
  /** What was typed (normalized), or the count picked as `countKey`. */
  answer: string;
  /** Keys of the pieces asked and of those answered wrong, for weak spots. */
  keys: string[];
  missed: string[];
  at: string;
  updatedAt: string;
  deletedAt?: string;
}

/** Dates: type the date a calendar page shows, or find a spoken date on the calendar. */
export type DateMode = 'type' | 'find';

export interface DateAttemptRecord {
  id: string;
  /** The date asked, as `dateKey` writes it: month/day/weekday, parts not asked left empty ("4/14/", "//2"). */
  date: string;
  /** The level it was asked at (engine/dates.ts `DateLevel`). */
  level: string;
  mode: DateMode;
  correct: boolean;
  /** What was typed (normalized), or the date picked as `dateKey`. */
  answer: string;
  /** Keys of the pieces asked and of those answered wrong, for weak spots. */
  keys: string[];
  missed: string[];
  at: string;
  updatedAt: string;
  deletedAt?: string;
}

/** Telling the time: type the time a clock shows, or pick the clock for a spoken time. */
export type TimeMode = 'type' | 'pick';

export interface TimeAttemptRecord {
  id: string;
  /** The time asked, as `timeKey` writes it: "4:15", "4:15pm". */
  time: string;
  /** The level it was asked at (engine/clock.ts `TimeLevel`). */
  level: string;
  mode: TimeMode;
  correct: boolean;
  /** What was typed (normalized), or the time of the clock picked. */
  answer: string;
  /** Keys of the pieces asked and of those answered wrong, for weak spots. */
  keys: string[];
  missed: string[];
  at: string;
  updatedAt: string;
  deletedAt?: string;
}

/** One game of falling kana (stretch goal), for the best score. */
export interface GameRunRecord {
  id: string;
  script: Script;
  score: number;
  level: number;
  /** Items cleared and items that landed. */
  cleared: number;
  missed: number;
  seconds: number;
  /** When the game ended. */
  at: string;
  updatedAt: string;
  deletedAt?: string;
}

export type Theme = 'system' | 'light' | 'dark';

export interface Settings {
  newSetsPerDay: number;
  /** Vocabulary: a suggested number of new words a day, not a limit. */
  newWordsPerDay: number;
  maxReviewsPerDay: number;
  theme: Theme;
  audioEnabled: boolean;
  autoplayAudio: boolean;
  /** Short sounds for right and wrong answers and in the game; independent of audioEnabled (the voice). */
  soundEffects: boolean;
  /** The Home mode: each script is its own course with its own Test, Learn and Practice. */
  activeScript: Script;
  /** Question types in Practice (free training, so any type works for any introduced character). */
  practiceModes: Mode[];
}

/** One stroke of a glyph (public/strokes/<kanaId>.json, built from KanjiVG). */
export interface Stroke {
  /** SVG path data in KanjiVG's 109×109 box, for drawing and animation. */
  d: string;
  /** The centerline resampled to evenly spaced points, normalized to 0..1 (y down). */
  points: [number, number][];
  /** Length in the 109×109 box (paces the animation). */
  length: number;
}

/** A single character's strokes in order. */
export interface Glyph {
  char: string;
  strokes: Stroke[];
}

/** Stroke data for a kana: one glyph, or two for combos and extended katakana (き + small ゃ). */
export interface KanaStrokes {
  kanaId: string;
  glyphs: Glyph[];
}

/** Adjective forms: change an adjective into the form asked for, or type the form a sentence needs. */
export interface AdjectiveAttemptRecord {
  id: string;
  /** The adjective's id (data/adjectives.ts): the romaji of its dictionary form. */
  adjective: string;
  /** The form asked for (engine/adjectives.ts `AdjectiveForm`). */
  form: string;
  /** The level it was asked at (engine/adjectives.ts `AdjectiveLevel`). */
  level: string;
  mode: VerbMode;
  correct: boolean;
  /** What was typed (normalized). */
  answer: string;
  /** Keys of the form and cue words asked and of those answered wrong, for weak spots. */
  keys: string[];
  missed: string[];
  at: string;
  updatedAt: string;
  deletedAt?: string;
}

/** Particles: a sentence whose particles were all picked. */
export interface ParticleAttemptRecord {
  id: string;
  /** The sentence as solved (engine/particles.ts `ParticleSentence.id`). */
  sentence: string;
  /** The level it was asked at (engine/particles.ts `ParticleLevel`). */
  level: string;
  /** Every gap right. */
  correct: boolean;
  /** The particles picked, in order, separated by spaces: "–" for none, "?" for a gap given up on. */
  answer: string;
  /** The jobs of the gaps (engine/particles.ts `Job`) and of those picked wrong, for weak spots. */
  keys: string[];
  missed: string[];
  at: string;
  updatedAt: string;
  deletedAt?: string;
}

// ---- Vocabulary (engine/vocab.ts) ----

/** understand: the word → its meaning. produce: the meaning → the word. */
export type VocabSide = 'understand' | 'produce';

/** One card per word and direction; both are made when the word is learned. */
export interface VocabCardRecord {
  id: string; // `${wordId}:${side}`
  wordId: string;
  side: VocabSide;
  fsrs: SerializedFsrsCard;
  /** When the word was learned. */
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

/** What a vocabulary practice round can ask. */
export type VocabPracticeForm = 'meaning' | 'word' | 'listen' | 'type' | 'pairs' | 'build' | 'gap';

/**
 * A word missed in vocabulary practice. Practice grades nothing, but a miss
 * is kept, as kana practice keeps its confusions: the word is marked and
 * practised more until it is answered right again (then soft-deleted).
 */
export interface VocabMissRecord {
  id: string;
  wordId: string;
  form: VocabPracticeForm;
  /** What was picked, typed or built ('' for "I don't know"). */
  answer: string;
  at: string;
  updatedAt: string;
  deletedAt?: string;
}

/** A graded answer to a vocabulary card. */
export interface VocabReviewRecord {
  id: string;
  cardId: string;
  wordId: string;
  side: VocabSide;
  rating: Rating;
  correct: boolean;
  responseMs: number;
  /** What was picked or typed ('' for "I don't know"). */
  answer: string;
  reviewedAt: string;
  updatedAt: string;
  deletedAt?: string;
}

/** Where a grammar lesson was left: the furthest screen reached, and how its questions went (by beat index). */
export interface LessonPlace {
  screen: number;
  outcomes: Record<number, { correct: boolean; answer: string; missed: number[] }>;
}

/**
 * What a learner has done with a point of the grammar course: its lesson read
 * (or, in the first course, Read and Try), its guided questions gone through
 * and whether that went well (a good go is kept), and where its lesson was
 * left. How practice went is read from the drills' logs. One per point.
 */
export interface GrammarProgressRecord {
  pointId: string;
  read: boolean;
  tried: boolean;
  triedWell: boolean;
  /** Null when the lesson isn't part of the way through. */
  place: LessonPlace | null;
  updatedAt: string;
  deletedAt?: string;
}

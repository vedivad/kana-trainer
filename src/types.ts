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
  romaji: string; // MUST equal toRomaji(kana)
  meaning: string; // short English gloss
  kanji?: string; // shown after answering, if the word is usually written in kanji
  script: Script;
  category: string;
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

export type Theme = 'system' | 'light' | 'dark';

export interface Settings {
  newSetsPerDay: number;
  maxReviewsPerDay: number;
  theme: Theme;
  audioEnabled: boolean;
  autoplayAudio: boolean;
  katakanaUnlockedManually: boolean;
  /** The Home mode: each script is its own course with its own Test, Learn and Practice. */
  activeScript: Script;
}

import type { Mode, Settings } from '../types.ts';

// All tunable thresholds for scheduling, rating, mastery and sessions
// (CLAUDE.md §5) live here.

export const FSRS_PARAMS = {
  request_retention: 0.9,
  enable_fuzz: true,
  enable_short_term: true,
  learning_steps: ['1m', '10m'],
  relearning_steps: ['10m'],
} as const;

/** Multiple-choice answers at or under this many ms rate Good; slower rate Hard. */
export const MC_FAST_THRESHOLD_MS: Record<Extract<Mode, 'recognition' | 'recall' | 'listening'>, number> = {
  recognition: 3000,
  listening: 3500,
  recall: 4000,
};

/**
 * A typed answer one edit away from the expected romaji counts as a typo
 * (Hard, correct) only if the expected answer has at least this many letters.
 * Every single-kana romaji is shorter, so kana cards never get typo leniency.
 */
export const TYPED_TYPO_MIN_LENGTH = 4;

/** Stability (days) a card needs before the next mode's card is created (§5.2). */
export const MODE_UNLOCK_STABILITY_DAYS = {
  recall: 1, // of the recognition card
  typed: 3, // of the recognition card
  writing: 3, // of the recall card
} as const;

/** Distractor selection weights (§6.2). */
export const DISTRACTOR_WEIGHTS = {
  visual1: 3,
  visual2: 2,
  sound: 2,
  dakuten: 2,
  /** Not specified in §6.2; cross-script look-alikes are as close as visual tier 1. */
  cross: 3,
  /** Listening uses visual tier 1 at this fraction of its weight. */
  listeningVisual1Factor: 0.5,
  /** Personal confusions: +1 each (either direction), capped, halving every 30 days. */
  personalPerConfusion: 1,
  personalCap: 5,
  personalHalfLifeDays: 30,
} as const;

/** Close-slot count by target card state (§6.2): Review gets 2, new/learning/relearning get 1. */
export const CLOSE_SLOTS = { review: 2, other: 1 } as const;

/** §5.4 */
export const LEARNED_STABILITY_DAYS = 3;
export const MASTERED_STABILITY_DAYS = 14;

/** §5.5 */
export const SESSION = {
  /** Same-character items should be at least this many positions apart when avoidable. */
  softSameCharDistance: 4,
  /** Same-character items must never be adjacent when avoidable. */
  hardSameCharDistance: 2,
  /** A requeued card is re-inserted after this many other items. */
  requeueMinGap: 3,
  requeueMaxGap: 5,
  /** A wrongly answered card comes back in the same session at most this many times. */
  maxRequeuesPerCard: 2,
} as const;

/** Practice sessions (don't affect scheduling). */
export const PRACTICE = {
  size: 20,
  /** Every card keeps some chance of coming up. */
  baseWeight: 0.2,
  /** Weight per unit of forgetting (1 − retrievability). */
  weaknessFactor: 3,
  /** Extra weight per (decayed) personal confusion involving the character, capped. */
  confusionFactor: 0.5,
  confusionCap: 5,
} as const;

/** Learn sessions: new characters are taught in groups, each followed by a short quiz. */
export const LEARN = {
  maxGroupSize: 3,
  /** Ungraded questions on earlier groups mixed into each later group's quiz. */
  reviewPerGroup: 2,
  /** Misses within this many days make the previous set "still shaky" in Learn's advice. */
  slipWindowDays: 3,
} as const;

/** Word practice (§7.3): not scheduled; rounds of a few words. */
export const WORDS = {
  roundSize: 10,
  /** Characters introduced within this many days count as recently learned. */
  recentDays: 7,
  /** Extra weight per recently learned character in a word. */
  recentBonus: 2,
} as const;

export const DEFAULT_SETTINGS: Settings = {
  newSetsPerDay: 1,
  maxReviewsPerDay: 200,
  theme: 'system',
  audioEnabled: true,
  autoplayAudio: true,
  katakanaUnlockedManually: false,
  activeScript: 'hiragana',
};

/** Points per stroke, for stroke data (scripts/build-strokes.ts) and the writing grader (§9.3). */
export const STROKE_POINTS = 32;

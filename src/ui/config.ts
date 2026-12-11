import type { Mode } from '../types.ts';

/**
 * Modes the UI can present. Cards for other modes are not created or
 * reviewed; enabling a mode later creates its missing cards for characters
 * already introduced (see syncDerivedState).
 */
export const ENABLED_MODES: ReadonlySet<Mode> = new Set<Mode>(['recognition', 'recall', 'listening', 'typed', 'writing']);

/**
 * Session rhythm: audio never overlaps a screen change, and every correct
 * answer takes about the same time whether or not a clip plays.
 */
export const PACING = {
  /** A correct answer stays at least this long before moving on. */
  feedbackHoldMs: 900,
  /** ...and at least this long after its clip has finished, if one plays. */
  afterClipMs: 300,
  /** A clip that plays by itself (listening prompt, intro) starts this long after its screen appears. */
  promptDelayMs: 500,
} as const;

/**
 * Where the theme is kept for the page's first paint (see ui/theme.ts). The
 * inline script in index.html reads the same key; a test holds them together.
 */
export const THEME_STORAGE_KEY = 'kana-trainer:theme';

/** The Vocabulary tab's word list. */
export const VOCAB_LIST = {
  /** Learned words shown before "Show all". */
  preview: 5,
  /** Search results shown at once. */
  searchResults: 20,
} as const;

/** The Stats screen (§7.5). */
export const STATS = {
  /** Days shown in the activity charts. */
  days: 30,
  /** Accuracy over time is averaged over this many days, so a day with a few reviews doesn't swing it. */
  accuracyWindowDays: 7,
  /** Confusion pairs listed. */
  topPairs: 10,
} as const;

import type { Mode } from '../types.ts';

/**
 * Modes the UI can present. Cards for other modes are not created or
 * reviewed; enabling a mode later creates its missing cards for characters
 * already introduced (see syncDerivedState). Writing arrives in Phase 8.
 */
export const ENABLED_MODES: ReadonlySet<Mode> = new Set<Mode>(['recognition', 'recall', 'listening', 'typed']);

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

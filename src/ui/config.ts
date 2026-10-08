import type { Mode } from '../types.ts';

/**
 * Modes the UI can present. Cards for other modes are not created or
 * reviewed; enabling a mode later creates its missing cards for characters
 * already introduced (see syncDerivedState). Writing arrives in Phase 8.
 */
export const ENABLED_MODES: ReadonlySet<Mode> = new Set<Mode>(['recognition', 'recall', 'listening', 'typed']);

/** Pacing of clips that play by themselves (listening prompts, intros). */
export const AUDIO_PACING = {
  /** Silence between the end of the previous clip and the next prompt. */
  gapMs: 900,
  /** A prompt never starts sooner than this after its question appears. */
  minDelayMs: 500,
  /** Assumed remaining length of a clip whose duration isn't known yet. */
  unknownRemainingMs: 1000,
} as const;

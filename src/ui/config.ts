import type { Mode } from '../types.ts';

/**
 * Modes the UI can present. Cards for other modes are not created or
 * reviewed; enabling a mode later creates its missing cards for characters
 * already introduced (see syncDerivedState). Writing arrives in Phase 8.
 */
export const ENABLED_MODES: ReadonlySet<Mode> = new Set<Mode>(['recognition', 'recall', 'listening', 'typed']);

/**
 * Session rhythm: audio never overlaps a screen change. A correct answer stays
 * until its clip has finished, then `pauseMs`; a clip that plays by itself
 * (listening prompt, intro) starts `pauseMs` after its screen appears.
 */
export const PACING = {
  /** Silence around audio: after a clip before moving on, and before a prompt. */
  pauseMs: 500,
  /** How long a correct answer stays visible when no clip plays. */
  feedbackHoldMs: 700,
} as const;

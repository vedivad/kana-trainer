import type { Mode } from '../types.ts';

/**
 * Modes the UI can present. Cards for other modes are not created or
 * reviewed; enabling a mode later creates its missing cards for characters
 * already introduced (see syncDerivedState). Typed arrives in Phase 7,
 * writing in Phase 8.
 */
export const ENABLED_MODES: ReadonlySet<Mode> = new Set<Mode>(['recognition', 'recall', 'listening']);

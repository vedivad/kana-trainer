// Verbs: the levels' names, and the level last chosen on this device.
import { type VerbLevel, VERB_LEVELS } from '../engine/verbs.ts';

export const VERB_LEVEL_INFO: Record<VerbLevel, { name: string; example: string }> = {
  ru: { name: 'る-verbs, する and くる', example: 'たべる → たべます' },
  u: { name: 'う-verbs', example: 'かく → かきます' },
  group: { name: 'Which group?', example: 'かえる → かえります · みる → みます' },
  now: { name: 'Now and future', example: 'たべる → たべません' },
  past: { name: 'Past', example: 'たべる → たべました' },
  all: { name: 'All four', example: 'きのう … たべる → たべました' },
};

const KEY = 'kana-trainer:verb-level';

/** The level last chosen; the first one for a new learner. Levels of the drill before it started from the dictionary form (now, past, all) are still levels. */
export function loadVerbLevel(): VerbLevel {
  try {
    const stored = localStorage.getItem(KEY);
    return VERB_LEVELS.find((l) => l === stored) ?? 'ru';
  } catch {
    return 'ru';
  }
}

export function saveVerbLevel(level: VerbLevel): void {
  try {
    localStorage.setItem(KEY, level);
  } catch {
    // Storage can be unavailable (private mode); remembering is a convenience.
  }
}

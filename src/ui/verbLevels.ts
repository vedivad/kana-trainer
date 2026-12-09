// Verb forms: the levels' names, and the level last chosen on this device.
import { type VerbLevel, VERB_LEVELS } from '../engine/verbs.ts';

export const VERB_LEVEL_INFO: Record<VerbLevel, { name: string; example: string }> = {
  now: { name: 'Now and future', example: 'たべます · たべません' },
  past: { name: 'Past', example: 'たべました · たべませんでした' },
  all: { name: 'All four', example: 'きのう → たべました' },
};

const KEY = 'kana-trainer:verb-level';

export function loadVerbLevel(): VerbLevel {
  try {
    const stored = localStorage.getItem(KEY);
    return VERB_LEVELS.find((l) => l === stored) ?? 'now';
  } catch {
    return 'now';
  }
}

export function saveVerbLevel(level: VerbLevel): void {
  try {
    localStorage.setItem(KEY, level);
  } catch {
    // Storage can be unavailable (private mode); remembering is a convenience.
  }
}

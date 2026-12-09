// Adjective forms: the levels' names, and the level last chosen on this device.
import { type AdjectiveLevel, ADJECTIVE_LEVELS } from '../engine/adjectives.ts';

export const ADJECTIVE_LEVEL_INFO: Record<AdjectiveLevel, { name: string; example: string }> = {
  iNow: { name: 'い-adjectives, now', example: 'たかいです · たかくないです' },
  iPast: { name: 'い-adjectives, past', example: 'たかかったです · たかくなかったです' },
  na: { name: 'な-adjectives', example: 'しずかです · しずかでした' },
  mixed: { name: 'Both kinds', example: 'きれいでした · よかったです' },
};

const KEY = 'kana-trainer:adjective-level';

export function loadAdjectiveLevel(): AdjectiveLevel {
  try {
    const stored = localStorage.getItem(KEY);
    return ADJECTIVE_LEVELS.find((l) => l === stored) ?? 'iNow';
  } catch {
    return 'iNow';
  }
}

export function saveAdjectiveLevel(level: AdjectiveLevel): void {
  try {
    localStorage.setItem(KEY, level);
  } catch {
    // Storage can be unavailable (private mode); remembering is a convenience.
  }
}

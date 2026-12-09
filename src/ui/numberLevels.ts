// Counting: the levels' names, and the level last chosen on this device (the
// Counting screen starts there; Study's Numbers card shows it).
import { type NumberLevel, NUMBER_LEVELS } from '../engine/numbers.ts';

/** In the order they are taught, each with a number that shows what the level adds. */
export const NUMBER_LEVEL_INFO: Record<NumberLevel, { name: string; example: number }> = {
  ten: { name: 'One to ten', example: 7 },
  tens: { name: 'Up to 99', example: 47 },
  hundreds: { name: 'Hundreds', example: 365 },
  thousands: { name: 'Thousands', example: 3650 },
  man: { name: 'Ten thousands', example: 25000 },
};

const KEY = 'kana-trainer:number-level';

export function loadNumberLevel(): NumberLevel {
  try {
    const stored = localStorage.getItem(KEY);
    return NUMBER_LEVELS.find((l) => l === stored) ?? 'ten';
  } catch {
    return 'ten';
  }
}

export function saveNumberLevel(level: NumberLevel): void {
  try {
    localStorage.setItem(KEY, level);
  } catch {
    // Storage can be unavailable (private mode); remembering is a convenience.
  }
}

// Counters: the levels' names, and the level last chosen on this device (the
// Counters screen starts there; the Numbers page shows it).
import { type Count, type CounterLevel, COUNTER_LEVELS } from '../engine/counters.ts';

/** In the order they are taught, each with a count that shows what the level adds. */
export const COUNTER_LEVEL_INFO: Record<CounterLevel, { name: string; example: Count }> = {
  things: { name: 'Things', example: { counter: 'tsu', n: 3 } },
  people: { name: 'People', example: { counter: 'nin', n: 2 } },
  flat: { name: 'Flat things and machines', example: { counter: 'mai', n: 4 } },
  small: { name: 'Small things and books', example: { counter: 'ko', n: 6 } },
  long: { name: 'Long things, cups, animals', example: { counter: 'hon', n: 3 } },
  mixed: { name: 'Mixed', example: { counter: 'hiki', n: 1 } },
};

const KEY = 'kana-trainer:counter-level';

export function loadCounterLevel(): CounterLevel {
  try {
    const stored = localStorage.getItem(KEY);
    return COUNTER_LEVELS.find((l) => l === stored) ?? 'things';
  } catch {
    return 'things';
  }
}

export function saveCounterLevel(level: CounterLevel): void {
  try {
    localStorage.setItem(KEY, level);
  } catch {
    // Storage can be unavailable (private mode); remembering is a convenience.
  }
}

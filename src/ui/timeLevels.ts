// Telling the time: the levels' names, and the level last chosen on this
// device (the Time screen starts there; Study's tile shows it).
import { type ClockTime, type TimeLevel, TIME_LEVELS } from '../engine/clock.ts';

/** In the lesson's order, each with a time that shows what the level adds. */
export const LEVELS: Record<TimeLevel, { name: string; example: ClockTime }> = {
  hours: { name: 'Full hours', example: { hour: 4, minute: 0 } },
  half: { name: 'Half hours', example: { hour: 4, minute: 30 } },
  five: { name: 'Five-minute steps', example: { hour: 4, minute: 15 } },
  any: { name: 'Any minute', example: { hour: 4, minute: 8 } },
  period: { name: 'Morning and afternoon', example: { hour: 4, minute: 0, period: 'pm' } },
  mae: { name: 'Before the hour', example: { hour: 3, minute: 55 } },
};

const KEY = 'kana-trainer:time-level';

export function loadTimeLevel(): TimeLevel {
  try {
    const stored = localStorage.getItem(KEY);
    return TIME_LEVELS.find((l) => l === stored) ?? 'hours';
  } catch {
    return 'hours';
  }
}

export function saveTimeLevel(level: TimeLevel): void {
  try {
    localStorage.setItem(KEY, level);
  } catch {
    // Storage can be unavailable (private mode); remembering is a convenience.
  }
}

// Dates: the levels' names, and the level last chosen on this device (the
// Dates screen starts there; the Numbers page shows it).
import { type CalendarDate, type DateLevel, DATE_LEVELS } from '../engine/dates.ts';

/** In the order they are taught, each with a date that shows what the level adds. */
export const DATE_LEVEL_INFO: Record<DateLevel, { name: string; example: CalendarDate }> = {
  weekdays: { name: 'Weekdays', example: { weekday: 2 } },
  months: { name: 'Months', example: { month: 4 } },
  days10: { name: 'Days 1–10', example: { day: 3 } },
  days31: { name: 'Days 11–31', example: { day: 14 } },
  full: { name: 'Full dates', example: { month: 4, day: 14 } },
  withWeekday: { name: 'With the weekday', example: { month: 5, day: 3, weekday: 2 } },
};

const KEY = 'kana-trainer:date-level';

export function loadDateLevel(): DateLevel {
  try {
    const stored = localStorage.getItem(KEY);
    return DATE_LEVELS.find((l) => l === stored) ?? 'weekdays';
  } catch {
    return 'weekdays';
  }
}

export function saveDateLevel(level: DateLevel): void {
  try {
    localStorage.setItem(KEY, level);
  } catch {
    // Storage can be unavailable (private mode); remembering is a convenience.
  }
}

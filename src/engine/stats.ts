import type { ReviewLogRecord } from '../types.ts';
import { startOfLocalDay } from './time.ts';

export interface DayActivity {
  /** The local day, as its start. */
  day: Date;
  reviews: number;
  correct: number;
}

/** Reviews and correct answers per local day, for the `days` days up to and including today (oldest first). */
export function activityByDay(logs: readonly ReviewLogRecord[], now: Date, days: number): DayActivity[] {
  const today = startOfLocalDay(now);
  const result: DayActivity[] = Array.from({ length: days }, (_, i) => ({
    day: new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1 - i)),
    reviews: 0,
    correct: 0,
  }));
  const index = new Map(result.map((d, i) => [d.day.getTime(), i]));
  for (const log of logs) {
    const i = index.get(startOfLocalDay(new Date(log.reviewedAt)).getTime());
    if (i === undefined) continue;
    result[i]!.reviews++;
    if (log.correct) result[i]!.correct++;
  }
  return result;
}

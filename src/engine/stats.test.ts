import { describe, expect, it } from 'vitest';
import type { ReviewLogRecord } from '../types.ts';
import { activityByDay } from './stats.ts';
import { NOW, daysFrom } from './testing.ts';

const log = (at: Date, correct: boolean): ReviewLogRecord => ({
  id: `${at.getTime()}-${correct}`,
  cardId: 'h-a:recognition',
  rating: correct ? 3 : 1,
  correct,
  responseMs: 1000,
  answer: 'a',
  reviewedAt: at.toISOString(),
  updatedAt: at.toISOString(),
});

describe('activityByDay', () => {
  it('counts reviews and correct answers per local day, oldest first, including empty days', () => {
    const logs = [log(NOW, true), log(NOW, false), log(daysFrom(NOW, -2), true), log(daysFrom(NOW, -9), true)];
    const week = activityByDay(logs, NOW, 7);
    expect(week).toHaveLength(7);
    expect(week.map((d) => d.reviews)).toEqual([0, 0, 0, 0, 1, 0, 2]);
    expect(week.map((d) => d.correct)).toEqual([0, 0, 0, 0, 1, 0, 1]);
    expect(week.at(-1)!.day.getTime()).toBeLessThanOrEqual(NOW.getTime());
  });
});

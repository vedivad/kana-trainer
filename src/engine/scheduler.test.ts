import { describe, expect, it } from 'vitest';
import { RATING, isDue, newFsrsCard, retrievability, reviewFsrsCard } from './scheduler.ts';
import { NOW, daysFrom, fakeFsrs } from './testing.ts';

const MIN = 60_000;
const dueOffsetMs = (card: { due: string }, now: Date) => new Date(card.due).getTime() - now.getTime();

describe('scheduler', () => {
  it('creates new cards due immediately, with ISO dates', () => {
    const card = newFsrsCard(NOW);
    expect(card.state).toBe('New');
    expect(card.due).toBe(NOW.toISOString());
    expect(card.last_review).toBeUndefined();
    expect(isDue(card, NOW)).toBe(true);
  });

  it('uses 1m / 10m learning steps', () => {
    const card = newFsrsCard(NOW);
    const again = reviewFsrsCard(card, RATING.Again, NOW);
    expect(again.state).toBe('Learning');
    expect(dueOffsetMs(again, NOW)).toBe(1 * MIN);

    const good = reviewFsrsCard(card, RATING.Good, NOW);
    expect(good.state).toBe('Learning');
    expect(dueOffsetMs(good, NOW)).toBe(10 * MIN);
    expect(good.last_review).toBe(NOW.toISOString());

    // Good on the last learning step graduates to Review (days, not minutes).
    const later = new Date(NOW.getTime() + 10 * MIN);
    const graduated = reviewFsrsCard(good, RATING.Good, later);
    expect(graduated.state).toBe('Review');
    expect(dueOffsetMs(graduated, later)).toBeGreaterThanOrEqual(24 * 60 * MIN);
  });

  it('uses a 10m relearning step after a lapse', () => {
    const review = fakeFsrs({ state: 'Review', stability: 20, dueInDays: 0, lastReviewDaysAgo: 20 });
    const lapsed = reviewFsrsCard(review, RATING.Again, NOW);
    expect(lapsed.state).toBe('Relearning');
    expect(lapsed.lapses).toBe(1);
    expect(dueOffsetMs(lapsed, NOW)).toBe(10 * MIN);
  });

  it('is deterministic for a fixed card, rating and now (fuzz included)', () => {
    const review = fakeFsrs({ state: 'Review', stability: 30, dueInDays: 0, lastReviewDaysAgo: 30 });
    const a = reviewFsrsCard(review, RATING.Good, NOW);
    const b = reviewFsrsCard(review, RATING.Good, NOW);
    expect(a).toEqual(b);
  });

  it('computes retrievability from fractional elapsed days', () => {
    expect(retrievability(newFsrsCard(NOW), NOW)).toBe(0);
    const card = fakeFsrs({ state: 'Review', stability: 10, lastReviewDaysAgo: 0 });
    expect(retrievability(card, NOW)).toBeCloseTo(1, 5);
    // By definition R(t = S) = 0.9.
    expect(retrievability(card, daysFrom(NOW, 10))).toBeCloseTo(0.9, 3);
    const halfDay = retrievability(card, daysFrom(NOW, 0.5));
    expect(halfDay).toBeLessThan(1);
    expect(halfDay).toBeGreaterThan(retrievability(card, daysFrom(NOW, 1)));
  });
});

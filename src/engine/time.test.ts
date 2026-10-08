import { describe, expect, it } from 'vitest';
import { isSameLocalDay, startOfLocalDay } from './time.ts';
import { NOW } from './testing.ts';

describe('local days (tests run with TZ=UTC)', () => {
  it('runs in UTC', () => {
    expect(new Date('2026-10-08T00:00:00Z').getTimezoneOffset()).toBe(0);
  });

  it('compares calendar days', () => {
    expect(startOfLocalDay(NOW).toISOString()).toBe('2026-10-08T00:00:00.000Z');
    expect(isSameLocalDay('2026-10-08T00:30:00Z', NOW)).toBe(true);
    expect(isSameLocalDay('2026-10-08T23:59:59Z', NOW)).toBe(true);
    expect(isSameLocalDay('2026-10-07T23:30:00Z', NOW)).toBe(false);
  });
});

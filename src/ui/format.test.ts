import { describe, expect, it } from 'vitest';
import { NOW } from '../engine/testing.ts';
import { formatNextTest } from './format.ts';

const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

describe('formatNextTest (tests run in UTC; NOW is 12:00)', () => {
  it('formats relative times', () => {
    expect(formatNextTest(at(-5), NOW)).toBe('now');
    expect(formatNextTest(at(0.2), NOW)).toBe('in 1 min');
    expect(formatNextTest(at(9.5), NOW)).toBe('in 10 min');
    expect(formatNextTest(at(6 * 60 + 40), NOW)).toMatch(/^at (18[:.]40|0?6[:.]40\s?PM)$/i);
    expect(formatNextTest(new Date('2026-10-09T00:00:00Z'), NOW)).toBe('tomorrow');
    expect(formatNextTest(new Date('2026-10-11T09:00:00Z'), NOW)).toBe('in 3 days');
  });
});

import { describe, expect, it } from 'vitest';
import { promptDelay } from './audio.ts';

const pacing = { gapMs: 900, minDelayMs: 500 };

describe('promptDelay', () => {
  it('waits for a clip that is still playing, plus the gap', () => {
    expect(promptDelay({ remainingMs: 400, sinceEndedMs: null }, pacing)).toBe(1300);
  });

  it('keeps the gap after a clip that just ended', () => {
    expect(promptDelay({ remainingMs: null, sinceEndedMs: 200 }, pacing)).toBe(700);
  });

  it('never plays right as the question appears', () => {
    expect(promptDelay({ remainingMs: null, sinceEndedMs: null }, pacing)).toBe(500);
    expect(promptDelay({ remainingMs: null, sinceEndedMs: 5000 }, pacing)).toBe(500);
  });
});

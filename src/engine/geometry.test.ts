import { describe, expect, it } from 'vitest';
import { polylineLength, resample } from './geometry.ts';

describe('resample', () => {
  it('spaces points evenly along the line, keeping both ends', () => {
    const out = resample([[0, 0], [1, 0], [1, 1]], 5);
    expect(out).toHaveLength(5);
    expect(out[0]).toEqual([0, 0]);
    expect(out[4]).toEqual([1, 1]);
    expect(out[2]![0]).toBeCloseTo(1);
    expect(out[2]![1]).toBeCloseTo(0);
    for (let i = 1; i < out.length; i++) expect(polylineLength([out[i - 1]!, out[i]!])).toBeCloseTo(0.5);
  });

  it('turns a tap into n copies of the point', () => {
    expect(resample([[0.3, 0.4]], 3)).toEqual([[0.3, 0.4], [0.3, 0.4], [0.3, 0.4]]);
  });
});

import { STROKE_GRADER, STROKE_POINTS } from './config.ts';
import { type Point, distance, polylineLength, resample } from './geometry.ts';

export type StrokeMistake = 'tooShort' | 'reversed' | 'direction' | 'start' | 'shape' | 'size';

export type StrokeResult = { ok: true } | { ok: false; mistake: StrokeMistake };

const meanDistance = (a: readonly Point[], b: readonly Point[]) =>
  a.reduce((sum, p, i) => sum + distance(p, b[i]!), 0) / a.length;

const centroid = (points: readonly Point[]): Point => [
  points.reduce((s, p) => s + p[0], 0) / points.length,
  points.reduce((s, p) => s + p[1], 0) / points.length,
];

function angleBetween(a: Point, b: Point, c: Point, d: Point): number {
  const v1 = [b[0] - a[0], b[1] - a[1]];
  const v2 = [d[0] - c[0], d[1] - c[1]];
  const cos = (v1[0]! * v2[0]! + v1[1]! * v2[1]!) / (Math.hypot(v1[0]!, v1[1]!) * Math.hypot(v2[0]!, v2[1]!));
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

/**
 * Grades one drawn stroke against the expected one (§9.3). Both are in the
 * character box (0..1, y down); `expected` is the stroke data's resampled
 * centerline. The stroke must have the right shape where it belongs (mean
 * point distance), start near the expected start and run in the expected
 * direction. A stroke drawn backwards is a mistake even if it lies on the line.
 */
export function gradeStroke(drawn: readonly Point[], expected: readonly Point[]): StrokeResult {
  const g = STROKE_GRADER;
  const expectedLength = polylineLength(expected);
  const drawnLength = polylineLength(drawn);
  const short = expectedLength < g.shortLength;
  if (drawn.length < 2 || drawnLength < Math.min(0.03, expectedLength * g.lengthRatio.min)) {
    return { ok: false, mistake: 'tooShort' };
  }
  const points = resample(drawn, STROKE_POINTS);
  const target = resample(expected, STROKE_POINTS);
  // Measured after resampling, which smooths out pointer jitter (it adds length to tiny strokes).
  const ratio = polylineLength(points) / expectedLength;
  const chordRatio = distance(expected[0]!, expected[expected.length - 1]!) / expectedLength;

  // A closed loop (handakuten) may start anywhere and go either way.
  if (chordRatio < g.loopChordRatio) {
    if (distance(centroid(points), centroid(target)) > g.maxLoopCenterDistance) return { ok: false, mistake: 'shape' };
    if (ratio < g.lengthRatio.min || ratio > g.lengthRatio.max) return { ok: false, mistake: 'size' };
    return { ok: true };
  }

  const maxMean = short ? g.maxMeanDistance.short : g.maxMeanDistance.normal;
  const forward = meanDistance(points, target);
  if (forward > maxMean) {
    // Right line, wrong way round?
    const backward = meanDistance([...points].reverse(), target);
    return { ok: false, mistake: backward <= maxMean ? 'reversed' : 'shape' };
  }
  if (ratio < g.lengthRatio.min || ratio > g.lengthRatio.max) return { ok: false, mistake: 'size' };
  if (distance(points[0]!, target[0]!) > (short ? g.maxStartDistance.short : g.maxStartDistance.normal)) {
    return { ok: false, mistake: 'start' };
  }
  if (chordRatio >= g.curledChordRatio) {
    const angle = angleBetween(points[0]!, points[points.length - 1]!, target[0]!, target[target.length - 1]!);
    if (angle > g.maxAngleDegrees) return { ok: false, mistake: angle > 135 ? 'reversed' : 'direction' };
  }
  return { ok: true };
}

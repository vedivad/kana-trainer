import { STROKE_GRADER, STROKE_POINTS, WRITING_FIT } from './config.ts';
import { type Point, distance, polylineLength, resample } from './geometry.ts';

export type StrokeMistake = 'tooShort' | 'reversed' | 'direction' | 'start' | 'shape' | 'size' | 'place';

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

/** Where and how big the learner is writing: a reference point p maps to p × scale + offset. */
export interface WritingFit {
  scale: number;
  offset: Point;
}

export const IDENTITY_FIT: WritingFit = { scale: 1, offset: [0, 0] };

export const applyFit = (fit: WritingFit, [x, y]: Point): Point => [x * fit.scale + fit.offset[0], y * fit.scale + fit.offset[1]];
const invertFit = (fit: WritingFit, [x, y]: Point): Point => [(x - fit.offset[0]) / fit.scale, (y - fit.offset[1]) / fit.scale];

/** An accepted stroke: what was drawn and the reference stroke it matched. */
export interface DrawnStroke {
  drawn: readonly Point[];
  expected: readonly Point[];
}

/**
 * The scale and offset that best map the reference strokes onto the drawn
 * ones (least squares over corresponding resampled points). Null if the
 * strokes give no sense of size (e.g. a single point).
 */
export function fitWriting(strokes: readonly DrawnStroke[]): WritingFit | null {
  const pairs = strokes.flatMap(({ drawn, expected }) => {
    const d = resample(drawn, STROKE_POINTS);
    return resample(expected, STROKE_POINTS).map((e, i) => [e, d[i]!] as const);
  });
  if (pairs.length === 0) return null;
  const e0 = centroid(pairs.map(([e]) => e));
  const d0 = centroid(pairs.map(([, d]) => d));
  let num = 0;
  let den = 0;
  for (const [e, d] of pairs) {
    num += (e[0] - e0[0]) * (d[0] - d0[0]) + (e[1] - e0[1]) * (d[1] - d0[1]);
    den += (e[0] - e0[0]) ** 2 + (e[1] - e0[1]) ** 2;
  }
  if (den < 1e-6 || num <= 0) return null;
  const scale = num / den;
  return { scale, offset: [d0[0] - scale * e0[0], d0[1] - scale * e0[1]] };
}

/** First stroke: size from the length ratio, place from the centroids (no earlier strokes to go by). */
function selfFit(drawn: readonly Point[], expected: readonly Point[]): WritingFit {
  const d = resample(drawn, STROKE_POINTS);
  const e = resample(expected, STROKE_POINTS);
  const scale = polylineLength(d) / Math.max(polylineLength(e), 1e-6);
  const [dx, dy] = centroid(d);
  const [ex, ey] = centroid(e);
  return { scale, offset: [dx - scale * ex, dy - scale * ey] };
}

/**
 * Grades a stroke relative to how the learner is writing this character
 * (§9.3), in two parts. Shape: the stroke, aligned to its own size and centre,
 * must match the reference shape and direction. Placement (from the second
 * stroke on): its size and centre must fit where the strokes accepted so far
 * put it. Returns the fit (reference → drawn) to draw the character with.
 */
export function gradeStrokeInContext(
  drawn: readonly Point[],
  expected: readonly Point[],
  previous: readonly DrawnStroke[],
): { result: StrokeResult; fit: WritingFit } {
  const before = previous.length > 0 ? fitWriting(previous) : null;
  const reject = (mistake: StrokeMistake) => ({ result: { ok: false, mistake } as StrokeResult, fit: before ?? IDENTITY_FIT });
  if (drawn.length < 2) return reject('tooShort');

  const own = selfFit(drawn, expected);
  const shape = gradeStroke(
    drawn.map((p) => invertFit(own, p)),
    expected,
  );
  if (!shape.ok) return reject(shape.mistake);

  if (before) {
    const short = polylineLength(expected) < STROKE_GRADER.shortLength;
    const [lo, hi] = short ? WRITING_FIT.relativeScale.short : WRITING_FIT.relativeScale.normal;
    const relative = own.scale / before.scale;
    if (relative < lo! || relative > hi!) return reject('size');
    const target = centroid(resample(expected, STROKE_POINTS));
    const placed = centroid(resample(drawn, STROKE_POINTS).map((p) => invertFit(before, p)));
    const earlier = centroid(previous.flatMap((s) => resample(s.expected, STROKE_POINTS)));
    if (distance(placed, target) > WRITING_FIT.placeBase + WRITING_FIT.placePerDistance * distance(target, earlier)) {
      return reject('place');
    }
  } else if (own.scale < WRITING_FIT.minScale || own.scale > WRITING_FIT.maxScale) {
    return reject('size');
  }
  return { result: { ok: true }, fit: fitWriting([...previous, { drawn, expected }]) ?? before ?? own };
}

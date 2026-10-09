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
 * ones (least squares over corresponding resampled points), within
 * WRITING_FIT's range. It's only trusted as far as the evidence goes: with
 * little reference length accepted, the mapping stays close to the reference
 * size and place. Null if there's nothing to fit.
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
  const rawScale = den < 1e-6 || num <= 0 ? 1 : Math.min(WRITING_FIT.maxScale, Math.max(WRITING_FIT.minScale, num / den));
  const rawOffset: Point = [d0[0] - rawScale * e0[0], d0[1] - rawScale * e0[1]];
  // Blend the whole mapping between the reference (identity) and the fit by how much was written.
  const evidence = strokes.reduce((sum, s) => sum + polylineLength(s.expected), 0);
  const c = Math.min(1, evidence / WRITING_FIT.confidentLength);
  return { scale: 1 - c + c * rawScale, offset: [c * rawOffset[0], c * rawOffset[1]] };
}

/**
 * A single stroke's own size and place: size from the length ratio, place
 * from the centroids. Used to judge shape, and to show an accepted stroke in
 * its clean form exactly where it was drawn.
 */
export function selfFit(drawn: readonly Point[], expected: readonly Point[]): WritingFit {
  const d = resample(drawn, STROKE_POINTS);
  const e = resample(expected, STROKE_POINTS);
  const scale = polylineLength(d) / Math.max(polylineLength(e), 1e-6);
  const [dx, dy] = centroid(d);
  const [ex, ey] = centroid(e);
  return { scale, offset: [dx - scale * ex, dy - scale * ey] };
}

/** How much bigger than the reference the strokes were drawn, by total length (placement can't fool it). */
function lengthScale(strokes: readonly DrawnStroke[]): number {
  const drawn = strokes.reduce((sum, s) => sum + polylineLength(resample(s.drawn, STROKE_POINTS)), 0);
  const expected = strokes.reduce((sum, s) => sum + polylineLength(s.expected), 0);
  return drawn / Math.max(expected, 1e-6);
}

/** How far the accepted strokes can be trusted about the writer's size (0..1, by reference length). */
function confidence(strokes: readonly DrawnStroke[]): number {
  return Math.min(1, strokes.reduce((sum, s) => sum + polylineLength(s.expected), 0) / WRITING_FIT.confidentLength);
}

/**
 * Grades a stroke relative to how the learner is writing this character
 * (§9.3), in two parts. Shape: the stroke, aligned to its own size and centre,
 * must match the reference shape and direction. Placement (from the second
 * stroke on): its centre must sit where the earlier strokes put it, given the
 * writer's size (total drawn length vs. reference length, this stroke
 * included), and its size must fit theirs once enough has been written.
 * Returns the fit (reference → drawn) to show hints and strokes with.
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

  if (previous.length > 0) {
    // Size vs. the earlier strokes; the less they say, the wider the bounds.
    const c = confidence(previous);
    const short = polylineLength(expected) < STROKE_GRADER.shortLength;
    const [lo, hi] = short ? WRITING_FIT.relativeScale.short : WRITING_FIT.relativeScale.normal;
    const relative = own.scale / lengthScale(previous);
    if (c > 0 && (relative < lo! ** (1 / c) || relative > hi! ** (1 / c))) return reject('size');

    const current = { drawn, expected };
    const scale = lengthScale([...previous, current]);
    const earlierExpected = centroid(previous.flatMap((s) => resample(s.expected, STROKE_POINTS)));
    const earlierDrawn = centroid(previous.flatMap((s) => resample(s.drawn, STROKE_POINTS)));
    const target = centroid(resample(expected, STROKE_POINTS));
    const predicted: Point = [
      earlierDrawn[0] + scale * (target[0] - earlierExpected[0]),
      earlierDrawn[1] + scale * (target[1] - earlierExpected[1]),
    ];
    const placed = centroid(resample(drawn, STROKE_POINTS));
    const off = distance(placed, predicted) / scale;
    if (off > WRITING_FIT.placeBase + WRITING_FIT.placePerDistance * distance(target, earlierExpected)) return reject('place');
  } else if (own.scale < 0.2 || own.scale > 5) {
    // Only absurd sizes: a first stroke alone (often a short tick) varies a lot.
    return reject('size');
  }
  return { result: { ok: true }, fit: fitWriting([...previous, { drawn, expected }]) ?? before ?? own };
}

/**
 * The fit adjusted so the whole character (all its reference strokes) stays
 * inside the box with a margin: shifted in, and shrunk if it can't fit. For
 * showing hints and strokes only; grading uses the fit as it is.
 */
export function containFit(fit: WritingFit, strokes: readonly (readonly Point[])[], margin = 0.04): WritingFit {
  const points = strokes.flat();
  if (points.length === 0) return fit;
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const room = 1 - 2 * margin;
  const scale = Math.min(fit.scale, room / Math.max(maxX - minX, 1e-6), room / Math.max(maxY - minY, 1e-6));
  // Keep the character's centre where the fit put it, then shift it inside.
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const centre: Point = [cx * fit.scale + fit.offset[0], cy * fit.scale + fit.offset[1]];
  const clampCentre = (c: number, half: number) => Math.min(1 - margin - half, Math.max(margin + half, c));
  const placed: Point = [clampCentre(centre[0], ((maxX - minX) * scale) / 2), clampCentre(centre[1], ((maxY - minY) * scale) / 2)];
  return { scale, offset: [placed[0] - cx * scale, placed[1] - cy * scale] };
}

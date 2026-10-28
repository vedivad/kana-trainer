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

  // Long strokes bend further off the line in absolute terms, so they get more room.
  const maxMean = (short ? g.maxMeanDistance.short : g.maxMeanDistance.normal) + g.maxMeanPerLength * expectedLength;
  const forward = meanDistance(points, target);
  if (forward > maxMean) {
    // Right line, wrong way round?
    const backward = meanDistance([...points].reverse(), target);
    return { ok: false, mistake: backward <= maxMean ? 'reversed' : 'shape' };
  }
  if (ratio < g.lengthRatio.min || ratio > g.lengthRatio.max) return { ok: false, mistake: 'size' };
  if (distance(points[0]!, target[0]!) > (short ? g.maxStartDistance.short : g.maxStartDistance.normal) + g.maxStartPerLength * expectedLength) {
    return { ok: false, mistake: 'start' };
  }
  if (chordRatio >= g.curledChordRatio) {
    const angle = angleBetween(points[0]!, points[points.length - 1]!, target[0]!, target[target.length - 1]!);
    if (angle > g.maxAngleDegrees) return { ok: false, mistake: angle > 135 ? 'reversed' : 'direction' };
  }
  return { ok: true };
}

/** A stroke's own size and place: a reference point p maps to p × scale + offset. */
interface WritingFit {
  scale: number;
  offset: Point;
}

const invertFit = (fit: WritingFit, [x, y]: Point): Point => [(x - fit.offset[0]) / fit.scale, (y - fit.offset[1]) / fit.scale];

/** An accepted stroke: what was drawn and the reference stroke it matched. */
export interface DrawnStroke {
  drawn: readonly Point[];
  expected: readonly Point[];
}

/** A single stroke's own size and place: size from the length ratio, place from the centroids (to judge shape). */
function selfFit(drawn: readonly Point[], expected: readonly Point[]): WritingFit {
  const d = resample(drawn, STROKE_POINTS);
  const e = resample(expected, STROKE_POINTS);
  const scale = polylineLength(d) / Math.max(polylineLength(e), 1e-6);
  const [dx, dy] = centroid(d);
  const [ex, ey] = centroid(e);
  return { scale, offset: [dx - scale * ex, dy - scale * ey] };
}

/**
 * Handwriting changes proportions (a stroke a bit wider or taller than the
 * textbook's): stretches the stroke, already at the reference's size and
 * centre, along each axis towards the reference, within WRITING_FIT.proportion.
 * Least squares per axis around the centroid; the clamp keeps it from
 * flattening a wrong shape into the right one.
 */
function proportioned(points: readonly Point[], expected: readonly Point[]): Point[] {
  const d = resample(points, STROKE_POINTS);
  const e = resample(expected, STROKE_POINTS);
  const [dx, dy] = centroid(d);
  const [ex, ey] = centroid(e);
  const [lo, hi] = WRITING_FIT.proportion;
  const axis = (i: 0 | 1, dc: number, ec: number) => {
    let num = 0, den = 0;
    for (let k = 0; k < d.length; k++) {
      num += (d[k]![i] - dc) * (e[k]![i] - ec);
      den += (d[k]![i] - dc) ** 2;
    }
    return den < 1e-9 ? 1 : Math.min(hi, Math.max(lo, num / den));
  };
  const kx = axis(0, dx, ex);
  const ky = axis(1, dy, ey);
  return points.map(([x, y]): Point => [dx + (x - dx) * kx, dy + (y - dy) * ky]);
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
 * The writing pad passes accepted strokes in their solution position (that's
 * where they're shown), so only the first stroke is placed freely.
 */
export function gradeStrokeInContext(
  drawn: readonly Point[],
  expected: readonly Point[],
  previous: readonly DrawnStroke[],
): StrokeResult {
  const reject = (mistake: StrokeMistake): StrokeResult => ({ ok: false, mistake });
  if (drawn.length < 2) return reject('tooShort');

  const own = selfFit(drawn, expected);
  const shape = gradeStroke(proportioned(drawn.map((p) => invertFit(own, p)), expected), expected);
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
  return { ok: true };
}



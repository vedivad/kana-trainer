/** A point in the character box; stroke data uses 0..1 in both axes (y down). */
export type Point = readonly [number, number];

export function distance(a: Point, b: Point): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

export function polylineLength(points: readonly Point[]): number {
  let length = 0;
  for (let i = 1; i < points.length; i++) length += distance(points[i - 1]!, points[i]!);
  return length;
}

/**
 * `n` points spaced evenly along the polyline, first and last included. A
 * single point (a tap) is repeated, so every stroke resamples to `n` points.
 */
export function resample(points: readonly Point[], n: number): Point[] {
  if (points.length === 0) return [];
  const total = polylineLength(points);
  if (total === 0 || n < 2) return Array.from({ length: n }, () => points[0]!);
  const step = total / (n - 1);
  const out: Point[] = [points[0]!];
  let travelled = 0; // distance along the polyline up to points[i - 1]
  let i = 1;
  for (let k = 1; k < n - 1; k++) {
    const target = k * step;
    while (i < points.length - 1 && travelled + distance(points[i - 1]!, points[i]!) < target) {
      travelled += distance(points[i - 1]!, points[i]!);
      i++;
    }
    const a = points[i - 1]!;
    const b = points[i]!;
    const segment = distance(a, b);
    const t = segment === 0 ? 0 : Math.min(1, (target - travelled) / segment);
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  out.push(points[points.length - 1]!);
  return out;
}

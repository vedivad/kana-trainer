// Flattens SVG path data (KanjiVG stroke centerlines) into polylines.
import type { Point } from '../../src/engine/geometry.ts';

const PARAMS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, Z: 0 };

/** Commands with their numeric arguments; repeated argument sets become repeated commands. */
export function parsePath(d: string): { cmd: string; args: number[] }[] {
  const tokens = d.match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) ?? [];
  const out: { cmd: string; args: number[] }[] = [];
  let i = 0;
  let cmd = '';
  while (i < tokens.length) {
    if (/[A-Za-z]/.test(tokens[i]!)) cmd = tokens[i++]!;
    const count = PARAMS[cmd.toUpperCase()];
    if (count === undefined) throw new Error(`Unsupported path command "${cmd}" in ${d}`);
    const args = tokens.slice(i, i + count).map(Number);
    if (args.length < count || args.some(Number.isNaN)) throw new Error(`Bad arguments for "${cmd}" in ${d}`);
    out.push({ cmd, args });
    i += count;
    // Extra coordinates after M/m are implicit line-tos.
    if (cmd === 'M') cmd = 'L';
    else if (cmd === 'm') cmd = 'l';
    if (count === 0) cmd = '';
  }
  return out;
}

function cubic(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const u = 1 - t;
  const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, e = t * t * t;
  return [a * p0[0] + b * p1[0] + c * p2[0] + e * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + e * p3[1]];
}

/** The path as a dense polyline (`perCurve` points per curve segment). */
export function flattenPath(d: string, perCurve = 24): Point[] {
  const points: Point[] = [];
  let cur: Point = [0, 0];
  let start: Point = [0, 0];
  let lastControl: Point | null = null;
  for (const { cmd, args } of parsePath(d)) {
    const rel = cmd === cmd.toLowerCase();
    const abs = (x: number, y: number): Point => (rel ? [cur[0] + x, cur[1] + y] : [x, y]);
    switch (cmd.toUpperCase()) {
      case 'M':
        cur = start = abs(args[0]!, args[1]!);
        points.push(cur);
        lastControl = null;
        break;
      case 'L':
        cur = abs(args[0]!, args[1]!);
        points.push(cur);
        lastControl = null;
        break;
      case 'H':
        cur = [rel ? cur[0] + args[0]! : args[0]!, cur[1]];
        points.push(cur);
        lastControl = null;
        break;
      case 'V':
        cur = [cur[0], rel ? cur[1] + args[0]! : args[0]!];
        points.push(cur);
        lastControl = null;
        break;
      case 'C':
      case 'S': {
        const smooth = cmd.toUpperCase() === 'S';
        const c1: Point = smooth
          ? lastControl
            ? [2 * cur[0] - lastControl[0], 2 * cur[1] - lastControl[1]]
            : cur
          : abs(args[0]!, args[1]!);
        const o = smooth ? 0 : 2;
        const c2 = abs(args[o]!, args[o + 1]!);
        const end = abs(args[o + 2]!, args[o + 3]!);
        for (let k = 1; k <= perCurve; k++) points.push(cubic(cur, c1, c2, end, k / perCurve));
        lastControl = c2;
        cur = end;
        break;
      }
      case 'Z':
        cur = start;
        points.push(cur);
        lastControl = null;
        break;
      default:
        throw new Error(`Unsupported path command "${cmd}"`);
    }
  }
  return points;
}

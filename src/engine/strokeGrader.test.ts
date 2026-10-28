import { describe, expect, it } from 'vitest';
import type { KanaStrokes } from '../types.ts';
import { type Point, distance, polylineLength, resample } from './geometry.ts';
import { mulberry32 } from './rng.ts';
import { type DrawnStroke, gradeStroke, gradeStrokeInContext } from './strokeGrader.ts';

// Reference strokes: every single-character kana in public/strokes (built from KanjiVG).
const FILES = import.meta.glob<KanaStrokes>('../../public/strokes/*.json', { eager: true, import: 'default' });
const GLYPHS = Object.values(FILES)
  .filter((d) => d.glyphs.length === 1)
  .map((d) => ({ id: d.kanaId, strokes: d.glyphs[0]!.strokes.map((s) => s.points as Point[]) }));
const STROKES = Object.values(FILES)
  .filter((d) => d.glyphs.length === 1)
  .flatMap((d) => d.glyphs[0]!.strokes.map((s, i) => ({ id: `${d.kanaId}#${i + 1}`, points: s.points as Point[], all: d.glyphs[0]!.strokes })));

const centroid = (ps: readonly Point[]): Point => [ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length];
const isLoop = (ps: readonly Point[]) => distance(ps[0]!, ps[ps.length - 1]!) / polylineLength(ps) < 0.15;

/** A plausible hand-drawn version: shifted, scaled, rotated, wobbly, unevenly sampled. */
function humanize(points: readonly Point[], rng: () => number, amount = 1): Point[] {
  const r = (span: number) => (rng() * 2 - 1) * span * amount;
  const [cx, cy] = centroid(points);
  const shift = [r(0.035), r(0.035)];
  const scale = 1 + r(0.12);
  const angle = (r(7) * Math.PI) / 180;
  const wobble = { a: Math.abs(r(0.012)), f: 1 + rng() * 2, phase: rng() * 6.28 };
  const dense = resample(points, 64);
  const out = dense.map(([x, y], i): Point => {
    const t = i / (dense.length - 1);
    const dx = (x - cx) * scale, dy = (y - cy) * scale;
    const w = wobble.a * Math.sin(2 * Math.PI * wobble.f * t + wobble.phase);
    return [
      cx + dx * Math.cos(angle) - dy * Math.sin(angle) + shift[0]! + w + r(0.004),
      cy + dx * Math.sin(angle) + dy * Math.cos(angle) + shift[1]! - w + r(0.004),
    ];
  });
  return resample(out, 12 + Math.floor(rng() * 50));
}

/** Sloppier, human-like: proportions, bends, rotation, ends too long/short, wobble. */
function sloppy(points: readonly Point[], rng: () => number, amount: number): Point[] {
  const r = (span: number) => (rng() * 2 - 1) * span * amount;
  const len = polylineLength(points);
  let dense = resample(points, 64);
  // Ends: start a bit late/early, end short or overshoot.
  const trimStart = Math.max(0, r(0.1));
  const endChange = r(0.15);
  const from = Math.floor(trimStart * 63);
  const to = endChange < 0 ? Math.ceil((1 + endChange) * 63) : 63;
  dense = dense.slice(from, Math.max(from + 3, to) + 1);
  if (endChange > 0) {
    const a = dense[dense.length - 2]!, b = dense[dense.length - 1]!;
    const d = distance(a, b) || 1e-6;
    const ext = endChange * len;
    dense.push([b[0] + ((b[0] - a[0]) / d) * ext, b[1] + ((b[1] - a[1]) / d) * ext]);
  }
  dense = resample(dense, 64);
  const [cx, cy] = centroid(dense);
  const sx = 1 + r(0.25), sy = 1 + r(0.25);
  const scale = 1 + r(0.12);
  const angle = (r(10) * Math.PI) / 180;
  const shift = [r(0.035), r(0.035)];
  const s0 = dense[0]!, s1 = dense[dense.length - 1]!;
  const chord = distance(s0, s1) || 1e-6;
  const nx = -(s1[1] - s0[1]) / chord, ny = (s1[0] - s0[0]) / chord;
  const bulge = r(0.06) * len;
  const wob = { a: Math.abs(r(0.012)), f: 1 + rng() * 2, ph: rng() * 6.28 };
  const out = dense.map(([x, y], i): Point => {
    const t = i / (dense.length - 1);
    const b = bulge * Math.sin(Math.PI * t);
    let dx = (x - cx) * sx * scale + nx * b, dy = (y - cy) * sy * scale + ny * b;
    [dx, dy] = [dx * Math.cos(angle) - dy * Math.sin(angle), dx * Math.sin(angle) + dy * Math.cos(angle)];
    const w = wob.a * Math.sin(2 * Math.PI * wob.f * t + wob.ph);
    return [cx + dx + shift[0]! + w + r(0.004), cy + dy + shift[1]! - w + r(0.004)];
  });
  return resample(out, 12 + Math.floor(rng() * 50));
}

describe('gradeStroke', () => {
  it('accepts every reference stroke as drawn', () => {
    const failures = STROKES.filter((s) => !gradeStroke(s.points, s.points).ok).map((s) => s.id);
    expect(failures).toEqual([]);
  });

  it('accepts reference strokes with human-like noise', () => {
    const rng = mulberry32(42);
    const failures: string[] = [];
    for (const s of STROKES) {
      for (let k = 0; k < 8; k++) {
        const drawn = humanize(s.points, rng);
        const result = gradeStroke(drawn, s.points);
        const ratio = (polylineLength(drawn) / polylineLength(s.points)).toFixed(2);
        if (!result.ok) failures.push(`${s.id} (${result.mistake}, length ×${ratio})`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('rejects strokes drawn backwards', () => {
    const rng = mulberry32(7);
    const accepted = STROKES.filter((s) => !isLoop(s.points))
      .filter((s) => gradeStroke(humanize([...s.points].reverse(), rng, 0.5), s.points).ok)
      .map((s) => s.id);
    expect(accepted).toEqual([]);
  });

  it('rejects strokes in the wrong place', () => {
    const accepted: string[] = [];
    for (const s of STROKES) {
      for (const [dx, dy] of [[0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25]] as const) {
        const moved = s.points.map(([x, y]): Point => [x + dx, y + dy]);
        if (gradeStroke(moved, s.points).ok) accepted.push(`${s.id} moved ${dx},${dy}`);
      }
    }
    expect(accepted).toEqual([]);
  });

  it('rejects another stroke of the same character when it looks different', () => {
    const accepted: string[] = [];
    for (const s of STROKES) {
      for (const other of s.all) {
        const o = other.points as Point[];
        // Strokes that genuinely look alike (e.g. the two parallel lines of こ moved apart) are skipped.
        const similar = resample(o, 32).reduce((sum, p, i) => sum + distance(p, resample(s.points, 32)[i]!), 0) / 32 < 0.15;
        if (o !== s.points && !similar && gradeStroke(o, s.points).ok) accepted.push(s.id);
      }
    }
    expect(accepted).toEqual([]);
  });

  it('names the mistake', () => {
    const line: Point[] = [[0.2, 0.5], [0.8, 0.5]];
    expect(gradeStroke([[0.8, 0.5], [0.2, 0.5]], line)).toEqual({ ok: false, mistake: 'reversed' });
    expect(gradeStroke([[0.2, 0.9], [0.8, 0.9]], line)).toEqual({ ok: false, mistake: 'shape' });
    expect(gradeStroke([[0.5, 0.5]], line)).toEqual({ ok: false, mistake: 'tooShort' });
    expect(gradeStroke([[0.2, 0.5], [0.8, 0.5]], line)).toEqual({ ok: true });
  });
});

describe('gradeStrokeInContext', () => {
  /** The whole character as someone might write it: their own size and place, plus per-stroke noise. */
  function writeCharacter(strokes: readonly (readonly Point[])[], rng: () => number) {
    const scale = 0.65 + rng() * 0.85;
    const offset: Point = [(rng() * 2 - 1) * 0.15 + (1 - scale) / 2, (rng() * 2 - 1) * 0.15 + (1 - scale) / 2];
    // Wobble scales with the writing: small handwriting is small all round.
    return strokes.map((s) => humanize(s.map(([x, y]): Point => [x * scale + offset[0], y * scale + offset[1]]), rng, scale));
  }

  /** Grades strokes in order; returns the first rejected stroke index (or -1) and its mistake. */
  function gradeAll(drawn: readonly (readonly Point[])[], expected: readonly (readonly Point[])[]) {
    const previous: DrawnStroke[] = [];
    for (let i = 0; i < expected.length; i++) {
      const result = gradeStrokeInContext(drawn[i]!, expected[i]!, previous);
      if (!result.ok) return { index: i, mistake: result.mistake };
      previous.push({ drawn: drawn[i]!, expected: expected[i]! });
    }
    return { index: -1 };
  }

  it('accepts characters written at the learner’s own size and place', () => {
    const rng = mulberry32(11);
    const failures: string[] = [];
    for (const g of GLYPHS) {
      for (let k = 0; k < 6; k++) {
        const r = gradeAll(writeCharacter(g.strokes, rng), g.strokes);
        if (r.index >= 0) failures.push(`${g.id}#${r.index + 1} (${r.mistake})`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('accepts sloppier handwriting: other proportions, bent strokes, ends too short or long', () => {
    // Measured when loosening the grader: before, about 1 in 13 first strokes and 1 in 30 later ones failed.
    const rng = mulberry32(5);
    let first = 0, firstOk = 0, later = 0, laterOk = 0;
    for (const g of GLYPHS) {
      for (let k = 0; k < 8; k++) {
        const scale = 0.65 + rng() * 0.85;
        const off: Point = [(rng() * 2 - 1) * 0.15 + (1 - scale) / 2, (rng() * 2 - 1) * 0.15 + (1 - scale) / 2];
        const drawn = sloppy(g.strokes[0]!.map(([x, y]): Point => [x * scale + off[0], y * scale + off[1]]), rng, scale);
        first++;
        if (gradeStrokeInContext(drawn, g.strokes[0]!, []).ok) firstOk++;
        for (let i = 1; i < g.strokes.length; i++) {
          const snapped: DrawnStroke[] = g.strokes.slice(0, i).map((s) => ({ drawn: s, expected: s }));
          later++;
          if (gradeStrokeInContext(sloppy(g.strokes[i]!, rng, 1), g.strokes[i]!, snapped).ok) laterOk++;
        }
      }
    }
    expect(firstOk / first).toBeGreaterThan(0.98);
    expect(laterOk / later).toBeGreaterThan(0.99);
  });

  it('accepts a first stroke drawn at its own size (e.g. a longer tick)', () => {
    const rng = mulberry32(21);
    const failures: string[] = [];
    for (const g of GLYPHS.filter((g) => g.strokes.length > 1)) {
      // Short first strokes (ticks) vary a lot in size; long ones only a little.
      const short = polylineLength(g.strokes[0]!) < 0.3;
      for (const factor of short ? [0.6, 1.6, 2.2] : [0.8, 1.25]) {
        const drawn = writeCharacter(g.strokes, rng);
        const c = centroid(drawn[0]!);
        drawn[0] = drawn[0]!.map(([x, y]): Point => [c[0] + (x - c[0]) * factor, c[1] + (y - c[1]) * factor]);
        const r = gradeAll(drawn, g.strokes);
        if (r.index >= 0) failures.push(`${g.id} first ×${factor}: stroke ${r.index + 1} ${r.mistake}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('accepts え after a short first stroke drawn long', () => {
    const e = GLYPHS.find((g) => g.id === 'h-e')!.strokes;
    const c = centroid(e[0]!);
    const tick = e[0]!.map(([x, y]): Point => [c[0] + (x - c[0]) * 2.2, c[1] + (y - c[1]) * 2.2]);
    expect(gradeStrokeInContext(tick, e[0]!, []).ok).toBe(true);
    expect(gradeStrokeInContext(e[1]!, e[1]!, [{ drawn: tick, expected: e[0]! }]).ok).toBe(true);
  });

  it('after the first stroke snaps to the solution, grades later strokes against the snapped ones', () => {
    // As the pad does it: the first stroke anywhere, later strokes drawn next to the snapped (solution) strokes.
    const rng = mulberry32(31);
    const failures: string[] = [];
    let misplacedAccepted = 0;
    for (const g of GLYPHS.filter((g) => g.strokes.length > 1)) {
      const first = writeCharacter(g.strokes, rng)[0]!;
      const snapped = (n: number): DrawnStroke[] => g.strokes.slice(0, n).map((s) => ({ drawn: s, expected: s }));
      if (!gradeStrokeInContext(first, g.strokes[0]!, []).ok) failures.push(`${g.id}#1`);
      for (let i = 1; i < g.strokes.length; i++) {
        const drawn = humanize(g.strokes[i]!, rng);
        if (!gradeStrokeInContext(drawn, g.strokes[i]!, snapped(i)).ok) failures.push(`${g.id}#${i + 1}`);
      }
      const last = g.strokes.length - 1;
      const moved = g.strokes[last]!.map(([x, y]): Point => [x + 0.25, y]);
      if (gradeStrokeInContext(moved, g.strokes[last]!, snapped(last)).ok) misplacedAccepted++;
    }
    expect(failures).toEqual([]);
    expect(misplacedAccepted).toBe(0);
  });

  it('rejects a later stroke in the wrong place relative to the earlier ones', () => {
    const accepted: string[] = [];
    for (const g of GLYPHS.filter((g) => g.strokes.length > 1)) {
      // Written at 1.3× size, shifted; the last stroke moved by a quarter of the character.
      const place = (s: readonly Point[], dx = 0): Point[] => s.map(([x, y]) => [x * 1.3 - 0.1 + dx, y * 1.3 - 0.12]);
      const drawn = g.strokes.map((s, i) => place(s, i === g.strokes.length - 1 ? 0.25 * 1.3 : 0));
      const r = gradeAll(drawn, g.strokes);
      if (r.index !== g.strokes.length - 1) accepted.push(`${g.id} (${r.index === -1 ? 'accepted' : `stroke ${r.index + 1} ${r.mistake}`})`);
    }
    expect(accepted).toEqual([]);
  });

  it('rejects a first stroke drawn backwards', () => {
    const rng = mulberry32(9);
    const accepted = GLYPHS.filter((g) => !isLoop(g.strokes[0]!))
      .filter((g) => {
        const drawn = writeCharacter(g.strokes, rng);
        drawn[0] = [...drawn[0]!].reverse();
        return gradeAll(drawn, g.strokes).index !== 0;
      })
      .map((g) => g.id);
    expect(accepted).toEqual([]);
  });

  it('rejects strokes in the wrong order when they look different', () => {
    const accepted: string[] = [];
    for (const g of GLYPHS.filter((g) => g.strokes.length > 1)) {
      const [a, b] = [g.strokes[0]!, g.strokes[1]!];
      const alike = resample(a, 32).reduce((sum, p, i) => sum + distance(p, resample(b, 32)[i]!), 0) / 32 < 0.15;
      if (!alike && gradeAll([b, a, ...g.strokes.slice(2)], g.strokes).index > 1) accepted.push(g.id);
    }
    expect(accepted).toEqual([]);
  });
});


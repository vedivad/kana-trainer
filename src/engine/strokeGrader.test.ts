import { describe, expect, it } from 'vitest';
import type { KanaStrokes } from '../types.ts';
import { type Point, distance, polylineLength, resample } from './geometry.ts';
import { mulberry32 } from './rng.ts';
import { type DrawnStroke, applyFit, containFit, gradeStroke, gradeStrokeInContext, writingFrame } from './strokeGrader.ts';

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

  it('accepts え after a short first stroke drawn long, and keeps the shown character in the box', () => {
    const e = GLYPHS.find((g) => g.id === 'h-e')!.strokes;
    const c = centroid(e[0]!);
    const tick = e[0]!.map(([x, y]): Point => [c[0] + (x - c[0]) * 2.2, c[1] + (y - c[1]) * 2.2]);
    expect(gradeStrokeInContext(tick, e[0]!, []).ok).toBe(true);
    expect(gradeStrokeInContext(e[1]!, e[1]!, [{ drawn: tick, expected: e[0]! }]).ok).toBe(true);
    const frame = writingFrame(tick, e[0]!, e);
    expect(e.flat().map((p) => applyFit(frame, p)).every(([x, y]) => x >= 0 && x <= 1 && y >= 0 && y <= 1)).toBe(true);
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

describe('containFit', () => {
  const square: Point[][] = [[[0.3, 0.3], [0.7, 0.7]]];
  it('leaves a fit that already fits alone', () => {
    expect(containFit({ scale: 1, offset: [0, 0] }, square)).toEqual({ scale: 1, offset: [0, 0] });
  });
  it('shifts a character that sticks out back inside', () => {
    const fit = containFit({ scale: 1, offset: [0.4, 0] }, square);
    expect(fit.scale).toBe(1);
    expect(applyFit(fit, [0.7, 0.7])[0]).toBeCloseTo(0.96);
  });
  it('shrinks a character too big for the box', () => {
    const fit = containFit({ scale: 3, offset: [-1, -1] }, square);
    expect(applyFit(fit, [0.3, 0.3])[0]).toBeCloseTo(0.04);
    expect(applyFit(fit, [0.7, 0.7])[0]).toBeCloseTo(0.96);
  });
});

describe('writingFrame', () => {
  const a = GLYPHS.find((g) => g.id === 'h-a')!.strokes;
  it('shows the first stroke where it was drawn, at its size', () => {
    const drawn = a[0]!.map(([x, y]): Point => [x * 1.2 - 0.05, y * 1.2 - 0.08]);
    const frame = writingFrame(drawn, a[0]!, a);
    expect(frame.scale).toBeCloseTo(1.2, 1);
    const shown = a[0]!.map((p) => applyFit(frame, p));
    expect(distance(centroid(shown), centroid(drawn))).toBeLessThan(0.01);
  });
  it('caps the size a lone stroke can set', () => {
    const tiny = a[0]!.map(([x, y]): Point => [0.5 + (x - 0.5) * 0.2, 0.5 + (y - 0.5) * 0.2]);
    expect(writingFrame(tiny, a[0]!, a).scale).toBe(0.5);
  });
});

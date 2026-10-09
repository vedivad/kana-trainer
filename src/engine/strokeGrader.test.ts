import { describe, expect, it } from 'vitest';
import type { KanaStrokes } from '../types.ts';
import { type Point, distance, polylineLength, resample } from './geometry.ts';
import { mulberry32 } from './rng.ts';
import { gradeStroke } from './strokeGrader.ts';

// Reference strokes: every single-character kana in public/strokes (built from KanjiVG).
const FILES = import.meta.glob<KanaStrokes>('../../public/strokes/*.json', { eager: true, import: 'default' });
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

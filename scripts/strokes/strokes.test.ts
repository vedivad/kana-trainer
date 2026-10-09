import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { KANA } from '../../src/data/kana.ts';
import { STROKE_POINTS } from '../../src/engine/config.ts';
import type { KanaStrokes } from '../../src/types.ts';
import { flattenPath, parsePath } from './svgPath.ts';

const ROOT = join(import.meta.dirname, '../..');
const load = (id: string): KanaStrokes => JSON.parse(readFileSync(join(ROOT, 'public/strokes', `${id}.json`), 'utf8'));

describe('svg path flattening', () => {
  it('parses implicit repeated curve arguments', () => {
    expect(parsePath('M1,2c1,1,2,2,3,3c1,1,2,2,3,3').map((c) => c.cmd)).toEqual(['M', 'c', 'c']);
    expect(parsePath('M0,0c1,0,2,0,3,0,1,0,2,0,3,0')).toHaveLength(3);
  });

  it('follows relative cubic curves from the current point', () => {
    const line = flattenPath('M10,10c0,0,10,0,10,0c0,0,0,10,0,10', 4);
    expect(line[0]).toEqual([10, 10]);
    expect(line.at(-1)).toEqual([20, 20]);
  });
});

describe('stroke data (public/strokes)', () => {
  it('exists for every kana, one glyph per character, with resampled strokes', () => {
    for (const kana of KANA) {
      expect(existsSync(join(ROOT, 'public/strokes', `${kana.id}.json`)), kana.id).toBe(true);
      const data = load(kana.id);
      expect(data.glyphs.map((g) => g.char).join(''), kana.id).toBe(kana.char);
      for (const stroke of data.glyphs.flatMap((g) => g.strokes)) {
        expect(stroke.points).toHaveLength(STROKE_POINTS);
        expect(stroke.points.flat().every((v) => v >= 0 && v <= 1)).toBe(true);
        expect(stroke.length).toBeGreaterThan(0);
      }
    }
  });

  it('uses the textbook stroke counts', () => {
    const counts = (id: string) => load(id).glyphs.map((g) => g.strokes.length);
    expect(counts('h-a')).toEqual([3]);
    expect(counts('h-ki')).toEqual([4]);
    expect(counts('h-sa')).toEqual([3]);
    expect(counts('h-so')).toEqual([1]);
    expect(counts('h-fu')).toEqual([4]);
    expect(counts('h-ri')).toEqual([2]);
    expect(counts('h-pa')).toEqual([4]); // は + handakuten
    expect(counts('k-tsu')).toEqual([3]);
    expect(counts('h-kya')).toEqual([4, 3]); // き + small ゃ
  });
});

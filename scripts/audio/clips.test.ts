import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from '../../src/data/audioManifest.json';
import { KANA } from '../../src/data/kana.ts';
import sentences from '../../src/data/sentences.json';
import { timeClipPieces } from '../../src/engine/clock.ts';
import { counterClipPieces } from '../../src/engine/counters.ts';
import { dateClipPieces } from '../../src/engine/dates.ts';
import { numberClipPieces } from '../../src/engine/numbers.ts';

const PUBLIC = join(import.meta.dirname, '../../public');

describe('audio clips', () => {
  it('has a non-empty clip on disk for every kana', () => {
    const clips: Record<string, { file: string }> = manifest.clips;
    for (const k of KANA) {
      const clip = clips[k.id];
      expect(clip, k.id).toBeDefined();
      const path = join(PUBLIC, clip!.file);
      expect(existsSync(path), path).toBe(true);
      expect(statSync(path).size, path).toBeGreaterThan(1000);
    }
  });

  it('has a clip on disk for every sentence, read as its romaji', () => {
    const clips: Record<string, { file: string; reading: string | null; override: boolean }> = manifest.clips;
    const norm = (s: string) => s.replace(/['\s]/g, '').replace(/ou/g, 'oo').replace(/ei/g, 'ee');
    for (const s of sentences) {
      const clip = clips[s.id];
      expect(clip, s.id).toBeDefined();
      expect(existsSync(join(PUBLIC, clip!.file)), s.id).toBe(true);
      if (!clip!.override) expect(norm(clip!.reading ?? ''), s.id).toBe(norm(s.romaji));
    }
  });

  it('has a clip on disk for every piece of a spoken time, number and date', () => {
    const clips: Record<string, { file: string }> = manifest.clips;
    for (const piece of [...timeClipPieces(), ...numberClipPieces(), ...dateClipPieces(), ...counterClipPieces()]) {
      const clip = clips[piece.id];
      expect(clip, piece.id).toBeDefined();
      const path = join(PUBLIC, clip!.file);
      expect(existsSync(path), path).toBe(true);
      expect(statSync(path).size, path).toBeGreaterThan(1000);
    }
  });

  it('credits the voice as its terms require', () => {
    expect(manifest.credit).toMatch(/^VOICEVOX:.+/);
  });

  it('read every generated kana clip as its romaji (the engine reading check)', () => {
    const clips: Record<string, { reading: string | null; override: boolean }> = manifest.clips;
    for (const k of KANA) {
      const clip = clips[k.id]!;
      if (!clip.override) expect(clip.reading, k.id).toBe(k.romaji.replace(/'/g, ''));
    }
  });
});

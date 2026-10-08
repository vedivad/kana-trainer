import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from '../../src/data/audioManifest.json';
import { KANA } from '../../src/data/kana.ts';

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

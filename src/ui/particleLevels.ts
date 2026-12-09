// Particles: the levels' names, and the level last chosen on this device.
import { type ParticleLevel, PARTICLE_LEVELS } from '../engine/particles.ts';

export const PARTICLE_LEVEL_INFO: Record<ParticleLevel, { name: string; example: string }> = {
  desu: { name: 'は, の and も', example: 'Who it is about, and whose' },
  doing: { name: 'を and で', example: 'What is done, and where' },
  going: { name: 'に and へ', example: 'Going somewhere, and when' },
  niDe: { name: 'に or で', example: 'Same place, different job' },
  ga: { name: 'が', example: 'What there is, and what is liked' },
  all: { name: 'と, and all together', example: 'With someone, and everything so far' },
};

const KEY = 'kana-trainer:particle-level';

export function loadParticleLevel(): ParticleLevel {
  try {
    const stored = localStorage.getItem(KEY);
    return PARTICLE_LEVELS.find((l) => l === stored) ?? 'desu';
  } catch {
    return 'desu';
  }
}

export function saveParticleLevel(level: ParticleLevel): void {
  try {
    localStorage.setItem(KEY, level);
  } catch {
    // Storage can be unavailable (private mode); remembering is a convenience.
  }
}

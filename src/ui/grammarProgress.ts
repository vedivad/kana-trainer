// The grammar course: what a learner has done with each point. Reading a
// lesson and going through its guided questions are remembered on this device
// (a prototype: like the levels last chosen, not yet in the database); how
// practice went is read from the drills' own logs.
import { getParticleAttempts, getVerbAttempts } from '../db/repo.ts';
import type { KanaDb } from '../db/schema.ts';
import { PARTICLES, VERBS } from '../engine/config.ts';
import { type GrammarChapter, type GrammarPoint, type PointProgress, allPoints } from '../engine/grammar.ts';
import { recentScore } from './drill.ts';

const KEY = 'kana-trainer:grammar-progress';

type Stored = Record<string, { read?: boolean; tried?: boolean }>;

function stored(): Stored {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return value && typeof value === 'object' ? (value as Stored) : {};
  } catch {
    return {};
  }
}

/** Remembers that a point's lesson was read, or its guided questions gone through. */
export function markPoint(pointId: string, step: 'read' | 'tried'): void {
  try {
    const all = stored();
    localStorage.setItem(KEY, JSON.stringify({ ...all, [pointId]: { ...all[pointId], [step]: true } }));
  } catch {
    // Storage can be unavailable (private mode); the steps then stay open.
  }
}

/** Every point's progress, by its id. */
export async function loadCourseProgress(db: KanaDb, course: readonly GrammarChapter[]): Promise<Map<string, PointProgress>> {
  const [verbs, particles] = await Promise.all([getVerbAttempts(db), getParticleAttempts(db)]);
  const steps = stored();
  const scoreOf = ({ target }: GrammarPoint) =>
    !target ? null : target.drill === 'verbs' ? recentScore(verbs, target.level, VERBS) : recentScore(particles, target.level, PARTICLES);
  return new Map(allPoints(course).map((point) => [point.id, { read: steps[point.id]?.read ?? false, tried: steps[point.id]?.tried ?? false, score: scoreOf(point) }]));
}

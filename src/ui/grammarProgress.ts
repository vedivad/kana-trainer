// The grammar course: what a learner has done with each point. Reading a
// lesson and going through its guided questions are remembered on this device
// (a prototype: like the levels last chosen, not yet in the database); how
// practice went is read from the drills' own logs.
import { getAdjectiveAttempts, getParticleAttempts, getVerbAttempts } from '../db/repo.ts';
import type { KanaDb } from '../db/schema.ts';
import { ADJECTIVES, COURSE_PRACTICE, PARTICLES, VERBS, VERB_PLAIN, VERB_TE } from '../engine/config.ts';
import { COURSE_STAGES, type CoursePointId } from '../engine/coursePractice.ts';
import { type GrammarChapter, type GrammarPoint, type PointProgress, NO_PROGRESS, allPoints, triedWell } from '../engine/grammar.ts';
import { recentScore } from './drill.ts';

const KEY = 'kana-trainer:grammar-progress';

type Stored = Record<string, { read?: boolean; tried?: boolean; triedWell?: boolean }>;

function stored(): Stored {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return value && typeof value === 'object' ? (value as Stored) : {};
  } catch {
    return {};
  }
}

/**
 * Remembers that a point's lesson was read, or its guided questions gone
 * through (with how many were right: a good go is kept, a later poor one
 * doesn't undo it).
 */
export function markPoint(pointId: string, step: 'read' | { right: number; total: number }): void {
  try {
    const all = stored();
    const was = all[pointId] ?? {};
    const now = step === 'read' ? { read: true } : { tried: true, triedWell: (was.triedWell ?? false) || triedWell(step.right, step.total) };
    localStorage.setItem(KEY, JSON.stringify({ ...all, [pointId]: { ...was, ...now } }));
  } catch {
    // Storage can be unavailable (private mode); the steps then stay open.
  }
}

const PLACE_KEY = 'kana-trainer:lesson-place';

/** Where a lesson was left: the furthest screen reached, and how its questions went (by beat index). */
export interface LessonPlace {
  screen: number;
  outcomes: Record<number, { correct: boolean; answer: string; missed: number[] }>;
}

function places(): Record<string, LessonPlace> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(PLACE_KEY) ?? '{}');
    return value && typeof value === 'object' ? (value as Record<string, LessonPlace>) : {};
  } catch {
    return {};
  }
}

/** Where the point's lesson was left, if it was left part of the way through. */
export const lessonPlace = (pointId: string): LessonPlace | null => places()[pointId] ?? null;

/** Remembers where the point's lesson is (null: finished, or started over). */
export function saveLessonPlace(pointId: string, place: LessonPlace | null): void {
  try {
    const all = places();
    if (place) all[pointId] = place;
    else delete all[pointId];
    localStorage.setItem(PLACE_KEY, JSON.stringify(all));
  } catch {
    // Without storage, a lesson starts from the beginning again.
  }
}

/** Every point's progress, by its id. */
export async function loadCourseProgress(db: KanaDb, course: readonly GrammarChapter[]): Promise<Map<string, PointProgress>> {
  const [verbs, particles, adjectives] = await Promise.all([getVerbAttempts(db), getParticleAttempts(db), getAdjectiveAttempts(db)]);
  const steps = stored();
  const scoreOf = ({ target }: GrammarPoint) => {
    if (!target) return null;
    switch (target.drill) {
      case 'verbs':
        return recentScore(verbs, target.level, VERBS);
      case 'particles':
        return recentScore(particles, target.level, PARTICLES);
      case 'adjectives':
        return recentScore(adjectives, target.level, ADJECTIVES);
      case 'verbTe':
        return recentScore(verbs, target.level, VERB_TE);
      case 'verbPlain':
        return recentScore(verbs, target.level, VERB_PLAIN);
      case 'course':
        return recentScore(particles, target.level, COURSE_PRACTICE);
    }
  };
  return new Map(allPoints(course).map((point) => [point.id, { read: steps[point.id]?.read ?? false, tried: steps[point.id]?.tried ?? false, triedWell: steps[point.id]?.triedWell ?? false, score: scoreOf(point) }]));
}

/** The points of the new course practised by generated rounds that are learned so far (their lesson done, or practised), in course order: what a mixed round mixes. */
export const learnedPoints = (progress: ReadonlyMap<string, PointProgress>): CoursePointId[] =>
  COURSE_STAGES.map((s) => s.point).filter((id) => {
    const p = progress.get(id) ?? NO_PROGRESS;
    return p.read || p.score !== null;
  });

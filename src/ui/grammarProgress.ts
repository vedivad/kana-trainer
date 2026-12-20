// The grammar course: what a learner has done with each point. Lessons read,
// guided questions gone through and where a lesson was left are in the
// database (`grammarProgress`, so they are exported, reset and synced); how
// practice went is read from the drills' own logs.
import { getAdjectiveAttempts, getGrammarProgress, getParticleAttempts, getVerbAttempts, updateGrammarProgress } from '../db/repo.ts';
import type { KanaDb } from '../db/schema.ts';
import { ADJECTIVES, COURSE_PRACTICE, PARTICLES, VERBS, VERB_PLAIN, VERB_TE } from '../engine/config.ts';
import { COURSE_STAGES, type CoursePointId } from '../engine/coursePractice.ts';
import { type GrammarChapter, type GrammarPoint, type PointProgress, NO_PROGRESS, allPoints, triedWell } from '../engine/grammar.ts';
import type { LessonPlace } from '../types.ts';
import { recentScore } from './drill.ts';

export type { LessonPlace };

/** A point's progress, and where its lesson was left. */
export type CourseProgress = PointProgress & { place: LessonPlace | null };

/**
 * Remembers that a point's lesson was read, or its guided questions gone
 * through (with how many were right: a good go is kept, a later poor one
 * doesn't undo it).
 */
export async function markPoint(db: KanaDb, pointId: string, step: 'read' | { right: number; total: number }, now = new Date()): Promise<void> {
  await updateGrammarProgress(db, pointId, step === 'read' ? { read: true } : { tried: true, triedWell: triedWell(step.right, step.total) }, now);
}

/** Remembers where the point's lesson is (null: finished, or started over). */
export async function saveLessonPlace(db: KanaDb, pointId: string, place: LessonPlace | null, now = new Date()): Promise<void> {
  await updateGrammarProgress(db, pointId, { place }, now);
}

const OLD_KEY = 'kana-trainer:grammar-progress';
const OLD_PLACE_KEY = 'kana-trainer:lesson-place';

/** Progress kept in localStorage before it moved into the database: moved there once, then removed. */
async function moveOldProgress(db: KanaDb): Promise<void> {
  let marks: Record<string, { read?: boolean; tried?: boolean; triedWell?: boolean }> = {};
  let places: Record<string, LessonPlace> = {};
  try {
    const m = localStorage.getItem(OLD_KEY);
    const p = localStorage.getItem(OLD_PLACE_KEY);
    if (m === null && p === null) return;
    marks = (JSON.parse(m ?? '{}') ?? {}) as typeof marks;
    places = (JSON.parse(p ?? '{}') ?? {}) as typeof places;
  } catch {
    // Unreadable: nothing to move.
  }
  const now = new Date();
  for (const id of new Set([...Object.keys(marks), ...Object.keys(places)])) {
    const mark = marks[id] ?? {};
    await updateGrammarProgress(
      db,
      id,
      {
        ...(mark.read ? { read: true } : {}),
        ...(mark.tried ? { tried: true } : {}),
        ...(mark.triedWell ? { triedWell: true } : {}),
        ...(places[id] ? { place: places[id] } : {}),
      },
      now,
    );
  }
  try {
    localStorage.removeItem(OLD_KEY);
    localStorage.removeItem(OLD_PLACE_KEY);
  } catch {
    // Left in place, it is moved again next time; moving only adds.
  }
}

/** Every point's progress, by its id. */
export async function loadCourseProgress(db: KanaDb, course: readonly GrammarChapter[]): Promise<Map<string, CourseProgress>> {
  await moveOldProgress(db);
  const [verbs, particles, adjectives, stored] = await Promise.all([getVerbAttempts(db), getParticleAttempts(db), getAdjectiveAttempts(db), getGrammarProgress(db)]);
  const steps = new Map(stored.map((r) => [r.pointId, r]));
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
  return new Map(
    allPoints(course).map((point) => {
      const step = steps.get(point.id);
      return [point.id, { read: step?.read ?? false, tried: step?.tried ?? false, triedWell: step?.triedWell ?? false, place: step?.place ?? null, begun: (step?.place ?? null) !== null, score: scoreOf(point) }];
    }),
  );
}

/** The points of the new course practised by generated rounds that are learned so far (their lesson done, or practised), in course order: what a mixed round mixes. */
export const learnedPoints = (progress: ReadonlyMap<string, PointProgress>): CoursePointId[] =>
  COURSE_STAGES.map((s) => s.point).filter((id) => {
    const p = progress.get(id) ?? NO_PROGRESS;
    return p.read || p.score !== null;
  });

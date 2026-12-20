// The grammar course: small points in a textbook's order, across word classes.
// A point is learned in three steps: read its lesson, try a few guided
// questions, then practise it in the drill that asks for it (a level of Verbs,
// of Particles, …). This file is the course's shape and what follows from a
// learner's progress; the points themselves are in data/grammarCourse.ts.
import type { AdjectiveLevel } from './adjectives.ts';
import { GRAMMAR } from './config.ts';
import type { ParticleLevel } from './particles.ts';
import { matchTypedForm, typedForms } from './lesson.ts';
import { type Rng, shuffle } from './rng.ts';
import type { PlainLevel } from './verbPlain.ts';
import type { TeLevel } from './verbTe.ts';
import type { VerbLevel } from './verbs.ts';

/** The drill, and its level, that practises a point. */
export type PointTarget = { drill: 'verbs'; level: VerbLevel } | { drill: 'particles'; level: ParticleLevel } | { drill: 'adjectives'; level: AdjectiveLevel } | { drill: 'verbTe'; level: TeLevel } | { drill: 'verbPlain'; level: PlainLevel }
  /** The course's own generated round (engine/coursePractice.ts), logged under `course:<point id>`. */
  | { drill: 'course'; level: string };

/**
 * A guided question, asked once right after the lesson. Low stakes: nothing
 * is logged, and a wrong answer shows `why`.
 * 'pick': one of a few options (Japanese or English) is tapped.
 * 'type': the answer is typed in romaji; `answer` is its kana.
 */
export type TryQuestion =
  | { kind: 'pick'; ask: string; shown?: string; options: readonly string[]; answer: number; why: string }
  | { kind: 'type'; ask: string; shown: string; answer: string; why: string };

export interface GrammarPoint {
  id: string;
  title: string;
  /** One line under the title: what the point is about. */
  summary: string;
  /**
   * The drill level that practises it; null where no round fits the point by
   * itself (yet), and the point is read and tried only.
   */
  target: PointTarget | null;
  /** Where there is no round: why, and where the point is practised instead. Shown after Try. */
  noRound?: string;
  tries: readonly TryQuestion[];
  /**
   * Taught by an interactive lesson (engine/lesson.ts), which takes the place
   * of Read and Try: explanations and questions in one go (data/chapter1.ts,
   * data/chapter5.ts).
   */
  interactive?: boolean;
  /**
   * A sentence the learner can say once the lesson is done, for the Grammar
   * tab's Today card: marked text (the point's particles and endings are shown
   * in the accent colour) and its English.
   */
  sample?: { ja: string; en: string };
}

export interface GrammarChapter {
  id: string;
  /** Its number in the planned 15-chapter course, for a chapter taught the new way (the first course numbers its chapters by their place). */
  number?: number;
  title: string;
  points: readonly GrammarPoint[];
}

export const allPoints = (course: readonly GrammarChapter[]): GrammarPoint[] => course.flatMap((chapter) => chapter.points);
export const pointById = (course: readonly GrammarChapter[], id: string): GrammarPoint | undefined => allPoints(course).find((p) => p.id === id);

// ---- Try ----

/** Options that speak of the others ("Both") stay last; they make no sense higher up. */
const STAYS_LAST = /^(both|neither)$/i;

/**
 * The order a pick's options are shown in, as their indices: shuffled, so the
 * right one isn't where it was written (often first).
 */
export function optionOrder(question: Extract<TryQuestion, { kind: 'pick' }>, rng: Rng): number[] {
  const indices = question.options.map((_, i) => i);
  const last = indices.filter((i) => STAYS_LAST.test(question.options[i]!));
  return [...shuffle(rng, indices.filter((i) => !last.includes(i))), ...last];
}

/** Every answer a typed question takes, in kana and romaji: its own first, then the forms that mean the same (じゃありません for じゃないです, …). */
export const typedAnswers = (question: Extract<TryQuestion, { kind: 'type' }>): { kana: string; romaji: string }[] => typedForms(question.answer);

/** Which of a typed question's answers was typed (in romaji, or in kana), or null. */
export const matchTyped = (question: Extract<TryQuestion, { kind: 'type' }>, typed: string): string | null => matchTypedForm(question.answer, typed);

/** A pick is right by its index; typed romaji (or kana) only as an exact match of an answer it takes (spacing and case are free). */
export function gradeTry(question: TryQuestion, answer: number | string): boolean {
  if (question.kind === 'pick') return answer === question.answer;
  return typeof answer === 'string' && matchTyped(question, answer) !== null;
}

// ---- Progress ----

/** The three steps of a point, in order. */
export type PointStep = 'read' | 'try' | 'practise';
export const POINT_STEPS: readonly PointStep[] = ['read', 'try', 'practise'];

export interface PointProgress {
  /** The lesson was read to its end. */
  read: boolean;
  /** The guided questions were gone through. */
  tried: boolean;
  /** Most of them were answered right, in one go at least once (`triedWell`). */
  triedWell: boolean;
  /** How the latest round of its level went; null before any. */
  score: { right: number; total: number; passed: boolean } | null;
  /** Its lesson was started and left part of the way through. */
  begun?: boolean;
}

export const NO_PROGRESS: PointProgress = { read: false, tried: false, triedWell: false, score: null };

/** Whether a go through a point's guided questions counts: most of them right. */
export const triedWell = (right: number, total: number): boolean => total > 0 && right >= Math.ceil(total * GRAMMAR.tryPassShare - 1e-9);

/** The steps a point has: practise only where a drill level practises it. */
export const pointSteps = (point: GrammarPoint): readonly PointStep[] =>
  point.interactive ? ['read', 'practise'] : point.target ? POINT_STEPS : POINT_STEPS.filter((step) => step !== 'practise');

/**
 * A step is done once read, tried, or practised to a passed round. For a point
 * without a round, Try is its check, so it is done only when tried well.
 */
export function stepDone(point: GrammarPoint, step: PointStep, progress: PointProgress): boolean {
  if (step === 'read') return progress.read;
  if (step === 'try') return point.target ? progress.tried : progress.triedWell;
  return progress.score?.passed ?? false;
}

/** The point's first step not done yet; null once all are. */
export function nextStep(point: GrammarPoint, progress: PointProgress): PointStep | null {
  return pointSteps(point).find((step) => !stepDone(point, step, progress)) ?? null;
}

/**
 * Where a point stands: 'new' (nothing yet), 'learning' (begun), 'solid' (its
 * latest round passed; for a point without a round, most of its questions
 * answered right in one go).
 * Someone who came from the drills has practised without reading: that is
 * solid too, the lesson stays on offer.
 */
export type PointStatus = 'new' | 'learning' | 'solid';
export function pointStatus(point: GrammarPoint, progress: PointProgress): PointStatus {
  if (point.target ? progress.score?.passed : progress.triedWell) return 'solid';
  return progress.read || progress.tried || progress.begun || progress.score ? 'learning' : 'new';
}

/** The point to go on with: the first in course order that isn't solid; null when all are. */
export function nextPoint(course: readonly GrammarChapter[], progressOf: (point: GrammarPoint) => PointProgress): GrammarPoint | null {
  return allPoints(course).find((point) => pointStatus(point, progressOf(point)) !== 'solid') ?? null;
}

/**
 * What the Grammar tab's Today card offers, for the chapters taught the new
 * way: the next point that isn't solid, to learn (its lesson not done yet) or
 * to practise; once every point is solid, nothing new (a mixed round, if any).
 */
export type GrammarToday = { kind: 'learn' | 'practise'; point: GrammarPoint } | { kind: 'caughtUp' };
export function grammarToday(course: readonly GrammarChapter[], progressOf: (point: GrammarPoint) => PointProgress): GrammarToday {
  const point = nextPoint(course, progressOf);
  if (!point) return { kind: 'caughtUp' };
  return { kind: progressOf(point).read ? 'practise' : 'learn', point };
}

/** About how long a lesson takes: a minute for every three screens, two at least. */
export const lessonMinutes = (screens: number): number => Math.max(2, Math.round(screens / 3));

/**
 * A chapter's points that a search finds: those whose title or summary has
 * the text in it (case and spacing aside), or all of them when the chapter's
 * title has it. An empty search finds every point.
 */
/**
 * Everything written in a lesson or its questions, as one lower-case text to
 * search: every string in it, marked text solved (がっこう[に|へ] → がっこうに).
 */
export function searchableText(value: unknown): string {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === 'string') out.push(v.replace(/\[-[^\]]*\]/g, '').replace(/\[([^\]|]*)[^\]]*\]/g, '$1'));
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(value);
  return out.join('\n').toLowerCase();
}

/**
 * The points whose lesson has the query anywhere in it (a word, an example,
 * a form: はたち, なんさい, かえります), for when no title or summary has it.
 * Spacing is ignored, since kana are written with spaces between words.
 */
export function searchPointContents(chapter: GrammarChapter, query: string, textOf: (point: GrammarPoint) => string): readonly GrammarPoint[] {
  const squash = (s: string) => s.toLowerCase().replace(/\s+/g, '');
  const q = squash(query);
  if (q === '') return [];
  return chapter.points.filter((p) => squash(textOf(p)).includes(q));
}

export function searchPoints(chapter: GrammarChapter, query: string): readonly GrammarPoint[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, ' ');
  if (q === '' || chapter.title.toLowerCase().includes(q)) return chapter.points;
  return chapter.points.filter((p) => `${p.title} ${p.summary}`.toLowerCase().replace(/\s+/g, ' ').includes(q));
}

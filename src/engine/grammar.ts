// The grammar course: small points in a textbook's order, across word classes.
// A point is learned in three steps: read its lesson, try a few guided
// questions, then practise it in the drill that asks for it (a level of Verbs,
// of Particles, …). This file is the course's shape and what follows from a
// learner's progress; the points themselves are in data/grammarCourse.ts.
import type { AdjectiveLevel } from './adjectives.ts';
import { GRAMMAR } from './config.ts';
import type { ParticleLevel } from './particles.ts';
import { normalizeRomajiAnswer, squash } from './pieces.ts';
import { type Rng, shuffle } from './rng.ts';
import { toRomaji } from './romaji.ts';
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
   * of Read and Try: explanations and questions in one go. A prototype, for
   * chapter 5 (data/chapter5.ts).
   */
  interactive?: boolean;
  /** The lesson's question in a few large characters, for the Grammar tab's Today card ("に or で?"). */
  hook?: string;
}

export interface GrammarChapter {
  id: string;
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

/**
 * The other polite negatives, which mean the same as the forms the lessons
 * teach (as the Adjectives drill accepts them): じゃありません for じゃないです,
 * では for じゃ, くありません for くないです, and their pasts. Each with its
 * romaji, since the は of では is the particle (dewa).
 */
const ALSO_RIGHT: readonly [string, readonly (readonly [string, string])[]][] = [
  ['じゃなかったです', [['じゃありませんでした', 'ja arimasen deshita'], ['ではなかったです', 'dewa nakatta desu'], ['ではありませんでした', 'dewa arimasen deshita']]],
  ['じゃないです', [['じゃありません', 'ja arimasen'], ['ではないです', 'dewa nai desu'], ['ではありません', 'dewa arimasen']]],
  ['くなかったです', [['くありませんでした', 'ku arimasen deshita']]],
  ['くないです', [['くありません', 'ku arimasen']]],
];

/** Every answer a typed question takes, in kana and romaji: its own first, then the forms that mean the same. */
export function typedAnswers(question: Extract<TryQuestion, { kind: 'type' }>): { kana: string; romaji: string }[] {
  const own = { kana: question.answer, romaji: toRomaji(question.answer) };
  const rule = ALSO_RIGHT.find(([ending]) => question.answer.endsWith(ending));
  if (!rule) return [own];
  const stem = question.answer.slice(0, -rule[0].length);
  return [own, ...rule[1].map(([kana, romaji]) => ({ kana: stem + kana, romaji: toRomaji(stem) + romaji }))];
}

/** Which of a typed question's answers was typed (in romaji, or in kana), or null. */
export function matchTyped(question: Extract<TryQuestion, { kind: 'type' }>, typed: string): string | null {
  const given = squash(normalizeRomajiAnswer(typed));
  return typedAnswers(question).find((a) => given === squash(a.romaji) || given === squash(a.kana))?.kana ?? null;
}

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
  return progress.read || progress.tried || progress.score ? 'learning' : 'new';
}

/** The point to go on with: the first in course order that isn't solid; null when all are. */
export function nextPoint(course: readonly GrammarChapter[], progressOf: (point: GrammarPoint) => PointProgress): GrammarPoint | null {
  return allPoints(course).find((point) => pointStatus(point, progressOf(point)) !== 'solid') ?? null;
}

/**
 * What the Grammar tab's Today card offers, for a chapter taught the new way:
 * the next point that isn't solid, to learn (its lesson not done yet) or to
 * practise; once every point is solid, nothing new (a mixed round, if any).
 */
export type GrammarToday = { kind: 'learn' | 'practise'; point: GrammarPoint } | { kind: 'caughtUp' };
export function grammarToday(chapter: GrammarChapter, progressOf: (point: GrammarPoint) => PointProgress): GrammarToday {
  const point = nextPoint([chapter], progressOf);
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
export function searchPoints(chapter: GrammarChapter, query: string): readonly GrammarPoint[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, ' ');
  if (q === '' || chapter.title.toLowerCase().includes(q)) return chapter.points;
  return chapter.points.filter((p) => `${p.title} ${p.summary}`.toLowerCase().replace(/\s+/g, ' ').includes(q));
}

// The chapters of the planned course built so far, taught the new way (an
// interactive lesson, then generated practice): chapters 1, 2 and 5.
// Chapters 3 and 4 come next; until then the first course (data/grammarCourse.ts)
// teaches what chapter 5 builds on. A chapter of the first course that the new
// one covers leaves its list (MORE_LESSONS).
import type { GrammarChapter, GrammarPoint } from '../engine/grammar.ts';
import type { Lesson } from '../engine/lesson.ts';
import { CHAPTER_1, CHAPTER_1_LESSONS } from './chapter1.ts';
import { CHAPTER_2, CHAPTER_2_LESSONS } from './chapter2.ts';
import { CHAPTER_5, CHAPTER_5_LESSONS } from './chapter5.ts';

export const NEW_COURSE: readonly GrammarChapter[] = [CHAPTER_1, CHAPTER_2, CHAPTER_5];

/** Every lesson of the new course, by point id. */
export const COURSE_LESSONS: Readonly<Record<string, Lesson>> = { ...CHAPTER_1_LESSONS, ...CHAPTER_2_LESSONS, ...CHAPTER_5_LESSONS };

/** The chapter a point of the new course is in. */
export const chapterOf = (point: GrammarPoint): GrammarChapter | undefined => NEW_COURSE.find((c) => c.points.includes(point));

/** "1 · Introducing yourself". */
export const chapterLabel = (chapter: GrammarChapter): string => `${chapter.number} · ${chapter.title}`;

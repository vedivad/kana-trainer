// The Grammar tab's Reference: every point of the course, to look up, by
// chapter and with a search field. A point opens its notes in a sheet: the
// written notes of a point taught the new way, the lesson of one from the
// first course. Nothing is logged; reading here marks no lesson as read.
import { useMemo, useState } from 'react';
import { COURSE_LESSONS, NEW_COURSE } from '../../data/newCourse.ts';
import { GRAMMAR_COURSE } from '../../data/grammarCourse.ts';
import type { GrammarChapter, GrammarPoint } from '../../engine/grammar.ts';
import { searchPointContents, searchPoints, searchableText } from '../../engine/grammar.ts';
import { DrillHeader, Ja } from '../components/Drill.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { useStepKeys } from '../keys.ts';
import { navigate } from '../router.ts';
import { CourseNotes } from './CourseNotes.tsx';
import { GrammarLesson } from './GrammarLessons.tsx';

const BACK = '#/grammar';
const LABEL = 'text-sm font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400';

/** The chapters as the reference shows them: the course's first, with their numbers, then the first course's as more lessons, without (their own numbers would clash with the course's). */
const PARTS: readonly { name: string; chapters: readonly { number?: number; chapter: GrammarChapter }[] }[] = [
  { name: 'Course', chapters: NEW_COURSE.map((chapter) => ({ number: chapter.number!, chapter })) },
  { name: 'More lessons', chapters: GRAMMAR_COURSE.map((chapter) => ({ chapter })) },
];

/** What a point's lesson says, to search: a lesson taught the new way, else the first course's guided questions (its lessons are pages, not data). */
const TEXT = new Map<string, string>();
const textOf = (point: GrammarPoint): string => {
  let text = TEXT.get(point.id);
  if (text === undefined) {
    text = searchableText([point.sample, COURSE_LESSONS[point.id] ?? point.tries]);
    TEXT.set(point.id, text);
  }
  return text;
};

export function GrammarReferenceScreen() {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<GrammarPoint | null>(null);
  useStepKeys((key) => {
    if (key === 'Escape' && !open) navigate(BACK);
  });
  // Titles and summaries first; where none has the query, what the lessons say.
  const { parts, inLessons } = useMemo(() => {
    const by = (search: (chapter: GrammarChapter) => readonly GrammarPoint[]) =>
      PARTS.map((part) => ({
        ...part,
        chapters: part.chapters.map((c) => ({ ...c, points: search(c.chapter) })).filter((c) => c.points.length > 0),
      })).filter((part) => part.chapters.length > 0);
    const titled = by((chapter) => searchPoints(chapter, query));
    if (titled.length > 0) return { parts: titled, inLessons: false };
    return { parts: by((chapter) => searchPointContents(chapter, query, textOf)), inLessons: true };
  }, [query]);
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 pt-3 pb-6">
      <DrillHeader title="Reference" onExit={() => navigate(BACK)} />
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search: に, past, なんさい …"
        aria-label="Search the grammar points"
        className="w-full rounded-2xl bg-white px-4 py-3 ring-1 ring-stone-200 placeholder:text-stone-400 focus:ring-2 focus:ring-accent-600 focus:outline-none dark:bg-stone-800/60 dark:ring-stone-700"
      />
      {parts.length === 0 && <p className="text-stone-500 dark:text-stone-400">Nothing in the lessons matches “{query}”.</p>}
      {parts.length > 0 && inLessons && <p className="text-sm text-stone-500 dark:text-stone-400">No title has “{query}”; these lessons use it.</p>}
      {parts.map((part) => (
        <section key={part.name} className="flex flex-col gap-2">
          <h2 className={LABEL}>{part.name}</h2>
          <div className="flex flex-col gap-3 rounded-3xl bg-white p-2 ring-1 ring-stone-200 sm:p-3 dark:bg-stone-800/60 dark:ring-stone-700">
            {part.chapters.map(({ number, chapter, points }) => (
              <div key={chapter.id}>
                <p className="px-2 pt-1 font-semibold">
                  {number !== undefined && `${number} · `}
                  {chapter.title}
                </p>
                <ul>
                  {points.map((point) => (
                    <li key={point.id}>
                      <button type="button" onClick={() => setOpen(point)} className="flex w-full flex-col rounded-lg px-2 py-2 text-left hover:bg-stone-100 dark:hover:bg-stone-700/40">
                        <span>
                          <Ja wrap>{point.title}</Ja>
                        </span>
                        <span className="text-xs text-stone-500 dark:text-stone-400">
                          <Ja wrap>{point.summary}</Ja>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ))}
      {open && (
        <Sheet title="Notes" onClose={() => setOpen(null)}>
          <h3 className="text-xl font-semibold">
            <Ja wrap>{open.title}</Ja>
          </h3>
          {open.interactive ? <CourseNotes pointId={open.id} /> : <GrammarLesson pointId={open.id} />}
        </Sheet>
      )}
    </main>
  );
}

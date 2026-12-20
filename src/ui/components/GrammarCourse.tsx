import { useEffect, useState } from 'react';
import { GRAMMAR_COURSE } from '../../data/grammarCourse.ts';
import { db } from '../../db/instance.ts';
import { type GrammarPoint, type PointProgress, type PointStatus, NO_PROGRESS, nextPoint, pointStatus } from '../../engine/grammar.ts';
import { loadCourseProgress } from '../grammarProgress.ts';
import { navigate } from '../router.ts';
import { Ja } from './Drill.tsx';

const STATUS_WORD: Record<PointStatus, string> = { new: 'new', learning: 'begun', solid: 'solid' };

/** A point's status as a dot: green when solid, amber once begun, an empty ring while new. */
export function Dot({ status }: { status: PointStatus }) {
  const look =
    status === 'solid'
      ? 'bg-emerald-500 ring-emerald-500'
      : status === 'learning'
        ? 'bg-amber-400 ring-amber-400 dark:bg-amber-500 dark:ring-amber-500'
        : 'ring-stone-400 dark:ring-stone-500';
  return <span className={`inline-block size-2.5 shrink-0 rounded-full ring-[1.5px] ring-inset ${look}`} aria-hidden />;
}

/**
 * A point of a chapter as a row: its dot, title and summary, and "next" on
 * the one to go on with. Opens the point's page.
 */
export function PointRow({ point, status, next, hover }: { point: GrammarPoint; status: PointStatus; next: boolean; hover: string }) {
  return (
    <li>
      <button
        type="button"
        onClick={() => navigate(`#/grammar/${point.id}`)}
        aria-label={`${point.title}, ${STATUS_WORD[status]}${next ? ', next' : ''}`}
        className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left ${hover}`}
      >
        <Dot status={status} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={next ? 'font-semibold' : ''}>
            <Ja wrap>{point.title}</Ja>
          </span>
          <span className="text-xs text-stone-500 dark:text-stone-400">
            <Ja wrap>{point.summary}</Ja>
          </span>
        </span>
        {next && <span className="text-xs font-semibold text-accent-700 dark:text-accent-400">next</span>}
      </button>
    </li>
  );
}

/**
 * The first version of the grammar course, on the Grammar tab under the
 * course as "More lessons", folded as a whole at first (an outside review:
 * two courses with their own numbering side by side were the tab's most
 * confusing part). Unfolded: one card, its chapters as plain
 * headings with how many points are solid, all folded at first (the
 * chapter being worked on in bold). A chapter unfolds to its points, each
 * with a dot and "next" on the one to go on with. One chapter is unfolded
 * at a time: tapping another's heading unfolds it
 * and folds the one that was open; tapping the open one folds it. A point opens its
 * page. Three layouts came before and were busier: every chapter open with
 * status words and a button, the open chapter over a row per chapter, and a
 * single card with only the next point.
 */
export function GrammarCourse() {
  /** Null until read, so no status shows that isn't the learner's. */
  const [progress, setProgress] = useState<Map<string, PointProgress> | null>(null);
  /** The chapter unfolded; null when all are folded, as at first (chapter 5, above it, is where the course goes on). */
  const [openId, setOpenId] = useState<string | null>(null);
  /** The whole section, folded at first: the course above is where to go on. */
  const [shownAll, setShownAll] = useState(false);
  useEffect(() => {
    let cancelled = false;
    loadCourseProgress(db, GRAMMAR_COURSE).then((p) => !cancelled && setProgress(p), console.error);
    return () => {
      cancelled = true;
    };
  }, []);

  const statusOf = (point: GrammarPoint) => pointStatus(point, progress?.get(point.id) ?? NO_PROGRESS);
  const next = progress && nextPoint(GRAMMAR_COURSE, (p) => progress.get(p.id) ?? NO_PROGRESS);
  const shown = openId;
  const toggle = (id: string) => setOpenId(shown === id ? null : id);
  return (
    <section className="flex flex-col gap-3">
      <button type="button" onClick={() => setShownAll(!shownAll)} aria-expanded={shownAll} className="flex flex-col gap-0.5 text-left">
        <span className="flex items-center gap-2 text-sm font-semibold tracking-wider text-stone-500 uppercase dark:text-stone-400">
          More lessons
          <span className={`text-base leading-none ${shownAll ? 'rotate-90' : ''}`} aria-hidden>
            ›
          </span>
        </span>
        <span className="text-sm text-stone-500 dark:text-stone-400">Verbs, adjectives and particles, until the course gets to them.</span>
      </button>
      {progress && shownAll && (
        <ol className="flex flex-col rounded-3xl bg-white p-2 ring-1 ring-stone-200 sm:p-3 dark:bg-stone-800/60 dark:ring-stone-700">
          {GRAMMAR_COURSE.map((chapter) => {
            const current = next !== null && chapter.points.includes(next);
            const open = chapter.id === shown;
            const solid = chapter.points.filter((p) => statusOf(p) === 'solid').length;
            return (
              <li key={chapter.id}>
                <button
                  type="button"
                  onClick={() => toggle(chapter.id)}
                  aria-expanded={open}
                  className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-stone-100 dark:hover:bg-stone-700/40"
                >
                  <span className={`flex-1 ${current ? 'font-semibold' : 'font-medium'}`}>
                    {chapter.title}
                  </span>
                  <span className="text-sm text-stone-500 tabular-nums dark:text-stone-400">
                    {solid}/{chapter.points.length}
                  </span>
                  <span className={`text-stone-400 ${open ? 'rotate-90' : ''}`} aria-hidden>
                    ›
                  </span>
                </button>
                {open && (
                  <ol className="mb-2 ml-4 border-l-2 border-stone-200 pl-2 dark:border-stone-700">
                    {chapter.points.map((point) => (
                      <PointRow key={point.id} point={point} status={statusOf(point)} next={point === next} hover="hover:bg-stone-100 dark:hover:bg-stone-700/40" />
                    ))}
                  </ol>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

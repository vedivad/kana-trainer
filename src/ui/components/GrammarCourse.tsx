import { useEffect, useState } from 'react';
import { CHAPTER_5 } from '../../data/chapter5.ts';
import { GRAMMAR_COURSE } from '../../data/grammarCourse.ts';
import { db } from '../../db/instance.ts';
import { type GrammarPoint, type PointProgress, type PointStatus, NO_PROGRESS, nextPoint, pointStatus } from '../../engine/grammar.ts';
import { loadCourseProgress } from '../grammarProgress.ts';
import { navigate } from '../router.ts';
import { Ja } from './Drill.tsx';

const STATUS_WORD: Record<PointStatus, string> = { new: 'new', learning: 'begun', solid: 'solid' };

/** A point's status as a dot: green when solid, amber once begun, an empty ring while new. */
function Dot({ status }: { status: PointStatus }) {
  const look =
    status === 'solid'
      ? 'bg-emerald-500 ring-emerald-500'
      : status === 'learning'
        ? 'bg-amber-400 ring-amber-400 dark:bg-amber-500 dark:ring-amber-500'
        : 'ring-stone-400 dark:ring-stone-500';
  return <span className={`inline-block size-2.5 shrink-0 rounded-full ring-[1.5px] ring-inset ${look}`} aria-hidden />;
}

/**
 * The grammar course on the Language tab: one card, its chapters as plain
 * headings with how many points are solid. The chapter being worked on is
 * unfolded, its points each with a dot and "next" on the one to go on with.
 * One chapter is unfolded at a time: tapping another's heading unfolds it
 * and folds the one that was open; tapping the open one folds it. A point opens its
 * page. Three layouts came before and were busier: every chapter open with
 * status words and a button, the open chapter over a row per chapter, and a
 * single card with only the next point.
 */
export function GrammarCourse() {
  /** Null until read, so no status shows that isn't the learner's. */
  const [progress, setProgress] = useState<Map<string, PointProgress> | null>(null);
  /** The chapter unfolded: undefined until a heading is tapped (then the current chapter), null when all are folded. */
  const [openId, setOpenId] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    loadCourseProgress(db, [...GRAMMAR_COURSE, CHAPTER_5]).then((p) => !cancelled && setProgress(p), console.error);
    return () => {
      cancelled = true;
    };
  }, []);

  const statusOf = (point: GrammarPoint) => pointStatus(point, progress?.get(point.id) ?? NO_PROGRESS);
  const next = progress && nextPoint(GRAMMAR_COURSE, (p) => progress.get(p.id) ?? NO_PROGRESS);
  const currentId = next ? GRAMMAR_COURSE.find((c) => c.points.includes(next))?.id : undefined;
  const shown = openId === undefined ? currentId : openId;
  const toggle = (id: string) => setOpenId(shown === id ? null : id);
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold tracking-wider text-stone-500 uppercase dark:text-stone-400">Grammar course</h2>
      {progress && (
        <div className="rounded-3xl bg-accent-50 p-2 ring-1 ring-accent-200 sm:p-3 dark:bg-accent-900/20 dark:ring-accent-800/60">
          <p className="px-2 pt-1 font-semibold">New lessons: 5 · {CHAPTER_5.title}</p>
          <p className="px-2 pb-1 text-sm text-stone-600 dark:text-stone-300">A prototype of the planned course: lessons with questions as you go, then practice with new sentences every round.</p>
          <ol>
            {CHAPTER_5.points.map((point) => {
              const status = statusOf(point);
              return (
                <li key={point.id}>
                  <button
                    type="button"
                    onClick={() => navigate(`#/grammar/${point.id}`)}
                    aria-label={`${point.title}, ${STATUS_WORD[status]}`}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-accent-100/60 dark:hover:bg-accent-900/30"
                  >
                    <Dot status={status} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span>
                        <Ja wrap>{point.title}</Ja>
                      </span>
                      <span className="text-xs text-stone-500 dark:text-stone-400">
                        <Ja wrap>{point.summary}</Ja>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      )}
      {progress && (
        <ol className="flex flex-col rounded-3xl bg-white p-2 ring-1 ring-stone-200 sm:p-3 dark:bg-stone-800/60 dark:ring-stone-700">
          {GRAMMAR_COURSE.map((chapter, i) => {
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
                    {i + 1} · {chapter.title}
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
                    {chapter.points.map((point) => {
                      const status = statusOf(point);
                      return (
                        <li key={point.id}>
                          <button
                            type="button"
                            onClick={() => navigate(`#/grammar/${point.id}`)}
                            aria-label={`${point.title}, ${STATUS_WORD[status]}${point === next ? ', next' : ''}`}
                            className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-stone-100 dark:hover:bg-stone-700/40"
                          >
                            <Dot status={status} />
                            <span className="flex min-w-0 flex-1 flex-col">
                              <span className={point === next ? 'font-semibold' : ''}>
                                <Ja wrap>{point.title}</Ja>
                              </span>
                              <span className="text-xs text-stone-500 dark:text-stone-400">{point.summary}</span>
                            </span>
                            {point === next && <span className="text-xs font-semibold text-accent-700 dark:text-accent-400">next</span>}
                          </button>
                        </li>
                      );
                    })}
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

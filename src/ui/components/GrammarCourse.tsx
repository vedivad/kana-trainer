import { useEffect, useState } from 'react';
import { GRAMMAR_COURSE } from '../../data/grammarCourse.ts';
import { db } from '../../db/instance.ts';
import { type PointProgress, NO_PROGRESS, nextPoint, nextStep, pointStatus } from '../../engine/grammar.ts';
import { loadCourseProgress } from '../grammarProgress.ts';
import { navigate } from '../router.ts';
import { Button } from './Button.tsx';
import { Ja } from './Drill.tsx';

const STATUS = {
  new: { label: 'New', className: 'text-stone-500 dark:text-stone-400' },
  learning: { label: 'Learning', className: 'text-amber-700 dark:text-amber-400' },
  solid: { label: 'Solid', className: 'text-emerald-700 dark:text-emerald-400' },
} as const;

const GO = { read: 'Read', try: 'Try', practise: 'Practise' } as const;

/**
 * The grammar course on the Language tab: its chapters with their points in
 * learning order, where each stands, and one button for the point to go on
 * with. Nothing is locked: any point opens.
 */
export function GrammarCourse() {
  /** Null until read, so no status shows that isn't the learner's. */
  const [progress, setProgress] = useState<Map<string, PointProgress> | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadCourseProgress(db, GRAMMAR_COURSE).then((p) => !cancelled && setProgress(p), console.error);
    return () => {
      cancelled = true;
    };
  }, []);

  const of = (id: string) => progress?.get(id) ?? NO_PROGRESS;
  const next = progress && nextPoint(GRAMMAR_COURSE, (p) => of(p.id));
  const step = next && nextStep(next, of(next.id));
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold tracking-wider text-stone-500 uppercase dark:text-stone-400">Grammar course</h2>
      <p className="text-sm text-stone-600 dark:text-stone-300">One point at a time: read its lesson, try it, then practise. A prototype with two chapters. The drills below stay as they are.</p>
      {GRAMMAR_COURSE.map((chapter) => (
        <div key={chapter.id} className="rounded-2xl bg-white ring-1 ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700">
          <h3 className="px-4 pt-3 font-semibold">{chapter.title}</h3>
          <ol className="mt-1 divide-y divide-stone-200 dark:divide-stone-700">
            {chapter.points.map((point, i) => {
              const status = STATUS[pointStatus(point, of(point.id))];
              return (
                <li key={point.id}>
                  <button
                    type="button"
                    onClick={() => navigate(`#/grammar/${point.id}`)}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-stone-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-600 dark:hover:bg-stone-700/40"
                  >
                    <span className="w-5 shrink-0 text-sm text-stone-400 tabular-nums">{i + 1}</span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-medium">
                        <Ja wrap>{point.title}</Ja>
                      </span>
                      <span className="text-sm text-stone-500 dark:text-stone-400">{point.summary}</span>
                    </span>
                    {progress && (
                      <span className={`shrink-0 text-sm ${status.className}`}>
                        {point === next ? <span className="mr-2 rounded-full bg-accent-100 px-2 py-0.5 text-accent-800 dark:bg-accent-900/40 dark:text-accent-100">Next</span> : status.label}
                      </span>
                    )}
                    <span className="text-xl text-stone-400" aria-hidden>
                      ›
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      ))}
      {next && (
        <Button onClick={() => navigate(`#/grammar/${next.id}`)}>
          {step ? `${GO[step]}: ` : ''}
          <Ja>{next.title}</Ja>
        </Button>
      )}
    </section>
  );
}

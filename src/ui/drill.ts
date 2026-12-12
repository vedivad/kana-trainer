// Shared by the generated drills (telling the time, counting): styles, the
// score of a level's latest answers, and the keys of an answered question.
import { useEffect } from 'react';
import { isEditing } from './keys.ts';

export const CARD = 'rounded-2xl bg-white p-3 ring-1 ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700';
export const NOTE = 'mt-2 px-1 text-sm text-stone-600 dark:text-stone-300';
export const PROMPT = 'text-sm font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400';

/** A typed answer's field, or a choice among a few, before and after answering. */
export const ANSWER_BOX = {
  idle: 'bg-white ring-1 ring-stone-300 dark:bg-stone-800 dark:ring-stone-600',
  correct: 'bg-emerald-100 text-emerald-900 ring-2 ring-emerald-600 dark:bg-emerald-900/50 dark:text-emerald-100',
  wrong: 'bg-red-100 text-red-900 ring-2 ring-red-600 dark:bg-red-900/50 dark:text-red-100',
} as const;

/** A drill opened from a point of the grammar course: it starts a round at the point's level right away, and leaves back to the point. */
export interface FromPoint<Level> {
  level: Level;
  /** The hash to leave to. */
  back: string;
}

/** A lesson's running text. */
export const LESSON_TEXT = 'text-stone-700 dark:text-stone-200';

/** The card a question's word or sentence stands in. */
export const QUESTION_CARD = 'flex min-h-32 w-full flex-col items-center justify-center gap-2 rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700';

/** How a choice looks before and after answering. */
export const OPTION = {
  idle: 'bg-white ring-stone-300 hover:bg-stone-100 active:bg-stone-200 dark:bg-stone-800 dark:ring-stone-600 dark:hover:bg-stone-700',
  correct: 'bg-emerald-100 ring-2 ring-emerald-600 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100',
  wrong: 'bg-red-100 ring-2 ring-red-600 text-red-900 dark:bg-red-900/50 dark:text-red-100',
  dim: 'bg-white ring-stone-200 opacity-50 dark:bg-stone-800 dark:ring-stone-700',
} as const;

export interface LevelScore {
  right: number;
  total: number;
  passed: boolean;
}

/** How a level's latest answers went (as many as a round has); passed from `levelUpScore` right in a full round's worth. */
export function recentScore(
  attempts: readonly { level: string; correct: boolean; at: string }[],
  level: string,
  { roundSize, levelUpScore }: { roundSize: number; levelUpScore: number },
): LevelScore | null {
  const latest = attempts
    .filter((a) => a.level === level)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, roundSize);
  if (latest.length === 0) return null;
  const right = latest.filter((a) => a.correct).length;
  return { right, total: latest.length, passed: latest.length === roundSize && right >= levelUpScore };
}

/** Once answered: R replays, Enter goes on (a focused button handles Enter itself). */
export function useAnsweredKeys(answered: boolean, speak: () => void, next: () => void) {
  useEffect(() => {
    if (!answered) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      // A sheet over the page (the reference) takes the keys.
      if (isEditing(target) || target?.closest('[role=dialog]')) return;
      if (e.key === 'r' || e.key === 'R') speak();
      else if (e.key === 'Enter' && !target?.closest('button, a')) next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [answered, speak, next]);
}

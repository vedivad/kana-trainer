import { type ReactNode, useEffect, useState } from 'react';
import { db } from '../../db/instance.ts';
import { getDateAttempts, getNumberAttempts, getTimeAttempts } from '../../db/repo.ts';
import { TIME_LEVELS } from '../../engine/clock.ts';
import { DATES, NUMBERS, TIME } from '../../engine/config.ts';
import { DATE_LEVELS } from '../../engine/dates.ts';
import { NUMBER_LEVELS } from '../../engine/numbers.ts';
import { Clock } from '../components/Clock.tsx';
import { DATE_LEVEL_INFO, loadDateLevel } from '../dateLevels.ts';
import { type LevelScore, recentScore } from '../drill.ts';
import { NUMBER_LEVEL_INFO, loadNumberLevel } from '../numberLevels.ts';
import { navigate } from '../router.ts';
import { LEVELS, loadTimeLevel } from '../timeLevels.ts';

/**
 * Numbers: the drills with numbers in them, each with its own levels and
 * start page. Phones reach them through this page (one Study tile for all);
 * desktops also have a button per drill on Study.
 */
export function NumbersScreen() {
  const [numberLevel] = useState(loadNumberLevel);
  const [timeLevel] = useState(loadTimeLevel);
  const [dateLevel] = useState(loadDateLevel);
  const [scores, setScores] = useState<Record<'counting' | 'time' | 'dates', LevelScore | null>>({ counting: null, time: null, dates: null });

  useEffect(() => {
    let cancelled = false;
    Promise.all([getNumberAttempts(db), getTimeAttempts(db), getDateAttempts(db)]).then(([numbers, times, dates]) => {
      if (cancelled) return;
      setScores({ counting: recentScore(numbers, numberLevel, NUMBERS), time: recentScore(times, timeLevel, TIME), dates: recentScore(dates, dateLevel, DATES) });
    }, console.error);
    return () => {
      cancelled = true;
    };
  }, [numberLevel, timeLevel, dateLevel]);

  // Escape goes back to Study.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && navigate('#/');
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 pt-3 pb-6">
      <header className="mb-2 flex min-h-11 items-center gap-3">
        <button
          type="button"
          onClick={() => navigate('#/')}
          aria-label="Close"
          className="-ml-2 flex size-11 items-center justify-center rounded-full text-2xl text-stone-500 hover:bg-stone-200/60 dark:text-stone-400 dark:hover:bg-stone-800"
        >
          ×
        </button>
        <h1 className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">Numbers</h1>
      </header>
      <ul className="flex flex-col gap-3 pt-1">
        <Drill
          name="Counting"
          description="Say a number, or write down the one you hear."
          level={NUMBER_LEVELS.indexOf(numberLevel) + 1}
          levelName={NUMBER_LEVEL_INFO[numberLevel].name}
          score={scores.counting}
          hash="#/counting?from=numbers"
          icon={<span className="text-lg font-semibold tabular-nums text-accent-700 dark:text-accent-400">123</span>}
          autoFocus
        />
        <Drill
          name="Time"
          description="Read a clock, or find the clock for a time you hear."
          level={TIME_LEVELS.indexOf(timeLevel) + 1}
          levelName={LEVELS[timeLevel].name}
          score={scores.time}
          hash="#/time?from=numbers"
          icon={<Clock time={{ hour: 4, minute: 0 }} size="small" className="size-9" />}
        />
        <Drill
          name="Dates"
          description="Read a calendar page, or find a date you hear on the calendar."
          level={DATE_LEVELS.indexOf(dateLevel) + 1}
          levelName={DATE_LEVEL_INFO[dateLevel].name}
          score={scores.dates}
          hash="#/dates?from=numbers"
          icon={
            <span className="flex size-9 flex-col overflow-hidden rounded-md bg-white text-center ring-1 ring-stone-300 dark:bg-stone-800 dark:ring-stone-600">
              <span className="h-2.5 bg-accent-600 dark:bg-accent-400" />
              <span className="text-sm leading-6 font-semibold tabular-nums">14</span>
            </span>
          }
        />
      </ul>
    </main>
  );
}

function Drill({
  name,
  description,
  level,
  levelName,
  score,
  hash,
  icon,
  autoFocus = false,
}: {
  name: string;
  description: string;
  level: number;
  levelName: string;
  score: LevelScore | null;
  hash: string;
  icon: ReactNode;
  autoFocus?: boolean;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={() => navigate(hash)}
        autoFocus={autoFocus}
        className="flex w-full items-center gap-4 rounded-2xl bg-white p-4 text-left ring-1 ring-stone-200 transition-colors hover:ring-accent-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 dark:bg-stone-800/60 dark:ring-stone-700"
      >
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-accent-100 dark:bg-accent-900/40">{icon}</span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-lg font-semibold">{name}</span>
          <span className="text-sm text-stone-600 dark:text-stone-300">{description}</span>
          <span className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            Level {level} · {levelName}
            {score && ` · last ${score.total}: ${score.right} right`}
          </span>
        </span>
        <span className="text-xl text-stone-400" aria-hidden>
          ›
        </span>
      </button>
    </li>
  );
}

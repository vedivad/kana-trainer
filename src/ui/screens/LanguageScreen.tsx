import { type ReactNode, useEffect, useState } from 'react';
import { db } from '../../db/instance.ts';
import { getCounterAttempts, getDateAttempts, getNumberAttempts, getTimeAttempts } from '../../db/repo.ts';
import { TIME_LEVELS } from '../../engine/clock.ts';
import { COUNTERS, DATES, NUMBERS, TIME } from '../../engine/config.ts';
import { COUNTER_LEVELS } from '../../engine/counters.ts';
import { DATE_LEVELS } from '../../engine/dates.ts';
import { NUMBER_LEVELS } from '../../engine/numbers.ts';
import { GrammarCourse } from '../components/GrammarCourse.tsx';
import { Clock } from '../components/Clock.tsx';
import { ThingIcon } from '../components/Things.tsx';
import { COUNTER_LEVEL_INFO, loadCounterLevel } from '../counterLevels.ts';
import { DATE_LEVEL_INFO, loadDateLevel } from '../dateLevels.ts';
import { type LevelScore, recentScore } from '../drill.ts';
import { NUMBER_LEVEL_INFO, loadNumberLevel } from '../numberLevels.ts';
import { navigate } from '../router.ts';
import { LEVELS, loadTimeLevel } from '../timeLevels.ts';

type DrillId = 'counting' | 'time' | 'dates' | 'counters';

/**
 * The Language tab: the number drills, each with its own levels and start
 * page, then the grammar course. The grammar drills (Particles, Verbs,
 * Adjectives) had rows here until the course covered every level of them:
 * they are practised from the course's points now. All of it is the same
 * whichever script is being studied.
 */
export function LanguageScreen() {
  const [numberLevel] = useState(loadNumberLevel);
  const [timeLevel] = useState(loadTimeLevel);
  const [dateLevel] = useState(loadDateLevel);
  const [counterLevel] = useState(loadCounterLevel);
  const [scores, setScores] = useState<Record<DrillId, LevelScore | null>>({ counting: null, time: null, dates: null, counters: null });

  useEffect(() => {
    let cancelled = false;
    Promise.all([getNumberAttempts(db), getTimeAttempts(db), getDateAttempts(db), getCounterAttempts(db)]).then(([numbers, times, dates, counters]) => {
      if (cancelled) return;
      setScores({
        counting: recentScore(numbers, numberLevel, NUMBERS),
        time: recentScore(times, timeLevel, TIME),
        dates: recentScore(dates, dateLevel, DATES),
        counters: recentScore(counters, counterLevel, COUNTERS),
      });
    }, console.error);
    return () => {
      cancelled = true;
    };
  }, [numberLevel, timeLevel, dateLevel, counterLevel]);

  return (
    <div className="flex flex-col gap-5 lg:gap-8">
      <Group title="Numbers">
        <Drill
          name="Counting"
          description="Say a number, or write down the one you hear."
          level={NUMBER_LEVELS.indexOf(numberLevel) + 1}
          levelName={NUMBER_LEVEL_INFO[numberLevel].name}
          score={scores.counting}
          hash="#/counting"
          icon={<span className="text-lg font-semibold tabular-nums text-accent-700 dark:text-accent-400">123</span>}
        />
        <Drill
          name="Time"
          description="Read a clock, or find the clock for a time you hear."
          level={TIME_LEVELS.indexOf(timeLevel) + 1}
          levelName={LEVELS[timeLevel].name}
          score={scores.time}
          hash="#/time"
          icon={<Clock time={{ hour: 4, minute: 0 }} size="small" className="size-9" />}
        />
        <Drill
          name="Dates"
          description="Read a calendar page, or find a date you hear on the calendar."
          level={DATE_LEVELS.indexOf(dateLevel) + 1}
          levelName={DATE_LEVEL_INFO[dateLevel].name}
          score={scores.dates}
          hash="#/dates"
          icon={
            <span className="flex size-9 flex-col overflow-hidden rounded-md bg-white text-center ring-1 ring-stone-300 dark:bg-stone-800 dark:ring-stone-600">
              <span className="h-2.5 bg-accent-600 dark:bg-accent-400" />
              <span className="text-sm leading-6 font-semibold tabular-nums">14</span>
            </span>
          }
        />
        <Drill
          name="Counters"
          description="Count things, people and animals, or pick the picture for a count you hear."
          level={COUNTER_LEVELS.indexOf(counterLevel) + 1}
          levelName={COUNTER_LEVEL_INFO[counterLevel].name}
          score={scores.counters}
          hash="#/counters"
          icon={<ThingIcon counter="hon" className="size-9 text-accent-700 dark:text-accent-300" />}
        />
      </Group>
      <GrammarCourse />
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">{title}</h2>
      <ul className="grid gap-3 lg:grid-cols-2">{children}</ul>
    </section>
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
}: {
  name: string;
  description: string;
  level: number;
  levelName: string;
  score: LevelScore | null;
  hash: string;
  icon: ReactNode;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={() => navigate(hash)}
        className="flex h-full w-full items-center gap-4 rounded-2xl bg-white p-4 text-left ring-1 ring-stone-200 transition-colors hover:ring-accent-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 dark:bg-stone-800/60 dark:ring-stone-700"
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

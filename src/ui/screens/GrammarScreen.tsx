import { type ReactNode, useEffect, useState } from 'react';
import { COURSE_LESSONS, NEW_COURSE, chapterLabel, chapterOf } from '../../data/newCourse.ts';
import { db } from '../../db/instance.ts';
import { getCounterAttempts, getDateAttempts, getNumberAttempts, getTimeAttempts } from '../../db/repo.ts';
import { TIME_LEVELS } from '../../engine/clock.ts';
import { COUNTERS, DATES, NUMBERS, TIME } from '../../engine/config.ts';
import { COUNTER_LEVELS } from '../../engine/counters.ts';
import { DATE_LEVELS } from '../../engine/dates.ts';
import { type GrammarChapter, type GrammarPoint, type GrammarToday, type PointProgress, NO_PROGRESS, grammarToday, lessonMinutes, pointStatus } from '../../engine/grammar.ts';
import { lessonScreens } from '../../engine/lesson.ts';
import { NUMBER_LEVELS } from '../../engine/numbers.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { Clock } from '../components/Clock.tsx';
import { Ja } from '../components/Drill.tsx';
import { GrammarCourse, PointRow } from '../components/GrammarCourse.tsx';
import { ThingIcon } from '../components/Things.tsx';
import { COUNTER_LEVEL_INFO, loadCounterLevel } from '../counterLevels.ts';
import { DATE_LEVEL_INFO, loadDateLevel } from '../dateLevels.ts';
import { type LevelScore, recentScore } from '../drill.ts';
import { learnedPoints, lessonPlace, loadCourseProgress } from '../grammarProgress.ts';
import { NUMBER_LEVEL_INFO, loadNumberLevel } from '../numberLevels.ts';
import { navigate } from '../router.ts';
import { LEVELS, loadTimeLevel } from '../timeLevels.ts';

const CARD = 'rounded-3xl bg-white ring-1 ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700';
const LABEL = 'text-sm font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400';

/**
 * The Grammar tab (the Language tab until the grammar course became the main
 * part of it), laid out like the Kana and Vocabulary tabs: a Today card with
 * one main action (Enter starts it), Practice (a mixed round over every point
 * learned) and Reference (every point's notes, searchable), then the course:
 * the chapters taught the new way (1 and 5 so far), and the first course's
 * eight chapters below them. The number drills follow: they are practised again and
 * again, not finished like a chapter, so they are a group of their own.
 * Desktops put the course in a column to the right. All of it is the same
 * whichever script is being studied.
 */
export function GrammarScreen() {
  /** Null until read, so no status shows that isn't the learner's. */
  const [progress, setProgress] = useState<Map<string, PointProgress> | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadCourseProgress(db, NEW_COURSE).then((p) => !cancelled && setProgress(p), console.error);
    return () => {
      cancelled = true;
    };
  }, []);
  const progressOf = (point: GrammarPoint) => progress?.get(point.id) ?? NO_PROGRESS;
  const today = progress && grammarToday(NEW_COURSE, progressOf);
  const learned = progress ? learnedPoints(progress).length : 0;
  const main = !today
    ? null
    : today.kind === 'learn'
      ? `#/grammar/${today.point.id}/learn`
      : today.kind === 'practise'
        ? `#/grammar/${today.point.id}/practice`
        : learned > 0
          ? '#/grammar/practice'
          : null;

  // Enter starts today's main action, unless something else has the focus (a button, a field).
  useEffect(() => {
    if (main === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.repeat || e.defaultPrevented || (e.target as HTMLElement | null)?.closest('button, input, select, textarea, a, [role=dialog]')) return;
      navigate(main);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [main]);

  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start lg:gap-x-10 lg:gap-y-8">
      <div className="flex flex-col gap-3 sm:gap-4 lg:col-start-1 lg:row-start-1">
        {today ? <Today today={today} main={main} /> : <div className={`h-56 ${CARD}`} aria-hidden />}
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <Tile
            name="Practice"
            note={learned > 0 ? 'Everything learned so far' : 'After your first lesson'}
            disabled={learned === 0}
            onClick={() => navigate('#/grammar/practice')}
            icon={<path d="M4 20h4L19 9l-4-4L4 16v4Zm9-13 4 4" />}
          />
          <Tile
            name="Reference"
            note="Every point, to look up"
            onClick={() => navigate('#/grammar/reference')}
            icon={<path d="M3 5.5C5.5 4 8.5 4 12 6c3.5-2 6.5-2 9-.5V19c-2.5-1.5-5.5-1.5-9 .5-3.5-2-6.5-2-9-.5V5.5ZM12 6v13.5" />}
          />
        </div>
      </div>
      <div className="flex flex-col gap-5 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <section className="flex flex-col gap-3">
          <h2 className={LABEL}>Course</h2>
          {progress && <NewChapters progressOf={progressOf} next={today && today.kind !== 'caughtUp' ? today.point : null} />}
        </section>
        <GrammarCourse />
      </div>
      <div className="lg:col-start-1 lg:row-start-2">
        <NumberDrills />
      </div>
    </div>
  );
}

function Today({ today, main }: { today: GrammarToday; main: string | null }) {
  const [place] = useState(() => (today.kind === 'learn' ? lessonPlace(today.point.id) : null));
  return (
    <section className={`flex flex-col gap-3 p-4 sm:gap-4 sm:p-5 ${CARD}`}>
      <p className="text-xs font-semibold tracking-wider text-accent-700 uppercase dark:text-accent-400">Today</p>
      {today.kind === 'caughtUp' ? (
        <div>
          <h2 className="text-2xl font-semibold">All caught up</h2>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            Every point of chapters 1 and 5 is solid. A mixed round keeps them that way; the other chapters are still to be built the new way.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div>
            <h2 className="text-2xl font-semibold">
              <Ja wrap>{today.point.summary}</Ja>
            </h2>
            <p className="text-sm text-stone-500 dark:text-stone-400">
              {chapterLabel(chapterOf(today.point)!)} ·{' '}
              {today.kind === 'learn' ? `${lessonMinutes(lessonScreens(COURSE_LESSONS[today.point.id]!.beats).length)} min` : 'practice to go'}
            </p>
          </div>
          {today.point.hook && (
            <p className="font-kana text-4xl font-semibold whitespace-nowrap sm:text-5xl lg:text-4xl xl:text-5xl" lang="ja">
              <Hook text={today.point.hook} />
            </p>
          )}
          <p className="text-sm text-stone-600 dark:text-stone-300">
            <Ja wrap>{today.point.title}</Ja>
          </p>
        </div>
      )}
      {main && (
        <Button onClick={() => navigate(main)} className="w-full">
          {today.kind === 'learn' ? (place ? 'Continue the lesson' : 'Start the lesson') : 'Practise'} <KeyHint>Enter</KeyHint>
        </Button>
      )}
    </section>
  );
}

/** The hook with its particles in the accent colour: "に or で?", "で = by". A kana inside a word (がっこう) stays plain. */
function Hook({ text }: { text: string }) {
  const chars = [...text];
  const particle = (i: number) => /[にでへとをはもが]/.test(chars[i]!) && !/[ぁ-ゖ]/.test(chars[i + 1] ?? '');
  return (
    <>
      {chars.map((ch, i) =>
        particle(i) ? (
          <span key={i} className="text-accent-700 dark:text-accent-400">
            {ch}
          </span>
        ) : (
          <span key={i}>{ch}</span>
        ),
      )}
    </>
  );
}

function Tile({ name, note, icon, disabled = false, onClick }: { name: string; note: string; icon: ReactNode; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex items-center gap-3 p-3 text-left transition-colors sm:p-4 ${CARD} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 enabled:hover:ring-accent-400 disabled:opacity-60`}
    >
      <svg viewBox="0 0 24 24" className="size-6 shrink-0 fill-none stroke-current stroke-[1.8] text-accent-700 dark:text-accent-400" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {icon}
      </svg>
      <span className="flex min-w-0 flex-col">
        <span className="font-semibold">{name}</span>
        <span className="text-xs text-stone-500 dark:text-stone-400">{note}</span>
      </span>
    </button>
  );
}

/**
 * The chapters taught the new way, in one card: each a heading with how many
 * of its points are solid; the chapter being worked on is unfolded, with its
 * points. One chapter is unfolded at a time.
 */
function NewChapters({ progressOf, next }: { progressOf: (point: GrammarPoint) => PointProgress; next: GrammarPoint | null }) {
  const statusOf = (point: GrammarPoint) => pointStatus(point, progressOf(point));
  const current = (next && chapterOf(next)) ?? NEW_COURSE[0]!;
  const [open, setOpen] = useState<GrammarChapter | null>(current);
  return (
    <div className={`p-2 sm:p-3 ${CARD}`}>
      {NEW_COURSE.map((chapter) => {
        const solid = chapter.points.filter((p) => statusOf(p) === 'solid').length;
        const unfolded = open === chapter;
        return (
          <div key={chapter.id}>
            <button
              type="button"
              onClick={() => setOpen(unfolded ? null : chapter)}
              aria-expanded={unfolded}
              className="flex w-full items-baseline gap-3 rounded-xl px-2 pt-1.5 pb-1 text-left hover:bg-stone-100 dark:hover:bg-stone-700/40"
            >
              <span className={`flex-1 ${chapter === current ? 'font-semibold' : ''}`}>{chapterLabel(chapter)}</span>
              <span className="text-sm text-stone-500 tabular-nums dark:text-stone-400">
                {solid}/{chapter.points.length}
              </span>
            </button>
            {unfolded && (
              <ol>
                {chapter.points.map((point) => (
                  <PointRow key={point.id} point={point} status={statusOf(point)} next={point === next} hover="hover:bg-stone-100 dark:hover:bg-stone-700/40" />
                ))}
              </ol>
            )}
          </div>
        );
      })}
    </div>
  );
}

type DrillId = 'counting' | 'time' | 'dates' | 'counters';

/** The number drills, each with its own levels and start page. */
function NumberDrills() {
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
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">{title}</h2>
      <ul className="grid gap-3">{children}</ul>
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

import { type ReactNode, useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { db } from '../../db/instance.ts';
import { getDateAttempts } from '../../db/repo.ts';
import { DATES } from '../../engine/config.ts';
import {
  type CalendarDate,
  type DateForm,
  type DateLevel,
  type DatePiece,
  DATE_LEVELS,
  DAY_PIECES,
  MONTH_PIECES,
  WEEKDAY_PIECES,
  dateForms,
  daysInMonth,
  formatDate,
  weekdayOf,
  writtenDate,
} from '../../engine/dates.ts';
import type { DateAttemptRecord } from '../../types.ts';
import { hasClips, playClips } from '../audio.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { DrillHeader, Ja, LevelChips, PieceCell } from '../components/Drill.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { SpeakerButton } from '../components/SpeakerButton.tsx';
import { PACING } from '../config.ts';
import { DATE_LEVEL_INFO, loadDateLevel, saveDateLevel } from '../dateLevels.ts';
import { CARD, NOTE, PROMPT, recentScore, useAnsweredKeys } from '../drill.ts';
import { isEditing } from '../keys.ts';
import { navigate } from '../router.ts';
import { type DateFeedback, type DateItem, type DateView, DatePracticeController, dateClipIds } from '../state/DatePracticeController.ts';
import { useAudioEnabled } from '../state/useAudioEnabled.ts';

type Active = Extract<DateView, { status: 'active' }>;

/**
 * Dates: pick a level, then rounds of calendar pages to read aloud (typed in
 * romaji) and spoken dates to find on the calendar. `hub`: opened from the
 * Numbers page, which closing goes back to.
 */
export function DatePracticeScreen({ hub = false }: { hub?: boolean }) {
  const [level, setLevel] = useState<DateLevel>(loadDateLevel);
  /** Null on the start page; counts rounds, so each gets a fresh controller. */
  const [round, setRound] = useState<number | null>(null);
  const [controller, setController] = useState<DatePracticeController | null>(null);
  const [forms, setForms] = useState(false);
  const audioEnabled = useAudioEnabled();

  useEffect(() => {
    if (round === null) return;
    let cancelled = false;
    DatePracticeController.start(db, level).then((c) => !cancelled && setController(c), console.error);
    return () => {
      cancelled = true;
    };
  }, [round, level]);

  const flush = () => controller?.flush() ?? Promise.resolve();
  const exit = () => void flush().then(() => navigate(hub ? '#/numbers' : '#/'));
  const choose = useCallback((next: DateLevel) => {
    saveDateLevel(next);
    setLevel(next);
  }, []);
  const start = useCallback(
    (next: DateLevel) => {
      choose(next);
      setController(null);
      setRound((r) => (r ?? 0) + 1);
    },
    [choose],
  );
  const toLevels = () =>
    void flush().then(() => {
      setController(null);
      setRound(null);
    });
  const showForms = useCallback(() => setForms(true), []);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 pt-3 pb-6">
      {round === null ? (
        <>
          <DrillHeader title="Dates" onExit={exit} onForms={showForms} />
          <Start level={level} onLevel={choose} onStart={start} audioEnabled={audioEnabled} paused={forms} />
        </>
      ) : controller ? (
        <Round key={round} controller={controller} onExit={exit} onLevels={toLevels} onStart={start} onForms={showForms} />
      ) : (
        <>
          <DrillHeader title="Dates" onExit={exit} />
          <p className="m-auto text-stone-500 dark:text-stone-400">Loading…</p>
        </>
      )}
      {forms && (
        <Sheet title="All forms" onClose={() => setForms(false)}>
          <AllForms audioEnabled={audioEnabled} />
        </Sheet>
      )}
    </main>
  );
}

// ---- Start: the level, and what it adds ----

function Start({
  level,
  onLevel,
  onStart,
  audioEnabled,
  paused,
}: {
  level: DateLevel;
  onLevel: (level: DateLevel) => void;
  onStart: (level: DateLevel) => void;
  audioEnabled: boolean;
  /** A sheet is open over the page: keys go to it. */
  paused: boolean;
}) {
  const [attempts, setAttempts] = useState<DateAttemptRecord[]>([]);
  useEffect(() => {
    let cancelled = false;
    getDateAttempts(db).then((a) => !cancelled && setAttempts(a), console.error);
    return () => {
      cancelled = true;
    };
  }, []);

  // Enter starts; 1–6 and the arrow keys choose the level.
  useEffect(() => {
    if (paused) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const index = DATE_LEVELS.indexOf(level);
      const picked = e.key === 'ArrowLeft' ? DATE_LEVELS[index - 1] : e.key === 'ArrowRight' ? DATE_LEVELS[index + 1] : DATE_LEVELS[Number(e.key) - 1];
      if (picked) onLevel(picked);
      else if (e.key === 'Enter' && !(e.target as HTMLElement | null)?.closest('button, a')) onStart(level);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paused, level, onLevel, onStart]);

  const { name, example } = DATE_LEVEL_INFO[level];
  const score = recentScore(attempts, level, DATES);
  return (
    <div className="flex flex-1 flex-col gap-4 pt-1">
      <div className="text-center">
        <p className="text-2xl font-semibold">What’s the date?</p>
        <p className="font-kana text-stone-500 dark:text-stone-400" lang="ja">
          なんにち ですか
        </p>
      </div>
      <div className="flex flex-col items-center gap-3">
        <LevelChips
          levels={DATE_LEVELS.map((id) => ({ id, name: DATE_LEVEL_INFO[id].name, passed: recentScore(attempts, id, DATES)?.passed ?? false }))}
          selected={level}
          onSelect={onLevel}
        />
        <div className="mt-1 text-center">
          <p className="font-medium">{name}</p>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            {formatDate(example)} ·{' '}
            <span className="font-kana" lang="ja">
              {dateForms(example).primary.kana}
            </span>
            {score && ` · last ${score.total}: ${score.right} right`}
          </p>
        </div>
      </div>
      <NewAtLevel level={level} audioEnabled={audioEnabled} />
      <Button onClick={() => onStart(level)} className="mt-auto">
        Start <KeyHint>Enter</KeyHint>
      </Button>
    </div>
  );
}

const days = (...list: number[]) => list.map((d) => DAY_PIECES[d - 1]!);

/** The later days, sorted by what there is to know about them. */
const LATER_DAYS: Group[] = [
  { title: 'The rule: number + にち', pieces: days(11, 15, 30) },
  { title: 'Three exceptions', pieces: days(14, 20, 24) },
  { title: '7 is しち, 9 is く', pieces: [...days(17, 27), ...days(19, 29)], grid: 'grid-cols-2' },
];

/** Pieces under a heading of their own, where a level adds several kinds. */
interface Group {
  title: string;
  pieces: readonly DatePiece[];
  grid?: string;
}

/** The pieces a level adds, with the rule for putting them together. */
function levelContent(level: DateLevel): { title: string; grid: string; pieces: readonly DatePiece[]; note: ReactNode; groups?: Group[] } {
  switch (level) {
    case 'weekdays':
      return {
        title: 'the weekdays',
        grid: 'grid-cols-2 sm:grid-cols-4',
        pieces: WEEKDAY_PIECES,
        note: (
          <>
            All end in <Ja>ようび</Ja>. Friday has an apostrophe in romaji: kin’youbi.
          </>
        ),
      };
    case 'months':
      return {
        title: 'the months',
        grid: 'grid-cols-3',
        pieces: MONTH_PIECES,
        note: (
          <>
            Number + <Ja>がつ</Ja>. Three are irregular: <Ja>しがつ</Ja>, <Ja>しちがつ</Ja> and <Ja>くがつ</Ja>.
          </>
        ),
      };
    case 'days10':
      return {
        title: 'the first ten days',
        grid: 'grid-cols-2 sm:grid-cols-5',
        pieces: DAY_PIECES.slice(0, 10),
        note: (
          <>
            The first ten days are words of their own. Watch <Ja>よっか</Ja> (4th) and <Ja>ようか</Ja> (8th).
          </>
        ),
      };
    case 'days31':
      return {
        title: 'the days after the tenth',
        grid: 'grid-cols-3',
        pieces: DAY_PIECES.slice(10),
        groups: LATER_DAYS,
        note: (
          <>
            Number + <Ja>にち</Ja>, except the 14th and 24th (<Ja>よっか</Ja>) and the 20th, <Ja>はつか</Ja>. The 17th and 27th take <Ja>しち</Ja>, the 19th
            and 29th <Ja>く</Ja>.
          </>
        ),
      };
    case 'full':
      return {
        title: 'month and day',
        grid: 'grid-cols-2',
        pieces: [MONTH_PIECES[3]!, DAY_PIECES[13]!],
        note: (
          <>
            The month, then the day: <Ja>しがつ じゅうよっか</Ja> is April 14.
          </>
        ),
      };
    case 'withWeekday':
      return {
        title: 'the weekday',
        grid: 'grid-cols-3',
        pieces: [MONTH_PIECES[4]!, DAY_PIECES[2]!, WEEKDAY_PIECES[1]!],
        note: (
          <>
            The weekday comes last: <Ja>ごがつ みっか かようび</Ja> is Tuesday, May 3.
          </>
        ),
      };
  }
}

function PieceGrid({ pieces, grid, audioEnabled }: { pieces: readonly DatePiece[]; grid: string; audioEnabled: boolean }) {
  return (
    <div className={`mt-1 grid gap-x-1 gap-y-0.5 ${grid}`}>
      {pieces.map((p) => (
        <PieceCell key={p.id} piece={p} label={p.kind === 'day' ? p.meaning : p.short} audioEnabled={audioEnabled} />
      ))}
    </div>
  );
}

/** The one thing a level adds, so the start page shows only what is needed now. */
function NewAtLevel({ level, audioEnabled }: { level: DateLevel; audioEnabled: boolean }) {
  const { title, grid, pieces, note, groups } = levelContent(level);
  return (
    <section className={CARD} aria-label={`New at this level: ${title}`}>
      <h2 className="px-1 text-sm text-stone-500 dark:text-stone-400">New at this level: {title}</h2>
      {groups ? (
        <div className="mt-2 flex flex-col divide-y divide-stone-200 dark:divide-stone-700">
          {groups.map((group) => (
            <div key={group.title} className="py-2 first:pt-0 last:pb-0">
              <h3 className="px-1 text-sm font-medium" lang="ja">
                {group.title}
              </h3>
              <PieceGrid pieces={group.pieces} grid={group.grid ?? grid} audioEnabled={audioEnabled} />
            </div>
          ))}
        </div>
      ) : (
        <>
          <PieceGrid pieces={pieces} grid={grid} audioEnabled={audioEnabled} />
          <p className={NOTE}>{note}</p>
        </>
      )}
    </section>
  );
}

/** The whole reference, in a sheet: weekdays, months and every day; tap to hear. */
function AllForms({ audioEnabled }: { audioEnabled: boolean }) {
  const tables: { title: string; grid: string; pieces: readonly DatePiece[]; note: ReactNode }[] = [
    { ...levelContent('weekdays'), title: 'Weekdays' },
    { ...levelContent('months'), title: 'Months' },
    { ...levelContent('days10'), title: 'Days 1–10' },
    { ...levelContent('days31'), title: 'Days 11–31', grid: 'grid-cols-2 sm:grid-cols-3' },
  ];
  return (
    <div className="flex flex-col gap-3">
      {tables.map(({ title, grid, pieces, note }) => (
        <div key={title} className={CARD}>
          <h3 className="px-1 text-sm font-semibold">{title}</h3>
          <PieceGrid pieces={pieces} grid={grid} audioEnabled={audioEnabled} />
          <p className={NOTE}>{note}</p>
        </div>
      ))}
    </div>
  );
}

// ---- A round ----

function Round({
  controller,
  onExit,
  onLevels,
  onStart,
  onForms,
}: {
  controller: DatePracticeController;
  onExit: () => void;
  onLevels: () => void;
  onStart: (level: DateLevel) => void;
  onForms: () => void;
}) {
  const view = useSyncExternalStore(controller.subscribe, controller.getView);
  return (
    <>
      <DrillHeader
        title="Dates"
        onExit={onExit}
        levelName={DATE_LEVEL_INFO[view.level].name}
        progress={view.status === 'active' ? { value: view.position, max: view.total } : undefined}
      />
      {view.status === 'active' &&
        (view.item.mode === 'type' ? (
          <TypeStep key={view.position} view={view} controller={controller} onForms={onForms} />
        ) : (
          <FindStep key={view.position} view={view} controller={controller} onForms={onForms} />
        ))}
      {view.status === 'done' && <Summary view={view} onLevels={onLevels} onStart={onStart} />}
    </>
  );
}

/** Speaks the item's date (its pieces, one after another). Plays by itself shortly after the screen appears if `autoplay`. */
function useSpokenDate(item: DateItem, enabled: boolean, autoplay: boolean): () => void {
  const ids = dateClipIds(item.form).join(' ');
  const speak = useCallback(() => {
    if (enabled) playClips(ids.split(' '));
  }, [ids, enabled]);
  useEffect(() => {
    if (!autoplay) return;
    const timer = setTimeout(speak, PACING.promptDelayMs);
    return () => clearTimeout(timer);
  }, [autoplay, speak]);
  return speak;
}

/** A page of a tear-off calendar: the month on top, the day large, the weekday below, as far as the date has them. */
function CalendarPage({ date, small = false }: { date: CalendarDate; small?: boolean }) {
  const month = date.month ? MONTH_PIECES[date.month - 1]!.meaning : null;
  const weekday = date.weekday ? WEEKDAY_PIECES[date.weekday - 1]!.meaning : null;
  return (
    <div
      role="img"
      aria-label={formatDate(date)}
      className={`flex flex-col overflow-hidden rounded-2xl bg-white text-center ring-1 ring-stone-300 dark:bg-stone-800 dark:ring-stone-600 ${small ? 'w-28' : 'w-44'}`}
    >
      {date.day ? (
        <>
          <p className={`bg-accent-100 font-semibold text-accent-800 dark:bg-accent-900/40 dark:text-accent-100 ${small ? 'min-h-6 text-sm' : 'min-h-9 py-1.5 text-lg'}`}>
            {month}
          </p>
          <p className={`font-semibold tabular-nums ${small ? 'text-4xl' : 'pt-1 text-7xl'}`}>{date.day}</p>
          <p className={`text-stone-500 dark:text-stone-400 ${small ? 'min-h-5 pb-1 text-xs' : 'min-h-8 pb-2 text-base'}`}>{weekday}</p>
        </>
      ) : (
        <p className={`font-semibold ${small ? 'py-3 text-xl' : 'py-8 text-3xl'}`}>{month ?? weekday}</p>
      )}
    </div>
  );
}

const ANSWER_BOX = {
  idle: 'bg-white ring-1 ring-stone-300 dark:bg-stone-800 dark:ring-stone-600',
  correct: 'bg-emerald-100 text-emerald-900 ring-2 ring-emerald-600 dark:bg-emerald-900/50 dark:text-emerald-100',
  wrong: 'bg-red-100 text-red-900 ring-2 ring-red-600 dark:bg-red-900/50 dark:text-red-100',
} as const;

function TypeStep({ view, controller, onForms }: { view: Active; controller: DatePracticeController; onForms: () => void }) {
  const { item, feedback } = view;
  const [typed, setTyped] = useState('');
  const speak = useSpokenDate(item, view.spoken, false);
  const next = useCallback(() => controller.next(), [controller]);

  // After answering, the date is spoken.
  useEffect(() => {
    if (feedback) speak();
  }, [feedback, speak]);
  useAnsweredKeys(feedback !== null, speak, next);

  return (
    <div className="flex flex-1 flex-col">
      <form
        className="flex flex-col items-center gap-3 pt-4 text-center"
        onSubmit={(e) => {
          e.preventDefault();
          if (!feedback && typed.trim()) controller.submit(typed);
        }}
      >
        <p className={PROMPT}>{item.date.day ? 'What’s the date?' : item.date.month ? 'Which month is it?' : 'Which day is it?'}</p>
        <CalendarPage date={item.date} small={feedback !== null} />
        <label className="w-full">
          <span className="sr-only">The date in romaji</span>
          <input
            value={feedback ? feedback.answer : typed}
            onChange={(e) => setTyped(e.target.value)}
            readOnly={feedback !== null}
            autoFocus
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="done"
            lang="en"
            placeholder="romaji"
            className={`min-h-14 w-full rounded-2xl px-4 text-center text-2xl placeholder:text-stone-300 focus:outline-none dark:placeholder:text-stone-600 ${
              !feedback ? `${ANSWER_BOX.idle} focus:ring-2 focus:ring-accent-600` : feedback.correct ? ANSWER_BOX.correct : ANSWER_BOX.wrong
            }`}
          />
        </label>
        {!feedback && (
          <div className="grid w-full grid-cols-2 gap-3">
            <Button type="button" variant="secondary" onClick={() => controller.dontKnow()}>
              I don’t know
            </Button>
            <Button type="submit" disabled={!typed.trim()}>
              Check <KeyHint>Enter</KeyHint>
            </Button>
          </div>
        )}
      </form>
      {feedback && (
        <Answer
          feedback={feedback}
          date={item.date}
          verdict={feedback.correct ? 'Correct' : feedback.answer === '' ? 'It’s' : 'Not quite, it’s'}
          note={feedback.note === 'alternative' ? `Also right. More often: ${item.form.kana}` : null}
          kana
          pieces
          speak={view.spoken ? speak : null}
          onForms={onForms}
          onNext={next}
        />
      )}
    </div>
  );
}

const CELL = {
  base: 'flex items-center justify-center rounded-xl tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600',
  idle: 'bg-white ring-1 ring-stone-300 hover:bg-stone-100 active:bg-stone-200 dark:bg-stone-800 dark:ring-stone-600 dark:hover:bg-stone-700',
  picked: 'bg-accent-100 text-accent-800 ring-2 ring-accent-600 dark:bg-accent-900/40 dark:text-accent-100 dark:ring-accent-400',
  correct: 'bg-emerald-100 text-emerald-900 ring-2 ring-emerald-600 dark:bg-emerald-900/50 dark:text-emerald-100',
  wrong: 'bg-red-100 text-red-900 ring-2 ring-red-600 dark:bg-red-900/50 dark:text-red-100',
  dim: 'bg-white opacity-50 ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700',
} as const;

/** How a calendar cell looks: chosen while answering; afterwards the right one green, a wrong choice red. */
function cellState(value: number, picked: number | undefined, target: number | undefined, answered: boolean): keyof Omit<typeof CELL, 'base'> {
  if (!answered) return value === picked ? 'picked' : 'idle';
  return value === target ? 'correct' : value === picked ? 'wrong' : 'dim';
}

function FindStep({ view, controller, onForms }: { view: Active; controller: DatePracticeController; onForms: () => void }) {
  const { item, feedback, year } = view;
  const { date } = item;
  const [choice, setChoice] = useState<CalendarDate>({});
  const speak = useSpokenDate(item, view.spoken, item.heard);
  const next = useCallback(() => controller.next(), [controller]);

  // A wrong answer plays the date again.
  useEffect(() => {
    if (feedback && !feedback.correct) speak();
  }, [feedback, speak]);
  useAnsweredKeys(feedback !== null, speak, next);

  /** One tap answers when only one part is asked; a full date needs its month and day, then Check. */
  const parts = (['month', 'day', 'weekday'] as const).filter((k) => date[k] !== undefined);
  const single = parts.length === 1;
  const withWeekday = date.weekday !== undefined && !single;
  const shown = feedback ? (feedback.picked ?? {}) : choice;
  const complete = choice.month !== undefined && choice.day !== undefined;
  const picked = useCallback(
    (c: CalendarDate): CalendarDate => (withWeekday && c.month && c.day ? { ...c, weekday: weekdayOf(year, c.month, c.day) } : c),
    [withWeekday, year],
  );
  const choose = (part: 'month' | 'day' | 'weekday', value: number) => {
    if (feedback) return;
    if (single) return controller.pick({ [part]: value });
    setChoice((c) => {
      const nextChoice = { ...c, [part]: value };
      // A day the newly chosen month doesn't have is dropped.
      if (nextChoice.month && nextChoice.day && nextChoice.day > daysInMonth(nextChoice.month, withWeekday ? year : undefined)) delete nextChoice.day;
      return nextChoice;
    });
  };
  const check = useCallback(() => {
    if (complete) controller.pick(picked(choice));
  }, [complete, controller, picked, choice]);

  // Before answering: Enter checks, R replays.
  useEffect(() => {
    if (feedback) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || isEditing(e.target as HTMLElement | null)) return;
      if (e.key === 'Enter' && !(e.target as HTMLElement | null)?.closest('button, a')) {
        // Otherwise the same key press would go on to click Next, which takes the focus once the answer shows.
        e.preventDefault();
        check();
      } else if (e.key === 'r' || e.key === 'R') speak();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [feedback, check, speak]);

  // The month whose days are laid out: the right one once answered, else the one chosen.
  const gridMonth = feedback ? date.month : choice.month;
  const days = gridMonth ? daysInMonth(gridMonth, withWeekday ? year : undefined) : 31;
  const offset = withWeekday && gridMonth ? weekdayOf(year, gridMonth, 1) - 1 : 0;
  const cell = (part: 'month' | 'day' | 'weekday', value: number, label: string, name: string, size: string) => (
    <button
      key={value}
      type="button"
      disabled={feedback !== null}
      onClick={() => choose(part, value)}
      aria-label={name}
      aria-pressed={shown[part] === value}
      className={`${CELL.base} ${size} ${CELL[cellState(value, shown[part], date[part], feedback !== null)]}`}
    >
      {label}
    </button>
  );

  return (
    <div className="flex flex-1 flex-col gap-3 pt-4">
      <div className="flex min-h-24 flex-col items-center justify-center gap-3 text-center">
        <p className={PROMPT}>{item.heard ? 'Which date do you hear?' : 'Find this on the calendar'}</p>
        {item.heard && !feedback ? <SpeakerButton onPlay={speak} label="Play the date again" /> : <DateKana form={item.form} />}
      </div>
      {date.weekday !== undefined && single && (
        <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Weekdays">
          {WEEKDAY_PIECES.map((p) => cell('weekday', p.value, p.short, p.meaning, 'min-h-14 text-sm'))}
        </div>
      )}
      {date.month !== undefined && (
        <div className="grid grid-cols-6 gap-1.5" role="group" aria-label="Months">
          {MONTH_PIECES.map((p) => cell('month', p.value, p.short, p.meaning, single ? 'min-h-14' : 'min-h-10 text-sm'))}
        </div>
      )}
      {date.day !== undefined &&
        (withWeekday && !gridMonth ? (
          <p className="py-6 text-center text-sm text-stone-500 dark:text-stone-400">Choose the month to see its days.</p>
        ) : (
          <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Days">
            {withWeekday &&
              WEEKDAY_PIECES.map((p) => (
                <span
                  key={p.id}
                  className={`text-center text-xs ${feedback && p.value === date.weekday ? 'font-semibold text-emerald-700 dark:text-emerald-400' : 'text-stone-500 dark:text-stone-400'}`}
                >
                  {p.short}
                </span>
              ))}
            {Array.from({ length: offset }, (_, i) => (
              <span key={`pad${i}`} aria-hidden />
            ))}
            {DAY_PIECES.slice(0, days).map((p) => cell('day', p.value, p.short, p.meaning, 'min-h-10'))}
          </div>
        ))}
      {!feedback && (
        <div className={single ? 'flex justify-center' : 'grid grid-cols-2 gap-3'}>
          <Button variant={single ? 'ghost' : 'secondary'} onClick={() => controller.dontKnow()}>
            I don’t know
          </Button>
          {!single && (
            <Button onClick={check} disabled={!complete}>
              Check <KeyHint>Enter</KeyHint>
            </Button>
          )}
        </div>
      )}
      {feedback && (
        <Answer
          feedback={feedback}
          date={date}
          verdict={feedback.correct ? 'Correct' : `It was ${formatDate(date)}`}
          note={null}
          speak={view.spoken ? speak : null}
          onForms={onForms}
          onNext={next}
        />
      )}
    </div>
  );
}

/**
 * After answering: the verdict, the date in romaji (wrong pieces marked) and
 * as it is written, for a typed answer its pieces one by one, replay and Next.
 */
function Answer({
  feedback,
  date,
  verdict,
  note,
  kana = false,
  pieces = false,
  speak,
  onForms,
  onNext,
}: {
  feedback: DateFeedback;
  date: CalendarDate;
  verdict: string;
  note: string | null;
  /** Show the date in kana (a date found on the calendar already shows it above). */
  kana?: boolean;
  /** A typed answer: list its pieces with what they mean. */
  pieces?: boolean;
  speak: (() => void) | null;
  /** Opens the reference (offered after a wrong answer). */
  onForms: () => void;
  onNext: () => void;
}) {
  const { correct, form } = feedback;
  return (
    <div className="mt-4 flex flex-col items-center gap-2.5 text-center" aria-live="polite">
      <p className={`font-medium ${correct ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>{verdict}</p>
      <div>
        {kana && <DateKana form={form} />}
        <p className="text-lg text-stone-600 dark:text-stone-300">
          {feedback.pieces.map(({ piece, ok }, i) => (
            <span key={i}>
              {i > 0 && ' '}
              <span className={ok ? '' : 'font-medium text-red-700 underline decoration-2 underline-offset-4 dark:text-red-400'}>{piece.romaji}</span>
            </span>
          ))}
        </p>
        <p className="font-kana text-stone-400 dark:text-stone-500" lang="ja">
          {writtenDate(date)}
        </p>
      </div>
      {note && (
        <p className="font-kana text-sm text-stone-600 dark:text-stone-300" lang="ja">
          {note}
        </p>
      )}
      {pieces && feedback.pieces.length > 1 ? (
        <ul className="w-full divide-y divide-stone-200 rounded-2xl bg-white text-left ring-1 ring-stone-200 dark:divide-stone-700 dark:bg-stone-800 dark:ring-stone-700">
          {feedback.pieces.map(({ piece, ok, typed }, i) => (
            <li key={i} className="flex items-center justify-between gap-3 px-4 py-2">
              <span className="flex flex-col">
                <span className="text-sm text-stone-500 dark:text-stone-400">{piece.meaning}</span>
                {!ok && <Slip piece={piece} typed={typed} />}
              </span>
              <span className="flex items-baseline gap-2 whitespace-nowrap">
                <span className="font-kana text-xl" lang="ja">
                  {piece.kana}
                </span>
                <span className="text-sm text-stone-500 dark:text-stone-400">{piece.romaji}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        feedback.pieces.filter((p) => !p.ok && (p.piece.not || p.typed)).map(({ piece, typed }) => <Slip key={piece.id} piece={piece} typed={pieces ? typed : ''} />)
      )}
      {!correct && (
        <button type="button" onClick={onForms} className="text-sm text-accent-700 underline-offset-4 hover:underline dark:text-accent-400">
          See all forms
        </button>
      )}
      <div className="mt-1 flex w-full items-center gap-3">
        {speak && <SpeakerButton onPlay={speak} label="Play the date" />}
        <Button onClick={onNext} className="flex-1" autoFocus>
          Next <KeyHint>Enter</KeyHint>
        </Button>
      </div>
    </div>
  );
}

/** A date in large kana; each piece stays on one line. */
function DateKana({ form }: { form: DateForm }) {
  return (
    <p className="flex flex-wrap justify-center gap-x-[0.4em] font-kana text-3xl" lang="ja">
      {form.pieces.map((piece, i) => (
        <span key={i} className="whitespace-nowrap">
          {piece.kana}
        </span>
      ))}
    </p>
  );
}

/** What went wrong with a piece: the regular form it isn't, or else what was typed for it. */
function Slip({ piece, typed }: { piece: DatePiece; typed: string }) {
  if (!typed && !piece.not) return null;
  return (
    <span className="text-sm text-red-700 dark:text-red-400">
      {piece.not ? (
        <>
          <Ja>{piece.kana}</Ja>, not <Ja>{piece.not}</Ja>
        </>
      ) : (
        <>you typed {typed}</>
      )}
    </span>
  );
}

function Summary({ view, onLevels, onStart }: { view: Extract<DateView, { status: 'done' }>; onLevels: () => void; onStart: (level: DateLevel) => void }) {
  const correct = view.results.filter((r) => r.correct).length;
  const next = DATE_LEVELS[DATE_LEVELS.indexOf(view.level) + 1];
  const levelUp = next !== undefined && correct >= DATES.levelUpScore;
  const play = (form: DateForm) => view.audio.enabled && hasClips(dateClipIds(form)) && playClips(dateClipIds(form));
  return (
    <div className="flex flex-1 flex-col gap-5 pt-6">
      <div className="text-center">
        <p className="text-3xl font-semibold">
          {correct} of {view.results.length} right
        </p>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          {DATE_LEVEL_INFO[view.level].name}
          {levelUp && `. Ready for the next level: ${DATE_LEVEL_INFO[next].name.toLowerCase()}.`}
        </p>
      </div>
      <ul className="flex flex-col divide-y divide-stone-200 rounded-2xl bg-white ring-1 ring-stone-200 dark:divide-stone-700 dark:bg-stone-800 dark:ring-stone-700">
        {view.results.map(({ form, correct: ok, mode }, i) => (
          <li key={i} className="flex items-center gap-3 px-4 py-2">
            <span className={ok ? 'text-emerald-600' : 'text-red-600'} aria-label={ok ? 'right' : 'wrong'}>
              {ok ? '✓' : '✗'}
            </span>
            <span className="w-20 shrink-0 text-sm text-stone-500 tabular-nums dark:text-stone-400">{form.pieces.map((p) => p.short).join(' ')}</span>
            <button
              type="button"
              onClick={() => play(form)}
              className="flex min-w-0 flex-1 flex-wrap gap-x-[0.4em] text-left font-kana text-lg"
              lang="ja"
              aria-label={`${form.kana}, play`}
            >
              {form.pieces.map((piece, n) => (
                <span key={n} className="whitespace-nowrap">
                  {piece.kana}
                </span>
              ))}
            </button>
            {mode === 'find' && <span className="text-xs text-stone-400">found</span>}
          </li>
        ))}
      </ul>
      <div className="mt-auto flex flex-col gap-3">
        {levelUp && (
          <Button onClick={() => onStart(next)} autoFocus>
            Next level: {DATE_LEVEL_INFO[next].name}
          </Button>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" onClick={onLevels}>
            Levels
          </Button>
          <Button variant={levelUp ? 'secondary' : 'primary'} onClick={() => onStart(view.level)} autoFocus={!levelUp}>
            Another round
          </Button>
        </div>
      </div>
    </div>
  );
}

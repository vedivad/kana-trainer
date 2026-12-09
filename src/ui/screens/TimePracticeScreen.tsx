import { type ReactNode, useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { db } from '../../db/instance.ts';
import { getTimeAttempts } from '../../db/repo.ts';
import {
  type ClockTime,
  type TimeForm,
  type TimeLevel,
  type TimePiece,
  HALF,
  HOUR_PIECES,
  MAE,
  MINUTE_PIECES,
  PERIODS,
  TIME_LEVELS,
  formatClock,
  minutePiece,
  timeForms,
  timeKey,
} from '../../engine/clock.ts';
import { TIME } from '../../engine/config.ts';
import type { TimeAttemptRecord } from '../../types.ts';
import { hasClips, playClip, playClips } from '../audio.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { Clock } from '../components/Clock.tsx';
import { ProgressBar } from '../components/ProgressBar.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { SpeakerButton } from '../components/SpeakerButton.tsx';
import { PACING } from '../config.ts';
import { isEditing } from '../keys.ts';
import { navigate } from '../router.ts';
import { type TimeFeedback, type TimeItem, type TimeView, TimePracticeController, timeClipIds } from '../state/TimePracticeController.ts';
import { useAudioEnabled } from '../state/useAudioEnabled.ts';
import { LEVELS, loadTimeLevel, saveTimeLevel } from '../timeLevels.ts';

type Active = Extract<TimeView, { status: 'active' }>;

/**
 * Telling the time: pick a level, then rounds of clocks to say (typed in
 * romaji) and spoken times to find the clock for.
 */
export function TimePracticeScreen() {
  const [level, setLevel] = useState<TimeLevel>(loadTimeLevel);
  /** Null on the start page; counts rounds, so each gets a fresh controller. */
  const [round, setRound] = useState<number | null>(null);
  const [controller, setController] = useState<TimePracticeController | null>(null);
  const [forms, setForms] = useState(false);
  const audioEnabled = useAudioEnabled();

  useEffect(() => {
    if (round === null) return;
    let cancelled = false;
    TimePracticeController.start(db, level).then((c) => !cancelled && setController(c), console.error);
    return () => {
      cancelled = true;
    };
  }, [round, level]);

  const flush = () => controller?.flush() ?? Promise.resolve();
  const exit = () => void flush().then(() => navigate('#/'));
  const choose = useCallback((next: TimeLevel) => {
    saveTimeLevel(next);
    setLevel(next);
  }, []);
  const start = useCallback(
    (next: TimeLevel) => {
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
          <Header onExit={exit} onForms={showForms} />
          <Start level={level} onLevel={choose} onStart={start} audioEnabled={audioEnabled} paused={forms} />
        </>
      ) : controller ? (
        <Round key={round} controller={controller} onExit={exit} onLevels={toLevels} onStart={start} onForms={showForms} />
      ) : (
        <>
          <Header onExit={exit} />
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

/** Close, the title, and either the round's progress with its level or the link to the reference. */
function Header({ onExit, onForms, progress, level }: { onExit: () => void; onForms?: () => void; progress?: { value: number; max: number }; level?: TimeLevel }) {
  return (
    <header className="mb-2 flex flex-col gap-2">
      <div className="flex min-h-11 items-center gap-3">
        <button
          type="button"
          onClick={onExit}
          aria-label="Close"
          className="-ml-2 flex size-11 items-center justify-center rounded-full text-2xl text-stone-500 hover:bg-stone-200/60 dark:text-stone-400 dark:hover:bg-stone-800"
        >
          ×
        </button>
        <h1 className="flex-1 text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">Time</h1>
        {level && <span className="text-sm text-stone-500 dark:text-stone-400">{LEVELS[level].name}</span>}
        {onForms && (
          <Button variant="ghost" onClick={onForms} className="-mr-3 min-h-10! px-3 text-sm text-accent-700! dark:text-accent-400!">
            All forms
          </Button>
        )}
      </div>
      {progress && <ProgressBar value={progress.value} max={progress.max} />}
    </header>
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
  level: TimeLevel;
  onLevel: (level: TimeLevel) => void;
  onStart: (level: TimeLevel) => void;
  audioEnabled: boolean;
  /** A sheet is open over the page: keys go to it. */
  paused: boolean;
}) {
  const [attempts, setAttempts] = useState<TimeAttemptRecord[]>([]);
  useEffect(() => {
    let cancelled = false;
    getTimeAttempts(db).then((a) => !cancelled && setAttempts(a), console.error);
    return () => {
      cancelled = true;
    };
  }, []);

  // Enter starts; 1–6 and the arrow keys choose the level.
  useEffect(() => {
    if (paused) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const index = TIME_LEVELS.indexOf(level);
      const picked = e.key === 'ArrowLeft' ? TIME_LEVELS[index - 1] : e.key === 'ArrowRight' ? TIME_LEVELS[index + 1] : TIME_LEVELS[Number(e.key) - 1];
      if (picked) onLevel(picked);
      else if (e.key === 'Enter' && !(e.target as HTMLElement | null)?.closest('button, a')) onStart(level);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paused, level, onLevel, onStart]);

  const { name, example } = LEVELS[level];
  const score = recentScore(attempts, level);
  return (
    <div className="flex flex-1 flex-col gap-4 pt-1">
      <div className="text-center">
        <p className="text-2xl font-semibold">What time is it?</p>
        <p className="font-kana text-stone-500 dark:text-stone-400" lang="ja">
          いま なんじ ですか
        </p>
      </div>
      <div className="flex flex-col items-center gap-3">
        <div role="radiogroup" aria-label="Level" className="flex gap-2">
          {TIME_LEVELS.map((id, i) => {
            const selected = id === level;
            const passed = recentScore(attempts, id)?.passed ?? false;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={`Level ${i + 1}: ${LEVELS[id].name}${passed ? ' (passed)' : ''}`}
                onClick={() => onLevel(id)}
                className={`relative flex size-11 items-center justify-center rounded-full font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 ${
                  selected
                    ? 'bg-accent-100 text-accent-800 ring-2 ring-accent-600 dark:bg-accent-900/40 dark:text-accent-100 dark:ring-accent-400'
                    : 'bg-white text-stone-600 ring-1 ring-stone-300 hover:ring-accent-400 dark:bg-stone-800/60 dark:text-stone-300 dark:ring-stone-600'
                }`}
              >
                {i + 1}
                {passed && <span className="absolute -bottom-2 size-1.5 rounded-full bg-emerald-500" aria-hidden />}
              </button>
            );
          })}
        </div>
        <div className="mt-1 text-center">
          <p className="font-medium">{name}</p>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            {formatClock(example)} ·{' '}
            <span className="font-kana" lang="ja">
              {timeForms(example, level).primary.kana}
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

/** How the level's latest answers went (as many as a round has); passed from `TIME.levelUpScore` right in a full round's worth. */
function recentScore(attempts: readonly TimeAttemptRecord[], level: TimeLevel): { right: number; total: number; passed: boolean } | null {
  const latest = attempts
    .filter((a) => a.level === level)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, TIME.roundSize);
  if (latest.length === 0) return null;
  const right = latest.filter((a) => a.correct).length;
  return { right, total: latest.length, passed: latest.length === TIME.roundSize && right >= TIME.levelUpScore };
}

const CARD = 'rounded-2xl bg-white p-3 ring-1 ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700';
const NOTE = 'mt-2 px-1 text-sm text-stone-600 dark:text-stone-300';
/** Enough five-minute steps to show how the rest are made. */
const FIVES = [5, 10, 15, 20].map(minutePiece);

/** A piece to tap for its sound; irregular ones in the accent colour. */
function PieceCell({ piece, label, audioEnabled }: { piece: TimePiece; label: string; audioEnabled: boolean }) {
  return (
    <button
      type="button"
      onClick={() => audioEnabled && playClip(piece.id)}
      aria-label={`${label}: ${piece.romaji}`}
      className="flex flex-col items-center rounded-xl px-1 py-1 leading-tight hover:bg-stone-100 dark:hover:bg-stone-700/60"
    >
      <span className="text-xs text-stone-400">{label}</span>
      <span className={`font-kana text-base whitespace-nowrap ${piece.not ? 'font-semibold text-accent-700 dark:text-accent-400' : ''}`} lang="ja">
        {piece.kana}
      </span>
      <span className="text-xs text-stone-500 dark:text-stone-400">{piece.romaji}</span>
    </button>
  );
}

/** The one thing a level adds, so the start page shows only what is needed now. */
function NewAtLevel({ level, audioEnabled }: { level: TimeLevel; audioEnabled: boolean }) {
  const cell = (piece: TimePiece, label: string) => <PieceCell key={piece.id} piece={piece} label={label} audioEnabled={audioEnabled} />;
  const content: Record<TimeLevel, { title: string; grid: string; cells: ReactNode; note: ReactNode }> = {
    hours: {
      title: 'the hours',
      grid: 'grid-cols-3 sm:grid-cols-4',
      cells: HOUR_PIECES.map((p, i) => cell(p, `${i + 1}:00`)),
      note: (
        <>
          Number + じ. Irregular: <Ja>よじ</Ja>, <Ja>しちじ</Ja>, <Ja>くじ</Ja>.
        </>
      ),
    },
    half: {
      title: 'half past',
      grid: 'grid-cols-1',
      cells: cell(HALF, 'half past'),
      note: (
        <>
          <Ja>はん</Ja> follows the hour: <Ja>よじ はん</Ja> is 4:30.
        </>
      ),
    },
    five: {
      title: 'minutes in steps of five',
      grid: 'grid-cols-2 sm:grid-cols-4',
      cells: FIVES.map((p, i) => cell(p, `:${String((i + 1) * 5).padStart(2, '0')}`)),
      note: (
        <>
          <Ja>ごふん</Ja> after a five, <Ja>じゅっぷん</Ja> after a ten, and so on: 25 is <Ja>にじゅうごふん</Ja>, 40 is <Ja>よんじゅっぷん</Ja>. Half past
          stays <Ja>はん</Ja>.
        </>
      ),
    },
    any: {
      title: 'every minute',
      grid: 'grid-cols-3 sm:grid-cols-5',
      cells: MINUTE_PIECES.map((p, i) => cell(p, `${i + 1}`)),
      note: (
        <>
          <Ja>ぷん</Ja> after 1, 3, 4, 6, 8 and 10. Larger numbers end the same way: 16 is <Ja>じゅうろっぷん</Ja>.
        </>
      ),
    },
    period: {
      title: 'morning and afternoon',
      grid: 'grid-cols-2',
      cells: [cell(PERIODS.am, 'a.m.'), cell(PERIODS.pm, 'p.m.')],
      note: (
        <>
          They come first: <Ja>ごご よじ はん</Ja> is 4:30 p.m.
        </>
      ),
    },
    mae: {
      title: 'before the hour',
      grid: 'grid-cols-1',
      cells: cell(MAE, 'before'),
      note: (
        <>
          <Ja>しちじ ごふん まえ</Ja> is five to seven, 6:55. Asked for a quarter, ten and five to.
        </>
      ),
    },
  };
  const { title, grid, cells, note } = content[level];
  return (
    <section className={CARD} aria-label={`New at this level: ${title}`}>
      <h2 className="px-1 text-sm text-stone-500 dark:text-stone-400">New at this level: {title}</h2>
      <div className={`mt-1 grid gap-x-1 gap-y-0.5 ${grid}`}>{cells}</div>
      <p className={NOTE}>{note}</p>
    </section>
  );
}

/** The whole reference, in a sheet: hours, minutes and what goes around them; tap to hear. */
function AllForms({ audioEnabled }: { audioEnabled: boolean }) {
  const cell = (piece: TimePiece, label: string) => <PieceCell key={piece.id} piece={piece} label={label} audioEnabled={audioEnabled} />;
  return (
    <div className="flex flex-col gap-3">
      <div className={CARD}>
        <h3 className="px-1 text-sm font-semibold">Hours</h3>
        <div className="mt-1 grid grid-cols-3 gap-x-1 gap-y-0.5 sm:grid-cols-4">{HOUR_PIECES.map((p, i) => cell(p, `${i + 1}:00`))}</div>
        <p className={NOTE}>
          Number + じ. Three are irregular: <Ja>よじ</Ja>, <Ja>しちじ</Ja> and <Ja>くじ</Ja>.
        </p>
      </div>
      <div className={CARD}>
        <h3 className="px-1 text-sm font-semibold">Minutes</h3>
        <div className="mt-1 grid grid-cols-3 gap-x-1 gap-y-0.5 sm:grid-cols-5">{MINUTE_PIECES.map((p, i) => cell(p, `${i + 1}`))}</div>
        <p className={NOTE}>
          <Ja>ふん</Ja> becomes <Ja>ぷん</Ja> after 1, 3, 4, 6, 8 and 10. Larger numbers end the same way: 16 is <Ja>じゅうろっぷん</Ja>, 20 is{' '}
          <Ja>にじゅっぷん</Ja>.
        </p>
      </div>
      <div className={CARD}>
        <h3 className="px-1 text-sm font-semibold">Around them</h3>
        <div className="mt-1 grid grid-cols-4 gap-x-1 gap-y-0.5">
          {cell(HALF, 'half past')}
          {cell(PERIODS.am, 'a.m.')}
          {cell(PERIODS.pm, 'p.m.')}
          {cell(MAE, 'before')}
        </div>
        <p className={NOTE}>
          <Ja>ごぜん</Ja> and <Ja>ごご</Ja> come first, <Ja>はん</Ja> and <Ja>まえ</Ja> last: <Ja>ごご よじ はん</Ja> is 4:30 p.m.
        </p>
      </div>
    </div>
  );
}

function Ja({ children }: { children: string }) {
  return (
    <span className="font-kana whitespace-nowrap" lang="ja">
      {children}
    </span>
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
  controller: TimePracticeController;
  onExit: () => void;
  onLevels: () => void;
  onStart: (level: TimeLevel) => void;
  onForms: () => void;
}) {
  const view = useSyncExternalStore(controller.subscribe, controller.getView);
  return (
    <>
      <Header onExit={onExit} level={view.level} progress={view.status === 'active' ? { value: view.position, max: view.total } : undefined} />
      {view.status === 'active' &&
        (view.item.mode === 'type' ? (
          <TypeStep key={view.position} view={view} controller={controller} onForms={onForms} />
        ) : (
          <PickStep key={view.position} view={view} item={view.item} controller={controller} onForms={onForms} />
        ))}
      {view.status === 'done' && <Summary view={view} onLevels={onLevels} onStart={onStart} />}
    </>
  );
}

/** Speaks the item's time (its pieces, then です). Plays by itself shortly after the screen appears if `autoplay`. */
function useSpokenTime(item: TimeItem, enabled: boolean, autoplay: boolean): () => void {
  const ids = timeClipIds(item.form).join(' ');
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

/** Once answered: R replays, Enter goes on (a focused button handles Enter itself). */
function useAnsweredKeys(answered: boolean, speak: () => void, controller: TimePracticeController) {
  useEffect(() => {
    if (!answered) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      // A sheet over the page (the reference) takes the keys.
      if (isEditing(target) || target?.closest('[role=dialog]')) return;
      if (e.key === 'r' || e.key === 'R') speak();
      else if (e.key === 'Enter' && !target?.closest('button, a')) controller.next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [answered, speak, controller]);
}

const PROMPT = 'text-sm font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400';

function TypeStep({ view, controller, onForms }: { view: Active; controller: TimePracticeController; onForms: () => void }) {
  const { item, feedback, level } = view;
  const [typed, setTyped] = useState('');
  const speak = useSpokenTime(item, view.spoken, false);

  // After answering, the time is spoken.
  useEffect(() => {
    if (feedback) speak();
  }, [feedback, speak]);
  useAnsweredKeys(feedback !== null, speak, controller);

  return (
    <div className="flex flex-1 flex-col">
      <form
        className="flex flex-col items-center gap-3 pt-4 text-center"
        onSubmit={(e) => {
          e.preventDefault();
          if (!feedback && typed.trim()) controller.submit(typed);
        }}
      >
        <p className={PROMPT}>{level === 'mae' ? 'What time is it? Say it with まえ' : 'What time is it?'}</p>
        <Clock time={item.time} className={feedback ? 'size-24' : 'size-40 sm:size-48'} />
        <p className="text-3xl font-semibold tabular-nums">{formatClock(item.time)}</p>
        <label className="w-full">
          <span className="sr-only">The time in romaji</span>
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
            className={`min-h-14 w-full rounded-2xl px-4 text-center text-2xl ring-1 placeholder:text-stone-300 focus:outline-none dark:placeholder:text-stone-600 ${
              !feedback
                ? 'bg-white ring-stone-300 focus:ring-2 focus:ring-accent-600 dark:bg-stone-800 dark:ring-stone-600'
                : feedback.correct
                  ? 'bg-emerald-100 text-emerald-900 ring-2 ring-emerald-600 dark:bg-emerald-900/50 dark:text-emerald-100'
                  : 'bg-red-100 text-red-900 ring-2 ring-red-600 dark:bg-red-900/50 dark:text-red-100'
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
          verdict={
            feedback.correct
              ? 'Correct'
              : feedback.note === 'literal'
                ? 'Right time, but this level asks for まえ'
                : feedback.answer === ''
                  ? 'It’s'
                  : 'Not quite, it’s'
          }
          note={feedback.note === 'alternative' ? `Also right. More often: ${item.form.kana}` : null}
          pieces
          speak={view.spoken ? speak : null}
          onForms={onForms}
          onNext={() => controller.next()}
        />
      )}
    </div>
  );
}

const OPTION_STYLES = {
  idle: 'bg-white ring-1 ring-stone-300 hover:bg-stone-100 active:bg-stone-200 dark:bg-stone-800 dark:ring-stone-600 dark:hover:bg-stone-700',
  correct: 'bg-emerald-100 ring-2 ring-emerald-600 dark:bg-emerald-900/50',
  wrong: 'bg-red-100 ring-2 ring-red-600 dark:bg-red-900/50',
  dim: 'bg-white ring-1 ring-stone-200 opacity-50 dark:bg-stone-800 dark:ring-stone-700',
} as const;

function PickStep({
  view,
  item,
  controller,
  onForms,
}: {
  view: Active;
  item: Extract<TimeItem, { mode: 'pick' }>;
  controller: TimePracticeController;
  onForms: () => void;
}) {
  const { feedback, level } = view;
  const { options, heard } = item;
  const speak = useSpokenTime(item, view.spoken, true);

  // A wrong pick plays the time again.
  useEffect(() => {
    if (feedback && !feedback.correct) speak();
  }, [feedback, speak]);
  useAnsweredKeys(feedback !== null, speak, controller);

  // Before answering: number keys pick, R replays.
  useEffect(() => {
    if (feedback) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || isEditing(e.target as HTMLElement | null)) return;
      const n = Number(e.key);
      if (n >= 1 && n <= options.length) controller.pick(options[n - 1]!);
      else if (e.key === 'r' || e.key === 'R') speak();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [feedback, options, controller, speak]);

  // What a clock alone can't show is written under it; once answered, every clock's time is.
  const caption = (time: ClockTime) =>
    feedback || level === 'any' ? formatClock(time) : time.period ? (time.period === 'am' ? 'a.m.' : 'p.m.') : null;

  return (
    <div className="flex flex-1 flex-col gap-4 pt-4">
      <div className="flex min-h-28 flex-col items-center justify-center gap-3 text-center">
        <p className={PROMPT}>{heard ? 'Which time do you hear?' : 'Which clock shows this time?'}</p>
        {heard && !feedback ? (
          <SpeakerButton onPlay={speak} label="Play the time again" />
        ) : (
          <TimeKana form={item.form} desu />
        )}
      </div>
      <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="Answer options">
        {options.map((option, i) => {
          const key = timeKey(option);
          const state = !feedback ? 'idle' : key === timeKey(item.time) ? 'correct' : feedback.answer === key ? 'wrong' : 'dim';
          return (
            <button
              key={key}
              type="button"
              disabled={feedback !== null}
              onClick={() => controller.pick(option)}
              aria-label={`Clock ${i + 1}${feedback ? `: ${formatClock(option)}` : ''}`}
              className={`relative flex flex-col items-center gap-1 rounded-2xl p-2.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 ${OPTION_STYLES[state]}`}
            >
              <span className="absolute top-2 left-3 hidden text-xs text-stone-400 [@media(hover:hover)]:inline">{i + 1}</span>
              <Clock time={option} size="small" className={feedback ? 'size-16' : 'size-28 sm:size-32'} />
              {caption(option) && <span className="text-sm text-stone-600 tabular-nums dark:text-stone-300">{caption(option)}</span>}
            </button>
          );
        })}
      </div>
      {!feedback && (
        <Button variant="ghost" onClick={() => controller.dontKnow()} className="self-center">
          I don’t know
        </Button>
      )}
      {feedback && (
        <Answer
          feedback={feedback}
          verdict={feedback.correct ? 'Correct' : 'It was'}
          note={null}
          digits={formatClock(item.time)}
          speak={view.spoken ? speak : null}
          onForms={onForms}
          onNext={() => controller.next()}
        />
      )}
    </div>
  );
}

/**
 * After answering: the verdict, the time in kana and romaji (wrong pieces
 * marked), for a typed answer its pieces one by one, replay and Next.
 */
function Answer({
  feedback,
  verdict,
  note,
  pieces = false,
  digits,
  speak,
  onForms,
  onNext,
}: {
  feedback: TimeFeedback;
  verdict: string;
  note: string | null;
  /** A typed answer: show the time in kana and list its pieces with what they mean (a picked one already shows the kana above). */
  pieces?: boolean;
  /** The time in digits, where the page doesn't already show it. */
  digits?: string;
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
        {pieces && <TimeKana form={form} />}
        <p className="text-lg text-stone-600 dark:text-stone-300">
          {feedback.pieces.map(({ piece, ok }, i) => (
            <span key={i}>
              {i > 0 && ' '}
              <span className={ok ? '' : 'font-medium text-red-700 underline decoration-2 underline-offset-4 dark:text-red-400'}>{piece.romaji}</span>
            </span>
          ))}
          {digits && <span className="text-stone-400 tabular-nums dark:text-stone-500"> · {digits}</span>}
        </p>
      </div>
      {note && (
        <p className="font-kana text-sm text-stone-600 dark:text-stone-300" lang="ja">
          {note}
        </p>
      )}
      {pieces ? (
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
        feedback.pieces.filter((p) => !p.ok && p.piece.not).map(({ piece }) => <Slip key={piece.id} piece={piece} typed="" />)
      )}
      {!correct && (
        <button type="button" onClick={onForms} className="text-sm text-accent-700 underline-offset-4 hover:underline dark:text-accent-400">
          See all forms
        </button>
      )}
      <div className="mt-1 flex w-full items-center gap-3">
        {speak && <SpeakerButton onPlay={speak} label="Play the time" />}
        <Button onClick={onNext} className="flex-1" autoFocus>
          Next <KeyHint>Enter</KeyHint>
        </Button>
      </div>
    </div>
  );
}

/** A time in large kana; each piece stays on one line. */
function TimeKana({ form, desu = false }: { form: TimeForm; desu?: boolean }) {
  return (
    <p className="flex flex-wrap justify-center gap-x-[0.4em] font-kana text-3xl" lang="ja">
      {form.pieces.map((piece, i) => (
        <span key={i} className="whitespace-nowrap">
          {piece.kana}
        </span>
      ))}
      {desu && <span className="text-stone-400 dark:text-stone-500">です</span>}
    </p>
  );
}

/** What went wrong with a piece: the regular form it isn't, or else what was typed for it. */
function Slip({ piece, typed }: { piece: TimePiece; typed: string }) {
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

function Summary({ view, onLevels, onStart }: { view: Extract<TimeView, { status: 'done' }>; onLevels: () => void; onStart: (level: TimeLevel) => void }) {
  const correct = view.results.filter((r) => r.correct).length;
  const next = TIME_LEVELS[TIME_LEVELS.indexOf(view.level) + 1];
  const levelUp = next !== undefined && correct >= TIME.levelUpScore;
  return (
    <div className="flex flex-1 flex-col gap-5 pt-6">
      <div className="text-center">
        <p className="text-3xl font-semibold">
          {correct} of {view.results.length} right
        </p>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          {LEVELS[view.level].name}
          {levelUp && `. Ready for the next level: ${LEVELS[next].name.toLowerCase()}.`}
        </p>
      </div>
      <ul className="flex flex-col divide-y divide-stone-200 rounded-2xl bg-white ring-1 ring-stone-200 dark:divide-stone-700 dark:bg-stone-800 dark:ring-stone-700">
        {view.results.map(({ time, form, correct: ok, mode }, i) => (
          <li key={i} className="flex items-center gap-3 px-4 py-2">
            <span className={ok ? 'text-emerald-600' : 'text-red-600'} aria-label={ok ? 'right' : 'wrong'}>
              {ok ? '✓' : '✗'}
            </span>
            <span className="w-12 shrink-0 text-sm text-stone-500 tabular-nums dark:text-stone-400">{formatClock({ ...time, period: undefined })}</span>
            <button
              type="button"
              onClick={() => view.spoken && hasClips(timeClipIds(form)) && playClips(timeClipIds(form))}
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
            {mode === 'pick' && <span className="text-xs text-stone-400">picked</span>}
          </li>
        ))}
      </ul>
      <div className="mt-auto flex flex-col gap-3">
        {levelUp && (
          <Button onClick={() => onStart(next)} autoFocus>
            Next level: {LEVELS[next].name}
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

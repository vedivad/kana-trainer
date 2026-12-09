import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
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
  timeForms,
  timeKey,
} from '../../engine/clock.ts';
import { TIME } from '../../engine/config.ts';
import type { TimeAttemptRecord } from '../../types.ts';
import { hasClips, playClip, playClips } from '../audio.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { Clock } from '../components/Clock.tsx';
import { ReadingHeader } from '../components/ReadingHeader.tsx';
import { SpeakerButton } from '../components/SpeakerButton.tsx';
import { PACING } from '../config.ts';
import { isEditing } from '../keys.ts';
import { navigate } from '../router.ts';
import { type TimeFeedback, type TimeItem, type TimeView, TimePracticeController, timeClipIds } from '../state/TimePracticeController.ts';
import { useAudioEnabled } from '../state/useAudioEnabled.ts';

type Active = Extract<TimeView, { status: 'active' }>;

/** The levels, in the lesson's order, each with a time that shows what it adds. */
const LEVELS: Record<TimeLevel, { name: string; example: ClockTime }> = {
  hours: { name: 'Full hours', example: { hour: 4, minute: 0 } },
  half: { name: 'Half hours', example: { hour: 4, minute: 30 } },
  five: { name: 'Five-minute steps', example: { hour: 4, minute: 15 } },
  any: { name: 'Any minute', example: { hour: 4, minute: 8 } },
  period: { name: 'Morning and afternoon', example: { hour: 4, minute: 0, period: 'pm' } },
  mae: { name: 'Before the hour', example: { hour: 3, minute: 55 } },
};

const LEVEL_KEY = 'kana-trainer:time-level';

function loadLevel(): TimeLevel {
  try {
    const stored = localStorage.getItem(LEVEL_KEY);
    return TIME_LEVELS.find((l) => l === stored) ?? 'hours';
  } catch {
    return 'hours';
  }
}

function saveLevel(level: TimeLevel): void {
  try {
    localStorage.setItem(LEVEL_KEY, level);
  } catch {
    // Storage can be unavailable (private mode); remembering is a convenience.
  }
}

/**
 * Telling the time: pick a level, then rounds of clocks to say (typed in
 * romaji) and spoken times to find the clock for.
 */
export function TimePracticeScreen() {
  const [level, setLevel] = useState<TimeLevel>(loadLevel);
  /** Null on the start page; counts rounds, so each gets a fresh controller. */
  const [round, setRound] = useState<number | null>(null);
  const [controller, setController] = useState<TimePracticeController | null>(null);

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
  const start = (next: TimeLevel) => {
    saveLevel(next);
    setLevel(next);
    setController(null);
    setRound((r) => (r ?? 0) + 1);
  };
  const toLevels = () =>
    void flush().then(() => {
      setController(null);
      setRound(null);
    });

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 pt-3 pb-6">
      {round === null ? (
        <>
          <ReadingHeader tab="time" onExit={exit} />
          <Start level={level} onLevel={setLevel} onStart={() => start(level)} />
        </>
      ) : controller ? (
        <Round key={round} controller={controller} onExit={exit} onLevels={toLevels} onStart={start} />
      ) : (
        <>
          <ReadingHeader tab="time" onExit={exit} />
          <p className="m-auto text-stone-500 dark:text-stone-400">Loading…</p>
        </>
      )}
    </main>
  );
}

// ---- Start: levels and the pieces ----

function Start({ level, onLevel, onStart }: { level: TimeLevel; onLevel: (level: TimeLevel) => void; onStart: () => void }) {
  const audioEnabled = useAudioEnabled();
  const [attempts, setAttempts] = useState<TimeAttemptRecord[]>([]);
  useEffect(() => {
    let cancelled = false;
    getTimeAttempts(db).then((a) => !cancelled && setAttempts(a), console.error);
    return () => {
      cancelled = true;
    };
  }, []);

  // Enter starts, 1–6 choose the level. (No autofocus on Start: focusing it would scroll a short window past the title.)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const picked = TIME_LEVELS[Number(e.key) - 1];
      if (picked) onLevel(picked);
      else if (e.key === 'Enter' && !(e.target as HTMLElement | null)?.closest('button, a')) onStart();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onLevel, onStart]);

  return (
    <div className="flex flex-1 flex-col gap-5 pt-3">
      <div>
        <h1 className="text-xl font-semibold">What time is it?</h1>
        <p className="font-kana text-stone-500 dark:text-stone-400" lang="ja">
          いま なんじ ですか
        </p>
      </div>
      <div role="radiogroup" aria-label="Level" className="flex flex-col gap-2">
        {TIME_LEVELS.map((id, i) => {
          const { name, example } = LEVELS[id];
          const selected = id === level;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onLevel(id)}
              className={`flex min-h-13 items-center gap-3 rounded-2xl px-4 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 ${
                selected
                  ? 'bg-accent-100 ring-2 ring-accent-600 dark:bg-accent-900/40 dark:ring-accent-400'
                  : 'bg-white ring-1 ring-stone-200 hover:ring-accent-400 dark:bg-stone-800/60 dark:ring-stone-700'
              }`}
            >
              <span className="w-4 shrink-0 text-sm text-stone-400">{i + 1}</span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium">{name}</span>
                <span className="text-sm text-stone-500 dark:text-stone-400">
                  {formatClock(example)} ·{' '}
                  <span className="font-kana" lang="ja">
                    {timeForms(example, id).primary.kana}
                  </span>
                </span>
              </span>
              <span className="shrink-0 text-sm text-stone-500 tabular-nums dark:text-stone-400">{recentScore(attempts, id)}</span>
            </button>
          );
        })}
      </div>
      <Button onClick={onStart}>
        Start · {LEVELS[level].name} <KeyHint>Enter</KeyHint>
      </Button>
      <Pieces audioEnabled={audioEnabled} />
    </div>
  );
}

/** "8/10": how the level's latest answers went (as many as a round has). */
function recentScore(attempts: readonly TimeAttemptRecord[], level: TimeLevel): string {
  const latest = attempts
    .filter((a) => a.level === level)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, TIME.roundSize);
  return latest.length === 0 ? '' : `${latest.filter((a) => a.correct).length}/${latest.length}`;
}

/** The reference: hours and minutes with the irregular ones marked; tap to hear. */
function Pieces({ audioEnabled }: { audioEnabled: boolean }) {
  const cell = (p: TimePiece, label: string) => (
    <button
      key={p.id}
      type="button"
      onClick={() => audioEnabled && playClip(p.id)}
      aria-label={`${label}: ${p.romaji}`}
      className="flex flex-col items-center rounded-xl px-1 py-1.5 hover:bg-stone-100 dark:hover:bg-stone-700/60"
    >
      <span className="text-xs text-stone-400">{label}</span>
      <span className={`font-kana text-base whitespace-nowrap ${p.not ? 'font-semibold text-accent-700 dark:text-accent-400' : ''}`} lang="ja">
        {p.kana}
      </span>
      <span className="text-xs text-stone-500 dark:text-stone-400">{p.romaji}</span>
    </button>
  );
  const card = 'rounded-2xl bg-white p-3 ring-1 ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700';
  return (
    <section className="flex flex-col gap-3" aria-label="How times are said">
      <div className={card}>
        <h2 className="px-1 text-sm font-semibold">Hours</h2>
        <div className="mt-1 grid grid-cols-3 gap-x-1 gap-y-0.5 sm:grid-cols-4">{HOUR_PIECES.map((p, i) => cell(p, `${i + 1}:00`))}</div>
        <p className="mt-2 px-1 text-sm text-stone-600 dark:text-stone-300">
          Number + じ. Three are irregular: <Ja>よじ</Ja>, <Ja>しちじ</Ja> and <Ja>くじ</Ja>.
        </p>
      </div>
      <div className={card}>
        <h2 className="px-1 text-sm font-semibold">Minutes</h2>
        <div className="mt-1 grid grid-cols-3 gap-x-1 gap-y-0.5 sm:grid-cols-5">{MINUTE_PIECES.map((p, i) => cell(p, `${i + 1}`))}</div>
        <p className="mt-2 px-1 text-sm text-stone-600 dark:text-stone-300">
          <Ja>ふん</Ja> becomes <Ja>ぷん</Ja> after 1, 3, 4, 6, 8 and 10. Larger numbers end the same way: 16 is <Ja>じゅうろっぷん</Ja>, 20 is{' '}
          <Ja>にじゅっぷん</Ja>.
        </p>
      </div>
      <div className={card}>
        <h2 className="px-1 text-sm font-semibold">Around them</h2>
        <div className="mt-1 grid grid-cols-2 gap-x-1 gap-y-0.5 sm:grid-cols-4">
          {cell(HALF, 'half past')}
          {cell(PERIODS.am, 'a.m.')}
          {cell(PERIODS.pm, 'p.m.')}
          {cell(MAE, 'before')}
        </div>
        <p className="mt-2 px-1 text-sm text-stone-600 dark:text-stone-300">
          <Ja>ごぜん</Ja> and <Ja>ごご</Ja> come first, <Ja>はん</Ja> and <Ja>まえ</Ja> last: <Ja>ごご よじ はん</Ja> is 4:30 p.m.
        </p>
      </div>
    </section>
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
}: {
  controller: TimePracticeController;
  onExit: () => void;
  onLevels: () => void;
  onStart: (level: TimeLevel) => void;
}) {
  const view = useSyncExternalStore(controller.subscribe, controller.getView);
  return (
    <>
      <ReadingHeader tab="time" onExit={onExit} progress={view.status === 'active' ? { value: view.position, max: view.total } : undefined} />
      {view.status === 'active' &&
        (view.item.mode === 'type' ? (
          <TypeStep key={view.position} view={view} controller={controller} />
        ) : (
          <PickStep key={view.position} view={view} item={view.item} controller={controller} />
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
      if (isEditing(target)) return;
      if (e.key === 'r' || e.key === 'R') speak();
      else if (e.key === 'Enter' && !target?.closest('button, a')) controller.next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [answered, speak, controller]);
}

const PROMPT = 'text-sm font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400';

function TypeStep({ view, controller }: { view: Active; controller: TimePracticeController }) {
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

function PickStep({ view, item, controller }: { view: Active; item: Extract<TimeItem, { mode: 'pick' }>; controller: TimePracticeController }) {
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

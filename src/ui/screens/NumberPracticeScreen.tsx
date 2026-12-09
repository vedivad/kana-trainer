import { type ReactNode, useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { db } from '../../db/instance.ts';
import { getNumberAttempts } from '../../db/repo.ts';
import { NUMBERS } from '../../engine/config.ts';
import { type NumberForm, type NumberLevel, type NumberPiece, NUMBER_LEVELS, formatNumber, numberForms, placePieces } from '../../engine/numbers.ts';
import type { NumberAttemptRecord } from '../../types.ts';
import { hasClips, playClips } from '../audio.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { DrillHeader, Ja, LevelChips, PieceCell } from '../components/Drill.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { SpeakerButton } from '../components/SpeakerButton.tsx';
import { PACING } from '../config.ts';
import { CARD, NOTE, PROMPT, recentScore, useAnsweredKeys } from '../drill.ts';
import { isEditing } from '../keys.ts';
import { NUMBER_LEVEL_INFO, loadNumberLevel, saveNumberLevel } from '../numberLevels.ts';
import { navigate } from '../router.ts';
import { type NumberFeedback, type NumberItem, type NumberView, NumberPracticeController, numberClipIds } from '../state/NumberPracticeController.ts';
import { useAudioEnabled } from '../state/useAudioEnabled.ts';

type Active = Extract<NumberView, { status: 'active' }>;

/** The most digits a level's numbers have. */
const MAX_DIGITS = 5;

/**
 * Counting: pick a level, then rounds of numbers to say (typed in romaji) and
 * numbers said, to write down in digits. `hub`: opened from the Numbers page,
 * which closing goes back to.
 */
export function NumberPracticeScreen({ hub = false }: { hub?: boolean }) {
  const [level, setLevel] = useState<NumberLevel>(loadNumberLevel);
  /** Null on the start page; counts rounds, so each gets a fresh controller. */
  const [round, setRound] = useState<number | null>(null);
  const [controller, setController] = useState<NumberPracticeController | null>(null);
  const [forms, setForms] = useState(false);
  const audioEnabled = useAudioEnabled();

  useEffect(() => {
    if (round === null) return;
    let cancelled = false;
    NumberPracticeController.start(db, level).then((c) => !cancelled && setController(c), console.error);
    return () => {
      cancelled = true;
    };
  }, [round, level]);

  const flush = () => controller?.flush() ?? Promise.resolve();
  const exit = () => void flush().then(() => navigate(hub ? '#/numbers' : '#/'));
  const choose = useCallback((next: NumberLevel) => {
    saveNumberLevel(next);
    setLevel(next);
  }, []);
  const start = useCallback(
    (next: NumberLevel) => {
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
          <DrillHeader title="Counting" onExit={exit} onForms={showForms} />
          <Start level={level} onLevel={choose} onStart={start} audioEnabled={audioEnabled} paused={forms} />
        </>
      ) : controller ? (
        <Round key={round} controller={controller} onExit={exit} onLevels={toLevels} onStart={start} onForms={showForms} />
      ) : (
        <>
          <DrillHeader title="Counting" onExit={exit} />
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
  level: NumberLevel;
  onLevel: (level: NumberLevel) => void;
  onStart: (level: NumberLevel) => void;
  audioEnabled: boolean;
  /** A sheet is open over the page: keys go to it. */
  paused: boolean;
}) {
  const [attempts, setAttempts] = useState<NumberAttemptRecord[]>([]);
  useEffect(() => {
    let cancelled = false;
    getNumberAttempts(db).then((a) => !cancelled && setAttempts(a), console.error);
    return () => {
      cancelled = true;
    };
  }, []);

  // Enter starts; 1–5 and the arrow keys choose the level.
  useEffect(() => {
    if (paused) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const index = NUMBER_LEVELS.indexOf(level);
      const picked = e.key === 'ArrowLeft' ? NUMBER_LEVELS[index - 1] : e.key === 'ArrowRight' ? NUMBER_LEVELS[index + 1] : NUMBER_LEVELS[Number(e.key) - 1];
      if (picked) onLevel(picked);
      else if (e.key === 'Enter' && !(e.target as HTMLElement | null)?.closest('button, a')) onStart(level);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paused, level, onLevel, onStart]);

  const { name, example } = NUMBER_LEVEL_INFO[level];
  const score = recentScore(attempts, level, NUMBERS);
  return (
    <div className="flex flex-1 flex-col gap-4 pt-1">
      <div className="text-center">
        <p className="text-2xl font-semibold">How many?</p>
        <p className="font-kana text-stone-500 dark:text-stone-400" lang="ja">
          いくつ ですか
        </p>
      </div>
      <div className="flex flex-col items-center gap-3">
        <LevelChips
          levels={NUMBER_LEVELS.map((id) => ({ id, name: NUMBER_LEVEL_INFO[id].name, passed: recentScore(attempts, id, NUMBERS)?.passed ?? false }))}
          selected={level}
          onSelect={onLevel}
        />
        <div className="mt-1 text-center">
          <p className="font-medium">{name}</p>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            {formatNumber(example)} ·{' '}
            <span className="font-kana" lang="ja">
              {numberForms(example).primary.kana}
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

const ONES = placePieces('one');
const TENS = placePieces('ten');
const HUNDREDS = placePieces('hundred');
const THOUSANDS = placePieces('thousand');
const MAN = placePieces('man');

/** The pieces a level adds, with the rule for putting them together. */
function levelContent(level: NumberLevel): { title: string; grid: string; pieces: readonly NumberPiece[]; note: ReactNode } {
  switch (level) {
    case 'ten':
      return {
        title: 'one to ten',
        grid: 'grid-cols-5',
        pieces: [...ONES, TENS[0]!],
        note: (
          <>
            4, 7 and 9 have a second reading: <Ja>し</Ja>, <Ja>しち</Ja> and <Ja>く</Ja>. Both count as right here.
          </>
        ),
      };
    case 'tens':
      return {
        title: 'the tens',
        grid: 'grid-cols-3',
        pieces: TENS,
        note: (
          <>
            The tens, then the ones: 47 is <Ja>よんじゅう なな</Ja>. Before <Ja>じゅう</Ja> it’s always <Ja>よん</Ja>, <Ja>なな</Ja> and <Ja>きゅう</Ja>.
          </>
        ),
      };
    case 'hundreds':
      return {
        title: 'the hundreds',
        grid: 'grid-cols-3',
        pieces: HUNDREDS,
        note: (
          <>
            <Ja>ひゃく</Ja> changes after 3, 6 and 8: <Ja>さんびゃく</Ja>, <Ja>ろっぴゃく</Ja>, <Ja>はっぴゃく</Ja>. 100 is <Ja>ひゃく</Ja> alone. Zeros
            aren’t said: 305 is <Ja>さんびゃく ご</Ja>.
          </>
        ),
      };
    case 'thousands':
      return {
        title: 'the thousands',
        grid: 'grid-cols-3',
        pieces: THOUSANDS,
        note: (
          <>
            <Ja>せん</Ja> changes after 3 and 8: <Ja>さんぜん</Ja>, <Ja>はっせん</Ja>. 1,000 is <Ja>せん</Ja> alone.
          </>
        ),
      };
    case 'man':
      return {
        title: 'ten thousands',
        grid: 'grid-cols-3',
        pieces: MAN,
        note: (
          <>
            Japanese counts in ten-thousands, <Ja>まん</Ja>. 10,000 keeps its <Ja>いち</Ja>: <Ja>いちまん</Ja>. 25,000 is <Ja>にまん ごせん</Ja>.
          </>
        ),
      };
  }
}

function PieceGrid({ pieces, grid, audioEnabled }: { pieces: readonly NumberPiece[]; grid: string; audioEnabled: boolean }) {
  return (
    <div className={`mt-1 grid gap-x-1 gap-y-0.5 ${grid}`}>
      {pieces.map((p) => (
        <PieceCell key={p.id} piece={p} label={p.meaning} audioEnabled={audioEnabled} />
      ))}
    </div>
  );
}

/** The one thing a level adds, so the start page shows only what is needed now. */
function NewAtLevel({ level, audioEnabled }: { level: NumberLevel; audioEnabled: boolean }) {
  const { title, grid, pieces, note } = levelContent(level);
  return (
    <section className={CARD} aria-label={`New at this level: ${title}`}>
      <h2 className="px-1 text-sm text-stone-500 dark:text-stone-400">New at this level: {title}</h2>
      <PieceGrid pieces={pieces} grid={grid} audioEnabled={audioEnabled} />
      <p className={NOTE}>{note}</p>
    </section>
  );
}

/** The whole reference, in a sheet: every level's pieces; tap to hear. */
function AllForms({ audioEnabled }: { audioEnabled: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      {NUMBER_LEVELS.map((level) => {
        const { title, grid, pieces, note } = levelContent(level);
        return (
          <div key={level} className={CARD}>
            <h3 className="px-1 text-sm font-semibold first-letter:uppercase">{title}</h3>
            <PieceGrid pieces={pieces} grid={grid} audioEnabled={audioEnabled} />
            <p className={NOTE}>{note}</p>
          </div>
        );
      })}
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
  controller: NumberPracticeController;
  onExit: () => void;
  onLevels: () => void;
  onStart: (level: NumberLevel) => void;
  onForms: () => void;
}) {
  const view = useSyncExternalStore(controller.subscribe, controller.getView);
  return (
    <>
      <DrillHeader
        title="Counting"
        onExit={onExit}
        levelName={NUMBER_LEVEL_INFO[view.level].name}
        progress={view.status === 'active' ? { value: view.position, max: view.total } : undefined}
      />
      {view.status === 'active' &&
        (view.item.mode === 'type' ? (
          <TypeStep key={view.position} view={view} controller={controller} onForms={onForms} />
        ) : (
          <HearStep key={view.position} view={view} controller={controller} onForms={onForms} />
        ))}
      {view.status === 'done' && <Summary view={view} onLevels={onLevels} onStart={onStart} />}
    </>
  );
}

/** Speaks the item's number (its pieces, one after another). Plays by itself shortly after the screen appears if `autoplay`. */
function useSpokenNumber(item: NumberItem, enabled: boolean, autoplay: boolean): () => void {
  const ids = numberClipIds(item.form).join(' ');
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

const ANSWER_BOX = {
  idle: 'bg-white ring-1 ring-stone-300 dark:bg-stone-800 dark:ring-stone-600',
  correct: 'bg-emerald-100 text-emerald-900 ring-2 ring-emerald-600 dark:bg-emerald-900/50 dark:text-emerald-100',
  wrong: 'bg-red-100 text-red-900 ring-2 ring-red-600 dark:bg-red-900/50 dark:text-red-100',
} as const;

function TypeStep({ view, controller, onForms }: { view: Active; controller: NumberPracticeController; onForms: () => void }) {
  const { item, feedback } = view;
  const [typed, setTyped] = useState('');
  const speak = useSpokenNumber(item, view.spoken, false);
  const next = useCallback(() => controller.next(), [controller]);

  // After answering, the number is spoken.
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
        <p className={PROMPT}>Say this number</p>
        <p className={`font-semibold tabular-nums ${feedback ? 'text-5xl' : 'py-6 text-7xl'}`}>{formatNumber(item.number)}</p>
        <label className="w-full">
          <span className="sr-only">The number in romaji</span>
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

const KEY_STYLE =
  'flex min-h-13 items-center justify-center rounded-2xl bg-white text-2xl tabular-nums ring-1 ring-stone-300 transition-colors hover:bg-stone-100 active:bg-stone-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 disabled:opacity-40 dark:bg-stone-800 dark:ring-stone-600 dark:hover:bg-stone-700';

function HearStep({ view, controller, onForms }: { view: Active; controller: NumberPracticeController; onForms: () => void }) {
  const { item, feedback } = view;
  const [digits, setDigits] = useState('');
  const speak = useSpokenNumber(item, view.spoken, item.heard);
  const next = useCallback(() => controller.next(), [controller]);

  // A wrong answer plays the number again.
  useEffect(() => {
    if (feedback && !feedback.correct) speak();
  }, [feedback, speak]);
  useAnsweredKeys(feedback !== null, speak, next);

  const press = useCallback((d: string) => setDigits((v) => (v.length >= MAX_DIGITS || (v === '' && d === '0') ? v : v + d)), []);
  const erase = useCallback(() => setDigits((v) => v.slice(0, -1)), []);
  const check = useCallback(() => {
    if (digits !== '') controller.submitDigits(digits);
  }, [digits, controller]);

  // Before answering: the keyboard's digits type, Backspace erases, Enter checks, R replays.
  useEffect(() => {
    if (feedback) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isEditing(e.target as HTMLElement | null)) return;
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') erase();
      else if (e.repeat) return;
      else if (e.key === 'Enter' && !(e.target as HTMLElement | null)?.closest('button, a')) {
        // Otherwise the same key press would go on to click Next, which takes the focus once the answer shows.
        e.preventDefault();
        check();
      } else if (e.key === 'r' || e.key === 'R') speak();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [feedback, press, erase, check, speak]);

  const shown = feedback ? feedback.answer : digits;
  return (
    <div className="flex flex-1 flex-col gap-3 pt-4">
      <div className="flex min-h-24 flex-col items-center justify-center gap-3 text-center">
        <p className={PROMPT}>{item.heard ? 'Which number do you hear?' : 'Write this number in digits'}</p>
        {item.heard && !feedback ? <SpeakerButton onPlay={speak} label="Play the number again" /> : <NumberKana form={item.form} />}
      </div>
      <p
        aria-label="Your answer"
        aria-live="polite"
        className={`flex min-h-16 items-center justify-center rounded-2xl text-4xl font-semibold tabular-nums ${
          !feedback ? ANSWER_BOX.idle : feedback.correct ? ANSWER_BOX.correct : ANSWER_BOX.wrong
        }`}
      >
        {shown === '' ? <span className="text-stone-300 dark:text-stone-600">–</span> : formatNumber(Number(shown))}
      </p>
      {!feedback && (
        <>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Digits">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button key={d} type="button" onClick={() => press(d)} className={KEY_STYLE}>
                {d}
              </button>
            ))}
            <button type="button" onClick={erase} disabled={digits === ''} aria-label="Delete the last digit" className={KEY_STYLE}>
              ⌫
            </button>
            <button type="button" onClick={() => press('0')} className={KEY_STYLE}>
              0
            </button>
            <Button onClick={check} disabled={digits === ''} aria-label="Check" className="min-h-13! px-0 text-2xl">
              ✓
            </Button>
          </div>
          <Button variant="ghost" onClick={() => controller.dontKnow()} className="self-center">
            I don’t know
          </Button>
        </>
      )}
      {feedback && (
        <Answer
          feedback={feedback}
          verdict={feedback.correct ? 'Correct' : 'It was'}
          note={null}
          digits={feedback.correct ? undefined : formatNumber(item.number)}
          speak={view.spoken ? speak : null}
          onForms={onForms}
          onNext={next}
        />
      )}
    </div>
  );
}

/**
 * After answering: the verdict, the number in romaji (wrong pieces marked),
 * for a typed answer its pieces one by one, replay and Next.
 */
function Answer({
  feedback,
  verdict,
  note,
  kana = false,
  pieces = false,
  digits,
  speak,
  onForms,
  onNext,
}: {
  feedback: NumberFeedback;
  verdict: string;
  note: string | null;
  /** Show the number in kana (a heard one already shows it above). */
  kana?: boolean;
  /** A typed answer: list its pieces with what they stand for. */
  pieces?: boolean;
  /** The number in digits, where the page doesn't already show it. */
  digits?: string;
  speak: (() => void) | null;
  /** Opens the reference (offered after a wrong answer). */
  onForms: () => void;
  onNext: () => void;
}) {
  const { correct, form } = feedback;
  return (
    <div className="mt-4 flex flex-col items-center gap-2.5 text-center" aria-live="polite">
      <p className={`font-medium ${correct ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
        {verdict}
        {digits && <span className="tabular-nums"> {digits}</span>}
      </p>
      <div>
        {kana && <NumberKana form={form} />}
        <p className="text-lg text-stone-600 dark:text-stone-300">
          {feedback.pieces.map(({ piece, ok }, i) => (
            <span key={i}>
              {i > 0 && ' '}
              <span className={ok ? '' : 'font-medium text-red-700 underline decoration-2 underline-offset-4 dark:text-red-400'}>{piece.romaji}</span>
            </span>
          ))}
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
                <span className="text-sm text-stone-500 tabular-nums dark:text-stone-400">{piece.meaning}</span>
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
        {speak && <SpeakerButton onPlay={speak} label="Play the number" />}
        <Button onClick={onNext} className="flex-1" autoFocus>
          Next <KeyHint>Enter</KeyHint>
        </Button>
      </div>
    </div>
  );
}

/** A number in large kana; each piece stays on one line. */
function NumberKana({ form }: { form: NumberForm }) {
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
function Slip({ piece, typed }: { piece: NumberPiece; typed: string }) {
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

function Summary({ view, onLevels, onStart }: { view: Extract<NumberView, { status: 'done' }>; onLevels: () => void; onStart: (level: NumberLevel) => void }) {
  const correct = view.results.filter((r) => r.correct).length;
  const next = NUMBER_LEVELS[NUMBER_LEVELS.indexOf(view.level) + 1];
  const levelUp = next !== undefined && correct >= NUMBERS.levelUpScore;
  const play = (form: NumberForm) => view.audio.enabled && hasClips(numberClipIds(form)) && playClips(numberClipIds(form));
  return (
    <div className="flex flex-1 flex-col gap-5 pt-6">
      <div className="text-center">
        <p className="text-3xl font-semibold">
          {correct} of {view.results.length} right
        </p>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          {NUMBER_LEVEL_INFO[view.level].name}
          {levelUp && `. Ready for the next level: ${NUMBER_LEVEL_INFO[next].name.toLowerCase()}.`}
        </p>
      </div>
      <ul className="flex flex-col divide-y divide-stone-200 rounded-2xl bg-white ring-1 ring-stone-200 dark:divide-stone-700 dark:bg-stone-800 dark:ring-stone-700">
        {view.results.map(({ number, form, correct: ok, mode }, i) => (
          <li key={i} className="flex items-center gap-3 px-4 py-2">
            <span className={ok ? 'text-emerald-600' : 'text-red-600'} aria-label={ok ? 'right' : 'wrong'}>
              {ok ? '✓' : '✗'}
            </span>
            <span className="w-14 shrink-0 text-sm text-stone-500 tabular-nums dark:text-stone-400">{formatNumber(number)}</span>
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
            {mode === 'hear' && <span className="text-xs text-stone-400">digits</span>}
          </li>
        ))}
      </ul>
      <div className="mt-auto flex flex-col gap-3">
        {levelUp && (
          <Button onClick={() => onStart(next)} autoFocus>
            Next level: {NUMBER_LEVEL_INFO[next].name}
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

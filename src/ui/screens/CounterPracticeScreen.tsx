import { type ReactNode, useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { db } from '../../db/instance.ts';
import { getCounterAttempts } from '../../db/repo.ts';
import { COUNTERS } from '../../engine/config.ts';
import {
  type Count,
  type CountPiece,
  type CounterId,
  type CounterLevel,
  COUNTER_IDS,
  COUNTER_INFO,
  COUNTER_LEVELS,
  LEVEL_COUNTERS,
  countKey,
  countPiece,
  counterPieces,
  formatCount,
} from '../../engine/counters.ts';
import type { CounterAttemptRecord } from '../../types.ts';
import { hasClips, playClips } from '../audio.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { DrillHeader, Ja, LevelChips, PieceCell } from '../components/Drill.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { SpeakerButton } from '../components/SpeakerButton.tsx';
import { ThingIcon, Things } from '../components/Things.tsx';
import { PACING } from '../config.ts';
import { COUNTER_LEVEL_INFO, loadCounterLevel, saveCounterLevel } from '../counterLevels.ts';
import { CARD, NOTE, PROMPT, recentScore, useAnsweredKeys } from '../drill.ts';
import { isEditing } from '../keys.ts';
import { navigate } from '../router.ts';
import { type CounterFeedback, type CounterItem, type CounterView, CounterPracticeController } from '../state/CounterPracticeController.ts';
import { useAudioEnabled } from '../state/useAudioEnabled.ts';

type Active = Extract<CounterView, { status: 'active' }>;

/**
 * Counters: pick a level, then rounds of pictures to count aloud (typed in
 * romaji) and spoken counts to find the picture for. `hub`: opened from the
 * Numbers page, which closing goes back to.
 */
export function CounterPracticeScreen({ hub = false }: { hub?: boolean }) {
  const [level, setLevel] = useState<CounterLevel>(loadCounterLevel);
  /** Null on the start page; counts rounds, so each gets a fresh controller. */
  const [round, setRound] = useState<number | null>(null);
  const [controller, setController] = useState<CounterPracticeController | null>(null);
  const [forms, setForms] = useState(false);
  const audioEnabled = useAudioEnabled();

  useEffect(() => {
    if (round === null) return;
    let cancelled = false;
    CounterPracticeController.start(db, level).then((c) => !cancelled && setController(c), console.error);
    return () => {
      cancelled = true;
    };
  }, [round, level]);

  const flush = () => controller?.flush() ?? Promise.resolve();
  const exit = () => void flush().then(() => navigate(hub ? '#/numbers' : '#/'));
  const choose = useCallback((next: CounterLevel) => {
    saveCounterLevel(next);
    setLevel(next);
  }, []);
  const start = useCallback(
    (next: CounterLevel) => {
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
          <DrillHeader title="Counters" onExit={exit} onForms={showForms} />
          <Start level={level} onLevel={choose} onStart={start} audioEnabled={audioEnabled} paused={forms} />
        </>
      ) : controller ? (
        <Round key={round} controller={controller} onExit={exit} onLevels={toLevels} onStart={start} onForms={showForms} />
      ) : (
        <>
          <DrillHeader title="Counters" onExit={exit} />
          <p className="m-auto text-stone-500 dark:text-stone-400">Loading…</p>
        </>
      )}
      {forms && (
        <Sheet title="All forms" onClose={() => setForms(false)}>
          <div className="flex flex-col gap-3">
            {COUNTER_IDS.map((counter) => (
              <CounterTable key={counter} counter={counter} audioEnabled={audioEnabled} />
            ))}
          </div>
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
  level: CounterLevel;
  onLevel: (level: CounterLevel) => void;
  onStart: (level: CounterLevel) => void;
  audioEnabled: boolean;
  /** A sheet is open over the page: keys go to it. */
  paused: boolean;
}) {
  const [attempts, setAttempts] = useState<CounterAttemptRecord[]>([]);
  useEffect(() => {
    let cancelled = false;
    getCounterAttempts(db).then((a) => !cancelled && setAttempts(a), console.error);
    return () => {
      cancelled = true;
    };
  }, []);

  // Enter starts; 1–6 and the arrow keys choose the level.
  useEffect(() => {
    if (paused) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const index = COUNTER_LEVELS.indexOf(level);
      const picked = e.key === 'ArrowLeft' ? COUNTER_LEVELS[index - 1] : e.key === 'ArrowRight' ? COUNTER_LEVELS[index + 1] : COUNTER_LEVELS[Number(e.key) - 1];
      if (picked) onLevel(picked);
      else if (e.key === 'Enter' && !(e.target as HTMLElement | null)?.closest('button, a')) onStart(level);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paused, level, onLevel, onStart]);

  const { name, example } = COUNTER_LEVEL_INFO[level];
  const score = recentScore(attempts, level, COUNTERS);
  return (
    <div className="flex flex-1 flex-col gap-4 pt-1">
      <div className="text-center">
        <p className="text-2xl font-semibold">How many?</p>
        <p className="font-kana text-stone-500 dark:text-stone-400" lang="ja">
          いくつ ありますか
        </p>
      </div>
      <div className="flex flex-col items-center gap-3">
        <LevelChips
          levels={COUNTER_LEVELS.map((id) => ({ id, name: COUNTER_LEVEL_INFO[id].name, passed: recentScore(attempts, id, COUNTERS)?.passed ?? false }))}
          selected={level}
          onSelect={onLevel}
        />
        <div className="mt-1 text-center">
          <p className="font-medium">{name}</p>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            {formatCount(example)} ·{' '}
            <span className="font-kana" lang="ja">
              {countPiece(example).kana}
            </span>
            {score && ` · last ${score.total}: ${score.right} right`}
          </p>
        </div>
      </div>
      {level === 'mixed' ? (
        <section className={CARD} aria-label="New at this level: choosing the counter">
          <h2 className="px-1 text-sm text-stone-500 dark:text-stone-400">New at this level: choosing the counter</h2>
          <ul className="mt-1 grid grid-cols-3 gap-x-1 gap-y-2">
            {COUNTER_IDS.map((id) => (
              <li key={id} className="flex flex-col items-center text-center">
                <ThingIcon counter={id} className="size-7 text-accent-700 dark:text-accent-300" />
                <span className="font-kana text-lg" lang="ja">
                  {COUNTER_INFO[id].kana}
                </span>
                <span className="text-xs text-stone-500 dark:text-stone-400">{COUNTER_INFO[id].counts}</span>
              </li>
            ))}
          </ul>
          <p className={NOTE}>The picture no longer names the counter: the thing decides it.</p>
        </section>
      ) : (
        LEVEL_COUNTERS[level].map((counter) => <CounterTable key={counter} counter={counter} audioEnabled={audioEnabled} fresh />)
      )}
      <Button onClick={() => onStart(level)} className="mt-auto">
        Start <KeyHint>Enter</KeyHint>
      </Button>
    </div>
  );
}

/** What to watch for with each counter. */
const RULES: Record<CounterId, ReactNode> = {
  tsu: (
    <>
      Words of their own, up to ten. <Ja>とお</Ja> has no <Ja>つ</Ja>. Works for most things without a counter of their own.
    </>
  ),
  nin: (
    <>
      Number + <Ja>にん</Ja>, except <Ja>ひとり</Ja> and <Ja>ふたり</Ja>. Four is <Ja>よにん</Ja>, without the ん.
    </>
  ),
  mai: (
    <>
      Number + <Ja>まい</Ja>: paper, tickets, plates, shirts.
    </>
  ),
  dai: (
    <>
      Number + <Ja>だい</Ja>: cars, bicycles, computers.
    </>
  ),
  ko: (
    <>
      A small <Ja>っ</Ja> for 1, 6, 8 and 10: <Ja>いっこ</Ja>, <Ja>ろっこ</Ja>, <Ja>はっこ</Ja>, <Ja>じゅっこ</Ja>.
    </>
  ),
  satsu: (
    <>
      A small <Ja>っ</Ja> for 1, 8 and 10, but not for 6: <Ja>ろくさつ</Ja>.
    </>
  ),
  hon: (
    <>
      <Ja>ぽん</Ja> after 1, 6, 8 and 10, <Ja>ぼん</Ja> after 3: bottles, pens, umbrellas.
    </>
  ),
  hai: (
    <>
      <Ja>ぱい</Ja> after 1, 6, 8 and 10, <Ja>ばい</Ja> after 3: cups and glasses of something.
    </>
  ),
  hiki: (
    <>
      <Ja>ぴき</Ja> after 1, 6, 8 and 10, <Ja>びき</Ja> after 3: cats, dogs, fish.
    </>
  ),
};

/** A counter's ten counts with its rule; tap to hear. `fresh`: on the start page, as what the level adds. */
function CounterTable({ counter, audioEnabled, fresh = false }: { counter: CounterId; audioEnabled: boolean; fresh?: boolean }) {
  const info = COUNTER_INFO[counter];
  return (
    <section className={CARD} aria-label={`${info.counts}: ${info.kana}`}>
      <h2 className="flex items-center gap-2 px-1 text-sm text-stone-500 dark:text-stone-400">
        <ThingIcon counter={counter} className="size-5 text-accent-700 dark:text-accent-300" />
        <span>
          {fresh && 'New at this level: '}
          {info.counts},{' '}
          <span className="font-kana" lang="ja">
            {info.kana}
          </span>
        </span>
      </h2>
      <div className="mt-1 grid grid-cols-2 gap-x-1 gap-y-0.5 sm:grid-cols-5">
        {counterPieces(counter).map((p) => (
          <PieceCell key={p.id} piece={p} label={String(p.n)} audioEnabled={audioEnabled} />
        ))}
      </div>
      <p className={NOTE}>{RULES[counter]}</p>
    </section>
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
  controller: CounterPracticeController;
  onExit: () => void;
  onLevels: () => void;
  onStart: (level: CounterLevel) => void;
  onForms: () => void;
}) {
  const view = useSyncExternalStore(controller.subscribe, controller.getView);
  return (
    <>
      <DrillHeader
        title="Counters"
        onExit={onExit}
        levelName={COUNTER_LEVEL_INFO[view.level].name}
        progress={view.status === 'active' ? { value: view.position, max: view.total } : undefined}
      />
      {view.status === 'active' &&
        (view.item.mode === 'type' ? (
          <TypeStep key={view.position} view={view} controller={controller} onForms={onForms} />
        ) : (
          <PickStep key={view.position} view={view} controller={controller} onForms={onForms} />
        ))}
      {view.status === 'done' && <Summary view={view} onLevels={onLevels} onStart={onStart} />}
    </>
  );
}

/** Speaks the item's count. Plays by itself shortly after the screen appears if `autoplay`. */
function useSpokenCount(item: CounterItem, enabled: boolean, autoplay: boolean): () => void {
  const { id } = item.piece;
  const speak = useCallback(() => {
    if (enabled) playClips([id]);
  }, [id, enabled]);
  useEffect(() => {
    if (!autoplay) return;
    const timer = setTimeout(speak, PACING.promptDelayMs);
    return () => clearTimeout(timer);
  }, [autoplay, speak]);
  return speak;
}

/** What the picture shows: "3 bottles", and the counter unless the level leaves it to the learner. */
function caption(count: Count, level: CounterLevel): string {
  return level === 'mixed' ? formatCount(count) : `${formatCount(count)} · ${COUNTER_INFO[count.counter].counts}`;
}

const ANSWER_BOX = {
  idle: 'bg-white ring-1 ring-stone-300 dark:bg-stone-800 dark:ring-stone-600',
  correct: 'bg-emerald-100 text-emerald-900 ring-2 ring-emerald-600 dark:bg-emerald-900/50 dark:text-emerald-100',
  wrong: 'bg-red-100 text-red-900 ring-2 ring-red-600 dark:bg-red-900/50 dark:text-red-100',
} as const;

function TypeStep({ view, controller, onForms }: { view: Active; controller: CounterPracticeController; onForms: () => void }) {
  const { item, feedback, level } = view;
  const [typed, setTyped] = useState('');
  const speak = useSpokenCount(item, view.spoken, false);
  const next = useCallback(() => controller.next(), [controller]);

  // After answering, the count is spoken.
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
        <p className={PROMPT}>How many?</p>
        <div className="flex min-h-36 w-full flex-col items-center justify-center gap-2 rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700">
          <Things count={item.count} />
          <p className="text-sm text-stone-500 dark:text-stone-400">{caption(item.count, level)}</p>
        </div>
        <label className="w-full">
          <span className="sr-only">The count in romaji</span>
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
          note={feedback.note === 'alternative' ? `Also right. More often: ${item.piece.kana}` : null}
          kana
          speak={view.spoken ? speak : null}
          onForms={onForms}
          onNext={next}
        />
      )}
    </div>
  );
}

const TILE = {
  base: 'relative flex min-h-28 flex-col items-center justify-center gap-1.5 rounded-2xl p-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600',
  idle: 'bg-white ring-1 ring-stone-300 hover:bg-stone-100 active:bg-stone-200 dark:bg-stone-800 dark:ring-stone-600 dark:hover:bg-stone-700',
  correct: 'bg-emerald-100 ring-2 ring-emerald-600 dark:bg-emerald-900/50',
  wrong: 'bg-red-100 ring-2 ring-red-600 dark:bg-red-900/50',
  dim: 'bg-white opacity-50 ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700',
} as const;

function PickStep({ view, controller, onForms }: { view: Active; controller: CounterPracticeController; onForms: () => void }) {
  const { item, feedback } = view;
  const speak = useSpokenCount(item, view.spoken, item.heard);
  const next = useCallback(() => controller.next(), [controller]);

  // A wrong answer plays the count again.
  useEffect(() => {
    if (feedback && !feedback.correct) speak();
  }, [feedback, speak]);
  useAnsweredKeys(feedback !== null, speak, next);

  // Before answering: 1–4 pick, R replays.
  useEffect(() => {
    if (feedback) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || isEditing(e.target as HTMLElement | null)) return;
      const option = item.options[Number(e.key) - 1];
      if (option) controller.pick(option);
      else if (e.key === 'r' || e.key === 'R') speak();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [feedback, item, controller, speak]);

  const target = countKey(item.count);
  const picked = feedback?.picked ? countKey(feedback.picked) : null;
  return (
    <div className="flex flex-1 flex-col gap-3 pt-4">
      <div className="flex min-h-24 flex-col items-center justify-center gap-3 text-center">
        <p className={PROMPT}>{item.heard ? 'Which do you hear?' : 'Which is it?'}</p>
        {item.heard && !feedback ? (
          <SpeakerButton onPlay={speak} label="Play the count again" />
        ) : (
          <p className="font-kana text-3xl" lang="ja">
            {item.piece.kana}
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {item.options.map((option, i) => {
          const key = countKey(option);
          const state = !feedback ? 'idle' : key === target ? 'correct' : key === picked ? 'wrong' : 'dim';
          return (
            <button key={key} type="button" disabled={feedback !== null} onClick={() => controller.pick(option)} className={`${TILE.base} ${TILE[state]}`}>
              <Things count={option} size="small" />
              <span className="text-sm text-stone-600 dark:text-stone-300">{formatCount(option)}</span>
              <span className="absolute top-2 left-2 hidden lg:block">
                <KeyHint>{String(i + 1)}</KeyHint>
              </span>
            </button>
          );
        })}
      </div>
      {!feedback && (
        <div className="flex justify-center">
          <Button variant="ghost" onClick={() => controller.dontKnow()}>
            I don’t know
          </Button>
        </div>
      )}
      {feedback && (
        <Answer
          feedback={feedback}
          verdict={feedback.correct ? 'Correct' : `It was ${formatCount(item.count)}`}
          note={null}
          speak={view.spoken ? speak : null}
          onForms={onForms}
          onNext={next}
        />
      )}
    </div>
  );
}

/** After answering: the verdict, the count in kana and romaji, the form it isn't, replay and Next. */
function Answer({
  feedback,
  verdict,
  note,
  kana = false,
  speak,
  onForms,
  onNext,
}: {
  feedback: CounterFeedback;
  verdict: string;
  note: string | null;
  /** Show the count in kana (a picked count already shows it above). */
  kana?: boolean;
  speak: (() => void) | null;
  /** Opens the reference (offered after a wrong answer). */
  onForms: () => void;
  onNext: () => void;
}) {
  const { correct, piece } = feedback;
  return (
    <div className="mt-4 flex flex-col items-center gap-2.5 text-center" aria-live="polite">
      <p className={`font-medium ${correct ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>{verdict}</p>
      <div>
        {kana && (
          <p className="font-kana text-3xl" lang="ja">
            {piece.kana}
          </p>
        )}
        <p className="text-lg text-stone-600 dark:text-stone-300">{piece.romaji}</p>
      </div>
      {note && (
        <p className="font-kana text-sm text-stone-600 dark:text-stone-300" lang="ja">
          {note}
        </p>
      )}
      {!correct && piece.not && (
        <p className="text-sm text-red-700 dark:text-red-400">
          <Ja>{piece.kana}</Ja>, not <Ja>{piece.not}</Ja>
        </p>
      )}
      {!correct && (
        <button type="button" onClick={onForms} className="text-sm text-accent-700 underline-offset-4 hover:underline dark:text-accent-400">
          See all forms
        </button>
      )}
      <div className="mt-1 flex w-full items-center gap-3">
        {speak && <SpeakerButton onPlay={speak} label="Play the count" />}
        <Button onClick={onNext} className="flex-1" autoFocus>
          Next <KeyHint>Enter</KeyHint>
        </Button>
      </div>
    </div>
  );
}

function Summary({ view, onLevels, onStart }: { view: Extract<CounterView, { status: 'done' }>; onLevels: () => void; onStart: (level: CounterLevel) => void }) {
  const correct = view.results.filter((r) => r.correct).length;
  const next = COUNTER_LEVELS[COUNTER_LEVELS.indexOf(view.level) + 1];
  const levelUp = next !== undefined && correct >= COUNTERS.levelUpScore;
  const play = (piece: CountPiece) => view.audio.enabled && hasClips([piece.id]) && playClips([piece.id]);
  return (
    <div className="flex flex-1 flex-col gap-5 pt-6">
      <div className="text-center">
        <p className="text-3xl font-semibold">
          {correct} of {view.results.length} right
        </p>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          {COUNTER_LEVEL_INFO[view.level].name}
          {levelUp && `. Ready for the next level: ${COUNTER_LEVEL_INFO[next].name.toLowerCase()}.`}
        </p>
      </div>
      <ul className="flex flex-col divide-y divide-stone-200 rounded-2xl bg-white ring-1 ring-stone-200 dark:divide-stone-700 dark:bg-stone-800 dark:ring-stone-700">
        {view.results.map(({ count, piece, correct: ok, mode }, i) => (
          <li key={i} className="flex items-center gap-3 px-4 py-2">
            <span className={ok ? 'text-emerald-600' : 'text-red-600'} aria-label={ok ? 'right' : 'wrong'}>
              {ok ? '✓' : '✗'}
            </span>
            <span className="w-24 shrink-0 text-sm text-stone-500 tabular-nums dark:text-stone-400">{formatCount(count)}</span>
            <button type="button" onClick={() => play(piece)} className="min-w-0 flex-1 text-left font-kana text-lg" lang="ja" aria-label={`${piece.kana}, play`}>
              {piece.kana}
            </button>
            {mode === 'pick' && <span className="text-xs text-stone-400">picked</span>}
          </li>
        ))}
      </ul>
      <div className="mt-auto flex flex-col gap-3">
        {levelUp && (
          <Button onClick={() => onStart(next)} autoFocus>
            Next level: {COUNTER_LEVEL_INFO[next].name}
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

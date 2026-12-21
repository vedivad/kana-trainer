import { useEffect, useState, useSyncExternalStore } from 'react';
import { db } from '../../db/instance.ts';
import type { SentenceWordResult } from '../../engine/sentences.ts';
import type { Sentence } from '../../types.ts';
import { playClip, useClip } from '../audio.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { ReadingHeader } from '../components/ReadingHeader.tsx';
import { SpeakerButton } from '../components/SpeakerButton.tsx';
import { isEditing } from '../keys.ts';
import { navigate } from '../router.ts';
import { type SentenceItem, type SentenceView, SentencePracticeController } from '../state/SentencePracticeController.ts';
import { useRoundSounds } from '../useRoundSounds.ts';

type Active = Extract<SentenceView, { status: 'active' }>;

/** Sentence reading (Phase 10): rounds of sentences to type or to pick by ear. */
export function SentencePracticeScreen() {
  const [controller, setController] = useState<SentencePracticeController | null>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let cancelled = false;
    SentencePracticeController.start(db).then((c) => !cancelled && setController(c), console.error);
    return () => {
      cancelled = true;
    };
  }, [round]);

  const exit = () => void (controller?.flush() ?? Promise.resolve()).then(() => navigate('#/'));
  return (
    <main className="mx-auto flex min-h-safe w-full max-w-lg flex-col px-4 pt-3 pb-6">
      {controller ? (
        <Round key={round} controller={controller} onExit={exit} onAgain={() => (setController(null), setRound((r) => r + 1))} />
      ) : (
        <>
          <ReadingHeader tab="sentences" onExit={exit} />
          <p className="m-auto text-stone-500 dark:text-stone-400">Loading…</p>
        </>
      )}
    </main>
  );
}

function Round({ controller, onExit, onAgain }: { controller: SentencePracticeController; onExit: () => void; onAgain: () => void }) {
  const view = useSyncExternalStore(controller.subscribe, controller.getView);
  useRoundSounds(view.status === 'active' ? view.feedback : null, view.status === 'done', view.audio.effects);
  return (
    <>
      <ReadingHeader tab="sentences" onExit={onExit} progress={view.status === 'active' ? { value: view.position, max: view.total } : undefined} />
      {view.status === 'empty' && (
        <div className="m-auto flex flex-col items-center gap-4 text-center">
          <p className="text-xl font-semibold">No sentences yet</p>
          <p className="max-w-xs text-stone-500 dark:text-stone-400">
            {view.unlockSet
              ? `Your first sentences become readable after ${view.unlockSet.name}. Words are ready before that.`
              : 'Sentences appear once you’ve learned enough characters to read one.'}
          </p>
          <Button onClick={onExit}>Back to home</Button>
        </div>
      )}
      {view.status === 'active' &&
        (view.item.mode === 'type' ? (
          <TypeStep key={view.position} view={view} controller={controller} />
        ) : (
          <ListenStep key={view.position} view={view} item={view.item} controller={controller} />
        ))}
      {view.status === 'done' && <Summary view={view} onExit={onExit} onAgain={onAgain} />}
    </>
  );
}

/** Once answered: R replays, Enter goes on (a focused button handles Enter itself). */
function useAnsweredKeys(answered: boolean, audioEnabled: boolean, id: string, controller: SentencePracticeController) {
  useEffect(() => {
    if (!answered) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (isEditing(target)) return;
      if ((e.key === 'r' || e.key === 'R') && audioEnabled) playClip(id);
      else if (e.key === 'Enter' && !target?.closest('button, a')) controller.next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [answered, audioEnabled, id, controller]);
}

function TypeStep({ view, controller }: { view: Active; controller: SentencePracticeController }) {
  const { item, feedback, audio } = view;
  const { sentence } = item;
  const [typed, setTyped] = useState('');

  // After answering, the sentence is spoken.
  useEffect(() => {
    if (feedback && audio.enabled) playClip(sentence.id);
  }, [feedback, audio.enabled, sentence.id]);
  useAnsweredKeys(feedback !== null, audio.enabled, sentence.id, controller);

  return (
    <div className="flex flex-1 flex-col">
      <form
        className="flex flex-col items-center gap-5 pt-8 text-center"
        onSubmit={(e) => {
          e.preventDefault();
          if (!feedback && typed.trim()) controller.submit(typed);
        }}
      >
        <p className="text-sm font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">Type the romaji</p>
        <p className="font-kana text-3xl leading-relaxed text-balance [word-spacing:0.3em] sm:text-4xl" lang="ja">
          {sentence.kana}
        </p>
        <label className="w-full">
          <span className="sr-only">Romaji for {sentence.kana}</span>
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            readOnly={feedback !== null}
            autoFocus
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="done"
            lang="en"
            placeholder="romaji, with spaces between words"
            className={`min-h-14 w-full rounded-2xl px-4 text-center text-xl ring-1 placeholder:text-base placeholder:text-stone-300 focus:outline-none dark:placeholder:text-stone-600 ${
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
          sentence={sentence}
          audioEnabled={audio.enabled}
          verdict={feedback.correct ? (feedback.exact ? 'Correct' : 'Almost, it’s spelled') : feedback.answer === '' ? 'It’s' : 'Not quite, it’s'}
          correct={feedback.correct}
          words={feedback.words}
          note={feedback.particleSlip ? 'As particles, は, へ and を are written wa, e and o.' : null}
          onNext={() => controller.next()}
        />
      )}
    </div>
  );
}

function ListenStep({
  view,
  item,
  controller,
}: {
  view: Active;
  item: Extract<SentenceItem, { mode: 'listen' }>;
  controller: SentencePracticeController;
}) {
  const { feedback, audio } = view;
  const { sentence, options } = item;
  const replay = useClip(sentence.id, audio.enabled, true);

  // A wrong pick plays the right sentence again.
  useEffect(() => {
    if (feedback && !feedback.correct && audio.enabled) playClip(sentence.id);
  }, [feedback, audio.enabled, sentence.id]);
  useAnsweredKeys(feedback !== null, audio.enabled, sentence.id, controller);

  // Before answering: number keys pick, R replays.
  useEffect(() => {
    if (feedback) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || isEditing(e.target as HTMLElement | null)) return;
      const n = Number(e.key);
      if (n >= 1 && n <= options.length) controller.pick(options[n - 1]!.id);
      else if (e.key === 'r' || e.key === 'R') replay();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [feedback, options, controller, replay]);

  return (
    <div className="flex flex-1 flex-col gap-5 pt-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <p className="text-sm font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">Which sentence do you hear?</p>
        <SpeakerButton size="large" onPlay={replay} label="Play the sentence again" />
      </div>
      <div className="flex flex-col gap-2.5" role="group" aria-label="Answer options">
        {options.map((option, i) => {
          const state = !feedback ? 'idle' : option.id === sentence.id ? 'correct' : feedback.answer === option.id ? 'wrong' : 'dim';
          return (
            <button
              key={option.id}
              type="button"
              disabled={feedback !== null}
              onClick={() => controller.pick(option.id)}
              className={`flex min-h-14 items-center gap-3 rounded-2xl px-4 py-2 text-left ring-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 ${OPTION_STYLES[state]}`}
            >
              <span className="hidden w-3 shrink-0 text-xs text-stone-400 [@media(hover:hover)]:inline">{i + 1}</span>
              <span className="font-kana text-xl [word-spacing:0.25em]" lang="ja">
                {option.kana}
              </span>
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
          sentence={sentence}
          audioEnabled={audio.enabled}
          verdict={feedback.correct ? 'Correct' : 'It was'}
          correct={feedback.correct}
          words={null}
          note={null}
          onNext={() => controller.next()}
        />
      )}
    </div>
  );
}

const OPTION_STYLES = {
  idle: 'bg-white ring-stone-300 hover:bg-stone-100 active:bg-stone-200 dark:bg-stone-800 dark:ring-stone-600 dark:hover:bg-stone-700',
  correct: 'bg-emerald-100 ring-2 ring-emerald-600 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100',
  wrong: 'bg-red-100 ring-2 ring-red-600 text-red-900 dark:bg-red-900/50 dark:text-red-100',
  dim: 'bg-white ring-stone-200 opacity-50 dark:bg-stone-800 dark:ring-stone-700',
} as const;

/** After answering: the verdict with the romaji (typos marked), meaning, written form, replay and Next. */
function Answer({
  sentence,
  audioEnabled,
  verdict,
  correct,
  words,
  note,
  onNext,
}: {
  sentence: Sentence;
  audioEnabled: boolean;
  verdict: string;
  correct: boolean;
  words: SentenceWordResult[] | null;
  note: string | null;
  onNext: () => void;
}) {
  return (
    <div className="mt-6 flex flex-col items-center gap-3 text-center" aria-live="polite">
      <p className={`font-medium ${correct ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>{verdict}</p>
      <p className="text-xl font-medium">
        {words
          ? words.map((w, i) => (
              <span key={i}>
                {i > 0 && ' '}
                <span className={w.typo ? 'underline decoration-accent-500 decoration-2 underline-offset-4' : ''}>{w.expected}</span>
              </span>
            ))
          : sentence.romaji}
      </p>
      {note && <p className="text-sm text-stone-600 dark:text-stone-300">{note}</p>}
      <p className="text-2xl font-semibold">{sentence.meaning}</p>
      <p className="font-kana text-2xl text-stone-600 dark:text-stone-300" lang="ja">
        {sentence.kanji}
      </p>
      {audioEnabled && <SpeakerButton onPlay={() => playClip(sentence.id)} label="Play the sentence" />}
      <Button onClick={onNext} className="mt-2 w-full" autoFocus>
        Next sentence <KeyHint>Enter</KeyHint>
      </Button>
    </div>
  );
}

function Summary({ view, onExit, onAgain }: { view: Extract<SentenceView, { status: 'done' }>; onExit: () => void; onAgain: () => void }) {
  const correct = view.results.filter((r) => r.correct).length;
  return (
    <div className="flex flex-1 flex-col gap-6 pt-6">
      <div className="text-center">
        <p className="text-3xl font-semibold">
          {correct} of {view.results.length} right
        </p>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">Reading practice doesn’t change your schedule.</p>
      </div>
      <ul className="flex flex-col divide-y divide-stone-200 rounded-2xl bg-white ring-1 ring-stone-200 dark:divide-stone-700 dark:bg-stone-800 dark:ring-stone-700">
        {view.results.map(({ sentence, correct: ok, mode }, i) => (
          <li key={`${sentence.id}-${i}`} className="flex items-start gap-3 px-4 py-2.5">
            <span className={`pt-1 ${ok ? 'text-emerald-600' : 'text-red-600'}`} aria-label={ok ? 'right' : 'wrong'}>
              {ok ? '✓' : '✗'}
            </span>
            <div className="flex min-w-0 flex-col">
              <button
                type="button"
                onClick={() => view.audio.enabled && playClip(sentence.id)}
                className="text-left font-kana text-lg"
                lang="ja"
                aria-label={`${sentence.kana}, play`}
              >
                {sentence.kana}
              </button>
              <span className="text-sm text-stone-500 dark:text-stone-400">
                {sentence.meaning}
                {mode === 'listen' && ' · heard'}
              </span>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-auto grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={onExit}>
          Back to home
        </Button>
        <Button onClick={onAgain} autoFocus>
          Another round
        </Button>
      </div>
    </div>
  );
}

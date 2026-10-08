import { useEffect, useState, useSyncExternalStore } from 'react';
import { db } from '../../db/instance.ts';
import { playClip } from '../audio.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { ProgressBar } from '../components/ProgressBar.tsx';
import { SpeakerButton } from '../components/SpeakerButton.tsx';
import { isEditing } from '../keys.ts';
import { navigate } from '../router.ts';
import { type WordView, WordPracticeController } from '../state/WordPracticeController.ts';

export function WordPracticeScreen() {
  const [controller, setController] = useState<WordPracticeController | null>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let cancelled = false;
    WordPracticeController.start(db).then((c) => !cancelled && setController(c), console.error);
    return () => {
      cancelled = true;
    };
  }, [round]);

  const exit = () => void (controller?.flush() ?? Promise.resolve()).then(() => navigate('#/'));
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 pt-3 pb-6">
      {controller ? (
        <Round key={round} controller={controller} onExit={exit} onAgain={() => (setController(null), setRound((r) => r + 1))} />
      ) : (
        <p className="m-auto text-stone-500 dark:text-stone-400">Loading…</p>
      )}
    </main>
  );
}

function Round({ controller, onExit, onAgain }: { controller: WordPracticeController; onExit: () => void; onAgain: () => void }) {
  const view = useSyncExternalStore(controller.subscribe, controller.getView);
  return (
    <>
      <header className="mb-2 flex items-center gap-3">
        <button
          type="button"
          onClick={onExit}
          aria-label="End word practice"
          className="-ml-2 flex size-11 items-center justify-center rounded-full text-2xl text-stone-500 hover:bg-stone-200/60 dark:text-stone-400 dark:hover:bg-stone-800"
        >
          ×
        </button>
        <div className="flex flex-1 flex-col gap-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">Word practice</p>
          {view.status === 'active' && <ProgressBar value={view.position} max={view.total} />}
        </div>
      </header>
      {view.status === 'empty' && (
        <div className="m-auto flex flex-col items-center gap-4 text-center">
          <p className="text-xl font-semibold">No words yet</p>
          <p className="text-stone-500 dark:text-stone-400">
            Words appear as soon as you’ve learned your first set.
          </p>
          <Button onClick={onExit}>Back to home</Button>
        </div>
      )}
      {view.status === 'active' && <WordStep key={view.position} view={view} controller={controller} />}
      {view.status === 'done' && <Summary view={view} onExit={onExit} onAgain={onAgain} />}
    </>
  );
}

function WordStep({ view, controller }: { view: Extract<WordView, { status: 'active' }>; controller: WordPracticeController }) {
  const { word, feedback, audio } = view;
  const [typed, setTyped] = useState('');

  // After answering, the word is spoken.
  useEffect(() => {
    if (feedback && audio.enabled) playClip(word.id);
  }, [feedback, audio.enabled, word.id]);

  // Once answered: R replays, Enter goes on (a focused button handles Enter itself).
  useEffect(() => {
    if (!feedback) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (isEditing(target)) return;
      if ((e.key === 'r' || e.key === 'R') && audio.enabled) playClip(word.id);
      else if (e.key === 'Enter' && !target?.closest('button, a')) controller.next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [feedback, audio.enabled, word.id, controller]);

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
        <p className="font-kana text-6xl leading-tight break-all sm:text-7xl" lang="ja">
          {word.kana}
        </p>
        <label className="w-full">
          <span className="sr-only">Romaji for {word.kana}</span>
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
            className={`min-h-14 w-full rounded-2xl px-4 text-center text-3xl ring-1 placeholder:text-stone-300 focus:outline-none dark:placeholder:text-stone-600 ${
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
        <div className="mt-6 flex flex-col items-center gap-3 text-center" aria-live="polite">
          <p className={`font-medium ${feedback.correct ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
            {feedback.correct ? (feedback.exact ? 'Correct' : `Almost, it’s spelled ${word.romaji}`) : `It’s ${word.romaji}`}
          </p>
          <p className="text-2xl font-semibold">{word.meaning}</p>
          {word.kanji && (
            <p className="font-kana text-3xl text-stone-600 dark:text-stone-300" lang="ja">
              {word.kanji}
            </p>
          )}
          {audio.enabled && <SpeakerButton onPlay={() => playClip(word.id)} label={`Play ${word.romaji}`} />}
          <Button onClick={() => controller.next()} className="mt-2 w-full" autoFocus>
            Next word <KeyHint>Enter</KeyHint>
          </Button>
        </div>
      )}
    </div>
  );
}

function Summary({ view, onExit, onAgain }: { view: Extract<WordView, { status: 'done' }>; onExit: () => void; onAgain: () => void }) {
  const correct = view.results.filter((r) => r.correct).length;
  return (
    <div className="flex flex-1 flex-col gap-6 pt-6">
      <div className="text-center">
        <p className="text-3xl font-semibold">
          {correct} of {view.results.length} right
        </p>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">Word practice doesn’t change your schedule.</p>
      </div>
      <ul className="flex flex-col divide-y divide-stone-200 rounded-2xl bg-white ring-1 ring-stone-200 dark:divide-stone-700 dark:bg-stone-800 dark:ring-stone-700">
        {view.results.map(({ word, correct: ok }) => (
          <li key={word.id} className="flex items-center gap-3 px-4 py-2">
            <span className={ok ? 'text-emerald-600' : 'text-red-600'} aria-label={ok ? 'right' : 'wrong'}>
              {ok ? '✓' : '✗'}
            </span>
            <button
              type="button"
              onClick={() => view.audio.enabled && playClip(word.id)}
              className="font-kana text-xl"
              lang="ja"
              aria-label={`${word.kana}, play`}
            >
              {word.kana}
            </button>
            <span className="text-stone-500 dark:text-stone-400">{word.romaji}</span>
            <span className="ml-auto text-right text-sm">{word.meaning}</span>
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

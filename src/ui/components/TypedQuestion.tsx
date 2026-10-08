import { useEffect, useState } from 'react';
import { playClip } from '../audio.ts';
import type { AudioPrefs, TypedStep } from '../state/sessionTypes.ts';
import { Button, KeyHint } from './Button.tsx';

/** A typed card: the kana is shown, the learner types its romaji. */
export function TypedQuestion({
  step,
  audio,
  onSubmit,
  onContinue,
}: {
  step: TypedStep;
  audio: AudioPrefs;
  onSubmit: (answer: string) => void;
  onContinue: () => void;
}) {
  const { kana, feedback } = step;
  const [typed, setTyped] = useState('');

  // After answering: a wrong answer always plays the right sound; a correct one only with autoplay.
  useEffect(() => {
    if (!feedback || !audio.enabled) return;
    if (!feedback.correct || audio.autoplay) playClip(kana.id);
  }, [feedback, audio, kana.id]);

  return (
    <div className="flex flex-1 flex-col">
      <form
        className="flex flex-col items-center gap-5 pt-8 text-center"
        onSubmit={(e) => {
          e.preventDefault();
          if (!feedback && typed.trim()) onSubmit(typed);
        }}
      >
        <p className="text-sm font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">Type the romaji</p>
        <p className="font-kana text-[7rem] leading-none sm:text-[9rem]" lang="ja">
          {kana.char}
        </p>
        <label className="w-full">
          <span className="sr-only">Romaji for {kana.char}</span>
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
          <Button type="submit" disabled={!typed.trim()} className="w-full">
            Check <KeyHint>Enter</KeyHint>
          </Button>
        )}
      </form>

      <div className="mt-4 min-h-12" aria-live="polite">
        {feedback?.correct && feedback.exact && (
          <p className="text-center font-medium text-emerald-700 dark:text-emerald-400">Correct</p>
        )}
        {feedback && !(feedback.correct && feedback.exact) && (
          <div className="flex items-center justify-between gap-3">
            <p className="text-base">
              <span className="text-stone-500 dark:text-stone-400">{feedback.correct ? 'Almost, it’s spelled ' : 'Answer: '}</span>
              <span className="font-semibold">{kana.romaji}</span>
            </p>
            <Button onClick={onContinue} autoFocus>
              Continue <KeyHint>Enter</KeyHint>
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

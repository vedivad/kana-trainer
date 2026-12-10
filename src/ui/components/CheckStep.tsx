import { useState } from 'react';
import type { Step } from '../state/sessionTypes.ts';
import { Button, KeyHint } from './Button.tsx';
import { RomajiPrompt } from './RomajiPrompt.tsx';

type Check = Extract<Step, { kind: 'check' }>;

/**
 * Learn's quick check. Pass 1: type the romaji for each kana. Pass 2: pick
 * the kana for each romaji typed correctly. No right/wrong feedback; "I
 * don't know" is always available. The placement check uses the first pass
 * alone, with its own wording.
 */
export function CheckStep({
  step,
  onType,
  onPick,
  onDontKnow,
  onSkip,
  title = 'Quick check: do you already know these?',
  subtitle,
  skipLabel = 'I’m new to these, skip the check',
}: {
  step: Check;
  onType: (answer: string) => void;
  onPick: (index: number) => void;
  onDontKnow: () => void;
  onSkip: () => void;
  title?: string;
  /** Replaces "Part 1 of 2: …". */
  subtitle?: string;
  skipLabel?: string;
}) {
  const [typed, setTyped] = useState('');
  const { kana, position, total } = step;
  const typing = step.pass === 'type';

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-col items-center gap-1 text-center">
        <p className="font-medium">{title}</p>
        <p className="text-sm text-stone-500 dark:text-stone-400">
          {subtitle ?? (typing ? 'Part 1 of 2: type the romaji' : 'Part 2 of 2: pick the kana')} · {position} of {total}
        </p>
      </div>

      {typing ? (
        <form
          className="flex flex-col items-center gap-4 pt-6"
          onSubmit={(e) => {
            e.preventDefault();
            onType(typed);
          }}
        >
          <p className="font-kana text-[7rem] leading-none sm:text-[9rem]" lang="ja">
            {kana.char}
          </p>
          <label className="flex w-full flex-col gap-1.5">
            <span className="sr-only">Romaji for {kana.char}</span>
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoFocus
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              lang="en"
              placeholder="romaji"
              className="min-h-14 w-full rounded-2xl bg-white px-4 text-center text-3xl ring-1 ring-stone-300 placeholder:text-stone-300 focus:ring-2 focus:ring-accent-600 focus:outline-none dark:bg-stone-800 dark:ring-stone-600 dark:placeholder:text-stone-600"
            />
          </label>
          <div className="grid w-full grid-cols-2 gap-3">
            <Button type="button" variant="secondary" onClick={onDontKnow}>
              I don’t know
            </Button>
            <Button type="submit">
              Next <KeyHint>Enter</KeyHint>
            </Button>
          </div>
        </form>
      ) : (
        <>
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
            <p className="text-sm font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">Which kana is this?</p>
            <RomajiPrompt kana={kana} className="text-7xl font-semibold tracking-wide sm:text-8xl" />
          </div>
          <div className="grid grid-cols-2 gap-3" role="group" aria-label="Answer options">
            {step.options.map((option, i) => (
              <button
                key={option.kanaId}
                type="button"
                onClick={() => onPick(i)}
                className="relative flex min-h-20 items-center justify-center rounded-2xl bg-white px-3 ring-1 ring-stone-300 transition-colors hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 active:bg-stone-200 dark:bg-stone-800 dark:ring-stone-600 dark:hover:bg-stone-700"
              >
                <span className="absolute top-2 left-3 hidden text-xs text-stone-400 [@media(hover:hover)]:inline">{i + 1}</span>
                <span className="font-kana text-5xl" lang="ja">
                  {option.label}
                </span>
              </button>
            ))}
          </div>
          <Button variant="secondary" onClick={onDontKnow} className="mt-3 w-full">
            I don’t know <KeyHint>0</KeyHint>
          </Button>
        </>
      )}

      <button
        type="button"
        onClick={onSkip}
        className="mt-4 self-center text-sm text-stone-500 underline underline-offset-4 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
      >
        {skipLabel}
      </button>
    </div>
  );
}

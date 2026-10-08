import type { Step } from '../state/sessionTypes.ts';
import { Button, KeyHint } from './Button.tsx';

type Check = Extract<Step, { kind: 'check' }>;

/** Learn's quick check: no right/wrong feedback, "I don't know" always available. */
export function CheckStep({
  step,
  onAnswer,
  onDontKnow,
  onSkip,
}: {
  step: Check;
  onAnswer: (index: number) => void;
  onDontKnow: () => void;
  onSkip: () => void;
}) {
  const { kana, mode, options, position, total } = step;
  const recognition = mode === 'recognition';
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-col items-center gap-1 text-center">
        <p className="font-medium">Quick check: do you already know these?</p>
        <p className="text-sm text-stone-500 dark:text-stone-400">
          Character {position} of {total}. No pressure, anything you don’t know gets taught next.
        </p>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
        <p className="text-sm font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
          {recognition ? 'Which romaji is this?' : 'And which kana is this?'}
        </p>
        {recognition ? (
          <p className="font-kana text-[8rem] leading-none sm:text-[10rem]" lang="ja">
            {kana.char}
          </p>
        ) : (
          <p className="text-7xl font-semibold tracking-wide sm:text-8xl">{kana.romaji}</p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3" role="group" aria-label="Answer options">
        {options.map((option, i) => (
          <button
            key={option.kanaId}
            type="button"
            onClick={() => onAnswer(i)}
            className="relative flex min-h-20 items-center justify-center rounded-2xl bg-white px-3 ring-1 ring-stone-300 transition-colors hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 active:bg-stone-200 dark:bg-stone-800 dark:ring-stone-600 dark:hover:bg-stone-700"
          >
            <span className="absolute top-2 left-3 hidden text-xs text-stone-400 [@media(hover:hover)]:inline">{i + 1}</span>
            <span className={recognition ? 'text-3xl font-medium' : 'font-kana text-5xl'} lang={recognition ? undefined : 'ja'}>
              {option.label}
            </span>
          </button>
        ))}
      </div>
      <Button variant="secondary" onClick={onDontKnow} className="mt-3 w-full">
        I don’t know <KeyHint>0</KeyHint>
      </Button>
      <button
        type="button"
        onClick={onSkip}
        className="mt-3 self-center text-sm text-stone-500 underline underline-offset-4 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
      >
        I’m new to these, skip the check
      </button>
    </div>
  );
}

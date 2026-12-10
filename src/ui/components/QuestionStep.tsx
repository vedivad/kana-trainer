import { useEffect } from 'react';
import { playClip, useClip } from '../audio.ts';
import type { AudioPrefs, QuestionStep as Question } from '../state/sessionTypes.ts';
import { Button, KeyHint } from './Button.tsx';
import { RomajiPrompt } from './RomajiPrompt.tsx';
import { SpeakerButton } from './SpeakerButton.tsx';

interface Props {
  step: Question;
  audio: AudioPrefs;
  revealed: boolean;
  onAnswer: (index: number) => void;
  onReveal: () => void;
  onSelfRate: (knewIt: boolean) => void;
  onContinue: () => void;
}

function promptLabel(step: Question): string {
  if (step.mode === 'recognition') return 'Which romaji is this?';
  if (step.mode === 'listening') return step.namesScript ? `Which ${step.kana.script} do you hear?` : 'Which kana do you hear?';
  return step.namesScript ? `Pick the ${step.kana.script}` : 'Pick the kana';
}

export function QuestionStep({ step, audio, revealed, onAnswer, onReveal, onSelfRate, onContinue }: Props) {
  const { kana, mode, options, feedback, selfCheck } = step;
  const answerLabel = mode === 'recognition' ? kana.romaji : kana.char;
  // Listening questions play their clip as the prompt.
  const replay = useClip(kana.id, audio.enabled, mode === 'listening');

  // After answering: a wrong answer always plays the right sound; a correct one only with autoplay.
  useEffect(() => {
    if (!feedback || !audio.enabled) return;
    if (!feedback.correct || (audio.autoplay && mode !== 'listening')) playClip(kana.id);
  }, [feedback, audio, mode, kana.id]);

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
        {step.label && (
          <p className="rounded-full bg-stone-200/70 px-3 py-0.5 text-xs font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-300">
            {step.label}
          </p>
        )}
        <p className="text-sm font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">{promptLabel(step)}</p>
        {mode === 'recognition' ? (
          <p className="font-kana text-[8rem] leading-none sm:text-[10rem]" lang="ja">
            {kana.char}
          </p>
        ) : mode === 'listening' ? (
          <SpeakerButton size="large" onPlay={replay} label="Play the sound again" />
        ) : (
          <RomajiPrompt kana={kana} className="text-7xl font-semibold tracking-wide sm:text-8xl" />
        )}
      </div>

      {selfCheck ? (
        <SelfCheck
          answerLabel={answerLabel}
          kanaAnswer={mode !== 'recognition'}
          revealed={revealed}
          rated={feedback !== null}
          onReveal={onReveal}
          onSelfRate={onSelfRate}
        />
      ) : (
        <div className="grid grid-cols-2 gap-3" role="group" aria-label="Answer options">
          {options.map((option, i) => {
            const state = !feedback
              ? 'idle'
              : option.correct
                ? 'correct'
                : feedback.chosenIndex === i
                  ? 'wrong'
                  : 'dim';
            return (
              <button
                key={option.kanaId}
                type="button"
                disabled={feedback !== null}
                onClick={() => onAnswer(i)}
                className={`relative flex min-h-24 items-center justify-center rounded-2xl px-3 ring-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 ${OPTION_STYLES[state]}`}
              >
                <span className="absolute top-2 left-3 hidden text-xs text-stone-400 [@media(hover:hover)]:inline">{i + 1}</span>
                <span className={mode === 'recognition' ? 'text-3xl font-medium' : 'font-kana text-5xl'} lang={mode === 'recognition' ? undefined : 'ja'}>
                  {option.label}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-4 min-h-12" aria-live="polite">
        {feedback && !feedback.correct && (
          <div className="flex items-center justify-between gap-3">
            <p className="text-base">
              <span className="text-stone-500 dark:text-stone-400">Answer: </span>
              <span className={`font-semibold ${mode === 'recognition' ? '' : 'font-kana text-2xl'}`}>{answerLabel}</span>
            </p>
            <Button onClick={onContinue} autoFocus>
              Continue <KeyHint>Enter</KeyHint>
            </Button>
          </div>
        )}
        {feedback?.correct && <p className="text-center font-medium text-emerald-700 dark:text-emerald-400">Correct</p>}
      </div>
    </div>
  );
}

const OPTION_STYLES = {
  idle: 'bg-white ring-stone-300 hover:bg-stone-100 active:bg-stone-200 dark:bg-stone-800 dark:ring-stone-600 dark:hover:bg-stone-700',
  correct: 'bg-emerald-100 ring-2 ring-emerald-600 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100',
  wrong: 'bg-red-100 ring-2 ring-red-600 text-red-900 dark:bg-red-900/50 dark:text-red-100',
  dim: 'bg-white ring-stone-200 opacity-50 dark:bg-stone-800 dark:ring-stone-700',
} as const;

function SelfCheck({
  answerLabel,
  kanaAnswer,
  revealed,
  rated,
  onReveal,
  onSelfRate,
}: {
  answerLabel: string;
  kanaAnswer: boolean;
  revealed: boolean;
  rated: boolean;
  onReveal: () => void;
  onSelfRate: (knewIt: boolean) => void;
}) {
  if (!revealed) {
    return (
      <Button onClick={onReveal} className="w-full" autoFocus>
        Show answer <KeyHint>Enter</KeyHint>
      </Button>
    );
  }
  return (
    <div className="flex flex-col items-center gap-4">
      <p className={kanaAnswer ? 'font-kana text-6xl' : 'text-4xl font-semibold'}>{answerLabel}</p>
      <div className="grid w-full grid-cols-2 gap-3">
        <Button variant="secondary" disabled={rated} onClick={() => onSelfRate(false)}>
          Didn't know <KeyHint>1</KeyHint>
        </Button>
        <Button disabled={rated} onClick={() => onSelfRate(true)}>
          Knew it <KeyHint>2</KeyHint>
        </Button>
      </div>
    </div>
  );
}

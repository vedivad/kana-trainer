import { useEffect } from 'react';
import type { WritingOutcome } from '../../engine/rating.ts';
import { playClip } from '../audio.ts';
import type { AudioPrefs, WritingStep } from '../state/sessionTypes.ts';
import { useStrokes } from '../strokes.ts';
import { Button, KeyHint } from './Button.tsx';
import { RomajiPrompt } from './RomajiPrompt.tsx';
import { StrokeOrder } from './StrokeOrder.tsx';
import { WritingPad } from './WritingPad.tsx';

/** A writing card (§5.2): romaji shown, the kana drawn stroke by stroke. */
export function WritingQuestion({
  step,
  audio,
  onSubmit,
  onContinue,
}: {
  step: WritingStep;
  audio: AudioPrefs;
  onSubmit: (outcome: WritingOutcome) => void;
  onContinue: () => void;
}) {
  const { kana, feedback } = step;
  const strokes = useStrokes(kana.id);
  const glyph = strokes?.glyphs[0];

  // After answering: a wrong answer always plays the sound; a correct one only with autoplay.
  useEffect(() => {
    if (!feedback || !audio.enabled) return;
    if (!feedback.correct || audio.autoplay) playClip(kana.id);
  }, [feedback, audio, kana.id]);

  const clean = feedback?.correct && feedback.corrections === 0;
  return (
    <div className="flex flex-1 flex-col items-center gap-4 pt-4 text-center">
      <p className="text-sm font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">Write the {kana.script}</p>
      <RomajiPrompt kana={kana} className="text-5xl font-semibold tracking-wide" />
      {feedback && !feedback.correct ? (
        // A failed card shows the stroke order.
        <StrokeOrder kanaId={kana.id} className="w-full max-w-80" />
      ) : glyph ? (
        <WritingPad
          glyph={glyph}
          onComplete={onSubmit}
          className={`w-full max-w-80 ${feedback ? (clean ? 'ring-2 ring-emerald-600' : 'ring-2 ring-amber-500') : ''}`}
        />
      ) : (
        <p className="text-stone-500 dark:text-stone-400">Loading…</p>
      )}
      <div className="mt-auto flex min-h-12 w-full items-center justify-between gap-3" aria-live="polite">
        {!feedback && (
          <Button
            variant="secondary"
            onClick={() => onSubmit({ corrections: 0, usedShowMe: true })}
            disabled={!glyph}
            className="w-full"
          >
            Show me
          </Button>
        )}
        {clean && <p className="w-full text-center font-medium text-emerald-700 dark:text-emerald-400">Correct</p>}
        {feedback && !clean && (
          <>
            <p className="text-left text-base">
              {feedback.usedShowMe
                ? 'Here’s how it’s written.'
                : feedback.correct
                  ? `Correct, with ${feedback.corrections} ${feedback.corrections === 1 ? 'redraw' : 'redraws'}.`
                  : 'Watch the stroke order, then try again next time.'}
            </p>
            <Button onClick={onContinue} autoFocus>
              Continue <KeyHint>Enter</KeyHint>
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

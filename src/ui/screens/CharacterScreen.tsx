import { useState } from 'react';
import { KANA_BY_ID } from '../../data/kana.ts';
import { SETS_BY_ID } from '../../data/sets.ts';
import type { WritingOutcome } from '../../engine/rating.ts';
import { useClip } from '../audio.ts';
import { BackHeader } from '../components/BackHeader.tsx';
import { Button } from '../components/Button.tsx';
import { SpeakerButton } from '../components/SpeakerButton.tsx';
import { StrokeOrder } from '../components/StrokeOrder.tsx';
import { WritingPad } from '../components/WritingPad.tsx';
import { useAudioEnabled } from '../state/useAudioEnabled.ts';
import { useStrokes } from '../strokes.ts';

/** One character (§7.4): large, with romaji, audio, stroke order and free writing practice. */
export function CharacterScreen({ kanaId }: { kanaId: string }) {
  const kana = KANA_BY_ID.get(kanaId);
  const audioEnabled = useAudioEnabled();
  const replay = useClip(kanaId, audioEnabled, audioEnabled);
  const [writing, setWriting] = useState(false);

  if (!kana) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 pt-3">
        <BackHeader title="Characters" to="#/characters" />
        <p className="m-auto text-stone-500">Unknown character.</p>
      </main>
    );
  }
  const single = [...kana.char].length === 1;
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 pt-3 pb-8">
      <BackHeader title={`${kana.script} · ${SETS_BY_ID.get(kana.setId)?.name ?? ''}`} to="#/characters" />
      {writing ? (
        <FreeWriting kanaId={kana.id} romaji={kana.romaji} onDone={() => setWriting(false)} />
      ) : (
        <div className="flex flex-1 flex-col items-center gap-5 pt-4 text-center">
          <p className="font-kana text-[8rem] leading-none whitespace-nowrap" lang="ja">
            {kana.char}
          </p>
          <p className="text-4xl font-semibold tracking-wide">{kana.romaji}</p>
          {audioEnabled && <SpeakerButton onPlay={replay} label={`Play ${kana.romaji}`} />}
          <StrokeOrder kanaId={kana.id} className={single ? 'w-40' : 'w-64'} />
          {single && (
            <Button onClick={() => setWriting(true)} className="mt-auto w-full">
              Practice writing
            </Button>
          )}
        </div>
      )}
    </main>
  );
}

/** Free writing practice: graded stroke by stroke like a writing card, but nothing is saved. */
function FreeWriting({ kanaId, romaji, onDone }: { kanaId: string; romaji: string; onDone: () => void }) {
  const glyph = useStrokes(kanaId)?.glyphs[0];
  const [attempt, setAttempt] = useState(0);
  const [trace, setTrace] = useState(true);
  const [showMe, setShowMe] = useState(false);
  const [result, setResult] = useState<WritingOutcome | null>(null);
  const again = () => {
    setResult(null);
    setShowMe(false);
    setAttempt((a) => a + 1);
  };

  return (
    <div className="flex flex-1 flex-col items-center gap-3 pt-2 text-center">
      <p className="text-sm font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">Write</p>
      <p className="text-4xl font-semibold tracking-wide">{romaji}</p>
      <label className="flex items-center gap-2 text-sm text-stone-600 dark:text-stone-300">
        <input type="checkbox" checked={trace} onChange={(e) => setTrace(e.target.checked)} className="size-4 accent-current" />
        Show the outline to trace
      </label>
      {glyph ? (
        <WritingPad key={attempt} glyph={glyph} trace={trace} showMe={showMe} onComplete={setResult} />
      ) : (
        <p className="text-stone-500">Loading…</p>
      )}
      <p className="min-h-6 font-medium" aria-live="polite">
        {result &&
          (result.corrections === 0
            ? 'Nicely done.'
            : `Done, with ${result.corrections} ${result.corrections === 1 ? 'redraw' : 'redraws'}.`)}
      </p>
      <div className="mt-auto grid w-full grid-cols-2 gap-3">
        {result || showMe ? (
          <Button variant="secondary" onClick={onDone}>
            Done
          </Button>
        ) : (
          <Button variant="secondary" onClick={() => setShowMe(true)} disabled={!glyph}>
            Show me
          </Button>
        )}
        <Button onClick={again}>{result || showMe ? 'Write again' : 'Start over'}</Button>
      </div>
      <p className="text-xs text-stone-500 dark:text-stone-400">Free practice doesn’t change your schedule.</p>
    </div>
  );
}

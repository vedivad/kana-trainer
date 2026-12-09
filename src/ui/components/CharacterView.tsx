import { type ReactNode, useEffect, useState } from 'react';
import { printFormNote } from '../../data/printForms.ts';
import type { Kana } from '../../types.ts';
import { isEditing } from '../keys.ts';
import { useStrokes } from '../strokes.ts';
import { KeyHint } from './Button.tsx';
import { StrokeOrder } from './StrokeOrder.tsx';

/**
 * A character shown large, with its stroke order one tap away (§9.2): the
 * printed character by default, swapped in place for the stroke animation by
 * the "Stroke order" toggle (or S), with replay and step while it's showing.
 */
export function CharacterView({
  kana,
  size = 'large',
  caption,
  actions,
}: {
  kana: Kana;
  size?: 'large' | 'xl';
  /** Under the character, above the buttons (the romaji). */
  caption?: ReactNode;
  /** Buttons before "Stroke order" (e.g. Play). */
  actions?: ReactNode;
}) {
  const [strokes, setStrokes] = useState(false);
  const data = useStrokes(kana.id);
  const count = data?.glyphs.reduce((n, g) => n + g.strokes.length, 0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== 's' && e.key !== 'S') || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditing(e.target as HTMLElement | null)) return;
      setStrokes((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // The same space either way, so nothing below moves when switching.
  const box = size === 'xl' ? 'h-40 sm:h-48' : 'h-32 sm:h-40';
  const text = size === 'xl' ? 'text-[8rem] sm:text-[10rem]' : 'text-[7rem] sm:text-[8.5rem]';
  const toggle = (
    <button
      type="button"
      onClick={() => setStrokes((v) => !v)}
      onMouseDown={(e) => e.preventDefault()}
      aria-pressed={strokes}
      className={`inline-flex min-h-9 items-center gap-2 rounded-full px-3.5 text-sm ring-1 transition-colors ${
        strokes
          ? 'bg-accent-100 text-accent-800 ring-accent-400 dark:bg-accent-900/40 dark:text-accent-400'
          : 'text-accent-700 ring-accent-400/60 hover:bg-accent-100 dark:text-accent-400 dark:hover:bg-accent-900/40'
      }`}
    >
      <svg viewBox="0 0 24 24" aria-hidden className="size-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d="m15 5 4 4L8 20H4v-4L15 5Z" />
      </svg>
      Stroke order{count ? ` · ${count}` : ''} <KeyHint>S</KeyHint>
    </button>
  );

  const buttons = (
    <>
      {actions}
      {toggle}
    </>
  );
  // Shown with the printed character and the stroke order alike: it explains why the two differ.
  const formNote = printFormNote(kana);
  const note = formNote && <p className="max-w-xs text-center text-sm text-balance text-stone-500 dark:text-stone-400">{formNote}</p>;
  const view = strokes ? (
    <StrokeOrder kanaId={kana.id} bare controls="icons" caption={caption} leading={buttons} className={box} />
  ) : (
    <div className="flex flex-col items-center gap-3">
      <div className={`flex items-center justify-center ${box}`}>
        <p className={`font-kana leading-none whitespace-nowrap ${text}`} lang="ja">
          {kana.char}
        </p>
      </div>
      {caption}
      <div className="flex flex-wrap items-center justify-center gap-2">{buttons}</div>
    </div>
  );
  if (!note) return view;
  return (
    <div className="flex flex-col items-center gap-3">
      {view}
      {note}
    </div>
  );
}

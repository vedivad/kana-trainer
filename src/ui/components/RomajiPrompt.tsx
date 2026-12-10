import { otherSpelling } from '../../engine/homophones.ts';
import type { Kana } from '../../types.ts';

/**
 * Romaji as the question (pick or write the kana). A kana that sounds like an
 * earlier one also shows its other spelling, "o (wo)" for を, so the question
 * says which of the two is meant; the answer to type stays the plain romaji.
 */
export function RomajiPrompt({ kana, className }: { kana: Kana; className: string }) {
  const other = otherSpelling(kana);
  return (
    <p className={className}>
      {kana.romaji}
      {other && <span className="text-[0.55em] font-medium text-stone-500 dark:text-stone-400"> ({other})</span>}
    </p>
  );
}

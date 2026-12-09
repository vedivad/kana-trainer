import type { Kana } from '../types.ts';

/**
 * Hiragana that printed fonts draw differently from handwriting: print joins
 * strokes that are written separately (the stroke order shows the handwritten
 * textbook form, KanjiVG's). Keyed by the unvoiced character.
 */
const PRINT_FORM_NOTES: Record<string, string> = {
  き: 'In print the lower two strokes are usually joined. By hand they’re written separately, as in the stroke order.',
  さ: 'In print the lower two strokes are usually joined. By hand they’re written separately, as in the stroke order.',
  ふ: 'In print the top strokes are often joined into one line. By hand it’s four separate strokes, as in the stroke order.',
  り: 'In print the two strokes are usually joined. By hand they’re written separately, as in the stroke order.',
};

/** The note for a kana whose printed form differs from its handwritten one (also ぎ, ぶ, りゃ …), or null. */
export function printFormNote(kana: Pick<Kana, 'char'>): string | null {
  const base = kana.char.normalize('NFD').replace(/[゙゚]/g, '')[0] ?? '';
  return PRINT_FORM_NOTES[base] ?? null;
}

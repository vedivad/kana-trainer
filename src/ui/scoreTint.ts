import type { CSSProperties } from 'react';

// The character score's tint (§5.4), shared by the character browser and Stats.

/**
 * From a pale green (just started) to full green (solid). On a dark
 * background a faint green barely shows, so dark mode starts higher.
 */
export const shade = (score: number) => 15 + score * 0.85;
export const shadeDark = (score: number) => 30 + score * 0.7;

export const TINT =
  'bg-[color-mix(in_oklab,var(--color-emerald-600)_var(--tint),transparent)] dark:bg-[color-mix(in_oklab,var(--color-emerald-500)_var(--tint-dark),transparent)]';

/** The tint's custom properties for a score; none for a character not introduced (gray). */
export function scoreStyle(score: number | null): CSSProperties | undefined {
  return score === null ? undefined : ({ '--tint': `${shade(score)}%`, '--tint-dark': `${shadeDark(score)}%` } as CSSProperties);
}

/** Light text once the green is strong enough to need it. */
export const strongTint = (score: number) => shade(score) >= 60;

/** Classes for a character tile: gray if not introduced, else the tint with readable text. */
export function scoreTileClass(score: number | null): string {
  return score === null
    ? 'bg-stone-100 text-stone-400 ring-stone-200 dark:bg-stone-800/60 dark:text-stone-500 dark:ring-stone-700'
    : `${TINT} ${strongTint(score) ? 'text-white ring-emerald-700/40' : 'text-stone-900 ring-emerald-600/30 dark:text-stone-100'}`;
}

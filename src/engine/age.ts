import { numberForms } from './numbers.ts';
import type { Rng } from './rng.ts';

/** How ages are said, for chapter 1's age point: the number and さい, with its sound changes. */

/** Ages asked: 1 to 99. */
export const AGE_RANGE = { min: 1, max: 99 } as const;

/** A number in kana, as one word: にじゅうご. */
export const numberKana = (n: number): string => numberForms(n).primary.pieces.map((p) => p.kana).join('');

/** The number and さい as if nothing changed: はちさい, にじゅうさい. Right only where no sound change applies. */
export const regularAge = (n: number): string => `${numberKana(n)}さい`;

/** An age: いっさい, はっさい, じゅっさい (and 21 にじゅういっさい, 30 さんじゅっさい), はたち for 20, else the number and さい. */
export function ageKana(n: number): string {
  if (n === 20) return 'はたち';
  const number = numberKana(n);
  const ones = n % 10;
  if (ones === 1) return `${number.slice(0, -2)}いっさい`;
  if (ones === 8) return `${number.slice(0, -2)}はっさい`;
  if (ones === 0) return `${number.slice(0, -3)}じゅっさい`;
  return `${number}さい`;
}

/** Whether an age isn't just the number and さい. */
export const isIrregularAge = (n: number): boolean => ageKana(n) !== regularAge(n);

/** Why the number and さい is wrong for an age that changes; null where it is right. */
export function regularAgeWhy(n: number): string | null {
  if (!isIrregularAge(n)) return null;
  if (n === 20) return '20 years old has a word of its own: はたち.';
  const ones = n % 10;
  if (ones === 1) return 'いち changes its sound before さい: いっさい.';
  if (ones === 8) return 'はち changes its sound before さい: はっさい.';
  return 'じゅう changes its sound before さい: じゅっさい.';
}

/**
 * Ages easily mistaken for this one, most likely first: a digit dropped or
 * added (8, 18, 80), the digits swapped (25, 52), the tens one off.
 */
export function confusableAges(n: number): number[] {
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  const out = [
    ...(n < 10 ? [n + 10, n * 10] : []),
    ...(ones !== 0 && tens > 0 ? [ones] : []),
    ...(ones === 0 ? [tens, n + tens] : []),
    ...(ones !== 0 && tens > 0 && ones !== tens ? [ones * 10 + tens] : []),
    n + 10,
    n - 10,
  ];
  return [...new Set(out)].filter((m) => m >= AGE_RANGE.min && m <= AGE_RANGE.max && m !== n);
}

/** The ages with a sound change, worked out once. */
let tricky: readonly number[] | null = null;

/** An age to ask: half of them one with a sound change (or 20), the rest any age. */
export function drawAge(rng: Rng): number {
  if (rng() < 0.5) {
    tricky ??= Array.from({ length: AGE_RANGE.max }, (_, i) => i + 1).filter(isIrregularAge);
    return tricky[Math.floor(rng() * tricky.length)]!;
  }
  return AGE_RANGE.min + Math.floor(rng() * (AGE_RANGE.max - AGE_RANGE.min + 1));
}

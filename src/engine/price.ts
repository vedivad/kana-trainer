import { numberForms } from './numbers.ts';
import type { Rng } from './rng.ts';

/** How prices are said, for chapter 2's いくら point: the number and えん, with the sound changes of hundreds and thousands. */

/** Prices asked: ¥100 to ¥9,900, in hundreds. */
export const PRICE_RANGE = { min: 100, max: 9900, step: 100 } as const;

/** A price in kana, as one word: はっぴゃくえん, せんごひゃくえん. */
export const priceKana = (n: number): string => `${numberForms(n).primary.pieces.map((p) => p.kana).join('')}えん`;

/** "¥3,800". */
export const formatPrice = (n: number): string => `¥${n.toLocaleString('en')}`;

/** The price as if nothing changed (さんひゃくえん, はちせんえん); null where nothing changes. */
export function regularPrice(n: number): string | null {
  const pieces = numberForms(n).primary.pieces;
  if (!pieces.some((p) => p.not)) return null;
  return `${pieces.map((p) => p.not ?? p.kana).join('')}えん`;
}

/**
 * Every way of saying the price with a sound change left out, and why it is
 * wrong: each changing piece left unchanged by itself (さんぜんろくひゃくえん
 * for 3,600), and all of them at once.
 */
export function unchangedPrices(n: number): { kana: string; why: string }[] {
  const pieces = numberForms(n).primary.pieces;
  const changing = pieces.filter((p) => p.not);
  const say = (keep: (p: (typeof pieces)[number]) => boolean) => `${pieces.map((p) => (p.not && !keep(p) ? p.not : p.kana)).join('')}えん`;
  const one = changing.map((c) => ({ kana: say((p) => p !== c), why: `${c.meaning} is ${c.kana}, not ${c.not}.` }));
  const all = changing.length > 1 ? [{ kana: say(() => false), why: changing.map((c) => `${c.meaning} is ${c.kana}, not ${c.not}.`).join(' ') }] : [];
  return [...one, ...all];
}

/** Why the regular form is wrong: the first piece that changes. */
export function regularPriceWhy(n: number): string | null {
  const piece = numberForms(n).primary.pieces.find((p) => p.not);
  return piece ? `${piece.meaning} is ${piece.kana}, not ${piece.not}.` : null;
}

/**
 * Prices easily taken for this one, most likely first: hundreds for
 * thousands and the other way round (300, 3,000), the two digits swapped
 * (1,500 and 5,100), a thousand more or less.
 */
export function confusablePrices(n: number): number[] {
  const thousands = Math.floor(n / 1000);
  const hundreds = Math.floor(n / 100) % 10;
  const out = [
    ...(thousands === 0 ? [n * 10] : []),
    ...(hundreds === 0 ? [n / 10] : []),
    ...(thousands > 0 && hundreds > 0 && thousands !== hundreds ? [hundreds * 1000 + thousands * 100] : []),
    ...(thousands > 0 && hundreds > 0 ? [thousands * 1000, hundreds * 100] : []),
    n + 1000,
    n - 1000,
  ];
  return [...new Set(out)].filter((m) => m >= PRICE_RANGE.min && m <= PRICE_RANGE.max && m % PRICE_RANGE.step === 0 && m !== n);
}

/** The prices with a sound change, worked out once. */
let tricky: readonly number[] | null = null;

/** A price to ask: half of them with a sound change, the rest any price. */
export function drawPrice(rng: Rng): number {
  const count = (PRICE_RANGE.max - PRICE_RANGE.min) / PRICE_RANGE.step + 1;
  if (rng() < 0.5) {
    tricky ??= Array.from({ length: count }, (_, i) => PRICE_RANGE.min + i * PRICE_RANGE.step).filter((n) => regularPrice(n) !== null);
    return tricky[Math.floor(rng() * tricky.length)]!;
  }
  return PRICE_RANGE.min + Math.floor(rng() * count) * PRICE_RANGE.step;
}

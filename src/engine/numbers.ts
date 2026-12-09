// Counting: a generated drill like telling the time (engine/clock.ts). A
// number is built from one piece per digit (さんぜん ろっぴゃく ごじゅう); nearly
// every mistake is one piece, so answers are graded piece by piece.
import { type TimeAttemptLike, weakSpots } from './clock.ts';
import { NUMBERS } from './config.ts';
import { type PieceResult, diagnosePieces, squash } from './pieces.ts';
import type { Rng } from './rng.ts';
import { toRomaji } from './romaji.ts';

/** In the order they are taught; each level has its own range. */
export type NumberLevel = 'ten' | 'tens' | 'hundreds' | 'thousands' | 'man';
export const NUMBER_LEVELS: readonly NumberLevel[] = ['ten', 'tens', 'hundreds', 'thousands', 'man'];

export const NUMBER_RANGES: Record<NumberLevel, readonly [min: number, max: number]> = {
  ten: [1, 10],
  tens: [11, 99],
  hundreds: [100, 999],
  thousands: [1000, 9999],
  man: [10000, 99999],
};

export type NumberPlace = 'man' | 'thousand' | 'hundred' | 'ten' | 'one';
const PLACES: readonly { place: NumberPlace; unit: number; key: string }[] = [
  { place: 'man', unit: 10000, key: 'm' },
  { place: 'thousand', unit: 1000, key: 'k' },
  { place: 'hundred', unit: 100, key: 'h' },
  { place: 'ten', unit: 10, key: 't' },
  { place: 'one', unit: 1, key: 'o' },
];

export interface NumberPiece {
  place: NumberPlace;
  digit: number;
  /** What the piece stands for: 300 for さんびゃく. */
  value: number;
  /** Names the piece's audio clip. */
  id: string;
  /** What weak spots are counted by: the place and its digit. */
  key: string;
  kana: string;
  romaji: string;
  /** The value in digits, for the answer page: "3,000". */
  meaning: string;
  /** Pieces with a sound change, or an いち that is or isn't said: the regular form a learner might expect instead. */
  not?: string;
}

/** One way of saying a number. */
export interface NumberForm {
  pieces: NumberPiece[];
  /** Pieces separated by spaces. */
  kana: string;
  romaji: string;
}

const ONES = ['', 'いち', 'に', 'さん', 'よん', 'ご', 'ろく', 'なな', 'はち', 'きゅう'];
/** The other readings, said only in the ones place (じゅうし); before じゅう, ひゃく, せん and まん it's よん, なな, きゅう. */
const ONES_OTHER: Record<number, string> = { 4: 'し', 7: 'しち', 9: 'く' };
const HUNDREDS = ['', 'ひゃく', 'にひゃく', 'さんびゃく', 'よんひゃく', 'ごひゃく', 'ろっぴゃく', 'ななひゃく', 'はっぴゃく', 'きゅうひゃく'];
const THOUSANDS = ['', 'せん', 'にせん', 'さんぜん', 'よんせん', 'ごせん', 'ろくせん', 'ななせん', 'はっせん', 'きゅうせん'];
const NOT: Record<NumberPlace, Record<number, string>> = {
  man: { 1: 'まん' },
  thousand: { 3: 'さんせん', 8: 'はちせん' },
  hundred: { 3: 'さんひゃく', 6: 'ろくひゃく', 8: 'はちひゃく' },
  ten: {},
  one: {},
};

function kanaFor(place: NumberPlace, digit: number): string {
  switch (place) {
    case 'man':
      return `${ONES[digit]}まん`;
    case 'thousand':
      return THOUSANDS[digit]!;
    case 'hundred':
      return HUNDREDS[digit]!;
    case 'ten':
      return digit === 1 ? 'じゅう' : `${ONES[digit]}じゅう`;
    case 'one':
      return ONES[digit]!;
  }
}

export function formatNumber(n: number): string {
  return n.toLocaleString('en-US');
}

/** The piece for a digit (1–9) at a place; `kana` overrides the usual reading (し for よん). */
export function numberPiece(place: NumberPlace, digit: number, kana: string = kanaFor(place, digit)): NumberPiece {
  const { unit, key } = PLACES.find((p) => p.place === place)!;
  const value = digit * unit;
  const not = NOT[place][digit];
  return { place, digit, value, id: `n-${value}`, key: `${key}${digit}`, kana, romaji: toRomaji(kana), meaning: formatNumber(value), ...(not ? { not } : {}) };
}

/** The reference tables: every piece of a place, 1 to 9. */
export function placePieces(place: NumberPlace): NumberPiece[] {
  return Array.from({ length: 9 }, (_, i) => numberPiece(place, i + 1));
}

/** Every piece that has a clip. */
export function numberClipPieces(): { id: string; kana: string; romaji: string }[] {
  return PLACES.flatMap(({ place }) => placePieces(place)).map(({ id, kana, romaji }) => ({ id, kana, romaji }));
}

function form(pieces: NumberPiece[]): NumberForm {
  return { pieces, kana: pieces.map((p) => p.kana).join(' '), romaji: pieces.map((p) => p.romaji).join(' ') };
}

function piecesOf(n: number): NumberPiece[] {
  return PLACES.flatMap(({ place, unit }) => {
    const digit = Math.floor(n / unit) % 10;
    return digit === 0 ? [] : [numberPiece(place, digit)];
  });
}

export interface NumberForms {
  /** The usual form, shown as the answer. */
  primary: NumberForm;
  /** Other correct ways of saying it: し / しち / く in the ones place, いっせん for せん. */
  alternatives: NumberForm[];
}

/** How a number from 1 to 99,999 is said. */
export function numberForms(n: number): NumberForms {
  const primary = piecesOf(n);
  let variants: NumberPiece[][] = [[]];
  for (const piece of primary) {
    const other =
      piece.place === 'one' && ONES_OTHER[piece.digit]
        ? numberPiece('one', piece.digit, ONES_OTHER[piece.digit])
        : piece.place === 'thousand' && piece.digit === 1
          ? numberPiece('thousand', 1, 'いっせん')
          : null;
    variants = variants.flatMap((v) => (other ? [[...v, piece], [...v, other]] : [[...v, piece]]));
  }
  return { primary: form(primary), alternatives: variants.slice(1).map(form) };
}

// ---- Rounds ----

/** A number of the level with zeros more often than chance, where the slips are (305, 4,020). */
function randomNumber(level: NumberLevel, rng: Rng): number {
  const [min, max] = NUMBER_RANGES[level];
  let n = 1 + Math.floor(rng() * 9);
  for (let unit = 10; unit <= max; unit *= 10) {
    if (n * 10 > max) break;
    n = n * 10 + (rng() < NUMBERS.zeroShare ? 0 : 1 + Math.floor(rng() * 9));
  }
  return Math.max(min, Math.min(max, n));
}

/** The numbers a round is drawn from: the whole level while it is small, else a random sample of it. */
function candidates(level: NumberLevel, rng: Rng): number[] {
  const [min, max] = NUMBER_RANGES[level];
  if (max - min < NUMBERS.candidates) return Array.from({ length: max - min + 1 }, (_, i) => min + i);
  const picked = new Set<number>();
  // The ranges are far larger than the sample, so this ends quickly; the bound is a safety net.
  for (let i = 0; picked.size < NUMBERS.candidates && i < NUMBERS.candidates * 20; i++) picked.add(randomNumber(level, rng));
  return [...picked];
}

export interface NumberRoundInput {
  level: NumberLevel;
  attempts: readonly TimeAttemptLike[];
  rng: Rng;
  size?: number;
}

/** A round of numbers for a level, without repeats, weighted towards pieces missed lately. */
export function pickNumberRound({ level, attempts, rng, size = NUMBERS.roundSize }: NumberRoundInput): number[] {
  const weak = weakSpots(attempts);
  const pool = candidates(level, rng).map((n) => {
    const misses = piecesOf(n).reduce((sum, p) => sum + (weak.get(p.key) ?? 0), 0);
    return { n, weight: 1 + NUMBERS.missBonus * misses };
  });
  const round: number[] = [];
  while (round.length < size && pool.length > 0) {
    const total = pool.reduce((sum, x) => sum + x.weight, 0);
    let r = rng() * total;
    let i = 0;
    while (i < pool.length - 1 && (r -= pool[i]!.weight) >= 0) i++;
    round.push(pool.splice(i, 1)[0]!.n);
  }
  return round;
}

// ---- Typed answers ----

export type NumberPieceResult = PieceResult<NumberPiece>;

export interface NumberGrade {
  correct: boolean;
  /** The form the answer is shown against: the one typed if it was right, else the usual one. */
  form: NumberForm;
  pieces: NumberPieceResult[];
  /** 'alternative': right, but the usual form is another (し for よん). */
  note: 'alternative' | null;
}

/** Lowercased, single-spaced, without punctuation. */
export function normalizeNumberAnswer(answer: string): string {
  return answer
    .toLowerCase()
    .replace(/[.,!?。、！？]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Grades a number typed in romaji. Only an exact match counts: a near miss
 * here is a wrong piece (sanhyaku for さんびゃく), not a typo. Spacing is free.
 */
export function gradeNumber(answer: string, n: number): NumberGrade {
  const normalized = normalizeNumberAnswer(answer);
  const typed = squash(normalized);
  const { primary, alternatives } = numberForms(n);
  const right = (f: NumberForm) => f.pieces.map((p): NumberPieceResult => ({ piece: p, ok: true, typed: p.romaji }));
  if (typed === squash(primary.romaji)) return { correct: true, form: primary, pieces: right(primary), note: null };
  const other = alternatives.find((f) => typed === squash(f.romaji));
  if (other) return { correct: true, form: other, pieces: right(other), note: 'alternative' };
  return { correct: false, form: primary, pieces: diagnosePieces(normalized, primary.pieces), note: null };
}

// ---- Heard numbers, typed as digits ----

/** The number typed on the pad, or null for nothing usable. */
export function parseDigits(typed: string): number | null {
  const digits = typed.replace(/\D/g, '');
  return digits === '' ? null : Number(digits);
}

/** The pieces a wrong number shows the learner missed: those whose digit differs (all of them for "I don't know"). */
export function missedByDigits(n: number, typed: number | null): string[] {
  const pieces = piecesOf(n);
  if (typed === null) return pieces.map((p) => p.key);
  if (typed === n) return [];
  const digitAt = (value: number, unit: number) => Math.floor(value / unit) % 10;
  const missed = pieces.filter((p) => digitAt(typed, p.value / p.digit) !== p.digit);
  // Every piece is there, yet something extra was typed (315 for 305): the whole number was misheard.
  return (missed.length > 0 ? missed : pieces).map((p) => p.key);
}

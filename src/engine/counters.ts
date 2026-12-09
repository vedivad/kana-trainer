// Counters: a generated drill like the time, counting and dates. A count is
// one piece, number and counter fused (さんぼん, ひとり, むっつ): the fusing is
// what has to be learned, so each count is its own weak spot.
import { type TimeAttemptLike, weakSpots } from './clock.ts';
import { COUNTERS } from './config.ts';
import { normalizeRomajiAnswer, pickWeightedRound, squash } from './pieces.ts';
import type { Rng } from './rng.ts';
import { toRomaji } from './romaji.ts';

export type CounterId = 'tsu' | 'nin' | 'mai' | 'dai' | 'ko' | 'satsu' | 'hon' | 'hai' | 'hiki';
/** In the order they are taught. */
export const COUNTER_IDS: readonly CounterId[] = ['tsu', 'nin', 'mai', 'dai', 'ko', 'satsu', 'hon', 'hai', 'hiki'];

export interface CounterInfo {
  id: CounterId;
  /** The counter by itself, for headings: つ, にん, ほん. */
  kana: string;
  /** What it counts: "long things". */
  counts: string;
  /** The thing the drill shows for it. */
  thing: string;
  things: string;
}

export const COUNTER_INFO: Record<CounterId, CounterInfo> = {
  tsu: { id: 'tsu', kana: 'つ', counts: 'things in general', thing: 'chair', things: 'chairs' },
  nin: { id: 'nin', kana: 'にん', counts: 'people', thing: 'person', things: 'people' },
  mai: { id: 'mai', kana: 'まい', counts: 'flat things', thing: 'sheet', things: 'sheets' },
  dai: { id: 'dai', kana: 'だい', counts: 'machines', thing: 'car', things: 'cars' },
  ko: { id: 'ko', kana: 'こ', counts: 'small things', thing: 'egg', things: 'eggs' },
  satsu: { id: 'satsu', kana: 'さつ', counts: 'books', thing: 'book', things: 'books' },
  hon: { id: 'hon', kana: 'ほん', counts: 'long things', thing: 'bottle', things: 'bottles' },
  hai: { id: 'hai', kana: 'はい', counts: 'cups and glasses', thing: 'cup', things: 'cups' },
  hiki: { id: 'hiki', kana: 'ひき', counts: 'small animals', thing: 'cat', things: 'cats' },
};

/** In the order they are taught; the last asks every counter without naming it. */
export type CounterLevel = 'things' | 'people' | 'flat' | 'small' | 'long' | 'mixed';
export const COUNTER_LEVELS: readonly CounterLevel[] = ['things', 'people', 'flat', 'small', 'long', 'mixed'];
export const LEVEL_COUNTERS: Record<CounterLevel, readonly CounterId[]> = {
  things: ['tsu'],
  people: ['nin'],
  flat: ['mai', 'dai'],
  small: ['ko', 'satsu'],
  long: ['hon', 'hai', 'hiki'],
  mixed: COUNTER_IDS,
};

/** `n` things counted with `counter`; n is 1 to 10. */
export interface Count {
  counter: CounterId;
  n: number;
}

export interface CountPiece {
  counter: CounterId;
  n: number;
  /** Names the piece's audio clip. */
  id: string;
  /** What weak spots are counted by: "hon3". */
  key: string;
  kana: string;
  romaji: string;
  /** Irregular counts: the regular form a learner might expect instead. */
  not?: string;
}

const NUMBER = ['', 'いち', 'に', 'さん', 'よん', 'ご', 'ろく', 'なな', 'はち', 'きゅう', 'じゅう'];
const regular = (suffix: string) => NUMBER.slice(1).map((n) => `${n}${suffix}`);
/** The small っ before k, s and p; `six`: whether ろく joins in (ろっこ, but ろくさつ). */
const doubled = (suffix: string, six: boolean) => regular(suffix).map((form, i) => (i === 0 ? `いっ${suffix}` : i === 5 && six ? `ろっ${suffix}` : i === 7 ? `はっ${suffix}` : i === 9 ? `じゅっ${suffix}` : form));
/** ほん, はい, ひき: h becomes p after っ and b after さん. */
const hRow = (h: string, p: string, b: string) => doubled(p, true).map((form, i) => (i === 2 ? `さん${b}` : [0, 5, 7, 9].includes(i) ? form : `${NUMBER[i + 1]}${h}`));

const FORMS: Record<CounterId, string[]> = {
  tsu: ['ひとつ', 'ふたつ', 'みっつ', 'よっつ', 'いつつ', 'むっつ', 'ななつ', 'やっつ', 'ここのつ', 'とお'],
  nin: ['ひとり', 'ふたり', 'さんにん', 'よにん', 'ごにん', 'ろくにん', 'ななにん', 'はちにん', 'きゅうにん', 'じゅうにん'],
  mai: regular('まい'),
  dai: regular('だい'),
  ko: doubled('こ', true),
  satsu: doubled('さつ', false),
  hon: hRow('ほん', 'ぽん', 'ぼん'),
  hai: hRow('はい', 'ぱい', 'ばい'),
  hiki: hRow('ひき', 'ぴき', 'びき'),
};

/** Other correct ways of saying a count, by key. */
const OTHER: Record<string, string[]> = {
  nin7: ['しちにん'],
  nin9: ['くにん'],
  mai7: ['しちまい'],
  dai7: ['しちだい'],
  ko10: ['じっこ'],
  satsu10: ['じっさつ'],
  hon8: ['はちほん'],
  hon10: ['じっぽん'],
  hai8: ['はちはい'],
  hai10: ['じっぱい'],
  hiki8: ['はちひき'],
  hiki10: ['じっぴき'],
};

export const countKey = ({ counter, n }: Count) => `${counter}${n}`;

/** The piece for a count; `kana` overrides the usual form (しちにん for ななにん). */
export function countPiece(count: Count, kana?: string): CountPiece {
  const { counter, n } = count;
  const usual = FORMS[counter][n - 1]!;
  // つ has no regular form to mistake its words for.
  const expected = counter === 'tsu' ? usual : `${NUMBER[n]}${COUNTER_INFO[counter].kana}`;
  const form = kana ?? usual;
  return { counter, n, id: `c-${counter}-${n}`, key: countKey(count), kana: form, romaji: toRomaji(form), ...(usual !== expected ? { not: expected } : {}) };
}

/** A counter's ten counts, for the reference tables. */
export const counterPieces = (counter: CounterId): CountPiece[] => FORMS[counter].map((_, i) => countPiece({ counter, n: i + 1 }));

/** Every piece that has a clip. */
export function counterClipPieces(): { id: string; kana: string; romaji: string }[] {
  return COUNTER_IDS.flatMap(counterPieces).map(({ id, kana, romaji }) => ({ id, kana, romaji }));
}

export interface CountForms {
  /** The usual form, shown as the answer. */
  primary: CountPiece;
  alternatives: CountPiece[];
}

/**
 * How a count is said. `open`: the counter wasn't named (the mixed level), so
 * for small things the general つ is right too (たまご ひとつ).
 */
export function countForms(count: Count, open = false): CountForms {
  const alternatives = (OTHER[countKey(count)] ?? []).map((kana) => countPiece(count, kana));
  if (open && count.counter === 'ko') alternatives.push(countPiece(count, FORMS.tsu[count.n - 1]));
  return { primary: countPiece(count), alternatives };
}

/** "3 bottles", "1 person". */
export function formatCount({ counter, n }: Count): string {
  const info = COUNTER_INFO[counter];
  return `${n} ${n === 1 ? info.thing : info.things}`;
}

// ---- Rounds ----

export interface CountRoundInput {
  level: CounterLevel;
  attempts: readonly TimeAttemptLike[];
  rng: Rng;
  size?: number;
}

/** A round of counts for a level, weighted towards counts missed lately. */
export function pickCountRound({ level, attempts, rng, size = COUNTERS.roundSize }: CountRoundInput): Count[] {
  const weak = weakSpots(attempts);
  const all = LEVEL_COUNTERS[level].flatMap((counter) =>
    FORMS[counter].map((_, i) => {
      const item: Count = { counter, n: i + 1 };
      return { item, weight: 1 + COUNTERS.missBonus * (weak.get(countKey(item)) ?? 0) };
    }),
  );
  return pickWeightedRound(all, size, rng, countKey);
}

// ---- Typed answers ----

export interface CountGrade {
  correct: boolean;
  /** The form the answer is shown against: the one typed if it was right, else the usual one. */
  piece: CountPiece;
  /** 'alternative': right, but the usual form is another. */
  note: 'alternative' | null;
}

/** Grades a count typed in romaji. Only an exact match counts: sanhon is a wrong form, not a typo. Spacing is free. */
export function gradeCount(answer: string, count: Count, open = false): CountGrade {
  const typed = squash(normalizeRomajiAnswer(answer));
  const { primary, alternatives } = countForms(count, open);
  if (typed === primary.romaji) return { correct: true, piece: primary, note: null };
  const other = alternatives.find((p) => typed === p.romaji);
  if (other) return { correct: true, piece: other, note: 'alternative' };
  return { correct: false, piece: primary, note: null };
}

// ---- Pictures to pick from ----

/** Numbers whose counts sound alike with most counters (いっ / ろっ / はっ / じゅっ, よっつ / やっつ, みっつ / むっつ). */
const SOUND_ALIKE: Record<number, number[]> = {
  1: [6, 8, 10],
  2: [3, 5],
  3: [6, 4],
  4: [8, 7],
  5: [9, 2],
  6: [1, 3, 8],
  7: [4, 1],
  8: [4, 1, 6],
  9: [5, 10],
  10: [1, 8],
};

function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * Four pictures for a heard count: the right one, sound-alike numbers of the
 * same thing and, where the level has other counters, the same number of
 * something else.
 */
export function buildCountOptions(count: Count, level: CounterLevel, rng: Rng, n = 4): Count[] {
  const others = shuffled(LEVEL_COUNTERS[level].filter((c) => c !== count.counter), rng);
  const alike = shuffled(SOUND_ALIKE[count.n] ?? [], rng);
  const rest = shuffled(Array.from({ length: 10 }, (_, i) => i + 1).filter((x) => x !== count.n && !alike.includes(x)), rng);
  const candidates: Count[] = [
    ...(alike[0] ? [{ counter: count.counter, n: alike[0] }] : []),
    ...(others[0] ? [{ counter: others[0], n: count.n }] : []),
    ...[...alike.slice(1), ...rest].map((x) => ({ counter: count.counter, n: x })),
  ];
  return shuffled([count, ...candidates.slice(0, n - 1)], rng);
}

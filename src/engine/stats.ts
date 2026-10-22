import { KANA, KANA_BY_ID } from '../data/kana.ts';
import type { ConfusionRecord, Mode, ReviewLogRecord, Script } from '../types.ts';
import type { CardsByMode } from './cards.ts';
import { isCharLearned, isCharMastered } from './mastery.ts';
import { startOfLocalDay } from './time.ts';

// Everything on the Stats screen (§7.5), derived from the logs and card state.

/** The kana and mode a review log is for (card ids are `${kanaId}:${mode}`). */
export function logCard(log: ReviewLogRecord): { kanaId: string; mode: Mode } {
  const [kanaId = '', mode] = log.cardId.split(':');
  return { kanaId, mode: mode as Mode };
}

/** Review logs of cards in `script`. */
export function logsForScript(logs: readonly ReviewLogRecord[], script: Script): ReviewLogRecord[] {
  return logs.filter((log) => KANA_BY_ID.get(logCard(log).kanaId)?.script === script);
}

export interface DayActivity {
  /** The local day, as its start. */
  day: Date;
  reviews: number;
  correct: number;
}

/** Reviews and correct answers per local day, for the `days` days up to and including today (oldest first). */
export function activityByDay(logs: readonly ReviewLogRecord[], now: Date, days: number): DayActivity[] {
  const today = startOfLocalDay(now);
  const result: DayActivity[] = Array.from({ length: days }, (_, i) => ({
    day: new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1 - i)),
    reviews: 0,
    correct: 0,
  }));
  const index = new Map(result.map((d, i) => [d.day.getTime(), i]));
  for (const log of logs) {
    const i = index.get(startOfLocalDay(new Date(log.reviewedAt)).getTime());
    if (i === undefined) continue;
    result[i]!.reviews++;
    if (log.correct) result[i]!.correct++;
  }
  return result;
}

export interface DayTrend extends DayActivity {
  /** Share correct (0–1) over the `window` days ending this day, or null with no reviews in them. */
  accuracy: number | null;
}

/**
 * activityByDay plus a rolling accuracy, so a day with a handful of reviews
 * doesn't swing the line. The first days' windows reach back before the range.
 */
export function activityTrend(logs: readonly ReviewLogRecord[], now: Date, days: number, window: number): DayTrend[] {
  const all = activityByDay(logs, now, days + window - 1);
  return all.slice(window - 1).map((day, i) => {
    const span = all.slice(i, i + window);
    const reviews = span.reduce((sum, d) => sum + d.reviews, 0);
    const correct = span.reduce((sum, d) => sum + d.correct, 0);
    return { ...day, accuracy: reviews > 0 ? correct / reviews : null };
  });
}

export interface ModeAccuracy {
  mode: Mode;
  reviews: number;
  correct: number;
}

/** Reviews and correct answers per mode, in `modes` order; modes without reviews are left out. */
export function accuracyByMode(logs: readonly ReviewLogRecord[], modes: readonly Mode[]): ModeAccuracy[] {
  const tally = new Map(modes.map((mode) => [mode, { mode, reviews: 0, correct: 0 }]));
  for (const log of logs) {
    const t = tally.get(logCard(log).mode);
    if (!t) continue;
    t.reviews++;
    if (log.correct) t.correct++;
  }
  return [...tally.values()].filter((t) => t.reviews > 0);
}

const COURSE_ORDER = new Map(KANA.map((k, i) => [k.id, i]));

export interface ConfusionPair {
  /** The pair's kana ids in course order; for a cross-script pair, `a` is the one in the requested script. */
  a: string;
  b: string;
  count: number;
  /** a was taken for b, and the other way round. */
  aAsB: number;
  bAsA: number;
}

/**
 * The most frequent mix-ups whose target is in `script`, counting both
 * directions as one pair (あ taken for お and お for あ), most frequent first.
 */
export function topConfusionPairs(confusions: readonly ConfusionRecord[], script: Script, limit: number): ConfusionPair[] {
  // Course order, with the other script's kana after this one's.
  const courseIndex = (id: string) =>
    (KANA_BY_ID.get(id)?.script === script ? 0 : KANA.length) + (COURSE_ORDER.get(id) ?? KANA.length);
  const pairs = new Map<string, ConfusionPair>();
  for (const c of confusions) {
    const target = KANA_BY_ID.get(c.targetKanaId);
    if (target?.script !== script || c.targetKanaId === c.chosenKanaId) continue;
    const [a, b] = courseIndex(c.targetKanaId) < courseIndex(c.chosenKanaId) ? [c.targetKanaId, c.chosenKanaId] : [c.chosenKanaId, c.targetKanaId];
    const key = `${a}|${b}`;
    let pair = pairs.get(key);
    if (!pair) pairs.set(key, (pair = { a, b, count: 0, aAsB: 0, bAsA: 0 }));
    pair.count++;
    if (c.targetKanaId === a) pair.aAsB++;
    else pair.bAsA++;
  }
  return [...pairs.values()]
    .sort((x, y) => y.count - x.count || courseIndex(x.a) - courseIndex(y.a) || courseIndex(x.b) - courseIndex(y.b))
    .slice(0, limit);
}

export interface Progress {
  total: number;
  introduced: number;
  learned: number;
  mastered: number;
}

/** How many of `kanaIds` are introduced, learned and mastered (§5.4). */
export function progressOf(
  kanaIds: readonly string[],
  introducedIds: ReadonlySet<string>,
  cardsByKana: ReadonlyMap<string, CardsByMode>,
): Progress {
  return {
    total: kanaIds.length,
    introduced: kanaIds.filter((id) => introducedIds.has(id)).length,
    learned: kanaIds.filter((id) => isCharLearned(cardsByKana.get(id))).length,
    mastered: kanaIds.filter((id) => isCharMastered(cardsByKana.get(id))).length,
  };
}

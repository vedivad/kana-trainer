import { KANA, KANA_BY_ID } from '../data/kana.ts';
import type { ConfusionRecord, Script } from '../types.ts';

// The pairs mixed up most, listed under the chart of the characters (§7.4).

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

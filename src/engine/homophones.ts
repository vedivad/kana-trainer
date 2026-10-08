import type { Kana } from '../types.ts';

/**
 * Groups of kana in the same script whose romaji is identical (じ/ぢ, ず/づ,
 * お/を and their katakana equivalents). Members keep input order, so the
 * first member of each group is the one that appears earliest in the course.
 */
export function homophoneGroups(kana: readonly Kana[]): Kana[][] {
  const byKey = new Map<string, Kana[]>();
  for (const k of kana) {
    const key = `${k.script}:${k.romaji}`;
    const group = byKey.get(key);
    if (group) group.push(k);
    else byKey.set(key, [k]);
  }
  return [...byKey.values()].filter((g) => g.length > 1);
}

/**
 * Kana that get no listening card: within each homophone group, every member
 * except the first sounds identical to an earlier one (ぢ, づ, を, ヂ, ヅ, ヲ).
 */
export function listeningExcludedIds(kana: readonly Kana[]): Set<string> {
  return new Set(homophoneGroups(kana).flatMap((g) => g.slice(1).map((k) => k.id)));
}

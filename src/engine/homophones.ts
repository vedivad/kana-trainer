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

/**
 * The second spelling of the kana that sound like an earlier one: Nihon-shiki's,
 * which is also what a Japanese keyboard takes. Never an accepted answer (§3.3).
 */
const OTHER_SPELLINGS: Readonly<Record<string, string>> = {
  を: 'wo',
  ぢ: 'di',
  づ: 'du',
  ヲ: 'wo',
  ヂ: 'di',
  ヅ: 'du',
};

/** "wo" for を, "di" for ぢ, "du" for づ (and their katakana); null for every other kana. */
export function otherSpelling(kana: Kana): string | null {
  return OTHER_SPELLINGS[kana.char] ?? null;
}

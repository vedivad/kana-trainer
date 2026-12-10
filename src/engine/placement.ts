import { KANA_BY_ID } from '../data/kana.ts';
import { SETS } from '../data/sets.ts';
import type { CardRecord, Kana, Mode } from '../types.ts';
import { createCardRecord, eligibleModes } from './cards.ts';
import { PLACEMENT } from './config.ts';
import { splitIntoGroups } from './learn.ts';
import { RATING, reviewFsrsCard } from './scheduler.ts';
import { startOfLocalDay } from './time.ts';

// Placement ("Kana I already know"): a learner who can already read some kana
// types the romaji of every character of the sets they choose, once. What is
// typed right is introduced without being taught and starts well ahead of a
// freshly learned character; the rest stays for Learn.

/** The characters a placement check asks: those of the chosen sets not introduced yet, in course order. */
export function placementKanaIds(setIds: Iterable<string>, introducedIds: ReadonlySet<string>): string[] {
  const chosen = new Set(setIds);
  return SETS.filter((s) => chosen.has(s.id)).flatMap((s) => s.kanaIds.filter((id) => !introducedIds.has(id)));
}

/**
 * The day (1 = tomorrow) on which each placed character's other cards first
 * come up. In course order and in equal shares of at most
 * `PLACEMENT.charactersPerDay`, so knowing a whole script doesn't put several
 * hundred cards into one test.
 */
export function placementDays(kanaIds: readonly string[], perDay: number = PLACEMENT.charactersPerDay): Map<string, number> {
  const days = new Map<string, number>();
  splitIntoGroups(kanaIds, perDay).forEach((group, day) => {
    for (const id of group) days.set(id, day + 1);
  });
  return days;
}

export interface PlacedKana {
  /** The kana → romaji card, already reviewed by the typed answer. */
  recognition: CardRecord;
  /** The cards that answer opens (romaji → kana, typing, listening), first due on the character's day. */
  others: CardRecord[];
}

/**
 * The cards of a character typed right in a placement check. Its typed answer
 * is the kana → romaji card's first review and counts as Easy: the card goes
 * straight to review, about a week out, where Learn's quick check (Good)
 * would ask again in ten minutes. That stability opens romaji → kana and
 * typing at once; those and the listening card are first due at the start of
 * local day `dueDay` (1 = tomorrow), so the claim is confirmed in the harder
 * directions over the following days and nothing is due right after the check.
 * `at` is when the answer was typed; days count from `countFrom` (when the
 * check ended; `at` by default).
 */
export function placeKana(
  kana: Kana,
  at: Date,
  dueDay: number,
  { enabledModes, countFrom = at }: { enabledModes?: ReadonlySet<Mode>; countFrom?: Date } = {},
): PlacedKana {
  const fresh = createCardRecord(kana.id, 'recognition', at);
  const recognition: CardRecord = { ...fresh, fsrs: reviewFsrsCard(fresh.fsrs, RATING.Easy, at) };
  const today = startOfLocalDay(countFrom);
  const due = new Date(today.getFullYear(), today.getMonth(), today.getDate() + dueDay).toISOString();
  const others = eligibleModes(kana, { recognition })
    .filter((mode) => mode !== 'recognition' && (!enabledModes || enabledModes.has(mode)))
    .map((mode): CardRecord => {
      const card = createCardRecord(kana.id, mode, at);
      return { ...card, fsrs: { ...card.fsrs, due } };
    });
  return { recognition, others };
}

/** Sets with at least one of these characters, in course order (placing a character opens its set). */
export function setsOf(kanaIds: Iterable<string>): string[] {
  const setIds = new Set<string>();
  for (const id of kanaIds) {
    const setId = KANA_BY_ID.get(id)?.setId;
    if (setId) setIds.add(setId);
  }
  return SETS.filter((s) => setIds.has(s.id)).map((s) => s.id);
}

import { kanaForScript } from '../data/kana.ts';
import { setsForScript } from '../data/sets.ts';
import type { CardRecord, KanaSet, Script, SetUnlockRecord } from '../types.ts';
import type { CardsByMode } from './cards.ts';
import { LEARNED_STABILITY_DAYS, MASTERED_STABILITY_DAYS, SCORE_FULL_STABILITY_DAYS } from './config.ts';
import { retrievability } from './scheduler.ts';

// Everything here is derived from card state and never stored (§5.4).

/** In Review state with stability ≥ 3 days. */
export function isCardLearned(card: CardRecord | undefined): boolean {
  return card !== undefined && card.fsrs.state === 'Review' && card.fsrs.stability >= LEARNED_STABILITY_DAYS;
}

/** Recognition and recall cards are both learned. */
export function isCharLearned(cards: CardsByMode | undefined): boolean {
  return isCardLearned(cards?.recognition) && isCardLearned(cards?.recall);
}

/** Recognition and recall are learned with stability ≥ 14 days (mastered implies learned). */
export function isCharMastered(cards: CardsByMode | undefined): boolean {
  return (
    isCharLearned(cards) &&
    cards!.recognition!.fsrs.stability >= MASTERED_STABILITY_DAYS &&
    cards!.recall!.fsrs.stability >= MASTERED_STABILITY_DAYS
  );
}

/**
 * 0–100: how solid the character is, for the heatmap; null if not introduced
 * (gray). Per reviewed card: stability on a log scale (full at
 * SCORE_FULL_STABILITY_DAYS: about 40 when learned at 3 days, 80 when
 * mastered at 14), times its current retrievability, so a character left
 * unreviewed for long fades. Averaged over the reviewed cards; cards not
 * reviewed yet (e.g. a mode just unlocked) don't count, so unlocking a mode
 * never lowers it.
 */
export function charScore(introduced: boolean, cards: CardsByMode | undefined, now: Date): number | null {
  if (!introduced) return null;
  const list = Object.values(cards ?? {}).filter((c) => c.fsrs.state !== 'New' && c.fsrs.last_review !== undefined);
  if (list.length === 0) return 0;
  const full = Math.log1p(SCORE_FULL_STABILITY_DAYS);
  const strength = (c: (typeof list)[number]) => Math.min(1, Math.log1p(c.fsrs.stability) / full) * retrievability(c.fsrs, now);
  return Math.round((list.reduce((sum, c) => sum + strength(c), 0) / list.length) * 100);
}

/** Ids of every learned character (§5.4), e.g. for word eligibility. */
export function learnedKanaIds(cardsByKana: ReadonlyMap<string, CardsByMode>): Set<string> {
  return new Set([...cardsByKana].filter(([, cards]) => isCharLearned(cards)).map(([id]) => id));
}

/**
 * How many of the basic hiragana (sets 1–10) are mastered. Katakana is never
 * locked; while this isn't all of them, starting katakana gets one line of
 * advice ("easier once the basic hiragana are solid").
 */
export function baseHiraganaMastery(cardsByKana: ReadonlyMap<string, CardsByMode>): { mastered: number; total: number } {
  const base = kanaForScript('hiragana').filter((k) => k.kind === 'base');
  return { mastered: base.filter((k) => isCharMastered(cardsByKana.get(k.id))).length, total: base.length };
}

export type SetStatus = 'locked' | 'new' | 'in-progress' | 'learned' | 'mastered';

/** Progress-strip status of a set: mastered/learned when every character is; else locked, new or in progress. */
export function setStatus(
  set: KanaSet,
  unlocked: ReadonlySet<string>,
  introducedIds: ReadonlySet<string>,
  cardsByKana: ReadonlyMap<string, CardsByMode>,
): SetStatus {
  const cards = set.kanaIds.map((id) => cardsByKana.get(id));
  if (cards.every(isCharMastered)) return 'mastered';
  if (cards.every(isCharLearned)) return 'learned';
  if (!unlocked.has(set.id)) return 'locked';
  return set.kanaIds.some((id) => introducedIds.has(id)) ? 'in-progress' : 'new';
}

export interface SetUnlockState {
  unlocked: Set<string>;
  /** Automatic unlocks not yet persisted; the caller stores them as SetUnlockRecords (manual: false). */
  newlyUnlocked: string[];
}

/**
 * Unlocked sets per script, in order. The first set of each script is always
 * unlocked (katakana is a course of its own, open from the start). A set
 * unlocks the next one when all its characters are learned. Persisted unlock records
 * (automatic or manual) stay unlocked even if a character later lapses.
 */
export function computeSetUnlocks(
  cardsByKana: ReadonlyMap<string, CardsByMode>,
  records: readonly SetUnlockRecord[],
): SetUnlockState {
  const unlocked = new Set(records.map((r) => r.setId));
  const newlyUnlocked: string[] = [];
  const unlock = (setId: string) => {
    if (unlocked.has(setId)) return;
    unlocked.add(setId);
    newlyUnlocked.push(setId);
  };

  const scripts: Script[] = ['hiragana', 'katakana'];
  for (const script of scripts) {
    const sets = setsForScript(script);
    unlock(sets[0]!.id);
    for (let i = 0; i + 1 < sets.length; i++) {
      const set = sets[i]!;
      if (unlocked.has(set.id) && set.kanaIds.every((id) => isCharLearned(cardsByKana.get(id)))) {
        unlock(sets[i + 1]!.id);
      }
    }
  }
  return { unlocked, newlyUnlocked };
}

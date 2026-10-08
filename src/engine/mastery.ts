import { kanaForScript } from '../data/kana.ts';
import { setsForScript } from '../data/sets.ts';
import type { CardRecord, KanaSet, Script, SetUnlockRecord, Settings } from '../types.ts';
import type { CardsByMode } from './cards.ts';
import { LEARNED_STABILITY_DAYS, MASTERED_STABILITY_DAYS } from './config.ts';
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

/** 0–100: mean current retrievability of the character's cards; null if not introduced (gray). */
export function charScore(introduced: boolean, cards: CardsByMode | undefined, now: Date): number | null {
  if (!introduced) return null;
  const list = Object.values(cards ?? {});
  if (list.length === 0) return 0;
  const mean = list.reduce((sum, c) => sum + retrievability(c.fsrs, now), 0) / list.length;
  return Math.round(mean * 100);
}

/** All hiragana sets 1–10 mastered, or the manual override in Settings. */
export function isKatakanaUnlocked(
  cardsByKana: ReadonlyMap<string, CardsByMode>,
  settings: Pick<Settings, 'katakanaUnlockedManually'>,
): boolean {
  if (settings.katakanaUnlockedManually) return true;
  return kanaForScript('hiragana')
    .filter((k) => k.kind === 'base')
    .every((k) => isCharMastered(cardsByKana.get(k.id)));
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

export interface SetReadiness {
  /** The set before this one in course order, not yet learned. */
  previousSet: KanaSet;
  learned: number;
  total: number;
}

/**
 * Advice for learning `set` now: null when it is unlocked, otherwise how far
 * the previous set in its script is (characters learned out of total). The
 * first set of a script is always ready.
 */
export function setReadiness(
  set: KanaSet,
  unlockedSetIds: ReadonlySet<string>,
  cardsByKana: ReadonlyMap<string, CardsByMode>,
): SetReadiness | null {
  if (unlockedSetIds.has(set.id)) return null;
  const previousSet = setsForScript(set.script).find((s) => s.order === set.order - 1);
  if (!previousSet) return null;
  const learned = previousSet.kanaIds.filter((id) => isCharLearned(cardsByKana.get(id))).length;
  return { previousSet, learned, total: previousSet.kanaIds.length };
}

export interface SetUnlockState {
  unlocked: Set<string>;
  /** Automatic unlocks not yet persisted; the caller stores them as SetUnlockRecords (manual: false). */
  newlyUnlocked: string[];
}

/**
 * Unlocked sets per script, in order. The first hiragana set is always
 * unlocked, the first katakana set once katakana is unlocked. A set unlocks
 * the next one when all its characters are learned. Persisted unlock records
 * (automatic or manual) stay unlocked even if a character later lapses.
 */
export function computeSetUnlocks(
  cardsByKana: ReadonlyMap<string, CardsByMode>,
  records: readonly SetUnlockRecord[],
  katakanaUnlocked: boolean,
): SetUnlockState {
  const unlocked = new Set(records.map((r) => r.setId));
  const newlyUnlocked: string[] = [];
  const unlock = (setId: string) => {
    if (unlocked.has(setId)) return;
    unlocked.add(setId);
    newlyUnlocked.push(setId);
  };

  const scripts: Script[] = katakanaUnlocked ? ['hiragana', 'katakana'] : ['hiragana'];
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

import { KANA_BY_ID } from '../../data/kana.ts';
import { SETS } from '../../data/sets.ts';
import { type CardsByMode, createUnlockedCardRecord, indexCardsByKana, modesToCreate } from '../../engine/cards.ts';
import { type SetStatus, computeSetUnlocks, isKatakanaUnlocked, setStatus } from '../../engine/mastery.ts';
import { isDue } from '../../engine/scheduler.ts';
import { availableNewSets, newSetsRemainingToday, partlyIntroducedSets } from '../../engine/session.ts';
import {
  countReviewsToday,
  getCards,
  getIntroduced,
  getSetUnlocks,
  getSettings,
  saveCards,
  unlockSets,
} from '../../db/repo.ts';
import type { KanaDb } from '../../db/schema.ts';
import type { CardRecord, IntroducedRecord, KanaSet, Mode, Settings } from '../../types.ts';

export interface SyncedState {
  settings: Settings;
  cards: CardRecord[];
  introduced: IntroducedRecord[];
  cardsByKana: Map<string, CardsByMode>;
  unlockedSetIds: Set<string>;
  katakanaUnlocked: boolean;
  reviewsToday: number;
}

/**
 * Loads the learner's state and persists what follows from it: cards for
 * modes that have unlocked (or were newly enabled) and automatic set unlocks.
 */
export async function syncDerivedState(db: KanaDb, now: Date, enabledModes: ReadonlySet<Mode>): Promise<SyncedState> {
  const [settings, storedCards, introduced, unlockRecords, reviewsToday] = await Promise.all([
    getSettings(db),
    getCards(db),
    getIntroduced(db),
    getSetUnlocks(db),
    countReviewsToday(db, now),
  ]);

  let cardsByKana = indexCardsByKana(storedCards);
  const created: CardRecord[] = [];
  for (const { kanaId } of introduced) {
    const kana = KANA_BY_ID.get(kanaId);
    if (!kana) continue;
    for (const mode of modesToCreate(kana, cardsByKana.get(kanaId) ?? {})) {
      if (enabledModes.has(mode)) created.push(createUnlockedCardRecord(kanaId, mode, now));
    }
  }
  if (created.length > 0) await saveCards(db, created, now);
  const cards = [...storedCards, ...created];
  cardsByKana = indexCardsByKana(cards);

  const katakanaUnlocked = isKatakanaUnlocked(cardsByKana, settings);
  const { unlocked, newlyUnlocked } = computeSetUnlocks(cardsByKana, unlockRecords, katakanaUnlocked);
  if (newlyUnlocked.length > 0) await unlockSets(db, newlyUnlocked, false, now);

  return { settings, cards, introduced, cardsByKana, unlockedSetIds: unlocked, katakanaUnlocked, reviewsToday };
}

export interface HomeState extends SyncedState {
  dueCount: number;
  /** Sets the learner can pick to start next; empty when today's new-set quota is used up. */
  availableSets: KanaSet[];
  newSetsLeftToday: number;
  /** Sets the next session will finish first. */
  partlySets: KanaSet[];
  setStatuses: Map<string, SetStatus>;
}

export async function loadHomeState(db: KanaDb, now: Date, enabledModes: ReadonlySet<Mode>): Promise<HomeState> {
  const s = await syncDerivedState(db, now, enabledModes);
  const due = s.cards.filter((c) => enabledModes.has(c.mode) && isDue(c.fsrs, now)).length;
  const dueCount = Math.min(due, Math.max(0, s.settings.maxReviewsPerDay - s.reviewsToday));
  const newSetsLeftToday = newSetsRemainingToday(s.introduced, s.settings, now);
  const introducedIds = new Set(s.introduced.map((r) => r.kanaId));
  const setStatuses = new Map(SETS.map((set) => [set.id, setStatus(set, s.unlockedSetIds, introducedIds, s.cardsByKana)]));
  return {
    ...s,
    dueCount,
    availableSets: newSetsLeftToday > 0 ? availableNewSets(s.introduced, s.unlockedSetIds) : [],
    newSetsLeftToday,
    partlySets: partlyIntroducedSets(s.introduced),
    setStatuses,
  };
}

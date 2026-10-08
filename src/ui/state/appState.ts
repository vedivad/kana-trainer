import { KANA_BY_ID } from '../../data/kana.ts';
import { SETS } from '../../data/sets.ts';
import { type CardsByMode, createUnlockedCardRecord, indexCardsByKana, modesToCreate } from '../../engine/cards.ts';
import { type SetStatus, computeSetUnlocks, isKatakanaUnlocked, setStatus } from '../../engine/mastery.ts';
import {
  availableNewSets,
  dueTestCount,
  nextDueAt,
  partlyIntroducedSets,
  setsStartedToday,
} from '../../engine/session.ts';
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
  /** Cards a test would contain now; while > 0, Learn and Practice wait. */
  dueCount: number;
  /** When the next card becomes due (for "next test in …"), or null with no cards. */
  nextDueAt: Date | null;
  /** Unlocked sets with nothing introduced yet: the choices for Learn. */
  availableSets: KanaSet[];
  /** A set left partly introduced; Learn finishes it first. */
  partlySets: KanaSet[];
  /** Sets started today, compared with the suggested pace (settings.newSetsPerDay). */
  setsStartedToday: number;
  setStatuses: Map<string, SetStatus>;
}

export async function loadHomeState(db: KanaDb, now: Date, enabledModes: ReadonlySet<Mode>): Promise<HomeState> {
  const s = await syncDerivedState(db, now, enabledModes);
  const introducedIds = new Set(s.introduced.map((r) => r.kanaId));
  return {
    ...s,
    dueCount: dueTestCount({ cards: s.cards, settings: s.settings, reviewsDoneToday: s.reviewsToday, enabledModes, now }),
    nextDueAt: nextDueAt(s.cards, enabledModes),
    availableSets: availableNewSets(s.introduced, s.unlockedSetIds),
    partlySets: partlyIntroducedSets(s.introduced),
    setsStartedToday: setsStartedToday(s.introduced, now),
    setStatuses: new Map(SETS.map((set) => [set.id, setStatus(set, s.unlockedSetIds, introducedIds, s.cardsByKana)])),
  };
}

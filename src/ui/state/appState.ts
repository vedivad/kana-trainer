import { KANA_BY_ID, kanaForScript } from '../../data/kana.ts';
import { setsForScript } from '../../data/sets.ts';
import { type CardsByMode, createUnlockedCardRecord, indexCardsByKana, modesToCreate } from '../../engine/cards.ts';
import {
  type SetReadiness,
  type SetStatus,
  computeSetUnlocks,
  isCharMastered,
  isKatakanaUnlocked,
  setReadiness,
  setStatus,
} from '../../engine/mastery.ts';
import { dueTestCount, nextDueAt, nextLearnSet, partlyIntroducedSets, setsStartedToday } from '../../engine/session.ts';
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
import type { CardRecord, IntroducedRecord, KanaSet, Mode, Script, Settings } from '../../types.ts';

export interface SyncedState {
  settings: Settings;
  cards: CardRecord[];
  introduced: IntroducedRecord[];
  cardsByKana: Map<string, CardsByMode>;
  unlockedSetIds: Set<string>;
  katakanaUnlocked: boolean;
  /** The active mode; katakana only once unlocked (by mastery or the manual switch). */
  script: Script;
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

  const script: Script = settings.activeScript === 'katakana' && katakanaUnlocked ? 'katakana' : 'hiragana';
  return { settings, cards, introduced, cardsByKana, unlockedSetIds: unlocked, katakanaUnlocked, script, reviewsToday };
}

export interface HomeState extends SyncedState {
  /** Cards of the active script a test would contain now; while > 0, Learn and Practice wait. */
  dueCount: number;
  /** The other script's due count, for the mode toggle's badge. */
  otherDueCount: number;
  /** When the active script's next card becomes due (for "next test in …"), or null with no cards. */
  nextDueAt: Date | null;
  /** The set Learn teaches next, or null when every set of the script has been started. */
  learnSet: KanaSet | null;
  /** The learn set was started in an earlier session and is being finished. */
  finishing: boolean;
  /** Advice when the learn set isn't unlocked yet (the previous set isn't learned). */
  readiness: SetReadiness | null;
  /** Sets of the active script started today, compared with the suggested pace (settings.newSetsPerDay). */
  setsStartedToday: number;
  /** Whether any character of the active script has been introduced (Practice needs one). */
  hasLearned: boolean;
  /** Basic hiragana mastered, for the katakana switch's advice. */
  baseHiraganaMastered: number;
  baseHiraganaTotal: number;
  setStatuses: Map<string, SetStatus>;
}

export async function loadHomeState(db: KanaDb, now: Date, enabledModes: ReadonlySet<Mode>): Promise<HomeState> {
  const s = await syncDerivedState(db, now, enabledModes);
  const other: Script = s.script === 'hiragana' ? 'katakana' : 'hiragana';
  const introducedIds = new Set(s.introduced.map((r) => r.kanaId));
  const due = (script: Script) =>
    dueTestCount({ cards: s.cards, settings: s.settings, reviewsDoneToday: s.reviewsToday, enabledModes, script, now });
  const learnSet = nextLearnSet(s.introduced, s.script);
  const baseHiragana = kanaForScript('hiragana').filter((k) => k.kind === 'base');
  return {
    ...s,
    dueCount: due(s.script),
    otherDueCount: due(other),
    nextDueAt: nextDueAt(s.cards, enabledModes, s.script),
    learnSet,
    finishing: learnSet !== null && partlyIntroducedSets(s.introduced, s.script).some((p) => p.id === learnSet.id),
    readiness: learnSet ? setReadiness(learnSet, s.unlockedSetIds, s.cardsByKana) : null,
    setsStartedToday: setsStartedToday(s.introduced, now, s.script),
    hasLearned: kanaForScript(s.script).some((k) => introducedIds.has(k.id)),
    baseHiraganaMastered: baseHiragana.filter((k) => isCharMastered(s.cardsByKana.get(k.id))).length,
    baseHiraganaTotal: baseHiragana.length,
    setStatuses: new Map(
      setsForScript(s.script).map((set) => [set.id, setStatus(set, s.unlockedSetIds, introducedIds, s.cardsByKana)]),
    ),
  };
}

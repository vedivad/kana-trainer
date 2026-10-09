import { KANA_BY_ID, getKana, kanaForScript } from '../../data/kana.ts';
import { setsForScript } from '../../data/sets.ts';
import { type CardsByMode, createUnlockedCardRecord, indexCardsByKana, modesToCreate } from '../../engine/cards.ts';
import {
  type SetStatus,
  charScore,
  computeSetUnlocks,
  isCharLearned,
  isCharMastered,
  isKatakanaUnlocked,
  setStatus,
} from '../../engine/mastery.ts';
import { LEARN } from '../../engine/config.ts';
import {
  type LearnAdvice,
  dueTestCount,
  learnAdvice,
  nextDueAt,
  nextLearnSet,
  partlyIntroducedSets,
  setsStartedToday,
} from '../../engine/session.ts';
import {
  countReviewsToday,
  getCards,
  getConfusionsSince,
  getIntroduced,
  getReviewLogsSince,
  getSetUnlocks,
  getSettings,
  saveCards,
  unlockSets,
} from '../../db/repo.ts';
import type { KanaDb } from '../../db/schema.ts';
import wordsJson from '../../data/words.json';
import { type DayActivity, activityByDay } from '../../engine/stats.ts';
import { eligibleWords } from '../../engine/words.ts';
import type { CardRecord, IntroducedRecord, Kana, KanaSet, Mode, Script, Settings, Word } from '../../types.ts';

export interface SyncedState {
  settings: Settings;
  cards: CardRecord[];
  introduced: IntroducedRecord[];
  cardsByKana: Map<string, CardsByMode>;
  unlockedSetIds: Set<string>;
  katakanaUnlocked: boolean;
  /** The active mode; katakana only once unlocked (by mastery or the manual switch). */
  script: Script;
  /** Modes that can be reviewed right now: listening needs audio switched on. */
  reviewModes: ReadonlySet<Mode>;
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
  // Listening cards are still created without audio, so they're ready when it's switched back on.
  const reviewModes = new Set([...enabledModes].filter((m) => m !== 'listening' || settings.audioEnabled));
  return {
    settings,
    cards,
    introduced,
    cardsByKana,
    unlockedSetIds: unlocked,
    katakanaUnlocked,
    script,
    reviewModes,
    reviewsToday,
  };
}

export interface HomeState extends SyncedState {
  /** Cards of the active script a test would contain now (Learn and Practice show a nudge while > 0). */
  dueCount: number;
  /** When the active script's next card becomes due (for "next test in …"), or null with no cards. */
  nextDueAt: Date | null;
  /** The set Learn teaches next, or null when every set of the script has been started. */
  learnSet: KanaSet | null;
  /** The learn set was started in an earlier session and is being finished. */
  finishing: boolean;
  /** At most one line of advice above the Learn button (never a barrier). */
  advice: LearnAdvice | null;
  /** Sets of the active script started today, compared with the suggested pace (settings.newSetsPerDay). */
  setsStartedToday: number;
  /** Whether any character of the active script has been introduced (Practice needs one). */
  hasLearned: boolean;
  /** Words of the active script made only of introduced characters (word practice). */
  wordCount: number;
  /** Basic hiragana mastered, for the katakana switch's advice. */
  baseHiraganaMastered: number;
  baseHiraganaTotal: number;
  setStatuses: Map<string, SetStatus>;
  /** Per set of the active script: characters introduced and learned, of how many. */
  setProgress: Map<string, { introduced: number; learned: number; total: number }>;
  /** The active script's reviews per day over the last 7 days (oldest first). */
  week: DayActivity[];
  /** The active script's characters learned and mastered (§5.4), of how many. */
  charCounts: { learned: number; mastered: number; total: number };
}

export async function loadHomeState(db: KanaDb, now: Date, enabledModes: ReadonlySet<Mode>): Promise<HomeState> {
  const s = await syncDerivedState(db, now, enabledModes);
  const since = new Date(now.getTime() - LEARN.slipWindowDays * 24 * 60 * 60 * 1000);
  const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const [reviewLogs, confusions, weekLogs] = await Promise.all([
    getReviewLogsSince(db, since),
    getConfusionsSince(db, since),
    getReviewLogsSince(db, weekStart),
  ]);
  const scriptKana = kanaForScript(s.script);
  const introducedIds = new Set(s.introduced.map((r) => r.kanaId));
  const learnSet = nextLearnSet(s.introduced, s.script);
  const baseHiragana = kanaForScript('hiragana').filter((k) => k.kind === 'base');
  return {
    ...s,
    dueCount: dueTestCount({
      cards: s.cards,
      settings: s.settings,
      reviewsDoneToday: s.reviewsToday,
      enabledModes: s.reviewModes,
      script: s.script,
      now,
    }),
    nextDueAt: nextDueAt(s.cards, s.reviewModes, s.script),
    learnSet,
    finishing: learnSet !== null && partlyIntroducedSets(s.introduced, s.script).some((p) => p.id === learnSet.id),
    advice: learnSet
      ? learnAdvice({
          learnSet,
          introduced: s.introduced,
          settings: s.settings,
          cardsByKana: s.cardsByKana,
          reviewLogs,
          confusions,
          now,
        })
      : null,
    setsStartedToday: setsStartedToday(s.introduced, now, s.script),
    hasLearned: kanaForScript(s.script).some((k) => introducedIds.has(k.id)),
    wordCount: eligibleWords(wordsJson as Word[], introducedIds, s.script).length,
    baseHiraganaMastered: baseHiragana.filter((k) => isCharMastered(s.cardsByKana.get(k.id))).length,
    baseHiraganaTotal: baseHiragana.length,
    setStatuses: new Map(
      setsForScript(s.script).map((set) => [set.id, setStatus(set, s.unlockedSetIds, introducedIds, s.cardsByKana)]),
    ),
    setProgress: new Map(
      setsForScript(s.script).map((set) => [
        set.id,
        {
          introduced: set.kanaIds.filter((id) => introducedIds.has(id)).length,
          learned: set.kanaIds.filter((id) => isCharLearned(s.cardsByKana.get(id))).length,
          total: set.kanaIds.length,
        },
      ]),
    ),
    week: activityByDay(
      weekLogs.filter((l) => KANA_BY_ID.get(l.cardId.split(':')[0]!)?.script === s.script),
      now,
      7,
    ),
    charCounts: {
      learned: scriptKana.filter((k) => isCharLearned(s.cardsByKana.get(k.id))).length,
      mastered: scriptKana.filter((k) => isCharMastered(s.cardsByKana.get(k.id))).length,
      total: scriptKana.length,
    },
  };
}

export interface CharacterEntry {
  kana: Kana;
  /** 0–100, or null if not introduced yet (§5.4). */
  score: number | null;
}

export interface CharactersState {
  script: Script;
  audio: { enabled: boolean };
  sets: { set: KanaSet; entries: CharacterEntry[] }[];
}

/** The character browser (§7.4): every set of the active script, each character with its score. */
export async function loadCharactersState(db: KanaDb, now: Date, enabledModes: ReadonlySet<Mode>): Promise<CharactersState> {
  const s = await syncDerivedState(db, now, enabledModes);
  const introducedIds = new Set(s.introduced.map((r) => r.kanaId));
  return {
    script: s.script,
    audio: { enabled: s.settings.audioEnabled },
    sets: setsForScript(s.script).map((set) => ({
      set,
      entries: set.kanaIds.map((id) => ({ kana: getKana(id), score: charScore(introducedIds.has(id), s.cardsByKana.get(id), now) })),
    })),
  };
}

export interface ScriptState {
  script: Script;
  katakanaUnlocked: boolean;
  /** Basic hiragana mastered, for the katakana switch's advice. */
  baseHiraganaMastered: number;
  baseHiraganaTotal: number;
}

/** What the script toggle needs (the tab shell's header). */
export async function loadScriptState(db: KanaDb, now: Date, enabledModes: ReadonlySet<Mode>): Promise<ScriptState> {
  const s = await syncDerivedState(db, now, enabledModes);
  const baseHiragana = kanaForScript('hiragana').filter((k) => k.kind === 'base');
  return {
    script: s.script,
    katakanaUnlocked: s.katakanaUnlocked,
    baseHiraganaMastered: baseHiragana.filter((k) => isCharMastered(s.cardsByKana.get(k.id))).length,
    baseHiraganaTotal: baseHiragana.length,
  };
}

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
  type ConfusionPair,
  type DayTrend,
  type ModeAccuracy,
  type Progress,
  accuracyByMode,
  activityTrend,
  logsForScript,
  progressOf,
  topConfusionPairs,
} from '../../engine/stats.ts';
import {
  countReviewsToday,
  getCards,
  getConfusions,
  getConfusionsSince,
  getGameRuns,
  getIntroduced,
  getReviewLogs,
  getReviewLogsSince,
  getSetUnlocks,
  getSettings,
  saveCards,
  unlockSets,
} from '../../db/repo.ts';
import type { KanaDb } from '../../db/schema.ts';
import sentencesJson from '../../data/sentences.json';
import wordsJson from '../../data/words.json';
import { eligibleSentences } from '../../engine/sentences.ts';
import { eligibleWords } from '../../engine/words.ts';
import { STATS } from '../config.ts';
import { QUESTION_TYPES } from '../labels.ts';
import type { CardRecord, IntroducedRecord, Kana, KanaSet, Mode, Script, Sentence, Settings, Word } from '../../types.ts';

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
  /** Due cards of the active script held back by the daily review cap; they wait for tomorrow. */
  heldBackCount: number;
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
  /** Sentences of the active mode made only of introduced characters (reading). */
  sentenceCount: number;
  /** Best falling-kana score in the active script, or null before the first game. */
  bestGameScore: number | null;
  /** Basic hiragana mastered, for the katakana switch's advice. */
  baseHiraganaMastered: number;
  baseHiraganaTotal: number;
  setStatuses: Map<string, SetStatus>;
  /** Per set of the active script: characters introduced and learned, of how many. */
  setProgress: Map<string, { introduced: number; learned: number; total: number }>;
}

export async function loadHomeState(db: KanaDb, now: Date, enabledModes: ReadonlySet<Mode>): Promise<HomeState> {
  const s = await syncDerivedState(db, now, enabledModes);
  const since = new Date(now.getTime() - LEARN.slipWindowDays * 24 * 60 * 60 * 1000);
  const [reviewLogs, confusions, gameRuns] = await Promise.all([
    getReviewLogsSince(db, since),
    getConfusionsSince(db, since),
    getGameRuns(db),
  ]);
  const scores = gameRuns.filter((r) => r.script === s.script).map((r) => r.score);
  const introducedIds = new Set(s.introduced.map((r) => r.kanaId));
  const learnSet = nextLearnSet(s.introduced, s.script);
  const baseHiragana = kanaForScript('hiragana').filter((k) => k.kind === 'base');
  const testInput = {
    cards: s.cards,
    settings: s.settings,
    reviewsDoneToday: s.reviewsToday,
    enabledModes: s.reviewModes,
    script: s.script,
    now,
  };
  const dueCount = dueTestCount(testInput);
  return {
    ...s,
    dueCount,
    heldBackCount: dueTestCount({ ...testInput, settings: { maxReviewsPerDay: Infinity } }) - dueCount,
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
    sentenceCount: eligibleSentences(sentencesJson as Sentence[], introducedIds, s.script).length,
    bestGameScore: scores.length > 0 ? Math.max(...scores) : null,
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
  return { script: s.script, audio: { enabled: s.settings.audioEnabled }, sets: scoredSets(s, now) };
}

function scoredSets(s: SyncedState, now: Date): CharactersState['sets'] {
  const introducedIds = new Set(s.introduced.map((r) => r.kanaId));
  return setsForScript(s.script).map((set) => ({
    set,
    entries: set.kanaIds.map((id) => ({ kana: getKana(id), score: charScore(introducedIds.has(id), s.cardsByKana.get(id), now) })),
  }));
}

export interface StatsState {
  script: Script;
  /** Characters of the active script introduced, learned and mastered. */
  progress: Progress;
  /** The heatmap: every set of the active script, each character with its score. */
  sets: CharactersState['sets'];
  /** The last STATS.days days: reviews, correct answers and the rolling accuracy. */
  days: DayTrend[];
  /** All-time accuracy per question type, in the order of the Practice toggles. */
  modes: ModeAccuracy[];
  /** The most frequent mix-ups (confusion records of tests, lessons and practice). */
  pairs: ConfusionPair[];
}

/** Stats (§7.5), all for the active script. */
export async function loadStatsState(db: KanaDb, now: Date, enabledModes: ReadonlySet<Mode>): Promise<StatsState> {
  const s = await syncDerivedState(db, now, enabledModes);
  const [allLogs, confusions] = await Promise.all([getReviewLogs(db), getConfusions(db)]);
  const logs = logsForScript(allLogs, s.script);
  const introducedIds = new Set(s.introduced.map((r) => r.kanaId));
  return {
    script: s.script,
    progress: progressOf(
      kanaForScript(s.script).map((k) => k.id),
      introducedIds,
      s.cardsByKana,
    ),
    sets: scoredSets(s, now),
    days: activityTrend(logs, now, STATS.days, STATS.accuracyWindowDays),
    modes: accuracyByMode(
      logs,
      QUESTION_TYPES.map((t) => t.mode),
    ),
    pairs: topConfusionPairs(confusions, s.script, STATS.topPairs),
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

export interface SettingsState {
  settings: Settings;
  /** Katakana unlocked by mastering the basic hiragana (the early-unlock switch is moot then). */
  katakanaByMastery: boolean;
}

export async function loadSettingsState(db: KanaDb, now: Date, enabledModes: ReadonlySet<Mode>): Promise<SettingsState> {
  const s = await syncDerivedState(db, now, enabledModes);
  return {
    settings: s.settings,
    katakanaByMastery: isKatakanaUnlocked(s.cardsByKana, { ...s.settings, katakanaUnlockedManually: false }),
  };
}

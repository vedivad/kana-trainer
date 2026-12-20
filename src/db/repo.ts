import { DEFAULT_SETTINGS } from '../engine/config.ts';
import { RATING } from '../engine/scheduler.ts';
import { startOfLocalDay } from '../engine/time.ts';
import type {
  CardRecord,
  ConfusionRecord,
  GrammarProgressRecord,
  GameRunRecord,
  IntroducedRecord,
  Rating,
  ReviewLogRecord,
  SentenceAttemptRecord,
  TimeAttemptRecord,
  VerbAttemptRecord,
  AdjectiveAttemptRecord,
  ParticleAttemptRecord,
  VocabCardRecord,
  VocabMissRecord,
  VocabReviewRecord,
  NumberAttemptRecord,
  DateAttemptRecord,
  CounterAttemptRecord,
  SetUnlockRecord,
  Settings,
  WordAttemptRecord,
} from '../types.ts';
import { type KanaDb, SETTINGS_ID, type SettingsRecord, type TableName, TABLE_NAMES } from './schema.ts';
import { removeForSync } from './tombstones.ts';

// The only module (with exportImport.ts) that touches IndexedDB. Every write
// stamps updatedAt with the caller's `now`; reads skip soft-deleted records.

const iso = (d: Date) => d.toISOString();

function stamp<T extends object>(record: T, now: Date): T & { updatedAt: string } {
  return { ...record, updatedAt: iso(now) };
}

const live = <T extends { deletedAt?: string }>(records: T[]) => records.filter((r) => !r.deletedAt);

// ---- Settings ----

/** Stored settings over the defaults, so fields added later get their default. */
export async function getSettings(db: KanaDb): Promise<Settings> {
  const stored = await db.settings.get(SETTINGS_ID);
  if (!stored) return { ...DEFAULT_SETTINGS };
  // katakanaUnlockedManually: katakana was locked at first, with a switch to unlock it early.
  const { id: _id, updatedAt: _u, deletedAt: _d, katakanaUnlockedManually: _k, ...settings } = stored as SettingsRecord & { katakanaUnlockedManually?: boolean };
  return { ...DEFAULT_SETTINGS, ...settings };
}

export async function saveSettings(db: KanaDb, patch: Partial<Settings>, now: Date): Promise<Settings> {
  return db.transaction('rw', db.settings, async () => {
    const settings = { ...(await getSettings(db)), ...patch };
    const record: SettingsRecord = stamp({ ...settings, id: SETTINGS_ID }, now);
    await db.settings.put(record);
    return settings;
  });
}

// ---- Cards and introductions ----

export async function getCards(db: KanaDb): Promise<CardRecord[]> {
  return live(await db.cards.toArray());
}

/** Inserts or replaces cards (new cards from mode unlocks, or updated FSRS state). */
export async function saveCards(db: KanaDb, cards: readonly CardRecord[], now: Date): Promise<void> {
  await db.cards.bulkPut(cards.map((c) => stamp(c, now)));
}

export async function getIntroduced(db: KanaDb): Promise<IntroducedRecord[]> {
  return live(await db.introduced.toArray());
}

/** Marks a character introduced and creates its initial cards, atomically. */
export async function introduceKana(db: KanaDb, kanaId: string, cards: readonly CardRecord[], now: Date): Promise<void> {
  await db.transaction('rw', db.introduced, db.cards, async () => {
    await db.introduced.put(stamp({ kanaId, at: iso(now) }, now));
    await saveCards(db, cards, now);
  });
}

export interface PlacementInput {
  kanaId: string;
  /** The kana → romaji card as the typed answer left it. */
  recognition: CardRecord;
  /** The character's other cards, with their first due dates. */
  others: readonly CardRecord[];
  /** The typed answer, when it was given and how long it took. */
  answer: string;
  responseMs: number;
  at: Date;
}

/**
 * Saves a placement check atomically: every character typed right is
 * introduced (marked `placed`) with its cards and the review that started its
 * kana → romaji card, and the characters' sets are opened (as manual unlocks).
 */
export async function recordPlacement(db: KanaDb, placements: readonly PlacementInput[], setIds: readonly string[], now: Date): Promise<void> {
  await db.transaction('rw', db.introduced, db.cards, db.reviewLogs, db.setUnlocks, async () => {
    await db.introduced.bulkPut(placements.map((p) => stamp({ kanaId: p.kanaId, at: iso(p.at), placed: true }, now)));
    await saveCards(
      db,
      placements.flatMap((p) => [p.recognition, ...p.others]),
      now,
    );
    await db.reviewLogs.bulkAdd(
      placements.map(
        (p): ReviewLogRecord =>
          stamp({ id: crypto.randomUUID(), cardId: p.recognition.id, rating: RATING.Easy, correct: true, responseMs: p.responseMs, answer: p.answer, reviewedAt: iso(p.at) }, now),
      ),
    );
    await unlockSets(db, setIds, true, now);
  });
}

// ---- Set unlocks ----

export async function getSetUnlocks(db: KanaDb): Promise<SetUnlockRecord[]> {
  return live(await db.setUnlocks.toArray());
}

/** Records set unlocks. Sets already unlocked keep their original record. */
export async function unlockSets(db: KanaDb, setIds: readonly string[], manual: boolean, now: Date): Promise<void> {
  await db.transaction('rw', db.setUnlocks, async () => {
    const existing = await db.setUnlocks.bulkGet([...setIds]);
    const fresh = setIds.filter((_, i) => !existing[i] || existing[i]!.deletedAt);
    await db.setUnlocks.bulkPut(fresh.map((setId) => stamp({ setId, at: iso(now), manual }, now)));
  });
}

// ---- Reviews and confusions ----

export interface ReviewInput {
  /** The card with its FSRS state already updated by the scheduler. */
  card: CardRecord;
  rating: Rating;
  correct: boolean;
  responseMs: number;
  answer: string;
  /** For a wrong multiple-choice answer: the kana whose option was chosen. */
  chosenKanaId?: string;
}

/** Saves a review atomically: the updated card, its log, and a confusion for a wrong MC answer. */
export async function recordReview(db: KanaDb, input: ReviewInput, now: Date): Promise<ReviewLogRecord> {
  const { card, rating, correct, responseMs, answer, chosenKanaId } = input;
  const log: ReviewLogRecord = stamp(
    { id: crypto.randomUUID(), cardId: card.id, rating, correct, responseMs, answer, reviewedAt: iso(now) },
    now,
  );
  await db.transaction('rw', db.cards, db.reviewLogs, db.confusions, async () => {
    await db.cards.put(stamp(card, now));
    await db.reviewLogs.add(log);
    if (chosenKanaId !== undefined && !correct) {
      await addConfusion(db, { targetKanaId: card.kanaId, chosenKanaId, mode: card.mode }, now);
    }
  });
  return log;
}

/** Logs a wrong multiple-choice pick (also used by practice, which doesn't touch scheduling). */
export async function addConfusion(
  db: KanaDb,
  confusion: Pick<ConfusionRecord, 'targetKanaId' | 'chosenKanaId' | 'mode'>,
  now: Date,
): Promise<ConfusionRecord> {
  const record: ConfusionRecord = stamp({ id: crypto.randomUUID(), ...confusion, at: iso(now) }, now);
  await db.confusions.add(record);
  return record;
}

export async function getReviewLogs(db: KanaDb): Promise<ReviewLogRecord[]> {
  return live(await db.reviewLogs.toArray());
}

/** Reviews logged on `now`'s local calendar day (for the daily review cap). */
export async function countReviewsToday(db: KanaDb, now: Date): Promise<number> {
  const start = startOfLocalDay(now);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
  return db.reviewLogs
    .where('reviewedAt')
    .between(iso(start), iso(end), true, false)
    .filter((r) => !r.deletedAt)
    .count();
}

export async function getConfusions(db: KanaDb): Promise<ConfusionRecord[]> {
  return live(await db.confusions.toArray());
}

/** Review logs from `since` on (indexed, so Home doesn't load the whole history). */
export async function getReviewLogsSince(db: KanaDb, since: Date): Promise<ReviewLogRecord[]> {
  return live(await db.reviewLogs.where('reviewedAt').aboveOrEqual(iso(since)).toArray());
}

/** Confusions from `since` on. */
export async function getConfusionsSince(db: KanaDb, since: Date): Promise<ConfusionRecord[]> {
  return live(await db.confusions.where('at').aboveOrEqual(iso(since)).toArray());
}

// ---- Word practice ----

export async function addWordAttempt(
  db: KanaDb,
  attempt: Pick<WordAttemptRecord, 'wordId' | 'correct' | 'answer'>,
  now: Date,
): Promise<WordAttemptRecord> {
  const record: WordAttemptRecord = stamp({ id: crypto.randomUUID(), ...attempt, at: iso(now) }, now);
  await db.wordAttempts.add(record);
  return record;
}

export async function getWordAttempts(db: KanaDb): Promise<WordAttemptRecord[]> {
  return live(await db.wordAttempts.toArray());
}

// ---- Sentence reading ----

export async function addSentenceAttempt(
  db: KanaDb,
  attempt: Pick<SentenceAttemptRecord, 'sentenceId' | 'mode' | 'correct' | 'answer'>,
  now: Date,
): Promise<SentenceAttemptRecord> {
  const record: SentenceAttemptRecord = stamp({ id: crypto.randomUUID(), ...attempt, at: iso(now) }, now);
  await db.sentenceAttempts.add(record);
  return record;
}

export async function getSentenceAttempts(db: KanaDb): Promise<SentenceAttemptRecord[]> {
  return live(await db.sentenceAttempts.toArray());
}

// ---- Falling-kana game ----

export async function addGameRun(db: KanaDb, run: Omit<GameRunRecord, 'id' | 'at' | 'updatedAt' | 'deletedAt'>, now: Date): Promise<GameRunRecord> {
  const record: GameRunRecord = stamp({ id: crypto.randomUUID(), ...run, at: iso(now) }, now);
  await db.gameRuns.add(record);
  return record;
}

export async function getGameRuns(db: KanaDb): Promise<GameRunRecord[]> {
  return live(await db.gameRuns.toArray());
}

// ---- Telling the time ----

export async function addTimeAttempt(
  db: KanaDb,
  attempt: Omit<TimeAttemptRecord, 'id' | 'at' | 'updatedAt' | 'deletedAt'>,
  now: Date,
): Promise<TimeAttemptRecord> {
  const record: TimeAttemptRecord = stamp({ id: crypto.randomUUID(), ...attempt, at: iso(now) }, now);
  await db.timeAttempts.add(record);
  return record;
}

export async function getTimeAttempts(db: KanaDb): Promise<TimeAttemptRecord[]> {
  return live(await db.timeAttempts.toArray());
}

// ---- Counting ----

export async function addNumberAttempt(
  db: KanaDb,
  attempt: Omit<NumberAttemptRecord, 'id' | 'at' | 'updatedAt' | 'deletedAt'>,
  now: Date,
): Promise<NumberAttemptRecord> {
  const record: NumberAttemptRecord = stamp({ id: crypto.randomUUID(), ...attempt, at: iso(now) }, now);
  await db.numberAttempts.add(record);
  return record;
}

export async function getNumberAttempts(db: KanaDb): Promise<NumberAttemptRecord[]> {
  return live(await db.numberAttempts.toArray());
}

// ---- Dates ----

export async function addDateAttempt(
  db: KanaDb,
  attempt: Omit<DateAttemptRecord, 'id' | 'at' | 'updatedAt' | 'deletedAt'>,
  now: Date,
): Promise<DateAttemptRecord> {
  const record: DateAttemptRecord = stamp({ id: crypto.randomUUID(), ...attempt, at: iso(now) }, now);
  await db.dateAttempts.add(record);
  return record;
}

export async function getDateAttempts(db: KanaDb): Promise<DateAttemptRecord[]> {
  return live(await db.dateAttempts.toArray());
}

// ---- Counters ----

export async function addCounterAttempt(
  db: KanaDb,
  attempt: Omit<CounterAttemptRecord, 'id' | 'at' | 'updatedAt' | 'deletedAt'>,
  now: Date,
): Promise<CounterAttemptRecord> {
  const record: CounterAttemptRecord = stamp({ id: crypto.randomUUID(), ...attempt, at: iso(now) }, now);
  await db.counterAttempts.add(record);
  return record;
}

export async function getCounterAttempts(db: KanaDb): Promise<CounterAttemptRecord[]> {
  return live(await db.counterAttempts.toArray());
}

// ---- Verb forms ----

export async function addVerbAttempt(db: KanaDb, attempt: Omit<VerbAttemptRecord, 'id' | 'at' | 'updatedAt' | 'deletedAt'>, now: Date): Promise<VerbAttemptRecord> {
  const record: VerbAttemptRecord = stamp({ id: crypto.randomUUID(), ...attempt, at: iso(now) }, now);
  await db.verbAttempts.add(record);
  return record;
}

export async function getVerbAttempts(db: KanaDb): Promise<VerbAttemptRecord[]> {
  return live(await db.verbAttempts.toArray());
}

// ---- Soft delete ----

/** Soft-deletes a record so the deletion can sync later. */
export async function softDelete(db: KanaDb, table: TableName, key: string, now: Date): Promise<void> {
  await db.table(table).update(key, { deletedAt: iso(now), updatedAt: iso(now) });
}

// ---- Reset ----

/**
 * Deletes all progress (cards, reviews, confusions, introductions, unlocks,
 * word, sentence, time, number, date, counter and verb attempts, games, vocabulary) and keeps the settings. A deliberate fresh start, so the
 * records are removed rather than soft-deleted. With sync on (`syncAt`)
 * each leaves a tombstone, so the other devices remove it too.
 */
export async function resetProgress(db: KanaDb, syncAt?: Date): Promise<void> {
  const names = TABLE_NAMES.filter((t) => t !== 'settings');
  await db.transaction('rw', [...names.map((t) => db.table(t)), db.syncTombstones], async () => {
    for (const name of names) {
      if (syncAt) await removeForSync(db, name, syncAt);
      await db.table(name).clear();
    }
  });
}

export async function addAdjectiveAttempt(db: KanaDb, attempt: Omit<AdjectiveAttemptRecord, 'id' | 'at' | 'updatedAt' | 'deletedAt'>, now: Date): Promise<AdjectiveAttemptRecord> {
  const record: AdjectiveAttemptRecord = stamp({ id: crypto.randomUUID(), ...attempt, at: iso(now) }, now);
  await db.adjectiveAttempts.add(record);
  return record;
}

export async function getAdjectiveAttempts(db: KanaDb): Promise<AdjectiveAttemptRecord[]> {
  return live(await db.adjectiveAttempts.toArray());
}

export async function addParticleAttempt(db: KanaDb, attempt: Omit<ParticleAttemptRecord, 'id' | 'at' | 'updatedAt' | 'deletedAt'>, now: Date): Promise<ParticleAttemptRecord> {
  const record: ParticleAttemptRecord = stamp({ id: crypto.randomUUID(), ...attempt, at: iso(now) }, now);
  await db.particleAttempts.add(record);
  return record;
}

export async function getParticleAttempts(db: KanaDb): Promise<ParticleAttemptRecord[]> {
  return live(await db.particleAttempts.toArray());
}

// ---- Vocabulary ----

export async function getVocabCards(db: KanaDb): Promise<VocabCardRecord[]> {
  return live(await db.vocabCards.toArray());
}

/** Creates or updates vocabulary cards (a word's two cards when it is learned, one card after a review). */
export async function saveVocabCards(db: KanaDb, cards: readonly Omit<VocabCardRecord, 'updatedAt' | 'deletedAt'>[], now: Date): Promise<void> {
  await db.vocabCards.bulkPut(cards.map((c) => stamp(c, now)));
}

export async function addVocabReview(db: KanaDb, review: Omit<VocabReviewRecord, 'id' | 'reviewedAt' | 'updatedAt' | 'deletedAt'>, now: Date): Promise<VocabReviewRecord> {
  const record: VocabReviewRecord = stamp({ id: crypto.randomUUID(), ...review, reviewedAt: iso(now) }, now);
  await db.vocabReviews.add(record);
  return record;
}

export async function getVocabReviews(db: KanaDb): Promise<VocabReviewRecord[]> {
  return live(await db.vocabReviews.toArray());
}

/** A word missed in practice: the only thing practice stores. */
export async function addVocabMiss(db: KanaDb, miss: Pick<VocabMissRecord, 'wordId' | 'form' | 'answer'>, now: Date): Promise<VocabMissRecord> {
  const record: VocabMissRecord = stamp({ id: crypto.randomUUID(), ...miss, at: iso(now) }, now);
  await db.vocabMisses.add(record);
  return record;
}

export async function getVocabMisses(db: KanaDb): Promise<VocabMissRecord[]> {
  return live(await db.vocabMisses.toArray());
}

/** The word was answered right in a later practice round: its practice misses no longer count (soft-deleted). */
export async function clearVocabMisses(db: KanaDb, wordId: string, now: Date): Promise<void> {
  await db.vocabMisses
    .where('wordId')
    .equals(wordId)
    .filter((m) => !m.deletedAt)
    .modify({ deletedAt: iso(now), updatedAt: iso(now) });
}

/** Every grammar point's stored progress. */
export async function getGrammarProgress(db: KanaDb): Promise<GrammarProgressRecord[]> {
  return live(await db.grammarProgress.toArray());
}

/**
 * Changes a grammar point's progress, keeping what isn't changed. `triedWell`
 * is only ever added: a good go at the guided questions stays good.
 */
export async function updateGrammarProgress(
  db: KanaDb,
  pointId: string,
  change: Partial<Pick<GrammarProgressRecord, 'read' | 'tried' | 'triedWell' | 'place'>>,
  now: Date,
): Promise<void> {
  await db.transaction('rw', db.grammarProgress, async () => {
    const was = await db.grammarProgress.get(pointId);
    const base = was && !was.deletedAt ? { read: was.read, tried: was.tried, triedWell: was.triedWell, place: was.place } : { read: false, tried: false, triedWell: false, place: null };
    await db.grammarProgress.put(stamp({ pointId, ...base, ...change, triedWell: base.triedWell || (change.triedWell ?? false) }, now));
  });
}

import { Dexie, type EntityTable } from 'dexie';
import type {
  CardRecord,
  ConfusionRecord,
  CounterAttemptRecord,
  DateAttemptRecord,
  GameRunRecord,
  IntroducedRecord,
  NumberAttemptRecord,
  ReviewLogRecord,
  SentenceAttemptRecord,
  SetUnlockRecord,
  Settings,
  TimeAttemptRecord,
  VerbAttemptRecord,
  AdjectiveAttemptRecord,
  ParticleAttemptRecord,
  VocabCardRecord,
  VocabMissRecord,
  GrammarProgressRecord,
  VocabReviewRecord,
  WordAttemptRecord,
} from '../types.ts';

export const SETTINGS_ID = 'settings';

/** Settings are stored as a single row. */
export interface SettingsRecord extends Settings {
  id: typeof SETTINGS_ID;
  updatedAt: string;
  deletedAt?: string;
}

export type KanaDb = Dexie & {
  cards: EntityTable<CardRecord, 'id'>;
  reviewLogs: EntityTable<ReviewLogRecord, 'id'>;
  confusions: EntityTable<ConfusionRecord, 'id'>;
  introduced: EntityTable<IntroducedRecord, 'kanaId'>;
  setUnlocks: EntityTable<SetUnlockRecord, 'setId'>;
  wordAttempts: EntityTable<WordAttemptRecord, 'id'>;
  sentenceAttempts: EntityTable<SentenceAttemptRecord, 'id'>;
  gameRuns: EntityTable<GameRunRecord, 'id'>;
  timeAttempts: EntityTable<TimeAttemptRecord, 'id'>;
  numberAttempts: EntityTable<NumberAttemptRecord, 'id'>;
  dateAttempts: EntityTable<DateAttemptRecord, 'id'>;
  counterAttempts: EntityTable<CounterAttemptRecord, 'id'>;
  verbAttempts: EntityTable<VerbAttemptRecord, 'id'>;
  adjectiveAttempts: EntityTable<AdjectiveAttemptRecord, 'id'>;
  particleAttempts: EntityTable<ParticleAttemptRecord, 'id'>;
  vocabCards: EntityTable<VocabCardRecord, 'id'>;
  vocabReviews: EntityTable<VocabReviewRecord, 'id'>;
  vocabMisses: EntityTable<VocabMissRecord, 'id'>;
  grammarProgress: EntityTable<GrammarProgressRecord, 'pointId'>;
  settings: EntityTable<SettingsRecord, 'id'>;
  syncTombstones: EntityTable<SyncTombstoneRecord, 'key'>;
};

export const TABLE_NAMES = [
  'cards',
  'reviewLogs',
  'confusions',
  'introduced',
  'setUnlocks',
  'wordAttempts',
  'sentenceAttempts',
  'gameRuns',
  'timeAttempts',
  'numberAttempts',
  'dateAttempts',
  'counterAttempts',
  'verbAttempts',
  'adjectiveAttempts',
  'particleAttempts',
  'vocabCards',
  'vocabReviews',
  'vocabMisses',
  'grammarProgress',
  'settings',
] as const;

export type TableName = (typeof TABLE_NAMES)[number];

/** Each table's primary key: what identifies a record, in export files and in sync. */
export const PRIMARY_KEYS: Record<TableName, string> = {
  cards: 'id',
  reviewLogs: 'id',
  confusions: 'id',
  introduced: 'kanaId',
  setUnlocks: 'setId',
  wordAttempts: 'id',
  sentenceAttempts: 'id',
  gameRuns: 'id',
  timeAttempts: 'id',
  numberAttempts: 'id',
  dateAttempts: 'id',
  counterAttempts: 'id',
  verbAttempts: 'id',
  adjectiveAttempts: 'id',
  particleAttempts: 'id',
  vocabCards: 'id',
  vocabReviews: 'id',
  vocabMisses: 'id',
  grammarProgress: 'pointId',
  settings: 'id',
};

/**
 * A record removed for good (by Reset or Import) while sync is on, kept so
 * the other devices remove it too. Not a table of progress: not exported,
 * not reset, never synced as itself.
 */
export interface SyncTombstoneRecord {
  /** `${table}/${id}` */
  key: string;
  table: TableName;
  id: string;
  updatedAt: string;
}

/** Opens (creating if needed) the app database. Tests pass a unique name per test. */
export function openDb(name = 'kana-trainer'): KanaDb {
  const db = new Dexie(name) as KanaDb;
  db.version(1).stores({
    cards: 'id, kanaId, updatedAt',
    reviewLogs: 'id, cardId, reviewedAt, updatedAt',
    confusions: 'id, targetKanaId, chosenKanaId, at, updatedAt',
    introduced: 'kanaId, at, updatedAt',
    setUnlocks: 'setId, updatedAt',
    wordAttempts: 'id, wordId, at, updatedAt',
    settings: 'id',
  });
  // Phase 10: sentence reading.
  db.version(2).stores({ sentenceAttempts: 'id, sentenceId, at, updatedAt' });
  // Falling-kana game.
  db.version(3).stores({ gameRuns: 'id, at, updatedAt' });
  // Telling the time.
  db.version(4).stores({ timeAttempts: 'id, at, updatedAt' });
  // Counting.
  db.version(5).stores({ numberAttempts: 'id, at, updatedAt' });
  // Dates.
  db.version(6).stores({ dateAttempts: 'id, at, updatedAt' });
  // Counters.
  db.version(7).stores({ counterAttempts: 'id, at, updatedAt' });
  // Verb forms.
  db.version(8).stores({ verbAttempts: 'id, at, updatedAt' });
  // Adjective forms.
  db.version(9).stores({ adjectiveAttempts: 'id, at, updatedAt' });
  // Particles.
  db.version(10).stores({ particleAttempts: 'id, at, updatedAt' });
  // Vocabulary.
  db.version(11).stores({ vocabCards: 'id, wordId, updatedAt', vocabReviews: 'id, reviewedAt, updatedAt' });
  // Words missed in vocabulary practice.
  db.version(12).stores({ vocabMisses: 'id, wordId, at, updatedAt' });
  // Sync: records removed for good, for the other devices.
  db.version(13).stores({ syncTombstones: 'key, updatedAt' });
  // The grammar course: lessons read and where they were left (in localStorage before).
  db.version(14).stores({ grammarProgress: 'pointId, updatedAt' });

  // Safety net for the "updatedAt on every write" rule: repo functions stamp
  // records with their `now`; any write that doesn't still gets a fresh one.
  for (const name of TABLE_NAMES) {
    const table = db.table(name);
    table.hook('creating', (_key, obj: { updatedAt?: string }) => {
      if (!obj.updatedAt) obj.updatedAt = new Date().toISOString();
    });
    table.hook('updating', (mods: object) =>
      'updatedAt' in mods ? undefined : { updatedAt: new Date().toISOString() },
    );
  }
  return db;
}

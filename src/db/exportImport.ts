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
  TimeAttemptRecord,
  VerbAttemptRecord,
  AdjectiveAttemptRecord,
  ParticleAttemptRecord,
  VocabCardRecord,
  VocabMissRecord,
  GrammarProgressRecord,
  VocabReviewRecord,
  SetUnlockRecord,
  WordAttemptRecord,
} from '../types.ts';
import { type KanaDb, PRIMARY_KEYS, type SettingsRecord, TABLE_NAMES, type TableName } from './schema.ts';
import { removeForSync } from './tombstones.ts';

export const EXPORT_FORMAT = 'kana-trainer-export';
export const EXPORT_VERSION = 1;

export interface ExportTables {
  cards: CardRecord[];
  reviewLogs: ReviewLogRecord[];
  confusions: ConfusionRecord[];
  introduced: IntroducedRecord[];
  setUnlocks: SetUnlockRecord[];
  wordAttempts: WordAttemptRecord[];
  sentenceAttempts: SentenceAttemptRecord[];
  gameRuns: GameRunRecord[];
  timeAttempts: TimeAttemptRecord[];
  numberAttempts: NumberAttemptRecord[];
  dateAttempts: DateAttemptRecord[];
  counterAttempts: CounterAttemptRecord[];
  verbAttempts: VerbAttemptRecord[];
  adjectiveAttempts: AdjectiveAttemptRecord[];
  particleAttempts: ParticleAttemptRecord[];
  vocabCards: VocabCardRecord[];
  vocabReviews: VocabReviewRecord[];
  vocabMisses: VocabMissRecord[];
  grammarProgress: GrammarProgressRecord[];
  settings: SettingsRecord[];
}

export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  version: typeof EXPORT_VERSION;
  exportedAt: string;
  /** Every record of every table, soft-deleted ones included. */
  tables: ExportTables;
}


const CARD_STATES = new Set(['New', 'Learning', 'Review', 'Relearning']);

/** Tables added after the first export format: files made before them simply have none. */
const ADDED_LATER: ReadonlySet<TableName> = new Set(['sentenceAttempts', 'gameRuns', 'timeAttempts', 'numberAttempts', 'dateAttempts', 'counterAttempts', 'verbAttempts', 'adjectiveAttempts', 'particleAttempts', 'vocabCards', 'vocabReviews', 'vocabMisses', 'grammarProgress']);

export class ImportError extends Error {
  override name = 'ImportError';
}

export async function exportAll(db: KanaDb, now: Date): Promise<ExportFile> {
  return db.transaction('r', TABLE_NAMES.map((t) => db.table(t)), async () => {
    const entries = await Promise.all(TABLE_NAMES.map(async (t) => [t, await db.table(t).toArray()] as const));
    return {
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: now.toISOString(),
      tables: Object.fromEntries(entries) as unknown as ExportTables,
    };
  });
}

export function exportToJson(file: ExportFile): string {
  return JSON.stringify(file);
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Parses and validates an export file. Throws ImportError with a readable message. */
export function parseExport(json: string): ExportFile {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new ImportError('The file is not valid JSON.');
  }
  if (!isObject(data) || data.format !== EXPORT_FORMAT) {
    throw new ImportError('This is not a Kana Trainer export file.');
  }
  if (typeof data.version !== 'number' || data.version > EXPORT_VERSION) {
    throw new ImportError('This export was made by a newer version of the app.');
  }
  if (!isObject(data.tables)) throw new ImportError('The export has no tables.');

  for (const table of TABLE_NAMES) {
    if (data.tables[table] === undefined && ADDED_LATER.has(table)) data.tables[table] = [];
    const records = data.tables[table];
    if (!Array.isArray(records)) throw new ImportError(`The export is missing the "${table}" table.`);
    records.forEach((r: unknown, i) => {
      const where = `${table}[${i}]`;
      if (!isObject(r)) throw new ImportError(`${where} is not a record.`);
      if (typeof r[PRIMARY_KEYS[table]] !== 'string') throw new ImportError(`${where} has no ${PRIMARY_KEYS[table]}.`);
      if (r.updatedAt !== undefined && typeof r.updatedAt !== 'string') {
        throw new ImportError(`${where} has an invalid updatedAt.`);
      }
      if (table === 'cards' || table === 'vocabCards') {
        const fsrs = r.fsrs;
        if (!isObject(fsrs) || typeof fsrs.due !== 'string' || !CARD_STATES.has(fsrs.state as string)) {
          throw new ImportError(`${where} has invalid scheduling data.`);
        }
      }
    });
  }
  return data as unknown as ExportFile;
}

/**
 * Replaces every table with the export's contents, atomically. With sync on
 * (`syncAt`), the file has to win on the other devices too: the records it
 * doesn't have leave tombstones, and its own are stamped as changed now, so
 * they beat any copy elsewhere.
 */
export async function importAll(db: KanaDb, file: ExportFile, syncAt?: Date): Promise<void> {
  await db.transaction('rw', [...TABLE_NAMES.map((t) => db.table(t)), db.syncTombstones], async () => {
    for (const table of TABLE_NAMES) {
      const records = file.tables[table] as unknown as Record<string, unknown>[];
      if (syncAt) {
        const keep = new Set(records.map((r) => r[PRIMARY_KEYS[table]] as string));
        await removeForSync(db, table, syncAt, keep);
      }
      await db.table(table).clear();
      await db.table(table).bulkPut(syncAt ? records.map((r) => ({ ...r, updatedAt: syncAt.toISOString() })) : records);
    }
  });
}

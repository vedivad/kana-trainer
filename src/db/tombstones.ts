import type { KanaDb, SyncTombstoneRecord, TableName } from './schema.ts';

/**
 * Leaves a tombstone for every record of `table` that is about to be removed
 * for good (all of them, or those whose key isn't in `keep`), so sync
 * removes them on the other devices too. Run inside the transaction that
 * removes them, with `syncTombstones` in its scope.
 */
export async function removeForSync(db: KanaDb, table: TableName, at: Date, keep?: ReadonlySet<string>): Promise<void> {
  const keys = (await db.table(table).toCollection().primaryKeys()) as string[];
  const updatedAt = at.toISOString();
  const tombstones: SyncTombstoneRecord[] = keys
    .filter((id) => !keep?.has(id))
    .map((id) => ({ key: `${table}/${id}`, table, id, updatedAt }));
  await db.syncTombstones.bulkPut(tombstones);
}


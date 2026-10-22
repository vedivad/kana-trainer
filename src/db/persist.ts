/**
 * Asks the browser to keep the app's data unless the user clears it. By
 * default storage is "best effort": the browser may delete it when the disk
 * runs low (Safari also after 7 days without a visit, unless installed).
 * Chromium and Safari decide silently; Firefox asks once and remembers the
 * answer, so calling this again is harmless.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  const storage = typeof navigator === 'undefined' ? undefined : navigator.storage;
  if (!storage?.persist) return false;
  if (await storage.persisted()) return true;
  return storage.persist();
}

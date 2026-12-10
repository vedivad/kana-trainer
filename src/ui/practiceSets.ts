import { SETS_BY_ID } from '../data/sets.ts';
import type { Script } from '../types.ts';

// Which kana Practice asks: every learned one, or sets chosen by the learner
// (learned or not). The choice stays until it is changed, per script and per
// device, and the Practice card names it.

const key = (script: Script) => `kana-trainer:practice-scope:${script}`;
/** Until the choice became a lasting one, the sets last picked for one round were kept here. */
const oldKey = (script: Script) => `kana-trainer:practice-sets:${script}`;

/** The chosen sets of a script, in no particular order; empty means every learned kana. */
export function loadPracticeSets(script: Script): string[] {
  try {
    localStorage.removeItem(oldKey(script));
    const raw = JSON.parse(localStorage.getItem(key(script)) ?? '[]') as unknown;
    return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string' && SETS_BY_ID.get(id)?.script === script) : [];
  } catch {
    return [];
  }
}

export function savePracticeSets(script: Script, ids: readonly string[]): void {
  try {
    localStorage.setItem(key(script), JSON.stringify(ids));
  } catch {
    // Remembering the choice is a convenience only.
  }
}

/** What is practised, in a few words: for the card's link and the phone tile. */
export function practiceSetsLabel(ids: readonly string[]): string {
  if (ids.length === 0) return 'All learned kana';
  return ids.length <= 2 ? ids.map((id) => SETS_BY_ID.get(id)!.name).join(', ') : `${ids.length} sets`;
}

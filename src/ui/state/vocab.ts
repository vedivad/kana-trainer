import { VOCABULARY_BY_ID } from '../../data/vocabulary.ts';
import { getIntroduced, getSettings, getVocabCards, saveVocabCards } from '../../db/repo.ts';
import type { KanaDb } from '../../db/schema.ts';
import { type VocabState, changedCards, vocabStateFrom } from '../../engine/vocab.ts';
import type { Settings } from '../../types.ts';

export interface VocabLoaded {
  state: VocabState;
  /** Ids of the kana introduced so far, in either script: a word is offered once all of its kana are. */
  known: ReadonlySet<string>;
  settings: Settings;
}

/** What the vocabulary screens start from. */
export async function loadVocab(db: KanaDb, now: Date): Promise<VocabLoaded> {
  await adoptPrototype(db, now);
  const [cards, introduced, settings] = await Promise.all([getVocabCards(db), getIntroduced(db), getSettings(db)]);
  return { state: vocabStateFrom(cards), known: new Set(introduced.map((r) => r.kanaId)), settings };
}

/** Stores the cards that `after` made or changed. */
export async function persistVocab(db: KanaDb, before: VocabState, after: VocabState, now: Date): Promise<void> {
  const changed = changedCards(before, after);
  if (changed.length) await saveVocabCards(db, changed, now);
}

const PROTOTYPE_KEY = 'kana-trainer:vocabulary-prototype:v1';

/**
 * The prototype kept its progress in localStorage, with its own ids for the
 * words that were new then. Progress made there moves into the database once.
 */
async function adoptPrototype(db: KanaDb, now: Date): Promise<void> {
  let stored: string | null;
  try {
    stored = localStorage.getItem(PROTOTYPE_KEY);
    if (stored === null) return;
    localStorage.removeItem(PROTOTYPE_KEY);
  } catch {
    return;
  }
  try {
    const old = JSON.parse(stored) as VocabState;
    if ((await getVocabCards(db)).length > 0) return;
    const idOf = (id: string) => [id, id.replace(/^v-/, 'wh-'), id.replace(/^v-/, 'wk-')].find((x) => VOCABULARY_BY_ID.has(x));
    const cards = Object.values(old.cards).flatMap((card) => {
      const wordId = idOf(card.wordId);
      const createdAt = old.learned[card.wordId];
      return wordId && createdAt ? [{ id: `${wordId}:${card.side}`, wordId, side: card.side, fsrs: card.fsrs, createdAt }] : [];
    });
    if (cards.length) await saveVocabCards(db, cards, now);
  } catch (e) {
    console.error(e);
  }
}

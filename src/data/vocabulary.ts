import { groupOfDictionary } from '../engine/verbGroups.ts';
import type { VocabWord } from '../engine/vocab.ts';
import type { Word } from '../types.ts';
import vocabularyJson from './vocabulary.json';
import wordsJson from './words.json';

// The vocabulary: the words of the word list that are learned with their
// meaning, in the order of a beginner's course (vocabulary.json: word id and
// lesson). Everything else about a word comes from the word list itself.
const BY_ID = new Map((wordsJson as Word[]).map((w) => [w.id, w]));

export const VOCABULARY: readonly VocabWord[] = (vocabularyJson as { id: string; lesson: number }[]).map(({ id, lesson }) => {
  const word = BY_ID.get(id);
  if (!word) throw new Error(`vocabulary.json: no word "${id}"`);
  // Verbs are listed in their dictionary form, whose ending (nearly always) says the group.
  const group = word.category === 'verbs' ? { group: groupOfDictionary(word.kana, word.kanji) } : {};
  return { id, kana: word.kana, romaji: word.romaji, meaning: word.meaning, ...(word.kanji ? { written: word.kanji } : {}), lesson, ...group };
});

export const VOCABULARY_BY_ID: ReadonlyMap<string, VocabWord> = new Map(VOCABULARY.map((w) => [w.id, w]));

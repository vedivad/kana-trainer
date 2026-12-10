import { VOCAB_TOPICS } from '../data/vocabularyLessons.ts';
import { PRACTICE_FORMS, type PracticeForm } from '../engine/vocabPractice.ts';

// Vocabulary practice: its forms as the card names them, and the choices
// remembered on this device.

export const PRACTICE_HASH = '#/vocabulary/practice';

export const FORM_INFO: Record<PracticeForm, { label: string; description: string }> = {
  meaning: { label: 'Meaning', description: 'See the word, pick what it means' },
  word: { label: 'Word', description: 'See the meaning, pick the word' },
  listen: { label: 'Listening', description: 'Hear the word, pick what it means' },
  type: { label: 'Typing', description: 'See the meaning, type the word in romaji' },
  pairs: { label: 'Pairs', description: 'Match words with their meanings' },
  build: { label: 'Build', description: 'Put the word together from kana tiles' },
  gap: { label: 'Gaps', description: 'A sentence with the word missing' },
};

export interface PracticeOptions {
  /** The topics practised (their places in the course, in course order); none means every learned word. */
  topics: number[];
  /** The forms a round is put together from; at least one. */
  forms: PracticeForm[];
}

const KEY = 'kana-trainer:vocab-practice:v2';
const DEFAULTS: PracticeOptions = { topics: [], forms: [...PRACTICE_FORMS] };

export function loadPracticeOptions(): PracticeOptions {
  try {
    // An early version kept four question types under this key.
    localStorage.removeItem('kana-trainer:vocab-practice');
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as (Partial<PracticeOptions> & { topic?: unknown }) | null;
    if (!raw || typeof raw !== 'object') return DEFAULTS;
    const forms = Array.isArray(raw.forms) ? PRACTICE_FORMS.filter((f) => raw.forms!.includes(f)) : [];
    // Until several topics could be chosen, one was stored as `topic`.
    const stored: unknown[] = Array.isArray(raw.topics) ? raw.topics : typeof raw.topic === 'number' ? [raw.topic] : [];
    const topics = VOCAB_TOPICS.map((_, index) => index).filter((index) => stored.includes(index));
    return { topics, forms: forms.length ? forms : DEFAULTS.forms };
  } catch {
    return DEFAULTS;
  }
}

export function savePracticeOptions(options: PracticeOptions): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(options));
  } catch {
    // Storage can be unavailable (private mode); remembering is a convenience.
  }
}

/** The forms that can be asked: listening needs the voice, gaps a word that stands in a readable sentence. One always remains. */
export function usableForms(forms: readonly PracticeForm[], voice: boolean, gaps: boolean): PracticeForm[] {
  const usable = forms.filter((f) => (f !== 'listen' || voice) && (f !== 'gap' || gaps));
  return usable.length ? usable : ['meaning'];
}

/** The lessons of these topics, or undefined (every word) for none. */
export function topicLessons(topics: readonly number[]): ReadonlySet<number> | undefined {
  const lessons = topics.flatMap((index) => VOCAB_TOPICS[index]?.lessons.map((l) => l.lesson) ?? []);
  return lessons.length ? new Set(lessons) : undefined;
}

/** The lessons of the chosen topics, or undefined for every word. */
export function practiceLessons(options: PracticeOptions): ReadonlySet<number> | undefined {
  return topicLessons(options.topics);
}

/** What is practised, in a few words: for the card's link. */
export function practiceTopicsLabel(topics: readonly number[]): string {
  if (topics.length === 0) return 'All my words';
  return topics.length === 1 ? VOCAB_TOPICS[topics[0]!]!.name : `${topics.length} topics`;
}

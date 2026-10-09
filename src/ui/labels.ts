import type { Mode, Script } from '../types.ts';

export const SCRIPT_NAMES: Record<Script, { native: string; english: string }> = {
  hiragana: { native: 'ひらがな', english: 'Hiragana' },
  katakana: { native: 'カタカナ', english: 'Katakana' },
};

/** Practice's question types, as shown on the toggles (`kana` is あ or ア). */
export const QUESTION_TYPES: { mode: Mode; label: (kana: string) => string; description: string }[] = [
  { mode: 'recognition', label: (k) => `${k} → a`, description: 'Kana to romaji' },
  { mode: 'recall', label: (k) => `a → ${k}`, description: 'Romaji to kana' },
  { mode: 'listening', label: () => 'Listen', description: 'Sound to kana' },
  { mode: 'typed', label: () => 'Type', description: 'Type the romaji' },
  { mode: 'writing', label: () => 'Write', description: 'Draw the kana' },
];

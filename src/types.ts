export type Script = 'hiragana' | 'katakana';

export type Mode = 'recognition' | 'recall' | 'listening' | 'typed' | 'writing';

export type KanaKind = 'base' | 'voiced' | 'combo' | 'extended';

/** Static content from src/data; not stored in the DB. */
export interface Kana {
  id: string; // 'h-ka', 'k-kya', ...
  char: string;
  romaji: string;
  script: Script;
  setId: string; // 'h-ka-row'
  kind: KanaKind;
}

export interface KanaSet {
  id: string; // 'h-ka-row'
  script: Script;
  order: number; // 1-based learning order within the script
  name: string; // 'ka-row', 'combos I', ...
  kind: KanaKind;
  kanaIds: readonly string[];
}

export interface Word {
  id: string;
  kana: string; // as it would be typed in kana
  romaji: string; // MUST equal toRomaji(kana)
  meaning: string; // short English gloss
  kanji?: string; // shown after answering, if the word is usually written in kanji
  script: Script;
  category: string;
}

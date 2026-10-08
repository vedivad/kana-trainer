// Hiragana ぁ..ゖ (U+3041..U+3096) map 1:1 onto katakana ァ..ヶ (U+30A1..U+30F6).
const HIRAGANA_START = 0x3041;
const HIRAGANA_END = 0x3096;
const KATAKANA_START = 0x30a1;
const KATAKANA_END = 0x30f6;
const OFFSET = KATAKANA_START - HIRAGANA_START;

function mapCodePoints(text: string, from: number, to: number, delta: number): string {
  let out = '';
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    out += cp >= from && cp <= to ? String.fromCodePoint(cp + delta) : ch;
  }
  return out;
}

/** Converts hiragana to katakana; other characters pass through unchanged. */
export function hiraganaToKatakana(text: string): string {
  return mapCodePoints(text, HIRAGANA_START, HIRAGANA_END, OFFSET);
}

/** Converts katakana to hiragana; other characters (including ー) pass through unchanged. */
export function katakanaToHiragana(text: string): string {
  return mapCodePoints(text, KATAKANA_START, KATAKANA_END, -OFFSET);
}

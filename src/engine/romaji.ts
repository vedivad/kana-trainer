import { hiraganaToKatakana, katakanaToHiragana } from './script.ts';

// Strict Hepburn, ASCII only (CLAUDE.md §3.2). Tables are keyed by hiragana;
// katakana input is folded to hiragana first, except for ー.

const MONOGRAPHS: Record<string, string> = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
  か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so',
  た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
  は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
  や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
  わ: 'wa', を: 'o', ん: 'n',
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
  ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
  ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
  ゔ: 'vu',
};

// Yōon: i-column kana + small ゃゅょ.
const YOON_STEMS: Record<string, string> = {
  き: 'ky', ぎ: 'gy', し: 'sh', じ: 'j', ち: 'ch', ぢ: 'j', に: 'ny',
  ひ: 'hy', び: 'by', ぴ: 'py', み: 'my', り: 'ry',
};
const SMALL_Y: Record<string, string> = { ゃ: 'a', ゅ: 'u', ょ: 'o' };

const DIGRAPHS: Record<string, string> = {
  // Extended katakana (written here in hiragana form).
  ふぁ: 'fa', ふぃ: 'fi', ふぇ: 'fe', ふぉ: 'fo',
  てぃ: 'ti', でぃ: 'di', うぃ: 'wi', うぇ: 'we',
};
for (const [stem, r] of Object.entries(YOON_STEMS)) {
  for (const [small, v] of Object.entries(SMALL_Y)) DIGRAPHS[stem + small] = r + v;
}

// Loanword digraphs with no card of their own (シェフ, チェック, ジェット).
// In a word they are one unit for romaji, but need both component kana learned.
const LOANWORD_DIGRAPHS: Record<string, { romaji: string; parts: readonly string[] }> = {
  しぇ: { romaji: 'she', parts: ['し', 'え'] },
  ちぇ: { romaji: 'che', parts: ['ち', 'え'] },
  じぇ: { romaji: 'je', parts: ['じ', 'え'] },
};

const SOKUON = 'っ';
const CHOON = 'ー';

export type KanaToken =
  /** `parts`: the content kana this unit is made of (itself, or e.g. シ + エ for シェ). */
  | { type: 'syllable'; text: string; romaji: string; parts: readonly string[] }
  | { type: 'sokuon'; text: string }
  | { type: 'choon'; text: string };

/**
 * Splits kana text into romanizable units, longest match first. This is the
 * single tokenizer behind toRomaji, word validation and word eligibility.
 * Throws on characters it cannot romanize.
 */
export function splitKana(text: string): KanaToken[] {
  const source = [...text];
  const chars = [...katakanaToHiragana(text)]; // same length as `source`
  const tokens: KanaToken[] = [];
  for (let i = 0; i < chars.length; ) {
    const ch = chars[i]!;
    const isKatakana = source[i] !== ch;
    if (ch === SOKUON || ch === CHOON) {
      tokens.push({ type: ch === SOKUON ? 'sokuon' : 'choon', text: source[i]! });
      i += 1;
      continue;
    }
    const pair = ch + (chars[i + 1] ?? '');
    const pairText = source.slice(i, i + 2).join('');
    const digraph = DIGRAPHS[pair];
    if (digraph !== undefined) {
      tokens.push({ type: 'syllable', text: pairText, romaji: digraph, parts: [pairText] });
      i += 2;
      continue;
    }
    const loanword = LOANWORD_DIGRAPHS[pair];
    if (loanword !== undefined) {
      const parts = isKatakana ? loanword.parts.map(hiraganaToKatakana) : loanword.parts;
      tokens.push({ type: 'syllable', text: pairText, romaji: loanword.romaji, parts });
      i += 2;
      continue;
    }
    const mono = MONOGRAPHS[ch];
    if (mono === undefined) {
      throw new Error(`splitKana: unsupported character "${source[i]}" in "${text}"`);
    }
    tokens.push({ type: 'syllable', text: source[i]!, romaji: mono, parts: [source[i]!] });
    i += 1;
  }
  return tokens;
}

const VOWEL = /^[aeiou]$/;

/** ん/ン is the only unit romanized as a bare "n". */
function isN(token: KanaToken): boolean {
  return token.type === 'syllable' && token.romaji === 'n';
}

/**
 * Converts kana (hiragana, katakana or a mix) to strict Hepburn romaji.
 * The single source of truth for every romaji string in the app.
 * Throws on characters or sequences it cannot romanize.
 */
export function toRomaji(kana: string): string {
  const tokens = splitKana(kana);
  let out = '';
  tokens.forEach((token, i) => {
    const next = tokens[i + 1];
    switch (token.type) {
      case 'syllable': {
        out += token.romaji;
        // ん → n' before a vowel or y, so かんい (kan'i) ≠ かに (kani).
        if (isN(token) && next?.type === 'syllable' && /^[aeiouy]/.test(next.romaji)) {
          out += "'";
        }
        break;
      }
      case 'sokuon': {
        // っ doubles the next consonant; before ch it becomes t (matcha).
        if (next?.type !== 'syllable' || isN(next) || !/^[b-df-hj-np-tv-z]/.test(next.romaji)) {
          throw new Error(`toRomaji: っ must be followed by a consonant in "${kana}"`);
        }
        out += next.romaji.startsWith('ch') ? 't' : next.romaji[0];
        break;
      }
      case 'choon': {
        // ー repeats the previous vowel (コーヒー → koohii).
        const prev = out.at(-1) ?? '';
        if (!VOWEL.test(prev)) {
          throw new Error(`toRomaji: ー must follow a vowel sound in "${kana}"`);
        }
        out += prev;
        break;
      }
    }
  });
  return out;
}

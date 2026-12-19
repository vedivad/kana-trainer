// Confusable groups (CLAUDE.md §6.3). Groups are symmetric: every member
// confuses with every other member. Dakuten/handakuten siblings are not
// listed here; they are generated from the content (engine/relations.ts).

export const VISUAL_TIER1_HIRAGANA = [
  'あ お', 'ぬ め', 'ね れ わ', 'る ろ', 'は ほ', 'さ ち', 'さ き', 'い り', 'こ に', 'ま も', 'し つ',
  'く へ', 'け は',
];

export const VISUAL_TIER2_HIRAGANA = [
  'め の', 'ぬ ね', 'お む す', 'ら ち', 'う ら', 'た な', 'き ま', 'て そ', 'ゆ よ', 'ろ ち', 'い こ',
  'ん そ', 'は ば ぱ',
  // Additions beyond the spec list.
  'ほ ま',
];

export const VISUAL_TIER1_KATAKANA = [
  'シ ツ', 'ソ ン', 'シ ン', 'ク ケ タ', 'ワ ウ フ', 'ス ヌ', 'ナ メ', 'チ テ', 'ア マ', 'ユ コ', 'コ ロ',
  'ル レ', 'ノ ソ',
];

export const VISUAL_TIER2_KATAKANA = ['ヲ ヨ', 'ラ ヲ', 'セ ヒ', 'ヤ セ', 'ム ス', 'エ ユ', 'ホ オ', 'ヘ ハ'];

/** Hiragana–katakana look-alike pairs. Voiced pairs (べ ベ, ぺ ペ, …) are derived from these. */
export const CROSS_SCRIPT = [
  'へ ヘ', 'り リ', 'か カ', 'き キ', 'せ セ', 'も モ', 'や ヤ',
  // Additions beyond the spec list.
  'け ケ', 'こ コ',
];

/**
 * Cross-script pairs that look the same, not just alike: never offered as
 * each other's options, since the question couldn't be answered by looking.
 * Voiced pairs (べ ベ, ぺ ペ) are derived from these.
 */
export const SAME_SHAPE = ['へ ヘ'];

/**
 * Sound confusables, by romaji; they apply within each script. Every combo
 * is also paired with its plain counterpart (kya ka, shu su, ja za, …),
 * generated in engine/relations.ts.
 */
export const SOUND = [
  'shi chi su tsu', 'hi shi', 'fu ho u', 'nu mu ru', 'ra da', 'o u', 'za ja', 'zu ju',
  // Additions beyond the spec list: extended katakana against their nearest base sounds.
  'ti chi te', 'di ji de', 'fa ha', 'fi hi', 'fe he', 'fo ho', 'wi i', 'we e', 'vu bu',
];

/** i-column kana → same-row kana for the a/u/o vowels, to pair combos with their plain counterpart. */
export const COMBO_PLAIN_ROWS: Record<string, string> = {
  き: 'かくこ', ぎ: 'がぐご', し: 'さすそ', じ: 'ざずぞ', ち: 'たつと', に: 'なぬの',
  ひ: 'はふほ', び: 'ばぶぼ', ぴ: 'ぱぷぽ', み: 'まむも', り: 'らるろ',
};

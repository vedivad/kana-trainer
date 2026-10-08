import type { Kana } from '../types.ts';
import { KANA_BY_CHAR } from './kana.ts';

// Memory hints shown on intro screens. Written for this app. The bold
// syllable (between **) links the picture to the sound.

const BASE: Record<string, string> = {
  // Hiragana
  あ: 'A cross stuck through a big loop: **Ah**, an apple on a stick!',
  い: 'Two eels swimming side by side: **ee**!',
  う: 'A dash over a hooked back, someone doubled over: **oo**f!',
  え: 'A dancer kicking one leg out: **eh**?',
  お: 'Like あ, but the dot flies off: **oh**, the ball got away!',
  か: 'A strong arm (力) chopping, with a spark flying off: **ka**rate!',
  き: 'An old **key**: two teeth on a shaft, the bow at the bottom.',
  く: 'A bird’s open beak: **coo**!',
  け: 'A **ke**g standing next to its tap.',
  こ: 'Two **co**ins lying one above the other.',
  さ: 'Like き with one tooth missing: a **sa**w that lost a tooth.',
  し: 'A fishing hook: **she** caught a fish!',
  す: 'A rope with a loop, for a **swi**ng.',
  せ: 'An open mouth with one fang showing: **say** “ah”.',
  そ: 'A zig-zag thread, **sew**n with one stitch.',
  た: 'A **ta**co stand: a cross-shaped sign on the left, two plates stacked on the right.',
  ち: 'A backwards 5 with a **chee**ky grin.',
  つ: 'One wave rolling to the right: **tsu**nami.',
  て: 'An arm reaching out with an open hand: 手, **te** (“hand”).',
  と: 'A **toe** with a splinter stuck in it.',
  な: 'A cross next to a tied rope: a **na**ughty knot.',
  に: 'A **nee**dle with two threads hanging beside it.',
  ぬ: 'A bowl of **noo**dles with a loop of noodle at the end.',
  ね: 'A cat (**ne**ko) curling its tail into a loop.',
  の: 'A “no” sign: a circle with a slash, **no**!',
  は: 'A post with a flag beside it, waving: **ha**!',
  ひ: 'A wide grin: **hee** hee!',
  ふ: 'A little dancer jigging with arms out: **fu**n!',
  へ: 'A small hill: **heh**, that’s no mountain.',
  ほ: 'Like は with an extra bar on top: a **ho**rse’s saddle and its post.',
  ま: 'A **ma**st with two sails and a loop of rope at the bottom.',
  み: 'Looks like the number 21: “**me**? I’m 21!”',
  む: 'A cow with one horn and a swishing tail: **moo**!',
  め: 'Like ぬ without the tail loop: an **eye** (目, me) with crossed lashes.',
  も: 'A fish hook with two lines across: catch **mo**re fish.',
  や: 'A **ya**k’s head with one horn sticking out.',
  ゆ: 'A road making a **U**-turn around a post.',
  よ: 'A **yo**-yo hanging from its string.',
  ら: 'A **ra**bbit: one ear up, body curled.',
  り: 'Two **ree**ds, one taller than the other.',
  る: 'A path that ends in a loop, a **roo**ster’s curly tail.',
  れ: 'A runner kneeling to **re**st, one leg kicked back.',
  ろ: 'Like る without the loop: a **ro**ad with no roundabout.',
  わ: 'Like ね but ending in a smooth curve: a **wa**ve instead of a tail.',
  を: 'Someone carrying a heavy load: **wo**ah! (read “o”)',
  ん: 'Like a cursive “n”: **n**.',
  // Katakana
  ア: 'An **a**xe: a bent blade on a slanted handle.',
  イ: 'An **ea**sel: a leaning board on one leg.',
  ウ: 'Like う with a roof: a **woo**den hut.',
  エ: 'An **e**levator: floor, shaft and ceiling.',
  オ: 'An **o**pera singer with arms spread wide.',
  カ: 'か without the spark: still **ka**rate.',
  キ: 'A **key** with two teeth.',
  ク: 'A **cu**ckoo’s open beak.',
  ケ: 'A **ke**ttle with a spout leaning out.',
  コ: 'The **co**rner of a box, open on the left.',
  サ: 'A **sa**ddle with two posts hanging down.',
  シ: '**She** smiles: two eyes on the left, the long stroke sweeps up from the bottom (compare ツ).',
  ス: 'A superhero’s **su**it with its cape blowing.',
  セ: 'Like せ, shortened: **say** cheese.',
  ソ: 'Two strokes falling from the top, like seeds being **so**wn (compare ン).',
  タ: 'Like ク with a line inside: a **ta**co with filling.',
  チ: 'A **chee**rleader: arms out, hat on top.',
  ツ: 'Two drops on top, the long stroke falls from the top right: a **tsu**nami from above (compare シ).',
  テ: 'A **te**legraph pole with two cross bars.',
  ト: 'A **to**tem pole with one branch.',
  ナ: 'A cross with one leg slanting down: a bent **na**il.',
  ニ: 'Two lines: **ni** is “two” in Japanese.',
  ヌ: 'Chopsticks crossing over a bowl of **noo**dles.',
  ネ: 'A **ne**cktie hanging on a peg.',
  ノ: 'One slash: **no**!',
  ハ: 'Two strokes spreading like laughter: **ha** ha.',
  ヒ: 'A **hee**l with a spur sticking out.',
  フ: 'A hook to hang your **foo**d on.',
  ヘ: 'Same as へ: a small hill, **heh**.',
  ホ: 'A cross on two legs: a **ho**ly cross.',
  マ: 'A **ma**ma’s apron, folded at the corner.',
  ミ: 'Three strokes, humming three notes: **mi** mi mi.',
  ム: 'A cow’s nose: **moo**!',
  メ: 'X marks the spot: “**me**! I found it!”',
  モ: 'Like も, but straight: catch **mo**re.',
  ヤ: 'A **ya**k’s horn sticking out to the side.',
  ユ: 'A **U**-boat floating flat on the water.',
  ヨ: 'A backwards E: **yo**, it’s backwards!',
  ラ: 'A lid over a hook: a **ra**bbit hiding in its hutch.',
  リ: 'Same as り: two **ree**ds.',
  ル: 'Two **roo**ts, the right one bending up.',
  レ: 'A tick mark: **re**ady!',
  ロ: 'A closed square **ro**om (コ is open on one side).',
  ワ: 'A **wa**ter tap with the spout pointing down.',
  ヲ: 'Like フ with a bar through it, a heavy load: **wo**ah! (read “o”)',
  ン: 'One drop on the left, the long stroke sweeps up: **n** (compare ソ).',
};

const DAKUTEN = '\u3099';
const HANDAKUTEN = '\u309a';

function boldRomaji(kana: Kana): string {
  return `**${kana.romaji}**`;
}

/** The memory hint for any content kana. */
export function mnemonicFor(kana: Kana): string {
  const base = BASE[kana.char];
  if (base) return base;

  const chars = [...kana.char];
  if (chars.length === 1) {
    // Voiced: strip the mark and point at the base character.
    const decomposed = kana.char.normalize('NFD');
    const plain = KANA_BY_CHAR.get(decomposed.replace(/[\u3099\u309a]/g, '').normalize('NFC'));
    if (plain) {
      const mark = decomposed.includes(HANDAKUTEN) ? 'small circle (handakuten)' : 'two marks (dakuten)';
      return `${plain.char} with the ${mark}: ${plain.romaji} becomes ${boldRomaji(kana)}.`;
    }
    if (decomposed.includes(DAKUTEN)) return `With the two marks (dakuten): ${boldRomaji(kana)}.`;
    return boldRomaji(kana);
  }

  // Combos (きゃ) and extended katakana (ファ): a big character plus a small one.
  const [big, small] = chars as [string, string];
  const bigKana = KANA_BY_CHAR.get(big);
  const smallFull = KANA_BY_CHAR.get(SMALL_TO_FULL[small] ?? small);
  const parts = `${big} (${bigKana?.romaji ?? '?'}) + small ${small} (${smallFull?.romaji ?? '?'})`;
  return `${parts} blend into one sound: ${boldRomaji(kana)}.`;
}

const SMALL_TO_FULL: Record<string, string> = {
  ゃ: 'や', ゅ: 'ゆ', ょ: 'よ', ぁ: 'あ', ぃ: 'い', ぅ: 'う', ぇ: 'え', ぉ: 'お',
  ャ: 'ヤ', ュ: 'ユ', ョ: 'ヨ', ァ: 'ア', ィ: 'イ', ゥ: 'ウ', ェ: 'エ', ォ: 'オ',
};

/** Every base-character hint, for content tests. */
export const BASE_MNEMONICS: Readonly<Record<string, string>> = BASE;

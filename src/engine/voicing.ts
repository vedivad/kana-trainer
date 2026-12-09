import { KANA, KANA_BY_CHAR } from '../data/kana.ts';
import type { Kana, KanaSet } from '../types.ts';

// The voiced rows (が ざ だ ば ぱ) are known characters with a mark: one rule
// per row, not five new shapes. Learn teaches them as that rule (CLAUDE.md §5.5).

const MARKS: Record<string, 'dakuten' | 'handakuten'> = { '゙': 'dakuten', '゚': 'handakuten' };

export interface VoicingPair {
  base: Kana;
  voiced: Kana;
  /** Its romaji isn't the rule's consonant plus the base's vowel (じ is ji, not zi). */
  irregular: boolean;
  /** An earlier character of the course that sounds the same (ぢ sounds like じ). */
  sameSoundAs: Kana | null;
}

export interface VoicingRule {
  mark: 'dakuten' | 'handakuten';
  /** The consonant change the mark stands for (k → g). */
  from: string;
  to: string;
  /** Every character of the set, in order, with the character it is made from. */
  pairs: VoicingPair[];
}

/** The rule a set of voiced characters follows; null for every other set. */
export function voicingRule(set: KanaSet): VoicingRule | null {
  if (set.kind !== 'voiced') return null;
  const parts = set.kanaIds.map((id) => {
    const voiced = KANA.find((k) => k.id === id)!;
    const [baseChar, mark] = [...voiced.char.normalize('NFD')] as [string, string];
    return { voiced, base: KANA_BY_CHAR.get(baseChar)!, mark: MARKS[mark]! };
  });
  const first = parts[0]!;
  const [from, to] = [first.base.romaji[0]!, first.voiced.romaji[0]!];
  const pairs = parts.map(({ base, voiced }): VoicingPair => {
    const earlier = KANA.slice(0, KANA.indexOf(voiced));
    return {
      base,
      voiced,
      irregular: voiced.romaji !== to + base.romaji.at(-1),
      sameSoundAs: earlier.find((k) => k.script === voiced.script && k.romaji === voiced.romaji) ?? null,
    };
  });
  return { mark: first.mark, from, to, pairs };
}

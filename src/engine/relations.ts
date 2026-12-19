import {
  COMBO_PLAIN_ROWS,
  CROSS_SCRIPT,
  SAME_SHAPE,
  SOUND,
  VISUAL_TIER1_HIRAGANA,
  VISUAL_TIER1_KATAKANA,
  VISUAL_TIER2_HIRAGANA,
  VISUAL_TIER2_KATAKANA,
} from '../data/confusables.ts';
import { KANA, KANA_BY_CHAR } from '../data/kana.ts';
import type { Kana, Script } from '../types.ts';
import { hiraganaToKatakana, katakanaToHiragana } from './script.ts';

/** Static ways two kana can be confused (CLAUDE.md §6.3). */
/** `same`: a cross-script pair that looks identical (へ ヘ), also linked as `cross`. */
export type Relation = 'visual1' | 'visual2' | 'sound' | 'dakuten' | 'cross' | 'same';

const DAKUTEN = '\u3099';
const HANDAKUTEN = '\u309a';
const SCRIPTS: Script[] = ['hiragana', 'katakana'];

const index = new Map<string, Map<string, Set<Relation>>>();
const NONE: ReadonlySet<Relation> = new Set();

function link(a: Kana, b: Kana, relation: Relation) {
  if (a.id === b.id) return;
  for (const [x, y] of [[a, b], [b, a]] as const) {
    let row = index.get(x.id);
    if (!row) index.set(x.id, (row = new Map()));
    let set = row.get(y.id);
    if (!set) row.set(y.id, (set = new Set()));
    set.add(relation);
  }
}

function linkAll(group: readonly Kana[], relation: Relation) {
  for (const a of group) for (const b of group) link(a, b, relation);
}

function kanaOf(char: string): Kana {
  const kana = KANA_BY_CHAR.get(char);
  if (!kana) throw new Error(`confusables: "${char}" is not a content kana`);
  return kana;
}

const words = (s: string) => s.split(/\s+/).filter(Boolean);

// Visual groups.
for (const [groups, relation] of [
  [VISUAL_TIER1_HIRAGANA, 'visual1'],
  [VISUAL_TIER2_HIRAGANA, 'visual2'],
  [VISUAL_TIER1_KATAKANA, 'visual1'],
  [VISUAL_TIER2_KATAKANA, 'visual2'],
] as const) {
  for (const g of groups) linkAll(words(g).map(kanaOf), relation);
}

// Cross-script look-alikes, extended to their voiced forms (へ ヘ → べ ベ, ぺ ペ).
function linkVoiced(pairs: readonly string[], relation: Relation) {
  for (const pair of pairs) {
    const [h, k] = words(pair) as [string, string];
    link(kanaOf(h), kanaOf(k), relation);
    for (const mark of [DAKUTEN, HANDAKUTEN]) {
      const hv = KANA_BY_CHAR.get((h + mark).normalize('NFC'));
      const kv = KANA_BY_CHAR.get((k + mark).normalize('NFC'));
      if (hv && kv) link(hv, kv, relation);
    }
  }
}
linkVoiced(CROSS_SCRIPT, 'cross');
linkVoiced(SAME_SHAPE, 'same');

// Sound groups, by romaji, within each script.
for (const g of SOUND) {
  const romaji = new Set(words(g));
  for (const script of SCRIPTS) {
    linkAll(KANA.filter((k) => k.script === script && romaji.has(k.romaji)), 'sound');
  }
}

// Every combo against its plain counterpart (きゃ か, しゅ す, じょ ぞ, …).
const SMALL_Y_INDEX: Record<string, number> = { ゃ: 0, ゅ: 1, ょ: 2 };
for (const combo of KANA.filter((k) => k.kind === 'combo')) {
  const [base, small] = [...katakanaToHiragana(combo.char)] as [string, string];
  const plain = [...COMBO_PLAIN_ROWS[base]!][SMALL_Y_INDEX[small]!]!;
  link(combo, kanaOf(combo.script === 'katakana' ? hiraganaToKatakana(plain) : plain), 'sound');
}

// Dakuten/handakuten siblings: same character once the marks are stripped (か が, は ば ぱ, しゃ じゃ).
const byStripped = new Map<string, Kana[]>();
for (const k of KANA) {
  const key = k.char.normalize('NFD').replace(/[\u3099\u309a]/g, '').normalize('NFC');
  byStripped.set(key, [...(byStripped.get(key) ?? []), k]);
}
for (const group of byStripped.values()) if (group.length > 1) linkAll(group, 'dakuten');

/** Static relations between two kana (symmetric). */
export function relationsBetween(aId: string, bId: string): ReadonlySet<Relation> {
  return index.get(aId)?.get(bId) ?? NONE;
}

/** Ids of every kana related to `kanaId` by `relation`. */
export function relatedKanaIds(kanaId: string, relation: Relation): string[] {
  return [...(index.get(kanaId) ?? [])].filter(([, rels]) => rels.has(relation)).map(([id]) => id);
}

const LOOK_ALIKE_ORDER: Relation[] = ['visual1', 'cross', 'visual2'];

/**
 * Visual look-alikes of a kana for the intro screen's "Don't confuse with",
 * strongest first, limited to kana in `visible` (already introduced or in the
 * set being learned), at most `max`.
 */
export function lookAlikes(kanaId: string, visible: ReadonlySet<string>, max = 3): string[] {
  const row = index.get(kanaId);
  if (!row) return [];
  const rank = (rels: ReadonlySet<Relation>) => {
    const i = LOOK_ALIKE_ORDER.findIndex((r) => rels.has(r));
    return i < 0 ? Infinity : i;
  };
  return [...row]
    .filter(([id, rels]) => visible.has(id) && rank(rels) < Infinity)
    .sort((a, b) => rank(a[1]) - rank(b[1]))
    .slice(0, max)
    .map(([id]) => id);
}

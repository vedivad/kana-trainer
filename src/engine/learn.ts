import { KANA_BY_ID } from '../data/kana.ts';
import type { Kana, KanaSet } from '../types.ts';
import { LEARN } from './config.ts';
import { type Option, optionLabel } from './distractors.ts';
import type { McMode } from './rating.ts';
import { type Rng, randInt, shuffle } from './rng.ts';
import { voicingRule } from './voicing.ts';

// Learn sessions (CLAUDE.md §5.5): a quick check of what the learner already
// knows, an overview of the set, then the new characters taught in small
// groups, then a final mixed round. Voiced rows are taught as one rule.

/** The character an item is about; a rule screen is about several. */
const kanaIdOf = (item: LearnItem | undefined): string | undefined => (item && item.kind !== 'rule' ? item.kanaId : undefined);

export type LearnItem =
  | { kind: 'intro'; kanaId: string; group: number }
  /** One screen for a whole voiced row: the mark's rule and its characters (introduces kanaIds). */
  | { kind: 'rule'; kanaIds: string[]; group: number }
  | {
      kind: 'question';
      kanaId: string;
      mode: McMode;
      /** Graded answers update the card's schedule; ungraded ones only log confusions. */
      graded: boolean;
      /** Group index; the final round uses groups.length. Requeues stay within their group. */
      group: number;
      phase: 'group' | 'final';
    };

/** Splits items into balanced groups of at most maxSize (5 → 3 + 2, 7 → 3 + 2 + 2, 12 → 3 × 4). */
export function splitIntoGroups<T>(items: readonly T[], maxSize: number = LEARN.maxGroupSize): T[][] {
  if (items.length === 0) return [];
  const count = Math.ceil(items.length / maxSize);
  const size = Math.floor(items.length / count);
  const extra = items.length % count;
  const groups: T[][] = [];
  let i = 0;
  for (let g = 0; g < count; g++) {
    const n = size + (g < extra ? 1 : 0);
    groups.push(items.slice(i, i + n));
    i += n;
  }
  return groups;
}

/**
 * Options for the quick check. The set's characters aren't introduced yet, so
 * distractors come from the set itself (homophones and duplicate labels
 * excluded). Fewer than n options for small sets.
 */
export function buildCheckOptions(target: Kana, mode: McMode, set: KanaSet, rng: Rng, n = 4): Option[] {
  const labels = new Set([optionLabel(target, mode)]);
  const pool: Kana[] = [];
  for (const id of set.kanaIds) {
    const k = KANA_BY_ID.get(id);
    if (!k || k.id === target.id || k.romaji === target.romaji) continue;
    const label = optionLabel(k, mode);
    if (labels.has(label)) continue;
    labels.add(label);
    pool.push(k);
  }
  const distractors = shuffle(rng, pool).slice(0, n - 1);
  return shuffle(rng, [target, ...distractors]).map((k) => ({
    kanaId: k.id,
    label: optionLabel(k, mode),
    correct: k.id === target.id,
  }));
}

/**
 * Each block of questions asks about distinct characters, so a repeat can only
 * happen where blocks meet. Rotates the block so it doesn't start with the
 * character asked just before it.
 */
function startingAfter(block: LearnItem[], previous: LearnItem | undefined): LearnItem[] {
  if (block.length < 2 || previous?.kind !== 'question' || kanaIdOf(block[0]) !== previous.kanaId) return block;
  return [...block.slice(1), block[0]!];
}

export interface LearnPlanInput {
  set: KanaSet;
  /** Characters the quick check showed the learner already knows. */
  knownIds: ReadonlySet<string>;
  /** Characters introduced before this session (a partly learned set). */
  introducedIds: ReadonlySet<string>;
  rng: Rng;
}

/**
 * The teaching part of a Learn session. For each group of new characters:
 * their intros, a graded kana → romaji question each, then ungraded
 * romaji → kana questions mixed with up to LEARN.reviewPerGroup questions on
 * earlier groups. Then a final ungraded round over the whole set. Empty when
 * nothing in the set is new.
 *
 * A voiced row (が, ざ, …) is one group whatever its size, opened by a single
 * rule screen instead of an intro per character: the shapes are known, only
 * the mark is new.
 */
export function buildLearnPlan({ set, knownIds, introducedIds, rng }: LearnPlanInput): LearnItem[] {
  const newIds = set.kanaIds.filter((id) => !knownIds.has(id) && !introducedIds.has(id));
  if (newIds.length === 0) return [];
  const byRule = voicingRule(set) !== null;
  const groups = byRule ? [newIds] : splitIntoGroups(newIds);
  const randomMode = (): McMode => (rng() < 0.5 ? 'recognition' : 'recall');
  const items: LearnItem[] = [];

  groups.forEach((group, g) => {
    const q = (kanaId: string, mode: McMode, graded: boolean): LearnItem => ({
      kind: 'question',
      kanaId,
      mode,
      graded,
      group: g,
      phase: 'group',
    });
    if (byRule) items.push({ kind: 'rule', kanaIds: group, group: g });
    else items.push(...group.map((kanaId): LearnItem => ({ kind: 'intro', kanaId, group: g })));
    items.push(...shuffle(rng, group).map((id) => q(id, 'recognition', true)));
    const reverse = group.map((id) => q(id, 'recall', false));
    const review = shuffle(rng, groups.slice(0, g).flat())
      .slice(0, LEARN.reviewPerGroup)
      .map((id) => q(id, randomMode(), false));
    items.push(...startingAfter(shuffle(rng, [...reverse, ...review]), items.at(-1)));
  });

  const finalStart = randInt(rng, 0, 1);
  const final = shuffle(rng, [...set.kanaIds]).map(
    (kanaId, i): LearnItem => ({
      kind: 'question',
      kanaId,
      mode: (i + finalStart) % 2 === 0 ? 'recognition' : 'recall',
      graded: false,
      group: groups.length,
      phase: 'final',
    }),
  );
  items.push(...startingAfter(final, items.at(-1)));
  return items;
}

/**
 * Re-inserts a missed question 2–3 items later within its own group, avoiding
 * the same character right next to it where possible. Returns a new list, or
 * null when no other question of the group is left to put in between (a
 * question never comes twice in a row).
 */
export function requeueInGroup(
  items: readonly LearnItem[],
  currentIndex: number,
  item: Extract<LearnItem, { kind: 'question' }>,
  rng: Rng,
): LearnItem[] | null {
  let groupEnd = currentIndex;
  while (items[groupEnd + 1]?.group === item.group) groupEnd++;
  const latest = groupEnd + 1;
  const earliest = currentIndex + 2;
  if (earliest > latest) return null;
  const preferred = Math.min(currentIndex + 1 + randInt(rng, 2, 3), latest);
  const clear = (p: number) => kanaIdOf(items[p - 1]) !== item.kanaId && kanaIdOf(items[p]) !== item.kanaId;
  const candidates = [preferred];
  for (let p = preferred + 1; p <= latest; p++) candidates.push(p);
  for (let p = preferred - 1; p >= earliest; p--) candidates.push(p);
  const pos = candidates.find(clear) ?? latest;
  return [...items.slice(0, pos), item, ...items.slice(pos)];
}

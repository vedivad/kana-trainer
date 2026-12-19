import { KANA } from '../data/kana.ts';
import type { CardState, ConfusionRecord, Kana, Script } from '../types.ts';
import { CLOSE_SLOTS, DISTRACTOR_WEIGHTS as W } from './config.ts';
import type { McMode } from './rating.ts';
import { type Relation, relationsBetween } from './relations.ts';
import { type Rng, shuffle } from './rng.ts';

export interface Option {
  kanaId: string;
  /** What the learner sees: romaji for recognition, the kana for recall and listening. */
  label: string;
  correct: boolean;
}

export interface DistractorTarget {
  kana: Kana;
  /** FSRS state of the card being asked; decides the number of close slots. */
  state: CardState;
}

export interface DistractorContext {
  introducedKanaIds: ReadonlySet<string>;
  activeScripts: ReadonlySet<Script>;
  /** From personalConfusionWeights(). */
  confusionWeights: ReadonlyMap<string, number>;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Order-independent key for a pair of kana. */
export function confusionPairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * Personal confusion weight per kana pair: +1 per logged confusion in either
 * direction, halving every 30 days, capped at +5.
 */
export function personalConfusionWeights(confusions: readonly ConfusionRecord[], now: Date): Map<string, number> {
  const weights = new Map<string, number>();
  for (const c of confusions) {
    const ageDays = Math.max(0, (now.getTime() - new Date(c.at).getTime()) / MS_PER_DAY);
    const w = W.personalPerConfusion * 0.5 ** (ageDays / W.personalHalfLifeDays);
    const key = confusionPairKey(c.targetKanaId, c.chosenKanaId);
    weights.set(key, (weights.get(key) ?? 0) + w);
  }
  for (const [key, w] of weights) weights.set(key, Math.min(W.personalCap, w));
  return weights;
}

export function optionLabel(kana: Kana, mode: McMode): string {
  return mode === 'recognition' ? kana.romaji : kana.char;
}

const bothScriptsActive = (ctx: DistractorContext) => ctx.activeScripts.size > 1;

/** When both scripts are active, recall and listening prompts name the target script ("hiragana for 'he'"). */
export function promptNamesScript(mode: McMode, ctx: DistractorContext): boolean {
  return mode !== 'recognition' && bothScriptsActive(ctx);
}

/**
 * Candidates for distractors (§6.1): introduced kana of the target's script,
 * plus introduced cross-script look-alikes of the target in recall/listening
 * when both scripts are active, except those that look identical (へ ヘ).
 * Excludes the target, its homophones (same script, same romaji) and
 * anything whose label repeats an earlier one.
 */
export function candidatePool(target: Kana, mode: McMode, ctx: DistractorContext): Kana[] {
  const allowCross = mode !== 'recognition' && bothScriptsActive(ctx);
  const labels = new Set([optionLabel(target, mode)]);
  const pool: Kana[] = [];
  for (const k of KANA) {
    if (k.id === target.id || !ctx.introducedKanaIds.has(k.id)) continue;
    const sameScript = k.script === target.script;
    if (sameScript && k.romaji === target.romaji) continue;
    if (!sameScript) {
      const rels = relationsBetween(target.id, k.id);
      if (!allowCross || !rels.has('cross') || rels.has('same')) continue;
    }
    const label = optionLabel(k, mode);
    if (labels.has(label)) continue;
    labels.add(label);
    pool.push(k);
  }
  return pool;
}

const MODE_RELATIONS: Record<McMode, Partial<Record<Relation, number>>> = {
  recognition: { visual1: W.visual1, visual2: W.visual2, dakuten: W.dakuten },
  recall: { visual1: W.visual1, visual2: W.visual2, sound: W.sound, dakuten: W.dakuten, cross: W.cross },
  listening: { sound: W.sound, dakuten: W.dakuten, visual1: W.visual1 * W.listeningVisual1Factor },
};

/**
 * Close-pool weight of a candidate for this mode: the strongest static
 * relation the mode uses, plus the personal confusion weight. 0 = not close.
 */
export function closeWeight(target: Kana, candidate: Kana, mode: McMode, ctx: DistractorContext): number {
  const weights = MODE_RELATIONS[mode];
  let base = 0;
  for (const r of relationsBetween(target.id, candidate.id)) base = Math.max(base, weights[r] ?? 0);
  return base + (ctx.confusionWeights.get(confusionPairKey(target.id, candidate.id)) ?? 0);
}

function weightedPick<T>(rng: Rng, items: { item: T; weight: number }[]): number {
  const total = items.reduce((s, x) => s + x.weight, 0);
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= items[i]!.weight;
    if (r < 0) return i;
  }
  return items.length - 1;
}

export interface DistractorPicks {
  close: Kana[];
  sameSet: Kana[];
  fill: Kana[];
}

/** Picks distractors by slot (§6.2): close (weighted), one same-set, then uniform fill. */
export function pickDistractors(
  target: DistractorTarget,
  mode: McMode,
  ctx: DistractorContext,
  rng: Rng,
  n = 4,
): DistractorPicks {
  const pool = candidatePool(target.kana, mode, ctx);
  const wanted = Math.min(n - 1, pool.length);
  const picked = new Set<string>();

  const close: Kana[] = [];
  const closeSlots = Math.min(wanted, target.state === 'Review' ? CLOSE_SLOTS.review : CLOSE_SLOTS.other);
  const closePool = pool
    .map((item) => ({ item, weight: closeWeight(target.kana, item, mode, ctx) }))
    .filter((x) => x.weight > 0);
  while (close.length < closeSlots && closePool.length > 0) {
    const { item } = closePool.splice(weightedPick(rng, closePool), 1)[0]!;
    close.push(item);
    picked.add(item.id);
  }

  const sameSet: Kana[] = [];
  if (picked.size < wanted) {
    const options = pool.filter((k) => k.setId === target.kana.setId && !picked.has(k.id));
    if (options.length > 0) {
      const k = options[Math.floor(rng() * options.length)]!;
      sameSet.push(k);
      picked.add(k.id);
    }
  }

  const rest = pool.filter((k) => !picked.has(k.id));
  const fill = shuffle(rng, rest).slice(0, wanted - picked.size);
  return { close, sameSet, fill };
}

/**
 * Multiple-choice options for a question (CLAUDE.md §6), shuffled. Normally
 * `n`; fewer when not enough introduced candidates exist. Only when the
 * target is the sole candidate (e.g. the very first character) is the result
 * a single, correct option.
 */
export function buildOptions(
  target: DistractorTarget,
  mode: McMode,
  ctx: DistractorContext,
  rng: Rng,
  n = 4,
): Option[] {
  const { close, sameSet, fill } = pickDistractors(target, mode, ctx, rng, n);
  const toOption = (k: Kana, correct: boolean): Option => ({ kanaId: k.id, label: optionLabel(k, mode), correct });
  return shuffle(rng, [toOption(target.kana, true), ...[...close, ...sameSet, ...fill].map((k) => toOption(k, false))]);
}

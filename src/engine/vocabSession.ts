import { VOCAB } from './config.ts';
import { type Rng, shuffle } from './rng.ts';
import { type VocabCard, type VocabSide, type VocabWord, testForm } from './vocab.ts';

// The steps of the two vocabulary sessions. Learn: a quick
// check of a few new words, then the ones that weren't known are shown and
// asked in both directions. Test: the due cards.

export type VocabStep =
  /** Before teaching: is the word known already? No feedback. */
  | { kind: 'check'; wordId: string }
  | { kind: 'intro'; wordId: string }
  /** `graded`: the answer updates the card (a card's first answer in a session). `form`: how it is asked (picked among four unless said). */
  | { kind: 'question'; wordId: string; side: VocabSide; graded: boolean; comebacks: number; form?: 'build' | 'type' };

export function checkSteps(batch: readonly VocabWord[]): VocabStep[] {
  return batch.map((w) => ({ kind: 'check', wordId: w.id }));
}

/** Groups of at most three, as even as possible (5 → 3 + 2). */
function groups<T>(items: readonly T[], max = 3): T[][] {
  const count = Math.ceil(items.length / max);
  const out: T[][] = [];
  let at = 0;
  for (let i = 0; i < count; i++) {
    const size = Math.ceil((items.length - at) / (count - i));
    out.push(items.slice(at, at + size));
    at += size;
  }
  return out;
}

/** Shuffled, but not starting with `after` where there is a choice. */
function shuffledAfter<T extends { wordId: string }>(rng: Rng, items: readonly T[], after: string | undefined): T[] {
  const out = shuffle(rng, items);
  if (out.length > 1 && out[0]!.wordId === after) out.push(out.shift()!);
  return out;
}

/**
 * What follows the check. Words that weren't known are shown a few at a
 * time and then asked for their meaning; after that every word of the batch
 * is asked the other way round. A known word's check answer was its first
 * "meaning" answer, so it isn't asked that again.
 */
export function teachSteps(batch: readonly VocabWord[], knownIds: ReadonlySet<string>, rng: Rng): VocabStep[] {
  const steps: VocabStep[] = [];
  const question = (w: VocabWord, side: VocabSide): VocabStep => ({ kind: 'question', wordId: w.id, side, graded: true, comebacks: 0 });
  for (const group of groups(batch.filter((w) => !knownIds.has(w.id)))) {
    for (const w of group) steps.push({ kind: 'intro', wordId: w.id });
    steps.push(...shuffledAfter(rng, group.map((w) => question(w, 'understand')), group.at(-1)?.id));
  }
  steps.push(...shuffledAfter(rng, batch.map((w) => question(w, 'produce')), steps.at(-1)?.wordId));
  return steps;
}

export function testSteps(cards: readonly VocabCard[]): VocabStep[] {
  // Whether a word is picked, built or typed is settled here: grading changes the card.
  return cards.map((c) => {
    const form = testForm(c);
    return { kind: 'question', wordId: c.wordId, side: c.side, graded: true, comebacks: 0, ...(form === 'pick' ? {} : { form }) };
  });
}

/**
 * After a wrong answer at `index`: the question comes back a few steps later,
 * ungraded, at most `maxComebacks` times; at the end if little is left.
 */
export function withComeback(steps: readonly VocabStep[], index: number): VocabStep[] {
  const step = steps[index];
  if (!step || step.kind !== 'question' || step.comebacks >= VOCAB.maxComebacks) return [...steps];
  const at = Math.min(steps.length, index + 1 + VOCAB.comebackGap);
  const again: VocabStep = { ...step, graded: false, comebacks: step.comebacks + 1 };
  return [...steps.slice(0, at), again, ...steps.slice(at)];
}

import { type Card, type Grade, State, createEmptyCard, fsrs, generatorParameters } from 'ts-fsrs';
import type { CardState, Rating, SerializedFsrsCard } from '../types.ts';
import { FSRS_PARAMS } from './config.ts';

// The only module that imports ts-fsrs (CLAUDE.md §5.1).

export const RATING = { Again: 1, Hard: 2, Good: 3, Easy: 4 } as const satisfies Record<string, Rating>;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const f = fsrs(
  generatorParameters({
    ...FSRS_PARAMS,
    learning_steps: [...FSRS_PARAMS.learning_steps],
    relearning_steps: [...FSRS_PARAMS.relearning_steps],
  }),
);

function toCard(s: SerializedFsrsCard): Card {
  return {
    ...s,
    due: new Date(s.due),
    state: State[s.state],
    last_review: s.last_review === undefined ? undefined : new Date(s.last_review),
  };
}

function fromCard(c: Card): SerializedFsrsCard {
  const s: SerializedFsrsCard = {
    due: c.due.toISOString(),
    stability: c.stability,
    difficulty: c.difficulty,
    elapsed_days: c.elapsed_days,
    scheduled_days: c.scheduled_days,
    learning_steps: c.learning_steps,
    reps: c.reps,
    lapses: c.lapses,
    state: State[c.state] as CardState,
  };
  if (c.last_review) s.last_review = c.last_review.toISOString();
  return s;
}

/** A brand-new card, due immediately. */
export function newFsrsCard(now: Date): SerializedFsrsCard {
  return fromCard(createEmptyCard(now));
}

/** Applies a review. Deterministic for a given card, rating and `now` (fuzz is seeded from them). */
export function reviewFsrsCard(card: SerializedFsrsCard, rating: Rating, now: Date): SerializedFsrsCard {
  return fromCard(f.next(toCard(card), now, rating as Grade).card);
}

export function isDue(card: SerializedFsrsCard, now: Date): boolean {
  return new Date(card.due).getTime() <= now.getTime();
}

/**
 * Probability of recall at `now`, in [0, 1]. New cards are 0. Unlike
 * ts-fsrs's get_retrievability, elapsed time is fractional days, so cards
 * reviewed minutes ago are distinguishable from ones reviewed hours ago.
 */
export function retrievability(card: SerializedFsrsCard, now: Date): number {
  if (card.state === 'New' || card.last_review === undefined) return 0;
  const elapsedDays = Math.max(0, (now.getTime() - new Date(card.last_review).getTime()) / MS_PER_DAY);
  return f.forgetting_curve(elapsedDays, card.stability);
}

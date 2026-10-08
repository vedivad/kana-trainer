// Fixtures shared by engine tests. Not imported by app code.
import type { CardRecord, CardState, IntroducedRecord, Mode, SerializedFsrsCard, SetUnlockRecord } from '../types.ts';
import { cardId } from './cards.ts';

export const NOW = new Date('2026-10-08T12:00:00Z');

const DAY = 24 * 60 * 60 * 1000;

export function daysFrom(now: Date, days: number): Date {
  return new Date(now.getTime() + days * DAY);
}

export interface FakeCardOptions {
  state?: CardState;
  stability?: number;
  /** Days until due (negative = overdue). */
  dueInDays?: number;
  lastReviewDaysAgo?: number;
  deleted?: boolean;
}

export function fakeFsrs(opts: FakeCardOptions = {}, now = NOW): SerializedFsrsCard {
  const { state = 'Review', stability = 10, dueInDays = 1, lastReviewDaysAgo = 1 } = opts;
  const s: SerializedFsrsCard = {
    due: daysFrom(now, dueInDays).toISOString(),
    stability: state === 'New' ? 0 : stability,
    difficulty: state === 'New' ? 0 : 5,
    elapsed_days: 0,
    scheduled_days: 0,
    learning_steps: 0,
    reps: state === 'New' ? 0 : 3,
    lapses: 0,
    state,
  };
  if (state !== 'New') s.last_review = daysFrom(now, -lastReviewDaysAgo).toISOString();
  return s;
}

export function fakeCard(kanaId: string, mode: Mode, opts: FakeCardOptions = {}, now = NOW): CardRecord {
  const iso = now.toISOString();
  const card: CardRecord = {
    id: cardId(kanaId, mode),
    kanaId,
    mode,
    fsrs: fakeFsrs(opts, now),
    createdAt: iso,
    updatedAt: iso,
  };
  if (opts.deleted) card.deletedAt = iso;
  return card;
}

export function introducedAt(kanaId: string, at: Date): IntroducedRecord {
  return { kanaId, at: at.toISOString(), updatedAt: at.toISOString() };
}

export function unlockRecord(setId: string, manual = false, at = NOW): SetUnlockRecord {
  return { setId, at: at.toISOString(), manual, updatedAt: at.toISOString() };
}

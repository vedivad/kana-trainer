import { describe, expect, it } from 'vitest';
import { SETS_BY_ID } from '../data/sets.ts';
import type { CardRecord, ConfusionRecord, Mode } from '../types.ts';
import { PRACTICE, SESSION } from './config.ts';
import { mulberry32 } from './rng.ts';
import { RATING, newFsrsCard, reviewFsrsCard } from './scheduler.ts';
import {
  type SessionItem,
  type TestInput,
  arrangeQueue,
  availableNewSets,
  buildLearnSession,
  buildPracticeSession,
  buildTestSession,
  dueTestCount,
  learnTarget,
  nextDueAt,
  partlyIntroducedSets,
  requeue,
  setsStartedToday,
  shouldRequeue,
} from './session.ts';
import { NOW, daysFrom, fakeCard, fakeFsrs, introducedAt } from './testing.ts';

const setKana = (setId: string) => SETS_BY_ID.get(setId)!.kanaIds;
const unlocked = (...ids: string[]) => new Set(ids);
const introducedSet = (setId: string, daysAgo: number) =>
  setKana(setId).map((id) => introducedAt(id, daysFrom(NOW, -daysAgo)));

function testInput(overrides: Partial<TestInput> = {}): TestInput {
  return { cards: [], settings: { maxReviewsPerDay: 200 }, reviewsDoneToday: 0, now: NOW, rng: mulberry32(1), ...overrides };
}

/** Due cards for each kana in each mode. */
function dueCards(kanaIds: readonly string[], modes: Mode[] = ['recognition', 'listening', 'recall']) {
  return kanaIds.flatMap((id) =>
    modes.map((m, i) => fakeCard(id, m, { dueInDays: -1, lastReviewDaysAgo: 3 + i, stability: 2 })),
  );
}

const intros = (q: SessionItem[]) => q.filter((i) => i.kind === 'intro').map((i) => i.kanaId);
const cardsOf = (q: SessionItem[]) => q.filter((i) => i.kind === 'card');

function minSameCharDistance(q: SessionItem[]): number {
  let min = Infinity;
  q.forEach((item, i) => {
    for (let j = i + 1; j < q.length; j++) {
      if (q[j]!.kanaId === item.kanaId) {
        min = Math.min(min, j - i);
        break;
      }
    }
  });
  return min;
}

describe('test sessions', () => {
  it('includes only live, due cards of enabled modes, across all sets', () => {
    const cards = [
      fakeCard('h-a', 'recognition', { dueInDays: -1 }),
      fakeCard('h-ka', 'recall', { dueInDays: -2 }),
      fakeCard('h-i', 'recognition', { dueInDays: 1 }),
      fakeCard('h-u', 'recognition', { dueInDays: -1, deleted: true }),
      fakeCard('h-e', 'listening', { dueInDays: -1 }),
    ];
    const q = buildTestSession(testInput({ cards, enabledModes: new Set(['recognition', 'recall']) }));
    expect(q.map((i) => i.kind === 'card' && i.cardId).sort()).toEqual(['h-a:recognition', 'h-ka:recall']);
    expect(intros(q)).toEqual([]);
  });

  it('caps reviews at maxReviewsPerDay minus reviews done today, keeping the lowest retrievability', () => {
    const ids = [...setKana('h-a-row'), ...setKana('h-ka-row')];
    const cards = ids.map((id, i) => fakeCard(id, 'recognition', { dueInDays: -1, stability: 5, lastReviewDaysAgo: 1 + i }));
    const q = buildTestSession(testInput({ cards, reviewsDoneToday: 195 }));
    // Longest since review → lowest retrievability.
    expect(new Set(q.map((i) => i.kanaId))).toEqual(new Set(ids.slice(-5)));
    expect(buildTestSession(testInput({ cards, reviewsDoneToday: 250 }))).toEqual([]);
    expect(dueTestCount({ cards, settings: { maxReviewsPerDay: 200 }, reviewsDoneToday: 195, now: NOW })).toBe(5);
    expect(dueTestCount({ cards, settings: { maxReviewsPerDay: 200 }, reviewsDoneToday: 0, now: NOW })).toBe(10);
  });

  it('reports when the next card becomes due', () => {
    const cards = [
      fakeCard('h-a', 'recognition', { dueInDays: 2 }),
      fakeCard('h-i', 'recognition', { dueInDays: 0.5 }),
      fakeCard('h-u', 'recognition', { dueInDays: 0.1, deleted: true }),
    ];
    expect(nextDueAt(cards)).toEqual(daysFrom(NOW, 0.5));
    expect(nextDueAt([])).toBeNull();
  });
});

describe('learn sessions', () => {
  it('teaches the earliest unlocked set by default', () => {
    const { set, queue } = buildLearnSession({ introduced: [], unlockedSetIds: unlocked('h-a-row', 'h-ka-row') });
    expect(set?.id).toBe('h-a-row');
    expect(intros(queue)).toEqual(setKana('h-a-row'));
  });

  it("teaches the learner's chosen set, falling back to the earliest if it is unavailable", () => {
    const introduced = introducedSet('h-a-row', 3);
    const sets = unlocked('h-a-row', 'h-ka-row', 'h-sa-row');
    expect(learnTarget(introduced, sets, 'h-sa-row')?.id).toBe('h-sa-row');
    expect(learnTarget(introduced, sets, 'h-ta-row')?.id).toBe('h-ka-row'); // locked
    expect(learnTarget(introduced, sets, 'h-a-row')?.id).toBe('h-ka-row'); // already learned
    expect(availableNewSets(introduced, sets).map((s) => s.id)).toEqual(['h-ka-row', 'h-sa-row']);
  });

  it('has no daily limit: another set can be learned on the same day', () => {
    const introduced = introducedSet('h-a-row', 0.1);
    expect(setsStartedToday(introduced, NOW)).toBe(1);
    const { set } = buildLearnSession({ introduced, unlockedSetIds: unlocked('h-a-row', 'h-ka-row') });
    expect(set?.id).toBe('h-ka-row');
  });

  it('finishes a partly introduced set first, whatever was chosen', () => {
    const introduced = ['h-a', 'h-i'].map((id) => introducedAt(id, daysFrom(NOW, -1)));
    expect(partlyIntroducedSets(introduced).map((s) => s.id)).toEqual(['h-a-row']);
    const { set, queue } = buildLearnSession({
      introduced,
      unlockedSetIds: unlocked('h-a-row', 'h-ka-row'),
      chosenSetId: 'h-ka-row',
    });
    expect(set?.id).toBe('h-a-row');
    expect(intros(queue)).toEqual(['h-u', 'h-e', 'h-o']);
  });

  it('returns nothing when no set is available', () => {
    expect(buildLearnSession({ introduced: introducedSet('h-a-row', 2), unlockedSetIds: unlocked('h-a-row') })).toEqual({
      set: null,
      queue: [],
    });
  });

  it('introduces large sets whole', () => {
    const { queue } = buildLearnSession({ introduced: [], unlockedSetIds: unlocked('h-combos-1') });
    expect(intros(queue)).toHaveLength(12);
  });

  it('follows each intro with its new cards of enabled modes, never before it', () => {
    const { queue } = buildLearnSession({ introduced: [], unlockedSetIds: unlocked('h-a-row'), enabledModes: new Set(['recognition']) });
    for (const kanaId of setKana('h-a-row')) {
      const introIdx = queue.findIndex((i) => i.kind === 'intro' && i.kanaId === kanaId);
      const cardIdx = queue.flatMap((i, idx) => (i.kind === 'card' && i.kanaId === kanaId ? [idx] : []));
      expect(cardIdx).toHaveLength(1);
      expect(cardIdx[0]).toBeGreaterThan(introIdx);
    }
    expect(cardsOf(queue).every((c) => c.isNew && c.mode === 'recognition')).toBe(true);
  });

  it('creates no listening card for を', () => {
    const { queue } = buildLearnSession({ introduced: [], unlockedSetIds: unlocked('h-wa-row') });
    expect(cardsOf(queue).filter((c) => c.kanaId === 'h-wo').map((c) => c.mode)).toEqual(['recognition']);
  });
});

describe('practice sessions', () => {
  const ids = [...setKana('h-a-row'), ...setKana('h-ka-row'), ...setKana('h-sa-row'), ...setKana('h-ta-row')];
  const strong = (id: string, mode: Mode = 'recognition') =>
    fakeCard(id, mode, { stability: 30, lastReviewDaysAgo: 1, dueInDays: 20 });

  it('draws up to PRACTICE.size MC cards from every set, whether due or not', () => {
    const cards = ids.flatMap((id) => [strong(id), strong(id, 'recall')]);
    const q = buildPracticeSession({ cards, confusions: [], now: NOW, rng: mulberry32(1) });
    expect(q).toHaveLength(PRACTICE.size);
    expect(new Set(q.map((i) => i.kind === 'card' && i.cardId)).size).toBe(PRACTICE.size);
    expect(intros(q)).toEqual([]);
    expect(minSameCharDistance(q)).toBeGreaterThanOrEqual(SESSION.hardSameCharDistance);
  });

  it('uses fewer questions when fewer cards exist, and skips deleted, disabled and non-MC cards', () => {
    const cards = [
      strong('h-a'),
      strong('h-i'),
      { ...strong('h-u'), deletedAt: NOW.toISOString() },
      strong('h-e', 'typed'),
      strong('h-o', 'listening'),
    ];
    const q = buildPracticeSession({ cards, confusions: [], enabledModes: new Set(['recognition', 'recall', 'typed']), now: NOW, rng: mulberry32(1) });
    expect(q.map((i) => i.kanaId).sort()).toEqual(['h-a', 'h-i']);
  });

  it('favours weak and often-confused characters (statistical)', () => {
    const weak = fakeCard('h-ka', 'recognition', { stability: 1, lastReviewDaysAgo: 10 });
    const confusedAt = NOW.toISOString();
    const confusions: ConfusionRecord[] = [1, 2, 3].map((n) => ({
      id: `c${n}`, targetKanaId: 'h-sa', chosenKanaId: 'h-ki', mode: 'recognition', at: confusedAt, updatedAt: confusedAt,
    }));
    const cards = [weak, ...ids.filter((id) => id !== 'h-ka').map((id) => strong(id))];
    let weakHits = 0;
    let confusedHits = 0;
    let baseline = 0;
    const runs = 1000;
    for (let seed = 1; seed <= runs; seed++) {
      const q = buildPracticeSession({ cards, confusions, now: NOW, rng: mulberry32(seed), size: 5 });
      const kana = new Set(q.map((i) => i.kanaId));
      if (kana.has('h-ka')) weakHits++;
      if (kana.has('h-sa')) confusedHits++;
      if (kana.has('h-to')) baseline++;
    }
    // 5 of 20 cards: an average card appears ~25% of the time; a strong one less.
    expect(baseline / runs).toBeLessThan(0.25);
    expect(weakHits / runs).toBeGreaterThan(0.55);
    expect(confusedHits / runs).toBeGreaterThan(0.55);
  });

  it('is deterministic for a fixed seed', () => {
    const cards = ids.map((id) => strong(id));
    const build = (seed: number) => buildPracticeSession({ cards, confusions: [], now: NOW, rng: mulberry32(seed) });
    expect(build(4)).toEqual(build(4));
    expect(build(4)).not.toEqual(build(5));
  });
});

describe('ordering', () => {
  it('keeps the same character ≥ 4 apart in a test when avoidable', () => {
    const ids = [...setKana('h-a-row'), ...setKana('h-ka-row'), ...setKana('h-sa-row')];
    const q = buildTestSession(testInput({ cards: dueCards(ids) }));
    expect(q).toHaveLength(45);
    expect(minSameCharDistance(q)).toBeGreaterThanOrEqual(SESSION.softSameCharDistance);
  });

  it('never puts the same character back to back across many random tests and learn sessions', () => {
    const pool = ['h-a-row', 'h-ka-row', 'h-sa-row', 'h-ta-row'].flatMap(setKana);
    const allModes: Mode[] = ['recognition', 'listening', 'recall', 'typed', 'writing'];
    for (let seed = 1; seed <= 200; seed++) {
      const rng = mulberry32(seed);
      const ids = pool.filter(() => rng() < 0.5).slice(0, 8 + Math.floor(rng() * 10));
      if (ids.length < 8) continue;
      const cards = ids.flatMap((id) =>
        allModes
          .slice(0, 1 + Math.floor(rng() * 5))
          .map((m) => fakeCard(id, m, { dueInDays: -rng() * 5, lastReviewDaysAgo: 1 + rng() * 9, stability: 1 + rng() * 9 })),
      );
      const q = buildTestSession(testInput({ cards, rng }));
      expect(minSameCharDistance(q), `test, seed ${seed}`).toBeGreaterThanOrEqual(SESSION.hardSameCharDistance);
    }
    for (const set of ['h-a-row', 'h-ya-row', 'h-wa-row', 'h-combos-1', 'k-extended']) {
      const { queue } = buildLearnSession({ introduced: [], unlockedSetIds: unlocked(set) });
      expect(minSameCharDistance(queue), set).toBeGreaterThanOrEqual(SESSION.hardSameCharDistance);
    }
  });

  it('avoids adjacency even when the soft distance is impossible', () => {
    const item = (kanaId: string, mode: Mode): SessionItem => ({
      kind: 'card', cardId: `${kanaId}:${mode}`, kanaId, mode, isNew: false,
    });
    const q = arrangeQueue([
      item('h-a', 'recognition'), item('h-a', 'listening'), item('h-a', 'recall'),
      item('h-i', 'recognition'), item('h-u', 'recognition'),
    ]);
    expect(q.map((i) => i.kanaId)).toEqual(['h-a', 'h-i', 'h-a', 'h-u', 'h-a']);
  });

  it('is deterministic for a fixed now and seed', () => {
    const ids = [...setKana('h-a-row'), ...setKana('h-ka-row')];
    const cards = ids.map((id) => ({ ...fakeCard(id, 'recall'), fsrs: newFsrsCard(daysFrom(NOW, -1)) }));
    const build = (seed: number) => buildTestSession(testInput({ cards, rng: mulberry32(seed) }));
    expect(build(42)).toEqual(build(42));
    // Equal-retrievability (new) cards are tie-broken by the rng.
    expect(build(42)).not.toEqual(build(7));
  });
});

describe('in-session requeue', () => {
  it('requeues Again and learning steps under 10 minutes, not longer intervals', () => {
    const fresh = newFsrsCard(NOW);
    expect(shouldRequeue(RATING.Again, reviewFsrsCard(fresh, RATING.Again, NOW), NOW)).toBe(true);
    expect(shouldRequeue(RATING.Hard, reviewFsrsCard(fresh, RATING.Hard, NOW), NOW)).toBe(true); // 6m step
    expect(shouldRequeue(RATING.Good, reviewFsrsCard(fresh, RATING.Good, NOW), NOW)).toBe(false); // 10m step
    const review = fakeFsrs({ state: 'Review', stability: 10, dueInDays: 0, lastReviewDaysAgo: 10 });
    expect(shouldRequeue(RATING.Good, reviewFsrsCard(review, RATING.Good, NOW), NOW)).toBe(false);
    expect(shouldRequeue(RATING.Again, reviewFsrsCard(review, RATING.Again, NOW), NOW)).toBe(true);
  });

  it('re-inserts an Again card 3–5 items later', () => {
    const ids = [...setKana('h-a-row'), ...setKana('h-ka-row'), ...setKana('h-sa-row')];
    const queue = buildTestSession(testInput({ cards: dueCards(ids) }));
    const rng = mulberry32(3);
    for (const current of [0, 5, 10, 20]) {
      const item = queue[current]! as Extract<SessionItem, { kind: 'card' }>;
      const next = requeue(queue, current, item, rng);
      expect(next).toHaveLength(queue.length + 1);
      const reinserted = next.findIndex((i, idx) => idx > current && i.kind === 'card' && i.cardId === item.cardId);
      const between = reinserted - current - 1;
      expect(between).toBeGreaterThanOrEqual(SESSION.requeueMinGap);
      expect(between).toBeLessThanOrEqual(SESSION.requeueMaxGap);
      expect(minSameCharDistance(next.slice(current + 1))).toBeGreaterThanOrEqual(2);
    }
  });

  it('appends at the end when fewer than 3 items remain', () => {
    const item: Extract<SessionItem, { kind: 'card' }> = {
      kind: 'card', cardId: 'h-a:recognition', kanaId: 'h-a', mode: 'recognition', isNew: true,
    };
    const queue: SessionItem[] = [item, { ...item, kanaId: 'h-i', cardId: 'h-i:recognition' }];
    const next = requeue(queue, 0, item, mulberry32(1));
    expect(next.map((i) => i.kanaId)).toEqual(['h-a', 'h-i', 'h-a']);
    expect(next[2]).toMatchObject({ isNew: false });
  });

  it('a card answered Again during a test comes back within the test', () => {
    const cards = dueCards([...setKana('h-a-row'), ...setKana('h-ka-row')], ['recognition']);
    const byId = new Map<string, CardRecord>(cards.map((c) => [c.id, c]));
    const rng = mulberry32(9);
    let queue = buildTestSession(testInput({ cards }));
    const first = queue[0]! as Extract<SessionItem, { kind: 'card' }>;
    const seen: string[] = [];
    for (let i = 0; i < queue.length; i++) {
      const item = queue[i]! as Extract<SessionItem, { kind: 'card' }>;
      seen.push(item.cardId);
      const now = new Date(NOW.getTime() + i * 10_000);
      const rating = item.cardId === first.cardId && seen.filter((s) => s === first.cardId).length === 1 ? RATING.Again : RATING.Good;
      const updated = reviewFsrsCard(byId.get(item.cardId)!.fsrs, rating, now);
      byId.set(item.cardId, { ...byId.get(item.cardId)!, fsrs: updated });
      if (shouldRequeue(rating, updated, now)) queue = requeue(queue, i, item, rng);
    }
    expect(seen.filter((s) => s === first.cardId)).toHaveLength(2);
    expect(seen).toHaveLength(11);
  });
});

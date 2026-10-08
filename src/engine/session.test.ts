import { describe, expect, it } from 'vitest';
import { SETS_BY_ID } from '../data/sets.ts';
import type { CardRecord, Mode } from '../types.ts';
import { SESSION } from './config.ts';
import { mulberry32 } from './rng.ts';
import { RATING, newFsrsCard, reviewFsrsCard } from './scheduler.ts';
import {
  type SessionInput,
  type SessionItem,
  arrangeQueue,
  availableNewSets,
  buildSession,
  requeue,
  shouldRequeue,
} from './session.ts';
import { NOW, daysFrom, fakeCard, fakeFsrs, introducedAt } from './testing.ts';

const setKana = (setId: string) => SETS_BY_ID.get(setId)!.kanaIds;

function input(overrides: Partial<SessionInput> = {}): SessionInput {
  return {
    cards: [],
    introduced: [],
    unlockedSetIds: new Set(['h-a-row']),
    settings: { newSetsPerDay: 1, maxReviewsPerDay: 200 },
    reviewsDoneToday: 0,
    now: NOW,
    rng: mulberry32(1),
    ...overrides,
  };
}

/** Due cards for each kana in each mode, plus their intro records from a week ago. */
function dueSetup(kanaIds: readonly string[], modes: Mode[] = ['recognition', 'listening', 'recall']) {
  const cards = kanaIds.flatMap((id) =>
    modes.map((m, i) => fakeCard(id, m, { dueInDays: -1, lastReviewDaysAgo: 3 + i, stability: 2 })),
  );
  const introduced = kanaIds.map((id) => introducedAt(id, daysFrom(NOW, -7)));
  return { cards, introduced };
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

describe('new characters (whole sets)', () => {
  const unlocked = (...ids: string[]) => new Set(ids);
  const introducedSet = (setId: string, daysAgo: number) =>
    setKana(setId).map((id) => introducedAt(id, daysFrom(NOW, -daysAgo)));

  it('introduces the whole earliest unlocked set', () => {
    expect(intros(buildSession(input()))).toEqual(setKana('h-a-row'));
    const q = buildSession(input({ unlockedSetIds: unlocked('h-a-row', 'h-ka-row') }));
    expect(intros(q)).toEqual(setKana('h-a-row'));
  });

  it('introduces large sets whole', () => {
    const q = buildSession(input({ unlockedSetIds: unlocked('h-combos-1') }));
    expect(intros(q)).toEqual(setKana('h-combos-1'));
    expect(intros(q)).toHaveLength(12);
  });

  it("introduces the learner's chosen set instead of the earliest", () => {
    const q = buildSession(input({ unlockedSetIds: unlocked('h-a-row', 'h-ka-row', 'h-sa-row'), chosenSetId: 'h-sa-row' }));
    expect(intros(q)).toEqual(setKana('h-sa-row'));
  });

  it('falls back to the earliest set if the chosen one is locked or already introduced', () => {
    const introduced = introducedSet('h-a-row', 3);
    const sets = unlocked('h-a-row', 'h-ka-row', 'h-sa-row');
    expect(intros(buildSession(input({ introduced, unlockedSetIds: sets, chosenSetId: 'h-ta-row' })))).toEqual(
      setKana('h-ka-row'),
    );
    expect(intros(buildSession(input({ introduced, unlockedSetIds: sets, chosenSetId: 'h-a-row' })))).toEqual(
      setKana('h-ka-row'),
    );
  });

  it('starts at most newSetsPerDay sets per day, counting sets started today', () => {
    const sets = unlocked('h-a-row', 'h-ka-row', 'h-sa-row');
    expect(intros(buildSession(input({ introduced: introducedSet('h-a-row', 0.1), unlockedSetIds: sets })))).toEqual([]);
    expect(intros(buildSession(input({ introduced: introducedSet('h-a-row', 1), unlockedSetIds: sets })))).toEqual(
      setKana('h-ka-row'),
    );
    const two = buildSession(input({ unlockedSetIds: sets, settings: { newSetsPerDay: 2, maxReviewsPerDay: 200 } }));
    expect(intros(two)).toEqual([...setKana('h-a-row'), ...setKana('h-ka-row')]);
  });

  it('finishes a partly introduced set first, without using the daily quota', () => {
    const sets = unlocked('h-a-row', 'h-ka-row');
    // Started yesterday: finish it, and today's set is still available.
    const yesterday = ['h-a', 'h-i'].map((id) => introducedAt(id, daysFrom(NOW, -1)));
    expect(intros(buildSession(input({ introduced: yesterday, unlockedSetIds: sets })))).toEqual([
      'h-u', 'h-e', 'h-o', ...setKana('h-ka-row'),
    ]);
    // Started today: finish it, and that was today's set.
    const today = ['h-a', 'h-i'].map((id) => introducedAt(id, daysFrom(NOW, -0.1)));
    expect(intros(buildSession(input({ introduced: today, unlockedSetIds: sets })))).toEqual(['h-u', 'h-e', 'h-o']);
  });

  it('never introduces locked sets', () => {
    const q = buildSession(input({ introduced: introducedSet('h-a-row', 2), unlockedSetIds: unlocked('h-a-row') }));
    expect(intros(q)).toEqual([]);
  });

  it('introduces nothing when the cap is 0', () => {
    expect(buildSession(input({ settings: { newSetsPerDay: 0, maxReviewsPerDay: 200 } }))).toEqual([]);
  });

  it('lists unlocked, not-yet-introduced sets for the Home picker', () => {
    const sets = unlocked('h-a-row', 'h-ka-row', 'h-sa-row');
    expect(availableNewSets([], sets).map((s) => s.id)).toEqual(['h-a-row', 'h-ka-row', 'h-sa-row']);
    const partly = [introducedAt('h-ka', NOW)];
    expect(availableNewSets([...introducedSet('h-a-row', 2), ...partly], sets).map((s) => s.id)).toEqual(['h-sa-row']);
  });

  it('follows each intro with its new cards, never before it', () => {
    const q = buildSession(input());
    for (const kanaId of setKana('h-a-row')) {
      const introIdx = q.findIndex((i) => i.kind === 'intro' && i.kanaId === kanaId);
      const cardIdx = q.flatMap((i, idx) => (i.kind === 'card' && i.kanaId === kanaId ? [idx] : []));
      expect(cardIdx).toHaveLength(2);
      for (const idx of cardIdx) expect(idx).toBeGreaterThan(introIdx);
    }
    expect(cardsOf(q).every((c) => c.isNew)).toBe(true);
  });

  it('only reviews and creates cards for enabled modes', () => {
    const cards = [fakeCard('h-ka', 'recognition', { dueInDays: -1 }), fakeCard('h-ki', 'listening', { dueInDays: -1 })];
    const introduced = setKana('h-ka-row').map((id) => introducedAt(id, daysFrom(NOW, -3)));
    const q = buildSession(input({ cards, introduced, enabledModes: new Set(['recognition', 'recall']) }));
    expect(cardsOf(q).every((c) => c.mode === 'recognition')).toBe(true);
    expect(cardsOf(q).map((c) => c.cardId)).toContain('h-ka:recognition');
    expect(cardsOf(q).filter((c) => c.isNew)).toHaveLength(5);
  });

  it('creates no listening card for を', () => {
    const q = buildSession(input({ unlockedSetIds: unlocked('h-wa-row') }));
    expect(cardsOf(q).filter((c) => c.kanaId === 'h-wo').map((c) => c.mode)).toEqual(['recognition']);
  });
});

describe('due reviews', () => {
  it('includes only live, due cards', () => {
    const cards = [
      fakeCard('h-a', 'recognition', { dueInDays: -1 }),
      fakeCard('h-i', 'recognition', { dueInDays: 1 }),
      fakeCard('h-u', 'recognition', { dueInDays: -1, deleted: true }),
    ];
    const q = buildSession(input({ cards, settings: { newSetsPerDay: 0, maxReviewsPerDay: 200 } }));
    expect(q.map((i) => i.kind === 'card' && i.cardId)).toEqual(['h-a:recognition']);
  });

  it('caps reviews at maxReviewsPerDay minus reviews done today, keeping the lowest retrievability', () => {
    const ids = [...setKana('h-a-row'), ...setKana('h-ka-row')];
    const cards = ids.map((id, i) => fakeCard(id, 'recognition', { dueInDays: -1, stability: 5, lastReviewDaysAgo: 1 + i }));
    const q = buildSession(
      input({ cards, reviewsDoneToday: 195, settings: { newSetsPerDay: 0, maxReviewsPerDay: 200 } }),
    );
    // Longest since review → lowest retrievability.
    expect(new Set(q.map((i) => i.kanaId))).toEqual(new Set(ids.slice(-5)));
    expect(buildSession(input({ cards, reviewsDoneToday: 250 })).filter((i) => i.kind === 'card' && !i.isNew)).toEqual([]);
  });

  it('interleaves new material through reviews instead of front-loading it', () => {
    const ids = [...setKana('h-ka-row'), ...setKana('h-sa-row'), ...setKana('h-ta-row'), ...setKana('h-na-row')];
    const { cards, introduced } = dueSetup(ids, ['recognition']);
    // 20 reviews + the a-row (5 intros, 10 new cards).
    const q = buildSession(input({ cards, introduced }));
    const introIdx = q.flatMap((i, idx) => (i.kind === 'intro' ? [idx] : []));
    expect(introIdx).toHaveLength(5);
    expect(introIdx[0]).toBeGreaterThanOrEqual(1);
    expect(introIdx[4]! - introIdx[0]!).toBeGreaterThanOrEqual(8);
    expect(introIdx[4]).toBeLessThan(q.length - 8);
  });
});

describe('ordering', () => {
  it('never puts the same character back to back, and keeps them ≥ 4 apart when avoidable', () => {
    const ids = [...setKana('h-a-row'), ...setKana('h-ka-row'), ...setKana('h-sa-row')];
    const { cards, introduced } = dueSetup(ids);
    const q = buildSession(input({ cards, introduced, unlockedSetIds: new Set(['h-a-row', 'h-ta-row']) }));
    expect(intros(q)).toHaveLength(5);
    expect(q).toHaveLength(15 * 3 + 5 * 3);
    expect(minSameCharDistance(q)).toBeGreaterThanOrEqual(SESSION.softSameCharDistance);
  });

  it('never puts the same character back to back across many random sessions', () => {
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
      const introduced = ids.map((id) => introducedAt(id, daysFrom(NOW, -7)));
      const q = buildSession(
        input({
          cards,
          introduced,
          unlockedSetIds: new Set(['h-a-row', 'h-ka-row', 'h-sa-row', 'h-ta-row', 'h-na-row']),
          settings: { newSetsPerDay: Math.floor(rng() * 3), maxReviewsPerDay: 200 },
          rng,
        }),
      );
      expect(minSameCharDistance(q), `seed ${seed}`).toBeGreaterThanOrEqual(SESSION.hardSameCharDistance);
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
    const introduced = ids.map((id) => introducedAt(id, daysFrom(NOW, -1)));
    const build = (seed: number) =>
      buildSession(input({ cards, introduced, unlockedSetIds: new Set(['h-a-row', 'h-ka-row', 'h-sa-row']), rng: mulberry32(seed) }));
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
    const { cards, introduced } = dueSetup(ids);
    const queue = buildSession(input({ cards, introduced, settings: { newSetsPerDay: 0, maxReviewsPerDay: 200 } }));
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

  it('a card answered Again during a session comes back within the session', () => {
    const { cards, introduced } = dueSetup([...setKana('h-a-row'), ...setKana('h-ka-row')], ['recognition']);
    const byId = new Map<string, CardRecord>(cards.map((c) => [c.id, c]));
    const rng = mulberry32(9);
    let queue = buildSession(input({ cards, introduced, settings: { newSetsPerDay: 0, maxReviewsPerDay: 200 } }));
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

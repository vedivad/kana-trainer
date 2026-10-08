import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SETS_BY_ID } from '../../data/sets.ts';
import { createCardRecord } from '../../engine/cards.ts';
import { mulberry32 } from '../../engine/rng.ts';
import { NOW, daysFrom, fakeFsrs } from '../../engine/testing.ts';
import {
  getCards,
  getConfusions,
  getIntroduced,
  getReviewLogs,
  getSetUnlocks,
  introduceKana,
  unlockSets,
} from '../../db/repo.ts';
import { type KanaDb, openDb } from '../../db/schema.ts';
import { ReviewSessionController, type SessionKind, type SessionView } from './ReviewSessionController.ts';
import { loadHomeState } from './appState.ts';

let db: KanaDb;
beforeEach(() => {
  db = openDb(`test-${crypto.randomUUID()}`);
});
afterEach(async () => {
  await db.delete();
});

const A_ROW = SETS_BY_ID.get('h-a-row')!.kanaIds;
const MODES = new Set(['recognition', 'recall'] as const);
const minutes = (m: number) => new Date(NOW.getTime() + m * 60_000);

/** A clock that advances 5 seconds per call. */
function steppingClock(start = NOW) {
  let t = start.getTime();
  return () => new Date((t += 5000));
}

function start(kind: SessionKind, opts: { at?: Date; seed?: number; chosenSetId?: string } = {}) {
  return ReviewSessionController.start(db, {
    kind,
    chosenSetId: opts.chosenSetId,
    clock: steppingClock(opts.at ?? NOW),
    rng: mulberry32(opts.seed ?? 1),
    enabledModes: MODES,
  });
}

type Active = Extract<SessionView, { status: 'active' }>;
type Policy = (view: Active, answeredBefore: number) => 'right' | 'wrong';

/** Plays a session to the end; returns every question's card key in order of appearance. */
async function play(controller: ReviewSessionController, policy: Policy = () => 'right') {
  const asked: string[] = [];
  for (let guard = 0; guard < 1000; guard++) {
    const view = controller.getView();
    if (view.status === 'done') {
      await controller.flush();
      return asked;
    }
    const { step } = view;
    if (step.kind === 'intro') controller.continueIntro();
    else if (step.feedback) controller.next();
    else {
      const key = `${step.kana.id}:${step.mode}`;
      const answeredBefore = asked.filter((k) => k === key).length;
      asked.push(key);
      const correctIndex = step.options.findIndex((o) => o.correct);
      const index = policy(view, answeredBefore) === 'right' ? correctIndex : (correctIndex + 1) % step.options.length;
      controller.answer(index, 1200);
    }
  }
  throw new Error('session did not finish');
}

/** Wrong on the first question asked, right otherwise. */
function wrongOnce(): Policy {
  let wrongKey: string | null = null;
  return (view, answeredBefore) => {
    if (view.step.kind !== 'question') return 'right';
    const key = `${view.step.kana.id}:${view.step.mode}`;
    wrongKey ??= key;
    return key === wrongKey && answeredBefore === 0 ? 'wrong' : 'right';
  };
}

describe('learn', () => {
  it('introduces the a-row, quizzes each new card, and leaves nothing due right after', async () => {
    const controller = await start('learn');
    const first = controller.getView();
    expect(first).toMatchObject({ kind: 'learn', title: 'Learn · a-row' });
    expect(first.status === 'active' && first.step.kind).toBe('intro');

    const asked = await play(controller);
    expect(asked.sort()).toEqual(A_ROW.map((id) => `${id}:recognition`).sort());
    expect(controller.getView()).toMatchObject({ status: 'done', summary: { reviewed: 5, correct: 5, introduced: 5 } });

    expect((await getIntroduced(db)).map((r) => r.kanaId).sort()).toEqual([...A_ROW].sort());
    const cards = await getCards(db);
    expect(cards.filter((c) => c.mode === 'recognition').every((c) => c.fsrs.reps === 1)).toBe(true);
    // A first Good gives stability ≈ 2.3 days ≥ 1, so recall unlocks, due from tomorrow.
    const recall = cards.filter((c) => c.mode === 'recall');
    expect(recall.map((c) => c.kanaId).sort()).toEqual([...A_ROW].sort());
    expect(recall.every((c) => c.fsrs.due === '2026-10-09T00:00:00.000Z')).toBe(true);
    expect(await getReviewLogs(db)).toHaveLength(5);
    expect((await getSetUnlocks(db)).map((r) => r.setId)).toEqual(['h-a-row']);

    const home = await loadHomeState(db, minutes(5), MODES);
    expect(home.dueCount).toBe(0);
    // The 10-minute learning step: a short test is due soon.
    expect(home.nextDueAt!.getTime()).toBeGreaterThan(minutes(5).getTime());
    expect(home.nextDueAt!.getTime()).toBeLessThan(minutes(15).getTime());
  });

  it('never shows a lone option in the first session', async () => {
    const controller = await start('learn', { seed: 2 });
    const optionCounts: number[] = [];
    controller.subscribe(() => {
      const v = controller.getView();
      if (v.status === 'active' && v.step.kind === 'question' && !v.step.feedback) optionCounts.push(v.step.options.length);
    });
    await play(controller);
    expect(optionCounts).toHaveLength(5);
    expect(Math.min(...optionCounts)).toBeGreaterThanOrEqual(2);
  });

  it('requeues a wrong answer and logs the confusion', async () => {
    const controller = await start('learn', { seed: 3 });
    const asked = await play(controller, wrongOnce());
    const counts = new Map<string, number>();
    for (const k of asked) counts.set(k, (counts.get(k) ?? 0) + 1);
    expect([...counts.values()].sort()).toEqual([1, 1, 1, 1, 2]);
    expect(controller.getView().summary).toMatchObject({ reviewed: 6, correct: 5 });
    expect(await getConfusions(db)).toHaveLength(1);
  });

  it('teaches the chosen set, even when a set was already started today', async () => {
    await introduceKana(db, 'h-a', [], minutes(-60));
    for (const id of A_ROW.slice(1)) await introduceKana(db, id, [], minutes(-60));
    await unlockSets(db, ['h-a-row', 'h-ka-row', 'h-sa-row'], true, minutes(-30));
    const controller = await start('learn', { chosenSetId: 'h-sa-row' });
    expect(controller.getView().title).toBe('Learn · sa-row');
    await play(controller);
    const today = (await getIntroduced(db)).filter((r) => r.at > NOW.toISOString()).map((r) => r.kanaId);
    expect(today.sort()).toEqual([...SETS_BY_ID.get('h-sa-row')!.kanaIds].sort());
  });
});

describe('test', () => {
  it('checks the cards learned earlier once their 10-minute step is due', async () => {
    await play(await start('learn'));
    const later = minutes(20);
    expect((await loadHomeState(db, later, MODES)).dueCount).toBe(5);

    const controller = await start('test', { at: later });
    expect(controller.getView()).toMatchObject({ kind: 'test', title: 'Test' });
    const asked = await play(controller);
    expect(asked.sort()).toEqual(A_ROW.map((id) => `${id}:recognition`).sort());
    expect(await getReviewLogs(db)).toHaveLength(10);
    expect((await getCards(db)).filter((c) => c.mode === 'recognition').every((c) => c.fsrs.state === 'Review')).toBe(true);
  });

  it('is empty when nothing is due', async () => {
    await play(await start('learn'));
    const controller = await start('test', { at: minutes(2) });
    expect(controller.getView()).toMatchObject({ status: 'done', summary: { reviewed: 0 } });
  });
});

describe('practice', () => {
  it("doesn't change any card or write review logs, but logs confusions and repeats misses", async () => {
    await play(await start('learn'));
    const cardsBefore = await getCards(db);
    const logsBefore = (await getReviewLogs(db)).length;

    const controller = await start('practice', { at: minutes(5), seed: 7 });
    expect(controller.getView()).toMatchObject({ kind: 'practice', title: 'Practice' });
    const asked = await play(controller, wrongOnce());

    // a-row recognition + recall cards (10) are all available to practice.
    expect(new Set(asked).size).toBe(10);
    expect(asked).toHaveLength(11); // the miss came back
    expect(await getCards(db)).toEqual(cardsBefore);
    expect(await getReviewLogs(db)).toHaveLength(logsBefore);
    expect(await getConfusions(db)).toHaveLength(1);
  });
});

describe('loadHomeState', () => {
  it('creates unlocked cards for enabled modes only (due tomorrow), and reports the due count', async () => {
    const strong = { ...createCardRecord('h-a', 'recognition', daysFrom(NOW, -5)), fsrs: fakeFsrs({ stability: 5, dueInDays: -1 }) };
    await introduceKana(db, 'h-a', [strong], daysFrom(NOW, -5));
    const home = await loadHomeState(db, NOW, MODES);
    // Recognition stability 5 unlocks recall and typed; typed and listening are not enabled.
    expect(home.cards.map((c) => c.id).sort()).toEqual(['h-a:recall', 'h-a:recognition']);
    expect((await getCards(db)).map((c) => c.id).sort()).toEqual(['h-a:recall', 'h-a:recognition']);
    expect(home.dueCount).toBe(1);
    expect(home.cards.find((c) => c.id === 'h-a:recall')!.fsrs.due).toBe('2026-10-09T00:00:00.000Z');
    expect(home.partlySets.map((s) => s.id)).toEqual(['h-a-row']);
    expect(home.setStatuses.get('h-a-row')).toBe('in-progress');
    expect(home.setStatuses.get('h-ka-row')).toBe('locked');
  });

  it('offers every unlocked, unstarted set to learn regardless of the suggested pace', async () => {
    for (const id of A_ROW) await introduceKana(db, id, [], minutes(-30));
    await unlockSets(db, ['h-a-row', 'h-ka-row', 'h-sa-row'], true, minutes(-10));
    const home = await loadHomeState(db, NOW, MODES);
    expect(home.setsStartedToday).toBe(1);
    expect(home.settings.newSetsPerDay).toBe(1);
    expect(home.availableSets.map((s) => s.id)).toEqual(['h-ka-row', 'h-sa-row']);
  });
});

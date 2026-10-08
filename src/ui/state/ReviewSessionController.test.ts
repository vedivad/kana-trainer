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
import { ReviewSessionController, type SessionView } from './ReviewSessionController.ts';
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

/** A clock that advances 5 seconds per call. */
function steppingClock(start = NOW) {
  let t = start.getTime();
  return () => new Date((t += 5000));
}

type Policy = (view: Extract<SessionView, { status: 'active' }>, answeredBefore: number) => 'right' | 'wrong';

/** Plays a session to the end; returns every question's card key in order of appearance. */
async function play(controller: ReviewSessionController, policy: Policy = () => 'right') {
  const asked: string[] = [];
  for (let guard = 0; guard < 1000; guard++) {
    const view = controller.getView();
    if (view.status === 'done') return asked;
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

describe('ReviewSessionController', () => {
  it('runs a first session: introduces the a-row and reviews each new card', async () => {
    const controller = await ReviewSessionController.start(db, { clock: steppingClock(), rng: mulberry32(1), enabledModes: MODES });
    const first = controller.getView();
    expect(first.status === 'active' && first.step.kind).toBe('intro');

    const asked = await play(controller);
    await controller.flush();

    expect(asked.sort()).toEqual(A_ROW.map((id) => `${id}:recognition`).sort());
    const view = controller.getView();
    expect(view).toMatchObject({ status: 'done', summary: { reviewed: 5, correct: 5, introduced: 5 } });

    expect((await getIntroduced(db)).map((r) => r.kanaId).sort()).toEqual([...A_ROW].sort());
    const cards = await getCards(db);
    const recognition = cards.filter((c) => c.mode === 'recognition');
    expect(recognition.map((c) => c.kanaId).sort()).toEqual([...A_ROW].sort());
    expect(recognition.every((c) => c.fsrs.reps === 1)).toBe(true);
    // A first Good gives FSRS stability ≈ 2.3 days ≥ 1, so recall unlocks right away,
    // as a new card due from tomorrow; listening is not enabled.
    const recall = cards.filter((c) => c.mode === 'recall');
    expect(recall.map((c) => c.kanaId).sort()).toEqual([...A_ROW].sort());
    expect(recall.every((c) => c.fsrs.state === 'New' && c.fsrs.due === '2026-10-09T00:00:00.000Z')).toBe(true);
    expect(cards).toHaveLength(10);

    // So right after the first session nothing more is due today.
    const home = await loadHomeState(db, new Date(NOW.getTime() + 5 * 60_000), MODES);
    expect(home.dueCount).toBe(0);
    expect(await getReviewLogs(db)).toHaveLength(5);
    expect((await getSetUnlocks(db)).map((r) => r.setId)).toEqual(['h-a-row']);
  });

  it('shows every question with real distractors, never a lone option, in the first session', async () => {
    const controller = await ReviewSessionController.start(db, { clock: steppingClock(), rng: mulberry32(2), enabledModes: MODES });
    const optionCounts: number[] = [];
    controller.subscribe(() => {
      const v = controller.getView();
      if (v.status === 'active' && v.step.kind === 'question' && !v.step.feedback) optionCounts.push(v.step.options.length);
    });
    await play(controller);
    expect(optionCounts.length).toBe(5);
    expect(Math.min(...optionCounts)).toBeGreaterThanOrEqual(2);
  });

  it('requeues a wrong answer, logs the confusion and asks the card again', async () => {
    const controller = await ReviewSessionController.start(db, { clock: steppingClock(), rng: mulberry32(3), enabledModes: MODES });
    let wrongKey: string | null = null;
    const asked = await play(controller, (view, answeredBefore) => {
      if (view.step.kind !== 'question') return 'right';
      const key = `${view.step.kana.id}:${view.step.mode}`;
      if (wrongKey === null) wrongKey = key;
      return key === wrongKey && answeredBefore === 0 ? 'wrong' : 'right';
    });
    await controller.flush();

    expect(asked.filter((k) => k === wrongKey)).toHaveLength(2);
    expect(controller.getView().summary).toMatchObject({ reviewed: 6, correct: 5 });
    const confusions = await getConfusions(db);
    expect(confusions).toHaveLength(1);
    expect(confusions[0]!.targetKanaId).toBe(wrongKey!.split(':')[0]);
    expect((await getReviewLogs(db)).filter((l) => !l.correct)).toHaveLength(1);
  });

  it('introduces the chosen set', async () => {
    // a-row learned earlier; ka-row and sa-row unlocked; learner picks sa-row.
    for (const id of A_ROW) await introduceKana(db, id, [], daysFrom(NOW, -10));
    await unlockSets(db, ['h-a-row', 'h-ka-row', 'h-sa-row'], true, daysFrom(NOW, -1));
    const controller = await ReviewSessionController.start(db, {
      chosenSetId: 'h-sa-row',
      clock: steppingClock(),
      rng: mulberry32(4),
      enabledModes: MODES,
    });
    await play(controller);
    await controller.flush();
    const introducedToday = (await getIntroduced(db)).filter((r) => r.at > NOW.toISOString()).map((r) => r.kanaId);
    expect(introducedToday.sort()).toEqual([...SETS_BY_ID.get('h-sa-row')!.kanaIds].sort());
  });
});

describe('syncDerivedState via loadHomeState', () => {
  it('creates unlocked cards for enabled modes only, and reports the due count', async () => {
    const strong = { ...createCardRecord('h-a', 'recognition', daysFrom(NOW, -5)), fsrs: fakeFsrs({ stability: 5, dueInDays: -1 }) };
    await introduceKana(db, 'h-a', [strong], daysFrom(NOW, -5));
    const home = await loadHomeState(db, NOW, MODES);
    // Recognition stability 5 unlocks recall and typed; typed is not enabled. Listening is not enabled.
    expect(home.cards.map((c) => c.id).sort()).toEqual(['h-a:recall', 'h-a:recognition']);
    expect((await getCards(db)).map((c) => c.id).sort()).toEqual(['h-a:recall', 'h-a:recognition']);
    // The recall card is created due tomorrow, so only recognition is due now.
    expect(home.dueCount).toBe(1);
    expect(home.cards.find((c) => c.id === 'h-a:recall')!.fsrs.due).toBe('2026-10-09T00:00:00.000Z');
    expect(home.partlySets.map((s) => s.id)).toEqual(['h-a-row']);
    expect(home.setStatuses.get('h-a-row')).toBe('in-progress');
    expect(home.setStatuses.get('h-ka-row')).toBe('locked');
  });
});

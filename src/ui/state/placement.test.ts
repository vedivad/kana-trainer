import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getKana } from '../../data/kana.ts';
import { SETS_BY_ID, setsForScript } from '../../data/sets.ts';
import { createCardRecord } from '../../engine/cards.ts';
import { mulberry32 } from '../../engine/rng.ts';
import { NOW } from '../../engine/testing.ts';
import { startOfLocalDay } from '../../engine/time.ts';
import { getCards, getIntroduced, getReviewLogs, getSetUnlocks, getSettings, introduceKana } from '../../db/repo.ts';
import { type KanaDb, openDb } from '../../db/schema.ts';
import { loadHomeState } from './appState.ts';
import { PlacementController, type PlacementView } from './PlacementController.ts';

let db: KanaDb;
beforeEach(() => {
  db = openDb(`test-${crypto.randomUUID()}`);
});
afterEach(async () => {
  await db.delete();
});

const MODES = new Set(['recognition', 'recall', 'listening', 'typed', 'writing'] as const);
const ids = (setId: string) => SETS_BY_ID.get(setId)!.kanaIds;
const BASIC = setsForScript('hiragana')
  .slice(0, 10)
  .map((s) => s.id);

/** A clock that advances 5 seconds per call. */
function steppingClock(start = NOW) {
  let t = start.getTime();
  return () => new Date((t += 5000));
}

const start = () => PlacementController.start(db, { clock: steppingClock(), rng: mulberry32(7), enabledModes: MODES });

type Done = Extract<PlacementView, { status: 'done' }>;

/** Types every character: right unless it is in `miss`; stops after `stopAfter` answers. */
async function run(controller: PlacementController, miss: ReadonlySet<string> = new Set(), stopAfter = Infinity): Promise<Done> {
  let answered = 0;
  for (let view = controller.getView(); view.status === 'check'; view = controller.getView()) {
    if (answered++ >= stopAfter) controller.stop();
    else if (miss.has(view.kana.id)) controller.submit('x', 1500);
    else controller.submit(` ${view.kana.romaji.toUpperCase()} `, 1500);
  }
  await controller.flush();
  const view = controller.getView();
  if (view.status !== 'done') throw new Error('not done');
  return view;
}

describe('PlacementController', () => {
  it('offers the active script’s sets with their open characters', async () => {
    for (const id of ['h-a', 'h-i']) await introduceKana(db, id, [createCardRecord(id, 'recognition', NOW)], NOW);
    const view = (await start()).getView();
    if (view.status !== 'pick') throw new Error('not picking');
    expect(view.script).toBe('hiragana');
    expect(view.sets).toHaveLength(18);
    expect(view.sets[0]).toMatchObject({ left: 3 });
    expect(view.sets[1]).toMatchObject({ left: 5 });
  });

  it('asks every open character of the chosen sets once, in a shuffled order', async () => {
    const controller = await start();
    controller.begin(['h-a-row', 'h-ka-row']);
    const asked: string[] = [];
    for (let view = controller.getView(); view.status === 'check'; view = controller.getView()) {
      expect(view.total).toBe(10);
      expect(view.position).toBe(asked.length + 1);
      asked.push(view.kana.id);
      controller.dontKnow();
    }
    expect([...asked].sort()).toEqual([...ids('h-a-row'), ...ids('h-ka-row')].sort());
    expect(asked).not.toEqual([...ids('h-a-row'), ...ids('h-ka-row')]);
  });

  it('introduces what was typed right, with cards that aren’t due today, and leaves the rest', async () => {
    const controller = await start();
    controller.begin(['h-a-row', 'h-ka-row']);
    const done = await run(controller, new Set(['h-ki', 'h-ke']));
    expect(done).toMatchObject({ known: 8, asked: 10, days: 1, saved: true, error: null });
    expect(done.nextSet?.id).toBe('h-ka-row');
    expect(done.wordCount).toBeGreaterThan(0);
    expect(done.sets.map((s) => s.set.id)).toEqual(['h-a-row', 'h-ka-row']);
    expect(done.sets[1]!.entries.map((e) => e.status)).toEqual(['known', 'left', 'known', 'left', 'known']);

    const introduced = await getIntroduced(db);
    expect(introduced.map((r) => r.kanaId).sort()).toEqual([...ids('h-a-row'), 'h-ka', 'h-ku', 'h-ko'].sort());
    expect(introduced.every((r) => r.placed === true)).toBe(true);

    const cards = await getCards(db);
    expect(cards).toHaveLength(8 * 4); // kana → romaji, romaji → kana, typing, listening
    const tomorrow = startOfLocalDay(NOW).getTime() + 86_400_000;
    for (const card of cards) {
      expect(new Date(card.fsrs.due).getTime()).toBeGreaterThanOrEqual(tomorrow);
      if (card.mode === 'recognition') expect(card.fsrs.state).toBe('Review');
      else expect(card.fsrs.state).toBe('New');
    }

    const logs = await getReviewLogs(db);
    expect(logs).toHaveLength(8);
    expect(logs.every((l) => l.correct && l.rating === 4 && l.cardId.endsWith(':recognition'))).toBe(true);
    expect(logs.find((l) => l.cardId === 'h-a:recognition')!.answer).toBe('a');

    const unlocks = await getSetUnlocks(db);
    expect(unlocks.map((u) => u.setId).sort()).toEqual(['h-a-row', 'h-ka-row', 'k-a-row']);
    expect(unlocks.find((u) => u.setId === 'h-ka-row')!.manual).toBe(true);
  });

  it('leaves Home without a test, with the missed set next and no advice to slow down', async () => {
    const controller = await start();
    controller.begin(BASIC);
    await run(controller, new Set(['h-nu', 'h-wo']));
    const home = await loadHomeState(db, new Date(NOW.getTime() + 3_600_000), MODES);
    expect(home.dueCount).toBe(0);
    expect(home.learnSet?.id).toBe('h-na-row');
    expect(home.finishing).toBe(true);
    expect(home.advice).toBeNull();
    expect(home.setsStartedToday).toBe(0);
    expect(home.hasLearned).toBe(true);
    expect(home.setStatuses.get('h-a-row')).toBe('in-progress');
    // Loading Home adds no cards: the check made every card the characters are entitled to.
    expect(await getCards(db)).toHaveLength(44 * 4);
  });

  it('spreads a whole script’s first tests over several days', async () => {
    const controller = await start();
    controller.begin(setsForScript('hiragana').map((s) => s.id));
    const done = await run(controller);
    expect(done).toMatchObject({ known: 104, asked: 104, days: 7, nextSet: null });
    const cards = (await getCards(db)).filter((c) => c.mode !== 'recognition');
    const perDay = new Map<number, Set<string>>();
    for (const card of cards) {
      const day = Math.round((new Date(card.fsrs.due).getTime() - startOfLocalDay(NOW).getTime()) / 86_400_000);
      if (!perDay.has(day)) perDay.set(day, new Set());
      perDay.get(day)!.add(card.kanaId);
    }
    expect([...perDay.keys()].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    for (const kana of perDay.values()) expect(kana.size).toBeLessThanOrEqual(15);
    // The first rows come first.
    expect(perDay.get(1)!.has('h-a')).toBe(true);
    expect(perDay.get(7)!.has('h-pyo')).toBe(true);
  });

  it('keeps what was typed right when stopped early', async () => {
    const controller = await start();
    controller.begin(['h-a-row', 'h-ka-row']);
    const done = await run(controller, new Set(), 4);
    expect(done).toMatchObject({ known: 4, asked: 10, saved: true });
    expect(await getIntroduced(db)).toHaveLength(4);
    expect(done.sets.flatMap((s) => s.entries).filter((e) => e.status === 'left')).toHaveLength(6);
  });

  it('stores nothing when nothing was typed right, or when the check is left', async () => {
    const none = await start();
    none.begin(['h-a-row']);
    const done = await run(none, new Set(ids('h-a-row')));
    expect(done).toMatchObject({ known: 0, asked: 5, days: 0, saved: true });
    expect(done.nextSet?.id).toBe('h-a-row');

    const left = await start();
    left.begin(['h-a-row']);
    left.submit(getKana((left.getView() as Extract<PlacementView, { status: 'check' }>).kana.id).romaji, 900);
    await left.flush();
    expect(await getIntroduced(db)).toHaveLength(0);
    expect(await getCards(db)).toHaveLength(0);
    // Only the first set's own, automatic unlock.
    expect((await getSetUnlocks(db)).filter((u) => u.manual)).toHaveLength(0);
  });

  it('checks the other script when it is chosen, and leaves it as the active one', async () => {
    const controller = await start();
    controller.chooseScript('katakana');
    const pick = controller.getView();
    if (pick.status !== 'pick') throw new Error('not picking');
    expect(pick.script).toBe('katakana');
    expect(pick.sets).toHaveLength(19);
    expect(pick.sets.every((s) => s.set.script === 'katakana')).toBe(true);

    controller.begin(['k-a-row', 'h-a-row']);
    const done = await run(controller);
    expect(done).toMatchObject({ script: 'katakana', known: 5, asked: 5, saved: true });
    expect(done.nextSet?.id).toBe('k-ka-row');
    expect((await getIntroduced(db)).map((r) => r.kanaId).sort()).toEqual([...ids('k-a-row')].sort());
    expect((await getSettings(db)).activeScript).toBe('katakana');
    const home = await loadHomeState(db, new Date(NOW.getTime() + 3_600_000), MODES);
    expect(home).toMatchObject({ script: 'katakana', hasLearned: true, katakanaNotice: false, dueCount: 0 });
  });

  it('keeps the active script when nothing was typed right in the other one', async () => {
    const controller = await start();
    controller.chooseScript('katakana');
    controller.begin(['k-a-row']);
    await run(controller, new Set(ids('k-a-row')));
    expect((await getSettings(db)).activeScript).toBe('hiragana');
  });

  it('can’t change script once the check has started', async () => {
    const controller = await start();
    controller.begin(['h-a-row']);
    controller.chooseScript('katakana');
    const view = controller.getView();
    expect(view.status).toBe('check');
    expect(view.script).toBe('hiragana');
  });

  it('skips characters introduced before, and ignores sets of the other script', async () => {
    for (const id of ['h-a', 'h-i']) await introduceKana(db, id, [createCardRecord(id, 'recognition', NOW)], NOW);
    const controller = await start();
    controller.begin(['h-a-row', 'k-a-row']);
    const done = await run(controller);
    expect(done).toMatchObject({ known: 3, asked: 3 });
    expect(done.sets).toHaveLength(1);
    expect(done.sets[0]!.entries.map((e) => e.status)).toEqual(['earlier', 'earlier', 'known', 'known', 'known']);
    const introduced = await getIntroduced(db);
    expect(introduced.filter((r) => r.placed).map((r) => r.kanaId).sort()).toEqual(['h-e', 'h-o', 'h-u']);

    const nothing = await start();
    nothing.begin(['h-a-row']);
    expect(nothing.getView().status).toBe('pick');
  });
});

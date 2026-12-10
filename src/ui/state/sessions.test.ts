import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SETS_BY_ID } from '../../data/sets.ts';
import { createCardRecord } from '../../engine/cards.ts';
import { mulberry32 } from '../../engine/rng.ts';
import { NOW, daysFrom, fakeFsrs } from '../../engine/testing.ts';
import {
  getCards,
  getConfusions,
  getGameRuns,
  getIntroduced,
  getReviewLogs,
  getSentenceAttempts,
  getSetUnlocks,
  getWordAttempts,
  introduceKana,
  saveSettings,
} from '../../db/repo.ts';
import { type KanaDb, openDb } from '../../db/schema.ts';
import { requiredKanaIds } from '../../engine/words.ts';
import { sentenceKanaIds } from '../../engine/sentences.ts';
import { setsForScript } from '../../data/sets.ts';
import { GameController } from './GameController.ts';
import { SentencePracticeController } from './SentencePracticeController.ts';
import { WordPracticeController } from './WordPracticeController.ts';
import { loadHomeState } from './appState.ts';
import type { SessionController, SessionKind, SessionView } from './sessionTypes.ts';
import { startSession } from './startSession.ts';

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
const sorted = (xs: readonly string[]) => [...xs].sort();

/** A clock that advances 5 seconds per call. */
function steppingClock(start = NOW) {
  let t = start.getTime();
  return () => new Date((t += 5000));
}

function start(kind: SessionKind, opts: { at?: Date; seed?: number } = {}) {
  return startSession(db, {
    kind,
    clock: steppingClock(opts.at ?? NOW),
    rng: mulberry32(opts.seed ?? 1),
    enabledModes: MODES,
  });
}

type Active = Extract<SessionView, { status: 'active' }>;
type CheckChoice = 'skip' | 'dontknow' | 'right' | 'wrong';
interface Policies {
  /** Quick check, per character and pass. Default: skip the check. */
  check?: (kanaId: string, pass: 'type' | 'pick') => CheckChoice;
  /** What to type for a right answer in pass 1 (default: the romaji). */
  typeRight?: (romaji: string) => string;
  /** Questions, given how often this question was answered before. Default: right. 'slow' = right after 5 s. */
  answer?: (view: Active, answeredBefore: number) => 'right' | 'wrong' | 'slow';
}

interface PlayLog {
  /** `${pass}:${kanaId}` for each quick-check step, in order. */
  checks: string[];
  intros: string[];
  /** `${kanaId}:${mode}` per question asked, with its label. */
  questions: { key: string; label?: string }[];
}

/** Plays a session to the end. */
async function play(
  controller: SessionController,
  { check = () => 'skip', answer = () => 'right', typeRight = (r) => r }: Policies = {},
) {
  const log: PlayLog = { checks: [], intros: [], questions: [] };
  for (let guard = 0; guard < 2000; guard++) {
    const view = controller.getView();
    if (view.status === 'done') {
      await controller.flush();
      return log;
    }
    const { step } = view;
    if (step.kind === 'check') {
      log.checks.push(`${step.pass}:${step.kana.id}`);
      const choice = check(step.kana.id, step.pass);
      if (choice === 'skip') controller.skipCheck();
      else if (choice === 'dontknow') controller.dontKnow();
      else if (step.pass === 'type') controller.submitTyped(choice === 'right' ? typeRight(step.kana.romaji) : 'xyz', 1500);
      else {
        const right = step.options.findIndex((o) => o.correct);
        controller.answer(choice === 'right' ? right : (right + 1) % step.options.length, 1200);
      }
    } else if (step.kind === 'overview') controller.continueOverview();
    else if (step.kind === 'intro') {
      log.intros.push(step.kana.id);
      controller.continueIntro();
    } else if (step.kind === 'rule') {
      log.intros.push(...step.newIds);
      controller.continueIntro();
    } else if (step.feedback) controller.next();
    else if (step.kind === 'writing') {
      const key = `${step.kana.id}:writing`;
      const before = log.questions.filter((q) => q.key === key).length;
      log.questions.push({ key });
      const choice = answer(view, before);
      controller.submitWriting({ corrections: choice === 'slow' ? 1 : 0, usedShowMe: choice === 'wrong' }, 8000);
    } else if (step.kind === 'typed') {
      const key = `${step.kana.id}:typed`;
      const before = log.questions.filter((q) => q.key === key).length;
      log.questions.push({ key });
      controller.submitTyped(answer(view, before) === 'wrong' ? 'xyz' : step.kana.romaji, 2000);
    } else {
      const key = `${step.kana.id}:${step.mode}`;
      const before = log.questions.filter((q) => q.key === key).length;
      log.questions.push({ key, label: step.label });
      const right = step.options.findIndex((o) => o.correct);
      const choice = answer(view, before);
      controller.answer(choice === 'wrong' ? (right + 1) % step.options.length : right, choice === 'slow' ? 5000 : 1200);
    }
  }
  throw new Error('session did not finish');
}

/** Wrong once on the first graded-looking question matching `pred`, right otherwise. */
function wrongOnceOn(pred: (view: Active) => boolean) {
  let done = false;
  return (view: Active) => {
    if (!done && pred(view)) {
      done = true;
      return 'wrong' as const;
    }
    return 'right' as const;
  };
}

describe('learn', () => {
  it('teaches a voiced row from one rule screen, with a graded answer per character', async () => {
    const base = setsForScript('hiragana').filter((s) => s.order <= 10).flatMap((s) => s.kanaIds);
    for (const id of base) await introduceKana(db, id, [], daysFrom(NOW, -5));
    const controller = await start('learn');
    expect(controller.getView()).toMatchObject({ title: 'Learn · ga-row' });
    controller.skipCheck();
    controller.continueOverview();
    const view = controller.getView();
    const gaRow = SETS_BY_ID.get('h-ga-row')!.kanaIds;
    expect(view.status === 'active' && view.step).toMatchObject({
      kind: 'rule',
      newIds: gaRow,
      rule: { mark: 'dakuten', from: 'k', to: 'g' },
    });

    const log = await play(controller);
    expect(log.intros).toEqual(gaRow);
    expect(new Set(log.questions.map((q) => q.label))).toEqual(new Set(['ga-row', 'Final round']));
    expect(controller.getView()).toMatchObject({ status: 'done', summary: { introduced: 5 } });
    expect(sorted((await getIntroduced(db)).map((r) => r.kanaId).filter((id) => gaRow.includes(id)))).toEqual(sorted(gaRow));
    expect(sorted((await getReviewLogs(db)).map((l) => l.cardId))).toEqual(sorted(gaRow.map((id) => `${id}:recognition`)));
  });

  it('teaches a new learner the whole a-row in groups, then a final round', async () => {
    const controller = await start('learn');
    const first = controller.getView();
    expect(first).toMatchObject({ kind: 'learn', title: 'Learn · a-row' });
    expect(first.status === 'active' && first.step.kind).toBe('check');

    const log = await play(controller);
    expect(sorted(log.intros)).toEqual(sorted(A_ROW));
    const labels = new Set(log.questions.map((q) => q.label));
    expect(labels).toEqual(new Set(['Group 1 of 2', 'Group 2 of 2', 'Final round']));
    expect(controller.getView()).toMatchObject({ status: 'done', summary: { introduced: 5, knownKanaIds: [] } });

    // Exactly one graded answer per character: the first kana → romaji question.
    const logs = await getReviewLogs(db);
    expect(sorted(logs.map((l) => l.cardId))).toEqual(sorted(A_ROW.map((id) => `${id}:recognition`)));
    const cards = await getCards(db);
    expect(cards.filter((c) => c.mode === 'recognition').every((c) => c.fsrs.reps === 1)).toBe(true);
    // A first Good gives stability ≈ 2.3 days ≥ 1, so recall unlocks, due from tomorrow.
    expect(cards.filter((c) => c.mode === 'recall').every((c) => c.fsrs.due === '2026-10-09T00:00:00.000Z')).toBe(true);
    // Only the first set of each script (katakana is open from the start): a-row isn't learned yet.
    expect((await getSetUnlocks(db)).map((r) => r.setId)).toEqual(['h-a-row', 'k-a-row']);

    const home = await loadHomeState(db, minutes(5), MODES);
    expect(home.dueCount).toBe(0);
    expect(home.nextDueAt!.getTime()).toBeLessThan(minutes(20).getTime());
  });

  it('skips teaching characters the quick check shows are known, and grades them by the check', async () => {
    const knows = new Set(['h-a', 'h-i']);
    const controller = await start('learn', { seed: 2 });
    let overview: Active['step'] | null = null;
    controller.subscribe(() => {
      const v = controller.getView();
      if (v.status === 'active' && v.step.kind === 'overview') overview = v.step;
    });
    const log = await play(controller, { check: (id) => (knows.has(id) ? 'right' : 'dontknow') });

    expect(overview).toMatchObject({ kind: 'overview', newCount: 3 });
    expect(sorted(log.intros)).toEqual(['h-e', 'h-o', 'h-u']);
    expect(controller.getView().summary).toMatchObject({ introduced: 5, knownKanaIds: expect.arrayContaining(['h-a', 'h-i']) });
    expect(sorted((await getIntroduced(db)).map((r) => r.kanaId))).toEqual(sorted(A_ROW));
    // Known characters are graded once, from the check; the rest once, from their first question.
    expect(sorted((await getReviewLogs(db)).map((l) => l.cardId))).toEqual(sorted(A_ROW.map((id) => `${id}:recognition`)));
    // Known characters still appear in the final round.
    const final = log.questions.filter((q) => q.label === 'Final round').map((q) => q.key.split(':')[0]!);
    expect(sorted(final)).toEqual(sorted(A_ROW));
  });

  it('needs both directions right to count a character as known', async () => {
    const controller = await start('learn', { seed: 3 });
    const log = await play(controller, { check: (id, pass) => (id === 'h-a' && pass === 'pick' ? 'wrong' : id === 'h-a' ? 'right' : 'dontknow') });
    expect(log.intros).toContain('h-a');
    expect(controller.getView().summary.knownKanaIds).toEqual([]);
  });

  it('types every character first, then picks only those typed right, in a different order', async () => {
    const knows = new Set(['h-a', 'h-u', 'h-o']);
    for (let seed = 1; seed <= 10; seed++) {
      await db.delete();
      db = openDb(`test-${crypto.randomUUID()}`);
      const controller = await start('learn', { seed });
      const log = await play(controller, { check: (id) => (knows.has(id) ? 'right' : 'wrong') });
      const typed = log.checks.filter((c) => c.startsWith('type:')).map((c) => c.slice(5));
      const picked = log.checks.filter((c) => c.startsWith('pick:')).map((c) => c.slice(5));
      expect(log.checks.slice(0, 5).every((c) => c.startsWith('type:'))).toBe(true);
      expect(sorted(typed)).toEqual(sorted(A_ROW));
      expect(sorted(picked)).toEqual(sorted([...knows]));
      expect(picked).not.toEqual(typed.filter((id) => knows.has(id)));
      expect(sorted(controller.getView().summary.knownKanaIds)).toEqual(sorted([...knows]));
    }
  });

  it('accepts typed answers regardless of case and surrounding spaces, and grades with them', async () => {
    const controller = await start('learn', { seed: 8 });
    await play(controller, { check: (id) => (id === 'h-e' ? 'right' : 'dontknow'), typeRight: (r) => `  ${r.toUpperCase()} ` });
    expect(controller.getView().summary.knownKanaIds).toEqual(['h-e']);
    const log = (await getReviewLogs(db)).find((l) => l.cardId === 'h-e:recognition')!;
    expect(log).toMatchObject({ answer: 'e', correct: true, rating: 3 });
  });

  it('ends after the overview when every character is known', async () => {
    const controller = await start('learn', { seed: 4 });
    const log = await play(controller, { check: () => 'right' });
    expect(log.intros).toEqual([]);
    expect(log.questions).toEqual([]);
    expect(controller.getView()).toMatchObject({ status: 'done', summary: { introduced: 5, reviewed: 0 } });
    expect(await getReviewLogs(db)).toHaveLength(5);
  });

  it('repeats a missed graded question within its group and grades it again', async () => {
    const controller = await start('learn', { seed: 5 });
    const isGradedFirst = (v: Active) => v.step.kind === 'question' && v.step.mode === 'recognition' && v.step.label === 'Group 1 of 2';
    const log = await play(controller, { answer: wrongOnceOn(isGradedFirst) });
    const missed = log.questions.find((q) => q.label === 'Group 1 of 2')!.key;
    expect(log.questions.filter((q) => q.key === missed && q.label === 'Group 1 of 2')).toHaveLength(2);
    expect(await getConfusions(db)).toHaveLength(1);
    expect((await getReviewLogs(db)).filter((l) => l.cardId === missed)).toHaveLength(2);
  });

  it('only logs a confusion for a missed ungraded question', async () => {
    const controller = await start('learn', { seed: 6 });
    const isFinal = (v: Active) => v.step.kind === 'question' && v.step.label === 'Final round';
    await play(controller, { answer: wrongOnceOn(isFinal) });
    expect(await getConfusions(db)).toHaveLength(1);
    expect(await getReviewLogs(db)).toHaveLength(5);
  });

  it('moves on to the next set in course order even before it unlocks, recording a manual unlock', async () => {
    await play(await start('learn'));
    const home = await loadHomeState(db, minutes(5), MODES);
    expect(home.learnSet?.id).toBe('h-ka-row');
    expect(home.advice).toMatchObject({ kind: 'learned-today', setsToday: [{ id: 'h-a-row' }] });
    expect(home.setsStartedToday).toBe(1);

    const controller = await start('learn', { at: minutes(6) });
    expect(controller.getView().title).toBe('Learn · ka-row');
    const log = await play(controller);
    expect(sorted(log.intros)).toEqual(sorted(SETS_BY_ID.get('h-ka-row')!.kanaIds));
    expect((await getSetUnlocks(db)).find((r) => r.setId === 'h-ka-row')).toMatchObject({ manual: true });
  });
});

describe('listening', () => {
  const WITH_LISTENING = new Set(['recognition', 'recall', 'listening'] as const);
  const startL = (kind: SessionKind, at: Date) =>
    startSession(db, { kind, clock: steppingClock(at), rng: mulberry32(21), enabledModes: WITH_LISTENING });

  it('creates listening cards when learning, and tests them with kana options', async () => {
    await play(await startL('learn', NOW));
    const listening = (await getCards(db)).filter((c) => c.mode === 'listening');
    expect(sorted(listening.map((c) => c.kanaId))).toEqual(sorted(A_ROW));

    const later = minutes(30);
    expect((await loadHomeState(db, later, WITH_LISTENING)).dueCount).toBe(10);
    const controller = await startL('test', later);
    const seen: { mode: string; labels: string[] }[] = [];
    const record = () => {
      const v = controller.getView();
      if (v.status === 'active' && v.step.kind === 'question' && !v.step.feedback) {
        seen.push({ mode: v.step.mode, labels: v.step.options.map((o) => o.label) });
      }
    };
    record(); // the first question is published before anyone subscribes
    controller.subscribe(record);
    await play(controller);
    const listeningQs = seen.filter((q) => q.mode === 'listening');
    expect(listeningQs).toHaveLength(5);
    for (const q of listeningQs) expect(q.labels.every((l) => /^[\u3040-\u309f]+$/.test(l))).toBe(true);
  });

  it('reports due cards held back by the daily review cap', async () => {
    await play(await startL('learn', NOW));
    const later = minutes(30);
    expect(await loadHomeState(db, later, WITH_LISTENING)).toMatchObject({ dueCount: 10, heldBackCount: 0 });
    await saveSettings(db, { maxReviewsPerDay: 1 }, NOW);
    expect(await loadHomeState(db, later, WITH_LISTENING)).toMatchObject({ dueCount: 0, heldBackCount: 10 });
  });

  it('skips listening cards while audio is off, but keeps them for later', async () => {
    await play(await startL('learn', NOW));
    await saveSettings(db, { audioEnabled: false }, NOW);
    const later = minutes(30);
    expect((await loadHomeState(db, later, WITH_LISTENING)).dueCount).toBe(5);
    const log = await play(await startL('test', later));
    expect(log.questions.every((q) => !q.key.endsWith(':listening'))).toBe(true);
    expect((await getCards(db)).filter((c) => c.mode === 'listening')).toHaveLength(5);
  });

  it('gives を no listening card', async () => {
    for (const set of ['h-a-row', 'h-ka-row', 'h-sa-row', 'h-ta-row', 'h-na-row', 'h-ha-row', 'h-ma-row', 'h-ya-row', 'h-ra-row']) {
      for (const id of SETS_BY_ID.get(set)!.kanaIds) await introduceKana(db, id, [], minutes(-60));
    }
    const controller = await startL('learn', NOW);
    expect(controller.getView().title).toBe('Learn · wa-row');
    await play(controller);
    const wa = (await getCards(db)).filter((c) => SETS_BY_ID.get('h-wa-row')!.kanaIds.includes(c.kanaId) && c.mode === 'listening');
    expect(sorted(wa.map((c) => c.kanaId))).toEqual(['h-n', 'h-wa']);
  });
});

describe('typed cards', () => {
  const WITH_TYPED = new Set(['recognition', 'recall', 'typed'] as const);
  /** あ and い introduced long ago; their typed cards are due, nothing else is. */
  async function setup() {
    for (const id of ['h-a', 'h-i', 'h-u']) {
      const solid = (mode: 'recognition' | 'recall') => ({ ...createCardRecord(id, mode, daysFrom(NOW, -20)), fsrs: fakeFsrs({ stability: 8, dueInDays: 5 }) });
      const typed = { ...createCardRecord(id, 'typed', daysFrom(NOW, -20)), fsrs: fakeFsrs({ stability: 4, dueInDays: -1 }) };
      await introduceKana(db, id, [solid('recognition'), solid('recall'), typed], daysFrom(NOW, -20));
    }
  }
  const startT = (seed = 1) => startSession(db, { kind: 'test', clock: steppingClock(), rng: mulberry32(seed), enabledModes: WITH_TYPED });

  it('asks typed cards in tests and grades the typed answer', async () => {
    await setup();
    const log = await play(await startT());
    expect(sorted(log.questions.map((q) => q.key))).toEqual(['h-a:typed', 'h-i:typed', 'h-u:typed']);
    const logs = await getReviewLogs(db);
    expect(logs.map((l) => [l.cardId, l.answer, l.correct, l.rating]).sort()).toEqual([
      ['h-a:typed', 'a', true, 3],
      ['h-i:typed', 'i', true, 3],
      ['h-u:typed', 'u', true, 3],
    ]);
  });

  it('logs typing another kana’s romaji as a confusion and brings the card back', async () => {
    await setup();
    const controller = await startT(2);
    let first: string | null = null;
    const typedAnswers: string[] = [];
    for (let guard = 0; guard < 50; guard++) {
      const v = controller.getView();
      if (v.status === 'done') break;
      if (v.step.kind !== 'typed') throw new Error('expected typed steps only');
      if (v.step.feedback) {
        controller.next();
        continue;
      }
      first ??= v.step.kana.id;
      // The first card: answer with a different vowel the first time.
      const wrong = v.step.kana.id === first && !typedAnswers.includes(`${first}:wrong`);
      const other = v.step.kana.romaji === 'a' ? 'i' : 'a';
      controller.submitTyped(wrong ? other : v.step.kana.romaji.toUpperCase(), 1500);
      typedAnswers.push(`${v.step.kana.id}:${wrong ? 'wrong' : 'right'}`);
    }
    await controller.flush();
    expect(typedAnswers.filter((a) => a.startsWith(`${first}:`))).toEqual([`${first}:wrong`, `${first}:right`]);
    const confusions = await getConfusions(db);
    expect(confusions).toHaveLength(1);
    expect(confusions[0]).toMatchObject({ targetKanaId: first, mode: 'typed' });
  });

  it('gives kana no typo leniency', async () => {
    await setup();
    const controller = await startT(3);
    const v = controller.getView();
    if (v.status !== 'active' || v.step.kind !== 'typed') throw new Error('expected a typed step');
    controller.submitTyped(`${v.step.kana.romaji}x`, 1500); // one letter off
    const after = controller.getView();
    expect(after.status === 'active' && after.step.kind === 'typed' && after.step.feedback).toMatchObject({ correct: false, rating: 1 });
  });
});

describe('writing cards', () => {
  const WITH_WRITING = new Set(['recognition', 'recall', 'writing'] as const);
  /** あ, い and う with solid recognition and recall cards (recall stability 8 days). */
  async function introduceSolid(writingDueInDays?: number) {
    for (const id of ['h-a', 'h-i', 'h-u']) {
      const solid = (mode: 'recognition' | 'recall') => ({ ...createCardRecord(id, mode, daysFrom(NOW, -20)), fsrs: fakeFsrs({ stability: 8, dueInDays: 5 }) });
      const cards = [solid('recognition'), solid('recall')];
      if (writingDueInDays !== undefined) {
        cards.push({ ...createCardRecord(id, 'writing', daysFrom(NOW, -20)), fsrs: fakeFsrs({ stability: 4, dueInDays: writingDueInDays }) });
      }
      await introduceKana(db, id, cards, daysFrom(NOW, -20));
    }
  }
  const startW = (seed = 1, at = NOW) => startSession(db, { kind: 'test', clock: steppingClock(at), rng: mulberry32(seed), enabledModes: WITH_WRITING });

  it('are created once recall is solid, due from the next day, for single kana only', async () => {
    await introduceSolid();
    await introduceKana(db, 'h-kya', [{ ...createCardRecord('h-kya', 'recall', daysFrom(NOW, -20)), fsrs: fakeFsrs({ stability: 8, dueInDays: 5 }) }], daysFrom(NOW, -20));
    const home = await loadHomeState(db, NOW, WITH_WRITING);
    expect(home.dueCount).toBe(0);
    const writing = (await getCards(db)).filter((c) => c.mode === 'writing');
    expect(sorted(writing.map((c) => c.kanaId))).toEqual(['h-a', 'h-i', 'h-u']);
    expect(new Set(writing.map((c) => c.fsrs.due))).toEqual(new Set([daysFrom(NOW, 1).toISOString().slice(0, 10) + 'T00:00:00.000Z']));
  });

  it('are graded by their corrections, and a "show me" card comes back', async () => {
    await introduceSolid(-1);
    const controller = await startW();
    const outcomes = new Map<string, { corrections: number; usedShowMe: boolean }>([
      ['h-a', { corrections: 0, usedShowMe: false }],
      ['h-i', { corrections: 2, usedShowMe: false }],
      ['h-u', { corrections: 0, usedShowMe: true }],
    ]);
    const asked: string[] = [];
    for (let guard = 0; guard < 20; guard++) {
      const view = controller.getView();
      if (view.status === 'done') break;
      const { step } = view;
      if (step.kind !== 'writing') throw new Error(`unexpected step ${step.kind}`);
      if (step.feedback) {
        controller.next();
        continue;
      }
      asked.push(step.kana.id);
      // The second time round, う is written cleanly.
      const outcome = asked.filter((id) => id === step.kana.id).length > 1 ? { corrections: 0, usedShowMe: false } : outcomes.get(step.kana.id)!;
      controller.submitWriting(outcome, 9000);
    }
    await controller.flush();
    expect(sorted(asked)).toEqual(['h-a', 'h-i', 'h-u', 'h-u']);
    const logs = (await getReviewLogs(db)).sort((a, b) => a.reviewedAt.localeCompare(b.reviewedAt));
    const byCard = (id: string) => logs.filter((l) => l.cardId === `${id}:writing`).map((l) => [l.rating, l.correct, l.answer]);
    expect(byCard('h-a')).toEqual([[3, true, 'corrections: 0']]);
    expect(byCard('h-i')).toEqual([[2, true, 'corrections: 2']]);
    expect(byCard('h-u')).toEqual([
      [1, false, 'show me'],
      [3, true, 'corrections: 0'],
    ]);
  });
});

describe('word practice', () => {
  /** The a-row and ka-row taught long ago (recognition and recall solid). */
  async function learnRows() {
    for (const id of [...A_ROW, ...SETS_BY_ID.get('h-ka-row')!.kanaIds]) {
      const solid = (mode: 'recognition' | 'recall') => ({ ...createCardRecord(id, mode, daysFrom(NOW, -20)), fsrs: fakeFsrs({ stability: 8, dueInDays: 5 }) });
      await introduceKana(db, id, [solid('recognition'), solid('recall')], daysFrom(NOW, -20));
    }
  }
  const startW = (seed = 1) => WordPracticeController.start(db, { clock: steppingClock(), rng: mulberry32(seed), enabledModes: MODES });

  it('is empty until a set has been learned', async () => {
    expect((await startW()).getView().status).toBe('empty');
    expect((await loadHomeState(db, NOW, MODES)).wordCount).toBe(0);
  });

  it('offers words right after a Learn session, built only from the taught characters', async () => {
    await play(await start('learn'));
    const home = await loadHomeState(db, minutes(5), MODES);
    expect(home.wordCount).toBe(9); // a-row only: あい, あお, いえ, いいえ, うえ, いい, ええ, おおい…
    const controller = await startW();
    const view = controller.getView();
    expect(view.status).toBe('active');
    if (view.status === 'active') expect(requiredKanaIds(view.word.kana).every((id) => A_ROW.includes(id))).toBe(true);
  });

  it('offers only words made of taught characters, logs every attempt, and changes no card', async () => {
    await learnRows();
    expect((await loadHomeState(db, NOW, MODES)).wordCount).toBe(26);
    const cardsBefore = await getCards(db);
    const controller = await startW();
    const allowed = new Set([...A_ROW, ...SETS_BY_ID.get('h-ka-row')!.kanaIds]);
    let i = 0;
    for (let guard = 0; guard < 50; guard++) {
      const v = controller.getView();
      if (v.status !== 'active') break;
      if (v.feedback) {
        controller.next();
        continue;
      }
      expect(requiredKanaIds(v.word.kana).every((id) => allowed.has(id)), v.word.kana).toBe(true);
      if (i++ === 0) controller.dontKnow();
      else controller.submit(` ${v.word.romaji.toUpperCase()} `);
    }
    await controller.flush();
    const view = controller.getView();
    expect(view.status).toBe('done');
    if (view.status !== 'done') return;
    expect(view.results).toHaveLength(10);
    expect(view.results.filter((r) => r.correct)).toHaveLength(9);
    const attempts = await getWordAttempts(db);
    expect(attempts).toHaveLength(10);
    expect(attempts.filter((a) => !a.correct).map((a) => a.answer)).toEqual(['']);
    expect(await getCards(db)).toEqual(cardsBefore);
  });

  it('accepts a one-letter typo only in words of 4+ letters', async () => {
    await learnRows();
    const controller = await startW(5);
    for (let guard = 0; guard < 50; guard++) {
      const v = controller.getView();
      if (v.status !== 'active') break;
      if (v.feedback) {
        const expectTypo = v.word.romaji.length >= 4;
        expect(v.feedback, v.word.romaji).toMatchObject({ correct: expectTypo, exact: false });
        controller.next();
        continue;
      }
      controller.submit(`${v.word.romaji}x`); // one letter off
    }
  });
});

describe('learn advice', () => {
  it('nudges after a messy session once the pace allows another set, and says nothing after a clean one', async () => {
    const isGraded = (v: Active) => v.step.kind === 'question' && v.step.label === 'Group 1 of 2' && v.step.mode === 'recognition';
    await play(await start('learn'), { answer: wrongOnceOn(isGraded) });
    // Same day: the pace note wins.
    expect((await loadHomeState(db, minutes(5), MODES)).advice).toMatchObject({ kind: 'learned-today' });
    // Next day: the miss is still recent, so the a-row is "still shaky".
    const nextDay = daysFrom(NOW, 1);
    expect((await loadHomeState(db, nextDay, MODES)).advice).toMatchObject({ kind: 'shaky', previousSet: { id: 'h-a-row' }, slips: 1 });
  });

  it('says nothing the next day after a clean session', async () => {
    await play(await start('learn'));
    expect((await loadHomeState(db, daysFrom(NOW, 1), MODES)).advice).toBeNull();
  });
});

describe('katakana mode', () => {
  it('is open from the start, with one line of advice until it is begun', async () => {
    expect((await loadHomeState(db, NOW, MODES)).katakanaNotice).toBe(false); // hiragana mode
    await saveSettings(db, { activeScript: 'katakana' }, NOW);
    const home = await loadHomeState(db, NOW, MODES);
    expect(home.script).toBe('katakana');
    expect(home.learnSet?.id).toBe('k-a-row');
    expect(home.setStatuses.get('k-a-row')).toBe('new');
    expect(home.katakanaNotice).toBe(true);

    await play(await start('learn', { at: minutes(1) }));
    expect((await loadHomeState(db, minutes(30), MODES)).katakanaNotice).toBe(false);
  });

  it('is a separate course: its own Learn, Test and Practice', async () => {
    await play(await start('learn'));
    await saveSettings(db, { activeScript: 'katakana' }, NOW);

    const fresh = await loadHomeState(db, minutes(1), MODES);
    expect(fresh).toMatchObject({ script: 'katakana', learnSet: { id: 'k-a-row' }, advice: null, hasLearned: false, setsStartedToday: 0 });

    const controller = await start('learn', { at: minutes(2) });
    expect(controller.getView().title).toBe('Learn · a-row');
    const log = await play(controller);
    expect(log.intros.every((id) => id.startsWith('k-'))).toBe(true);

    // 30 minutes later both scripts have a test due; each mode only tests its own.
    const later = minutes(30);
    const home = await loadHomeState(db, later, MODES);
    expect(home).toMatchObject({ script: 'katakana', dueCount: 5 });
    const test = await play(await start('test', { at: later }));
    expect(test.questions.every((q) => q.key.startsWith('k-'))).toBe(true);
    const practice = await play(await start('practice', { at: minutes(40) }));
    expect(practice.questions.every((q) => q.key.startsWith('k-'))).toBe(true);
  });
});

describe('test', () => {
  it('checks the cards learned earlier once their 10-minute step is due', async () => {
    await play(await start('learn'));
    const later = minutes(30);
    expect((await loadHomeState(db, later, MODES)).dueCount).toBe(5);

    const controller = await start('test', { at: later });
    expect(controller.getView()).toMatchObject({ kind: 'test', title: 'Test' });
    const log = await play(controller);
    expect(sorted(log.questions.map((q) => q.key))).toEqual(sorted(A_ROW.map((id) => `${id}:recognition`)));
    expect(await getReviewLogs(db)).toHaveLength(10);
    expect((await getCards(db)).filter((c) => c.mode === 'recognition').every((c) => c.fsrs.state === 'Review')).toBe(true);
  });

  it('brings a missed card back once; a slow correct answer does not bring it back again', async () => {
    await play(await start('learn'));
    const controller = await start('test', { at: minutes(30), seed: 11 });
    let target: string | null = null;
    const log = await play(controller, {
      answer: (view, before) => {
        if (view.step.kind !== 'question') return 'right';
        const key = `${view.step.kana.id}:${view.step.mode}`;
        target ??= key;
        if (key !== target) return 'right';
        return before === 0 ? 'wrong' : 'slow';
      },
    });
    const keys = log.questions.map((q) => q.key);
    expect(keys.filter((k) => k === target)).toHaveLength(2);
    for (let i = 1; i < keys.length; i++) expect(keys[i]).not.toBe(keys[i - 1]);
  });

  it('brings a card that keeps being missed back at most twice, never twice in a row', async () => {
    await play(await start('learn'));
    await play(await start('learn', { at: minutes(2) })); // ka-row too: 10 cards, room for comebacks
    const controller = await start('test', { at: minutes(30), seed: 12 });
    let target: string | null = null;
    const log = await play(controller, {
      answer: (view) => {
        if (view.step.kind !== 'question') return 'right';
        const key = `${view.step.kana.id}:${view.step.mode}`;
        target ??= key;
        return key === target ? 'wrong' : 'right';
      },
    });
    const keys = log.questions.map((q) => q.key);
    expect(keys.filter((k) => k === target)).toHaveLength(3);
    for (let i = 1; i < keys.length; i++) expect(keys[i]).not.toBe(keys[i - 1]);
  });

  it('is empty when nothing is due', async () => {
    await play(await start('learn'));
    const controller = await start('test', { at: minutes(5) });
    expect(controller.getView()).toMatchObject({ status: 'done', summary: { reviewed: 0 } });
  });
});

describe('practice', () => {
  it("doesn't change any card or write review logs, but logs confusions and repeats misses", async () => {
    await play(await start('learn'));
    const cardsBefore = await getCards(db);
    const logsBefore = (await getReviewLogs(db)).length;
    const confusionsBefore = (await getConfusions(db)).length;

    const controller = await start('practice', { at: minutes(5), seed: 7 });
    expect(controller.getView()).toMatchObject({ kind: 'practice', title: 'Practice' });
    const log = await play(controller, { answer: wrongOnceOn(() => true) });

    const keys = log.questions.map((q) => q.key);
    expect(new Set(keys).size).toBe(10); // a-row recognition + recall cards
    expect(keys).toHaveLength(11); // the miss came back
    expect(await getCards(db)).toEqual(cardsBefore);
    expect(await getReviewLogs(db)).toHaveLength(logsBefore);
    expect(await getConfusions(db)).toHaveLength(confusionsBefore + 1);
  });
});

describe('practice question types', () => {
  const ALL = new Set(['recognition', 'recall', 'listening', 'typed', 'writing'] as const);
  const startP = (seed = 1) =>
    startSession(db, { kind: 'practice', clock: steppingClock(minutes(5)), rng: mulberry32(seed), enabledModes: ALL });

  it('asks only the chosen types, writing and typing included, right after learning a set', async () => {
    await play(await start('learn'));
    await loadHomeState(db, minutes(5), ALL); // creates cards for modes the learn session didn't enable
    const cardsBefore = await getCards(db);
    const logsBefore = (await getReviewLogs(db)).length;

    await saveSettings(db, { practiceModes: ['writing'] }, NOW);
    const writing = await play(await startP());
    expect(new Set(writing.questions.map((q) => q.key.split(':')[1]))).toEqual(new Set(['writing']));
    expect(sorted(writing.questions.map((q) => q.key.split(':')[0]!))).toEqual(sorted(A_ROW));

    await saveSettings(db, { practiceModes: ['typed', 'recognition'] }, NOW);
    const typed = await play(await startP(2));
    expect(new Set(typed.questions.map((q) => q.key.split(':')[1]))).toEqual(new Set(['typed', 'recognition']));

    // Practice never touches scheduling: no new cards, no review logs.
    expect(await getCards(db)).toEqual(cardsBefore);
    expect(await getReviewLogs(db)).toHaveLength(logsBefore);
  });

  it('leaves out writing for combos and listening for homophones', async () => {
    for (const id of ['h-kya', 'h-wo']) await introduceKana(db, id, [createCardRecord(id, 'recognition', NOW)], NOW);
    await saveSettings(db, { practiceModes: ['writing', 'listening'] }, NOW);
    const log = await play(await startP());
    expect(sorted(log.questions.map((q) => q.key))).toEqual(['h-kya:listening', 'h-wo:writing']);
  });
});

describe('custom practice', () => {
  it('practises chosen sets, taught or not, and saves nothing but confusions', async () => {
    await play(await start('learn')); // a-row taught
    const cardsBefore = await getCards(db);
    const logsBefore = (await getReviewLogs(db)).length;
    const confusionsBefore = (await getConfusions(db)).length;

    const sets = ['h-ka-row', 'h-sa-row'];
    const allowed = new Set(sets.flatMap((id) => SETS_BY_ID.get(id)!.kanaIds));
    const controller = await startSession(db, {
      kind: 'practice',
      sets,
      clock: steppingClock(minutes(5)),
      rng: mulberry32(3),
      enabledModes: MODES,
    });
    expect(controller.getView()).toMatchObject({ kind: 'practice', title: 'Practice · ka-row, sa-row' });

    const options = new Set<string>();
    const wrongOnce = wrongOnceOn(() => true);
    const log = await play(controller, {
      answer: (v) => {
        if (v.step.kind === 'question') for (const o of v.step.options) options.add(o.kanaId);
        return wrongOnce(v);
      },
    });
    const asked = new Set(log.questions.map((q) => q.key.split(':')[0]!));
    expect([...asked].every((id) => allowed.has(id))).toBe(true);
    expect(asked.size).toBeGreaterThan(5); // both sets show up
    // Options: the chosen sets plus what was taught (a-row), nothing else.
    expect([...options].every((id) => allowed.has(id) || A_ROW.includes(id))).toBe(true);

    expect(await getCards(db)).toEqual(cardsBefore);
    expect(await getIntroduced(db)).toHaveLength(A_ROW.length);
    expect(await getReviewLogs(db)).toHaveLength(logsBefore);
    expect(await getConfusions(db)).toHaveLength(confusionsBefore + 1);
  });

  it('ignores sets of the other script', async () => {
    const controller = await startSession(db, {
      kind: 'practice',
      sets: ['k-a-row', 'h-ka-row'],
      clock: steppingClock(),
      rng: mulberry32(2),
      enabledModes: MODES,
    });
    expect(controller.getView()).toMatchObject({ title: 'Practice · ka-row' });
    const log = await play(controller);
    expect(log.questions.every((q) => q.key.startsWith('h-k'))).toBe(true);
  });

  it('works before anything has been learned', async () => {
    await saveSettings(db, { activeScript: 'katakana' }, NOW);
    const controller = await startSession(db, {
      kind: 'practice',
      sets: ['k-ka-row'],
      clock: steppingClock(),
      rng: mulberry32(1),
      enabledModes: MODES,
    });
    const log = await play(controller);
    expect(log.questions.length).toBe(10); // 5 characters × recognition + recall
    expect(log.questions.every((q) => q.key.startsWith('k-k'))).toBe(true);
    expect(await getCards(db)).toEqual([]);
  });
});

describe('loadHomeState', () => {
  it('creates unlocked cards for enabled modes only (due tomorrow), and reports the due count', async () => {
    const strong = { ...createCardRecord('h-a', 'recognition', daysFrom(NOW, -5)), fsrs: fakeFsrs({ stability: 5, dueInDays: -1 }) };
    await introduceKana(db, 'h-a', [strong], daysFrom(NOW, -5));
    const home = await loadHomeState(db, NOW, MODES);
    // Recognition stability 5 unlocks recall and typed; typed and listening are not enabled.
    expect(sorted(home.cards.map((c) => c.id))).toEqual(['h-a:recall', 'h-a:recognition']);
    expect(sorted((await getCards(db)).map((c) => c.id))).toEqual(['h-a:recall', 'h-a:recognition']);
    expect(home.dueCount).toBe(1);
    expect(home.cards.find((c) => c.id === 'h-a:recall')!.fsrs.due).toBe('2026-10-09T00:00:00.000Z');
    expect(home).toMatchObject({ learnSet: { id: 'h-a-row' }, finishing: true });
    expect(home.setStatuses.get('h-a-row')).toBe('in-progress');
    expect(home.setStatuses.get('h-ka-row')).toBe('locked');
  });

  it('suggests the next set regardless of the suggested pace', async () => {
    for (const id of A_ROW) await introduceKana(db, id, [], minutes(-30));
    const home = await loadHomeState(db, NOW, MODES);
    expect(home).toMatchObject({ setsStartedToday: 1, learnSet: { id: 'h-ka-row' }, finishing: false });
    expect(home.settings.newSetsPerDay).toBe(1);
  });
});

describe('sentence reading', () => {
  /** The first `n` hiragana sets, taught long ago. */
  async function learnSets(n: number) {
    for (const set of setsForScript('hiragana').slice(0, n)) {
      for (const id of set.kanaIds) {
        const solid = (mode: 'recognition' | 'recall') => ({ ...createCardRecord(id, mode, daysFrom(NOW, -20)), fsrs: fakeFsrs({ stability: 8, dueInDays: 5 }) });
        await introduceKana(db, id, [solid('recognition'), solid('recall')], daysFrom(NOW, -20));
      }
    }
  }
  const startS = (seed = 1, hasClip = (_id: string) => true) =>
    SentencePracticeController.start(db, { clock: steppingClock(), rng: mulberry32(seed), enabledModes: MODES, hasClip });

  /** Answers every item: typed ones with `type(romaji)`, heard ones by picking `listen(item)`. Returns the feedback per item. */
  async function playRound(
    controller: SentencePracticeController,
    type: (romaji: string) => string = (r) => r,
    listen: (target: string, options: string[]) => string = (t) => t,
  ) {
    const feedback: { romaji: string; typed: string; particleSlip: boolean; correct: boolean }[] = [];
    for (let guard = 0; guard < 50; guard++) {
      const v = controller.getView();
      if (v.status !== 'active') break;
      if (v.feedback) {
        feedback.push({ romaji: v.item.sentence.romaji, typed: v.feedback.answer, particleSlip: v.feedback.particleSlip, correct: v.feedback.correct });
        controller.next();
      } else if (v.item.mode === 'type') controller.submit(type(v.item.sentence.romaji));
      else controller.pick(listen(v.item.sentence.id, v.item.options.map((o) => o.id)));
    }
    await controller.flush();
    return { view: controller.getView(), feedback };
  }

  it('is empty until a sentence is readable, naming the set that unlocks the first one', async () => {
    const view = (await startS()).getView();
    expect(view).toMatchObject({ status: 'empty', script: 'hiragana' });
    if (view.status === 'empty') expect(view.unlockSet?.name).toBe('ha-row');
  });

  it('offers only readable sentences, mixes typing and listening, logs every attempt and changes no card', async () => {
    await learnSets(13);
    const known = new Set(setsForScript('hiragana').slice(0, 13).flatMap((s) => s.kanaIds));
    const cardsBefore = await getCards(db);
    const controller = await startS(3);
    const seen: { id: string; mode: string }[] = [];
    for (let guard = 0; guard < 50; guard++) {
      const v = controller.getView();
      if (v.status !== 'active') break;
      if (v.feedback) {
        expect(v.feedback.correct).toBe(true);
        controller.next();
        continue;
      }
      const { item } = v;
      expect(sentenceKanaIds(item.sentence.kana).every((id) => known.has(id)), item.sentence.kana).toBe(true);
      seen.push({ id: item.sentence.id, mode: item.mode });
      if (item.mode === 'type') controller.submit(item.sentence.romaji.replace(/ /g, '').toUpperCase() + '.');
      else {
        expect(item.options.map((o) => o.id)).toContain(item.sentence.id);
        expect(item.options.length).toBeGreaterThanOrEqual(2);
        for (const o of item.options) expect(sentenceKanaIds(o.kana).every((id) => known.has(id)), o.kana).toBe(true);
        controller.pick(item.sentence.id);
      }
    }
    await controller.flush();
    expect(seen).toHaveLength(10);
    expect(new Set(seen.map((s) => s.mode))).toEqual(new Set(['type', 'listen']));
    const attempts = (await getSentenceAttempts(db)).sort((a, b) => a.at.localeCompare(b.at));
    expect(attempts.map((a) => [a.sentenceId, a.mode, a.correct])).toEqual(seen.map((s) => [s.id, s.mode, true]));
    expect(await getCards(db)).toEqual(cardsBefore);
  });

  it('only types when sentences have no clip or audio is off', async () => {
    await learnSets(13);
    const noClips = (await playRound(await startS(3, () => false))).view;
    expect(noClips.status === 'done' && noClips.results.every((r) => r.mode === 'type')).toBe(true);
    await saveSettings(db, { audioEnabled: false }, NOW);
    const silent = (await playRound(await startS(3))).view;
    expect(silent.status === 'done' && silent.results.every((r) => r.mode === 'type')).toBe(true);
  });

  it('grades wrong answers, flags particles typed as spelled, and logs what was answered', async () => {
    await learnSets(13);
    // Particles typed as spelled where there are any, else a wrong word.
    const slip = (r: string) => r.replace(/\bwa\b/g, 'ha').replace(/\bo\b/g, 'wo').replace(/\be\b/g, 'he');
    const { view, feedback } = await playRound(
      await startS(3, () => false),
      (r) => (slip(r) !== r ? slip(r) : `${r} nope`),
    );
    expect(view.status === 'done' && view.results.every((r) => !r.correct)).toBe(true);
    for (const f of feedback) expect(f.particleSlip, f.romaji).toBe(slip(f.romaji) !== f.romaji);
    expect(feedback.some((f) => f.particleSlip)).toBe(true);

    const picked = await playRound(await startS(3), (r) => `${r} nope`, (target, options) => options.find((o) => o !== target)!);
    expect(picked.view.status === 'done' && picked.view.results.every((r) => !r.correct)).toBe(true);
    const attempts = await getSentenceAttempts(db);
    for (const a of attempts.filter((x) => x.mode === 'listen')) expect(a.answer).not.toBe(a.sentenceId);
  });
});

describe('falling-kana game', () => {
  const startG = (effects: string[] = []) =>
    GameController.start(db, {
      clock: steppingClock(),
      rng: mulberry32(5),
      enabledModes: MODES,
      sfx: { play: (e) => effects.push(e), unlock: () => {} },
    });

  /** Advances until something is falling. */
  function untilFalling(controller: GameController) {
    for (let i = 0; i < 100; i++) {
      const v = controller.getView();
      if (v.status === 'playing' && v.game.fallers.length > 0) return v.game.fallers;
      controller.frame(0.1);
    }
    throw new Error('nothing fell');
  }

  it('is empty until something has been introduced', async () => {
    expect((await startG()).getView()).toEqual({ status: 'empty', script: 'hiragana' });
  });

  it('drops only introduced kana, clears typed ones, logs wrong answers as confusions and saves the game', async () => {
    for (const id of A_ROW) await introduceKana(db, id, [createCardRecord(id, 'recognition', minutes(-60))], minutes(-60));
    await introduceKana(db, 'h-ka', [], minutes(-60));
    const effects: string[] = [];
    const controller = await startG(effects);
    // (Loading creates h-ka's cards, introduced without any; that's the app's sync, not the game.)
    const cardsBefore = await getCards(db);
    expect(controller.getView()).toMatchObject({ status: 'ready', best: null });
    controller.begin();

    const [first] = untilFalling(controller);
    expect([...A_ROW, 'h-ka']).toContain(first!.refId);
    for (const ch of first!.romaji) controller.type(ch);
    let v = controller.getView();
    expect(v.status === 'playing' && v.game.cleared).toBe(1);

    // "ka" when か isn't falling is a wrong answer.
    const falling = untilFalling(controller);
    const typedWrong = !falling.some((f) => f.refId === 'h-ka');
    // Logged only when it's clear which falling kana it was for (none of a-row is related to か).
    const logged = typedWrong && falling.length === 1;
    if (typedWrong) {
      controller.type('k');
      controller.type('a');
      v = controller.getView();
      expect(v.status === 'playing' && v.effects.some((e) => e.kind === 'wrong' && e.kana.id === 'h-ka')).toBe(true);
    }

    controller.pause();
    controller.frame(100);
    expect(controller.getView().status).toBe('paused');
    controller.resume();

    // Let everything land.
    for (let i = 0; i < 2000 && controller.getView().status === 'playing'; i++) controller.frame(0.1);
    await controller.flush();
    v = controller.getView();
    expect(v).toMatchObject({ status: 'over', newBest: true });
    expect(effects[0]).toBe('pop');
    expect(effects.filter((e) => e === 'land')).toHaveLength(3);
    expect(effects.includes('miss')).toBe(typedWrong);
    expect(effects.at(-1)).toBe('best');

    const runs = await getGameRuns(db);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ script: 'hiragana', level: 1, missed: 3 });
    expect(runs[0]!.cleared).toBeGreaterThanOrEqual(1);
    const confusions = await getConfusions(db);
    expect(confusions).toHaveLength(logged ? 1 : 0);
    for (const c of confusions) expect(c).toMatchObject({ chosenKanaId: 'h-ka', mode: 'typed' });
    expect(await getCards(db)).toEqual(cardsBefore);

    expect((await startG()).getView()).toMatchObject({ status: 'ready', best: runs[0]!.score });
    const home = await loadHomeState(db, NOW, MODES);
    expect(home.bestGameScore).toBe(runs[0]!.score);
  });

  it('plays effects only while they are on, and the switch saves the setting', async () => {
    for (const id of A_ROW) await introduceKana(db, id, [], minutes(-60));
    await saveSettings(db, { soundEffects: false }, NOW);
    const effects: string[] = [];
    const controller = await startG(effects);
    expect(controller.getView()).toMatchObject({ audio: { enabled: true, effects: false } });
    controller.begin();
    const [first] = untilFalling(controller);
    for (const ch of first!.romaji) controller.type(ch);
    expect(effects).toEqual([]);

    controller.setEffects(true);
    const [next] = untilFalling(controller);
    for (const ch of next!.romaji) controller.type(ch);
    expect(effects).toEqual(['pop']);
    await controller.flush();
    expect((await loadHomeState(db, NOW, MODES)).settings.soundEffects).toBe(true);
  });

  it('keeps effects with the voice switched off', async () => {
    for (const id of A_ROW) await introduceKana(db, id, [], minutes(-60));
    await saveSettings(db, { audioEnabled: false }, NOW);
    const effects: string[] = [];
    const controller = await startG(effects);
    expect(controller.getView()).toMatchObject({ audio: { enabled: false, effects: true } });
    controller.begin();
    const [first] = untilFalling(controller);
    for (const ch of first!.romaji) controller.type(ch);
    expect(effects).toEqual(['pop']);
  });
});

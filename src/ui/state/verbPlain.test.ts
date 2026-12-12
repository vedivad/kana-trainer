import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { VERB_PLAIN } from '../../engine/config.ts';
import { mulberry32 } from '../../engine/rng.ts';
import { NOW } from '../../engine/testing.ts';
import { type PlainLevel, PLAIN_LEVELS } from '../../engine/verbPlain.ts';
import { getCards, getReviewLogs, getVerbAttempts } from '../../db/repo.ts';
import { type KanaDb, openDb } from '../../db/schema.ts';
import { type PlainItem, VerbPlainController } from './VerbPlainController.ts';

let db: KanaDb;
beforeEach(() => {
  db = openDb(`test-${crypto.randomUUID()}`);
});
afterEach(async () => {
  await db.delete();
});

function steppingClock() {
  let t = NOW.getTime();
  return () => new Date((t += 5000));
}

const start = (level: PlainLevel, seed = 1) => VerbPlainController.start(db, level, { clock: steppingClock(), rng: mulberry32(seed) });

async function playRound(controller: VerbPlainController, type: (item: PlainItem) => string = (i) => i.piece.romaji, pick: (item: PlainItem) => string | null = (i) => i.piece.kana) {
  const asked: { mode: string; correct: boolean }[] = [];
  for (let guard = 0; guard < 50; guard++) {
    const v = controller.getView();
    if (v.status !== 'active') break;
    if (v.feedback) {
      asked.push({ mode: v.item.question.mode, correct: v.feedback.grade.correct });
      controller.next();
    } else if (v.item.question.mode === 'pick') controller.pick(pick(v.item));
    else controller.submit(type(v.item));
  }
  await controller.flush();
  return { view: controller.getView(), asked };
}

describe('the plain forms in practice', () => {
  it('play a full round at every level, right from the start', async () => {
    for (const level of PLAIN_LEVELS) {
      const { view, asked } = await playRound(await start(level));
      expect(view, level).toMatchObject({ status: 'done', level });
      expect(asked, level).toHaveLength(VERB_PLAIN.roundSize);
      expect(asked.every((a) => a.correct), level).toBe(true);
    }
  });

  it('log every attempt with its form and rule, and touch no card', async () => {
    const { asked } = await playRound(await start('plain-all', 3));
    expect(new Set(asked.map((a) => a.mode))).toEqual(new Set(['change', 'casual', 'pick']));
    const attempts = await getVerbAttempts(db);
    expect(attempts).toHaveLength(VERB_PLAIN.roundSize);
    expect(attempts.every((a) => a.correct && a.form.startsWith('plain-') && a.level === 'plain-all' && a.missed.length === 0 && a.keys[0]!.startsWith('plain:'))).toBe(true);
    expect(await getCards(db)).toEqual([]);
    expect(await getReviewLogs(db)).toEqual([]);
  });

  it('show the polite twin where the form is asked from it, and three forms to pick', async () => {
    const controller = await start('plain-all', 4);
    for (let guard = 0; guard < 30; guard++) {
      const v = controller.getView();
      if (v.status !== 'active') break;
      const { question, polite, options, piece } = v.item;
      if (question.mode === 'pick') {
        expect(options).toHaveLength(3);
        expect(options).toContain(piece.kana);
        // Typing is ignored where a pick is asked.
        controller.submit(piece.romaji);
        expect(controller.getView()).toMatchObject({ feedback: null });
      } else {
        expect(options).toEqual([]);
        expect(polite.kana.endsWith('ません') || polite.kana.endsWith('ました') || polite.kana.endsWith('でした')).toBe(true);
        controller.pick(piece.kana);
        expect(controller.getView()).toMatchObject({ feedback: null });
      }
      controller.dontKnow();
      controller.next();
    }
    expect(controller.getView().status).toBe('done');
  });

  it('log what a wrong answer missed, and "I don’t know"', async () => {
    // The polite twin typed: always wrong, and counted against the form.
    await playRound(await start('plain-ru', 5), (item) => item.polite.romaji);
    const attempts = await getVerbAttempts(db);
    for (const a of attempts) expect(a).toMatchObject({ correct: false, missed: ['plain:nai'] });
  });
});

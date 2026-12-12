import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { VERB_TE } from '../../engine/config.ts';
import { mulberry32 } from '../../engine/rng.ts';
import { NOW } from '../../engine/testing.ts';
import { type TeLevel, TE_LEVELS, TE_RULE_INFO } from '../../engine/verbTe.ts';
import { getCards, getReviewLogs, getVerbAttempts } from '../../db/repo.ts';
import { type KanaDb, openDb } from '../../db/schema.ts';
import { type TeItem, VerbTeController } from './VerbTeController.ts';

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

const start = (level: TeLevel, seed = 1) => VerbTeController.start(db, level, { clock: steppingClock(), rng: mulberry32(seed) });

async function playRound(
  controller: VerbTeController,
  type: (item: TeItem) => string = (i) => i.piece.romaji,
  ending: (item: TeItem) => string | null = (i) => TE_RULE_INFO[i.piece.rule].to,
) {
  const asked: { mode: string; correct: boolean }[] = [];
  for (let guard = 0; guard < 50; guard++) {
    const v = controller.getView();
    if (v.status !== 'active') break;
    if (v.feedback) {
      asked.push({ mode: v.item.question.mode, correct: v.feedback.grade.correct });
      controller.next();
    } else if (v.item.question.mode === 'ending') controller.pick(ending(v.item));
    else controller.submit(type(v.item));
  }
  await controller.flush();
  return { view: controller.getView(), asked };
}

describe('the て-form in practice', () => {
  it('needs no characters learned: a full round at every level, right from the start', async () => {
    for (const level of TE_LEVELS) {
      const { view, asked } = await playRound(await start(level));
      expect(view, level).toMatchObject({ status: 'done', level });
      expect(asked, level).toHaveLength(VERB_TE.roundSize);
      expect(asked.every((a) => a.correct), level).toBe(true);
    }
  });

  it('logs every attempt with its rule, and touches no card', async () => {
    const { asked } = await playRound(await start('te-all', 3));
    expect(new Set(asked.map((a) => a.mode))).toEqual(new Set(['change', 'ending']));
    const attempts = await getVerbAttempts(db);
    expect(attempts).toHaveLength(VERB_TE.roundSize);
    expect(attempts.every((a) => a.correct && a.form === 'te' && a.level === 'te-all' && a.missed.length === 0 && a.keys[0]!.startsWith('te:'))).toBe(true);
    expect(await getCards(db)).toEqual([]);
    expect(await getReviewLogs(db)).toEqual([]);
  });

  it('logs the rule a wrong answer or a wrong pick missed, and "I don’t know"', async () => {
    // The dictionary form typed back, and always て picked: right only for る-verbs.
    await playRound(await start('te-all', 5), (item) => item.dictionary.romaji, () => 'て');
    const controller = await start('te-all', 6);
    controller.dontKnow();
    await controller.flush();
    const attempts = await getVerbAttempts(db);
    for (const a of attempts.filter((x) => x.mode === 'change')) expect(a).toMatchObject({ correct: false, missed: a.keys });
    const picks = attempts.filter((a) => a.mode === 'ending' && a.answer !== '');
    expect(picks.length).toBeGreaterThan(0);
    for (const a of picks) expect(a.missed).toEqual(a.correct ? [] : a.keys);
    expect(attempts.filter((a) => a.answer === '')).toHaveLength(1);
  });

  it('takes typing only where the form is asked, and a pick only where the ending is', async () => {
    const controller = await start('te-all', 4);
    for (let guard = 0; guard < 30; guard++) {
      const v = controller.getView();
      if (v.status !== 'active') break;
      const isPick = v.item.question.mode === 'ending';
      // The wrong kind of answer is ignored.
      if (isPick) controller.submit('tabete');
      else controller.pick('て');
      expect(controller.getView()).toMatchObject({ feedback: null });
      controller.dontKnow();
      controller.next();
    }
    expect(controller.getView().status).toBe('done');
  });

  it('keeps its scores apart from the polite levels', async () => {
    await playRound(await start('te-ru'));
    const attempts = await getVerbAttempts(db);
    expect(new Set(attempts.map((a) => a.level))).toEqual(new Set(['te-ru']));
  });
});

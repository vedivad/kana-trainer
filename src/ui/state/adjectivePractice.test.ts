import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ADJECTIVES } from '../../engine/config.ts';
import { mulberry32 } from '../../engine/rng.ts';
import { NOW } from '../../engine/testing.ts';
import { type AdjectiveLevel, ADJECTIVE_LEVELS, conjugate } from '../../engine/adjectives.ts';
import { getCards, getReviewLogs, getAdjectiveAttempts } from '../../db/repo.ts';
import { type KanaDb, openDb } from '../../db/schema.ts';
import { type AdjectiveItem, AdjectivePracticeController } from './AdjectivePracticeController.ts';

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

const start = (level: AdjectiveLevel, seed = 1) => AdjectivePracticeController.start(db, level, { clock: steppingClock(), rng: mulberry32(seed) });

async function playRound(controller: AdjectivePracticeController, type: (item: AdjectiveItem) => string = (i) => i.piece.romaji) {
  const asked: { mode: string; correct: boolean }[] = [];
  for (let guard = 0; guard < 50; guard++) {
    const v = controller.getView();
    if (v.status !== 'active') break;
    if (v.feedback) {
      asked.push({ mode: v.item.question.mode, correct: v.feedback.grade.correct });
      controller.next();
    } else controller.submit(type(v.item));
  }
  await controller.flush();
  return { view: controller.getView(), asked };
}

describe('adjective practice', () => {
  it('needs no characters learned: a full round at every level, right from the start', async () => {
    for (const level of ADJECTIVE_LEVELS) {
      const { view, asked } = await playRound(await start(level));
      expect(view, level).toMatchObject({ status: 'done', level });
      expect(asked, level).toHaveLength(ADJECTIVES.roundSize);
      expect(asked.every((a) => a.correct), level).toBe(true);
    }
  });

  it('logs every attempt with its form and cue words, and touches no card', async () => {
    const { asked } = await playRound(await start('mixed', 3));
    expect(new Set(asked.map((a) => a.mode))).toEqual(new Set(['change', 'sentence']));
    const attempts = await getAdjectiveAttempts(db);
    expect(attempts).toHaveLength(ADJECTIVES.roundSize);
    expect(attempts.every((a) => a.correct && a.missed.length === 0 && a.keys[0]!.endsWith(`:${a.form}`))).toBe(true);
    expect(await getCards(db)).toEqual([]);
    expect(await getReviewLogs(db)).toEqual([]);
  });

  it('logs what a wrong answer missed', async () => {
    // Always the plain form: wrong wherever another form was asked.
    await playRound(await start('iPast', 5), (item) => conjugate(item.question.adjective, 'now').romaji);
    const attempts = await getAdjectiveAttempts(db);
    expect(attempts.every((a) => !a.correct && a.missed.length > 0)).toBe(true);
    // In a sentence the time word takes the blame for the tense.
    for (const a of attempts.filter((x) => x.mode === 'sentence')) expect(a.missed.some((k) => k.startsWith('cue:'))).toBe(true);
    for (const a of attempts.filter((x) => x.mode === 'change')) expect(a.missed).toEqual([`form:i:${a.form}`]);
  });

  it('counts “I don’t know” as everything missed', async () => {
    const controller = await start('mixed', 2);
    controller.dontKnow();
    await controller.flush();
    const [attempt] = await getAdjectiveAttempts(db);
    expect(attempt).toMatchObject({ correct: false, answer: '' });
    expect(attempt!.missed).toEqual(attempt!.keys);
  });
});

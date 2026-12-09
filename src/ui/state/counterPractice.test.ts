import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { COUNTERS } from '../../engine/config.ts';
import { type Count, type CounterLevel, COUNTER_LEVELS } from '../../engine/counters.ts';
import { mulberry32 } from '../../engine/rng.ts';
import { NOW } from '../../engine/testing.ts';
import { getCards, getCounterAttempts, getReviewLogs, saveSettings } from '../../db/repo.ts';
import { type KanaDb, openDb } from '../../db/schema.ts';
import { CounterPracticeController } from './CounterPracticeController.ts';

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

const start = (level: CounterLevel, seed = 1, hasAudio = (_ids: readonly string[]) => true) =>
  CounterPracticeController.start(db, level, { clock: steppingClock(), rng: mulberry32(seed), hasAudio });

/** Answers every item with `type(romaji)` or `pick(count, options)`; returns what was asked and how it went. */
async function playRound(
  controller: CounterPracticeController,
  type: (romaji: string) => string = (r) => r,
  pick: (count: Count, options: Count[]) => Count = (c) => c,
) {
  const asked: { mode: string; heard: boolean; correct: boolean }[] = [];
  for (let guard = 0; guard < 50; guard++) {
    const v = controller.getView();
    if (v.status !== 'active') break;
    if (v.feedback) {
      asked.push({ mode: v.item.mode, heard: v.item.heard, correct: v.feedback.correct });
      controller.next();
    } else if (v.item.mode === 'type') controller.submit(type(v.item.piece.romaji));
    else controller.pick(pick(v.item.count, v.item.options));
  }
  await controller.flush();
  return { view: controller.getView(), asked };
}

describe('counter practice', () => {
  it('needs no characters learned: a full round at every level, right from the start', async () => {
    for (const level of COUNTER_LEVELS) {
      const { view, asked } = await playRound(await start(level));
      expect(view, level).toMatchObject({ status: 'done', level });
      expect(asked, level).toHaveLength(COUNTERS.roundSize);
      expect(asked.every((a) => a.correct), level).toBe(true);
    }
  });

  it('mixes saying and picking, logs every attempt and touches no card', async () => {
    const { asked } = await playRound(await start('long', 3));
    expect(new Set(asked.map((a) => a.mode))).toEqual(new Set(['type', 'pick']));
    const attempts = await getCounterAttempts(db);
    expect(attempts).toHaveLength(COUNTERS.roundSize);
    expect(attempts.every((a) => a.correct && a.missed.length === 0 && a.keys.length === 1)).toBe(true);
    expect(await getCards(db)).toEqual([]);
    expect(await getReviewLogs(db)).toEqual([]);
  });

  it('logs the count a wrong answer missed, and “I don’t know”', async () => {
    await playRound(
      await start('small', 5),
      (r) => `x${r}`,
      (c, options) => options.find((o) => o.n !== c.n || o.counter !== c.counter)!,
    );
    const attempts = await getCounterAttempts(db);
    expect(attempts.every((a) => !a.correct && a.missed[0] === a.count)).toBe(true);
    const controller = await start('people', 2);
    controller.dontKnow();
    await controller.flush();
    expect((await getCounterAttempts(db)).filter((a) => a.answer === '')).toHaveLength(1);
  });

  it('shows heard counts in kana instead when the voice is off or a clip is missing', async () => {
    const withAudio = await playRound(await start('things', 3));
    expect(withAudio.asked.filter((a) => a.mode === 'pick').every((a) => a.heard)).toBe(true);
    const noClips = await playRound(await start('things', 3, () => false));
    expect(noClips.asked.some((a) => a.mode === 'pick')).toBe(true);
    expect(noClips.asked.some((a) => a.heard)).toBe(false);
    await saveSettings(db, { audioEnabled: false }, NOW);
    const voiceOff = await playRound(await start('things', 3));
    expect(voiceOff.asked.some((a) => a.heard)).toBe(false);
  });
});

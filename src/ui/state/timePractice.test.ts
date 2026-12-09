import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type TimeLevel, TIME_LEVELS, timeKey } from '../../engine/clock.ts';
import { TIME } from '../../engine/config.ts';
import { mulberry32 } from '../../engine/rng.ts';
import { NOW } from '../../engine/testing.ts';
import { getCards, getReviewLogs, getTimeAttempts, saveSettings } from '../../db/repo.ts';
import { type KanaDb, openDb } from '../../db/schema.ts';
import { TimePracticeController } from './TimePracticeController.ts';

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

const start = (level: TimeLevel, seed = 1, hasAudio = (_ids: readonly string[]) => true) =>
  TimePracticeController.start(db, level, { clock: steppingClock(), rng: mulberry32(seed), hasAudio });

/** Answers every item with `type(romaji)` or by picking the clock `pick` returns; returns what was asked and how it went. */
async function playRound(controller: TimePracticeController, type: (romaji: string) => string = (r) => r, right = true) {
  const asked: { mode: string; heard: boolean; correct: boolean }[] = [];
  for (let guard = 0; guard < 50; guard++) {
    const v = controller.getView();
    if (v.status !== 'active') break;
    if (v.feedback) {
      asked.push({ mode: v.item.mode, heard: v.item.mode === 'pick' && v.item.heard, correct: v.feedback.correct });
      controller.next();
    } else if (v.item.mode === 'type') controller.submit(type(v.item.form.romaji));
    else {
      const target = timeKey(v.item.time);
      controller.pick(v.item.options.find((o) => (timeKey(o) === target) === right)!);
    }
  }
  await controller.flush();
  return { view: controller.getView(), asked };
}

describe('time practice', () => {
  it('needs no characters learned: a full round at every level, right from the start', async () => {
    for (const level of TIME_LEVELS) {
      const { view, asked } = await playRound(await start(level));
      expect(view, level).toMatchObject({ status: 'done', level });
      expect(asked, level).toHaveLength(TIME.roundSize);
      expect(asked.every((a) => a.correct), level).toBe(true);
    }
  });

  it('mixes typing and picking, logs every attempt and touches no card', async () => {
    const { asked } = await playRound(await start('five', 3));
    expect(new Set(asked.map((a) => a.mode))).toEqual(new Set(['type', 'pick']));
    const attempts = await getTimeAttempts(db);
    expect(attempts).toHaveLength(TIME.roundSize);
    expect(attempts.every((a) => a.level === 'five' && a.correct && a.missed.length === 0 && a.keys.length === 2)).toBe(true);
    expect(await getCards(db)).toEqual([]);
    expect(await getReviewLogs(db)).toEqual([]);
  });

  it('logs the pieces a wrong answer missed, typed or picked', async () => {
    // Every hour is typed with a wrong ending; every pick takes a wrong clock.
    const { asked } = await playRound(await start('hours', 2), (romaji) => `${romaji}x`, false);
    expect(asked.every((a) => !a.correct)).toBe(true);
    const attempts = await getTimeAttempts(db);
    expect(attempts.every((a) => !a.correct && a.missed.length === 1 && a.missed[0] === a.keys[0])).toBe(true);
    expect(attempts.filter((a) => a.mode === 'pick').every((a) => /^\d+:00$/.test(a.answer))).toBe(true);
  });

  it('counts "I don’t know" as wrong for every piece', async () => {
    const controller = await start('five');
    controller.dontKnow();
    const view = controller.getView();
    expect(view.status === 'active' && view.feedback).toMatchObject({ correct: false, answer: '' });
    await controller.flush();
    const [attempt] = await getTimeAttempts(db);
    expect(attempt!.missed).toEqual(attempt!.keys);
  });

  it('only hides the text of a spoken time when it can be played', async () => {
    const heard = async (hasAudio: boolean, audioEnabled = true) => {
      await saveSettings(db, { audioEnabled }, NOW);
      let count = 0;
      for (let seed = 1; seed <= 5; seed++) count += (await playRound(await start('half', seed, () => hasAudio))).asked.filter((a) => a.heard).length;
      return count;
    };
    expect(await heard(true)).toBeGreaterThan(0);
    expect(await heard(false)).toBe(0);
    expect(await heard(true, false)).toBe(0);
  });
});

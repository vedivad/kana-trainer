import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DATES } from '../../engine/config.ts';
import { type CalendarDate, type DateLevel, DATE_LEVELS } from '../../engine/dates.ts';
import { mulberry32 } from '../../engine/rng.ts';
import { NOW } from '../../engine/testing.ts';
import { getCards, getDateAttempts, getReviewLogs, saveSettings } from '../../db/repo.ts';
import { type KanaDb, openDb } from '../../db/schema.ts';
import { DatePracticeController } from './DatePracticeController.ts';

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

const start = (level: DateLevel, seed = 1, hasAudio = (_ids: readonly string[]) => true) =>
  DatePracticeController.start(db, level, { clock: steppingClock(), rng: mulberry32(seed), hasAudio });

/** Answers every item with `type(romaji)` or by picking `pick(date)`; returns what was asked and how it went. */
async function playRound(
  controller: DatePracticeController,
  type: (romaji: string) => string = (r) => r,
  pick: (date: CalendarDate) => CalendarDate = (d) => d,
) {
  const asked: { mode: string; heard: boolean; correct: boolean }[] = [];
  for (let guard = 0; guard < 50; guard++) {
    const v = controller.getView();
    if (v.status !== 'active') break;
    if (v.feedback) {
      asked.push({ mode: v.item.mode, heard: v.item.heard, correct: v.feedback.correct });
      controller.next();
    } else if (v.item.mode === 'type') controller.submit(type(v.item.form.romaji));
    else controller.pick(pick(v.item.date));
  }
  await controller.flush();
  return { view: controller.getView(), asked };
}

describe('date practice', () => {
  it('needs no characters learned: a full round at every level, right from the start', async () => {
    for (const level of DATE_LEVELS) {
      const { view, asked } = await playRound(await start(level));
      expect(view, level).toMatchObject({ status: 'done', level });
      expect(asked, level).toHaveLength(DATES.roundSize);
      expect(asked.every((a) => a.correct), level).toBe(true);
    }
  });

  it('mixes saying and finding, logs every attempt and touches no card', async () => {
    const { asked } = await playRound(await start('full', 3));
    expect(new Set(asked.map((a) => a.mode))).toEqual(new Set(['type', 'find']));
    const attempts = await getDateAttempts(db);
    expect(attempts).toHaveLength(DATES.roundSize);
    expect(attempts.every((a) => a.correct && a.missed.length === 0 && a.keys.length === 2)).toBe(true);
    expect(await getCards(db)).toEqual([]);
    expect(await getReviewLogs(db)).toEqual([]);
  });

  it('logs the pieces a wrong answer missed', async () => {
    // Typed: the month wrong. Picked: the right month, the day before or after.
    await playRound(
      await start('full', 5),
      (r) => `x${r}`,
      (d) => ({ ...d, day: d.day === 1 ? 2 : d.day! - 1 }),
    );
    const attempts = await getDateAttempts(db);
    expect(attempts.every((a) => !a.correct)).toBe(true);
    for (const a of attempts.filter((x) => x.mode === 'type')) expect(a.missed).toEqual([a.keys[0]]);
    for (const a of attempts.filter((x) => x.mode === 'find')) expect(a.missed).toEqual([a.keys[1]]);
  });

  it('counts “I don’t know” as every piece missed', async () => {
    const controller = await start('withWeekday', 2);
    controller.dontKnow();
    await controller.flush();
    const [attempt] = await getDateAttempts(db);
    expect(attempt).toMatchObject({ correct: false, answer: '' });
    expect(attempt!.keys).toHaveLength(3);
    expect(attempt!.missed).toEqual(attempt!.keys);
  });

  it('shows heard dates in kana instead when the voice is off or a clip is missing', async () => {
    const withAudio = await playRound(await start('months', 3));
    expect(withAudio.asked.filter((a) => a.mode === 'find').every((a) => a.heard)).toBe(true);
    const noClips = await playRound(await start('months', 3, () => false));
    expect(noClips.asked.some((a) => a.mode === 'find')).toBe(true);
    expect(noClips.asked.some((a) => a.heard)).toBe(false);
    await saveSettings(db, { audioEnabled: false }, NOW);
    const voiceOff = await playRound(await start('months', 3));
    expect(voiceOff.asked.some((a) => a.heard)).toBe(false);
  });
});

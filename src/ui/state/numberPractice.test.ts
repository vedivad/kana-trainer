import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NUMBERS } from '../../engine/config.ts';
import { type NumberLevel, NUMBER_LEVELS, NUMBER_RANGES } from '../../engine/numbers.ts';
import { mulberry32 } from '../../engine/rng.ts';
import { NOW } from '../../engine/testing.ts';
import { getCards, getNumberAttempts, getReviewLogs, saveSettings } from '../../db/repo.ts';
import { type KanaDb, openDb } from '../../db/schema.ts';
import { NumberPracticeController } from './NumberPracticeController.ts';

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

const start = (level: NumberLevel, seed = 1, hasAudio = (_ids: readonly string[]) => true) =>
  NumberPracticeController.start(db, level, { clock: steppingClock(), rng: mulberry32(seed), hasAudio });

/** Answers every item with `type(romaji)` or `digits(number)`; returns what was asked and how it went. */
async function playRound(
  controller: NumberPracticeController,
  type: (romaji: string) => string = (r) => r,
  digits: (n: number) => string = (n) => String(n),
) {
  const asked: { mode: string; heard: boolean; number: number; correct: boolean }[] = [];
  for (let guard = 0; guard < 50; guard++) {
    const v = controller.getView();
    if (v.status !== 'active') break;
    if (v.feedback) {
      asked.push({ mode: v.item.mode, heard: v.item.heard, number: v.item.number, correct: v.feedback.correct });
      controller.next();
    } else if (v.item.mode === 'type') controller.submit(type(v.item.form.romaji));
    else controller.submitDigits(digits(v.item.number));
  }
  await controller.flush();
  return { view: controller.getView(), asked };
}

describe('number practice', () => {
  it('needs no characters learned: a full round at every level, right from the start', async () => {
    for (const level of NUMBER_LEVELS) {
      const { view, asked } = await playRound(await start(level));
      expect(view, level).toMatchObject({ status: 'done', level });
      expect(asked, level).toHaveLength(NUMBERS.roundSize);
      expect(asked.every((a) => a.correct), level).toBe(true);
      const [min, max] = NUMBER_RANGES[level];
      expect(asked.every((a) => a.number >= min && a.number <= max), level).toBe(true);
    }
  });

  it('mixes saying and writing down, logs every attempt and touches no card', async () => {
    const { asked } = await playRound(await start('hundreds', 3));
    expect(new Set(asked.map((a) => a.mode))).toEqual(new Set(['type', 'hear']));
    const attempts = await getNumberAttempts(db);
    expect(attempts).toHaveLength(NUMBERS.roundSize);
    expect(attempts.every((a) => a.correct && a.missed.length === 0 && a.keys.length > 0)).toBe(true);
    expect(await getCards(db)).toEqual([]);
    expect(await getReviewLogs(db)).toEqual([]);
  });

  it('logs the pieces a wrong answer missed', async () => {
    // Typed: every sanbyaku as sanhyaku. Digits: the hundreds one too high.
    await playRound(
      await start('hundreds', 5),
      (r) => r.replace('sanbyaku', 'sanhyaku'),
      (n) => String(n + 100),
    );
    const attempts = await getNumberAttempts(db);
    const typed = attempts.filter((a) => a.mode === 'type');
    for (const a of typed) expect(a.correct).toBe(!a.keys.includes('h3'));
    for (const a of typed.filter((x) => !x.correct)) expect(a.missed).toEqual(['h3']);
    for (const a of attempts.filter((x) => x.mode === 'hear')) {
      expect(a.correct).toBe(false);
      expect(a.missed.some((k) => k.startsWith('h'))).toBe(true);
    }
  });

  it('counts “I don’t know” as every piece missed', async () => {
    const controller = await start('tens', 2);
    controller.dontKnow();
    await controller.flush();
    const [attempt] = await getNumberAttempts(db);
    expect(attempt).toMatchObject({ correct: false, answer: '' });
    expect(attempt!.missed).toEqual(attempt!.keys);
  });

  it('shows heard numbers in kana instead when the voice is off or a clip is missing', async () => {
    const withAudio = await playRound(await start('tens', 3));
    expect(withAudio.asked.filter((a) => a.mode === 'hear').every((a) => a.heard)).toBe(true);
    const noClips = await playRound(await start('tens', 3, () => false));
    expect(noClips.asked.some((a) => a.mode === 'hear')).toBe(true);
    expect(noClips.asked.some((a) => a.heard)).toBe(false);
    await saveSettings(db, { audioEnabled: false }, NOW);
    const voiceOff = await playRound(await start('tens', 3));
    expect(voiceOff.asked.some((a) => a.heard)).toBe(false);
  });
});

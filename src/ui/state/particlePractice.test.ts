import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PARTICLES } from '../../engine/config.ts';
import { type ParticleLevel, PARTICLE_LEVELS, levelParticles, slotsOf } from '../../engine/particles.ts';
import { mulberry32 } from '../../engine/rng.ts';
import { NOW } from '../../engine/testing.ts';
import { getCards, getParticleAttempts, getReviewLogs } from '../../db/repo.ts';
import { type KanaDb, openDb } from '../../db/schema.ts';
import { ParticlePracticeController } from './ParticlePracticeController.ts';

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

const start = (level: ParticleLevel, seed = 1) => ParticlePracticeController.start(db, level, { clock: steppingClock(), rng: mulberry32(seed) });

/** Plays a round, filling every gap with its own particle, or always with `always`. */
async function playRound(controller: ParticlePracticeController, always?: 'は') {
  const asked: boolean[] = [];
  for (let guard = 0; guard < 200; guard++) {
    const v = controller.getView();
    if (v.status !== 'active') break;
    if (v.feedback) {
      asked.push(v.feedback.correct);
      controller.next();
    } else controller.pick(always ?? slotsOf(v.sentence)[v.picks.length]!.answers[0]!);
  }
  await controller.flush();
  return { view: controller.getView(), asked };
}

describe('particle practice', () => {
  it('needs no characters learned: a full round at every level, right from the start', async () => {
    for (const level of PARTICLE_LEVELS) {
      const controller = await start(level);
      expect(controller.getView()).toMatchObject({ status: 'active', options: levelParticles(level), picks: [] });
      const { view, asked } = await playRound(controller);
      expect(view, level).toMatchObject({ status: 'done', level });
      expect(asked, level).toHaveLength(PARTICLES.roundSize);
      expect(asked.every(Boolean), level).toBe(true);
    }
  });

  it('grades a sentence once its last gap is filled, and lets a gap be emptied before that', async () => {
    const controller = await start('doing', 4);
    let v = controller.getView();
    for (let guard = 0; guard < 20 && v.status === 'active' && slotsOf(v.sentence).length < 2; guard++) {
      controller.giveUp();
      controller.next();
      v = controller.getView();
    }
    if (v.status !== 'active') throw new Error('no sentence with two gaps');
    controller.pick('に');
    expect(controller.getView()).toMatchObject({ picks: ['に'], feedback: null });
    controller.undo();
    expect(controller.getView()).toMatchObject({ picks: [], feedback: null });
    const [first, second] = slotsOf(v.sentence);
    controller.pick(first!.answers[0]!);
    controller.pick('は');
    const done = controller.getView();
    expect(done).toMatchObject({ status: 'active', feedback: { correct: false, results: [{ correct: true }, { picked: 'は', correct: false }] } });
    await controller.flush();
    const attempts = await getParticleAttempts(db);
    expect(attempts[attempts.length - 1]).toMatchObject({ sentence: v.sentence.id, correct: false, missed: [second!.job] });
  });

  it('logs every attempt with its jobs and those missed, and touches no card', async () => {
    await playRound(await start('all', 3), 'は');
    const attempts = await getParticleAttempts(db);
    expect(attempts).toHaveLength(PARTICLES.roundSize);
    for (const a of attempts) {
      expect(a.keys.length).toBeGreaterThan(0);
      expect(a.missed.every((k) => a.keys.includes(k))).toBe(true);
      // は everywhere is only right in the topic's gap.
      expect(a.missed).toEqual(a.keys.filter((k) => k !== 'wa:topic'));
      expect(a.correct).toBe(a.missed.length === 0);
    }
    expect(await getCards(db)).toEqual([]);
    expect(await getReviewLogs(db)).toEqual([]);
  });

  it('counts “I don’t know” as every open gap missed', async () => {
    const controller = await start('going', 2);
    controller.giveUp();
    await controller.flush();
    const [attempt] = await getParticleAttempts(db);
    expect(attempt).toMatchObject({ correct: false });
    expect(attempt!.missed).toEqual(attempt!.keys);
    expect(attempt!.answer).toMatch(/^\?( \?)*$/);
  });
});

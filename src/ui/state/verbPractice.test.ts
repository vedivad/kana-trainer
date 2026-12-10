import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { VERBS } from '../../engine/config.ts';
import { mulberry32 } from '../../engine/rng.ts';
import { NOW } from '../../engine/testing.ts';
import type { VerbGroup } from '../../engine/verbGroups.ts';
import { type VerbLevel, VERB_LEVELS, conjugate } from '../../engine/verbs.ts';
import { getCards, getReviewLogs, getVerbAttempts } from '../../db/repo.ts';
import { type KanaDb, openDb } from '../../db/schema.ts';
import { type VerbItem, VerbPracticeController } from './VerbPracticeController.ts';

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

const start = (level: VerbLevel, seed = 1) => VerbPracticeController.start(db, level, { clock: steppingClock(), rng: mulberry32(seed), hasAudio: () => false });

async function playRound(
  controller: VerbPracticeController,
  type: (item: VerbItem) => string = (i) => i.piece.romaji,
  group: (item: VerbItem) => VerbGroup | null = (i) => i.question.verb.group,
) {
  const asked: { mode: string; correct: boolean }[] = [];
  for (let guard = 0; guard < 50; guard++) {
    const v = controller.getView();
    if (v.status !== 'active') break;
    if (v.feedback) {
      asked.push({ mode: v.item.question.mode, correct: v.feedback.grade.correct });
      controller.next();
    } else if (v.item.question.mode === 'group') controller.pick(group(v.item));
    else controller.submit(type(v.item));
  }
  await controller.flush();
  return { view: controller.getView(), asked };
}

describe('verb practice', () => {
  it('needs no characters learned: a full round at every level, right from the start', async () => {
    for (const level of VERB_LEVELS) {
      const { view, asked } = await playRound(await start(level));
      expect(view, level).toMatchObject({ status: 'done', level });
      expect(asked, level).toHaveLength(VERBS.roundSize);
      expect(asked.every((a) => a.correct), level).toBe(true);
    }
  });

  it('logs every attempt with its form and cue words, and touches no card', async () => {
    const { asked } = await playRound(await start('all', 3));
    expect(new Set(asked.map((a) => a.mode))).toEqual(new Set(['change', 'sentence']));
    const attempts = await getVerbAttempts(db);
    expect(attempts).toHaveLength(VERBS.roundSize);
    expect(attempts.every((a) => a.correct && a.missed.length === 0 && a.keys[0] === `form:${a.form}` && a.keys.some((k) => k.startsWith('stem:')))).toBe(true);
    expect(attempts.filter((a) => a.mode === 'sentence').every((a) => a.keys.some((k) => k.startsWith('cue:')))).toBe(true);
    expect(await getCards(db)).toEqual([]);
    expect(await getReviewLogs(db)).toEqual([]);
  });

  it('logs what a wrong answer missed', async () => {
    // Always the plain ます form: wrong wherever another form was asked.
    await playRound(await start('past', 5), (item) => conjugate(item.question.verb, 'masu').romaji);
    const attempts = await getVerbAttempts(db);
    expect(attempts.every((a) => !a.correct && a.missed.length > 0)).toBe(true);
    // In a sentence the time word takes the blame for the tense.
    for (const a of attempts.filter((x) => x.mode === 'sentence')) expect(a.missed.some((k) => k.startsWith('cue:'))).toBe(true);
    for (const a of attempts.filter((x) => x.mode === 'change')) expect(a.missed).toEqual([`form:${a.form}`]);
  });

  it('shows every verb in its dictionary form', async () => {
    for (const level of VERB_LEVELS) {
      const view = (await start(level)).getView();
      if (view.status !== 'active') throw new Error('no round');
      expect(view.item.dictionary.kana).not.toMatch(/ます$/);
      expect(view.item.piece.kana.startsWith(view.item.piece.head)).toBe(true);
    }
  });

  it('asks for the group itself at “which group?”, and logs what was picked', async () => {
    // Always "る-verb": right for those, a named mistake for the others.
    const asked: { mode: string }[] = [];
    for (const seed of [4, 5, 6]) asked.push(...(await playRound(await start('group', seed), undefined, () => 'ru')).asked);
    expect(new Set(asked.map((a) => a.mode))).toEqual(new Set(['change', 'group']));
    const picks = (await getVerbAttempts(db)).filter((a) => a.mode === 'group');
    expect(picks.length).toBeGreaterThan(0);
    for (const a of picks) {
      expect(a).toMatchObject({ form: 'group', answer: 'ru', level: 'group' });
      expect(a.keys.every((k) => k.startsWith('stem:') || k === 'trap')).toBe(true);
      expect(a.missed).toEqual(a.correct ? [] : a.keys);
    }
    expect(picks.some((a) => a.correct)).toBe(true);
    expect(picks.some((a) => !a.correct)).toBe(true);
  });

  it('takes typing only where a form is asked, and a pick only where the group is', async () => {
    const controller = await start('group', 4);
    for (let guard = 0; guard < 30; guard++) {
      const v = controller.getView();
      if (v.status !== 'active') break;
      const isPick = v.item.question.mode === 'group';
      // The wrong kind of answer is ignored.
      if (isPick) controller.submit('taberu');
      else controller.pick('ru');
      expect(controller.getView()).toMatchObject({ feedback: null });
      controller.dontKnow();
      expect(controller.getView()).toMatchObject({ feedback: { answer: '', grade: { correct: false } } });
      controller.next();
    }
    await controller.flush();
    const attempts = await getVerbAttempts(db);
    expect(attempts).toHaveLength(VERBS.roundSize);
    expect(attempts.every((a) => !a.correct && a.missed.length === a.keys.length)).toBe(true);
  });

  it('counts “I don’t know” as everything missed', async () => {
    const controller = await start('all', 2);
    controller.dontKnow();
    await controller.flush();
    const [attempt] = await getVerbAttempts(db);
    expect(attempt).toMatchObject({ correct: false, answer: '' });
    expect(attempt!.missed).toEqual(attempt!.keys);
  });
});

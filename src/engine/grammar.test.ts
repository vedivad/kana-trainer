import { describe, expect, it } from 'vitest';
import { GRAMMAR_COURSE } from '../data/grammarCourse.ts';
import {
  type GrammarPoint,
  type PointProgress,
  type TryQuestion,
  NO_PROGRESS,
  allPoints,
  gradeTry,
  nextPoint,
  nextStep,
  optionOrder,
  pointById,
  pointStatus,
  pointSteps,
  stepDone,
} from './grammar.ts';
import { ADJECTIVE_LEVELS } from './adjectives.ts';
import { PARTICLE_LEVELS } from './particles.ts';
import { mulberry32 } from './rng.ts';
import { PLAIN_LEVELS } from './verbPlain.ts';
import { TE_LEVELS } from './verbTe.ts';
import { VERB_LEVELS } from './verbs.ts';

const passed = { right: 9, total: 10, passed: true };
const failed = { right: 5, total: 10, passed: false };

describe('the course', () => {
  const points = allPoints(GRAMMAR_COURSE);

  it('has points with unique ids, each practised by a level that exists or saying why not', () => {
    expect(points.length).toBeGreaterThan(0);
    expect(new Set(points.map((p) => p.id)).size).toBe(points.length);
    for (const p of points) {
      expect(pointById(GRAMMAR_COURSE, p.id)).toBe(p);
      if (!p.target) {
        expect(p.noRound?.length, p.id).toBeGreaterThan(0);
        continue;
      }
      expect(p.noRound, p.id).toBeUndefined();
      const levels: readonly string[] = { verbs: VERB_LEVELS, particles: PARTICLE_LEVELS, adjectives: ADJECTIVE_LEVELS, verbTe: TE_LEVELS, verbPlain: PLAIN_LEVELS }[p.target.drill];
      expect(levels, p.id).toContain(p.target.level);
    }
    expect(pointById(GRAMMAR_COURSE, 'nothing')).toBeUndefined();
  });

  it('starts with what something is, and practises は, の and も in one round, after も', () => {
    expect(GRAMMAR_COURSE[0]!.points.map((p) => p.id)).toEqual([
      'wa-desu',
      'no',
      'mo',
      'ja-nai-ka',
    ]);
    expect(
      points
        .filter(
          (p) => p.target?.drill === 'particles' && p.target.level === 'desu',
        )
        .map((p) => p.id),
    ).toEqual(['mo']);
  });

  it('goes on with the negative and the past, practised by the Verbs levels in order', () => {
    const chapter = GRAMMAR_COURSE.find((c) => c.id === 'no-and-past')!;
    expect(chapter.points.map((p) => [p.id, p.target?.level])).toEqual([
      ['masen', 'now'],
      ['mashita', 'past'],
      ['time-words', 'all'],
    ]);
  });

  it('goes on with going and when, then describing, practised by the Particles and Adjectives levels in order', () => {
    const ids = (id: string) => GRAMMAR_COURSE.find((c) => c.id === id)!.points.map((p) => [p.id, p.target ? `${p.target.drill}:${p.target.level}` : null]);
    expect(ids('going')).toEqual([
      ['ni-he', null],
      ['ni-time', 'particles:going'],
      ['ni-or-de', 'particles:niDe'],
    ]);
    expect(ids('describing')).toEqual([
      ['i-adj', 'adjectives:iNow'],
      ['i-adj-past', 'adjectives:iPast'],
      ['na-adj', 'adjectives:na'],
      ['adj-kind', 'adjectives:mixed'],
    ]);
  });

  it('ends with what there is and what is liked, then the て-form by its own levels and two uses without a round', () => {
    const ids = (id: string) => GRAMMAR_COURSE.find((c) => c.id === id)!.points.map((p) => [p.id, p.target ? `${p.target.drill}:${p.target.level}` : null]);
    expect(ids('there-and-like')).toEqual([
      ['ga-aru', null],
      ['ga-suki', 'particles:ga'],
      ['to', 'particles:all'],
    ]);
    expect(ids('linking')).toEqual([
      ...TE_LEVELS.map((level) => [level, `verbTe:${level}`]),
      ['te-kudasai', null],
      ['te-imasu', null],
    ]);
  });

  it('ends with the plain forms, one point per level of the Verbs drill’s plain part', () => {
    const chapter = GRAMMAR_COURSE.find((c) => c.id === 'plain')!;
    expect(chapter.points.map((p) => [p.id, p.target ? `${p.target.drill}:${p.target.level}` : null])).toEqual(PLAIN_LEVELS.map((level) => [level, `verbPlain:${level}`]));
    expect(GRAMMAR_COURSE.at(-1)).toBe(chapter);
  });

  it('has a few guided questions per point, each answerable', () => {
    for (const p of points) {
      expect(p.tries.length, p.id).toBeGreaterThanOrEqual(5);
      for (const q of p.tries) {
        expect(q.why.length, p.id).toBeGreaterThan(0);
        if (q.kind === 'pick') {
          expect(q.options.length, q.ask).toBeGreaterThanOrEqual(2);
          expect(new Set(q.options).size, q.ask).toBe(q.options.length);
          expect(q.options[q.answer], q.ask).toBeDefined();
        } else {
          // Typed answers are kana words, so their romaji is strict Hepburn by construction.
          expect(/^[ぁ-ゖ]+$/.test(q.answer), q.answer).toBe(true);
          expect(q.answer, q.shown).not.toBe(q.shown);
        }
      }
    }
  });
});

describe('guided questions', () => {
  const [pick, , type] = pointById(GRAMMAR_COURSE, 'masu-ru')!.tries;
  const [, isnt] = pointById(GRAMMAR_COURSE, 'ja-nai-ka')!.tries;

  it('take a pick by its place', () => {
    expect(gradeTry(pick!, 0)).toBe(true);
    expect(gradeTry(pick!, 1)).toBe(false);
  });

  it('take typed romaji only as an exact match, with free spacing and case', () => {
    expect(gradeTry(type!, 'mimasu')).toBe(true);
    expect(gradeTry(type!, ' Mi masu ')).toBe(true);
    expect(gradeTry(type!, 'mirumasu')).toBe(false);
    expect(gradeTry(type!, '')).toBe(false);
    // A place is no answer to a typed question.
    expect(gradeTry(type!, 0)).toBe(false);
    // Spacing is free inside a longer answer too.
    expect(gradeTry(isnt!, 'sensei ja nai desu')).toBe(true);
    expect(gradeTry(isnt!, 'sensei dewa nai desu')).toBe(false);
  });
});

describe('the order options are shown in', () => {
  const picks = allPoints(GRAMMAR_COURSE).flatMap((p) => p.tries.filter((q): q is Extract<TryQuestion, { kind: 'pick' }> => q.kind === 'pick'));

  it('shows every option once, with “Both” last', () => {
    const rng = mulberry32(3);
    for (const q of picks) {
      const order = optionOrder(q, rng);
      expect([...order].sort()).toEqual(q.options.map((_, i) => i));
      if (q.options.includes('Both')) expect(q.options[order.at(-1)!]).toBe('Both');
    }
  });

  it('doesn’t keep the right answer where it was written', () => {
    const rng = mulberry32(7);
    const shuffled = picks.filter((q) => !q.options.includes('Both') && q.options.length === 3);
    const runs = 200;
    let first = 0;
    for (let i = 0; i < runs; i++) for (const q of shuffled) if (optionOrder(q, rng)[0] === q.answer) first++;
    // Three options each: about a third.
    expect(first / (runs * shuffled.length)).toBeGreaterThan(0.25);
    expect(first / (runs * shuffled.length)).toBeLessThan(0.42);
  });
});

describe('progress', () => {
  const at = (p: Partial<PointProgress>): PointProgress => ({
    ...NO_PROGRESS,
    ...p,
  });
  const point = pointById(GRAMMAR_COURSE, 'masu-ru')!;
  const unpractised = pointById(GRAMMAR_COURSE, 'wa-desu')!;

  it('goes through read, try and practise in order', () => {
    expect(pointSteps(point)).toEqual(['read', 'try', 'practise']);
    expect(nextStep(point, NO_PROGRESS)).toBe('read');
    expect(nextStep(point, at({ read: true }))).toBe('try');
    expect(nextStep(point, at({ read: true, tried: true }))).toBe('practise');
    // A round that didn't pass leaves practising to do.
    expect(
      nextStep(point, at({ read: true, tried: true, score: failed })),
    ).toBe('practise');
    expect(
      nextStep(point, at({ read: true, tried: true, score: passed })),
    ).toBeNull();
    expect(stepDone('practise', at({ score: failed }))).toBe(false);
    expect(stepDone('practise', at({ score: passed }))).toBe(true);
  });

  it('tells new from begun from solid', () => {
    expect(pointStatus(point, NO_PROGRESS)).toBe('new');
    expect(pointStatus(point, at({ read: true }))).toBe('learning');
    expect(pointStatus(point, at({ score: failed }))).toBe('learning');
    // Practised in the drill without reading: solid, with the lesson still to read.
    expect(pointStatus(point, at({ score: passed }))).toBe('solid');
    expect(nextStep(point, at({ score: passed }))).toBe('read');
  });

  it('ends a point without a round once it is tried', () => {
    expect(pointSteps(unpractised)).toEqual(['read', 'try']);
    expect(nextStep(unpractised, at({ read: true }))).toBe('try');
    expect(nextStep(unpractised, at({ read: true, tried: true }))).toBeNull();
    expect(pointStatus(unpractised, at({ read: true }))).toBe('learning');
    expect(pointStatus(unpractised, at({ tried: true }))).toBe('solid');
  });

  it('goes on with the first point that isn’t solid', () => {
    const points = allPoints(GRAMMAR_COURSE);
    const done = (p: GrammarPoint) =>
      p.target ? at({ score: passed }) : at({ tried: true });
    expect(nextPoint(GRAMMAR_COURSE, () => NO_PROGRESS)).toBe(points[0]);
    expect(
      nextPoint(GRAMMAR_COURSE, (p) =>
        p === points[0] ? done(p) : NO_PROGRESS,
      ),
    ).toBe(points[1]);
    expect(nextPoint(GRAMMAR_COURSE, done)).toBeNull();
  });
});

import { parseMarked } from './lesson.ts';
import { describe, expect, it } from 'vitest';
import { CHAPTER_5 } from '../data/chapter5.ts';
import { GRAMMAR_COURSE } from '../data/grammarCourse.ts';
import { COURSE_LESSONS, NEW_COURSE } from '../data/newCourse.ts';
import {
  type GrammarPoint,
  type PointProgress,
  type TryQuestion,
  NO_PROGRESS,
  allPoints,
  gradeTry,
  grammarToday,
  lessonMinutes,
  matchTyped,
  nextPoint,
  nextStep,
  optionOrder,
  pointById,
  pointStatus,
  pointSteps,
  searchPointContents,
  searchPoints,
  searchableText,
  stepDone,
  triedWell,
  typedAnswers,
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
      const levels: readonly string[] = { verbs: VERB_LEVELS, particles: PARTICLE_LEVELS, adjectives: ADJECTIVE_LEVELS, verbTe: TE_LEVELS, verbPlain: PLAIN_LEVELS, course: [] }[p.target.drill];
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
  });

  it('take the other polite negatives the lessons teach, and kana', () => {
    for (const typed of ['sensei ja arimasen', 'sensei dewa nai desu', 'sensei dewa arimasen', 'せんせいじゃないです', 'せんせい じゃ ありません']) {
      expect(gradeTry(isnt!, typed), typed).toBe(true);
    }
    expect(gradeTry(isnt!, 'sensei desu')).toBe(false);
    expect(typedAnswers({ kind: 'type', ask: '', shown: '', why: '', answer: 'たかくなかったです' })).toEqual([
      { kana: 'たかくなかったです', romaji: 'takakunakattadesu' },
      { kana: 'たかくありませんでした', romaji: 'takaku arimasen deshita' },
    ]);
    expect(typedAnswers({ kind: 'type', ask: '', shown: '', why: '', answer: 'ひまじゃなかったです' }).map((a) => a.romaji)).toContain('himadewa arimasen deshita');
    if (type?.kind !== 'type' || isnt?.kind !== 'type') throw new Error('typed questions expected');
    // Other answers take only themselves.
    expect(typedAnswers(type).map((a) => a.kana)).toEqual([type.answer]);
    expect(matchTyped(isnt, 'sensei ja arimasen')).toBe('せんせいじゃありません');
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
    expect(stepDone(point, 'practise', at({ score: failed }))).toBe(false);
    expect(stepDone(point, 'practise', at({ score: passed }))).toBe(true);
    // Try is done once gone through, however it went: practice is the check.
    expect(stepDone(point, 'try', at({ tried: true }))).toBe(true);
  });

  it('tells new from begun from solid', () => {
    expect(pointStatus(point, NO_PROGRESS)).toBe('new');
    expect(pointStatus(point, at({ read: true }))).toBe('learning');
    expect(pointStatus(point, at({ score: failed }))).toBe('learning');
    // Practised in the drill without reading: solid, with the lesson still to read.
    expect(pointStatus(point, at({ score: passed }))).toBe('solid');
    expect(nextStep(point, at({ score: passed }))).toBe('read');
  });

  it('ends a point without a round once most of its questions were right', () => {
    expect(pointSteps(unpractised)).toEqual(['read', 'try']);
    expect(nextStep(unpractised, at({ read: true }))).toBe('try');
    // Gone through, but mostly wrong: Try is still the next step, and it isn't solid.
    expect(nextStep(unpractised, at({ read: true, tried: true }))).toBe('try');
    expect(pointStatus(unpractised, at({ tried: true }))).toBe('learning');
    expect(nextStep(unpractised, at({ read: true, tried: true, triedWell: true }))).toBeNull();
    expect(pointStatus(unpractised, at({ read: true }))).toBe('learning');
    expect(pointStatus(unpractised, at({ tried: true, triedWell: true }))).toBe('solid');
  });

  it('counts a go through the questions from two thirds right', () => {
    expect(triedWell(4, 6)).toBe(true);
    expect(triedWell(3, 6)).toBe(false);
    expect(triedWell(4, 5)).toBe(true);
    expect(triedWell(3, 5)).toBe(false);
    expect(triedWell(0, 0)).toBe(false);
  });

  it('goes on with the first point that isn’t solid', () => {
    const points = allPoints(GRAMMAR_COURSE);
    const done = (p: GrammarPoint) =>
      p.target ? at({ score: passed }) : at({ tried: true, triedWell: true });
    expect(nextPoint(GRAMMAR_COURSE, () => NO_PROGRESS)).toBe(points[0]);
    expect(
      nextPoint(GRAMMAR_COURSE, (p) =>
        p === points[0] ? done(p) : NO_PROGRESS,
      ),
    ).toBe(points[1]);
    expect(nextPoint(GRAMMAR_COURSE, done)).toBeNull();
  });
});

describe('a lesson left part of the way through', () => {
  it('makes its point begun, not new', () => {
    const point = CHAPTER_5.points[0]!;
    expect(pointStatus(point, NO_PROGRESS)).toBe('new');
    expect(pointStatus(point, { ...NO_PROGRESS, begun: true })).toBe('learning');
  });
});

describe('the Grammar tab', () => {
  const [first, second] = CHAPTER_5.points;
  const solid: PointProgress = { ...NO_PROGRESS, read: true, score: { right: 9, total: 10, passed: true } };

  it('offers the first lesson, then practice once it is read, then the next lesson once that is solid', () => {
    expect(grammarToday([CHAPTER_5], () => NO_PROGRESS)).toEqual({ kind: 'learn', point: first });
    expect(grammarToday([CHAPTER_5], (p) => (p === first ? { ...NO_PROGRESS, read: true } : NO_PROGRESS))).toEqual({ kind: 'practise', point: first });
    expect(grammarToday([CHAPTER_5], (p) => (p === first ? solid : NO_PROGRESS))).toEqual({ kind: 'learn', point: second });
    expect(grammarToday([CHAPTER_5], () => solid)).toEqual({ kind: 'caughtUp' });
  });

  it('starts the new course at chapter 1, and goes on to chapter 5 once chapter 1 is solid', () => {
    const [one, five] = NEW_COURSE;
    expect(grammarToday(NEW_COURSE, () => NO_PROGRESS)).toEqual({ kind: 'learn', point: one!.points[0] });
    expect(grammarToday(NEW_COURSE, (p) => (one!.points.includes(p) ? solid : NO_PROGRESS))).toEqual({ kind: 'learn', point: five!.points[0] });
  });

  it('gives every point of the new course a sentence for the Today card, with what it teaches marked', () => {
    for (const chapter of NEW_COURSE)
      for (const point of chapter.points) {
        expect(point.sample, point.id).toBeDefined();
        const words = parseMarked(point.sample!.ja);
        expect(words.some((w) => w.answers?.[0]), point.id).toBe(true);
        expect(point.sample!.en, point.id).toMatch(/^[A-Z].*[.?]$/);
      }
  });

  it('says about how long a lesson takes', () => {
    expect(lessonMinutes(12)).toBe(4);
    expect(lessonMinutes(3)).toBe(2);
  });

  it('finds points by title, summary or chapter', () => {
    expect(searchPoints(CHAPTER_5, '')).toEqual(CHAPTER_5.points);
    expect(searchPoints(CHAPTER_5, 'going places')).toEqual(CHAPTER_5.points);
    expect(searchPoints(CHAPTER_5, 'と').map((p) => p.id)).toEqual(['go-to-with']);
    expect(searchPoints(CHAPTER_5, '  WHO  you ').map((p) => p.id)).toEqual(['go-to-with']);
    expect(searchPoints(CHAPTER_5, 'nothing like this')).toEqual([]);
  });

  it('finds what no title says in the lessons: forms, words, examples', () => {
    const textOf = (p: GrammarPoint) => searchableText(COURSE_LESSONS[p.id]);
    const found = (query: string) => NEW_COURSE.flatMap((c) => searchPointContents(c, query, textOf)).map((p) => p.id);
    expect(found('なんさい')).toContain('intro-numbers');
    expect(found('はたち')).toEqual(['intro-numbers']);
    expect(found('ですか')).toContain('intro-ka');
    expect(found('かえります')).toContain('go-ni-he');
    // Spacing is free, and marked text is searched as it reads.
    expect(found('がっこうに いきます')).toEqual(found('がっこうにいきます'));
    expect(found('がっこうにいきます').length).toBeGreaterThan(0);
    expect(searchableText({ ja: 'あした[-] がっこう[に|へ] いきます' })).toBe('あした がっこうに いきます');
    expect(found('')).toEqual([]);
  });
});

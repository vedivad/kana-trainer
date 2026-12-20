import { describe, expect, it } from 'vitest';
import { CHAPTER_5, CHAPTER_5_LESSONS } from '../data/chapter5.ts';
import { type LessonBeat, alsoRight, buildTiles, gapsOf, generalWhy, gradeBuild, gradeGaps, isQuestion, lessonScreens, parseMarked, solvedText } from './lesson.ts';
import { pointSteps } from './grammar.ts';

describe('marked text', () => {
  it('reads words, particles, alternatives and no particle', () => {
    expect(parseMarked('あした[-] がっこう[に|へ] いきます')).toEqual([
      { kana: 'あした', answers: [''] },
      { kana: 'がっこう', answers: ['に', 'へ'] },
      { kana: 'いきます' },
    ]);
    expect(solvedText('あした[-] がっこう[に|へ] いきます')).toBe('あした がっこうに いきます');
    expect(gapsOf('えき[で] でんしゃ[に] のります').map((g) => g.kana)).toEqual(['えき', 'でんしゃ']);
  });
});

describe('answers', () => {
  it('grades gaps, taking every particle that is right', () => {
    expect(gradeGaps('どようび[に] まち[に|へ] いきます', ['に', 'へ'])).toEqual([true, true]);
    expect(gradeGaps('どようび[に] まち[に|へ] いきます', ['', 'で'])).toEqual([false, false]);
  });

  it('builds tiles from words and particles, plus the extras', () => {
    const tiles = buildTiles('あした えき[で] でんしゃ[に] のります', ['を']);
    expect(tiles.map((t) => t.text)).toEqual(['あした', 'えき', 'で', 'でんしゃ', 'に', 'のります', 'を']);
    expect(new Set(tiles.map((t) => t.id)).size).toBe(tiles.length);
  });

  const w = (text: string) => ({ text, kind: 'word' as const });
  const p = (text: string) => ({ text, kind: 'particle' as const });

  it('takes any order before the verb', () => {
    const ja = 'ともだち[と] こうえん[に|へ] いきます';
    expect(gradeBuild(ja, [w('ともだち'), p('と'), w('こうえん'), p('に'), w('いきます')]).correct).toBe(true);
    expect(gradeBuild(ja, [w('こうえん'), p('へ'), w('ともだち'), p('と'), w('いきます')]).correct).toBe(true);
  });

  it('names a wrong particle, a missing one, the verb not last and a particle first', () => {
    const ja = 'あした えき[で] でんしゃ[に] のります';
    const g = gradeBuild(ja, [w('あした'), w('えき'), p('に'), w('でんしゃ'), w('のります')]);
    expect(g.correct).toBe(false);
    expect(g.phrases.filter((x) => !x.correct).map((x) => [x.word, x.got])).toEqual([
      ['えき', 'に'],
      ['でんしゃ', ''],
    ]);
    expect(gradeBuild(ja, [w('あした'), w('のります'), w('えき'), p('で'), w('でんしゃ'), p('に')]).verbNotLast).toBe(true);
    expect(gradeBuild(ja, [p('で'), w('あした'), w('えき'), p('で'), w('でんしゃ'), p('に'), w('のります')]).leadingParticle).toBe(true);
    expect(gradeBuild(ja, [w('あした'), p('に'), w('えき'), p('で'), w('でんしゃ'), p('に'), w('のります')]).phrases[0]!.correct).toBe(false);
  });

  it('explains a wrong particle where the lesson says nothing', () => {
    expect(generalWhy('で', ['に', 'へ'])).toContain('Here it is に');
    expect(generalWhy('', ['に'])).toContain('needs a particle');
    expect(generalWhy('に', [''])).toContain('no particle');
  });
});

describe('screens', () => {
  const say: LessonBeat = { kind: 'say', text: 'x' };
  const example: LessonBeat = { kind: 'example', ja: 'えき[に] いきます', en: 'I go to the station.' };
  const words: LessonBeat = { kind: 'words', items: [] };
  const question: LessonBeat = { kind: 'choose', support: 'own', ask: 'x', hints: [], explain: 'x', options: [{ text: 'a' }, { text: 'b', why: 'x' }], answer: 0 };

  it('put an explanation with its examples, a list of words on a screen of its own, and every question alone', () => {
    expect(lessonScreens([say, example, words, example, question, say, example, example, question, example])).toEqual([[0, 1], [2, 3], [4], [5, 6, 7], [8], [9]]);
  });

  it('give chapter 5 a few reading screens between its questions', () => {
    for (const [id, lesson] of Object.entries(CHAPTER_5_LESSONS)) {
      const screens = lessonScreens(lesson.beats);
      expect(screens.flat(), id).toEqual(lesson.beats.map((_, i) => i));
      const firstQuestion = screens.findIndex((s) => isQuestion(lesson.beats[s[0]!]!));
      expect(firstQuestion, id).toBeLessThanOrEqual(3);
      for (const screen of screens) expect(screen.length, id).toBeLessThanOrEqual(3);
    }
  });
});

describe('also right', () => {
  it('notes no particle where it may be left out, and nothing else', () => {
    expect(alsoRight('どようび', '', ['に', ''])).toBe('どようび without に is right too; with it is the usual way.');
    expect(alsoRight('どようび', 'に', ['に', ''])).toBeNull();
    expect(alsoRight('がっこう', 'へ', ['に', 'へ'])).toBeNull();
    expect(alsoRight('あした', '', [''])).toBeNull();
  });
});

describe('chapter 5', () => {
  it('has a lesson for every point, and its points are learned then practised', () => {
    for (const point of CHAPTER_5.points) {
      expect(CHAPTER_5_LESSONS[point.id], point.id).toBeDefined();
      expect(point.interactive).toBe(true);
      expect(point.target).toEqual({ drill: 'course', level: `course:${point.id}` });
      expect(pointSteps(point)).toEqual(['read', 'practise']);
    }
  });

  it('takes no particle after a day of the week, and offers へ as a tile in the に and へ lesson', () => {
    const gaps = Object.values(CHAPTER_5_LESSONS).flatMap((l) => l.beats.flatMap((b) => (b.kind === 'gaps' ? gapsOf(b.ja) : [])));
    const days = gaps.filter((g) => g.kana.endsWith('ようび'));
    expect(days.length).toBeGreaterThan(3);
    for (const day of days) expect(day.answers).toEqual(['に', '']);
    const builds = CHAPTER_5_LESSONS['go-ni-he']!.beats.filter((b) => b.kind === 'build');
    expect(builds.some((b) => buildTiles(b.ja, b.extras).some((t) => t.text === 'へ'))).toBe(true);
  });

  it('asks questions that can be answered, with more help early on than late', () => {
    for (const [id, lesson] of Object.entries(CHAPTER_5_LESSONS)) {
      const questions = lesson.beats.filter(isQuestion);
      expect(questions.length, id).toBeGreaterThanOrEqual(6);
      expect(questions[0]!.support, id).toBe('guided');
      expect(questions.at(-1)!.support, id).toBe('own');
      expect(lesson.recap.length, id).toBeGreaterThan(0);
      const order = { guided: 0, hint: 1, own: 2 };
      // Help only goes down: never guided again after the learner was on their own.
      const supports = questions.map((q) => order[q.support]);
      expect(supports.indexOf(2), id).toBeGreaterThan(supports.lastIndexOf(0));
      for (const q of questions) {
        const where = `${id}: ${q.ask}`;
        if (q.support === 'guided') expect(q.hints.length, where).toBeGreaterThan(0);
        expect(q.explain.length, where).toBeGreaterThan(0);
        if (q.kind === 'choose') {
          expect(q.options[q.answer], where).toBeDefined();
          q.options.forEach((o, i) => i !== q.answer && expect(o.why, `${where}: ${o.text}`).toBeTruthy());
        }
        if (q.kind === 'gaps') {
          const gaps = gapsOf(q.ja);
          expect(gaps.length, where).toBeGreaterThan(0);
          for (const gap of gaps) expect(gap.answers!.some((a) => q.choices.includes(a)), `${where}: ${gap.kana}`).toBe(true);
          (q.why ?? []).forEach((byParticle, i) => {
            expect(i, where).toBeLessThan(gaps.length);
            for (const p of Object.keys(byParticle)) expect(gaps[i]!.answers, `${where}: why ${p}`).not.toContain(p);
          });
        }
        if (q.kind === 'build') {
          const words = parseMarked(q.ja);
          expect(words.at(-1)!.answers, where).toBeUndefined();
          for (const word of Object.keys(q.why ?? {})) expect(words.some((x) => x.kana === word), `${where}: ${word}`).toBe(true);
          // The model answer, built in its own order, is right.
          const tiles = buildTiles(q.ja, []);
          expect(gradeBuild(q.ja, tiles).correct, where).toBe(true);
        }
      }
    }
  });
});

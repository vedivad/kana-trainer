import { describe, expect, it } from 'vitest';
import { CHAPTER_1, CHAPTER_1_LESSONS } from '../data/chapter1.ts';
import { CHAPTER_2, CHAPTER_2_LESSONS } from '../data/chapter2.ts';
import { CHAPTER_5, CHAPTER_5_LESSONS } from '../data/chapter5.ts';
import { COURSE_LESSONS, NEW_COURSE } from '../data/newCourse.ts';
import { type LessonBeat, alsoRight, buildReady, buildTiles, gapsOf, generalWhy, gradeBuild, gradeGaps, isQuestion, lessonScreens, matchTypedForm, parseMarked, solvedText, typedForms } from './lesson.ts';
import { allPoints, pointSteps } from './grammar.ts';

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

  it('marks a です sentence’s ending like a particle, with punctuation after it', () => {
    expect(parseMarked('たなか[です]。 よろしく')).toEqual([{ kana: 'たなか', answers: ['です'], tail: '。' }, { kana: 'よろしく' }]);
    expect(solvedText('わたし[は] がくせい[じゃないです]。 かいしゃいん[です]。')).toBe('わたしは がくせいじゃないです。 かいしゃいんです。');
  });
});

describe('typed answers', () => {
  it('take romaji or kana, spacing and case free, and the forms that mean the same', () => {
    expect(matchTypedForm('じゃないです', 'ja nai desu')).toBe('じゃないです');
    expect(matchTypedForm('じゃないです', 'Janai Desu')).toBe('じゃないです');
    expect(matchTypedForm('じゃないです', 'じゃないです')).toBe('じゃないです');
    expect(matchTypedForm('じゃないです', 'ja arimasen')).toBe('じゃありません');
    expect(matchTypedForm('じゃないです', 'dewa arimasen')).toBe('ではありません');
    expect(matchTypedForm('じゃないです', 'desu')).toBeNull();
    expect(matchTypedForm('さんじゅうろく', 'san juu roku')).toBe('さんじゅうろく');
    expect(matchTypedForm('ですか', 'desu')).toBeNull();
    expect(typedForms('ですか')).toEqual([{ kana: 'ですか', romaji: 'desuka' }]);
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

  it('builds a です sentence with its ending last, and names a word that isn’t in it', () => {
    const ja = 'たなかさん[は] せんせい[じゃないです]';
    expect(gradeBuild(ja, [w('たなかさん'), p('は'), w('せんせい'), p('じゃないです')]).correct).toBe(true);
    const backwards = gradeBuild(ja, [w('せんせい'), p('じゃないです'), w('たなかさん'), p('は')]);
    expect(backwards.correct).toBe(false);
    expect(backwards.verbNotLast).toBe(true);
    expect(gradeBuild(ja, [w('たなかさん'), p('は'), w('せんせい'), p('です')]).phrases[1]!.correct).toBe(false);
    const extra = gradeBuild(ja, [w('たなかさん'), p('は'), w('いしゃ'), w('せんせい'), p('じゃないです')]);
    expect(extra.correct).toBe(false);
    expect(extra.phrases.find((x) => x.word === 'いしゃ')?.extra).toBe(true);
    expect(buildTiles(ja, ['です'], ['いしゃ']).map((t) => [t.text, t.kind])).toEqual([
      ['たなかさん', 'word'],
      ['は', 'particle'],
      ['せんせい', 'word'],
      ['じゃないです', 'particle'],
      ['です', 'particle'],
      ['いしゃ', 'word'],
    ]);
  });

  it('can be checked once the sentence’s words are down, without the extra word tiles', () => {
    const ja = 'わたし[は] にほんじん[です]';
    const right = [w('わたし'), p('は'), w('にほんじん'), p('です')];
    expect(buildReady(ja, right)).toBe(true);
    expect(gradeBuild(ja, right).correct).toBe(true);
    // The extra word in place of a real one can be checked, and is wrong.
    expect(buildReady(ja, [w('わたし'), p('は'), w('アメリカじん'), p('です')])).toBe(true);
    expect(buildReady(ja, [w('わたし'), p('は'), p('です')])).toBe(false);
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
    expect(generalWhy('です', ['じゃないです'])).toBe('です says what someone is. じゃないです says what someone isn’t.');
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

  it('give the new lessons a few reading screens between their questions', () => {
    for (const [id, lesson] of Object.entries(COURSE_LESSONS)) {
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

describe('the new course', () => {
  it('has a lesson for every point, and its points are learned then practised', () => {
    for (const point of allPoints(NEW_COURSE)) {
      expect(COURSE_LESSONS[point.id], point.id).toBeDefined();
      expect(point.interactive).toBe(true);
      expect(pointSteps(point)).toEqual(['read', 'practise']);
    }
    for (const point of CHAPTER_5.points) expect(point.target).toEqual({ drill: 'course', level: `course:${point.id}` });
    expect(CHAPTER_1.points.map((p) => p.target)).toEqual([
      { drill: 'course', level: 'course:intro-wa-desu' },
      { drill: 'course', level: 'course:intro-ja-nai' },
      { drill: 'course', level: 'course:intro-ka' },
      { drill: 'course', level: 'course:intro-mo' },
      { drill: 'course', level: 'course:intro-numbers' },
    ]);
    for (const point of CHAPTER_2.points) expect(point.target).toEqual({ drill: 'course', level: `course:${point.id}` });
    expect(NEW_COURSE.map((c) => c.number)).toEqual([1, 2, 5]);
    expect(Object.keys(COURSE_LESSONS)).toHaveLength(Object.keys(CHAPTER_1_LESSONS).length + Object.keys(CHAPTER_2_LESSONS).length + Object.keys(CHAPTER_5_LESSONS).length);
  });

  it('asks chapter 1’s typed endings in a sentence with a blank, answered by the ending', () => {
    const typed = Object.values(CHAPTER_1_LESSONS).flatMap((l) => l.beats.flatMap((b) => (b.kind === 'type' ? [b] : [])));
    expect(typed.length).toBeGreaterThanOrEqual(5);
    for (const q of typed) {
      expect(matchTypedForm(q.answer, q.answer), q.shown).toBe(q.answer);
      for (const wrong of Object.keys(q.why ?? {})) expect(matchTypedForm(q.answer, wrong), wrong).toBeNull();
      if (/[ぁ-ゖ]/.test(q.shown)) expect(q.shown, q.ask).toContain('＿');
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
    for (const [id, lesson] of Object.entries(COURSE_LESSONS)) {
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
          // The last word is the verb, or what someone is with its ending.
          for (const a of words.at(-1)!.answers ?? []) expect(['です', 'じゃないです', 'ですか'], where).toContain(a);
          for (const word of Object.keys(q.why ?? {})) expect(words.some((x) => x.kana === word), `${where}: ${word}`).toBe(true);
          // The model answer, built in its own order, is right.
          const tiles = buildTiles(q.ja, []);
          for (const extra of q.extraWords ?? []) expect(words.some((x) => x.kana === extra), `${where}: ${extra}`).toBe(false);
          expect(buildReady(q.ja, tiles), where).toBe(true);
          expect(gradeBuild(q.ja, tiles).correct, where).toBe(true);
        }
      }
    }
  });
});

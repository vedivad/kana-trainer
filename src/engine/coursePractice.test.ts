import { describe, expect, it } from 'vitest';
import { COURSE_PRACTICE } from './config.ts';
import {
  COURSE_STAGES,
  asksAge,
  type Concept,
  type CoursePointId,
  buildCourseRound,
  extraParticles,
  frameConcepts,
  frameEnglish,
  frameMarked,
  frameKey,
  frameText,
  frameWords,
  gapsLineUp,
  heFirst,
  MIXED_LEVEL,
  makeFrame,
  mixWeights,
  scopeOf,
  scopeParticles,
  thirdPerson,
  variantsOf,
  whyNot,
} from './coursePractice.ts';
import { ageKana, isIrregularAge, regularAge } from './age.ts';
import { buildReady, buildTiles, gradeBuild, gradeGaps } from './lesson.ts';
import { mulberry32 } from './rng.ts';

const POINTS = COURSE_STAGES.map((s) => s.point);

describe('frames', () => {
  it('render Japanese and English that agree', () => {
    const frame = makeFrame('withGo', scopeOf('go-to-with'), mulberry32(3));
    expect(gapsLineUp(frame)).toBe(true);
    expect(frameText(frame).endsWith('ます')).toBe(true);
    expect(frameEnglish(frame)).toMatch(/^[A-Z].*\.$/);
  });

  it('write English verbs for other people', () => {
    expect(thirdPerson('go')).toBe('goes');
    expect(thirdPerson('watch a film')).toBe('watches a film');
    expect(thirdPerson('study Japanese')).toBe('studies Japanese');
    expect(thirdPerson('listen to music')).toBe('listens to music');
  });

  it('take へ for where one goes, and no particle after あした', () => {
    const marked = frameMarked({ time: { kana: 'あした', meaning: 'Tomorrow', none: true }, to: 'gakkou', verb: { kana: 'いきます', en: 'go' }, negative: false });
    expect(marked).toBe('あした[-] がっこう[に|へ] いきます');
    expect(frameEnglish({ time: { kana: 'あした', meaning: 'Tomorrow', none: true }, to: 'gakkou', verb: { kana: 'いきます', en: 'go' }, negative: false })).toBe('Tomorrow I go to school.');
  });
});

describe('days and へ', () => {
  it('take no particle after a day as right too, but not after a place', () => {
    const marked = frameMarked({ time: { kana: 'どようび', meaning: 'On Saturday', none: false, day: true }, to: 'gakkou', verb: { kana: 'いきます', en: 'go' }, negative: false });
    expect(marked).toBe('どようび[に|-] がっこう[に|へ] いきます');
    expect(gradeGaps(marked, ['', 'に'])).toEqual([true, true]);
    expect(gradeGaps(marked, ['に', ''])).toEqual([true, false]);
  });

  it('put へ first where it is right, so a sentence to build sometimes has a へ tile', () => {
    expect(heFirst('どようび[に|-] がっこう[に|へ] いきます')).toBe('どようび[に|-] がっこう[へ|に] いきます');
    let he = 0;
    let all = 0;
    for (let seed = 0; seed < 100; seed++) {
      for (const q of buildCourseRound({ point: 'go-ni-he', rng: mulberry32(seed) })) {
        if (q.kind !== 'build' || !q.ja.includes('へ')) continue;
        all++;
        if (buildTiles(q.ja, q.extras).some((t) => t.text === 'へ')) he++;
        expect(gradeBuild(q.ja, buildTiles(q.ja, [])).correct).toBe(true);
      }
    }
    expect(he / all).toBeGreaterThan(COURSE_PRACTICE.heTileChance - 0.12);
    expect(he / all).toBeLessThan(COURSE_PRACTICE.heTileChance + 0.12);
  });
});

describe('scope', () => {
  it('grows point by point, and never reaches past the point', () => {
    expect(scopeParticles(scopeOf('intro-wa-desu'))).toEqual(['は', 'です']);
    expect(scopeParticles(scopeOf('intro-mo'))).toEqual(['は', 'も', 'です', 'じゃないです', 'ですか']);
    expect(scopeParticles(scopeOf('things-kore'))).toEqual(['これ', 'それ', 'あれ', 'は', 'も', 'です', 'じゃないです', 'ですか']);
    expect(scopeParticles(scopeOf('go-ni-he'))).toEqual(['これ', 'それ', 'あれ', 'この', 'その', 'あの', 'なん', 'だれ', 'は', 'も', 'の', 'を', 'で', 'に', 'へ', '', 'です', 'じゃないです', 'ですか']);
    expect(scopeParticles(scopeOf('go-to-with'))).toContain('と');
    for (const point of POINTS) {
      const scope = scopeOf(point);
      for (let seed = 0; seed < 60; seed++) {
        for (const q of buildCourseRound({ point, rng: mulberry32(seed) })) {
          for (const c of frameConcepts(q.frame)) expect(scope.concepts.has(c), `${point}: ${c} in ${frameText(q.frame)}`).toBe(true);
          if (q.kind === 'fill') expect(q.choices).toEqual(scopeParticles(scope, q.frame));
          // A です sentence offers は, も and its endings; a verb sentence no endings.
          if (q.kind === 'fill' && !q.frame.be && !q.frame.thing) expect(q.choices).not.toContain('です');
        }
      }
    }
  });
});

describe('chapter 1', () => {
  const tanaka = { kana: 'たなかさん', subject: 'Tanaka-san' };
  const me = { kana: 'わたし', subject: 'I' };
  const teacher = { kana: 'せんせい', meaning: 'a teacher' };

  it('renders です sentences in Japanese and English: is, isn’t, a question, too and either', () => {
    const be = (person: typeof tanaka, ending: 'is' | 'not' | 'ask', also = false) => ({ negative: false, who: { person, also }, be: { noun: teacher, ending } });
    expect(frameMarked(be(tanaka, 'is'))).toBe('たなかさん[は] せんせい[です]');
    expect(frameEnglish(be(tanaka, 'is'))).toBe('Tanaka-san is a teacher.');
    expect(frameMarked(be(tanaka, 'not'))).toBe('たなかさん[は] せんせい[じゃないです]');
    expect(frameEnglish(be(tanaka, 'not'))).toBe('Tanaka-san isn’t a teacher.');
    expect(frameText(be(tanaka, 'ask'))).toBe('たなかさんは せんせいですか');
    expect(frameEnglish(be(tanaka, 'ask'))).toBe('Is Tanaka-san a teacher?');
    expect(frameMarked(be(me, 'is', true))).toBe('わたし[も] せんせい[です]');
    expect(frameEnglish(be(me, 'is', true))).toBe('I am a teacher too.');
    expect(frameEnglish(be(me, 'not', true))).toBe('I’m not a teacher either.');
    expect(frameEnglish(be({ kana: 'ともだち', subject: 'My friend' }, 'ask'))).toBe('Is my friend a teacher?');
  });

  const ONE: CoursePointId[] = ['intro-wa-desu', 'intro-ja-nai', 'intro-ka', 'intro-mo'];

  it('asks only です sentences in chapter 1, and only what has been taught', () => {
    for (const point of ONE) {
      for (let seed = 0; seed < 60; seed++) {
        for (const q of buildCourseRound({ point, rng: mulberry32(seed) })) {
          expect(q.frame.be, point).toBeDefined();
          // Nobody asks about themselves.
          if (q.frame.be!.ending === 'ask') expect(q.frame.who!.person.kana).not.toBe('わたし');
        }
      }
    }
    const first = buildCourseRound({ point: 'intro-wa-desu', rng: mulberry32(1), size: 40 });
    expect(first.every((q) => q.frame.be!.ending === 'is' && !q.frame.who!.also)).toBe(true);
  });

  it('puts typed endings on です sentences and answers on questions, with one right answer that fits what is known', () => {
    let answers = 0;
    let typed = 0;
    for (let seed = 0; seed < 100; seed++) {
      for (const point of ['intro-ja-nai', 'intro-ka'] as const) {
        for (const q of buildCourseRound({ point, rng: mulberry32(seed) })) {
          if (q.kind === 'type') {
            typed++;
            expect(q.shown).toContain('＿');
            expect(q.answer).toBe(frameWords(q.frame).at(-1)!.answers![0]);
          }
          if (q.kind === 'answer') {
            answers++;
            expect(q.frame.be!.ending).toBe('ask');
            const right = q.options.filter((o) => o.right);
            expect(right).toHaveLength(1);
            const yes = q.context.endsWith(`is ${q.frame.be!.noun.meaning}.`);
            expect(right[0]!.text).toBe(yes ? `はい、 ${q.frame.be!.noun.kana}[です]` : `いいえ、 ${q.frame.be!.noun.kana}[じゃないです]`);
            for (const o of q.options) if (!o.right) expect(o.why).toBeTruthy();
          }
        }
      }
    }
    expect(typed).toBeGreaterThan(250);
    expect(answers).toBeGreaterThan(200);
  });

  it('changes the ending, or は for も, in the wrong meanings of the point that teaches it', () => {
    const changed = (point: CoursePointId, test: (en: string) => boolean) => {
      let n = 0;
      let all = 0;
      for (let seed = 0; seed < 40; seed++)
        for (const q of buildCourseRound({ point, rng: mulberry32(seed) })) {
          if (q.kind !== 'meaning') continue;
          all++;
          if (q.options.some((o) => o.variant && test(o.en))) n++;
        }
      return n / all;
    };
    expect(changed('intro-ja-nai', (en) => /n’t|’m not/.test(en))).toBeGreaterThan(0.9);
    expect(changed('intro-ka', (en) => en.endsWith('?') || en.endsWith('.'))).toBe(1);
    expect(changed('intro-mo', (en) => / too\.| either\./.test(en) || !/ too| either/.test(en))).toBe(1);
  });

  it('gives a sentence to build an extra word tile while there are no extra particles to give', () => {
    for (let seed = 0; seed < 30; seed++) {
      for (const q of buildCourseRound({ point: 'intro-wa-desu', rng: mulberry32(seed) })) {
        if (q.kind !== 'build') continue;
        expect(q.extras.length + q.extraWords.length).toBe(2);
        expect(gradeBuild(q.ja, buildTiles(q.ja, [])).correct).toBe(true);
      }
    }
  });

  it('asks ages in the age point’s round: typed, answering なんさいですか, and read', () => {
    let types = 0;
    let answers = 0;
    let meanings = 0;
    for (let seed = 0; seed < 100; seed++) {
      const round = buildCourseRound({ point: 'intro-numbers', rng: mulberry32(seed) });
      // Every question is about an age, none a fill.
      for (const q of round) expect(frameConcepts(q.frame), `${seed}`).toContain('age:say');
      expect(round.filter((q) => q.kind === 'fill')).toHaveLength(0);
      for (const q of round) {
        const be = q.frame.be!;
        if (q.kind === 'type') {
          types++;
          expect(be.noun.age).toBeDefined();
          expect(q.shown).toMatch(/^\S+\[[はも]\] ＿\[です\]$/);
          expect(q.answer).toBe(ageKana(be.noun.age!));
          expect(q.en).toBe(frameEnglish(q.frame));
          if (isIrregularAge(be.noun.age!)) expect(Object.keys(q.why ?? {})).toEqual([regularAge(be.noun.age!)]);
        }
        if (q.kind === 'answer') {
          answers++;
          expect(asksAge(q.frame)).toBe(true);
          expect(q.frame.who!.person.kana).not.toBe('わたし');
          const n = be.known!;
          expect(q.context).toMatch(new RegExp(` is ${n}\\.$`));
          expect(q.options).toHaveLength(3);
          expect(q.options.filter((o) => o.right).map((o) => o.text)).toEqual([`${ageKana(n)}[です]`]);
          expect(new Set(q.options.map((o) => o.text)).size).toBe(3);
          for (const o of q.options) if (!o.right) expect(o.why).toBeTruthy();
          // The number and さい is among the wrong answers where the age changes.
          if (isIrregularAge(n)) expect(q.options.map((o) => o.text)).toContain(`${regularAge(n)}[です]`);
        }
        if (q.kind === 'meaning') {
          meanings++;
          expect(q.options).toHaveLength(3);
          for (const o of q.options) if (o.variant) expect(o.variant.concept).toBe('age:say');
        }
      }
    }
    expect(types).toBeGreaterThanOrEqual(400);
    expect(answers).toBeGreaterThanOrEqual(300);
    expect(meanings).toBeGreaterThanOrEqual(250);
  });

  it('writes the English of an age and of asking one', () => {
    const tanaka = { kana: 'たなかさん', subject: 'Tanaka-san' };
    const age = { negative: false, who: { person: tanaka, also: false }, be: { noun: { kana: 'じゅうはっさい', meaning: '18', age: 18 }, ending: 'is' as const } };
    expect(frameText(age)).toBe('たなかさんは じゅうはっさいです');
    expect(frameEnglish(age)).toBe('Tanaka-san is 18.');
    const how = { negative: false, who: { person: { kana: 'ともだち', subject: 'My friend' }, also: false }, be: { noun: { kana: 'なんさい', meaning: 'how old' }, ending: 'ask' as const, known: 8 } };
    expect(frameText(how)).toBe('ともだちは なんさいですか');
    expect(frameEnglish(how)).toBe('How old is my friend?');
  });

  it('reviews ages in later rounds, built and filled like any です sentence', () => {
    let ages = 0;
    for (let seed = 0; seed < 300; seed++) {
      for (const q of buildCourseRound({ point: 'go-ni-he', rng: mulberry32(seed) })) {
        if (!frameConcepts(q.frame).includes('age:say')) continue;
        ages++;
        if (q.kind === 'build') {
          expect(q.extras.length + q.extraWords.length).toBe(2);
          const answer = buildTiles(q.ja, []);
          expect(buildReady(q.ja, answer) && gradeBuild(q.ja, answer).correct).toBe(true);
        }
      }
    }
    expect(ages).toBeGreaterThan(50);
  });

  it('explains a wrong ending', () => {
    expect(whyNot('desu:not', 'です')).toContain('じゃないです');
    expect(whyNot('ka:question', 'です')).toContain('ですか');
  });
});

describe('rounds', () => {
  const NEW: Record<CoursePointId, readonly Concept[]> = {
    'intro-wa-desu': ['desu:is'],
    'intro-ja-nai': ['desu:not'],
    'intro-ka': ['ka:question'],
    'intro-mo': ['mo:also'],
    'intro-numbers': ['age:say'],
    'things-kore': ['ko:near', 'so:yours', 'a:far'],
    'things-no': ['no:of'],
    'things-kono': ['kono:near', 'sono:yours', 'ano:far'],
    'things-nan-dare': ['nan:what', 'dare:who'],
    'things-ikura': ['price:say'],
    'go-ni-he': ['ni:destination'],
    'go-ni-de': ['ni:verb'],
    'go-de-means': ['de:means'],
    'go-to-with': ['to:with'],
  };

  it('have ten different sentences, mostly the point’s own, in all three kinds', () => {
    for (const point of POINTS) {
      for (let seed = 0; seed < 100; seed++) {
        const round = buildCourseRound({ point, rng: mulberry32(seed) });
        expect(round).toHaveLength(COURSE_PRACTICE.roundSize);
        expect(new Set(round.map((q) => frameKey(q.frame))).size, `${point} ${seed}`).toBe(round.length);
        expect(round.filter((q) => frameConcepts(q.frame).some((c) => NEW[point].includes(c))).length, `${point} ${seed}`).toBeGreaterThanOrEqual(point === 'go-ni-de' ? 2 : 6);
        if (point === 'intro-numbers' || point === 'things-ikura') continue;
        expect(round.some((q) => q.kind === 'build')).toBe(true);
        expect(round.some((q) => q.kind === 'fill')).toBe(true);
      }
    }
  });

  it('ask meanings among three, the wrong ones the same sentence with one thing changed', () => {
    let meanings = 0;
    for (const point of POINTS) {
      for (let seed = 0; seed < 50; seed++) {
        for (const q of buildCourseRound({ point, rng: mulberry32(seed) })) {
          if (q.kind !== 'meaning') continue;
          meanings++;
          expect(q.options).toHaveLength(3);
          expect(q.options.filter((o) => o.variant === null)).toHaveLength(1);
          expect(new Set(q.options.map((o) => o.en)).size).toBe(3);
          for (const o of q.options) if (o.variant) expect(frameText(o.variant.frame)).not.toBe(q.text);
        }
      }
    }
    expect(meanings).toBeGreaterThan(200);
  });

  it('review every earlier pattern over the rounds, not only the first few', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 200; seed++) {
      for (const q of buildCourseRound({ point: 'go-to-with', rng: mulberry32(seed) })) {
        const f = q.frame;
        seen.add(asksAge(f) ? 'howOld' : f.be?.noun.age !== undefined ? 'age' : f.be ? `be:${f.be.ending}${f.who?.also ? ':also' : ''}` : f.what && !f.to ? 'do' : 'other');
      }
    }
    for (const kind of ['howOld', 'age', 'be:is', 'be:not', 'be:ask', 'be:is:also', 'do']) expect(seen, kind).toContain(kind);
  });

  it('prefer familiar words', () => {
    const count = (familiar: Set<string>) => {
      let n = 0;
      for (let seed = 0; seed < 200; seed++) for (const q of buildCourseRound({ point: 'go-de-means', rng: mulberry32(seed), familiar })) if (frameText(q.frame).includes('タクシー')) n++;
      return n;
    };
    expect(count(new Set(['タクシー']))).toBeGreaterThan(count(new Set()) * 1.8);
  });

  it('build questions can be built, with extras that don’t belong', () => {
    for (const point of POINTS) {
      for (let seed = 0; seed < 50; seed++) {
        for (const q of buildCourseRound({ point, rng: mulberry32(seed) })) {
          if (q.kind !== 'build') continue;
          // A です sentence early on has too few particles to offer, and gets a word tile instead.
          expect(q.extras.length + q.extraWords.length).toBe(2);
          // The right answer, as a learner puts it down (the extras left out), can be checked and is right.
          const answer = buildTiles(q.ja, []);
          expect(buildReady(q.ja, answer), `${point} ${seed}: ${q.ja}`).toBe(true);
          expect(gradeBuild(q.ja, answer).correct).toBe(true);
          expect(new Set(q.extras).size).toBe(q.extras.length);
        }
      }
    }
    expect(extraParticles(makeFrame('by', scopeOf('go-de-means'), mulberry32(1)), scopeOf('go-de-means'), mulberry32(1))).not.toContain('で');
  });
});

describe('meanings and mistakes', () => {
  it('turn と into は and も, and “by bus” into getting on it', () => {
    const withFrame = { with: { person: { kana: 'ともだち', subject: 'My friend' }, meaning: 'with a friend' }, to: 'kouen' as const, verb: { kana: 'いきます', en: 'go' }, negative: false };
    const en = variantsOf(withFrame, 'go-to-with', mulberry32(1)).map((v) => frameEnglish(v.frame));
    expect(en.sort()).toEqual(['My friend goes to the park too.', 'My friend goes to the park.']);
    const byFrame = { by: { kana: 'バス', by: 'by bus', on: 'get on the bus' } as const, to: 'eki' as const, verb: { kana: 'いきます', en: 'go' }, negative: false };
    const variants = variantsOf(byFrame, 'go-de-means', mulberry32(1));
    expect(frameText(variants[0]!.frame)).toBe('えきで バスに のります');
    expect(frameEnglish(variants[0]!.frame)).toBe('I get on the bus at the station.');
  });

  it('explain a wrong particle, written for the pair or in general', () => {
    expect(whyNot('de:means', 'に')).toContain('のります');
    expect(whyNot('to:with', 'は')).toContain('With');
    expect(whyNot('o:object', 'と')).toContain('を');
  });
});

describe('mixed rounds', () => {
  const attempt = (missed: string[], at = '2026-12-01T10:00:00Z', level = 'course:go-ni-he') => ({ level, at, missed });

  it('weigh every learned point 1, and more for its concepts missed lately, up to the cap', () => {
    const { maxWeight } = COURSE_PRACTICE.mixed;
    expect(mixWeights(['go-ni-he', 'go-ni-de'], [])).toEqual(new Map([['go-ni-he', 1], ['go-ni-de', 1]]));
    expect(mixWeights(['go-ni-he', 'go-ni-de'], [attempt(['ni:verb']), attempt(['ni:verb'])]).get('go-ni-de')).toBe(3);
    expect(mixWeights(['go-ni-he'], Array.from({ length: 9 }, () => attempt(['ni:destination']))).get('go-ni-he')).toBe(maxWeight);
  });

  it('count slips with what chapters 2 to 4 teach for the points whose sentences ask it', () => {
    const learned = ['intro-wa-desu', 'go-ni-he', 'go-ni-de'] as const;
    const twice = (concept: string) => mixWeights(learned, [attempt([concept]), attempt([concept])]);
    for (const concept of ['o:object', 'de:place']) expect(twice(concept)).toEqual(new Map([['intro-wa-desu', 1], ['go-ni-he', 1], ['go-ni-de', 3]]));
    for (const concept of ['ni:time', 'none:time']) expect(twice(concept)).toEqual(new Map([['intro-wa-desu', 1], ['go-ni-he', 3], ['go-ni-de', 3]]));
  });

  it('leave out points not learned, other drills’ attempts and old misses', () => {
    expect([...mixWeights(['go-de-means'], []).keys()]).toEqual(['go-de-means']);
    expect(mixWeights(['go-ni-he'], [attempt(['ni:destination'], undefined, 'going')]).get('go-ni-he')).toBe(1);
    const old = attempt(['ni:destination'], '2026-01-01T00:00:00Z');
    const recent = Array.from({ length: COURSE_PRACTICE.mixed.recentAttempts }, () => attempt([], '2026-12-01T00:00:00Z', MIXED_LEVEL));
    expect(mixWeights(['go-ni-he'], [old, ...recent]).get('go-ni-he')).toBe(1);
  });

  it('are made only of the learned points’ sentence patterns, more of the weighted one', () => {
    const own = (point: CoursePointId) => buildCourseRound({ point: 'go-de-means', rng: mulberry32(1), weights: new Map([[point, 1]]), size: 40 });
    for (const q of own('go-de-means')) expect(q.frame.by, frameText(q.frame)).toBeDefined();
    let byCount = 0;
    for (let seed = 0; seed < 20; seed++) {
      const round = buildCourseRound({ point: 'go-de-means', rng: mulberry32(seed), weights: new Map<CoursePointId, number>([['go-ni-he', 1], ['go-de-means', 4]]) });
      byCount += round.filter((q) => q.frame.by).length;
    }
    expect(byCount / 200).toBeGreaterThan(0.65);
  });
});

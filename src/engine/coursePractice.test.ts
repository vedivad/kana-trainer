import { describe, expect, it } from 'vitest';
import { COURSE_PRACTICE } from './config.ts';
import {
  COURSE_STAGES,
  type Concept,
  type CoursePointId,
  buildCourseRound,
  extraParticles,
  frameConcepts,
  frameEnglish,
  frameMarked,
  frameText,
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
import { buildTiles, gradeBuild, gradeGaps } from './lesson.ts';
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
    expect(scopeParticles(scopeOf('go-ni-he'))).toEqual(['は', 'も', 'を', 'で', 'に', 'へ', '']);
    expect(scopeParticles(scopeOf('go-to-with'))).toContain('と');
    for (const point of POINTS) {
      const scope = scopeOf(point);
      for (let seed = 0; seed < 60; seed++) {
        for (const q of buildCourseRound({ point, rng: mulberry32(seed) })) {
          for (const c of frameConcepts(q.frame)) expect(scope.concepts.has(c), `${point}: ${c} in ${frameText(q.frame)}`).toBe(true);
          if (q.kind === 'fill') expect(q.choices).toEqual(scopeParticles(scope));
        }
      }
    }
  });
});

describe('rounds', () => {
  const NEW: Record<CoursePointId, Concept> = { 'go-ni-he': 'ni:destination', 'go-ni-de': 'ni:verb', 'go-de-means': 'de:means', 'go-to-with': 'to:with' };

  it('have ten different sentences, mostly the point’s own, in all three kinds', () => {
    for (const point of POINTS) {
      for (let seed = 0; seed < 100; seed++) {
        const round = buildCourseRound({ point, rng: mulberry32(seed) });
        expect(round).toHaveLength(COURSE_PRACTICE.roundSize);
        expect(new Set(round.map((q) => frameText(q.frame))).size, `${point} ${seed}`).toBe(round.length);
        expect(round.filter((q) => frameConcepts(q.frame).includes(NEW[point])).length, `${point} ${seed}`).toBeGreaterThanOrEqual(point === 'go-ni-de' ? 2 : 6);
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
          expect(q.extras).toHaveLength(2);
          expect(gradeBuild(q.ja, buildTiles(q.ja, [])).correct).toBe(true);
          expect(new Set(q.extras).size).toBe(2);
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

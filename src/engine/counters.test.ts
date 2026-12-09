import { describe, expect, it } from 'vitest';
import { COUNTERS } from './config.ts';
import {
  COUNTER_IDS,
  COUNTER_LEVELS,
  LEVEL_COUNTERS,
  buildCountOptions,
  countForms,
  countKey,
  counterClipPieces,
  counterPieces,
  formatCount,
  gradeCount,
  pickCountRound,
} from './counters.ts';
import { mulberry32 } from './rng.ts';

const romaji = (counter: (typeof COUNTER_IDS)[number]) => counterPieces(counter).map((p) => p.romaji);

describe('the counts', () => {
  it('has words of their own for things and for one and two people', () => {
    expect(romaji('tsu')).toEqual(['hitotsu', 'futatsu', 'mittsu', 'yottsu', 'itsutsu', 'muttsu', 'nanatsu', 'yattsu', 'kokonotsu', 'too']);
    expect(romaji('nin')).toEqual(['hitori', 'futari', 'sannin', 'yonin', 'gonin', 'rokunin', 'nananin', 'hachinin', 'kyuunin', 'juunin']);
    expect(counterPieces('nin').filter((p) => p.not).map((p) => p.not)).toEqual(['いちにん', 'ににん', 'よんにん']);
    expect(counterPieces('tsu').some((p) => p.not)).toBe(false);
  });

  it('counts flat things and machines regularly', () => {
    expect(romaji('mai')).toEqual(['ichimai', 'nimai', 'sanmai', 'yonmai', 'gomai', 'rokumai', 'nanamai', 'hachimai', 'kyuumai', 'juumai']);
    expect(counterPieces('dai').some((p) => p.not)).toBe(false);
  });

  it('doubles the consonant before こ and さつ', () => {
    expect(romaji('ko')).toEqual(['ikko', 'niko', 'sanko', 'yonko', 'goko', 'rokko', 'nanako', 'hakko', 'kyuuko', 'jukko']);
    expect(romaji('satsu')).toEqual(['issatsu', 'nisatsu', 'sansatsu', 'yonsatsu', 'gosatsu', 'rokusatsu', 'nanasatsu', 'hassatsu', 'kyuusatsu', 'jussatsu']);
    expect(counterPieces('ko').filter((p) => p.not).map((p) => p.n)).toEqual([1, 6, 8, 10]);
  });

  it('turns h into p and b', () => {
    expect(romaji('hon')).toEqual(['ippon', 'nihon', 'sanbon', 'yonhon', 'gohon', 'roppon', 'nanahon', 'happon', 'kyuuhon', 'juppon']);
    expect(romaji('hai')).toEqual(['ippai', 'nihai', 'sanbai', 'yonhai', 'gohai', 'roppai', 'nanahai', 'happai', 'kyuuhai', 'juppai']);
    expect(romaji('hiki')).toEqual(['ippiki', 'nihiki', 'sanbiki', 'yonhiki', 'gohiki', 'roppiki', 'nanahiki', 'happiki', 'kyuuhiki', 'juppiki']);
    expect(counterPieces('hon')[2]!.not).toBe('さんほん');
  });

  it('has 90 pieces with a clip each, and names what is counted', () => {
    expect(new Set(counterClipPieces().map((p) => p.id)).size).toBe(90);
    expect(formatCount({ counter: 'hon', n: 3 })).toBe('3 bottles');
    expect(formatCount({ counter: 'nin', n: 1 })).toBe('1 person');
  });
});

describe('gradeCount', () => {
  it('accepts the exact romaji only', () => {
    expect(gradeCount(' Sanbon ', { counter: 'hon', n: 3 })).toMatchObject({ correct: true, note: null });
    expect(gradeCount('sanhon', { counter: 'hon', n: 3 }).correct).toBe(false);
    expect(gradeCount('yonnin', { counter: 'nin', n: 4 }).correct).toBe(false);
    expect(gradeCount('', { counter: 'nin', n: 4 }).correct).toBe(false);
  });

  it('counts other readings as right, noted', () => {
    expect(gradeCount('shichinin', { counter: 'nin', n: 7 })).toMatchObject({ correct: true, note: 'alternative' });
    expect(gradeCount('jippon', { counter: 'hon', n: 10 })).toMatchObject({ correct: true, note: 'alternative' });
    expect(countForms({ counter: 'mai', n: 3 }).alternatives).toEqual([]);
  });

  it('takes つ for small things only when the counter was not named', () => {
    expect(gradeCount('hitotsu', { counter: 'ko', n: 1 }).correct).toBe(false);
    expect(gradeCount('hitotsu', { counter: 'ko', n: 1 }, true)).toMatchObject({ correct: true, note: 'alternative' });
    expect(gradeCount('hitotsu', { counter: 'satsu', n: 1 }, true).correct).toBe(false);
  });
});

describe('pickCountRound', () => {
  const round = (level: (typeof COUNTER_LEVELS)[number], seed: number, attempts: Parameters<typeof pickCountRound>[0]['attempts'] = []) =>
    pickCountRound({ level, attempts, rng: mulberry32(seed) });

  it('asks only the level’s counters, a full round without repeats', () => {
    for (const level of COUNTER_LEVELS) {
      for (let seed = 1; seed <= 10; seed++) {
        const counts = round(level, seed);
        expect(counts, level).toHaveLength(COUNTERS.roundSize);
        expect(new Set(counts.map(countKey)).size, level).toBe(COUNTERS.roundSize);
        expect(counts.every((c) => LEVEL_COUNTERS[level].includes(c.counter) && c.n >= 1 && c.n <= 10), level).toBe(true);
      }
    }
  });

  it('asks a count missed lately more often', () => {
    const hits = (attempts: Parameters<typeof pickCountRound>[0]['attempts']) => {
      let sum = 0;
      for (let seed = 1; seed <= 200; seed++) sum += round('mixed', seed, attempts).filter((c) => countKey(c) === 'hon3').length;
      return sum;
    };
    expect(hits([{ keys: ['hon3'], missed: ['hon3'], at: '2026-12-09T10:00:00.000Z' }])).toBeGreaterThan(hits([]) * 1.5);
  });
});

describe('buildCountOptions', () => {
  it('offers four different pictures, the right one among them', () => {
    for (const level of COUNTER_LEVELS) {
      for (let seed = 1; seed <= 30; seed++) {
        const rng = mulberry32(seed);
        const [count] = pickCountRound({ level, attempts: [], rng });
        const options = buildCountOptions(count!, level, rng);
        expect(options).toHaveLength(4);
        expect(new Set(options.map(countKey)).size).toBe(4);
        expect(options.map(countKey)).toContain(countKey(count!));
        expect(options.every((o) => LEVEL_COUNTERS[level].includes(o.counter))).toBe(true);
      }
    }
  });

  it('includes a sound-alike number and, with several counters, the same number of something else', () => {
    const options = buildCountOptions({ counter: 'hon', n: 1 }, 'long', mulberry32(3));
    expect(options.some((o) => o.counter === 'hon' && [6, 8, 10].includes(o.n))).toBe(true);
    expect(options.some((o) => o.counter !== 'hon' && o.n === 1)).toBe(true);
    expect(buildCountOptions({ counter: 'tsu', n: 4 }, 'things', mulberry32(3)).every((o) => o.counter === 'tsu')).toBe(true);
  });
});

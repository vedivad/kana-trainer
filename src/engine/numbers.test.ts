import { describe, expect, it } from 'vitest';
import { NUMBERS } from './config.ts';
import {
  NUMBER_LEVELS,
  NUMBER_RANGES,
  gradeNumber,
  missedByDigits,
  numberClipPieces,
  numberForms,
  parseDigits,
  pickNumberRound,
} from './numbers.ts';
import { mulberry32 } from './rng.ts';

const say = (n: number) => numberForms(n).primary;

describe('numberForms', () => {
  it('says one to ten', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => say(n).kana)).toEqual(['いち', 'に', 'さん', 'よん', 'ご', 'ろく', 'なな', 'はち', 'きゅう', 'じゅう']);
  });

  it('stacks tens and ones', () => {
    expect(say(11).kana).toBe('じゅう いち');
    expect(say(20).romaji).toBe('nijuu');
    expect(say(47).romaji).toBe('yonjuu nana');
    expect(say(99).romaji).toBe('kyuujuu kyuu');
  });

  it('changes the sound of some hundreds and thousands', () => {
    expect([100, 300, 600, 800].map((n) => say(n).romaji)).toEqual(['hyaku', 'sanbyaku', 'roppyaku', 'happyaku']);
    expect([1000, 3000, 8000].map((n) => say(n).romaji)).toEqual(['sen', 'sanzen', 'hassen']);
    expect(say(3650).kana).toBe('さんぜん ろっぴゃく ごじゅう');
  });

  it('skips zeros and says the いち of いちまん', () => {
    expect(say(305).romaji).toBe('sanbyaku go');
    expect(say(4020).romaji).toBe('yonsen nijuu');
    expect(say(10000).romaji).toBe('ichiman');
    expect(say(25000).romaji).toBe('niman gosen');
    expect(say(99999).romaji).toBe('kyuuman kyuusen kyuuhyaku kyuujuu kyuu');
  });

  it('names the regular form the irregular pieces are not', () => {
    const not = (n: number) => say(n).pieces[0]!.not;
    expect([300, 600, 800, 3000, 8000, 10000].map(not)).toEqual(['さんひゃく', 'ろくひゃく', 'はちひゃく', 'さんせん', 'はちせん', 'まん']);
    expect([100, 200, 1000, 40, 7].map(not)).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });

  it('offers the other readings only in the ones place, and いっせん', () => {
    expect(numberForms(4).alternatives.map((f) => f.romaji)).toEqual(['shi']);
    expect(numberForms(17).alternatives.map((f) => f.romaji)).toEqual(['juu shichi']);
    expect(numberForms(40).alternatives).toEqual([]);
    expect(numberForms(900).alternatives).toEqual([]);
    expect(numberForms(1009).alternatives.map((f) => f.romaji)).toEqual(['sen ku', 'issen kyuu', 'issen ku']);
  });

  it('has one clip per piece, 45 in all', () => {
    const ids = numberClipPieces().map((p) => p.id);
    expect(new Set(ids).size).toBe(45);
    for (const level of NUMBER_LEVELS) {
      for (const n of NUMBER_RANGES[level]) for (const p of say(n).pieces) expect(ids).toContain(p.id);
    }
  });
});

describe('gradeNumber', () => {
  it('accepts the exact romaji whatever the spacing and case', () => {
    for (const answer of ['sanzen roppyaku gojuu', 'sanzenroppyakugojuu', ' Sanzen  Roppyaku gojuu. ']) {
      expect(gradeNumber(answer, 3650)).toMatchObject({ correct: true, note: null });
    }
  });

  it('marks the wrong piece, with or without spaces', () => {
    for (const answer of ['sanzen rokuhyaku gojuu', 'sanzenrokuhyakugojuu']) {
      const grade = gradeNumber(answer, 3650);
      expect(grade.correct).toBe(false);
      expect(grade.pieces.map((p) => p.ok)).toEqual([true, false, true]);
      expect(grade.pieces[1]!.typed).toBe('rokuhyaku');
    }
  });

  it('counts the other readings as right, noted, but not before じゅう', () => {
    expect(gradeNumber('shichi', 7)).toMatchObject({ correct: true, note: 'alternative' });
    expect(gradeNumber('juu ku', 19)).toMatchObject({ correct: true, note: 'alternative' });
    expect(gradeNumber('issen', 1000)).toMatchObject({ correct: true, note: 'alternative' });
    expect(gradeNumber('shichijuu', 70).correct).toBe(false);
    expect(gradeNumber('ichihyaku', 100).correct).toBe(false);
    expect(gradeNumber('man', 10000).correct).toBe(false);
  });

  it('takes nothing typed as every piece wrong', () => {
    expect(gradeNumber('', 305).pieces.map((p) => p.ok)).toEqual([false, false]);
  });
});

describe('heard numbers', () => {
  it('reads the digits typed', () => {
    expect(parseDigits('3,650')).toBe(3650);
    expect(parseDigits('')).toBeNull();
  });

  it('blames the pieces whose digit differs', () => {
    expect(missedByDigits(3650, 3650)).toEqual([]);
    expect(missedByDigits(3650, 3850)).toEqual(['h6']);
    expect(missedByDigits(15, 50)).toEqual(['t1', 'o5']);
    expect(missedByDigits(305, 315)).toEqual(['h3', 'o5']);
    expect(missedByDigits(305, null)).toEqual(['h3', 'o5']);
  });
});

describe('pickNumberRound', () => {
  it('stays in the level, without repeats', () => {
    for (const level of NUMBER_LEVELS) {
      const [min, max] = NUMBER_RANGES[level];
      for (let seed = 1; seed <= 20; seed++) {
        const round = pickNumberRound({ level, attempts: [], rng: mulberry32(seed) });
        expect(round).toHaveLength(NUMBERS.roundSize);
        expect(new Set(round).size).toBe(round.length);
        for (const n of round) expect(n >= min && n <= max).toBe(true);
      }
    }
  });

  it('asks numbers with zeros in them often from the hundreds on', () => {
    let zeros = 0;
    for (let seed = 1; seed <= 50; seed++) {
      zeros += pickNumberRound({ level: 'thousands', attempts: [], rng: mulberry32(seed) }).filter((n) => String(n).includes('0')).length;
    }
    // By chance about 27 % of four-digit numbers contain a zero.
    expect(zeros / 500).toBeGreaterThan(0.5);
  });

  it('asks a piece missed lately more often', () => {
    const count = (attempts: Parameters<typeof pickNumberRound>[0]['attempts']) => {
      let hits = 0;
      for (let seed = 1; seed <= 100; seed++) {
        hits += pickNumberRound({ level: 'hundreds', attempts, rng: mulberry32(seed) }).filter((n) => Math.floor(n / 100) === 6).length;
      }
      return hits;
    };
    const missed = [{ keys: ['h6', 't5'], missed: ['h6'], at: '2026-12-09T10:00:00.000Z' }];
    expect(count(missed)).toBeGreaterThan(count([]) * 1.5);
  });
});

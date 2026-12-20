import { describe, expect, it } from 'vitest';
import { ageKana, confusableAges, drawAge, isIrregularAge, regularAge, regularAgeWhy } from './age.ts';
import { matchTypedForm } from './lesson.ts';
import { mulberry32 } from './rng.ts';

describe('ages', () => {
  it('change their sound after 1, 8 and じゅう, and 20 is はたち', () => {
    // Written out by hand.
    const table: Record<number, string> = {
      1: 'いっさい',
      2: 'にさい',
      3: 'さんさい',
      4: 'よんさい',
      7: 'ななさい',
      8: 'はっさい',
      9: 'きゅうさい',
      10: 'じゅっさい',
      11: 'じゅういっさい',
      18: 'じゅうはっさい',
      19: 'じゅうきゅうさい',
      20: 'はたち',
      21: 'にじゅういっさい',
      25: 'にじゅうごさい',
      30: 'さんじゅっさい',
      48: 'よんじゅうはっさい',
      70: 'ななじゅっさい',
      99: 'きゅうじゅうきゅうさい',
    };
    for (const [n, kana] of Object.entries(table)) expect(ageKana(Number(n)), n).toBe(kana);
  });

  it('name the regular form where it is wrong, and only there', () => {
    expect(regularAge(8)).toBe('はちさい');
    expect(regularAgeWhy(8)).toContain('はっさい');
    expect(regularAgeWhy(30)).toContain('じゅっさい');
    expect(regularAgeWhy(20)).toContain('はたち');
    expect(regularAgeWhy(25)).toBeNull();
    expect(isIrregularAge(25)).toBe(false);
    expect(Array.from({ length: 99 }, (_, i) => i + 1).filter(isIrregularAge)).toHaveLength(10 + 10 + 9);
  });

  it('take にじゅっさい for 20 too, as a more formal form', () => {
    expect(matchTypedForm('はたち', 'hatachi')).toBe('はたち');
    expect(matchTypedForm('はたち', 'nijussai')).toBe('にじゅっさい');
    expect(matchTypedForm('はたち', 'nijuusai')).toBeNull();
  });

  it('are confused with ages that sound or look alike, never themselves', () => {
    expect(confusableAges(8).slice(0, 2)).toEqual([18, 80]);
    expect(confusableAges(18)).toContain(8);
    expect(confusableAges(25)).toContain(52);
    expect(confusableAges(30)).toContain(3);
    for (let n = 1; n <= 99; n++) {
      const others = confusableAges(n);
      expect(others.length, String(n)).toBeGreaterThanOrEqual(2);
      for (const m of others) {
        expect(m).not.toBe(n);
        expect(m).toBeGreaterThanOrEqual(1);
        expect(m).toBeLessThanOrEqual(99);
      }
    }
  });

  it('are drawn from 1 to 99, about half with a sound change', () => {
    const rng = mulberry32(5);
    const ages = Array.from({ length: 2000 }, () => drawAge(rng));
    expect(Math.min(...ages)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...ages)).toBeLessThanOrEqual(99);
    const share = ages.filter(isIrregularAge).length / ages.length;
    expect(share).toBeGreaterThan(0.5);
    expect(share).toBeLessThan(0.7);
  });
});

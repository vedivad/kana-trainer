import { describe, expect, it } from 'vitest';
import { DATES } from './config.ts';
import {
  DATE_LEVELS,
  DAY_PIECES,
  MONTH_PIECES,
  WEEKDAY_PIECES,
  dateClipPieces,
  dateForms,
  dateKey,
  daysInMonth,
  formatDate,
  gradeDate,
  missedByPick,
  pickDateRound,
  weekdayOf,
  writtenDate,
} from './dates.ts';
import { mulberry32 } from './rng.ts';

describe('the pieces of a date', () => {
  it('names the months, three of them irregular', () => {
    expect(MONTH_PIECES.map((p) => p.romaji)).toEqual([
      'ichigatsu', 'nigatsu', 'sangatsu', 'shigatsu', 'gogatsu', 'rokugatsu', 'shichigatsu', 'hachigatsu', 'kugatsu', 'juugatsu', 'juuichigatsu', 'juunigatsu',
    ]);
    expect(MONTH_PIECES.filter((p) => p.not).map((p) => p.not)).toEqual(['よんがつ', 'なながつ', 'きゅうがつ']);
  });

  it('has words of their own for the first ten days', () => {
    expect(DAY_PIECES.slice(0, 10).map((p) => p.romaji)).toEqual(['tsuitachi', 'futsuka', 'mikka', 'yokka', 'itsuka', 'muika', 'nanoka', 'youka', 'kokonoka', 'tooka']);
    expect(DAY_PIECES.slice(0, 10).every((p) => p.not)).toBe(true);
  });

  it('says the later days as number + にち, except the 14th, 20th and 24th', () => {
    const day = (n: number) => DAY_PIECES[n - 1]!;
    expect([11, 12, 13, 15, 21, 30, 31].map((n) => day(n).romaji)).toEqual(['juuichinichi', 'juuninichi', 'juusannichi', 'juugonichi', 'nijuuichinichi', 'sanjuunichi', 'sanjuuichinichi']);
    expect([14, 20, 24].map((n) => day(n).romaji)).toEqual(['juuyokka', 'hatsuka', 'nijuuyokka']);
    expect([14, 20, 24].map((n) => day(n).not)).toEqual(['じゅうよんにち', 'にじゅうにち', 'にじゅうよんにち']);
    expect([17, 19, 27, 29].map((n) => day(n).romaji)).toEqual(['juushichinichi', 'juukunichi', 'nijuushichinichi', 'nijuukunichi']);
    expect(DAY_PIECES.slice(10).filter((p) => p.not).map((p) => p.value)).toEqual([14, 20, 24]);
  });

  it('names the weekdays from Monday', () => {
    expect(WEEKDAY_PIECES.map((p) => p.romaji)).toEqual(['getsuyoubi', 'kayoubi', 'suiyoubi', 'mokuyoubi', 'kin\'youbi', 'doyoubi', 'nichiyoubi']);
  });

  it('has 50 pieces with a clip each', () => {
    expect(new Set(dateClipPieces().map((p) => p.id)).size).toBe(50);
  });
});

describe('dateForms', () => {
  it('puts the month first and the weekday last', () => {
    expect(dateForms({ month: 4, day: 14 }).primary.kana).toBe('しがつ じゅうよっか');
    expect(dateForms({ month: 5, day: 3, weekday: 2 }).primary.romaji).toBe('gogatsu mikka kayoubi');
    expect(dateForms({ weekday: 7 }).primary.kana).toBe('にちようび');
  });

  it('offers なな and きゅう for the days said with しち and く', () => {
    expect(dateForms({ day: 17 }).alternatives.map((f) => f.romaji)).toEqual(['juunananichi']);
    expect(dateForms({ month: 9, day: 29 }).alternatives.map((f) => f.romaji)).toEqual(['kugatsu nijuukyuunichi']);
    expect(dateForms({ day: 14 }).alternatives).toEqual([]);
    expect(dateForms({ month: 7 }).alternatives).toEqual([]);
  });

  it('writes and names a date', () => {
    expect(writtenDate({ month: 4, day: 14, weekday: 2 })).toBe('4月14日 火曜日');
    expect(writtenDate({ day: 20 })).toBe('20日');
    expect(formatDate({ month: 4, day: 14, weekday: 2 })).toBe('April 14, Tuesday');
    expect(formatDate({ day: 3 })).toBe('the 3rd');
    expect(formatDate({ month: 7 })).toBe('July');
  });
});

describe('the calendar', () => {
  it('knows the months and weekdays of a year', () => {
    expect(daysInMonth(2)).toBe(29);
    expect(daysInMonth(2, 2026)).toBe(28);
    expect(daysInMonth(2, 2028)).toBe(29);
    expect(daysInMonth(4, 2026)).toBe(30);
    expect(weekdayOf(2026, 12, 9)).toBe(3);
    expect(weekdayOf(2027, 1, 3)).toBe(7);
  });
});

describe('gradeDate', () => {
  it('accepts the exact romaji whatever the spacing and case', () => {
    for (const answer of ['shigatsu juuyokka', 'shigatsujuuyokka', ' Shigatsu  Juuyokka. ']) {
      expect(gradeDate(answer, { month: 4, day: 14 })).toMatchObject({ correct: true, note: null });
    }
  });

  it('marks the wrong piece', () => {
    const grade = gradeDate('yongatsu juuyokka', { month: 4, day: 14 });
    expect(grade.correct).toBe(false);
    expect(grade.pieces.map((p) => p.ok)).toEqual([false, true]);
    expect(grade.pieces[0]!.piece.not).toBe('よんがつ');
    expect(gradeDate('shigatsujuuyonnichi', { month: 4, day: 14 }).pieces.map((p) => p.ok)).toEqual([true, false]);
  });

  it('counts the other readings of days as right, noted, but not of months', () => {
    expect(gradeDate('juunananichi', { day: 17 })).toMatchObject({ correct: true, note: 'alternative' });
    expect(gradeDate('nanagatsu', { month: 7 }).correct).toBe(false);
    expect(gradeDate('yokka', { day: 4 }).correct).toBe(true);
    expect(gradeDate('yonnichi', { day: 4 }).correct).toBe(false);
  });
});

describe('missedByPick', () => {
  it('blames the parts picked wrong', () => {
    const date = { month: 4, day: 14, weekday: 2 };
    expect(missedByPick(date, date)).toEqual([]);
    expect(missedByPick(date, { month: 7, day: 14, weekday: 2 })).toEqual(['m4']);
    expect(missedByPick(date, { month: 4, day: 24, weekday: 5 })).toEqual(['d14', 'w2']);
    expect(missedByPick(date, null)).toEqual(['m4', 'd14', 'w2']);
    expect(missedByPick({ weekday: 1 }, { weekday: 7 })).toEqual(['w1']);
  });
});

describe('pickDateRound', () => {
  const round = (level: (typeof DATE_LEVELS)[number], seed: number, attempts: Parameters<typeof pickDateRound>[0]['attempts'] = []) =>
    pickDateRound({ level, attempts, rng: mulberry32(seed), year: 2026 });

  it('asks only what the level is about, a full round at every level', () => {
    const parts: Record<string, string> = { weekdays: 'weekday', months: 'month', days10: 'day', days31: 'day', full: 'day,month', withWeekday: 'day,month,weekday' };
    for (const level of DATE_LEVELS) {
      for (let seed = 1; seed <= 10; seed++) {
        const dates = round(level, seed);
        expect(dates, level).toHaveLength(DATES.roundSize);
        for (const d of dates) expect(Object.keys(d).sort().join(','), level).toBe(parts[level]);
      }
    }
  });

  it('uses up the weekdays before repeating one, and never twice in a row', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const keys = round('weekdays', seed).map(dateKey);
      expect(new Set(keys.slice(0, 7)).size).toBe(7);
      for (let i = 1; i < keys.length; i++) expect(keys[i]).not.toBe(keys[i - 1]);
    }
  });

  it('stays in the first ten days at that level, and mostly after them at the next', () => {
    let early = 0;
    for (let seed = 1; seed <= 50; seed++) {
      expect(round('days10', seed).every((d) => d.day! <= 10)).toBe(true);
      early += round('days31', seed).filter((d) => d.day! <= 10).length;
    }
    expect(early / 500).toBeLessThan(0.2);
  });

  it('gives level 6 real dates of the year', () => {
    for (const d of round('withWeekday', 4)) {
      expect(d.day!).toBeLessThanOrEqual(daysInMonth(d.month!, 2026));
      expect(d.weekday).toBe(weekdayOf(2026, d.month!, d.day!));
    }
  });

  it('asks a piece missed lately more often', () => {
    const count = (attempts: Parameters<typeof pickDateRound>[0]['attempts']) => {
      let hits = 0;
      for (let seed = 1; seed <= 100; seed++) hits += round('full', seed, attempts).filter((d) => d.day === 14).length;
      return hits;
    };
    const missed = [{ keys: ['m4', 'd14'], missed: ['d14'], at: '2026-12-09T10:00:00.000Z' }];
    expect(count(missed)).toBeGreaterThan(count([]) * 1.5);
  });
});

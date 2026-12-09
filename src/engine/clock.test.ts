import { describe, expect, it } from 'vitest';
import { TIME } from './config.ts';
import { mulberry32 } from './rng.ts';
import {
  type ClockTime,
  type TimeLevel,
  HOUR_PIECES,
  TIME_LEVELS,
  buildClockOptions,
  formatClock,
  gradeTime,
  minutePiece,
  missedByPick,
  normalizeTimeAnswer,
  parseTimeKey,
  pickTimeRound,
  timeClipPieces,
  timeForms,
  timeKey,
  weakSpots,
} from './clock.ts';

const t = (hour: number, minute: number, period?: 'am' | 'pm'): ClockTime => ({ hour, minute, ...(period ? { period } : {}) });

describe('time pieces', () => {
  it('names the hours as the course does', () => {
    expect(HOUR_PIECES.map((p) => p.romaji)).toEqual([
      'ichiji', 'niji', 'sanji', 'yoji', 'goji', 'rokuji', 'shichiji', 'hachiji', 'kuji', 'juuji', 'juuichiji', 'juuniji',
    ]);
    expect(HOUR_PIECES.filter((p) => p.not).map((p) => p.kana)).toEqual(['よじ', 'しちじ', 'くじ']);
  });

  it('names the minutes as the course does, ふん and ぷん', () => {
    const romaji = (m: number) => minutePiece(m).romaji;
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(romaji)).toEqual([
      'ippun', 'nifun', 'sanpun', 'yonpun', 'gofun', 'roppun', 'nanafun', 'happun', 'kyuufun', 'juppun',
    ]);
    expect([11, 14, 16, 19, 20, 30, 45, 58].map(romaji)).toEqual([
      'juuippun', 'juuyonpun', 'juuroppun', 'juukyuufun', 'nijuppun', 'sanjuppun', 'yonjuugofun', 'gojuuhappun',
    ]);
    expect(minutePiece(16).not).toBe('じゅうろくふん');
    expect(minutePiece(20).not).toBe('にじゅうふん');
    expect(minutePiece(5).not).toBeUndefined();
  });

  it('counts minutes as weak spots by their last digit', () => {
    expect(minutePiece(6).key).toBe(minutePiece(46).key);
    expect(minutePiece(10).key).toBe(minutePiece(50).key);
    expect(minutePiece(6).key).not.toBe(minutePiece(8).key);
  });

  it('lists a clip for every piece, with unique ids', () => {
    const pieces = timeClipPieces();
    expect(pieces).toHaveLength(12 + 59 + 5);
    expect(new Set(pieces.map((p) => p.id)).size).toBe(pieces.length);
  });
});

describe('timeForms', () => {
  it('says the course’s examples', () => {
    expect(timeForms(t(5, 30), 'half').primary.kana).toBe('ごじ はん');
    expect(timeForms(t(5, 30), 'half').alternatives.map((f) => f.kana)).toEqual(['ごじ さんじゅっぷん']);
    expect(timeForms(t(3, 0, 'pm'), 'period').primary.kana).toBe('ごご さんじ');
    expect(timeForms(t(9, 15, 'am'), 'period').primary.romaji).toBe('gozen kuji juugofun');
    const mae = timeForms(t(6, 55), 'mae');
    expect(mae.primary.kana).toBe('しちじ ごふん まえ');
    expect(mae.literal?.kana).toBe('ろくじ ごじゅうごふん');
  });

  it('accepts まえ as another way outside its level, and wraps 12 to 1', () => {
    expect(timeForms(t(12, 45), 'five').alternatives.map((f) => f.romaji)).toEqual(['ichiji juugofun mae']);
    expect(timeForms(t(4, 20), 'five').alternatives).toEqual([]);
    expect(timeForms(t(11, 55, 'am'), 'period').alternatives).toEqual([]);
  });

  it('formats and identifies times', () => {
    expect(formatClock(t(4, 5))).toBe('4:05');
    expect(formatClock(t(4, 15, 'pm'))).toBe('4:15 p.m.');
    for (const time of [t(4, 5), t(12, 0), t(9, 15, 'am')]) expect(parseTimeKey(timeKey(time))).toEqual(time);
    expect(parseTimeKey('13:00')).toBeNull();
  });
});

describe('gradeTime', () => {
  it('ignores spacing, case and a closing desu', () => {
    for (const answer of ['yoji juugofun', 'yojijuugofun', ' Yoji  Juugofun ', 'yoji juugofun desu', 'yojijuugofundesu.']) {
      expect(gradeTime(answer, t(4, 15), 'five').correct, answer).toBe(true);
    }
    expect(normalizeTimeAnswer('Yoji Juugofun desu.')).toBe('yoji juugofun');
  });

  it('counts a near miss as wrong and names the piece', () => {
    const grade = gradeTime('yonji juugofun', t(4, 15), 'five');
    expect(grade.correct).toBe(false);
    expect(grade.pieces.map((p) => [p.piece.kana, p.ok, p.typed])).toEqual([
      ['よじ', false, 'yonji'],
      ['じゅうごふん', true, 'juugofun'],
    ]);
  });

  it('finds the wrong piece without spaces too', () => {
    expect(gradeTime('yonjijuugofun', t(4, 15), 'five').pieces.map((p) => [p.ok, p.typed])).toEqual([[false, 'yonji'], [true, '']]);
    expect(gradeTime('kujirokufun', t(9, 6), 'any').pieces.map((p) => [p.ok, p.typed])).toEqual([[true, ''], [false, 'rokufun']]);
    expect(gradeTime('gogosanjihan', t(4, 30, 'pm'), 'period').pieces.map((p) => p.ok)).toEqual([true, false, true]);
  });

  it('marks everything wrong for "I don’t know"', () => {
    const grade = gradeTime('', t(7, 0), 'hours');
    expect(grade.correct).toBe(false);
    expect(grade.pieces.map((p) => p.ok)).toEqual([false]);
  });

  it('accepts さんじゅっぷん for はん, with a note', () => {
    expect(gradeTime('goji han', t(5, 30), 'half')).toMatchObject({ correct: true, note: null });
    const grade = gradeTime('goji sanjuppun', t(5, 30), 'half');
    expect(grade).toMatchObject({ correct: true, note: 'alternative' });
    expect(grade.form.kana).toBe('ごじ さんじゅっぷん');
  });

  it('asks for まえ at its level', () => {
    expect(gradeTime('shichiji gofun mae', t(6, 55), 'mae')).toMatchObject({ correct: true, note: null });
    const literal = gradeTime('rokuji gojuugofun', t(6, 55), 'mae');
    expect(literal).toMatchObject({ correct: false, note: 'literal' });
    expect(literal.pieces.filter((p) => !p.ok).map((p) => p.piece.key)).toEqual(['mae']);
    expect(gradeTime('shichiji gofun mae', t(6, 55), 'five')).toMatchObject({ correct: true, note: 'alternative' });
  });

  it('needs the half of the day where the clock shows one', () => {
    expect(gradeTime('sanji', t(3, 0, 'pm'), 'period').correct).toBe(false);
    expect(gradeTime('gozen sanji', t(3, 0, 'pm'), 'period').pieces.map((p) => p.ok)).toEqual([false, true]);
    expect(gradeTime('gogo sanji', t(3, 0, 'pm'), 'period').correct).toBe(true);
  });
});

describe('pickTimeRound', () => {
  const round = (level: TimeLevel, seed = 1, attempts: Parameters<typeof pickTimeRound>[0]['attempts'] = []) =>
    pickTimeRound({ level, attempts, rng: mulberry32(seed) });

  it('gives a full round without repeats at every level', () => {
    for (const level of TIME_LEVELS) {
      const times = round(level);
      expect(times, level).toHaveLength(TIME.roundSize);
      expect(new Set(times.map(timeKey)).size, level).toBe(times.length);
    }
  });

  it('keeps each level to its own times', () => {
    expect(round('hours').every((x) => x.minute === 0)).toBe(true);
    expect(round('half').every((x) => x.minute === 0 || x.minute === 30)).toBe(true);
    expect(round('five').every((x) => x.minute % 5 === 0 && x.minute > 0)).toBe(true);
    expect(round('period').every((x) => x.period && x.hour < 12)).toBe(true);
    expect(round('mae').every((x) => TIME.maeMinutes.includes(x.minute))).toBe(true);
    expect(round('any').every((x) => !x.period && x.minute > 0)).toBe(true);
  });

  it('is deterministic for a seed', () => {
    expect(round('any', 7)).toEqual(round('any', 7));
    expect(round('any', 7)).not.toEqual(round('any', 8));
  });

  it('asks pieces missed lately more often', () => {
    const missed = [{ keys: ['h4', 'u5'], missed: ['h4'], at: '2026-01-02T10:00:00.000Z' }];
    const count = (attempts: typeof missed) => {
      let fours = 0;
      for (let seed = 0; seed < 300; seed++) fours += round('five', seed, attempts).filter((x) => x.hour === 4).length;
      return fours;
    };
    expect(count(missed)).toBeGreaterThan(count([]) * 1.5);
  });

  it('forgets a weak spot once its latest answers are right', () => {
    const at = (i: number) => `2026-01-02T10:00:${String(i).padStart(2, '0')}.000Z`;
    const attempts = [
      { keys: ['h4'], missed: ['h4'], at: at(0) },
      ...Array.from({ length: TIME.recentAttempts }, (_, i) => ({ keys: ['h4'], missed: [], at: at(i + 1) })),
    ];
    expect(weakSpots(attempts).get('h4')).toBeUndefined();
    expect(weakSpots(attempts.slice(0, 3)).get('h4')).toBe(1);
  });
});

describe('buildClockOptions', () => {
  it('offers the right clock once among distinct clocks of the level', () => {
    for (const level of TIME_LEVELS) {
      for (let seed = 0; seed < 50; seed++) {
        const rng = mulberry32(seed);
        const [time] = pickTimeRound({ level, attempts: [], rng, size: 1 });
        const options = buildClockOptions(time!, level, rng);
        expect(options, level).toHaveLength(TIME.options);
        expect(new Set(options.map(timeKey)).size, level).toBe(options.length);
        expect(options.filter((o) => timeKey(o) === timeKey(time!)), level).toHaveLength(1);
        if (level === 'hours') expect(options.every((o) => o.minute === 0)).toBe(true);
        if (level === 'five') expect(options.every((o) => o.minute % 5 === 0)).toBe(true);
        expect(options.every((o) => Boolean(o.period) === (level === 'period')), level).toBe(true);
      }
    }
  });

  it('tempts with sound-alike hours and mixed-up minutes', () => {
    let seven = 0;
    let fifty = 0;
    for (let seed = 0; seed < 100; seed++) {
      const keys = buildClockOptions(t(1, 15), 'five', mulberry32(seed)).map(timeKey);
      if (keys.includes('7:15') || keys.includes('8:15') || keys.includes('11:15')) seven++;
      if (keys.includes('1:50')) fifty++;
    }
    expect(seven).toBe(100);
    expect(fifty).toBeGreaterThan(20);
  });

  it('shows the other half of the day, and まえ taken the wrong way', () => {
    expect(buildClockOptions(t(3, 0, 'pm'), 'period', mulberry32(1)).map(timeKey)).toContain('3:00am');
    const mae = buildClockOptions(t(6, 55), 'mae', mulberry32(1)).map(timeKey);
    expect(mae).toContain('7:05');
    expect(mae).toContain('7:55');
  });
});

describe('missedByPick', () => {
  it('names the pieces a wrong clock got wrong', () => {
    expect(missedByPick(t(4, 15), t(7, 15), 'five')).toEqual(['h4']);
    expect(missedByPick(t(4, 15), t(4, 50), 'five')).toEqual(['u5']);
    expect(missedByPick(t(4, 30), t(4, 0), 'half')).toEqual(['han']);
    expect(missedByPick(t(3, 0, 'pm'), t(3, 0, 'am'), 'period')).toEqual(['pm']);
    expect(missedByPick(t(4, 15), null, 'five')).toEqual(['h4', 'u5']);
  });
});

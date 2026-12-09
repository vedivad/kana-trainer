// Dates: a generated drill like telling the time and counting. A date is
// built from up to three pieces (month, day, weekday); nearly every mistake
// is one irregular piece (よっか, はつか, しがつ), so answers are graded piece by piece.
import { type TimeAttemptLike, weakSpots } from './clock.ts';
import { DATES } from './config.ts';
import { type PieceResult, diagnosePieces, normalizeRomajiAnswer, squash } from './pieces.ts';
import type { Rng } from './rng.ts';
import { toRomaji } from './romaji.ts';

/** In the order they are taught; each level asks for its own parts of a date. */
export type DateLevel = 'weekdays' | 'months' | 'days10' | 'days31' | 'full' | 'withWeekday';
export const DATE_LEVELS: readonly DateLevel[] = ['weekdays', 'months', 'days10', 'days31', 'full', 'withWeekday'];

/** The parts of a date a question asks for. `weekday`: 1 (Monday) to 7 (Sunday). */
export interface CalendarDate {
  month?: number;
  day?: number;
  weekday?: number;
}

export type DatePieceKind = 'month' | 'day' | 'weekday';

export interface DatePiece {
  kind: DatePieceKind;
  /** The month (1–12), day (1–31) or weekday (1–7). */
  value: number;
  /** Names the piece's audio clip. */
  id: string;
  /** What weak spots are counted by. */
  key: string;
  kana: string;
  romaji: string;
  /** English, for the answer page: "April", "14th", "Tuesday". */
  meaning: string;
  /** A short label for tables and calendars: "Apr", "14", "Tue". */
  short: string;
  /** How it is written: "4月", "14日", "火曜日". */
  written: string;
  /** Irregular pieces: the regular form a learner might expect instead. */
  not?: string;
}

/** One way of saying a date. */
export interface DateForm {
  pieces: DatePiece[];
  /** Pieces separated by spaces. */
  kana: string;
  romaji: string;
}

const NUMBER = ['', 'いち', 'に', 'さん', 'よん', 'ご', 'ろく', 'なな', 'はち', 'きゅう', 'じゅう'];
/** 1 to 31 as said before にち and がつ's regular forms. */
function numberKana(n: number): string {
  const tens = Math.floor(n / 10);
  const unit = n % 10;
  return `${tens === 0 ? '' : tens === 1 ? 'じゅう' : `${NUMBER[tens]}じゅう`}${NUMBER[unit]}`;
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTH_IRREGULAR: Record<number, string> = { 4: 'しがつ', 7: 'しちがつ', 9: 'くがつ' };

const FIRST_DAYS = ['', 'ついたち', 'ふつか', 'みっか', 'よっか', 'いつか', 'むいか', 'なのか', 'ようか', 'ここのか', 'とおか'];
/** Days after the tenth that aren't number + にち, and those said with しち and く. */
const DAY_IRREGULAR: Record<number, string> = { 14: 'じゅうよっか', 20: 'はつか', 24: 'にじゅうよっか' };
const DAY_READING: Record<number, string> = { 17: 'じゅうしちにち', 19: 'じゅうくにち', 27: 'にじゅうしちにち', 29: 'にじゅうくにち' };

const WEEKDAYS: readonly { kana: string; name: string; written: string }[] = [
  { kana: 'げつようび', name: 'Monday', written: '月曜日' },
  { kana: 'かようび', name: 'Tuesday', written: '火曜日' },
  { kana: 'すいようび', name: 'Wednesday', written: '水曜日' },
  { kana: 'もくようび', name: 'Thursday', written: '木曜日' },
  { kana: 'きんようび', name: 'Friday', written: '金曜日' },
  { kana: 'どようび', name: 'Saturday', written: '土曜日' },
  { kana: 'にちようび', name: 'Sunday', written: '日曜日' },
];

function ordinal(n: number): string {
  const suffix = n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th';
  return `${n}${suffix}`;
}

function piece(kind: DatePieceKind, value: number, kana: string, meaning: string, short: string, written: string, not?: string): DatePiece {
  const letter = kind[0]!;
  return { kind, value, id: `d-${letter}${value}`, key: `${letter}${value}`, kana, romaji: toRomaji(kana), meaning, short, written, ...(not ? { not } : {}) };
}

export function monthPiece(month: number): DatePiece {
  const regular = `${numberKana(month)}がつ`;
  const irregular = MONTH_IRREGULAR[month];
  const name = MONTH_NAMES[month - 1]!;
  return piece('month', month, irregular ?? regular, name, name.slice(0, 3), `${month}月`, irregular ? regular : undefined);
}

/** The piece for a day of the month; `kana` overrides the usual reading (じゅうななにち for じゅうしちにち). */
export function dayPiece(day: number, kana?: string): DatePiece {
  const regular = `${numberKana(day)}にち`;
  const irregular = FIRST_DAYS[day] ?? DAY_IRREGULAR[day];
  return piece('day', day, kana ?? irregular ?? DAY_READING[day] ?? regular, ordinal(day), String(day), `${day}日`, irregular ? regular : undefined);
}

/** `weekday`: 1 (Monday) to 7 (Sunday). */
export function weekdayPiece(weekday: number): DatePiece {
  const { kana, name, written } = WEEKDAYS[weekday - 1]!;
  return piece('weekday', weekday, kana, name, name.slice(0, 3), written);
}

/** The reference tables. */
export const MONTH_PIECES: readonly DatePiece[] = Array.from({ length: 12 }, (_, i) => monthPiece(i + 1));
export const DAY_PIECES: readonly DatePiece[] = Array.from({ length: 31 }, (_, i) => dayPiece(i + 1));
export const WEEKDAY_PIECES: readonly DatePiece[] = Array.from({ length: 7 }, (_, i) => weekdayPiece(i + 1));

/** Every piece that has a clip. */
export function dateClipPieces(): { id: string; kana: string; romaji: string }[] {
  return [...WEEKDAY_PIECES, ...MONTH_PIECES, ...DAY_PIECES].map(({ id, kana, romaji }) => ({ id, kana, romaji }));
}

function form(pieces: DatePiece[]): DateForm {
  return { pieces, kana: pieces.map((p) => p.kana).join(' '), romaji: pieces.map((p) => p.romaji).join(' ') };
}

export interface DateForms {
  /** The usual form, shown as the answer. */
  primary: DateForm;
  /** Other correct ways of saying it: なな and きゅう in the 17th, 19th, 27th and 29th. */
  alternatives: DateForm[];
}

/** How a date is said: the month, the day, the weekday, as far as it has them. */
export function dateForms(date: CalendarDate): DateForms {
  const around = (day: DatePiece | null) => [
    ...(date.month ? [monthPiece(date.month)] : []),
    ...(day ? [day] : []),
    ...(date.weekday ? [weekdayPiece(date.weekday)] : []),
  ];
  const primary = form(around(date.day ? dayPiece(date.day) : null));
  const other = date.day && DAY_READING[date.day] ? dayPiece(date.day, `${numberKana(date.day)}にち`) : null;
  return { primary, alternatives: other ? [form(around(other))] : [] };
}

/** How a date is written: "4月14日 火曜日". */
export function writtenDate(date: CalendarDate): string {
  const { pieces } = dateForms(date).primary;
  const monthDay = pieces.filter((p) => p.kind !== 'weekday').map((p) => p.written).join('');
  const weekday = pieces.find((p) => p.kind === 'weekday')?.written ?? '';
  return [monthDay, weekday].filter(Boolean).join(' ');
}

/** "April 14, Tuesday", "the 14th", "April", "Tuesday". */
export function formatDate(date: CalendarDate): string {
  const monthDay = date.month && date.day ? `${MONTH_NAMES[date.month - 1]} ${date.day}` : date.month ? MONTH_NAMES[date.month - 1]! : date.day ? `the ${ordinal(date.day)}` : '';
  const weekday = date.weekday ? WEEKDAYS[date.weekday - 1]!.name : '';
  return [monthDay, weekday].filter(Boolean).join(', ');
}

/** Identifies a date in logs: "4/14/2", "/14/", "//2". */
export function dateKey(date: CalendarDate): string {
  return `${date.month ?? ''}/${date.day ?? ''}/${date.weekday ?? ''}`;
}

// ---- The calendar ----

/** Days in a month; without a year February has its 29. */
export function daysInMonth(month: number, year?: number): number {
  if (month === 2) return year === undefined || (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** The weekday of a date: 1 (Monday) to 7 (Sunday). */
export function weekdayOf(year: number, month: number, day: number): number {
  return ((new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7) + 1;
}

// ---- Rounds ----

interface Weighted {
  date: CalendarDate;
  weight: number;
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

/** Every date a level can ask, with how often relative to the others. `year` gives level 6 its weekdays. */
function levelPool(level: DateLevel, year: number): Weighted[] {
  switch (level) {
    case 'weekdays':
      return range(7).map((weekday) => ({ date: { weekday }, weight: 1 }));
    case 'months':
      return range(12).map((month) => ({ date: { month }, weight: 1 }));
    case 'days10':
      return range(10).map((day) => ({ date: { day }, weight: 1 }));
    case 'days31':
      // Mostly the days after the tenth.
      return range(31).map((day) => ({ date: { day }, weight: day <= 10 ? DATES.reviewWeight : 1 }));
    case 'full':
      return range(12).flatMap((month) => range(daysInMonth(month)).map((day) => ({ date: { month, day }, weight: 1 })));
    case 'withWeekday':
      return range(12).flatMap((month) => range(daysInMonth(month, year)).map((day) => ({ date: { month, day, weekday: weekdayOf(year, month, day) }, weight: 1 })));
  }
}

export interface DateRoundInput {
  level: DateLevel;
  attempts: readonly TimeAttemptLike[];
  rng: Rng;
  /** The calendar the weekdays of level 6 are taken from. */
  year: number;
  size?: number;
}

/**
 * A round of dates for a level, weighted towards pieces missed lately. No
 * date repeats until the level's dates are used up (there are only seven
 * weekdays), and never twice in a row.
 */
export function pickDateRound({ level, attempts, rng, year, size = DATES.roundSize }: DateRoundInput): CalendarDate[] {
  const weak = weakSpots(attempts);
  const all = levelPool(level, year).map(({ date, weight }) => {
    const misses = dateForms(date).primary.pieces.reduce((sum, p) => sum + (weak.get(p.key) ?? 0), 0);
    return { date, weight: weight * (1 + DATES.missBonus * misses) };
  });
  const round: CalendarDate[] = [];
  let pool = [...all];
  while (round.length < size) {
    if (pool.length === 0) {
      const last = round.length > 0 ? dateKey(round[round.length - 1]!) : null;
      pool = all.filter((x) => dateKey(x.date) !== last);
      if (pool.length === 0) break;
    }
    const total = pool.reduce((sum, x) => sum + x.weight, 0);
    let r = rng() * total;
    let i = 0;
    while (i < pool.length - 1 && (r -= pool[i]!.weight) >= 0) i++;
    round.push(pool.splice(i, 1)[0]!.date);
  }
  return round;
}

// ---- Typed answers ----

export type DatePieceResult = PieceResult<DatePiece>;

export interface DateGrade {
  correct: boolean;
  /** The form the answer is shown against: the one typed if it was right, else the usual one. */
  form: DateForm;
  pieces: DatePieceResult[];
  /** 'alternative': right, but the usual form is another (じゅうななにち for じゅうしちにち). */
  note: 'alternative' | null;
}

/**
 * Grades a date typed in romaji. Only an exact match counts: a near miss here
 * is a wrong piece (yonka for よっか), not a typo. Spacing is free.
 */
export function gradeDate(answer: string, date: CalendarDate): DateGrade {
  const normalized = normalizeRomajiAnswer(answer);
  const typed = squash(normalized);
  const { primary, alternatives } = dateForms(date);
  const right = (f: DateForm) => f.pieces.map((p): DatePieceResult => ({ piece: p, ok: true, typed: p.romaji }));
  if (typed === squash(primary.romaji)) return { correct: true, form: primary, pieces: right(primary), note: null };
  const other = alternatives.find((f) => typed === squash(f.romaji));
  if (other) return { correct: true, form: other, pieces: right(other), note: 'alternative' };
  return { correct: false, form: primary, pieces: diagnosePieces(normalized, primary.pieces), note: null };
}

// ---- Dates found on the calendar ----

/** The pieces a wrong date on the calendar shows the learner missed (all of them for "I don't know"). */
export function missedByPick(date: CalendarDate, picked: CalendarDate | null): string[] {
  const { pieces } = dateForms(date).primary;
  if (!picked) return pieces.map((p) => p.key);
  return pieces.filter((p) => picked[p.kind] !== p.value).map((p) => p.key);
}

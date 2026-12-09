import { DATES } from '../../engine/config.ts';
import { type CalendarDate, type DateForm, type DateLevel, type DatePieceResult, dateForms, dateKey, gradeDate, missedByPick, pickDateRound } from '../../engine/dates.ts';
import { normalizeRomajiAnswer } from '../../engine/pieces.ts';
import { addDateAttempt, getDateAttempts } from '../../db/repo.ts';
import type { KanaDb } from '../../db/schema.ts';
import type { DateMode } from '../../types.ts';
import { hasClips } from '../audio.ts';
import { type CoreOptions, Observable, SessionCore } from './sessionCore.ts';
import type { AudioPrefs } from './sessionTypes.ts';

/** The clips a spoken date is put together from: its pieces. */
export function dateClipIds(form: DateForm): string[] {
  return form.pieces.map((p) => p.id);
}

export interface DateItem {
  /** 'type': a calendar page shows the date, the romaji is typed. 'find': the date is spoken (or, without its clips, shown in kana) and found on the calendar. */
  mode: DateMode;
  date: CalendarDate;
  form: DateForm;
  /** 'find' only: the date is only spoken, not shown. */
  heard: boolean;
}

export interface DateFeedback {
  /** What was typed (normalized), or the date picked as `dateKey`; '' for "I don't know". */
  answer: string;
  /** 'find' only: the date picked. */
  picked: CalendarDate | null;
  correct: boolean;
  /** The form shown as the answer (the one typed, if it was another correct way). */
  form: DateForm;
  pieces: DatePieceResult[];
  note: 'alternative' | null;
}

export interface DateResult {
  date: CalendarDate;
  form: DateForm;
  mode: DateMode;
  correct: boolean;
}

export type DateView =
  | {
      status: 'active';
      level: DateLevel;
      /** The calendar level 6 takes its weekdays from. */
      year: number;
      position: number;
      total: number;
      item: DateItem;
      feedback: DateFeedback | null;
      /** Whether this date can be played (voice on and its clips exist). */
      spoken: boolean;
      audio: AudioPrefs;
    }
  | { status: 'done'; level: DateLevel; results: DateResult[]; audio: AudioPrefs };

export interface DateOptions extends CoreOptions {
  /** Whether these clips exist (a spoken date needs all of its pieces). */
  hasAudio?: (ids: readonly string[]) => boolean;
}

/**
 * A round of dates at one level: calendar pages to read aloud (typed in
 * romaji) and spoken dates to find on the calendar. Generated, not scheduled;
 * every attempt is logged with the pieces it missed, which later rounds ask
 * more often.
 */
export class DatePracticeController extends Observable<DateView> {
  private readonly core: SessionCore;
  private readonly level: DateLevel;
  private readonly year: number;
  private readonly round: DateItem[];
  private readonly speak: (form: DateForm) => boolean;
  private index = 0;
  private feedback: DateFeedback | null = null;
  private readonly results: DateResult[] = [];

  private constructor(core: SessionCore, level: DateLevel, year: number, round: DateItem[], speak: (form: DateForm) => boolean) {
    super();
    this.core = core;
    this.level = level;
    this.year = year;
    this.round = round;
    this.speak = speak;
    this.render();
  }

  static async start(db: KanaDb, level: DateLevel, { hasAudio = hasClips, ...options }: DateOptions = {}): Promise<DatePracticeController> {
    const { core } = await SessionCore.load(db, options);
    const attempts = await getDateAttempts(db);
    const year = core.clock().getFullYear();
    const dates = pickDateRound({ level, attempts, rng: core.rng, year });
    const speak = (form: DateForm) => core.audio.enabled && hasAudio(dateClipIds(form));
    const round = dates.map((date): DateItem => {
      const form = dateForms(date).primary;
      const find = core.rng() < DATES.findShare;
      return { mode: find ? 'find' : 'type', date, form, heard: find && speak(form) };
    });
    return new DatePracticeController(core, level, year, round, speak);
  }

  flush(): Promise<void> {
    return this.core.flush();
  }

  /** Say it: the romaji typed ('' for "I don't know"). */
  submit(typed: string): void {
    const item = this.round[this.index];
    if (!item || item.mode !== 'type' || this.feedback) return;
    const grade = gradeDate(typed, item.date);
    const missed = grade.pieces.filter((p) => !p.ok).map((p) => p.piece.key);
    this.answer(item, { answer: normalizeRomajiAnswer(typed), picked: null, correct: grade.correct, form: grade.form, pieces: grade.pieces, note: grade.note }, missed);
  }

  /** Find it: the date picked on the calendar (null for "I don't know"). */
  pick(picked: CalendarDate | null): void {
    const item = this.round[this.index];
    if (!item || item.mode !== 'find' || this.feedback) return;
    const missed = missedByPick(item.date, picked);
    const pieces = item.form.pieces.map((piece): DatePieceResult => ({ piece, ok: !missed.includes(piece.key), typed: '' }));
    this.answer(item, { answer: picked ? dateKey(picked) : '', picked, correct: missed.length === 0, form: item.form, pieces, note: null }, missed);
  }

  dontKnow(): void {
    if (this.round[this.index]?.mode === 'find') this.pick(null);
    else this.submit('');
  }

  next(): void {
    if (!this.feedback) return;
    this.feedback = null;
    this.index++;
    this.render();
  }

  private answer(item: DateItem, feedback: DateFeedback, missed: string[]): void {
    this.feedback = feedback;
    this.results.push({ date: item.date, form: item.form, mode: item.mode, correct: feedback.correct });
    const at = this.core.clock();
    const attempt = {
      date: dateKey(item.date),
      level: this.level,
      mode: item.mode,
      correct: feedback.correct,
      answer: feedback.answer,
      keys: item.form.pieces.map((p) => p.key),
      missed,
    };
    this.core.persist(() => addDateAttempt(this.core.db, attempt, at));
    this.render();
  }

  private render(): void {
    const { audio } = this.core;
    const item = this.round[this.index];
    if (!item) this.publish({ status: 'done', level: this.level, results: [...this.results], audio });
    else {
      this.publish({
        status: 'active',
        level: this.level,
        year: this.year,
        position: this.index,
        total: this.round.length,
        item,
        feedback: this.feedback,
        spoken: this.speak(item.form),
        audio,
      });
    }
  }
}

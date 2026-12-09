import { NUMBERS } from '../../engine/config.ts';
import {
  type NumberForm,
  type NumberLevel,
  type NumberPieceResult,
  gradeNumber,
  missedByDigits,
  normalizeNumberAnswer,
  numberForms,
  parseDigits,
  pickNumberRound,
} from '../../engine/numbers.ts';
import { addNumberAttempt, getNumberAttempts } from '../../db/repo.ts';
import type { KanaDb } from '../../db/schema.ts';
import type { NumberMode } from '../../types.ts';
import { hasClips } from '../audio.ts';
import { type CoreOptions, Observable, SessionCore } from './sessionCore.ts';
import type { AudioPrefs } from './sessionTypes.ts';

/** The clips a spoken number is put together from: its pieces. */
export function numberClipIds(form: NumberForm): string[] {
  return form.pieces.map((p) => p.id);
}

export interface NumberItem {
  /** 'type': the digits are shown, the romaji is typed. 'hear': the number is spoken (or, without its clips, shown in kana) and its digits are typed. */
  mode: NumberMode;
  number: number;
  form: NumberForm;
  /** 'hear' only: the number is only spoken, not shown. */
  heard: boolean;
}

export interface NumberFeedback {
  /** What was typed: the romaji (normalized) or the digits; '' for "I don't know". */
  answer: string;
  correct: boolean;
  /** The form shown as the answer (the one typed, if it was another correct way). */
  form: NumberForm;
  pieces: NumberPieceResult[];
  note: 'alternative' | null;
}

export interface NumberResult {
  number: number;
  form: NumberForm;
  mode: NumberMode;
  correct: boolean;
}

export type NumberView =
  | {
      status: 'active';
      level: NumberLevel;
      position: number;
      total: number;
      item: NumberItem;
      feedback: NumberFeedback | null;
      /** Whether this number can be played (voice on and its clips exist). */
      spoken: boolean;
      audio: AudioPrefs;
    }
  | { status: 'done'; level: NumberLevel; results: NumberResult[]; audio: AudioPrefs };

export interface NumberOptions extends CoreOptions {
  /** Whether these clips exist (a spoken number needs all of its pieces). */
  hasAudio?: (ids: readonly string[]) => boolean;
}

/**
 * A round of counting at one level: numbers to say (typed in romaji) and
 * numbers said, to write down in digits. Generated, not scheduled; every
 * attempt is logged with the pieces it missed, which later rounds ask more
 * often.
 */
export class NumberPracticeController extends Observable<NumberView> {
  private readonly core: SessionCore;
  private readonly level: NumberLevel;
  private readonly round: NumberItem[];
  private readonly speak: (form: NumberForm) => boolean;
  private index = 0;
  private feedback: NumberFeedback | null = null;
  private readonly results: NumberResult[] = [];

  private constructor(core: SessionCore, level: NumberLevel, round: NumberItem[], speak: (form: NumberForm) => boolean) {
    super();
    this.core = core;
    this.level = level;
    this.round = round;
    this.speak = speak;
    this.render();
  }

  static async start(db: KanaDb, level: NumberLevel, { hasAudio = hasClips, ...options }: NumberOptions = {}): Promise<NumberPracticeController> {
    const { core } = await SessionCore.load(db, options);
    const attempts = await getNumberAttempts(db);
    const numbers = pickNumberRound({ level, attempts, rng: core.rng });
    const speak = (form: NumberForm) => core.audio.enabled && hasAudio(numberClipIds(form));
    const round = numbers.map((number): NumberItem => {
      const form = numberForms(number).primary;
      const hear = core.rng() < NUMBERS.hearShare;
      return { mode: hear ? 'hear' : 'type', number, form, heard: hear && speak(form) };
    });
    return new NumberPracticeController(core, level, round, speak);
  }

  flush(): Promise<void> {
    return this.core.flush();
  }

  /** Type it: the romaji typed ('' for "I don't know"). */
  submit(typed: string): void {
    const item = this.round[this.index];
    if (!item || item.mode !== 'type' || this.feedback) return;
    const grade = gradeNumber(typed, item.number);
    const missed = grade.pieces.filter((p) => !p.ok).map((p) => p.piece.key);
    this.answer(item, { answer: normalizeNumberAnswer(typed), correct: grade.correct, form: grade.form, pieces: grade.pieces, note: grade.note }, missed);
  }

  /** Hear it: the digits typed ('' for "I don't know"). */
  submitDigits(digits: string): void {
    const item = this.round[this.index];
    if (!item || item.mode !== 'hear' || this.feedback) return;
    const typed = parseDigits(digits);
    const missed = missedByDigits(item.number, typed);
    const pieces = item.form.pieces.map((piece): NumberPieceResult => ({ piece, ok: !missed.includes(piece.key), typed: '' }));
    this.answer(item, { answer: typed === null ? '' : String(typed), correct: typed === item.number, form: item.form, pieces, note: null }, missed);
  }

  dontKnow(): void {
    if (this.round[this.index]?.mode === 'hear') this.submitDigits('');
    else this.submit('');
  }

  next(): void {
    if (!this.feedback) return;
    this.feedback = null;
    this.index++;
    this.render();
  }

  private answer(item: NumberItem, feedback: NumberFeedback, missed: string[]): void {
    this.feedback = feedback;
    this.results.push({ number: item.number, form: item.form, mode: item.mode, correct: feedback.correct });
    const at = this.core.clock();
    const attempt = {
      number: item.number,
      level: this.level,
      mode: item.mode,
      correct: feedback.correct,
      answer: feedback.answer,
      keys: item.form.pieces.map((p) => p.key),
      missed,
    };
    this.core.persist(() => addNumberAttempt(this.core.db, attempt, at));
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

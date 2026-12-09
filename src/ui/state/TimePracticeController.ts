import {
  type ClockTime,
  type TimeForm,
  type TimeLevel,
  type TimePieceResult,
  DESU,
  buildClockOptions,
  gradeTime,
  missedByPick,
  normalizeTimeAnswer,
  pickTimeRound,
  timeForms,
  timeKey,
} from '../../engine/clock.ts';
import { TIME } from '../../engine/config.ts';
import { addTimeAttempt, getTimeAttempts } from '../../db/repo.ts';
import type { KanaDb } from '../../db/schema.ts';
import { hasClips } from '../audio.ts';
import { type CoreOptions, Observable, SessionCore } from './sessionCore.ts';
import type { AudioPrefs } from './sessionTypes.ts';

/** The clips a spoken time is put together from: its pieces, closed by です. */
export function timeClipIds(form: TimeForm): string[] {
  return [...form.pieces.map((p) => p.id), DESU.id];
}

export type TimeItem =
  /** A clock is shown; the time is typed. */
  | { mode: 'type'; time: ClockTime; form: TimeForm }
  /** The time is read or (`heard`) only spoken; its clock is picked among `options`. */
  | { mode: 'pick'; time: ClockTime; form: TimeForm; options: ClockTime[]; heard: boolean };

export interface TimeFeedback {
  /** Type it: what was typed, normalized ('' for "I don't know"). Pick: the time picked, as `timeKey`. */
  answer: string;
  correct: boolean;
  /** The form shown as the answer (the one typed, if it was another correct way). */
  form: TimeForm;
  pieces: TimePieceResult[];
  note: 'alternative' | 'literal' | null;
}

export interface TimeResult {
  time: ClockTime;
  form: TimeForm;
  mode: TimeItem['mode'];
  correct: boolean;
}

export type TimeView =
  | {
      status: 'active';
      level: TimeLevel;
      position: number;
      total: number;
      item: TimeItem;
      feedback: TimeFeedback | null;
      /** Whether the spoken time can be played (voice on and the clips exist). */
      spoken: boolean;
      audio: AudioPrefs;
    }
  | { status: 'done'; level: TimeLevel; results: TimeResult[]; spoken: boolean; audio: AudioPrefs };

export interface TimeOptions extends CoreOptions {
  /** Whether these clips exist (a spoken time needs all of its pieces). */
  hasAudio?: (ids: readonly string[]) => boolean;
}

/**
 * A round of telling the time at one level: clocks to read aloud (typed in
 * romaji) and spoken times to find the clock for. Generated, not scheduled;
 * every attempt is logged with the pieces it missed, which later rounds ask
 * more often.
 */
export class TimePracticeController extends Observable<TimeView> {
  private readonly core: SessionCore;
  private readonly level: TimeLevel;
  private readonly round: TimeItem[];
  private readonly spoken: boolean;
  private index = 0;
  private feedback: TimeFeedback | null = null;
  private readonly results: TimeResult[] = [];

  private constructor(core: SessionCore, level: TimeLevel, round: TimeItem[], spoken: boolean) {
    super();
    this.core = core;
    this.level = level;
    this.round = round;
    this.spoken = spoken;
    this.render();
  }

  static async start(db: KanaDb, level: TimeLevel, { hasAudio = hasClips, ...options }: TimeOptions = {}): Promise<TimePracticeController> {
    const { core } = await SessionCore.load(db, options);
    const attempts = await getTimeAttempts(db);
    const times = pickTimeRound({ level, attempts, rng: core.rng });
    const speak = (form: TimeForm) => core.audio.enabled && hasAudio(timeClipIds(form));
    const round = times.map((time): TimeItem => {
      const form = timeForms(time, level).primary;
      if (core.rng() >= TIME.pickShare) return { mode: 'type', time, form };
      const options = buildClockOptions(time, level, core.rng);
      return { mode: 'pick', time, form, options, heard: speak(form) && core.rng() < TIME.heardShare };
    });
    return new TimePracticeController(core, level, round, round.every((item) => speak(item.form)));
  }

  flush(): Promise<void> {
    return this.core.flush();
  }

  /** Type it: the romaji typed ('' for "I don't know"). */
  submit(typed: string): void {
    const item = this.round[this.index];
    if (!item || item.mode !== 'type' || this.feedback) return;
    const grade = gradeTime(typed, item.time, this.level);
    const missed = grade.pieces.filter((p) => !p.ok).map((p) => p.piece.key);
    this.answer(item, { answer: normalizeTimeAnswer(typed), correct: grade.correct, form: grade.form, pieces: grade.pieces, note: grade.note }, missed);
  }

  /** Pick: the clock chosen (null for "I don't know"). */
  pick(picked: ClockTime | null): void {
    const item = this.round[this.index];
    if (!item || item.mode !== 'pick' || this.feedback) return;
    const correct = picked !== null && timeKey(picked) === timeKey(item.time);
    const missed = correct ? [] : missedByPick(item.time, picked, this.level);
    const pieces = item.form.pieces.map((piece): TimePieceResult => ({ piece, ok: !missed.includes(piece.key), typed: '' }));
    this.answer(item, { answer: picked ? timeKey(picked) : '', correct, form: item.form, pieces, note: null }, missed);
  }

  dontKnow(): void {
    if (this.round[this.index]?.mode === 'pick') this.pick(null);
    else this.submit('');
  }

  next(): void {
    if (!this.feedback) return;
    this.feedback = null;
    this.index++;
    this.render();
  }

  private answer(item: TimeItem, feedback: TimeFeedback, missed: string[]): void {
    this.feedback = feedback;
    this.results.push({ time: item.time, form: item.form, mode: item.mode, correct: feedback.correct });
    const at = this.core.clock();
    const attempt = {
      time: timeKey(item.time),
      level: this.level,
      mode: item.mode,
      correct: feedback.correct,
      answer: feedback.answer,
      keys: item.form.pieces.map((p) => p.key),
      missed,
    };
    this.core.persist(() => addTimeAttempt(this.core.db, attempt, at));
    this.render();
  }

  private render(): void {
    const { audio } = this.core;
    const item = this.round[this.index];
    if (!item) this.publish({ status: 'done', level: this.level, results: [...this.results], spoken: this.spoken, audio });
    else {
      this.publish({
        status: 'active',
        level: this.level,
        position: this.index,
        total: this.round.length,
        item,
        feedback: this.feedback,
        spoken: this.spoken,
        audio,
      });
    }
  }
}

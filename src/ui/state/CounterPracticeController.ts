import { COUNTERS } from '../../engine/config.ts';
import { type Count, type CountPiece, type CounterLevel, buildCountOptions, countKey, countPiece, gradeCount, pickCountRound } from '../../engine/counters.ts';
import { normalizeRomajiAnswer } from '../../engine/pieces.ts';
import { addCounterAttempt, getCounterAttempts } from '../../db/repo.ts';
import type { KanaDb } from '../../db/schema.ts';
import type { CounterMode } from '../../types.ts';
import { hasClips } from '../audio.ts';
import { type CoreOptions, Observable, SessionCore } from './sessionCore.ts';
import type { AudioPrefs } from './sessionTypes.ts';

export interface CounterItem {
  /** 'type': a picture shows the things, the count is typed. 'pick': the count is spoken (or, without its clip, shown in kana) and its picture picked. */
  mode: CounterMode;
  count: Count;
  piece: CountPiece;
  /** 'pick' only: the pictures to choose from. */
  options: Count[];
  /** 'pick' only: the count is only spoken, not shown. */
  heard: boolean;
}

export interface CounterFeedback {
  /** What was typed (normalized), or the count picked as `countKey`; '' for "I don't know". */
  answer: string;
  /** 'pick' only: the picture picked. */
  picked: Count | null;
  correct: boolean;
  /** The form shown as the answer (the one typed, if it was another correct way). */
  piece: CountPiece;
  note: 'alternative' | null;
}

export interface CounterResult {
  count: Count;
  piece: CountPiece;
  mode: CounterMode;
  correct: boolean;
}

export type CounterView =
  | {
      status: 'active';
      level: CounterLevel;
      position: number;
      total: number;
      item: CounterItem;
      feedback: CounterFeedback | null;
      /** Whether this count can be played (voice on and its clip exists). */
      spoken: boolean;
      audio: AudioPrefs;
    }
  | { status: 'done'; level: CounterLevel; results: CounterResult[]; audio: AudioPrefs };

export interface CounterOptions extends CoreOptions {
  /** Whether these clips exist. */
  hasAudio?: (ids: readonly string[]) => boolean;
}

/**
 * A round of counts at one level: pictures of things to count aloud (typed in
 * romaji) and spoken counts to find the picture for. Generated, not
 * scheduled; every attempt is logged, and counts missed are asked more often.
 */
export class CounterPracticeController extends Observable<CounterView> {
  private readonly core: SessionCore;
  private readonly level: CounterLevel;
  private readonly round: CounterItem[];
  private readonly speak: (piece: CountPiece) => boolean;
  private index = 0;
  private feedback: CounterFeedback | null = null;
  private readonly results: CounterResult[] = [];

  private constructor(core: SessionCore, level: CounterLevel, round: CounterItem[], speak: (piece: CountPiece) => boolean) {
    super();
    this.core = core;
    this.level = level;
    this.round = round;
    this.speak = speak;
    this.render();
  }

  static async start(db: KanaDb, level: CounterLevel, { hasAudio = hasClips, ...options }: CounterOptions = {}): Promise<CounterPracticeController> {
    const { core } = await SessionCore.load(db, options);
    const attempts = await getCounterAttempts(db);
    const counts = pickCountRound({ level, attempts, rng: core.rng });
    const speak = (piece: CountPiece) => core.audio.enabled && hasAudio([piece.id]);
    const round = counts.map((count): CounterItem => {
      const piece = countPiece(count);
      const pick = core.rng() < COUNTERS.pickShare;
      return { mode: pick ? 'pick' : 'type', count, piece, options: pick ? buildCountOptions(count, level, core.rng) : [], heard: pick && speak(piece) };
    });
    return new CounterPracticeController(core, level, round, speak);
  }

  flush(): Promise<void> {
    return this.core.flush();
  }

  /** Say it: the romaji typed ('' for "I don't know"). */
  submit(typed: string): void {
    const item = this.round[this.index];
    if (!item || item.mode !== 'type' || this.feedback) return;
    const grade = gradeCount(typed, item.count, this.level === 'mixed');
    this.answer(item, { answer: normalizeRomajiAnswer(typed), picked: null, correct: grade.correct, piece: grade.piece, note: grade.note });
  }

  /** Pick it: the picture picked (null for "I don't know"). */
  pick(picked: Count | null): void {
    const item = this.round[this.index];
    if (!item || item.mode !== 'pick' || this.feedback) return;
    const correct = picked !== null && countKey(picked) === countKey(item.count);
    this.answer(item, { answer: picked ? countKey(picked) : '', picked, correct, piece: item.piece, note: null });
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

  private answer(item: CounterItem, feedback: CounterFeedback): void {
    this.feedback = feedback;
    this.results.push({ count: item.count, piece: item.piece, mode: item.mode, correct: feedback.correct });
    const at = this.core.clock();
    const key = countKey(item.count);
    const attempt = { count: key, level: this.level, mode: item.mode, correct: feedback.correct, answer: feedback.answer, keys: [key], missed: feedback.correct ? [] : [key] };
    this.core.persist(() => addCounterAttempt(this.core.db, attempt, at));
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
        spoken: this.speak(item.piece),
        audio,
      });
    }
  }
}

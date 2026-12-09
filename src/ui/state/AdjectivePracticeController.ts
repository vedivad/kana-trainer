import { normalizeRomajiAnswer } from '../../engine/pieces.ts';
import { type AdjectiveGrade, type AdjectiveLevel, type AdjectivePiece, type AdjectiveQuestion, conjugate, gradeAdjective, pickAdjectiveRound, questionKeys } from '../../engine/adjectives.ts';
import { addAdjectiveAttempt, getAdjectiveAttempts } from '../../db/repo.ts';
import type { KanaDb } from '../../db/schema.ts';
import { type CoreOptions, Observable, SessionCore } from './sessionCore.ts';
import type { AudioPrefs } from './sessionTypes.ts';

export interface AdjectiveItem {
  question: AdjectiveQuestion;
  /** The form asked for. */
  piece: AdjectivePiece;
}

export interface AdjectiveFeedback {
  /** What was typed (normalized); '' for "I don't know". */
  answer: string;
  grade: AdjectiveGrade;
}

export interface AdjectiveResult {
  item: AdjectiveItem;
  correct: boolean;
}

export type AdjectiveView =
  | {
      status: 'active';
      level: AdjectiveLevel;
      position: number;
      total: number;
      item: AdjectiveItem;
      feedback: AdjectiveFeedback | null;
      audio: AudioPrefs;
    }
  | { status: 'done'; level: AdjectiveLevel; results: AdjectiveResult[]; audio: AudioPrefs };

/**
 * A round of adjective forms at one level: adjectives to change into the form
 * asked for, and sentences whose cue words decide the form. Generated, not
 * scheduled; every attempt is logged with the form and cue words it missed,
 * which later rounds ask more often.
 */
export class AdjectivePracticeController extends Observable<AdjectiveView> {
  private readonly core: SessionCore;
  private readonly level: AdjectiveLevel;
  private readonly round: AdjectiveItem[];
  private index = 0;
  private feedback: AdjectiveFeedback | null = null;
  private readonly results: AdjectiveResult[] = [];

  private constructor(core: SessionCore, level: AdjectiveLevel, round: AdjectiveItem[]) {
    super();
    this.core = core;
    this.level = level;
    this.round = round;
    this.render();
  }

  static async start(db: KanaDb, level: AdjectiveLevel, options: CoreOptions = {}): Promise<AdjectivePracticeController> {
    const { core } = await SessionCore.load(db, options);
    const attempts = await getAdjectiveAttempts(db);
    const round = pickAdjectiveRound({ level, attempts, rng: core.rng }).map((question): AdjectiveItem => ({ question, piece: conjugate(question.adjective, question.target) }));
    return new AdjectivePracticeController(core, level, round);
  }

  flush(): Promise<void> {
    return this.core.flush();
  }

  /** The romaji typed ('' for "I don't know"). */
  submit(typed: string): void {
    const item = this.round[this.index];
    if (!item || this.feedback) return;
    const grade = gradeAdjective(typed, item.question);
    this.feedback = { answer: normalizeRomajiAnswer(typed), grade };
    this.results.push({ item, correct: grade.correct });
    const at = this.core.clock();
    const { question } = item;
    const attempt = {
      adjective: question.adjective.id,
      form: question.target,
      level: this.level,
      mode: question.mode,
      correct: grade.correct,
      answer: this.feedback.answer,
      keys: questionKeys(question),
      // "I don't know" misses everything that was asked.
      missed: typed.trim() === '' ? questionKeys(question) : grade.missed,
    };
    this.core.persist(() => addAdjectiveAttempt(this.core.db, attempt, at));
    this.render();
  }

  dontKnow(): void {
    this.submit('');
  }

  next(): void {
    if (!this.feedback) return;
    this.feedback = null;
    this.index++;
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
        audio,
      });
    }
  }
}

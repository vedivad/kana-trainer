import { normalizeRomajiAnswer } from '../../engine/pieces.ts';
import { type DictionaryPiece, dictionaryPiece } from '../../engine/verbGroups.ts';
import {
  type PlainGrade,
  type PlainLevel,
  type PlainPiece,
  type PlainQuestion,
  PLAIN_FORM_INFO,
  gradePlain,
  gradePlainPick,
  pickPlainRound,
  plainKeys,
  plainPickOptions,
  plainPiece,
} from '../../engine/verbPlain.ts';
import { type VerbPiece, conjugate } from '../../engine/verbs.ts';
import { addVerbAttempt, getVerbAttempts } from '../../db/repo.ts';
import type { KanaDb } from '../../db/schema.ts';
import { type CoreOptions, Observable, SessionCore } from './sessionCore.ts';
import type { AudioPrefs } from './sessionTypes.ts';

export interface PlainItem {
  question: PlainQuestion;
  /** The verb's dictionary form, shown (or, from the polite form, named). */
  dictionary: DictionaryPiece;
  /** Its polite twin, shown where the plain form is asked from it. */
  polite: VerbPiece;
  /** The plain form asked for. */
  piece: PlainPiece;
  /** The forms to pick from, for a pick question. */
  options: string[];
}

export interface PlainFeedback {
  /** What was typed (normalized), or the form picked; '' for "I don't know". */
  answer: string;
  grade: PlainGrade;
}

export interface PlainResult {
  item: PlainItem;
  correct: boolean;
}

export type PlainView =
  | { status: 'active'; level: PlainLevel; position: number; total: number; item: PlainItem; feedback: PlainFeedback | null; audio: AudioPrefs }
  | { status: 'done'; level: PlainLevel; results: PlainResult[]; audio: AudioPrefs };

/**
 * A round of plain forms at one level: typed from the dictionary form or from
 * the polite twin, or (at the last level) picked among three. Generated, not
 * scheduled; attempts go to the verbs' log with the form or rule they missed,
 * which later rounds ask more often.
 */
export class VerbPlainController extends Observable<PlainView> {
  private readonly core: SessionCore;
  private readonly level: PlainLevel;
  private readonly round: PlainItem[];
  private index = 0;
  private feedback: PlainFeedback | null = null;
  private readonly results: PlainResult[] = [];

  private constructor(core: SessionCore, level: PlainLevel, round: PlainItem[]) {
    super();
    this.core = core;
    this.level = level;
    this.round = round;
    this.render();
  }

  static async start(db: KanaDb, level: PlainLevel, options: CoreOptions = {}): Promise<VerbPlainController> {
    const { core } = await SessionCore.load(db, options);
    const attempts = await getVerbAttempts(db);
    const round = pickPlainRound({ level, attempts, rng: core.rng }).map(
      (question): PlainItem => ({
        question,
        dictionary: dictionaryPiece(question.verb),
        polite: conjugate(question.verb, PLAIN_FORM_INFO[question.form].polite),
        piece: plainPiece(question.verb, question.form),
        options: question.mode === 'pick' ? plainPickOptions(question, core.rng) : [],
      }),
    );
    return new VerbPlainController(core, level, round);
  }

  flush(): Promise<void> {
    return this.core.flush();
  }

  /** The romaji typed ('' for "I don't know"). */
  submit(typed: string): void {
    const item = this.round[this.index];
    if (!item || this.feedback || item.question.mode === 'pick') return;
    this.answered(item, normalizeRomajiAnswer(typed), gradePlain(typed, item.question));
  }

  /** The form picked, for a pick question (null for "I don't know"). */
  pick(kana: string | null): void {
    const item = this.round[this.index];
    if (!item || this.feedback || item.question.mode !== 'pick') return;
    this.answered(item, kana ?? '', gradePlainPick(kana, item.question));
  }

  dontKnow(): void {
    if (this.round[this.index]?.question.mode === 'pick') this.pick(null);
    else this.submit('');
  }

  next(): void {
    if (!this.feedback) return;
    this.feedback = null;
    this.index++;
    this.render();
  }

  private answered(item: PlainItem, answer: string, grade: PlainGrade): void {
    this.feedback = { answer, grade };
    this.results.push({ item, correct: grade.correct });
    const at = this.core.clock();
    const { question } = item;
    const attempt = {
      verb: question.verb.id,
      form: `plain-${question.form}`,
      level: this.level,
      mode: question.mode,
      correct: grade.correct,
      answer,
      keys: plainKeys(question.verb, question.form),
      missed: grade.missed,
    };
    this.core.persist(() => addVerbAttempt(this.core.db, attempt, at));
    this.render();
  }

  private render(): void {
    const { audio } = this.core;
    const item = this.round[this.index];
    if (!item) this.publish({ status: 'done', level: this.level, results: [...this.results], audio });
    else this.publish({ status: 'active', level: this.level, position: this.index, total: this.round.length, item, feedback: this.feedback, audio });
  }
}

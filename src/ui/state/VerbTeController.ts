import { normalizeRomajiAnswer } from '../../engine/pieces.ts';
import { type DictionaryPiece, dictionaryPiece } from '../../engine/verbGroups.ts';
import { type TeGrade, type TeLevel, type TePiece, type TeQuestion, gradeEndingPick, gradeTe, pickTeRound, teKeys, tePiece } from '../../engine/verbTe.ts';
import { addVerbAttempt, getVerbAttempts } from '../../db/repo.ts';
import type { KanaDb } from '../../db/schema.ts';
import { type CoreOptions, Observable, SessionCore } from './sessionCore.ts';
import type { AudioPrefs } from './sessionTypes.ts';

export interface TeItem {
  question: TeQuestion;
  /** The verb as it is shown: its dictionary form. */
  dictionary: DictionaryPiece;
  /** Its て-form. */
  piece: TePiece;
}

export interface TeFeedback {
  /** What was typed (normalized), or the ending picked; '' for "I don't know". */
  answer: string;
  grade: TeGrade;
}

export interface TeResult {
  item: TeItem;
  correct: boolean;
}

export type TeView =
  | { status: 'active'; level: TeLevel; position: number; total: number; item: TeItem; feedback: TeFeedback | null; audio: AudioPrefs }
  | { status: 'done'; level: TeLevel; results: TeResult[]; audio: AudioPrefs };

/**
 * A round of て-forms at one level, each verb shown in its dictionary form:
 * the form is typed, or (at the last level) only its ending is picked.
 * Generated, not scheduled; attempts go to the verbs' log with the rule they
 * missed, which later rounds ask more often.
 */
export class VerbTeController extends Observable<TeView> {
  private readonly core: SessionCore;
  private readonly level: TeLevel;
  private readonly round: TeItem[];
  private index = 0;
  private feedback: TeFeedback | null = null;
  private readonly results: TeResult[] = [];

  private constructor(core: SessionCore, level: TeLevel, round: TeItem[]) {
    super();
    this.core = core;
    this.level = level;
    this.round = round;
    this.render();
  }

  static async start(db: KanaDb, level: TeLevel, options: CoreOptions = {}): Promise<VerbTeController> {
    const { core } = await SessionCore.load(db, options);
    const attempts = await getVerbAttempts(db);
    const round = pickTeRound({ level, attempts, rng: core.rng }).map((question): TeItem => ({ question, dictionary: dictionaryPiece(question.verb), piece: tePiece(question.verb) }));
    return new VerbTeController(core, level, round);
  }

  flush(): Promise<void> {
    return this.core.flush();
  }

  /** The romaji typed ('' for "I don't know"). */
  submit(typed: string): void {
    const item = this.round[this.index];
    if (!item || this.feedback || item.question.mode !== 'change') return;
    this.answered(item, normalizeRomajiAnswer(typed), gradeTe(typed, item.question));
  }

  /** The ending picked, where only the ending is asked (null for "I don't know"). */
  pick(ending: string | null): void {
    const item = this.round[this.index];
    if (!item || this.feedback || item.question.mode !== 'ending') return;
    this.answered(item, ending ?? '', gradeEndingPick(ending, item.question));
  }

  dontKnow(): void {
    if (this.round[this.index]?.question.mode === 'ending') this.pick(null);
    else this.submit('');
  }

  next(): void {
    if (!this.feedback) return;
    this.feedback = null;
    this.index++;
    this.render();
  }

  private answered(item: TeItem, answer: string, grade: TeGrade): void {
    this.feedback = { answer, grade };
    this.results.push({ item, correct: grade.correct });
    const at = this.core.clock();
    const { question } = item;
    const attempt = { verb: question.verb.id, form: 'te', level: this.level, mode: question.mode, correct: grade.correct, answer, keys: teKeys(question.verb), missed: grade.missed };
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

import { normalizeRomajiAnswer } from '../../engine/pieces.ts';
import { type DictionaryPiece, type VerbGroup, dictionaryPiece } from '../../engine/verbGroups.ts';
import { type VerbGrade, type VerbLevel, type VerbPiece, type VerbQuestion, conjugate, gradeGroupPick, gradeVerb, pickVerbRound, questionKeys } from '../../engine/verbs.ts';
import { addVerbAttempt, getVerbAttempts } from '../../db/repo.ts';
import type { KanaDb } from '../../db/schema.ts';
import { hasClips } from '../audio.ts';
import { type CoreOptions, Observable, SessionCore } from './sessionCore.ts';
import type { AudioPrefs } from './sessionTypes.ts';

export interface VerbItem {
  question: VerbQuestion;
  /** The verb as it is shown: its dictionary form. */
  dictionary: DictionaryPiece;
  /** The form asked for (where the group is asked: the ます form, shown with the answer). */
  piece: VerbPiece;
}

export interface VerbFeedback {
  /** What was typed (normalized), or the group picked; '' for "I don't know". */
  answer: string;
  grade: VerbGrade;
}

export interface VerbResult {
  item: VerbItem;
  correct: boolean;
}

export type VerbView =
  | {
      status: 'active';
      level: VerbLevel;
      position: number;
      total: number;
      item: VerbItem;
      feedback: VerbFeedback | null;
      /** Whether the answer can be played (voice on and its clip exists). */
      spoken: boolean;
      audio: AudioPrefs;
    }
  | { status: 'done'; level: VerbLevel; results: VerbResult[]; audio: AudioPrefs };

export interface VerbOptions extends CoreOptions {
  /** Whether these clips exist. */
  hasAudio?: (ids: readonly string[]) => boolean;
}

/**
 * A round of verbs at one level, each shown in its dictionary form: its ます
 * form or its group, a form to change it into, or a sentence whose cue words
 * decide the form. Generated, not scheduled; every attempt is logged with the
 * group, form and cue words it missed, which later rounds ask more often.
 */
export class VerbPracticeController extends Observable<VerbView> {
  private readonly core: SessionCore;
  private readonly level: VerbLevel;
  private readonly round: VerbItem[];
  private readonly speak: (piece: VerbPiece) => boolean;
  private index = 0;
  private feedback: VerbFeedback | null = null;
  private readonly results: VerbResult[] = [];

  private constructor(core: SessionCore, level: VerbLevel, round: VerbItem[], speak: (piece: VerbPiece) => boolean) {
    super();
    this.core = core;
    this.level = level;
    this.round = round;
    this.speak = speak;
    this.render();
  }

  static async start(db: KanaDb, level: VerbLevel, { hasAudio = hasClips, ...options }: VerbOptions = {}): Promise<VerbPracticeController> {
    const { core } = await SessionCore.load(db, options);
    const attempts = await getVerbAttempts(db);
    const round = pickVerbRound({ level, attempts, rng: core.rng }).map(
      (question): VerbItem => ({ question, dictionary: dictionaryPiece(question.verb), piece: conjugate(question.verb, question.target) }),
    );
    return new VerbPracticeController(core, level, round, (piece) => core.audio.enabled && hasAudio([piece.id]));
  }

  flush(): Promise<void> {
    return this.core.flush();
  }

  /** The romaji typed ('' for "I don't know"). */
  submit(typed: string): void {
    const item = this.round[this.index];
    if (!item || this.feedback || item.question.mode === 'group') return;
    this.answered(item, normalizeRomajiAnswer(typed), gradeVerb(typed, item.question));
  }

  /** The group picked, where the group is asked (null for "I don't know"). */
  pick(group: VerbGroup | null): void {
    const item = this.round[this.index];
    if (!item || this.feedback || item.question.mode !== 'group') return;
    this.answered(item, group ?? '', gradeGroupPick(group, item.question));
  }

  dontKnow(): void {
    if (this.round[this.index]?.question.mode === 'group') this.pick(null);
    else this.submit('');
  }

  next(): void {
    if (!this.feedback) return;
    this.feedback = null;
    this.index++;
    this.render();
  }

  private answered(item: VerbItem, answer: string, grade: VerbGrade): void {
    this.feedback = { answer, grade };
    this.results.push({ item, correct: grade.correct });
    const at = this.core.clock();
    const { question } = item;
    const attempt = {
      verb: question.verb.id,
      form: question.mode === 'group' ? 'group' : question.target,
      level: this.level,
      mode: question.mode,
      correct: grade.correct,
      answer,
      keys: questionKeys(question),
      // "I don't know" misses everything that was asked.
      missed: answer === '' ? questionKeys(question) : grade.missed,
    };
    this.core.persist(() => addVerbAttempt(this.core.db, attempt, at));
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

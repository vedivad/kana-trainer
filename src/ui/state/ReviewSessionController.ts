import { KANA_BY_ID } from '../../data/kana.ts';
import { type McMode, rateMultipleChoice } from '../../engine/rating.ts';
import { RATING } from '../../engine/scheduler.ts';
import { type SessionItem, buildPracticeSession, buildTestSession, requeue, shouldRequeue } from '../../engine/session.ts';
import type { KanaDb } from '../../db/schema.ts';
import type { Mode, Rating } from '../../types.ts';
import { type CoreOptions, Observable, SessionCore } from './sessionCore.ts';
import {
  type QuestionStep,
  type SessionController,
  type SessionSummary,
  type SessionView,
  emptySummary,
} from './sessionTypes.ts';

const MC_MODES: ReadonlySet<Mode> = new Set<Mode>(['recognition', 'recall', 'listening']);

/**
 * Runs a test (the scheduled review: graded) or a practice session (free
 * training: ungraded, only confusions are kept). Holds no scheduling or
 * distractor logic of its own; React subscribes to its view.
 */
export class ReviewSessionController extends Observable<SessionView> implements SessionController {
  private index = 0;
  private step: QuestionStep | null = null;
  private pendingRequeue = false;
  /** How often each card already came back this session. */
  private readonly requeues = new Map<string, number>();
  private readonly summary: SessionSummary = emptySummary();
  private readonly core: SessionCore;
  private readonly kind: 'test' | 'practice';
  private queue: SessionItem[];

  private constructor(core: SessionCore, kind: 'test' | 'practice', queue: SessionItem[]) {
    super();
    this.core = core;
    this.kind = kind;
    this.queue = queue;
    core.onError = () => this.render();
    this.prepareStep();
    this.render();
  }

  static async start(db: KanaDb, options: CoreOptions & { kind: 'test' | 'practice' }): Promise<ReviewSessionController> {
    const { core, state, confusions } = await SessionCore.load(db, options);
    const now = core.clock();
    const queue =
      options.kind === 'test'
        ? buildTestSession({
            cards: state.cards,
            settings: state.settings,
            reviewsDoneToday: state.reviewsToday,
            enabledModes: core.enabledModes,
            script: state.script,
            now,
            rng: core.rng,
          })
        : buildPracticeSession({
            cards: state.cards,
            confusions,
            enabledModes: new Set([...core.enabledModes].filter((m) => MC_MODES.has(m))),
            script: state.script,
            now,
            rng: core.rng,
          });
    return new ReviewSessionController(core, options.kind, queue);
  }

  flush(): Promise<void> {
    return this.core.flush();
  }

  answer(optionIndex: number, responseMs: number): void {
    const step = this.step;
    if (!step || step.feedback || step.selfCheck) return;
    const option = step.options[optionIndex];
    if (!option) return;
    const rating = rateMultipleChoice(step.mode, option.correct, responseMs);
    this.apply(step, rating, option.correct, option.label, responseMs, optionIndex, option.correct ? undefined : option.kanaId);
  }

  selfRate(knewIt: boolean, responseMs: number): void {
    const step = this.step;
    if (!step || step.feedback || !step.selfCheck) return;
    const answer = knewIt ? 'self: knew it' : 'self: did not know';
    this.apply(step, knewIt ? RATING.Good : RATING.Again, knewIt, answer, responseMs, null);
  }

  next(): void {
    if (!this.step?.feedback) return;
    const item = this.queue[this.index];
    if (this.pendingRequeue && item?.kind === 'card') {
      const next = requeue(this.queue, this.index, item, this.core.rng);
      if (next) {
        this.queue = next;
        this.requeues.set(item.cardId, (this.requeues.get(item.cardId) ?? 0) + 1);
      }
    }
    this.pendingRequeue = false;
    this.index++;
    this.prepareStep();
    this.render();
  }

  // Learn-only actions.
  submitTyped(): void {}
  continueIntro(): void {}
  dontKnow(): void {}
  skipCheck(): void {}
  continueOverview(): void {}

  private apply(
    step: QuestionStep,
    rating: Rating,
    correct: boolean,
    answer: string,
    responseMs: number,
    chosenIndex: number | null,
    chosenKanaId?: string,
  ): void {
    this.summary.reviewed++;
    if (correct) this.summary.correct++;
    if (this.kind === 'test') {
      this.core.grade(step.kana, step.mode, { rating, correct, answer, responseMs, chosenKanaId });
    } else if (chosenKanaId) {
      // Practice never touches scheduling: only confusions are kept.
      this.core.logConfusion(step.kana, chosenKanaId, step.mode);
    }
    const item = this.queue[this.index];
    this.pendingRequeue = item?.kind === 'card' && shouldRequeue(correct, this.requeues.get(item.cardId) ?? 0);
    this.step = { ...step, feedback: { chosenIndex, correct, rating } };
    this.render();
  }

  /** Finds the next presentable item at or after `index`. */
  private prepareStep(): void {
    this.step = null;
    for (; this.index < this.queue.length; this.index++) {
      const item = this.queue[this.index]!;
      const kana = KANA_BY_ID.get(item.kanaId);
      if (!kana || item.kind !== 'card' || !MC_MODES.has(item.mode) || !this.core.enabledModes.has(item.mode)) continue;
      this.step = this.core.question(kana, item.mode as McMode);
      return;
    }
  }

  private render(): void {
    const base = {
      kind: this.kind,
      title: this.kind === 'test' ? 'Test' : 'Practice',
      summary: { ...this.summary },
      error: this.core.error,
    };
    this.publish(
      this.step
        ? { ...base, status: 'active', position: this.index, total: this.queue.length, step: this.step }
        : { ...base, status: 'done' },
    );
  }
}

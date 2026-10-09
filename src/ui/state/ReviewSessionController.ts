import { KANA_BY_ID, getKana } from '../../data/kana.ts';
import { SETS_BY_ID } from '../../data/sets.ts';
import { cardId, createCardRecord, practiceModes } from '../../engine/cards.ts';
import {
  type McMode,
  type WritingOutcome,
  normalizeTypedAnswer,
  rateMultipleChoice,
  rateTyped,
  rateWriting,
  typedConfusion,
} from '../../engine/rating.ts';
import { RATING } from '../../engine/scheduler.ts';
import { type SessionItem, buildPracticeSession, buildTestSession, requeue, shouldRequeue } from '../../engine/session.ts';
import type { KanaDb } from '../../db/schema.ts';
import type { Kana, KanaSet, Mode, Rating } from '../../types.ts';
import { type CoreOptions, Observable, SessionCore } from './sessionCore.ts';
import {
  type QuestionStep,
  type SessionController,
  type TypedStep,
  type WritingStep,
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
  private step: QuestionStep | TypedStep | WritingStep | null = null;
  private pendingRequeue = false;
  /** How often each card already came back this session. */
  private readonly requeues = new Map<string, number>();
  private readonly summary: SessionSummary = emptySummary();
  private readonly core: SessionCore;
  private readonly kind: 'test' | 'practice';
  private readonly title: string;
  private queue: SessionItem[];

  private constructor(core: SessionCore, kind: 'test' | 'practice', queue: SessionItem[], title: string) {
    super();
    this.core = core;
    this.kind = kind;
    this.queue = queue;
    this.title = title;
    core.onError = () => this.render();
    this.prepareStep();
    this.render();
  }

  static async start(
    db: KanaDb,
    options: CoreOptions & { kind: 'test' | 'practice'; sets?: readonly string[] },
  ): Promise<ReviewSessionController> {
    const { core, state, confusions } = await SessionCore.load(db, options);
    const now = core.clock();
    const mcModes = new Set([...state.reviewModes].filter((m) => MC_MODES.has(m)));

    if (options.kind === 'practice' && options.sets?.length) {
      // Custom practice: any sets of the active script, taught or not. Characters without
      // cards get in-memory ones (never saved); they count as seen for this session's options.
      const sets = options.sets
        .map((id) => SETS_BY_ID.get(id))
        .filter((s): s is KanaSet => s?.script === state.script);
      const kanaIds = sets.flatMap((s) => s.kanaIds);
      core.treatAsSeen(kanaIds);
      const existing = new Map(state.cards.map((c) => [c.id, c]));
      const cards = kanaIds.flatMap((id) =>
        practiceModes(getKana(id))
          .filter((m) => mcModes.has(m))
          .map((m) => existing.get(cardId(id, m)) ?? createCardRecord(id, m, now)),
      );
      const queue = buildPracticeSession({ cards, confusions, enabledModes: mcModes, now, rng: core.rng });
      const title = sets.length <= 2 ? `Practice · ${sets.map((s) => s.name).join(', ')}` : `Practice · ${sets.length} sets`;
      return new ReviewSessionController(core, 'practice', queue, title);
    }

    const queue =
      options.kind === 'test'
        ? buildTestSession({
            cards: state.cards,
            settings: state.settings,
            reviewsDoneToday: state.reviewsToday,
            enabledModes: state.reviewModes,
            script: state.script,
            now,
            rng: core.rng,
          })
        : buildPracticeSession({
            cards: state.cards,
            confusions,
            enabledModes: mcModes,
            script: state.script,
            now,
            rng: core.rng,
          });
    return new ReviewSessionController(core, options.kind, queue, options.kind === 'test' ? 'Test' : 'Practice');
  }

  flush(): Promise<void> {
    return this.core.flush();
  }

  answer(optionIndex: number, responseMs: number): void {
    const step = this.step;
    if (step?.kind !== 'question' || step.feedback || step.selfCheck) return;
    const option = step.options[optionIndex];
    if (!option) return;
    const rating = rateMultipleChoice(step.mode, option.correct, responseMs);
    this.apply(step, rating, option.correct, option.label, responseMs, optionIndex, option.correct ? undefined : option.kanaId);
  }

  selfRate(knewIt: boolean, responseMs: number): void {
    const step = this.step;
    if (step?.kind !== 'question' || step.feedback || !step.selfCheck) return;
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

  /** A typed card's answer (typo leniency per rateTyped; kana cards get none). */
  submitTyped(typed: string, responseMs: number): void {
    const step = this.step;
    if (step?.kind !== 'typed' || step.feedback) return;
    const answer = normalizeTypedAnswer(typed);
    const { rating, correct, exact } = rateTyped(answer, step.kana.romaji);
    const chosenKanaId = correct ? undefined : typedConfusion(answer, step.kana);
    this.record(step.kana, 'typed', rating, correct, answer, responseMs, chosenKanaId);
    this.step = { ...step, feedback: { answer, correct, exact, rating } };
    this.render();
  }

  /** A finished writing card: graded by its corrections (§5.3). */
  submitWriting(outcome: WritingOutcome, responseMs: number): void {
    const step = this.step;
    if (step?.kind !== 'writing' || step.feedback) return;
    const rating = rateWriting(outcome);
    const correct = rating !== RATING.Again;
    const answer = outcome.usedShowMe ? 'show me' : `corrections: ${outcome.corrections}`;
    this.record(step.kana, 'writing', rating, correct, answer, responseMs, undefined);
    this.step = { ...step, feedback: { ...outcome, correct, rating } };
    this.render();
  }

  // Learn-only actions.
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
    this.record(step.kana, step.mode, rating, correct, answer, responseMs, chosenKanaId);
    this.step = { ...step, feedback: { chosenIndex, correct, rating } };
    this.render();
  }

  /** Grades (test) or logs the confusion (practice), and decides whether the card comes back. */
  private record(
    kana: Kana,
    mode: Mode,
    rating: Rating,
    correct: boolean,
    answer: string,
    responseMs: number,
    chosenKanaId: string | undefined,
  ): void {
    this.summary.reviewed++;
    if (correct) this.summary.correct++;
    if (this.kind === 'test') {
      this.core.grade(kana, mode, { rating, correct, answer, responseMs, chosenKanaId });
    } else if (chosenKanaId) {
      // Practice never touches scheduling: only confusions are kept.
      this.core.logConfusion(kana, chosenKanaId, mode);
    }
    const item = this.queue[this.index];
    this.pendingRequeue = item?.kind === 'card' && shouldRequeue(correct, this.requeues.get(item.cardId) ?? 0);
  }

  /** Finds the next presentable item at or after `index`. */
  private prepareStep(): void {
    this.step = null;
    for (; this.index < this.queue.length; this.index++) {
      const item = this.queue[this.index]!;
      const kana = KANA_BY_ID.get(item.kanaId);
      if (!kana || item.kind !== 'card') continue;
      if (item.mode === 'typed') {
        this.step = { kind: 'typed', kana, feedback: null };
        return;
      }
      if (item.mode === 'writing') {
        this.step = { kind: 'writing', kana, feedback: null };
        return;
      }
      if (!MC_MODES.has(item.mode)) continue;
      this.step = this.core.question(kana, item.mode as McMode);
      return;
    }
  }

  private render(): void {
    const base = {
      kind: this.kind,
      audio: this.core.audio,
      title: this.title,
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

import { KANA_BY_ID } from '../../data/kana.ts';
import { SETS_BY_ID } from '../../data/sets.ts';
import {
  type CardsByMode,
  createCardRecord,
  createUnlockedCardRecord,
  introModes,
  modesToCreate,
} from '../../engine/cards.ts';
import { type Option, buildOptions, personalConfusionWeights, promptNamesScript } from '../../engine/distractors.ts';
import { type McMode, rateMultipleChoice } from '../../engine/rating.ts';
import { type Rng, rngFromTime } from '../../engine/rng.ts';
import { RATING, reviewFsrsCard } from '../../engine/scheduler.ts';
import {
  type SessionItem,
  buildLearnSession,
  buildPracticeSession,
  buildTestSession,
  requeue,
  shouldRequeue,
} from '../../engine/session.ts';
import { addConfusion, getConfusions, introduceKana, recordReview, saveCards } from '../../db/repo.ts';
import type { KanaDb } from '../../db/schema.ts';
import type { CardRecord, ConfusionRecord, Kana, Mode, Rating, Script } from '../../types.ts';
import { ENABLED_MODES } from '../config.ts';
import { syncDerivedState } from './appState.ts';

const MC_MODES: ReadonlySet<Mode> = new Set<Mode>(['recognition', 'recall', 'listening']);

export interface Feedback {
  /** Index of the chosen option; null for a self-rated question. */
  chosenIndex: number | null;
  correct: boolean;
  rating: Rating;
}

export type Step =
  | { kind: 'intro'; kana: Kana; setName: string }
  | {
      kind: 'question';
      kana: Kana;
      mode: McMode;
      /** Name the target script in the prompt ("hiragana for 'he'"). */
      namesScript: boolean;
      options: Option[];
      /** No distractors exist: reveal the answer and let the learner rate themselves. */
      selfCheck: boolean;
      feedback: Feedback | null;
    };

export interface SessionSummary {
  reviewed: number;
  correct: number;
  introduced: number;
  /** Characters introduced in this session, in order. */
  introducedKanaIds: string[];
}

/**
 * test: the scheduled review of everything due. learn: introduce one set.
 * practice: free training on everything learned; doesn't touch scheduling.
 */
export type SessionKind = 'test' | 'learn' | 'practice';

interface ViewBase {
  kind: SessionKind;
  /** e.g. "Test", "Learn · ka-row", "Practice". */
  title: string;
  summary: SessionSummary;
  error: string | null;
}

export type SessionView =
  | (ViewBase & { status: 'active'; position: number; total: number; step: Step })
  | (ViewBase & { status: 'done' });

export interface StartOptions {
  kind: SessionKind;
  /** Learn: the set picked on Home. */
  chosenSetId?: string;
  clock?: () => Date;
  rng?: Rng;
  enabledModes?: ReadonlySet<Mode>;
}

interface Init {
  db: KanaDb;
  kind: SessionKind;
  title: string;
  queue: SessionItem[];
  cards: Map<string, CardRecord>;
  introducedIds: Set<string>;
  confusions: ConfusionRecord[];
  clock: () => Date;
  rng: Rng;
  enabledModes: ReadonlySet<Mode>;
}

const MC_ENABLED = (enabled: ReadonlySet<Mode>) => new Set([...enabled].filter((m) => MC_MODES.has(m)));

/**
 * Runs one session (test, learn or practice): builds the queue, presents
 * intro and question steps, saves every answer and requeues as the engine
 * says. Holds no scheduling or distractor logic of its own; React subscribes
 * to its view.
 */
export class ReviewSessionController {
  private index = 0;
  private step: Step | null = null;
  private pendingRequeue = false;
  private error: string | null = null;
  private readonly summary: SessionSummary = { reviewed: 0, correct: 0, introduced: 0, introducedKanaIds: [] };
  private view!: SessionView;
  private readonly listeners = new Set<() => void>();
  private writes: Promise<void> = Promise.resolve();
  private confusionWeights: Map<string, number>;
  private readonly db: KanaDb;
  private readonly kind: SessionKind;
  private readonly title: string;
  private queue: SessionItem[];
  private readonly cards: Map<string, CardRecord>;
  private readonly introducedIds: Set<string>;
  private readonly confusions: ConfusionRecord[];
  private readonly clock: () => Date;
  private readonly rng: Rng;
  private readonly enabledModes: ReadonlySet<Mode>;

  private constructor(init: Init) {
    this.db = init.db;
    this.kind = init.kind;
    this.title = init.title;
    this.queue = init.queue;
    this.cards = init.cards;
    this.introducedIds = init.introducedIds;
    this.confusions = init.confusions;
    this.clock = init.clock;
    this.rng = init.rng;
    this.enabledModes = init.enabledModes;
    this.confusionWeights = personalConfusionWeights(init.confusions, init.clock());
    this.prepareStep();
    this.render();
  }

  static async start(db: KanaDb, options: StartOptions): Promise<ReviewSessionController> {
    const { kind } = options;
    const clock = options.clock ?? (() => new Date());
    const enabledModes = options.enabledModes ?? ENABLED_MODES;
    const now = clock();
    const rng = options.rng ?? rngFromTime(now);
    const state = await syncDerivedState(db, now, enabledModes);
    const confusions = await getConfusions(db);

    let queue: SessionItem[];
    let title: string;
    if (kind === 'test') {
      title = 'Test';
      queue = buildTestSession({
        cards: state.cards,
        settings: state.settings,
        reviewsDoneToday: state.reviewsToday,
        enabledModes,
        now,
        rng,
      });
    } else if (kind === 'learn') {
      const learn = buildLearnSession({
        introduced: state.introduced,
        unlockedSetIds: state.unlockedSetIds,
        chosenSetId: options.chosenSetId,
        enabledModes,
      });
      title = learn.set ? `Learn · ${learn.set.name}` : 'Learn';
      queue = learn.queue;
    } else {
      title = 'Practice';
      queue = buildPracticeSession({ cards: state.cards, confusions, enabledModes: MC_ENABLED(enabledModes), now, rng });
    }

    return new ReviewSessionController({
      db,
      kind,
      title,
      queue,
      cards: new Map(state.cards.map((c) => [c.id, c])),
      introducedIds: new Set(state.introduced.map((r) => r.kanaId)),
      confusions,
      clock,
      rng,
      enabledModes,
    });
  }

  // ---- React binding ----

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getView = (): SessionView => this.view;

  /** Resolves once every answer so far is saved. */
  flush(): Promise<void> {
    return this.writes;
  }

  // ---- Actions ----

  /** Finish an intro step: the character is introduced and its first cards created. */
  continueIntro(): void {
    const step = this.step;
    if (step?.kind !== 'intro') return;
    const now = this.clock();
    const created = introModes(step.kana)
      .filter((m) => this.enabledModes.has(m))
      .map((m) => createCardRecord(step.kana.id, m, now));
    for (const c of created) this.cards.set(c.id, c);
    this.introducedIds.add(step.kana.id);
    this.summary.introduced++;
    this.summary.introducedKanaIds.push(step.kana.id);
    this.persist(() => introduceKana(this.db, step.kana.id, created, now));
    this.advance();
  }

  /** Answer a multiple-choice question. */
  answer(optionIndex: number, responseMs: number): void {
    const step = this.step;
    if (step?.kind !== 'question' || step.feedback || step.selfCheck) return;
    const option = step.options[optionIndex];
    if (!option) return;
    const rating = rateMultipleChoice(step.mode, option.correct, responseMs);
    this.applyReview(step, rating, option.correct, option.label, responseMs, optionIndex, option.correct ? undefined : option.kanaId);
  }

  /** Rate a self-check question (no distractors available). */
  selfRate(knewIt: boolean, responseMs: number): void {
    const step = this.step;
    if (step?.kind !== 'question' || step.feedback || !step.selfCheck) return;
    const rating = knewIt ? RATING.Good : RATING.Again;
    this.applyReview(step, rating, knewIt, knewIt ? 'self: knew it' : 'self: did not know', responseMs, null);
  }

  /** Move on after feedback. */
  next(): void {
    if (this.step?.kind !== 'question' || !this.step.feedback) return;
    if (this.pendingRequeue) {
      const item = this.queue[this.index];
      if (item?.kind === 'card') this.queue = requeue(this.queue, this.index, item, this.rng);
    }
    this.pendingRequeue = false;
    this.advance();
  }

  // ---- Internals ----

  private applyReview(
    step: Extract<Step, { kind: 'question' }>,
    rating: Rating,
    correct: boolean,
    answer: string,
    responseMs: number,
    chosenIndex: number | null,
    chosenKanaId?: string,
  ): void {
    const now = this.clock();
    const item = this.queue[this.index] as Extract<SessionItem, { kind: 'card' }>;

    if (chosenKanaId) {
      const at = now.toISOString();
      this.confusions.push({ id: '', targetKanaId: step.kana.id, chosenKanaId, mode: step.mode, at, updatedAt: at });
      this.confusionWeights = personalConfusionWeights(this.confusions, now);
    }
    this.summary.reviewed++;
    if (correct) this.summary.correct++;
    this.step = { ...step, feedback: { chosenIndex, correct, rating } };

    if (this.kind === 'practice') {
      // Practice never touches scheduling: only confusions are kept, and misses come back.
      this.pendingRequeue = !correct;
      if (chosenKanaId) {
        this.persist(() => addConfusion(this.db, { targetKanaId: step.kana.id, chosenKanaId, mode: step.mode }, now));
      }
      this.render();
      return;
    }

    const card = this.cards.get(item.cardId)!;
    const updated: CardRecord = { ...card, fsrs: reviewFsrsCard(card.fsrs, rating, now) };
    this.cards.set(updated.id, updated);
    const unlocked = modesToCreate(step.kana, this.cardsByMode(step.kana.id))
      .filter((m) => this.enabledModes.has(m))
      .map((m) => createUnlockedCardRecord(step.kana.id, m, now));
    for (const c of unlocked) this.cards.set(c.id, c);
    this.pendingRequeue = shouldRequeue(rating, updated.fsrs, now);

    this.persist(async () => {
      await recordReview(this.db, { card: updated, rating, correct, responseMs, answer, chosenKanaId }, now);
      if (unlocked.length > 0) await saveCards(this.db, unlocked, now);
    });
    this.render();
  }

  private cardsByMode(kanaId: string): CardsByMode {
    const byMode: CardsByMode = {};
    for (const c of this.cards.values()) if (c.kanaId === kanaId) byMode[c.mode] = c;
    return byMode;
  }

  private advance(): void {
    this.index++;
    this.prepareStep();
    this.render();
  }

  /** Finds the next presentable item at or after `index`. */
  private prepareStep(): void {
    this.step = null;
    for (; this.index < this.queue.length; this.index++) {
      const item = this.queue[this.index]!;
      const kana = KANA_BY_ID.get(item.kanaId);
      if (!kana) continue;
      if (item.kind === 'intro') {
        this.step = { kind: 'intro', kana, setName: SETS_BY_ID.get(kana.setId)?.name ?? '' };
        return;
      }
      const card = this.cards.get(item.cardId);
      if (!card || !MC_MODES.has(item.mode) || !this.enabledModes.has(item.mode)) continue;
      const mode = item.mode as McMode;
      const ctx = {
        introducedKanaIds: this.introducedIds,
        activeScripts: this.activeScripts(),
        confusionWeights: this.confusionWeights,
      };
      const options = buildOptions({ kana, state: card.fsrs.state }, mode, ctx, this.rng);
      this.step = {
        kind: 'question',
        kana,
        mode,
        namesScript: promptNamesScript(mode, ctx),
        options,
        selfCheck: options.length < 2,
        feedback: null,
      };
      return;
    }
  }

  private activeScripts(): Set<Script> {
    const scripts = new Set<Script>();
    for (const id of this.introducedIds) {
      const kana = KANA_BY_ID.get(id);
      if (kana) scripts.add(kana.script);
    }
    return scripts;
  }

  private persist(write: () => Promise<unknown>): void {
    this.writes = this.writes.then(write).then(
      () => undefined,
      (e: unknown) => {
        console.error(e);
        this.error = 'Could not save your progress. Answers from now on may not be saved.';
        this.render();
      },
    );
  }

  private render(): void {
    const base: ViewBase = {
      kind: this.kind,
      title: this.title,
      summary: { ...this.summary, introducedKanaIds: [...this.summary.introducedKanaIds] },
      error: this.error,
    };
    this.view = this.step
      ? { ...base, status: 'active', position: this.index, total: this.queue.length, step: this.step }
      : { ...base, status: 'done' };
    for (const listener of this.listeners) listener();
  }
}

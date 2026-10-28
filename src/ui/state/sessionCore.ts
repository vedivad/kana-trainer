import { KANA_BY_ID } from '../../data/kana.ts';
import {
  type CardsByMode,
  cardId,
  createCardRecord,
  createUnlockedCardRecord,
  introModes,
  modesToCreate,
} from '../../engine/cards.ts';
import { buildOptions, personalConfusionWeights, promptNamesScript } from '../../engine/distractors.ts';
import type { McMode } from '../../engine/rating.ts';
import { type Rng, rngFromTime } from '../../engine/rng.ts';
import { reviewFsrsCard } from '../../engine/scheduler.ts';
import { addConfusion, getConfusions, introduceKana, recordReview, saveCards } from '../../db/repo.ts';
import type { KanaDb } from '../../db/schema.ts';
import type { CardRecord, CardState, ConfusionRecord, Kana, Mode, Rating, Script } from '../../types.ts';
import { ENABLED_MODES } from '../config.ts';
import { type SyncedState, syncDerivedState } from './appState.ts';
import type { AudioPrefs, QuestionStep } from './sessionTypes.ts';

export interface CoreOptions {
  clock?: () => Date;
  rng?: Rng;
  enabledModes?: ReadonlySet<Mode>;
}

export interface GradeInput {
  rating: Rating;
  correct: boolean;
  answer: string;
  responseMs: number;
  /** For a wrong multiple-choice answer: the kana whose option was chosen. */
  chosenKanaId?: string;
  /** When the answer was given (defaults to now). */
  at?: Date;
}

/**
 * State and operations shared by every session controller: the learner's
 * cards and confusions, option building, grading (FSRS + persistence + mode
 * unlocks), introductions and serialized writes. Contains no scheduling or
 * distractor logic itself; it calls the engine.
 */
export class SessionCore {
  readonly db: KanaDb;
  readonly cards: Map<string, CardRecord>;
  readonly introducedIds: Set<string>;
  readonly clock: () => Date;
  readonly rng: Rng;
  readonly enabledModes: ReadonlySet<Mode>;
  readonly audio: AudioPrefs;
  error: string | null = null;
  /** Called when a background write fails, so the view can show the error. */
  onError: () => void = () => {};
  private readonly confusions: ConfusionRecord[];
  /** Characters treated as seen for this session's options only (custom practice of untaught sets). */
  private readonly alsoSeen = new Set<string>();
  private confusionWeights: Map<string, number>;
  private writes: Promise<void> = Promise.resolve();

  private constructor(db: KanaDb, state: SyncedState, confusions: ConfusionRecord[], clock: () => Date, rng: Rng, enabledModes: ReadonlySet<Mode>) {
    this.db = db;
    this.cards = new Map(state.cards.map((c) => [c.id, c]));
    this.introducedIds = new Set(state.introduced.map((r) => r.kanaId));
    this.confusions = confusions;
    this.clock = clock;
    this.rng = rng;
    this.enabledModes = enabledModes;
    this.audio = {
      enabled: state.settings.audioEnabled,
      autoplay: state.settings.autoplayAudio,
      effects: state.settings.audioEnabled && state.settings.soundEffects,
    };
    this.confusionWeights = personalConfusionWeights(confusions, clock());
  }

  static async load(
    db: KanaDb,
    options: CoreOptions = {},
  ): Promise<{ core: SessionCore; state: SyncedState; confusions: readonly ConfusionRecord[] }> {
    const clock = options.clock ?? (() => new Date());
    const enabledModes = options.enabledModes ?? ENABLED_MODES;
    const now = clock();
    const state = await syncDerivedState(db, now, enabledModes);
    const confusions = await getConfusions(db);
    const core = new SessionCore(db, state, [...confusions], clock, options.rng ?? rngFromTime(now), enabledModes);
    return { core, state, confusions };
  }

  flush(): Promise<void> {
    return this.writes;
  }

  persist(write: () => Promise<unknown>): void {
    this.writes = this.writes.then(write).then(
      () => undefined,
      (e: unknown) => {
        console.error(e);
        this.error = 'Could not save your progress. Answers from now on may not be saved.';
        this.onError();
      },
    );
  }

  /** A multiple-choice question for `kana` in `mode`, with options from the distractor engine. */
  question(kana: Kana, mode: McMode, label?: string): QuestionStep {
    const state: CardState = this.cards.get(cardId(kana.id, mode))?.fsrs.state ?? 'New';
    const ctx = {
      introducedKanaIds: this.alsoSeen.size > 0 ? new Set([...this.introducedIds, ...this.alsoSeen]) : this.introducedIds,
      activeScripts: this.activeScripts(),
      confusionWeights: this.confusionWeights,
    };
    const options = buildOptions({ kana, state }, mode, ctx, this.rng);
    return {
      kind: 'question',
      kana,
      mode,
      namesScript: promptNamesScript(mode, ctx),
      options,
      selfCheck: options.length < 2,
      feedback: null,
      label,
    };
  }

  /**
   * Lets these characters appear as options in this session even if they were
   * never taught. Nothing is saved; progress is unaffected.
   */
  treatAsSeen(kanaIds: Iterable<string>): void {
    for (const id of kanaIds) this.alsoSeen.add(id);
  }

  /** Introduces a character: records it and creates its intro cards (enabled modes only). */
  introduce(kana: Kana, at: Date = this.clock()): void {
    const created = introModes(kana)
      .filter((m) => this.enabledModes.has(m))
      .map((m) => createCardRecord(kana.id, m, at));
    for (const c of created) this.cards.set(c.id, c);
    this.introducedIds.add(kana.id);
    this.persist(() => introduceKana(this.db, kana.id, created, at));
  }

  /**
   * A graded answer: reviews the card with FSRS, saves it with its log (and
   * confusion), creates cards for newly unlocked modes.
   */
  grade(kana: Kana, mode: Mode, input: GradeInput): void {
    const at = input.at ?? this.clock();
    const id = cardId(kana.id, mode);
    const card = this.cards.get(id) ?? createCardRecord(kana.id, mode, at);
    const updated: CardRecord = { ...card, fsrs: reviewFsrsCard(card.fsrs, input.rating, at) };
    this.cards.set(id, updated);
    if (input.chosenKanaId) this.noteConfusion(kana.id, input.chosenKanaId, mode, at);

    const unlocked = modesToCreate(kana, this.cardsByMode(kana.id))
      .filter((m) => this.enabledModes.has(m))
      .map((m) => createUnlockedCardRecord(kana.id, m, at));
    for (const c of unlocked) this.cards.set(c.id, c);

    const { rating, correct, answer, responseMs, chosenKanaId } = input;
    this.persist(async () => {
      await recordReview(this.db, { card: updated, rating, correct, responseMs, answer, chosenKanaId }, at);
      if (unlocked.length > 0) await saveCards(this.db, unlocked, at);
    });
  }

  /** An ungraded wrong pick (practice, learn's extra questions): only the confusion is kept. */
  logConfusion(kana: Kana, chosenKanaId: string, mode: Mode): void {
    const at = this.clock();
    this.noteConfusion(kana.id, chosenKanaId, mode, at);
    this.persist(() => addConfusion(this.db, { targetKanaId: kana.id, chosenKanaId, mode }, at));
  }

  private noteConfusion(targetKanaId: string, chosenKanaId: string, mode: Mode, at: Date): void {
    const iso = at.toISOString();
    this.confusions.push({ id: '', targetKanaId, chosenKanaId, mode, at: iso, updatedAt: iso });
    this.confusionWeights = personalConfusionWeights(this.confusions, at);
  }

  private cardsByMode(kanaId: string): CardsByMode {
    const byMode: CardsByMode = {};
    for (const c of this.cards.values()) if (c.kanaId === kanaId) byMode[c.mode] = c;
    return byMode;
  }

  private activeScripts(): Set<Script> {
    const scripts = new Set<Script>();
    for (const id of [...this.introducedIds, ...this.alsoSeen]) {
      const kana = KANA_BY_ID.get(id);
      if (kana) scripts.add(kana.script);
    }
    return scripts;
  }
}

/** Minimal subscribe/notify plumbing for controllers. */
export class Observable<T> {
  private readonly listeners = new Set<() => void>();
  protected view!: T;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getView = (): T => this.view;

  protected publish(view: T): void {
    this.view = view;
    for (const listener of this.listeners) listener();
  }
}

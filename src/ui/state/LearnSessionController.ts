import { KANA_BY_ID, getKana } from '../../data/kana.ts';
import { type LearnItem, buildCheckOptions, buildLearnPlan, requeueInGroup } from '../../engine/learn.ts';
import { normalizeTypedAnswer, rateMultipleChoice, rateTyped } from '../../engine/rating.ts';
import { lookAlikes } from '../../engine/relations.ts';
import { shuffle } from '../../engine/rng.ts';
import { RATING } from '../../engine/scheduler.ts';
import { nextLearnSet, shouldRequeue } from '../../engine/session.ts';
import { voicingRule } from '../../engine/voicing.ts';
import { unlockSets } from '../../db/repo.ts';
import type { KanaDb } from '../../db/schema.ts';
import type { KanaSet, Rating } from '../../types.ts';
import { type CoreOptions, Observable, SessionCore } from './sessionCore.ts';
import {
  type QuestionStep,
  type SessionController,
  type SessionSummary,
  type SessionView,
  type Step,
  emptySummary,
} from './sessionTypes.ts';

/** A quick-check pass on a character, kept to grade it once it's introduced. */
interface CheckPass {
  rating: Rating;
  at: Date;
  responseMs: number;
  answer: string;
}

type Phase = 'check' | 'overview' | 'learn' | 'done';

/**
 * Runs a Learn session (CLAUDE.md §5.5): a quick check of which characters in
 * the set the learner already knows (type every romaji, then pick the kana
 * for those typed right), an overview, the new characters taught in groups,
 * and a final mixed round.
 *
 * Grading: a known character's first graded answer is its quick-check answer;
 * a new character's is its first kana → romaji question after its intro
 * (or after its row's rule screen, for voiced rows).
 * Everything else is ungraded and only logs confusions.
 */
export class LearnSessionController extends Observable<SessionView> implements SessionController {
  private phase: Phase;
  private step: Step | null = null;
  private readonly summary: SessionSummary = emptySummary();
  private readonly core: SessionCore;
  private readonly set: KanaSet | null;
  private readonly introducedBefore: ReadonlySet<string>;
  /** Learning a set that isn't unlocked yet counts as unlocking it manually. */
  private readonly unlockOnStart: boolean;
  // Quick check: pass 1 types the romaji for every character, pass 2 picks
  // the kana for each one typed right, in a fresh order.
  private checkPass: 'type' | 'pick' = 'type';
  private readonly typeIds: string[];
  private pickIds: string[] = [];
  private checkIndex = 0;
  private readonly typedRight = new Map<string, CheckPass>();
  private readonly known = new Map<string, CheckPass>();
  // Teaching
  private items: LearnItem[] = [];
  private index = 0;
  private pendingRequeue = false;
  /** How often each question (kana + direction) already came back this session. */
  private readonly requeues = new Map<string, number>();
  private groupCount = 0;

  private constructor(core: SessionCore, set: KanaSet | null, unlocked: boolean) {
    super();
    this.core = core;
    this.set = set;
    this.unlockOnStart = set !== null && !unlocked;
    this.introducedBefore = new Set(core.introducedIds);
    this.typeIds = set ? shuffle(core.rng, set.kanaIds.filter((id) => !core.introducedIds.has(id))) : [];
    this.phase = !set ? 'done' : this.typeIds.length > 0 ? 'check' : 'overview';
    core.onError = () => this.render();
    this.prepareStep();
    this.render();
  }

  static async start(db: KanaDb, options: CoreOptions = {}): Promise<LearnSessionController> {
    const { core, state } = await SessionCore.load(db, options);
    const set = nextLearnSet(state.introduced, state.script);
    return new LearnSessionController(core, set, set !== null && state.unlockedSetIds.has(set.id));
  }

  flush(): Promise<void> {
    return this.core.flush();
  }

  // ---- Quick check ----

  /** Pass 1: the typed romaji must match exactly (ignoring case and surrounding spaces). */
  submitTyped(answer: string, responseMs: number): void {
    const step = this.step;
    if (step?.kind !== 'check' || step.pass !== 'type') return;
    if (rateTyped(answer, step.kana.romaji).exact) {
      const typed = normalizeTypedAnswer(answer);
      this.typedRight.set(step.kana.id, { rating: RATING.Good, at: this.core.clock(), responseMs, answer: typed });
    }
    this.nextCheck();
  }

  answer(optionIndex: number, responseMs: number): void {
    const step = this.step;
    if (step?.kind === 'check') {
      // Pass 2: picking the right kana too makes the character known.
      if (step.pass !== 'pick' || !step.options[optionIndex]) return;
      if (step.options[optionIndex].correct) this.known.set(step.kana.id, this.typedRight.get(step.kana.id)!);
      return this.nextCheck();
    }
    if (step?.kind !== 'question' || step.feedback || step.selfCheck) return;
    const option = step.options[optionIndex];
    if (!option) return;
    const rating = rateMultipleChoice(step.mode, option.correct, responseMs);
    this.applyAnswer(step, rating, option.correct, option.label, responseMs, optionIndex, option.correct ? undefined : option.kanaId);
  }

  // Writing cards only appear in tests.
  submitWriting(): void {}

  dontKnow(): void {
    if (this.step?.kind === 'check') this.nextCheck();
  }

  skipCheck(): void {
    if (this.phase !== 'check') return;
    this.phase = 'overview';
    this.prepareStep();
    this.render();
  }

  private nextCheck(): void {
    this.checkIndex++;
    if (this.checkPass === 'type' && this.checkIndex >= this.typeIds.length) {
      // Pick in a different order from the typing pass, so position gives nothing away.
      const typedOrder = this.typeIds.filter((id) => this.typedRight.has(id));
      let order = shuffle(this.core.rng, typedOrder);
      if (order.length > 1 && order.every((id, i) => id === typedOrder[i])) order = [...order.slice(1), order[0]!];
      this.pickIds = order;
      this.checkPass = 'pick';
      this.checkIndex = 0;
    }
    if (this.checkPass === 'pick' && this.checkIndex >= this.pickIds.length) this.phase = 'overview';
    this.prepareStep();
    this.render();
  }

  // ---- Overview ----

  /** Leave the overview: known characters are introduced and graded by their check answer; teaching starts. */
  continueOverview(): void {
    if (this.phase !== 'overview' || !this.set) return;
    if (this.unlockOnStart) {
      const setId = this.set.id;
      const at = this.core.clock();
      this.core.persist(() => unlockSets(this.core.db, [setId], true, at));
    }
    for (const [kanaId, pass] of this.known) {
      const kana = getKana(kanaId);
      this.core.introduce(kana, pass.at);
      this.core.grade(kana, 'recognition', { rating: pass.rating, correct: true, answer: pass.answer, responseMs: pass.responseMs, at: pass.at });
      this.summary.introduced++;
      this.summary.introducedKanaIds.push(kanaId);
      this.summary.knownKanaIds.push(kanaId);
    }
    this.items = buildLearnPlan({
      set: this.set,
      knownIds: new Set(this.known.keys()),
      introducedIds: this.introducedBefore,
      rng: this.core.rng,
    });
    this.groupCount = this.items.reduce((max, i) => (i.kind === 'question' && i.phase === 'group' ? Math.max(max, i.group + 1) : max), 0);
    this.phase = this.items.length > 0 ? 'learn' : 'done';
    this.prepareStep();
    this.render();
  }

  // ---- Teaching ----

  continueIntro(): void {
    const step = this.step;
    if (step?.kind !== 'intro' && step?.kind !== 'rule') return;
    for (const kana of step.kind === 'intro' ? [step.kana] : step.newIds.map(getKana)) {
      this.core.introduce(kana);
      this.summary.introduced++;
      this.summary.introducedKanaIds.push(kana.id);
    }
    this.advance();
  }

  selfRate(knewIt: boolean, responseMs: number): void {
    const step = this.step;
    if (step?.kind !== 'question' || step.feedback || !step.selfCheck) return;
    const answer = knewIt ? 'self: knew it' : 'self: did not know';
    this.applyAnswer(step, knewIt ? RATING.Good : RATING.Again, knewIt, answer, responseMs, null);
  }

  next(): void {
    if (this.step?.kind !== 'question' || !this.step.feedback) return;
    const item = this.items[this.index];
    if (this.pendingRequeue && item?.kind === 'question') {
      const next = requeueInGroup(this.items, this.index, item, this.core.rng);
      if (next) {
        this.items = next;
        const key = `${item.kanaId}:${item.mode}`;
        this.requeues.set(key, (this.requeues.get(key) ?? 0) + 1);
      }
    }
    this.pendingRequeue = false;
    this.advance();
  }

  private applyAnswer(
    step: QuestionStep,
    rating: Rating,
    correct: boolean,
    answer: string,
    responseMs: number,
    chosenIndex: number | null,
    chosenKanaId?: string,
  ): void {
    const item = this.items[this.index] as Extract<LearnItem, { kind: 'question' }>;
    this.summary.reviewed++;
    if (correct) this.summary.correct++;
    if (item.graded) {
      this.core.grade(step.kana, step.mode, { rating, correct, answer, responseMs, chosenKanaId });
    } else if (chosenKanaId) {
      this.core.logConfusion(step.kana, chosenKanaId, step.mode);
    }
    this.pendingRequeue = shouldRequeue(correct, this.requeues.get(`${item.kanaId}:${item.mode}`) ?? 0);
    this.step = { ...step, feedback: { chosenIndex, correct, rating } };
    this.render();
  }

  private advance(): void {
    this.index++;
    if (this.index >= this.items.length) this.phase = 'done';
    this.prepareStep();
    this.render();
  }

  // ---- View ----

  private prepareStep(): void {
    const set = this.set;
    this.step = null;
    if (!set) return;
    if (this.phase === 'check') {
      const position = this.checkIndex + 1;
      if (this.checkPass === 'type') {
        const kana = getKana(this.typeIds[this.checkIndex]!);
        this.step = { kind: 'check', pass: 'type', kana, position, total: this.typeIds.length };
      } else {
        const kana = getKana(this.pickIds[this.checkIndex]!);
        const options = buildCheckOptions(kana, 'recall', set, this.core.rng);
        this.step = { kind: 'check', pass: 'pick', kana, options, position, total: this.pickIds.length };
      }
    } else if (this.phase === 'overview') {
      const entries = set.kanaIds.map((id) => ({
        kana: getKana(id),
        status: this.introducedBefore.has(id) ? ('earlier' as const) : this.known.has(id) ? ('known' as const) : ('new' as const),
      }));
      this.step = { kind: 'overview', setName: set.name, entries, newCount: entries.filter((e) => e.status === 'new').length };
    } else if (this.phase === 'learn') {
      const item = this.items[this.index]!;
      if (item.kind === 'rule') {
        this.step = { kind: 'rule', setName: set.name, script: set.script, rule: voicingRule(set)!, newIds: item.kanaIds };
        return;
      }
      const kana = KANA_BY_ID.get(item.kanaId)!;
      if (item.kind === 'intro') {
        const visible = new Set([...this.core.introducedIds, ...set.kanaIds]);
        this.step = {
          kind: 'intro',
          kana,
          setName: set.name,
          lookAlikes: lookAlikes(kana.id, visible).map(getKana),
        };
      } else {
        const label = item.phase === 'final' ? 'Final round' : this.groupCount > 1 ? `Group ${item.group + 1} of ${this.groupCount}` : set.name;
        this.step = this.core.question(kana, item.mode, label);
      }
    }
  }

  private render(): void {
    const base = {
      kind: 'learn' as const,
      audio: this.core.audio,
      title: this.set ? `Learn · ${this.set.name}` : 'Learn',
      summary: {
        ...this.summary,
        introducedKanaIds: [...this.summary.introducedKanaIds],
        knownKanaIds: [...this.summary.knownKanaIds],
      },
      error: this.core.error,
    };
    if (!this.step) return this.publish({ ...base, status: 'done' });
    const [position, total] =
      this.phase === 'check'
        ? [this.checkIndex, this.checkPass === 'type' ? this.typeIds.length : this.pickIds.length]
        : this.phase === 'overview'
          ? [0, 1]
          : [this.index, this.items.length];
    this.publish({ ...base, status: 'active', position, total, step: this.step });
  }
}

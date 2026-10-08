import { KANA_BY_ID, getKana } from '../../data/kana.ts';
import { mnemonicFor } from '../../data/mnemonics.ts';
import { type LearnItem, buildCheckOptions, buildLearnPlan, requeueInGroup } from '../../engine/learn.ts';
import { type McMode, rateMultipleChoice } from '../../engine/rating.ts';
import { lookAlikes } from '../../engine/relations.ts';
import { shuffle } from '../../engine/rng.ts';
import { RATING } from '../../engine/scheduler.ts';
import { learnTarget } from '../../engine/session.ts';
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
 * the set the learner already knows, an overview, the new characters taught
 * in groups, and a final mixed round.
 *
 * Grading: a known character's first graded answer is its quick-check answer;
 * a new character's is its first kana → romaji question after its intro.
 * Everything else is ungraded and only logs confusions.
 */
export class LearnSessionController extends Observable<SessionView> implements SessionController {
  private phase: Phase;
  private step: Step | null = null;
  private readonly summary: SessionSummary = emptySummary();
  private readonly core: SessionCore;
  private readonly set: KanaSet | null;
  private readonly introducedBefore: ReadonlySet<string>;
  // Quick check
  private readonly checkIds: string[];
  private checkIndex = 0;
  private checkMode: McMode = 'recognition';
  private pendingPass: CheckPass | null = null;
  private readonly known = new Map<string, CheckPass>();
  // Teaching
  private items: LearnItem[] = [];
  private index = 0;
  private pendingRequeue = false;
  private groupCount = 0;

  private constructor(core: SessionCore, set: KanaSet | null) {
    super();
    this.core = core;
    this.set = set;
    this.introducedBefore = new Set(core.introducedIds);
    this.checkIds = set ? shuffle(core.rng, set.kanaIds.filter((id) => !core.introducedIds.has(id))) : [];
    this.phase = !set ? 'done' : this.checkIds.length > 0 ? 'check' : 'overview';
    core.onError = () => this.render();
    this.prepareStep();
    this.render();
  }

  static async start(db: KanaDb, options: CoreOptions & { chosenSetId?: string }): Promise<LearnSessionController> {
    const { core, state } = await SessionCore.load(db, options);
    const set = learnTarget(state.introduced, state.unlockedSetIds, options.chosenSetId);
    return new LearnSessionController(core, set);
  }

  flush(): Promise<void> {
    return this.core.flush();
  }

  // ---- Quick check ----

  answer(optionIndex: number, responseMs: number): void {
    const step = this.step;
    if (step?.kind === 'check') return this.answerCheck(step.options[optionIndex], responseMs);
    if (step?.kind !== 'question' || step.feedback || step.selfCheck) return;
    const option = step.options[optionIndex];
    if (!option) return;
    const rating = rateMultipleChoice(step.mode, option.correct, responseMs);
    this.applyAnswer(step, rating, option.correct, option.label, responseMs, optionIndex, option.correct ? undefined : option.kanaId);
  }

  dontKnow(): void {
    if (this.step?.kind === 'check') this.nextCheckCharacter();
  }

  skipCheck(): void {
    if (this.phase !== 'check') return;
    this.phase = 'overview';
    this.prepareStep();
    this.render();
  }

  private answerCheck(option: { correct: boolean; label: string } | undefined, responseMs: number): void {
    if (!option) return;
    if (!option.correct) return this.nextCheckCharacter();
    if (this.checkMode === 'recognition') {
      this.pendingPass = {
        rating: rateMultipleChoice('recognition', true, responseMs),
        at: this.core.clock(),
        responseMs,
        answer: option.label,
      };
      this.checkMode = 'recall';
      this.prepareStep();
      this.render();
      return;
    }
    // Both directions right: known.
    this.known.set(this.checkIds[this.checkIndex]!, this.pendingPass!);
    this.nextCheckCharacter();
  }

  private nextCheckCharacter(): void {
    this.checkIndex++;
    this.checkMode = 'recognition';
    this.pendingPass = null;
    if (this.checkIndex >= this.checkIds.length) this.phase = 'overview';
    this.prepareStep();
    this.render();
  }

  // ---- Overview ----

  /** Leave the overview: known characters are introduced and graded by their check answer; teaching starts. */
  continueOverview(): void {
    if (this.phase !== 'overview' || !this.set) return;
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
    if (step?.kind !== 'intro') return;
    this.core.introduce(step.kana);
    this.summary.introduced++;
    this.summary.introducedKanaIds.push(step.kana.id);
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
      this.items = requeueInGroup(this.items, this.index, item, this.core.rng);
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
      this.pendingRequeue = this.core.grade(step.kana, step.mode, { rating, correct, answer, responseMs, chosenKanaId });
    } else {
      if (chosenKanaId) this.core.logConfusion(step.kana, chosenKanaId, step.mode);
      this.pendingRequeue = !correct;
    }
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
      const kana = getKana(this.checkIds[this.checkIndex]!);
      this.step = {
        kind: 'check',
        kana,
        mode: this.checkMode,
        options: buildCheckOptions(kana, this.checkMode, set, this.core.rng),
        position: this.checkIndex + 1,
        total: this.checkIds.length,
      };
    } else if (this.phase === 'overview') {
      const entries = set.kanaIds.map((id) => ({
        kana: getKana(id),
        status: this.introducedBefore.has(id) ? ('earlier' as const) : this.known.has(id) ? ('known' as const) : ('new' as const),
      }));
      this.step = { kind: 'overview', setName: set.name, entries, newCount: entries.filter((e) => e.status === 'new').length };
    } else if (this.phase === 'learn') {
      const item = this.items[this.index]!;
      const kana = KANA_BY_ID.get(item.kanaId)!;
      if (item.kind === 'intro') {
        const visible = new Set([...this.core.introducedIds, ...set.kanaIds]);
        this.step = {
          kind: 'intro',
          kana,
          setName: set.name,
          mnemonic: mnemonicFor(kana),
          lookAlikes: lookAlikes(kana.id, visible).map(getKana),
        };
      } else {
        const label = item.phase === 'final' ? 'Final round' : `Group ${item.group + 1} of ${this.groupCount}`;
        this.step = this.core.question(kana, item.mode, label);
      }
    }
  }

  private render(): void {
    const base = {
      kind: 'learn' as const,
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
        ? [this.checkIndex, this.checkIds.length]
        : this.phase === 'overview'
          ? [0, 1]
          : [this.index, this.items.length];
    this.publish({ ...base, status: 'active', position, total, step: this.step });
  }
}

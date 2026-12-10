import {
  type Particle,
  type ParticleLevel,
  type ParticleSentence,
  type PickResult,
  gradePick,
  levelParticles,
  pickParticleRound,
  sentenceKeys,
  slotsOf,
} from '../../engine/particles.ts';
import { addParticleAttempt, getParticleAttempts } from '../../db/repo.ts';
import type { KanaDb } from '../../db/schema.ts';
import { type CoreOptions, Observable, SessionCore } from './sessionCore.ts';
import type { AudioPrefs } from './sessionTypes.ts';

export interface ParticleFeedback {
  /** One per gap, in order. */
  results: PickResult[];
  /** Every gap right. */
  correct: boolean;
}

export interface ParticleResult {
  sentence: ParticleSentence;
  correct: boolean;
}

export type ParticleView =
  | {
      status: 'active';
      level: ParticleLevel;
      position: number;
      total: number;
      sentence: ParticleSentence;
      /** The particles to choose from ('' is "no particle"). */
      options: Particle[];
      /** Picked so far, one per gap from the left; the next gap is the open one. */
      picks: Particle[];
      feedback: ParticleFeedback | null;
      audio: AudioPrefs;
    }
  | { status: 'done'; level: ParticleLevel; results: ParticleResult[]; audio: AudioPrefs };

/**
 * A round of particle sentences at one level: every gap of a sentence is
 * filled from the left, then the sentence is graded as a whole. Generated,
 * not scheduled; every attempt is logged with the jobs it missed, which later
 * rounds ask more often.
 */
export class ParticlePracticeController extends Observable<ParticleView> {
  private readonly core: SessionCore;
  private readonly level: ParticleLevel;
  private readonly round: ParticleSentence[];
  private index = 0;
  private picks: Particle[] = [];
  private feedback: ParticleFeedback | null = null;
  private readonly results: ParticleResult[] = [];

  private constructor(core: SessionCore, level: ParticleLevel, round: ParticleSentence[]) {
    super();
    this.core = core;
    this.level = level;
    this.round = round;
    this.render();
  }

  static async start(db: KanaDb, level: ParticleLevel, options: CoreOptions = {}): Promise<ParticlePracticeController> {
    const { core } = await SessionCore.load(db, options);
    const attempts = await getParticleAttempts(db);
    return new ParticlePracticeController(core, level, pickParticleRound({ level, attempts, rng: core.rng }));
  }

  flush(): Promise<void> {
    return this.core.flush();
  }

  /** Fills the open gap; the last gap grades the sentence. */
  pick(particle: Particle): void {
    const sentence = this.round[this.index];
    if (!sentence || this.feedback) return;
    this.picks = [...this.picks, particle];
    if (this.picks.length === slotsOf(sentence).length) this.grade(sentence, this.picks);
    else this.render();
  }

  /** Empties the gap filled last. */
  undo(): void {
    if (this.feedback || this.picks.length === 0) return;
    this.picks = this.picks.slice(0, -1);
    this.render();
  }

  /** "I don't know": the gaps still open count as missed. */
  giveUp(): void {
    const sentence = this.round[this.index];
    if (!sentence || this.feedback) return;
    this.grade(sentence, [...this.picks, ...slotsOf(sentence).slice(this.picks.length).map(() => null)]);
  }

  next(): void {
    if (!this.feedback) return;
    this.feedback = null;
    this.picks = [];
    this.index++;
    this.render();
  }

  private grade(sentence: ParticleSentence, picks: (Particle | null)[]): void {
    const slots = slotsOf(sentence);
    const results = slots.map((slot, i) => gradePick(slot, picks[i] ?? null));
    const correct = results.every((r) => r.correct);
    this.feedback = { results, correct };
    this.results.push({ sentence, correct });
    const at = this.core.clock();
    const attempt = {
      sentence: sentence.id,
      level: this.level,
      correct,
      answer: picks.map((p) => (p === null ? '?' : p === '' ? '–' : p)).join(' '),
      keys: sentenceKeys(sentence),
      missed: [...new Set(slots.filter((_, i) => !results[i]!.correct).map((slot) => slot.job))],
    };
    this.core.persist(() => addParticleAttempt(this.core.db, attempt, at));
    this.render();
  }

  private render(): void {
    const sentence = this.round[this.index];
    const { audio } = this.core;
    if (!sentence) this.publish({ status: 'done', level: this.level, results: [...this.results], audio });
    else {
      this.publish({
        status: 'active',
        level: this.level,
        position: this.index,
        total: this.round.length,
        sentence,
        options: levelParticles(this.level),
        picks: [...this.picks],
        feedback: this.feedback,
        audio,
      });
    }
  }
}

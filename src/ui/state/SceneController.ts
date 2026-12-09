import { type Rng, rngFromTime } from '../../engine/rng.ts';
import { type Beat, type Choice, type Line, type Scene, type SceneId, buildScene, fills, gapsOf } from '../../engine/story.ts';
import { Observable } from './sessionCore.ts';

type Reply = Extract<Beat, { kind: 'reply' }>;
type Hear = Extract<Beat, { kind: 'hear' }>;

export interface SceneView {
  /**
   * `speaking`: the other person's next line is waiting to be said (`advance`);
   * `asking`: it is the learner's turn; `done`: the scene is over.
   */
  status: 'speaking' | 'asking' | 'done';
  /** Lines said so far, oldest first. */
  transcript: Line[];
  /** The beat in progress: the line about to be said, or the learner's turn. */
  beat: Beat | null;
  /** How far the scene is, in beats. */
  position: number;
  total: number;
  /** The learner's turn: the gaps filled so far. */
  filled: string[];
  /** The wrong picks at the open gap (or for the price), in the order made. */
  wrong: (Choice | string)[];
  /** Turns taken, and how many of them without a wrong pick. */
  turns: number;
  clean: number;
  /** What the other person says after a wrong reply. */
  again: Line;
}

/** What a pick did: wrong, right with more gaps to fill, or the turn is complete. */
export type PickOutcome = 'wrong' | 'right' | 'complete';

/**
 * One run through a scene: the other person's lines are revealed one at a
 * time (the screen paces them by their clips), the learner's turns are picked
 * until right. Nothing is saved.
 */
export class SceneController extends Observable<SceneView> {
  private readonly scene: Scene;
  private index = 0;
  private transcript: Line[] = [];
  private filled: string[] = [];
  private wrong: (Choice | string)[] = [];
  private slipped = false;
  private turns = 0;
  private clean = 0;

  constructor(id: SceneId, rng: Rng = rngFromTime(new Date())) {
    super();
    this.scene = buildScene(id, rng);
    this.render();
  }

  /** The other person says their line. */
  advance(): void {
    const beat = this.scene.beats[this.index];
    if (beat?.kind !== 'line') return;
    this.transcript = [...this.transcript, beat.line];
    this.index++;
    this.render();
  }

  /** Fills the open gap of the learner's line. */
  pick(option: Choice): PickOutcome | null {
    const beat = this.scene.beats[this.index];
    if (beat?.kind !== 'reply' || this.wrong.includes(option)) return null;
    const gaps = gapsOf(beat);
    if (!fills(gaps[this.filled.length]!, option.kana)) return this.miss(option);
    this.filled = [...this.filled, option.kana];
    this.wrong = [];
    if (this.filled.length < gaps.length) {
      this.render();
      return 'right';
    }
    return this.complete(beat);
  }

  /** Answers what was heard. */
  choose(option: string): PickOutcome | null {
    const beat = this.scene.beats[this.index];
    if (beat?.kind !== 'hear' || this.wrong.includes(option)) return null;
    return option === beat.answer ? this.complete(beat) : this.miss(option);
  }

  private miss(option: Choice | string): PickOutcome {
    this.wrong = [...this.wrong, option];
    this.slipped = true;
    this.render();
    return 'wrong';
  }

  private complete(beat: Reply | Hear): PickOutcome {
    this.transcript = [...this.transcript, beat.line];
    this.turns++;
    if (!this.slipped) this.clean++;
    this.slipped = false;
    this.filled = [];
    this.wrong = [];
    this.index++;
    this.render();
    return 'complete';
  }

  private render(): void {
    const beat = this.scene.beats[this.index] ?? null;
    this.publish({
      status: beat === null ? 'done' : beat.kind === 'line' ? 'speaking' : 'asking',
      transcript: this.transcript,
      beat,
      position: this.index,
      total: this.scene.beats.length,
      filled: this.filled,
      wrong: this.wrong,
      turns: this.turns,
      clean: this.clean,
      again: this.scene.again,
    });
  }
}

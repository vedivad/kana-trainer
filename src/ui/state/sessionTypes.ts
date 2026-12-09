import type { Option } from '../../engine/distractors.ts';
import type { McMode, WritingOutcome } from '../../engine/rating.ts';
import type { VoicingRule } from '../../engine/voicing.ts';
import type { Kana, Rating, Script } from '../../types.ts';

/**
 * test: the scheduled review of everything due. learn: check, overview and
 * teach one set. practice: free training on everything learned; doesn't
 * touch scheduling.
 */
export type SessionKind = 'test' | 'learn' | 'practice';

export interface Feedback {
  /** Index of the chosen option; null for a self-rated question. */
  chosenIndex: number | null;
  correct: boolean;
  rating: Rating;
}

export interface QuestionStep {
  kind: 'question';
  kana: Kana;
  mode: McMode;
  /** Name the target script in the prompt ("hiragana for 'he'"). */
  namesScript: boolean;
  options: Option[];
  /** No distractors exist: reveal the answer and let the learner rate themselves. */
  selfCheck: boolean;
  feedback: Feedback | null;
  /** Shown above the prompt, e.g. "Group 1 of 2" or "Final round". */
  label?: string;
}

export interface TypedFeedback {
  /** What was typed, normalized. */
  answer: string;
  correct: boolean;
  /** False for an accepted typo; the correct spelling is shown. */
  exact: boolean;
  rating: Rating;
}

/** A typed card: kana shown, romaji typed. */
export interface TypedStep {
  kind: 'typed';
  kana: Kana;
  feedback: TypedFeedback | null;
}

export interface WritingFeedback {
  /** Strokes that needed a redraw. */
  corrections: number;
  usedShowMe: boolean;
  correct: boolean;
  rating: Rating;
}

/** A writing card: romaji shown, the kana drawn stroke by stroke. */
export interface WritingStep {
  kind: 'writing';
  kana: Kana;
  feedback: WritingFeedback | null;
}

export type OverviewStatus = 'known' | 'new' | 'earlier';

export type Step =
  | QuestionStep
  | TypedStep
  | WritingStep
  /**
   * Learn's quick check, in two passes: first type the romaji for each kana,
   * then pick the kana for each romaji typed correctly. No feedback, and
   * "I don't know" is always available.
   */
  | { kind: 'check'; pass: 'type'; kana: Kana; position: number; total: number }
  | { kind: 'check'; pass: 'pick'; kana: Kana; options: Option[]; position: number; total: number }
  | { kind: 'overview'; setName: string; entries: { kana: Kana; status: OverviewStatus }[]; newCount: number }
  | { kind: 'intro'; kana: Kana; setName: string; lookAlikes: Kana[] }
  /** A voiced row taught as its rule: the whole row next to the characters it is made from. */
  | { kind: 'rule'; setName: string; script: Script; rule: VoicingRule; newIds: string[] };

export interface SessionSummary {
  /** Questions answered (the quick check excluded). */
  reviewed: number;
  correct: number;
  introduced: number;
  /** Characters introduced in this session, in order. */
  introducedKanaIds: string[];
  /** Learn: characters the quick check showed were already known. */
  knownKanaIds: string[];
}

export interface AudioPrefs {
  enabled: boolean;
  /** Play the answer's clip after a correct answer too (wrong answers always play). */
  autoplay: boolean;
  /** Sound effects (right, wrong, the game); independent of the voice (`enabled`). */
  effects: boolean;
}

interface ViewBase {
  kind: SessionKind;
  audio: AudioPrefs;
  /** e.g. "Test", "Learn · ka-row", "Practice". */
  title: string;
  summary: SessionSummary;
  error: string | null;
}

export type SessionView =
  | (ViewBase & { status: 'active'; position: number; total: number; step: Step })
  | (ViewBase & { status: 'done' });

/** What the session screen drives. Actions that don't apply to the current step are ignored. */
export interface SessionController {
  subscribe(listener: () => void): () => void;
  getView(): SessionView;
  /** Resolves once every answer so far is saved. */
  flush(): Promise<void>;
  answer(optionIndex: number, responseMs: number): void;
  /** A typed answer (Learn's quick check). */
  submitTyped(answer: string, responseMs: number): void;
  selfRate(knewIt: boolean, responseMs: number): void;
  /** A finished writing card. */
  submitWriting(outcome: WritingOutcome, responseMs: number): void;
  next(): void;
  /** Leave an intro or a rule screen: its characters are introduced. */
  continueIntro(): void;
  dontKnow(): void;
  skipCheck(): void;
  continueOverview(): void;
}

export const emptySummary = (): SessionSummary => ({
  reviewed: 0,
  correct: 0,
  introduced: 0,
  introducedKanaIds: [],
  knownKanaIds: [],
});

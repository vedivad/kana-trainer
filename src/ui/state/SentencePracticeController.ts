import sentencesJson from '../../data/sentences.json';
import { setsForScript } from '../../data/sets.ts';
import {
  type SentenceWordResult,
  buildSentenceOptions,
  eligibleSentences,
  firstSentenceSet,
  gradeSentence,
  normalizeSentenceAnswer,
  pickSentenceRound,
} from '../../engine/sentences.ts';
import { addSentenceAttempt } from '../../db/repo.ts';
import type { KanaDb } from '../../db/schema.ts';
import type { KanaSet, Script, Sentence, SentenceMode } from '../../types.ts';
import { clipUrl } from '../audio.ts';
import { type CoreOptions, Observable, SessionCore } from './sessionCore.ts';
import type { AudioPrefs } from './sessionTypes.ts';

const SENTENCES = sentencesJson as Sentence[];

export type SentenceItem =
  | { mode: 'type'; sentence: Sentence }
  /** `options`: the sentence and similar ones, shuffled. */
  | { mode: 'listen'; sentence: Sentence; options: Sentence[] };

export interface SentenceFeedback {
  /** Type it: what was typed, normalized ('' for "I don't know"). Listen: the id of the sentence picked. */
  answer: string;
  correct: boolean;
  /** False for a correct answer with typos; the correct spelling is shown. */
  exact: boolean;
  /** Type it, when correct: the answer split into words, typos marked. */
  words: SentenceWordResult[] | null;
  /** Type it: a particle was written as spelled (ha/he/wo). */
  particleSlip: boolean;
}

export interface SentenceResult {
  sentence: Sentence;
  mode: SentenceMode;
  correct: boolean;
}

export type SentenceView =
  /** No sentence is readable yet; `unlockSet` is the set that makes the first one readable. */
  | { status: 'empty'; script: Script; unlockSet: KanaSet | null; audio: AudioPrefs }
  | {
      status: 'active';
      position: number;
      total: number;
      item: SentenceItem;
      feedback: SentenceFeedback | null;
      results: SentenceResult[];
      audio: AudioPrefs;
    }
  | { status: 'done'; results: SentenceResult[]; audio: AudioPrefs };

export interface SentenceOptions extends CoreOptions {
  /** Whether a sentence has a clip (listen and pick needs one). */
  hasClip?: (id: string) => boolean;
}

/**
 * A round of sentence reading (Phase 10): sentences made only of characters
 * the learner has been taught, in the active mode, recently taught ones
 * preferred. Each is either typed (read it, type the romaji) or heard (pick
 * it among similar ones; needs audio and a clip). Not scheduled; every
 * attempt is logged.
 */
export class SentencePracticeController extends Observable<SentenceView> {
  private readonly core: SessionCore;
  private readonly script: Script;
  private readonly round: SentenceItem[];
  private readonly unlockSet: KanaSet | null;
  private index = 0;
  private feedback: SentenceFeedback | null = null;
  private readonly results: SentenceResult[] = [];

  private constructor(core: SessionCore, script: Script, round: SentenceItem[], unlockSet: KanaSet | null) {
    super();
    this.core = core;
    this.script = script;
    this.round = round;
    this.unlockSet = unlockSet;
    this.render();
  }

  static async start(db: KanaDb, { hasClip = (id) => clipUrl(id) !== null, ...options }: SentenceOptions = {}): Promise<SentencePracticeController> {
    const { core, state } = await SessionCore.load(db, options);
    const known = new Set(state.introduced.map((r) => r.kanaId));
    const eligible = eligibleSentences(SENTENCES, known, state.script);
    const picked = pickSentenceRound({ sentences: eligible, introduced: state.introduced, now: core.clock(), rng: core.rng });
    // Half the sentences are heard instead of read, when they can be: audio on,
    // a clip, and at least one other readable sentence to pick from.
    const canListen = (s: Sentence) => core.audio.enabled && hasClip(s.id) && eligible.length > 1;
    const round = picked.map((sentence): SentenceItem =>
      canListen(sentence) && core.rng() < 0.5
        ? { mode: 'listen', sentence, options: buildSentenceOptions(sentence, eligible, core.rng) }
        : { mode: 'type', sentence },
    );
    const unlockSet = round.length === 0 ? firstSentenceSet(SENTENCES, known, state.script, setsForScript(state.script)) : null;
    return new SentencePracticeController(core, state.script, round, unlockSet);
  }

  flush(): Promise<void> {
    return this.core.flush();
  }

  /** Type it: the romaji typed ('' for "I don't know"). */
  submit(typed: string): void {
    const item = this.round[this.index];
    if (!item || item.mode !== 'type' || this.feedback) return;
    const answer = normalizeSentenceAnswer(typed);
    const grade = answer === '' ? null : gradeSentence(typed, item.sentence);
    this.answer(item, {
      answer,
      correct: grade?.correct ?? false,
      exact: grade?.exact ?? false,
      words: grade?.words ?? null,
      particleSlip: grade?.particleSlip ?? false,
    });
  }

  dontKnow(): void {
    const item = this.round[this.index];
    if (item?.mode === 'listen') this.pick('');
    else this.submit('');
  }

  /** Listen and pick: the id of the sentence picked ('' for "I don't know"). */
  pick(sentenceId: string): void {
    const item = this.round[this.index];
    if (!item || item.mode !== 'listen' || this.feedback) return;
    const correct = sentenceId === item.sentence.id;
    this.answer(item, { answer: sentenceId, correct, exact: correct, words: null, particleSlip: false });
  }

  next(): void {
    if (!this.feedback) return;
    this.feedback = null;
    this.index++;
    this.render();
  }

  private answer(item: SentenceItem, feedback: SentenceFeedback): void {
    this.feedback = feedback;
    this.results.push({ sentence: item.sentence, mode: item.mode, correct: feedback.correct });
    const at = this.core.clock();
    const { correct, answer } = feedback;
    this.core.persist(() => addSentenceAttempt(this.core.db, { sentenceId: item.sentence.id, mode: item.mode, correct, answer }, at));
    this.render();
  }

  private render(): void {
    const audio = this.core.audio;
    const item = this.round[this.index];
    if (this.round.length === 0) this.publish({ status: 'empty', script: this.script, unlockSet: this.unlockSet, audio });
    else if (!item) this.publish({ status: 'done', results: [...this.results], audio });
    else {
      this.publish({
        status: 'active',
        position: this.index,
        total: this.round.length,
        item,
        feedback: this.feedback,
        results: [...this.results],
        audio,
      });
    }
  }
}

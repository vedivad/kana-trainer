import wordsJson from '../../data/words.json';
import { normalizeTypedAnswer, rateTyped } from '../../engine/rating.ts';
import { eligibleWords, pickWordRound } from '../../engine/words.ts';
import { addWordAttempt } from '../../db/repo.ts';
import type { KanaDb } from '../../db/schema.ts';
import type { Script, Word } from '../../types.ts';
import { type CoreOptions, Observable, SessionCore } from './sessionCore.ts';
import type { AudioPrefs } from './sessionTypes.ts';

const WORDS = wordsJson as Word[];

export interface WordFeedback {
  /** What was typed, normalized ('' for "I don't know"). */
  answer: string;
  correct: boolean;
  /** False for an accepted typo (4+ letters, one edit away); the correct spelling is shown. */
  exact: boolean;
}

export interface WordResult {
  word: Word;
  correct: boolean;
}

export type WordView =
  /** No word is made only of introduced characters yet. */
  | { status: 'empty'; script: Script; audio: AudioPrefs }
  | {
      status: 'active';
      position: number;
      total: number;
      word: Word;
      feedback: WordFeedback | null;
      results: WordResult[];
      audio: AudioPrefs;
    }
  | { status: 'done'; results: WordResult[]; audio: AudioPrefs };

/**
 * A round of word practice (CLAUDE.md §7.3): words made only of characters
 * the learner has been taught, in the active script, recently taught ones preferred. Not
 * scheduled; every attempt is logged.
 */
export class WordPracticeController extends Observable<WordView> {
  private readonly core: SessionCore;
  private readonly script: Script;
  private readonly round: Word[];
  private index = 0;
  private feedback: WordFeedback | null = null;
  private readonly results: WordResult[] = [];

  private constructor(core: SessionCore, script: Script, round: Word[]) {
    super();
    this.core = core;
    this.script = script;
    this.round = round;
    this.render();
  }

  static async start(db: KanaDb, options: CoreOptions = {}): Promise<WordPracticeController> {
    const { core, state } = await SessionCore.load(db, options);
    const known = new Set(state.introduced.map((r) => r.kanaId));
    const eligible = eligibleWords(WORDS, known, state.script);
    const round = pickWordRound({ words: eligible, introduced: state.introduced, now: core.clock(), rng: core.rng });
    return new WordPracticeController(core, state.script, round);
  }

  flush(): Promise<void> {
    return this.core.flush();
  }

  submit(typed: string): void {
    const word = this.round[this.index];
    if (!word || this.feedback) return;
    const answer = normalizeTypedAnswer(typed);
    const { correct, exact } = answer === '' ? { correct: false, exact: false } : rateTyped(answer, word.romaji);
    this.feedback = { answer, correct, exact };
    this.results.push({ word, correct });
    const at = this.core.clock();
    this.core.persist(() => addWordAttempt(this.core.db, { wordId: word.id, correct, answer }, at));
    this.render();
  }

  dontKnow(): void {
    this.submit('');
  }

  next(): void {
    if (!this.feedback) return;
    this.feedback = null;
    this.index++;
    this.render();
  }

  private render(): void {
    const audio = this.core.audio;
    const word = this.round[this.index];
    if (this.round.length === 0) this.publish({ status: 'empty', script: this.script, audio });
    else if (!word) this.publish({ status: 'done', results: [...this.results], audio });
    else {
      this.publish({
        status: 'active',
        position: this.index,
        total: this.round.length,
        word,
        feedback: this.feedback,
        results: [...this.results],
        audio,
      });
    }
  }
}

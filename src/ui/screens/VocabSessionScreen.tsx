import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import sentencesJson from '../../data/sentences.json';
import { VOCABULARY as WORDS, VOCABULARY_BY_ID as BY_ID } from '../../data/vocabulary.ts';
import { db } from '../../db/instance.ts';
import { addVocabReview } from '../../db/repo.ts';
import { VOCAB } from '../../engine/config.ts';
import { type Rng, rngFromTime } from '../../engine/rng.ts';
import { normalizeTypedAnswer } from '../../engine/rating.ts';
import { RATING } from '../../engine/scheduler.ts';
import { sentenceWords } from '../../engine/sentences.ts';
import { groupLabel } from '../../engine/verbGroups.ts';
import {
  type TypedWordResult,
  type VocabOption,
  type VocabSide,
  type VocabState,
  type VocabWord,
  buildVocabOptions,
  buildVocabTest,
  cardId,
  gradeTypedWord,
  isReadable,
  learnWord,
  nextWords,
  rateVocab,
  reviewVocab,
} from '../../engine/vocab.ts';
import { type VocabStep, checkSteps, teachSteps, testSteps, withComeback } from '../../engine/vocabSession.ts';
import type { Rating, Sentence } from '../../types.ts';
import { clipUrl, playClip, whenFinished } from '../audio.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { DrillHeader } from '../components/Drill.tsx';
import { Ja } from '../components/Peek.tsx';
import { SpeakerButton } from '../components/SpeakerButton.tsx';
import { PACING } from '../config.ts';
import { PROMPT } from '../drill.ts';
import { isEditing } from '../keys.ts';
import { navigate } from '../router.ts';
import { sfx } from '../sfx.ts';
import { useRoundSounds } from '../useRoundSounds.ts';
import { loadVocab, persistVocab } from '../state/vocab.ts';

const SENTENCES = sentencesJson as Sentence[];
const HOME = '#/vocabulary';

interface Prefs {
  state: VocabState;
  known: ReadonlySet<string>;
  voice: boolean;
  autoplay: boolean;
  effects: boolean;
}

/** The two vocabulary sessions: learning a few new words, and the words test. */
export function VocabSessionScreen({ kind }: { kind: 'learn' | 'test' }) {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadVocab(db, new Date()).then(({ state, known, settings }) => {
      if (cancelled) return;
      setPrefs({ state, known, voice: settings.audioEnabled, autoplay: settings.autoplayAudio, effects: settings.soundEffects });
    }, console.error);
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 pt-3 pb-6">
      {prefs ? <Session kind={kind} prefs={prefs} /> : <p className="m-auto text-stone-500 dark:text-stone-400">Loading…</p>}
    </main>
  );
}

interface Answer {
  correct: boolean;
  responseMs: number;
  /** What was picked or typed ('' for "I don't know"). */
  answer: string;
  /** Set where the question rates itself (typing: a typo is Hard). */
  rating?: Rating;
}

interface Result {
  wordId: string;
  side: VocabSide;
  correct: boolean;
}

function Session({ kind, prefs }: { kind: 'learn' | 'test'; prefs: Prefs }) {
  const [rng] = useState<Rng>(() => rngFromTime(new Date()));
  const [start] = useState(() => {
    const state = prefs.state;
    const batch = kind === 'learn' ? nextWords(WORDS, state, prefs.known) : [];
    return { state, batch, steps: kind === 'learn' ? checkSteps(batch) : testSteps(buildVocabTest(state, new Date())) };
  });
  const [vocab, setVocab] = useState<VocabState>(start.state);
  const [steps, setSteps] = useState<VocabStep[]>(start.steps);
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const knownInCheck = useRef(new Set<string>());

  const commit = (next: VocabState, now: Date) => {
    persistVocab(db, vocab, next, now).catch(console.error);
    setVocab(next);
  };
  const log = (wordId: string, side: VocabSide, rating: Rating, correct: boolean, responseMs: number, answer: string, now: Date) => {
    addVocabReview(db, { cardId: cardId(wordId, side), wordId, side, rating, correct, responseMs, answer }, now).catch(console.error);
  };
  const exit = () => navigate(HOME);
  const next = useCallback(() => setIndex((i) => i + 1), []);
  const title = kind === 'learn' ? 'New words' : 'Words test';

  if (steps.length === 0) {
    return (
      <>
        <DrillHeader title={title} onExit={exit} />
        <div className="m-auto flex flex-col items-center gap-4 text-center">
          <p className="text-lg font-medium">{kind === 'learn' ? 'No new words to learn right now' : 'No words are due'}</p>
          <p className="text-sm text-stone-600 dark:text-stone-300">
            {kind === 'learn' ? 'Words unlock with the kana you learn: a word is offered once you can read all of it.' : 'Learned words come back here when it’s time to recall them.'}
          </p>
          <Button onClick={exit}>Back</Button>
        </div>
      </>
    );
  }

  const step = steps[index];
  if (!step) return <Summary kind={kind} batch={start.batch} results={results} effects={prefs.effects} onDone={exit} />;
  const word = BY_ID.get(step.wordId)!;


  /** The check is over: the batch is learned, and what follows depends on what was known. */
  const finishCheck = () => {
    const now = new Date();
    let state = vocab;
    for (const w of start.batch) state = learnWord(state, w.id, now);
    for (const id of knownInCheck.current) {
      state = reviewVocab(state, id, 'understand', RATING.Good, now);
      log(id, 'understand', RATING.Good, true, 0, BY_ID.get(id)!.meaning, now);
    }
    commit(state, now);
    setSteps((s) => [...s, ...teachSteps(start.batch, knownInCheck.current, rng)]);
  };

  const answered = ({ correct, responseMs, answer, rating }: Answer) => {
    if (step.kind === 'check') {
      if (correct) knownInCheck.current.add(word.id);
      if (index === start.batch.length - 1) finishCheck();
      next();
      return;
    }
    if (step.kind !== 'question') return;
    if (step.graded) {
      const now = new Date();
      const rated = rating ?? rateVocab(step.side, correct, responseMs);
      commit(reviewVocab(vocab, word.id, step.side, rated, now), now);
      log(word.id, step.side, rated, correct, responseMs, answer, now);
      setResults((r) => [...r, { wordId: word.id, side: step.side, correct }]);
    }
    if (!correct) setSteps((s) => withComeback(s, index));
  };

  return (
    <>
      <DrillHeader title={title} onExit={exit} progress={{ value: index, max: steps.length }} />
      {step.kind === 'intro' ? (
        <Intro key={index} word={word} prefs={prefs} onNext={next} />
      ) : step.kind === 'question' && step.typed ? (
        <TypedQuestion key={index} word={word} prefs={prefs} onAnswer={answered} onNext={next} />
      ) : (
        <Question key={index} word={word} side={step.kind === 'check' ? 'understand' : step.side} check={step.kind === 'check'} listening={kind === 'test'} state={vocab} batch={start.batch} prefs={prefs} rng={rng} onAnswer={answered} onNext={next} />
      )}
    </>
  );
}

/** A sentence of the app's that uses the word, if there is one. */
function exampleFor(word: VocabWord): Sentence | undefined {
  return SENTENCES.find((s) => sentenceWords(s.kana).includes(word.kana));
}

function Intro({ word, prefs, onNext }: { word: VocabWord; prefs: Prefs; onNext: () => void }) {
  const clip = prefs.voice && clipUrl(word.id) !== null;
  const speak = useCallback(() => {
    if (clip) playClip(word.id);
  }, [clip, word.id]);
  useEffect(() => {
    const timer = setTimeout(speak, PACING.promptDelayMs);
    return () => clearTimeout(timer);
  }, [speak]);
  useKeys((key) => {
    if (key === 'Enter') onNext();
    else if (key === 'r') speak();
  });
  const example = useMemo(() => exampleFor(word), [word]);

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center gap-5 py-6 text-center">
        <p className={PROMPT}>New word</p>
        <div>
          <p className="text-5xl leading-tight">
            <Ja>{word.kana}</Ja>
          </p>
          <p className="mt-1 text-lg text-stone-500 dark:text-stone-400">
            {word.romaji}
            {word.written && (
              <>
                {' · '}
                <span className="font-kana" lang="ja">
                  {word.written}
                </span>
              </>
            )}
          </p>
        </div>
        <p className="text-3xl font-semibold">{word.meaning}</p>
        {word.group && (
          <p className="rounded-full bg-accent-100 px-3 py-1 text-sm text-accent-800 dark:bg-accent-900/40 dark:text-accent-100">
            <Ja wrap>{groupLabel(word.group, word.kana)}</Ja>
          </p>
        )}
        {clip && <SpeakerButton onPlay={speak} />}
        {example && (
          <div className="mt-2 w-full rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700">
            <p className="text-xl">
              <Ja wrap>{example.kana}</Ja>
            </p>
            <p className="mt-1 text-sm text-stone-600 dark:text-stone-300">{example.meaning}</p>
          </div>
        )}
      </div>
      <Button onClick={onNext} className="w-full" autoFocus>
        Continue <KeyHint>Enter</KeyHint>
      </Button>
    </div>
  );
}

const OPTION = {
  idle: 'bg-white ring-stone-300 hover:bg-stone-100 active:bg-stone-200 dark:bg-stone-800 dark:ring-stone-600 dark:hover:bg-stone-700',
  correct: 'bg-emerald-100 ring-2 ring-emerald-600 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100',
  wrong: 'bg-red-100 ring-2 ring-red-600 text-red-900 dark:bg-red-900/50 dark:text-red-100',
  dim: 'bg-white ring-stone-200 opacity-50 dark:bg-stone-800 dark:ring-stone-700',
} as const;

function Question({
  word,
  side,
  check,
  listening,
  state,
  batch,
  prefs,
  rng,
  onAnswer,
  onNext,
}: {
  word: VocabWord;
  side: VocabSide;
  /** The quick check: no feedback, and "I don't know" is an answer. */
  check: boolean;
  /** Some meaning questions are only heard (the test; a word just shown is always seen). */
  listening: boolean;
  state: VocabState;
  batch: readonly VocabWord[];
  prefs: Prefs;
  rng: Rng;
  onAnswer: (answer: Answer) => void;
  onNext: () => void;
}) {
  const hasClip = prefs.voice && clipUrl(word.id) !== null;
  // Fixed for the life of the question (the component is keyed by its step).
  const [{ options, heard }] = useState(() => {
    // Meanings can come from anywhere; wrong words only from those met so far (topped up with readable ones while there are few).
    const met = WORDS.filter((w) => state.learned[w.id] || batch.includes(w));
    const pool = side === 'understand' ? WORDS : met.length >= 6 ? met : WORDS.filter((w) => met.includes(w) || isReadable(w, prefs.known));
    return { options: buildVocabOptions(word, side, pool, rng), heard: side === 'understand' && listening && hasClip && rng() < VOCAB.heardShare };
  });
  const [shownAt] = useState(() => Date.now());
  const [picked, setPicked] = useState<VocabOption | null>(null);
  const correct = picked?.correct ?? false;

  const speak = useCallback(() => {
    if (hasClip) playClip(word.id);
  }, [hasClip, word.id]);
  // A question that is only heard speaks first.
  useEffect(() => {
    if (!heard) return;
    const timer = setTimeout(speak, PACING.promptDelayMs);
    return () => clearTimeout(timer);
  }, [heard, speak]);

  const answer = (option: VocabOption | null) => {
    if (picked) return;
    const right = option?.correct ?? false;
    const given = { correct: right, responseMs: Date.now() - shownAt, answer: option?.label ?? '' };
    if (check) {
      onAnswer(given);
      return;
    }
    setPicked(option ?? { wordId: '', label: '', correct: false });
    if (prefs.effects) sfx.play(right ? 'right' : 'wrong');
    // The word is spoken after a wrong answer, and after a right one unless it was just heard.
    if (hasClip && (!right || (prefs.autoplay && !heard))) playClip(word.id);
    onAnswer(given);
  };

  // A right answer moves on by itself, once its sound is over.
  useEffect(() => {
    if (!picked || !correct) return;
    let cancelled = false;
    const since = Date.now();
    void whenFinished().then(() => {
      const wait = Math.max(PACING.feedbackHoldMs - (Date.now() - since), PACING.afterClipMs);
      setTimeout(() => !cancelled && onNext(), wait);
    });
    return () => {
      cancelled = true;
    };
  }, [picked, correct, onNext]);

  useKeys((key) => {
    if (picked) {
      if (key === 'Enter' && !correct) onNext();
      else if (key === 'r') speak();
      return;
    }
    const n = Number(key);
    if (n >= 1 && n <= options.length) answer(options[n - 1]!);
    else if (key === 'r' && heard) speak();
  });

  const prompt = check ? 'Do you know it?' : side === 'understand' ? (heard && !picked ? 'What do you hear?' : 'What does it mean?') : 'Which word is it?';
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center gap-4 py-6 text-center">
        <p className={PROMPT}>{prompt}</p>
        {side === 'produce' ? (
          <p className="text-3xl font-semibold">{word.meaning}</p>
        ) : heard && !picked ? (
          <SpeakerButton onPlay={speak} size="large" label="Play the word again" />
        ) : (
          <p className="text-5xl leading-tight">
            <Ja>{word.kana}</Ja>
          </p>
        )}
        <p className="min-h-6 text-stone-500 dark:text-stone-400" aria-live="polite">
          {picked && (
            <>
              {side === 'produce' && (
                <span className="font-kana text-stone-900 dark:text-stone-100" lang="ja">
                  {word.kana}
                  {' · '}
                </span>
              )}
              {word.romaji}
              {word.written && (
                <>
                  {' · '}
                  <span className="font-kana" lang="ja">
                    {word.written}
                  </span>
                </>
              )}
              {side === 'understand' && ` · ${word.meaning}`}
            </>
          )}
        </p>
      </div>

      <div className={`grid gap-3 ${side === 'produce' ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'}`}>
        {options.map((option, i) => {
          const tone = !picked ? 'idle' : option.correct ? 'correct' : option === picked ? 'wrong' : 'dim';
          return (
            <button
              key={option.wordId}
              type="button"
              disabled={picked !== null}
              onClick={() => answer(option)}
              className={`relative flex items-center justify-center rounded-2xl px-4 ring-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 ${
                side === 'produce' ? 'min-h-20 text-2xl' : 'min-h-14 py-2 text-lg sm:min-h-20'
              } ${OPTION[tone]}`}
            >
              <span className="absolute top-1.5 left-3 hidden text-xs text-stone-400 [@media(hover:hover)]:inline">{i + 1}</span>
              {side === 'produce' ? <Ja>{option.label}</Ja> : option.label}
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex min-h-12 items-center justify-center">
        {check && (
          <Button variant="ghost" onClick={() => answer(null)} className="w-full">
            I don’t know
          </Button>
        )}
        {picked && !correct && (
          <Button onClick={onNext} className="w-full" autoFocus>
            Continue <KeyHint>Enter</KeyHint>
          </Button>
        )}
        {picked && correct && <p className="font-medium text-emerald-700 dark:text-emerald-400">Correct</p>}
      </div>
    </div>
  );
}

/** "Which word is it", typed in romaji: for words whose card is past its first days. */
function TypedQuestion({ word, prefs, onAnswer, onNext }: { word: VocabWord; prefs: Prefs; onAnswer: (answer: Answer) => void; onNext: () => void }) {
  const hasClip = prefs.voice && clipUrl(word.id) !== null;
  const [typed, setTyped] = useState('');
  const [shownAt] = useState(() => Date.now());
  const [feedback, setFeedback] = useState<(TypedWordResult & { answer: string }) | null>(null);
  const plain = feedback?.correct && feedback.exact && !feedback.other;

  const submit = (answer: string) => {
    if (feedback) return;
    const result = gradeTypedWord(word, answer, WORDS);
    setFeedback({ ...result, answer: normalizeTypedAnswer(answer) });
    if (prefs.effects) sfx.play(result.correct ? 'right' : 'wrong');
    if (hasClip && (!result.correct || prefs.autoplay)) playClip(result.other?.id ?? word.id);
    onAnswer({ correct: result.correct, responseMs: Date.now() - shownAt, answer: normalizeTypedAnswer(answer), rating: result.rating });
  };

  // A plainly right answer moves on by itself, once its sound is over.
  useEffect(() => {
    if (!plain) return;
    let cancelled = false;
    const since = Date.now();
    void whenFinished().then(() => {
      const wait = Math.max(PACING.feedbackHoldMs - (Date.now() - since), PACING.afterClipMs);
      setTimeout(() => !cancelled && onNext(), wait);
    });
    return () => {
      cancelled = true;
    };
  }, [plain, onNext]);
  useKeys((key) => {
    if (feedback && !plain && key === 'Enter') onNext();
  });

  return (
    <div className="flex flex-1 flex-col">
      <form
        className="flex flex-1 flex-col items-center justify-center gap-5 py-6 text-center"
        onSubmit={(e) => {
          e.preventDefault();
          if (typed.trim()) submit(typed);
        }}
      >
        <p className={PROMPT}>Type the word</p>
        <p className="text-3xl font-semibold">{word.meaning}</p>
        <label className="w-full">
          <span className="sr-only">The word in romaji</span>
          <input
            value={feedback ? feedback.answer : typed}
            onChange={(e) => setTyped(e.target.value)}
            readOnly={feedback !== null}
            autoFocus
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="done"
            lang="en"
            placeholder="romaji"
            className={`min-h-14 w-full rounded-2xl px-4 text-center text-3xl ring-1 placeholder:text-stone-300 focus:outline-none dark:placeholder:text-stone-600 ${
              !feedback
                ? 'bg-white ring-stone-300 focus:ring-2 focus:ring-accent-600 dark:bg-stone-800 dark:ring-stone-600'
                : feedback.correct
                  ? 'bg-emerald-100 text-emerald-900 ring-2 ring-emerald-600 dark:bg-emerald-900/50 dark:text-emerald-100'
                  : 'bg-red-100 text-red-900 ring-2 ring-red-600 dark:bg-red-900/50 dark:text-red-100'
            }`}
          />
        </label>
        <div className="min-h-16" aria-live="polite">
          {feedback && (
            <>
              <p className="text-3xl">
                <Ja>{word.kana}</Ja>
              </p>
              <p className="text-stone-500 dark:text-stone-400">
                {word.romaji}
                {word.written && (
                  <>
                    {' · '}
                    <span className="font-kana" lang="ja">
                      {word.written}
                    </span>
                  </>
                )}
              </p>
              {feedback.other && (
                <p className="mt-1 text-sm text-stone-600 dark:text-stone-300">
                  Also right: <Ja>{feedback.other.kana}</Ja> means the same. This card is for <Ja>{word.kana}</Ja>.
                </p>
              )}
              {feedback.correct && !feedback.exact && <p className="mt-1 text-sm text-stone-600 dark:text-stone-300">Almost: mind the spelling.</p>}
            </>
          )}
        </div>
        {!feedback && (
          <div className="grid w-full grid-cols-2 gap-3">
            <Button variant="secondary" onClick={() => submit('')}>
              I don’t know
            </Button>
            <Button type="submit" disabled={!typed.trim()}>
              Check <KeyHint>Enter</KeyHint>
            </Button>
          </div>
        )}
      </form>
      <div className="flex min-h-12 items-center justify-center">
        {plain && <p className="font-medium text-emerald-700 dark:text-emerald-400">Correct</p>}
        {feedback && !plain && (
          <Button onClick={onNext} className="w-full" autoFocus>
            Continue <KeyHint>Enter</KeyHint>
          </Button>
        )}
      </div>
    </div>
  );
}

function Summary({
  kind,
  batch,
  results,
  effects,
  onDone,
}: {
  kind: 'learn' | 'test';
  batch: readonly VocabWord[];
  results: readonly Result[];
  effects: boolean;
  onDone: () => void;
}) {
  useKeys((key) => key === 'Enter' && onDone());
  // A chime when the session is done, as in the other sessions.
  useRoundSounds(null, true, effects);
  const right = results.filter((r) => r.correct).length;
  const missed = [...new Set(results.filter((r) => !r.correct).map((r) => r.wordId))].map((id) => BY_ID.get(id)!);
  const listed = kind === 'learn' ? batch : missed;
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center gap-5 py-6 text-center">
        <p className={PROMPT}>{kind === 'learn' ? 'Learned' : 'Test done'}</p>
        <p className="text-3xl font-semibold">{kind === 'learn' ? `${batch.length} new ${batch.length === 1 ? 'word' : 'words'}` : `${right} of ${results.length} right`}</p>
        {listed.length > 0 && (
          <div className="w-full">
            {kind === 'test' && <p className="mb-2 text-sm text-stone-500 dark:text-stone-400">Missed, and back sooner:</p>}
            <ul className="w-full divide-y divide-stone-200 rounded-2xl bg-white text-left ring-1 ring-stone-200 dark:divide-stone-700 dark:bg-stone-800/60 dark:ring-stone-700">
              {listed.map((w) => (
                <li key={w.id} className="flex items-baseline justify-between gap-3 px-4 py-2">
                  <Ja className="text-xl">{w.kana}</Ja>
                  <span className="text-right text-sm text-stone-600 dark:text-stone-300">{w.meaning}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {kind === 'learn' && <p className="text-sm text-stone-600 dark:text-stone-300">They come back in the words test, the first time in a few minutes.</p>}
      </div>
      <Button onClick={onDone} className="w-full" autoFocus>
        Done <KeyHint>Enter</KeyHint>
      </Button>
    </div>
  );
}

/** Keys of a step: digits, Enter and R, unless a button has the focus for Enter. */
function useKeys(onKey: (key: string) => void) {
  const handler = useRef(onKey);
  useEffect(() => {
    handler.current = onKey;
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (isEditing(target)) return;
      if (e.key === 'Enter' && target?.closest('button, a')) return;
      handler.current(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);
}

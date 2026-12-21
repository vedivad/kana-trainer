import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import sentencesJson from '../../data/sentences.json';
import { VOCABULARY as WORDS, VOCABULARY_BY_ID as BY_ID } from '../../data/vocabulary.ts';
import { db } from '../../db/instance.ts';
import { addVocabReview } from '../../db/repo.ts';
import { type Rng, rngFromTime } from '../../engine/rng.ts';
import { RATING } from '../../engine/scheduler.ts';
import { sentenceWords } from '../../engine/sentences.ts';
import { groupLabel } from '../../engine/verbGroups.ts';
import { type VocabSide, type VocabState, type VocabWord, buildVocabTest, cardId, learnWord, nextWords, rateVocab, reviewVocab } from '../../engine/vocab.ts';
import { type VocabStep, checkSteps, teachSteps, testSteps, withComeback } from '../../engine/vocabSession.ts';
import type { Rating, Sentence } from '../../types.ts';
import { clipUrl, playClip } from '../audio.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { DrillHeader } from '../components/Drill.tsx';
import { Ja } from '../components/Peek.tsx';
import { SpeakerButton } from '../components/SpeakerButton.tsx';
import { BuildQuestion, Question, TypedQuestion, type VocabAnswer, type VocabPrefs } from '../components/VocabQuestions.tsx';
import { PACING } from '../config.ts';
import { PROMPT } from '../drill.ts';
import { useStepKeys } from '../keys.ts';
import { navigate } from '../router.ts';
import { useRoundSounds } from '../useRoundSounds.ts';
import { loadVocab, persistVocab } from '../state/vocab.ts';

const SENTENCES = sentencesJson as Sentence[];
const HOME = '#/vocabulary';

/** The two vocabulary sessions: learning a few new words, and the words test. */
export function VocabSessionScreen({ kind }: { kind: 'learn' | 'test' }) {
  const [prefs, setPrefs] = useState<VocabPrefs | null>(null);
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
    <main className="mx-auto flex min-h-safe w-full max-w-lg flex-col px-4 pt-3 pb-6">
      {prefs ? <Session kind={kind} prefs={prefs} /> : <p className="m-auto text-stone-500 dark:text-stone-400">Loading…</p>}
    </main>
  );
}

interface Result {
  wordId: string;
  side: VocabSide;
  correct: boolean;
}

function Session({ kind, prefs }: { kind: 'learn' | 'test'; prefs: VocabPrefs }) {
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

  const answered = ({ correct, responseMs, answer, rating }: VocabAnswer) => {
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
      ) : step.kind === 'question' && step.form === 'type' ? (
        <TypedQuestion key={index} word={word} prefs={prefs} onAnswer={answered} onNext={next} />
      ) : step.kind === 'question' && step.form === 'build' ? (
        <BuildQuestion key={index} word={word} prefs={prefs} rng={rng} onAnswer={answered} onNext={next} />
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

function Intro({ word, prefs, onNext }: { word: VocabWord; prefs: VocabPrefs; onNext: () => void }) {
  const clip = prefs.voice && clipUrl(word.id) !== null;
  const speak = useCallback(() => {
    if (clip) playClip(word.id);
  }, [clip, word.id]);
  useEffect(() => {
    const timer = setTimeout(speak, PACING.promptDelayMs);
    return () => clearTimeout(timer);
  }, [speak]);
  useStepKeys((key) => {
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
  useStepKeys((key) => key === 'Enter' && onDone());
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

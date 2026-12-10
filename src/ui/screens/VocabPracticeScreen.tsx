import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import sentencesJson from '../../data/sentences.json';
import { VOCABULARY as WORDS, VOCABULARY_BY_ID as BY_ID } from '../../data/vocabulary.ts';
import { db } from '../../db/instance.ts';
import { getVocabReviews } from '../../db/repo.ts';
import { VOCAB_PRACTICE } from '../../engine/config.ts';
import { type Rng, rngFromTime } from '../../engine/rng.ts';
import { type VocabOption, type VocabWord, missedLast } from '../../engine/vocab.ts';
import {
  type BuildGrade,
  type PracticeStep,
  buildGapOptions,
  buildPracticeRound,
  buildTiles,
  gapParts,
  gapSentences,
  gradeBuild,
  pairBoard,
  practicePool,
  withPracticeComeback,
  wordUnits,
} from '../../engine/vocabPractice.ts';
import type { Sentence } from '../../types.ts';
import { clipUrl, playClip, whenFinished } from '../audio.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { DrillHeader } from '../components/Drill.tsx';
import { Ja } from '../components/Peek.tsx';
import { Question, TypedQuestion, type VocabPrefs } from '../components/VocabQuestions.tsx';
import { PACING } from '../config.ts';
import { OPTION, PROMPT } from '../drill.ts';
import { useStepKeys } from '../keys.ts';
import { navigate } from '../router.ts';
import { sfx } from '../sfx.ts';
import { loadVocab } from '../state/vocab.ts';
import { useRoundSounds } from '../useRoundSounds.ts';
import { loadPracticeOptions, practiceLessons, usableForms } from '../vocabPractice.ts';

const HOME = '#/vocabulary';
const SENTENCES = sentencesJson as Sentence[];
const SENTENCE_BY_ID = new Map(SENTENCES.map((s) => [s.id, s]));

interface Loaded {
  prefs: VocabPrefs;
  missed: ReadonlySet<string>;
}

/**
 * Vocabulary practice (a prototype): free rounds on the learned words. Nothing
 * is graded or stored, so the schedule stays as it is.
 */
export function VocabPracticeScreen() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [run, setRun] = useState(0);
  useEffect(() => {
    let cancelled = false;
    Promise.all([loadVocab(db, new Date()), getVocabReviews(db)]).then(([{ state, known, settings }, reviews]) => {
      if (cancelled) return;
      setLoaded({ prefs: { state, known, voice: settings.audioEnabled, autoplay: settings.autoplayAudio, effects: settings.soundEffects }, missed: missedLast(reviews) });
    }, console.error);
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 pt-3 pb-6">
      {loaded ? <Round key={run} loaded={loaded} onAgain={() => setRun((r) => r + 1)} /> : <p className="m-auto text-stone-500 dark:text-stone-400">Loading…</p>}
    </main>
  );
}

interface Result {
  wordId: string;
  correct: boolean;
}

function Round({ loaded: { prefs, missed }, onAgain }: { loaded: Loaded; onAgain: () => void }) {
  const [rng] = useState<Rng>(() => rngFromTime(new Date()));
  const [start] = useState(() => {
    const options = loadPracticeOptions();
    const scoped = practicePool(WORDS, prefs.state, practiceLessons(options));
    // A topic with too few learned words gives way to every learned word.
    const pool = scoped.length >= VOCAB_PRACTICE.minWords ? scoped : practicePool(WORDS, prefs.state);
    if (pool.length < VOCAB_PRACTICE.minWords) return [];
    const gaps = gapSentences(pool, SENTENCES, prefs.known);
    return buildPracticeRound({ pool, state: prefs.state, missed, forms: usableForms(options.forms, prefs.voice, gaps.size > 0), gaps, now: new Date(), rng });
  });
  const [steps, setSteps] = useState<PracticeStep[]>(start);
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const exit = () => navigate(HOME);
  const next = useCallback(() => setIndex((i) => i + 1), []);
  const title = 'Practice';

  if (steps.length === 0) {
    return (
      <>
        <DrillHeader title={title} onExit={exit} />
        <div className="m-auto flex flex-col items-center gap-4 text-center">
          <p className="text-lg font-medium">Nothing to practise yet</p>
          <p className="text-sm text-stone-600 dark:text-stone-300">Practice uses the words you’ve learned. It opens once you’ve learned {VOCAB_PRACTICE.minWords}.</p>
          <Button onClick={exit}>Back</Button>
        </div>
      </>
    );
  }

  const step = steps[index];
  if (!step) return <Summary results={results} effects={prefs.effects} onAgain={onAgain} onDone={exit} />;

  /** A step's first answer counts for the summary; a miss brings the step back. */
  const answered = (correct: boolean) => {
    if (step.kind === 'pairs') return;
    if (step.comebacks === 0) setResults((r) => [...r, { wordId: step.wordId, correct }]);
    if (!correct) setSteps((s) => withPracticeComeback(s, index));
  };
  const boardDone = (wrong: ReadonlySet<string>) => {
    if (step.kind !== 'pairs') return;
    setResults((r) => [...r, ...step.wordIds.map((wordId) => ({ wordId, correct: !wrong.has(wordId) }))]);
    next();
  };

  const boards = steps.filter((s) => s.kind === 'pairs').length;
  const board = steps.slice(0, index + 1).filter((s) => s.kind === 'pairs').length;
  return (
    <>
      <DrillHeader title={title} onExit={exit} progress={{ value: index, max: steps.length }} levelName={step.kind === 'pairs' && boards > 1 ? `Board ${board} of ${boards}` : undefined} />
      {step.kind === 'pairs' ? (
        <PairsStep key={index} wordIds={step.wordIds} prefs={prefs} rng={rng} onDone={boardDone} />
      ) : step.kind === 'build' ? (
        <BuildStep key={index} word={BY_ID.get(step.wordId)!} prefs={prefs} rng={rng} onAnswer={answered} onNext={next} />
      ) : step.kind === 'gap' ? (
        <GapStep key={index} word={BY_ID.get(step.wordId)!} sentence={SENTENCE_BY_ID.get(step.sentenceId)!} prefs={prefs} rng={rng} onAnswer={answered} onNext={next} />
      ) : step.form === 'type' ? (
        <TypedQuestion key={index} word={BY_ID.get(step.wordId)!} prefs={prefs} onAnswer={(a) => answered(a.correct)} onNext={next} />
      ) : (
        <Question
          key={index}
          word={BY_ID.get(step.wordId)!}
          side={step.form === 'word' ? 'produce' : 'understand'}
          check={false}
          listening={false}
          heard={step.form === 'listen'}
          state={prefs.state}
          batch={[]}
          prefs={prefs}
          rng={rng}
          onAnswer={(a) => answered(a.correct)}
          onNext={next}
        />
      )}
    </>
  );
}

const SELECTED = 'bg-accent-100 ring-2 ring-accent-600 text-accent-900 dark:bg-accent-900/40 dark:text-accent-100';
const MATCHED = 'bg-emerald-50 ring-emerald-300 text-emerald-800 opacity-60 dark:bg-emerald-900/30 dark:ring-emerald-800 dark:text-emerald-200';

type PairSide = 'word' | 'meaning';

/**
 * A board of words and their meanings to pair up: tap one, then its partner.
 * A right pair stays, in green; a wrong one shakes and counts against both of
 * its words.
 */
function PairsStep({ wordIds, prefs, rng, onDone }: { wordIds: readonly string[]; prefs: VocabPrefs; rng: Rng; onDone: (wrong: ReadonlySet<string>) => void }) {
  const [board] = useState(() => pairBoard(wordIds, rng));
  const [picked, setPicked] = useState<{ side: PairSide; id: string } | null>(null);
  const [matched, setMatched] = useState<ReadonlySet<string>>(new Set());
  const [miss, setMiss] = useState<{ word: string; meaning: string } | null>(null);
  const wrong = useRef(new Set<string>());
  const done = matched.size === wordIds.length;
  const finished = useRef(onDone);
  useEffect(() => {
    finished.current = onDone;
  });

  const speak = (id: string) => {
    if (prefs.voice && clipUrl(id) !== null) playClip(id);
  };

  const tap = (side: PairSide, id: string) => {
    if (matched.has(id) || done) return;
    setMiss(null);
    // The first of a pair, or another choice on the same side.
    if (!picked || picked.side === side) {
      const same = picked?.id === id;
      setPicked(same ? null : { side, id });
      if (side === 'word' && !same) speak(id);
      return;
    }
    const word = side === 'word' ? id : picked.id;
    const meaning = side === 'meaning' ? id : picked.id;
    setPicked(null);
    if (word === meaning) {
      setMatched(new Set([...matched, word]));
      if (prefs.effects) sfx.play('right');
      // A word tapped first was spoken then.
      if (side === 'word' && prefs.autoplay) speak(word);
    } else {
      wrong.current.add(word);
      wrong.current.add(meaning);
      setMiss({ word, meaning });
      if (prefs.effects) sfx.play('wrong');
    }
  };

  // A wrong pair shows for a moment.
  useEffect(() => {
    if (!miss) return;
    const timer = setTimeout(() => setMiss(null), 700);
    return () => clearTimeout(timer);
  }, [miss]);

  // The board is done: on to the next step, once its last sound is over.
  useEffect(() => {
    if (!done) return;
    let cancelled = false;
    const since = Date.now();
    void whenFinished().then(() => {
      const wait = Math.max(PACING.feedbackHoldMs - (Date.now() - since), PACING.afterClipMs);
      setTimeout(() => !cancelled && finished.current(wrong.current), wait);
    });
    return () => {
      cancelled = true;
    };
  }, [done]);

  // Words are 1 to 5, meanings go on from there (6 to 0).
  const keyOf = (side: PairSide, i: number) => String((side === 'word' ? i + 1 : board.words.length + i + 1) % 10);
  useStepKeys((key) => {
    for (const side of ['word', 'meaning'] as const) {
      const ids = side === 'word' ? board.words : board.meanings;
      const i = ids.findIndex((_, at) => keyOf(side, at) === key);
      if (i >= 0) tap(side, ids[i]!);
    }
  });

  const tile = (side: PairSide, id: string, i: number) => {
    const word = BY_ID.get(id)!;
    const tone = matched.has(id) ? MATCHED : miss?.[side] === id ? `${OPTION.wrong} miss-shake` : picked?.side === side && picked.id === id ? SELECTED : OPTION.idle;
    return (
      <button
        key={id}
        type="button"
        disabled={matched.has(id)}
        aria-pressed={picked?.side === side && picked.id === id}
        onClick={() => tap(side, id)}
        className={`relative flex min-h-16 items-center justify-center rounded-2xl px-3 py-2 text-center ring-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 ${
          side === 'word' ? 'text-2xl' : 'text-base leading-snug'
        } ${tone}`}
      >
        <span className="absolute top-1 left-2 hidden text-xs text-stone-400 [@media(hover:hover)]:inline">{keyOf(side, i)}</span>
        {side === 'word' ? <Ja>{word.kana}</Ja> : word.meaning}
      </button>
    );
  };

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-1 flex-col justify-center gap-5 py-6">
        <p className={`text-center ${PROMPT}`}>Match the pairs</p>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-3" role="group" aria-label="Words">
            {board.words.map((id, i) => tile('word', id, i))}
          </div>
          <div className="flex flex-col gap-3" role="group" aria-label="Meanings">
            {board.meanings.map((id, i) => tile('meaning', id, i))}
          </div>
        </div>
      </div>
      <p className="flex min-h-12 items-center justify-center text-sm text-stone-500 dark:text-stone-400" aria-live="polite">
        {done ? <span className="text-base font-medium text-emerald-700 dark:text-emerald-400">All matched</span> : 'Tap a word, then its meaning (or the other way round).'}
      </p>
    </div>
  );
}

const TILE = 'flex h-14 min-w-14 items-center justify-center rounded-xl px-2 text-2xl ring-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600';

/**
 * The meaning is shown and the word is put together from kana tiles, a few of
 * them wrong. The last tile checks the word.
 */
function BuildStep({ word, prefs, rng, onAnswer, onNext }: { word: VocabWord; prefs: VocabPrefs; rng: Rng; onAnswer: (correct: boolean) => void; onNext: () => void }) {
  const [tiles] = useState(() => buildTiles(word, rng, prefs.known));
  const units = useMemo(() => wordUnits(word.kana), [word]);
  /** Tile ids, in the order they were put down. */
  const [placed, setPlaced] = useState<number[]>([]);
  const [grade, setGrade] = useState<BuildGrade | null>(null);
  const correct = grade?.correct ?? false;
  const hasClip = prefs.voice && clipUrl(word.id) !== null;

  const finish = (ids: readonly number[]) => {
    const result = gradeBuild(word, ids.map((id) => tiles[id]!.text));
    setGrade(result);
    if (prefs.effects) sfx.play(result.correct ? 'right' : 'wrong');
    if (hasClip && (!result.correct || prefs.autoplay)) playClip(word.id);
    onAnswer(result.correct);
  };
  const place = (id: number) => {
    if (grade || placed.includes(id) || placed.length >= units.length) return;
    const now = [...placed, id];
    setPlaced(now);
    if (now.length === units.length) finish(now);
  };
  const takeBack = (slot: number) => {
    if (!grade) setPlaced(placed.filter((_, i) => i !== slot));
  };

  // A right word moves on by itself, once its sound is over.
  useEffect(() => {
    if (!correct) return;
    let cancelled = false;
    const since = Date.now();
    void whenFinished().then(() => {
      const wait = Math.max(PACING.feedbackHoldMs - (Date.now() - since), PACING.afterClipMs);
      setTimeout(() => !cancelled && onNext(), wait);
    });
    return () => {
      cancelled = true;
    };
  }, [correct, onNext]);

  const keyOf = (i: number) => String((i + 1) % 10);
  useStepKeys((key) => {
    if (grade) {
      if (key === 'Enter' && !correct) onNext();
      else if (key === 'r' && hasClip) playClip(word.id);
      return;
    }
    if (key === 'Backspace') takeBack(placed.length - 1);
    const i = tiles.findIndex((_, at) => at < 10 && keyOf(at) === key);
    if (i >= 0) place(tiles[i]!.id);
  });

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center gap-5 py-6 text-center">
        <p className={PROMPT}>Build the word</p>
        <p className="text-3xl font-semibold">{word.meaning}</p>
        <div className={`flex flex-wrap justify-center gap-2 ${grade && !correct ? 'miss-shake' : ''}`} role="group" aria-label="Your word">
          {units.map((_, slot) => {
            const id = placed[slot];
            const text = id === undefined ? null : tiles[id]!.text;
            const tone = grade ? (grade.slots[slot] ? OPTION.correct : OPTION.wrong) : text ? 'bg-white ring-stone-300 hover:bg-stone-100 dark:bg-stone-800 dark:ring-stone-600 dark:hover:bg-stone-700' : '';
            return text === null && !grade ? (
              <span key={slot} className={`${TILE} border-2 border-dashed ring-0 ${slot === placed.length ? 'border-accent-500' : 'border-stone-300 dark:border-stone-600'}`} aria-label="Empty" />
            ) : (
              <button key={slot} type="button" disabled={grade !== null} onClick={() => takeBack(slot)} aria-label={text ? `Take ${text} back` : 'Empty'} className={`${TILE} font-kana ${tone}`} lang="ja">
                {text}
              </button>
            );
          })}
        </div>
        <div className="min-h-20" aria-live="polite">
          {grade && (
            <>
              {!correct && (
                <p className="text-3xl">
                  <Ja>{word.kana}</Ja>
                </p>
              )}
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
            </>
          )}
        </div>
        <div className="flex flex-wrap justify-center gap-2" role="group" aria-label="Kana to choose from">
          {tiles.map((t, i) => {
            const used = placed.includes(t.id);
            return (
              <button
                key={t.id}
                type="button"
                disabled={used || grade !== null}
                onClick={() => place(t.id)}
                lang="ja"
                className={`relative ${TILE} font-kana ${used ? 'bg-stone-100 text-transparent ring-stone-200 dark:bg-stone-800/40 dark:ring-stone-700' : grade ? OPTION.dim : OPTION.idle}`}
              >
                {i < 10 && !used && !grade && <span className="absolute top-0.5 left-1.5 hidden font-sans text-[0.65rem] text-stone-400 [@media(hover:hover)]:inline">{keyOf(i)}</span>}
                {t.text}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex min-h-12 items-center justify-center">
        {!grade && (
          <div className="grid w-full grid-cols-2 gap-3">
            <Button variant="ghost" onClick={() => takeBack(placed.length - 1)} disabled={placed.length === 0}>
              Undo <KeyHint>⌫</KeyHint>
            </Button>
            <Button variant="ghost" onClick={() => finish(placed)}>
              I don’t know
            </Button>
          </div>
        )}
        {grade && !correct && (
          <Button onClick={onNext} className="w-full" autoFocus>
            Continue <KeyHint>Enter</KeyHint>
          </Button>
        )}
        {correct && <p className="font-medium text-emerald-700 dark:text-emerald-400">Correct</p>}
      </div>
    </div>
  );
}

/**
 * A sentence with the word missing, and its English, which is what decides
 * the word: it is picked among four. Afterwards the whole sentence is shown
 * and spoken.
 */
function GapStep({ word, sentence, prefs, rng, onAnswer, onNext }: { word: VocabWord; sentence: Sentence; prefs: VocabPrefs; rng: Rng; onAnswer: (correct: boolean) => void; onNext: () => void }) {
  const parts = useMemo(() => gapParts(sentence, word), [sentence, word]);
  // Wrong words only from those met so far, as for "which word is it".
  const [options] = useState(() => {
    const met = WORDS.filter((w) => prefs.state.learned[w.id]);
    return buildGapOptions(word, sentence, met.length >= 6 ? met : WORDS, rng);
  });
  const [picked, setPicked] = useState<VocabOption | null>(null);
  const correct = picked?.correct ?? false;
  const hasClip = prefs.voice && clipUrl(sentence.id) !== null;
  const speak = useCallback(() => {
    if (hasClip) playClip(sentence.id);
  }, [hasClip, sentence.id]);

  const answer = (option: VocabOption | null) => {
    if (picked) return;
    const right = option?.correct ?? false;
    setPicked(option ?? { wordId: '', label: '', correct: false });
    if (prefs.effects) sfx.play(right ? 'right' : 'wrong');
    if (!right || prefs.autoplay) speak();
    onAnswer(right);
  };

  // A right answer moves on by itself, once the sentence has been spoken.
  useEffect(() => {
    if (!correct) return;
    let cancelled = false;
    const since = Date.now();
    void whenFinished().then(() => {
      const wait = Math.max(PACING.feedbackHoldMs - (Date.now() - since), PACING.afterClipMs);
      setTimeout(() => !cancelled && onNext(), wait);
    });
    return () => {
      cancelled = true;
    };
  }, [correct, onNext]);

  useStepKeys((key) => {
    if (picked) {
      if (key === 'Enter' && !correct) onNext();
      else if (key === 'r') speak();
      return;
    }
    const n = Number(key);
    if (n >= 1 && n <= options.length) answer(options[n - 1]!);
  });

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center gap-4 py-6 text-center">
        <p className={PROMPT}>Fill the gap</p>
        {/* Room for two lines, so filling the gap in doesn't move the page. */}
        <p className="flex min-h-24 flex-wrap content-center items-baseline justify-center gap-x-3 gap-y-1 text-3xl leading-snug">
          {parts.map((part, i) =>
            !part.gap ? (
              <Ja key={i}>{part.text}</Ja>
            ) : picked ? (
              <span key={i} className={`rounded-lg px-1.5 ${correct ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100' : 'bg-accent-100 text-accent-900 dark:bg-accent-900/40 dark:text-accent-100'}`}>
                <Ja>{part.text}</Ja>
              </span>
            ) : (
              <span key={i} className="inline-block h-9 w-20 self-end border-b-2 border-accent-500" role="img" aria-label="the missing word" />
            ),
          )}
        </p>
        <p className="text-lg text-stone-600 dark:text-stone-300">{sentence.meaning}</p>
        <p className="min-h-6 text-stone-500 dark:text-stone-400" aria-live="polite">
          {picked && (
            <>
              <span className="font-kana" lang="ja">
                {sentence.kanji}
              </span>
              {' · '}
              {word.kana} means {word.meaning}
            </>
          )}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {options.map((option, i) => {
          const tone = !picked ? 'idle' : option.correct ? 'correct' : option === picked ? 'wrong' : 'dim';
          return (
            <button
              key={option.wordId}
              type="button"
              disabled={picked !== null}
              onClick={() => answer(option)}
              className={`relative flex min-h-20 items-center justify-center rounded-2xl px-4 text-2xl ring-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 ${OPTION[tone]}`}
            >
              <span className="absolute top-1.5 left-3 hidden text-xs text-stone-400 [@media(hover:hover)]:inline">{i + 1}</span>
              <Ja>{option.label}</Ja>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex min-h-12 items-center justify-center">
        {!picked && (
          <Button variant="ghost" onClick={() => answer(null)} className="w-full">
            I don’t know
          </Button>
        )}
        {picked && !correct && (
          <Button onClick={onNext} className="w-full" autoFocus>
            Continue <KeyHint>Enter</KeyHint>
          </Button>
        )}
        {correct && <p className="font-medium text-emerald-700 dark:text-emerald-400">Correct</p>}
      </div>
    </div>
  );
}

function Summary({ results, effects, onAgain, onDone }: { results: readonly Result[]; effects: boolean; onAgain: () => void; onDone: () => void }) {
  useStepKeys((key) => key === 'Enter' && onDone());
  // A chime when the round is done, as in the other sessions.
  useRoundSounds(null, true, effects);
  const right = results.filter((r) => r.correct).length;
  const missed = [...new Set(results.filter((r) => !r.correct).map((r) => r.wordId))].map((id) => BY_ID.get(id)!);
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center gap-5 py-6 text-center">
        <p className={PROMPT}>Practice done</p>
        <p className="text-3xl font-semibold">
          {right} of {results.length} right
        </p>
        {missed.length > 0 ? (
          <div className="w-full">
            <p className="mb-2 text-sm text-stone-500 dark:text-stone-400">Worth another look:</p>
            <ul className="w-full divide-y divide-stone-200 rounded-2xl bg-white text-left ring-1 ring-stone-200 dark:divide-stone-700 dark:bg-stone-800/60 dark:ring-stone-700">
              {missed.map((w) => (
                <li key={w.id} className="flex items-baseline justify-between gap-3 px-4 py-2">
                  <Ja className="text-xl">{w.kana}</Ja>
                  <span className="text-right text-sm text-stone-600 dark:text-stone-300">{w.meaning}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-sm text-stone-600 dark:text-stone-300">Nothing missed.</p>
        )}
        <p className="text-sm text-stone-500 dark:text-stone-400">Practice doesn’t change when your words are tested.</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={onAgain}>
          Again
        </Button>
        <Button onClick={onDone} autoFocus>
          Done <KeyHint>Enter</KeyHint>
        </Button>
      </div>
    </div>
  );
}

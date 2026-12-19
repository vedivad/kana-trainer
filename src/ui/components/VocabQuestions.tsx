import { useCallback, useEffect, useMemo, useState } from 'react';
import { VOCABULARY as WORDS } from '../../data/vocabulary.ts';
import { VOCAB } from '../../engine/config.ts';
import { normalizeTypedAnswer } from '../../engine/rating.ts';
import type { Rng } from '../../engine/rng.ts';
import { type TypedWordResult, type VocabOption, type VocabSide, type VocabState, type VocabWord, buildVocabOptions, gradeTypedWord, isReadable, rateBuild } from '../../engine/vocab.ts';
import { type BuildGrade, buildTiles, gradeBuild, wordUnits } from '../../engine/vocabPractice.ts';
import type { Rating } from '../../types.ts';
import { clipUrl, playClip, whenFinished } from '../audio.ts';
import { PACING } from '../config.ts';
import { OPTION, PROMPT } from '../drill.ts';
import { useStepKeys } from '../keys.ts';
import { sfx } from '../sfx.ts';
import { Button, KeyHint } from './Button.tsx';
import { Ja } from './Peek.tsx';
import { SpeakerButton } from './SpeakerButton.tsx';

// The questions of the vocabulary sessions (Learn, the words test) and of
// vocabulary practice: a word's meaning or the word picked among four, and
// the word built from kana tiles, and the word typed in romaji.

export interface VocabPrefs {
  state: VocabState;
  known: ReadonlySet<string>;
  voice: boolean;
  autoplay: boolean;
  effects: boolean;
}

export interface VocabAnswer {
  correct: boolean;
  responseMs: number;
  /** What was picked or typed ('' for "I don't know"). */
  answer: string;
  /** Set where the question rates itself (typing: a typo is Hard; building: slow for the word's length is Hard). */
  rating?: Rating;
}

export function Question({
  word,
  side,
  check,
  listening,
  heard: onlyHeard,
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
  /** Practice decides it itself: the meaning question is only heard (if the word has a clip), or never. */
  heard?: boolean;
  state: VocabState;
  batch: readonly VocabWord[];
  prefs: VocabPrefs;
  rng: Rng;
  onAnswer: (answer: VocabAnswer) => void;
  onNext: () => void;
}) {
  const hasClip = prefs.voice && clipUrl(word.id) !== null;
  // Fixed for the life of the question (the component is keyed by its step).
  const [{ options, heard }] = useState(() => {
    // Meanings can come from anywhere; wrong words only from those met so far (topped up with readable ones while there are few).
    const met = WORDS.filter((w) => state.learned[w.id] || batch.includes(w));
    const pool = side === 'understand' ? WORDS : met.length >= 6 ? met : WORDS.filter((w) => met.includes(w) || isReadable(w, prefs.known));
    return { options: buildVocabOptions(word, side, pool, rng), heard: side === 'understand' && hasClip && (onlyHeard ?? (listening && rng() < VOCAB.heardShare)) };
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

  useStepKeys((key) => {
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

      {/* Words in one column: a long one (トイレットペーパー) doesn't fit half the width. */}
      <div className={`grid gap-3 ${side === 'produce' ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
        {options.map((option, i) => {
          const tone = !picked ? 'idle' : option.correct ? 'correct' : option === picked ? 'wrong' : 'dim';
          return (
            <button
              key={option.wordId}
              type="button"
              disabled={picked !== null}
              onClick={() => answer(option)}
              className={`relative flex items-center justify-center rounded-2xl px-4 ring-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 ${
                side === 'produce' ? 'min-h-16 text-2xl' : 'min-h-14 py-2 text-lg sm:min-h-20'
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
export function TypedQuestion({ word, prefs, onAnswer, onNext }: { word: VocabWord; prefs: VocabPrefs; onAnswer: (answer: VocabAnswer) => void; onNext: () => void }) {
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
  useStepKeys((key) => {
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

const TILE = 'flex h-14 min-w-14 items-center justify-center rounded-xl px-2 text-2xl ring-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600';

/**
 * "Which word is it", put together from kana tiles, a few of them wrong: for
 * words whose card is in review but not yet typed, and in practice. The last
 * tile checks the word.
 */
export function BuildQuestion({ word, prefs, rng, onAnswer, onNext }: { word: VocabWord; prefs: VocabPrefs; rng: Rng; onAnswer: (answer: VocabAnswer) => void; onNext: () => void }) {
  const [tiles] = useState(() => buildTiles(word, rng, prefs.known));
  const units = useMemo(() => wordUnits(word.kana), [word]);
  /** Tile ids, in the order they were put down. */
  const [placed, setPlaced] = useState<number[]>([]);
  const [shownAt] = useState(() => Date.now());
  const [grade, setGrade] = useState<BuildGrade | null>(null);
  const correct = grade?.correct ?? false;
  const hasClip = prefs.voice && clipUrl(word.id) !== null;

  const finish = (ids: readonly number[]) => {
    const built = ids.map((id) => tiles[id]!.text);
    const result = gradeBuild(word, built);
    const responseMs = Date.now() - shownAt;
    setGrade(result);
    if (prefs.effects) sfx.play(result.correct ? 'right' : 'wrong');
    if (hasClip && (!result.correct || prefs.autoplay)) playClip(word.id);
    onAnswer({ correct: result.correct, responseMs, answer: built.join(''), rating: rateBuild(word, result.correct, responseMs) });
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
        <div className={`flex flex-wrap justify-center gap-2 ${grade && !correct ? 'motion-shake' : ''}`} role="group" aria-label="Your word">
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

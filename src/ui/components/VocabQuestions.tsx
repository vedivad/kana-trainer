import { useCallback, useEffect, useState } from 'react';
import { VOCABULARY as WORDS } from '../../data/vocabulary.ts';
import { VOCAB } from '../../engine/config.ts';
import { normalizeTypedAnswer } from '../../engine/rating.ts';
import type { Rng } from '../../engine/rng.ts';
import { type TypedWordResult, type VocabOption, type VocabSide, type VocabState, type VocabWord, buildVocabOptions, gradeTypedWord, isReadable } from '../../engine/vocab.ts';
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
// the word typed in romaji.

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
  /** Set where the question rates itself (typing: a typo is Hard). */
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

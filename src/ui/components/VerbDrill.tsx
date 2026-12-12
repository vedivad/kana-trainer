// What the parts of the Verbs drill share: a verb form with a part marked, and the form a typed answer goes into.
import { type ReactNode, useState } from 'react';
import type { DictionaryPiece } from '../../engine/verbGroups.ts';
import { ANSWER_BOX, PROMPT, QUESTION_CARD } from '../drill.ts';
import { Button, KeyHint } from './Button.tsx';
import { Peek } from './Peek.tsx';

/** A verb form with everything after `plain` in the accent colour; a peek reads it as one word. */
export function MarkedKana({ kana, plain, romaji, className = '' }: { kana: string; plain: string; romaji: string; className?: string }) {
  return (
    <span className={`font-kana ${className}`} lang="ja">
      <Peek romaji={romaji}>
        {plain}
        <span className="font-semibold text-accent-700 dark:text-accent-300">{kana.slice(plain.length)}</span>
      </Peek>
    </span>
  );
}

/** A dictionary form with the part that changes in the accent colour. */
export function DictionaryKana({ piece, className = '' }: { piece: DictionaryPiece; className?: string }) {
  return <MarkedKana kana={piece.kana} plain={piece.head} romaji={piece.romaji} className={className} />;
}

/**
 * A question answered by typing romaji: the prompt, the question's card
 * (`children`), the field, and "I don't know" / Check until it is answered.
 */
export function TypedForm({
  prompt,
  children,
  answered,
  onSubmit,
  onDontKnow,
}: {
  prompt: string;
  children: ReactNode;
  /** Once answered: what was typed (normalized), and whether it was right. */
  answered: { answer: string; correct: boolean } | null;
  onSubmit: (typed: string) => void;
  onDontKnow: () => void;
}) {
  const [typed, setTyped] = useState('');
  return (
    <form
      className="flex flex-col items-center gap-3 pt-4 text-center"
      onSubmit={(e) => {
        e.preventDefault();
        if (!answered && typed.trim()) onSubmit(typed);
      }}
    >
      <p className={PROMPT}>{prompt}</p>
      <div className={QUESTION_CARD}>{children}</div>
      <label className="w-full">
        <span className="sr-only">Your answer in romaji</span>
        <input
          value={answered ? answered.answer : typed}
          onChange={(e) => setTyped(e.target.value)}
          readOnly={answered !== null}
          autoFocus
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="done"
          lang="en"
          placeholder="romaji"
          className={`min-h-14 w-full rounded-2xl px-4 text-center text-2xl placeholder:text-stone-300 focus:outline-none dark:placeholder:text-stone-600 ${
            !answered ? `${ANSWER_BOX.idle} focus:ring-2 focus:ring-accent-600` : answered.correct ? ANSWER_BOX.correct : ANSWER_BOX.wrong
          }`}
        />
      </label>
      {!answered && (
        <div className="grid w-full grid-cols-2 gap-3">
          <Button type="button" variant="secondary" onClick={onDontKnow}>
            I don’t know
          </Button>
          <Button type="submit" disabled={!typed.trim()}>
            Check <KeyHint>Enter</KeyHint>
          </Button>
        </div>
      )}
    </form>
  );
}

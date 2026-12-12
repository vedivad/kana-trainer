// What lessons are built from: a page read from top to bottom, apart from practice.
import type { ReactNode } from 'react';
import { Ja } from './Drill.tsx';

/** A part of a lesson, under its own heading. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-lg font-semibold">
        <Ja wrap>{title}</Ja>
      </h3>
      {children}
    </section>
  );
}

/** What the practice round after a lesson will ask, closing the lesson. Not "In practice", which reads as "in reality". */
export function PracticeRound({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-2xl bg-accent-100/60 px-4 py-3 text-sm text-accent-900 dark:bg-accent-900/30 dark:text-accent-100">
      <span className="font-semibold">In the practice round: </span>
      {children}
    </p>
  );
}

/** A short example whose particles, written in `[ ]`, are in the accent colour. */
export function Example({ text, className = '' }: { text: string; className?: string }) {
  return (
    <span className={`font-kana ${className}`} lang="ja">
      {text.split(/\[(.*?)\]/).map((part, i) =>
        i % 2 === 1 ? (
          <Ja key={i} className="font-semibold text-accent-700 dark:text-accent-300">
            {part}
          </Ja>
        ) : (
          <Ja key={i} wrap>
            {part}
          </Ja>
        ),
      )}
    </span>
  );
}

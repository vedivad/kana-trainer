import { useEffect } from 'react';
import { type ReadingTab, rememberReadingTab } from '../reading.ts';
import { navigate } from '../router.ts';
import { ProgressBar } from './ProgressBar.tsx';

const TABS: { tab: ReadingTab; label: string; hash: string }[] = [
  { tab: 'words', label: 'Words', hash: '#/words' },
  { tab: 'sentences', label: 'Sentences', hash: '#/sentences' },
  { tab: 'time', label: 'Time', hash: '#/time' },
];

/** The reading screens' header: close, the Words | Sentences | Time switch, and the round's progress. */
export function ReadingHeader({ tab, onExit, progress }: { tab: ReadingTab; onExit: () => void; progress?: { value: number; max: number } }) {
  useEffect(() => rememberReadingTab(tab), [tab]);
  return (
    <header className="mb-2 flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onExit}
          aria-label="End reading practice"
          className="-ml-2 flex size-11 items-center justify-center rounded-full text-2xl text-stone-500 hover:bg-stone-200/60 dark:text-stone-400 dark:hover:bg-stone-800"
        >
          ×
        </button>
        <div role="tablist" aria-label="Reading" className="flex flex-1 rounded-xl bg-stone-200/70 p-1 dark:bg-stone-800">
          {TABS.map((t) => {
            const active = t.tab === tab;
            return (
              <button
                key={t.tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => !active && navigate(t.hash)}
                className={`min-h-9 flex-1 rounded-lg text-sm font-medium transition-colors ${
                  active ? 'bg-white text-stone-900 shadow-sm dark:bg-stone-700 dark:text-stone-100' : 'text-stone-600 hover:text-stone-900 dark:text-stone-300 dark:hover:text-white'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>
      {progress && <ProgressBar value={progress.value} max={progress.max} />}
    </header>
  );
}

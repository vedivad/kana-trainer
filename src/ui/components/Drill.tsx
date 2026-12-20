import { playClip } from '../audio.ts';
import { Button } from './Button.tsx';
import { ProgressBar } from './ProgressBar.tsx';

/** A drill's header: close, the title, and either the round's progress with its level or the link to the reference. */
export function DrillHeader({
  title,
  onExit,
  onForms,
  formsLabel = 'All forms',
  progress,
  levelName,
  onBack,
}: {
  title: string;
  onExit: () => void;
  /** A step back (in a lesson, the screen before), shown next to Close. */
  onBack?: () => void;
  onForms?: () => void;
  /** What the reference is called. */
  formsLabel?: string;
  progress?: { value: number; max: number };
  levelName?: string;
}) {
  return (
    <header className="mb-2 flex flex-col gap-2">
      <div className="flex min-h-11 items-center gap-3">
        <button
          type="button"
          onClick={onExit}
          aria-label="Close"
          className="-ml-2 flex size-11 items-center justify-center rounded-full text-2xl text-stone-500 hover:bg-stone-200/60 dark:text-stone-400 dark:hover:bg-stone-800"
        >
          ×
        </button>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="-ml-2 flex size-11 items-center justify-center rounded-full text-xl text-stone-500 hover:bg-stone-200/60 dark:text-stone-400 dark:hover:bg-stone-800"
          >
            ←
          </button>
        )}
        <h1 className="flex-1 text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">{title}</h1>
        {levelName && <span className="text-sm text-stone-500 dark:text-stone-400">{levelName}</span>}
        {onForms && (
          <Button variant="ghost" onClick={onForms} className="-mr-3 min-h-10! px-3 text-sm text-accent-700! dark:text-accent-400!">
            {formsLabel}
          </Button>
        )}
      </div>
      {progress && <ProgressBar value={progress.value} max={progress.max} />}
    </header>
  );
}

/** The levels as numbered chips; a dot under those passed. */
export function LevelChips<L extends string>({
  levels,
  selected,
  onSelect,
}: {
  levels: readonly { id: L; name: string; passed: boolean }[];
  selected: L;
  onSelect: (level: L) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Level" className="flex gap-2">
      {levels.map(({ id, name, passed }, i) => {
        const on = id === selected;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={`Level ${i + 1}: ${name}${passed ? ' (passed)' : ''}`}
            onClick={() => onSelect(id)}
            className={`relative flex size-11 items-center justify-center rounded-full font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 ${
              on
                ? 'bg-accent-100 text-accent-800 ring-2 ring-accent-600 dark:bg-accent-900/40 dark:text-accent-100 dark:ring-accent-400'
                : 'bg-white text-stone-600 ring-1 ring-stone-300 hover:ring-accent-400 dark:bg-stone-800/60 dark:text-stone-300 dark:ring-stone-600'
            }`}
          >
            {i + 1}
            {passed && <span className="absolute -bottom-2 size-1.5 rounded-full bg-emerald-500" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}

/** A piece to tap for its sound; irregular ones in the accent colour. */
export function PieceCell({
  piece,
  label,
  audioEnabled,
}: {
  piece: { id: string; kana: string; romaji: string; not?: string };
  label: string;
  audioEnabled: boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => audioEnabled && playClip(piece.id)}
      aria-label={`${label}: ${piece.romaji}`}
      className="flex flex-col items-center rounded-xl px-1 py-1 leading-tight hover:bg-stone-100 dark:hover:bg-stone-700/60"
    >
      <span className="text-xs text-stone-400">{label}</span>
      <span className={`font-kana text-base whitespace-nowrap ${piece.not ? 'font-semibold text-accent-700 dark:text-accent-400' : ''}`} lang="ja">
        {piece.kana}
      </span>
      <span className="text-xs text-stone-500 dark:text-stone-400">{piece.romaji}</span>
    </button>
  );
}

export { Ja } from './Peek.tsx';

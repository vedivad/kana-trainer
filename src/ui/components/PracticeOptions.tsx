import { type ReactNode, useEffect, useRef, useState } from 'react';
import { getKana } from '../../data/kana.ts';
import { SETS_BY_ID, setsForScript } from '../../data/sets.ts';
import type { KanaSet, Mode, Script, Settings } from '../../types.ts';
import { Button } from './Button.tsx';
import { QUESTION_TYPES, SCRIPT_NAMES } from '../labels.ts';

const setChars = (set: KanaSet) => set.kanaIds.map((id) => getKana(id).char).join(' ');

/** Which question types Practice asks (settings.practiceModes); at least one stays on. */
export function QuestionTypes({ script, settings, onChange }: { script: Script; settings: Settings; onChange: (modes: Mode[]) => void }) {
  const selected = settings.practiceModes;
  const kana = script === 'hiragana' ? 'あ' : 'ア';
  const toggle = (mode: Mode) =>
    onChange(selected.includes(mode) ? selected.filter((m) => m !== mode) : QUESTION_TYPES.map((t) => t.mode).filter((m) => m === mode || selected.includes(m)));
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">Question types</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Question types">
        {QUESTION_TYPES.map(({ mode, label, description }) => {
          const on = selected.includes(mode);
          const noAudio = mode === 'listening' && !settings.audioEnabled;
          return (
            <button
              key={mode}
              type="button"
              aria-pressed={on && !noAudio}
              aria-label={description}
              title={noAudio ? 'Audio is off' : description}
              disabled={noAudio || (on && selected.length === 1)}
              onClick={() => toggle(mode)}
              className={`min-h-10 rounded-xl px-3 text-sm ring-1 transition-colors disabled:cursor-not-allowed ${
                on && !noAudio
                  ? 'bg-accent-700 text-white ring-accent-700'
                  : 'bg-white text-stone-700 ring-stone-300 hover:ring-stone-400 disabled:opacity-50 dark:bg-stone-800 dark:text-stone-200 dark:ring-stone-600'
              }`}
            >
              <span lang="ja" className="font-kana">
                {label(kana)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Picks are remembered per script, like everything else on Home. */
const pickedKey = (script: Script) => `kana-trainer:practice-sets:${script}`;

function loadPicked(script: Script): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(pickedKey(script)) ?? '[]') as unknown;
    return Array.isArray(raw)
      ? raw.filter((id): id is string => typeof id === 'string' && SETS_BY_ID.get(id)?.script === script)
      : [];
  } catch {
    return [];
  }
}

function savePicked(script: Script, ids: readonly string[]): void {
  try {
    localStorage.setItem(pickedKey(script), JSON.stringify(ids));
  } catch {
    // Remembering the choice is a convenience only.
  }
}

/** Free practice of any sets of the active script, learned or not. */
export function SetPicker({ script, onStart }: { script: Script; onStart: (setIds: string[]) => void }) {
  const [picked, setPicked] = useState<string[]>(() => loadPicked(script));
  const update = (next: string[]) => {
    savePicked(script, next);
    setPicked(next);
  };
  const toggle = (id: string) => update(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  const sets = setsForScript(script);
  // Course order, whatever order the sets were tapped in.
  const ordered = sets.map((s) => s.id).filter((id) => picked.includes(id));

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-stone-500 dark:text-stone-400">
        Any {SCRIPT_NAMES[script].english.toLowerCase()} sets, learned or not. Nothing here changes your schedule.
      </p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={`${SCRIPT_NAMES[script].english} sets`}>
        {sets.map((set) => {
          const on = picked.includes(set.id);
          return (
            <button
              key={set.id}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(set.id)}
              title={setChars(set)}
              className={`min-h-10 rounded-xl px-3 text-sm ring-1 transition-colors ${
                on
                  ? 'bg-accent-700 text-white ring-accent-700'
                  : 'bg-white text-stone-700 ring-stone-300 hover:ring-stone-400 dark:bg-stone-800 dark:text-stone-200 dark:ring-stone-600'
              }`}
            >
              <span className="font-kana" lang="ja">
                {getKana(set.kanaIds[0]!).char}
              </span>{' '}
              {set.name}
            </button>
          );
        })}
      </div>
      <div className="flex gap-3">
        {picked.length > 0 && (
          <Button variant="secondary" onClick={() => update([])} className="flex-1">
            Clear
          </Button>
        )}
        <Button onClick={() => onStart(ordered)} disabled={ordered.length === 0} className="flex-1">
          {ordered.length === 0 ? 'Pick some sets' : `Practice ${ordered.length} ${ordered.length === 1 ? 'set' : 'sets'}`}
        </Button>
      </div>
    </div>
  );
}

/** A panel sliding up from the bottom (centred on wide screens); Escape or the backdrop closes it. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    panel.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center sm:items-center" role="presentation">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-stone-950/60" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="relative flex max-h-[85dvh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-t-3xl bg-stone-50 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl focus:outline-none sm:rounded-3xl dark:bg-stone-900"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 flex size-10 items-center justify-center rounded-full text-xl text-stone-500 hover:bg-stone-200/60 dark:text-stone-400 dark:hover:bg-stone-800"
          >
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Practice's options: question types (saved as a setting) and practising chosen sets. */
export function PracticeOptions({
  script,
  settings,
  onModesChange,
  onStartSets,
  showTypes = true,
}: {
  script: Script;
  settings: Settings;
  onModesChange: (modes: Mode[]) => void;
  onStartSets: (setIds: string[]) => void;
  /** Off where the question types are already on screen (the desktop Practice card). */
  showTypes?: boolean;
}) {
  if (!showTypes) return <SetPicker key={script} script={script} onStart={onStartSets} />;
  return (
    <>
      <QuestionTypes script={script} settings={settings} onChange={onModesChange} />
      <div className="border-t border-stone-200 pt-4 dark:border-stone-700">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">Choose sets</p>
        <SetPicker key={script} script={script} onStart={onStartSets} />
      </div>
    </>
  );
}

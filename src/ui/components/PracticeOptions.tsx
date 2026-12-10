import { getKana } from '../../data/kana.ts';
import { setsForScript } from '../../data/sets.ts';
import type { KanaSet, Mode, Script, Settings } from '../../types.ts';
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
      {/* Equal columns, so the row is filled whatever the labels' widths. */}
      <div className="grid grid-cols-5 gap-2" role="group" aria-label="Question types">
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
              className={`min-h-10 rounded-xl px-1 text-sm whitespace-nowrap ring-1 transition-colors disabled:cursor-not-allowed ${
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

const CHIP = 'min-h-10 rounded-xl px-1 text-sm ring-1 transition-colors';
const CHIP_ON = 'bg-accent-700 text-white ring-accent-700';
const CHIP_OFF = 'bg-white text-stone-700 ring-stone-300 hover:ring-stone-400 dark:bg-stone-800 dark:text-stone-200 dark:ring-stone-600';

/**
 * Which kana Practice asks: every learned one, or any sets of the active
 * script, learned or not. The choice stays until it is changed.
 */
export function SetPicker({ script, picked, onChange }: { script: Script; picked: readonly string[]; onChange: (setIds: string[]) => void }) {
  const sets = setsForScript(script);
  // Course order, whatever order the sets were tapped in.
  const toggle = (id: string) => onChange(sets.map((s) => s.id).filter((x) => (x === id ? !picked.includes(x) : picked.includes(x))));

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label={`${SCRIPT_NAMES[script].english} to practise`}>
        <button type="button" aria-pressed={picked.length === 0} onClick={() => onChange([])} className={`col-span-full ${CHIP} ${picked.length === 0 ? CHIP_ON : CHIP_OFF}`}>
          All learned kana
        </button>
        {sets.map((set) => {
          const on = picked.includes(set.id);
          return (
            <button key={set.id} type="button" aria-pressed={on} onClick={() => toggle(set.id)} title={setChars(set)} className={`${CHIP} ${on ? CHIP_ON : CHIP_OFF}`}>
              <span className="font-kana" lang="ja">
                {getKana(set.kanaIds[0]!).char}
              </span>{' '}
              {set.name}
            </button>
          );
        })}
      </div>
      <p className="text-sm text-stone-500 dark:text-stone-400">
        Or any {SCRIPT_NAMES[script].english.toLowerCase()} sets, learned or not. The choice stays until you change it; nothing here changes your schedule.
      </p>
    </div>
  );
}

/** Practice's options on phones, where the card is a small tile: the question types (saved as a setting) and which kana. */
export function PracticeOptions({
  script,
  settings,
  onModesChange,
  picked,
  onSetsChange,
}: {
  script: Script;
  settings: Settings;
  onModesChange: (modes: Mode[]) => void;
  picked: readonly string[];
  onSetsChange: (setIds: string[]) => void;
}) {
  return (
    <>
      <QuestionTypes script={script} settings={settings} onChange={onModesChange} />
      <div className="border-t border-stone-200 pt-4 dark:border-stone-700">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">Which kana</p>
        <SetPicker script={script} picked={picked} onChange={onSetsChange} />
      </div>
    </>
  );
}

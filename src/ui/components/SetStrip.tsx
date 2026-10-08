import { getKana } from '../../data/kana.ts';
import type { SetStatus } from '../../engine/mastery.ts';
import type { KanaSet } from '../../types.ts';

const STATUS_STYLES: Record<SetStatus, string> = {
  locked: 'bg-stone-100 text-stone-400 ring-stone-200 dark:bg-stone-900 dark:text-stone-500 dark:ring-stone-800',
  new: 'bg-white text-stone-700 ring-stone-300 dark:bg-stone-800 dark:text-stone-200 dark:ring-stone-600',
  'in-progress': 'bg-amber-100 text-amber-900 ring-amber-300 dark:bg-amber-900/40 dark:text-amber-100 dark:ring-amber-700',
  learned: 'bg-emerald-100 text-emerald-900 ring-emerald-300 dark:bg-emerald-900/40 dark:text-emerald-100 dark:ring-emerald-700',
  mastered: 'bg-emerald-600 text-white ring-emerald-700 dark:bg-emerald-600',
};

const STATUS_LABELS: Record<SetStatus, string> = {
  locked: 'Locked',
  new: 'Not started',
  'in-progress': 'In progress',
  learned: 'Learned',
  mastered: 'Mastered',
};

/**
 * The progress strip doubles as the set picker: tap a set you haven't
 * started to make it your next set, or a locked one to unlock it.
 */
export function SetStrip({
  sets,
  statuses,
  selectedSetId,
  onSelect,
  onLockedClick,
}: {
  sets: readonly KanaSet[];
  statuses: ReadonlyMap<string, SetStatus>;
  selectedSetId: string | undefined;
  onSelect: (set: KanaSet) => void;
  onLockedClick: (set: KanaSet) => void;
}) {
  return (
    <ul className="flex flex-wrap gap-2">
      {sets.map((set) => {
        const status = statuses.get(set.id) ?? 'locked';
        const selected = set.id === selectedSetId;
        const action = status === 'locked' ? 'unlock' : status === 'new' && !selected ? 'select' : null;
        return (
          <li key={set.id}>
            <button
              type="button"
              disabled={action === null}
              onClick={() => (status === 'locked' ? onLockedClick(set) : onSelect(set))}
              aria-pressed={selected}
              aria-label={`${set.name}, ${STATUS_LABELS[status]}${selected ? ', next set' : ''}${action ? `, tap to ${action}` : ''}`}
              title={`${set.name}: ${STATUS_LABELS[status]}${action ? ` (tap to ${action})` : ''}`}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm ring-1 disabled:cursor-default ${STATUS_STYLES[status]} ${
                selected ? 'ring-2 ring-rose-600 dark:ring-rose-500' : action ? 'hover:ring-stone-500' : ''
              }`}
            >
              <span className="font-kana text-base" lang="ja">
                {getKana(set.kanaIds[0]!).char}
              </span>
              <span>{set.name}</span>
              {selected && <span className="text-xs font-semibold text-rose-700 dark:text-rose-400">Next</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function StatusLegend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
      {(Object.keys(STATUS_STYLES) as SetStatus[]).map((s) => (
        <li key={s} className="flex items-center gap-1.5">
          <span className={`inline-block size-3 rounded ring-1 ${STATUS_STYLES[s]}`} />
          {STATUS_LABELS[s]}
        </li>
      ))}
    </ul>
  );
}

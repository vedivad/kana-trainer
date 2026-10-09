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

/** The course at a glance: every set's status, with the next set to learn marked. */
export function SetStrip({
  sets,
  statuses,
  nextSetId,
  compact = false,
}: {
  sets: readonly KanaSet[];
  statuses: ReadonlyMap<string, SetStatus>;
  nextSetId: string | undefined;
  /** Each set as its first kana only (names in the tooltip). */
  compact?: boolean;
}) {
  if (compact) {
    return (
      <ul className="flex flex-wrap gap-1.5">
        {sets.map((set) => {
          const status = statuses.get(set.id) ?? 'locked';
          const next = set.id === nextSetId;
          const label = `${set.name}, ${STATUS_LABELS[status]}${next ? ', next to learn' : ''}`;
          return (
            <li
              key={set.id}
              aria-label={label}
              title={label}
              className={`flex size-9 items-center justify-center rounded-lg font-kana text-base ring-1 ${STATUS_STYLES[status]} ${
                next ? 'ring-2 ring-accent-600! dark:ring-accent-500!' : ''
              }`}
              lang="ja"
            >
              {getKana(set.kanaIds[0]!).char}
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <ul className="flex flex-wrap gap-2">
      {sets.map((set) => {
        const status = statuses.get(set.id) ?? 'locked';
        const next = set.id === nextSetId;
        return (
          <li
            key={set.id}
            aria-label={`${set.name}, ${STATUS_LABELS[status]}${next ? ', next to learn' : ''}`}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm ring-1 ${STATUS_STYLES[status]} ${
              next ? 'ring-2 ring-accent-600! dark:ring-accent-500!' : ''
            }`}
          >
            <span className="font-kana text-base" lang="ja">
              {getKana(set.kanaIds[0]!).char}
            </span>
            <span>{set.name}</span>
            {next && <span className="text-xs font-semibold text-accent-700 dark:text-accent-400">Next</span>}
          </li>
        );
      })}
    </ul>
  );
}

/** One line: only the statuses that occur, with how many sets have each. */
export function StatusLegend({ sets, statuses }: { sets: readonly KanaSet[]; statuses: ReadonlyMap<string, SetStatus> }) {
  const counts = new Map<SetStatus, number>();
  for (const set of sets) {
    const status = statuses.get(set.id) ?? 'locked';
    counts.set(status, (counts.get(status) ?? 0) + 1);
  }
  const order: SetStatus[] = ['mastered', 'learned', 'in-progress', 'new', 'locked'];
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
      {order
        .filter((s) => counts.has(s))
        .map((s) => (
          <li key={s} className="flex items-center gap-1.5 whitespace-nowrap">
            <span className={`inline-block size-3 rounded ring-1 ${STATUS_STYLES[s]}`} />
            {counts.get(s)} {STATUS_LABELS[s].toLowerCase()}
          </li>
        ))}
    </ul>
  );
}

/** Desktop: every set as a row with its characters and how many are learned. */
export function SetList({
  sets,
  statuses,
  progress,
  nextSetId,
}: {
  sets: readonly KanaSet[];
  statuses: ReadonlyMap<string, SetStatus>;
  progress: ReadonlyMap<string, { introduced: number; learned: number; total: number }>;
  nextSetId: string | undefined;
}) {
  return (
    <ul className="flex flex-col gap-1">
      {sets.map((set) => {
        const status = statuses.get(set.id) ?? 'locked';
        const p = progress.get(set.id) ?? { introduced: 0, learned: 0, total: set.kanaIds.length };
        const next = set.id === nextSetId;
        return (
          <li
            key={set.id}
            aria-label={`${set.name}, ${STATUS_LABELS[status]}, ${p.learned} of ${p.total} learned${next ? ', next to learn' : ''}`}
            className="grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-1 py-1"
          >
            <span
              className={`flex size-9 items-center justify-center rounded-lg font-kana text-base ring-1 ${STATUS_STYLES[status]} ${
                next ? 'ring-2 ring-accent-600! dark:ring-accent-500!' : ''
              }`}
              lang="ja"
            >
              {getKana(set.kanaIds[0]!).char}
            </span>
            <span className="flex min-w-0 flex-col gap-1">
              <span className="flex items-baseline gap-2 text-sm">
                <span className={status === 'locked' ? 'text-stone-400 dark:text-stone-500' : 'font-medium'}>{set.name}</span>
                {next && <span className="text-xs font-semibold text-accent-700 dark:text-accent-400">Next</span>}
              </span>
              {/* Learned, then introduced but not yet learned, of the whole set. */}
              <span className="flex h-1.5 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-700">
                <span className="bg-emerald-500" style={{ width: `${(p.learned / p.total) * 100}%` }} />
                <span className="bg-amber-400 dark:bg-amber-600" style={{ width: `${((p.introduced - p.learned) / p.total) * 100}%` }} />
              </span>
            </span>
            <span className="text-xs tabular-nums text-stone-500 dark:text-stone-400">
              {p.learned}/{p.total}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

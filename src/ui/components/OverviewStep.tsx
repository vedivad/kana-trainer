import { playClip } from '../audio.ts';
import type { AudioPrefs, OverviewStatus, Step } from '../state/sessionTypes.ts';
import { Button, KeyHint } from './Button.tsx';

type Overview = Extract<Step, { kind: 'overview' }>;

const BADGE: Record<OverviewStatus, { label: string; className: string }> = {
  known: { label: 'Known ✓', className: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100' },
  earlier: { label: 'Started', className: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100' },
  new: { label: 'New', className: 'bg-accent-100 text-accent-900 dark:bg-accent-900/40 dark:text-accent-100' },
};

export function OverviewStep({ step, audio, onContinue }: { step: Overview; audio: AudioPrefs; onContinue: () => void }) {
  const { setName, entries, newCount } = step;
  const known = entries.filter((e) => e.status === 'known').length;
  const message =
    newCount === 0
      ? `You already know all of ${setName}. Nice!`
      : known > 0
        ? `You already know ${known} of ${entries.length}. Let’s learn the other ${newCount}.`
        : `Here’s the whole set. Let’s learn them a few at a time.`;
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
        <div>
          <p className="text-sm font-medium uppercase tracking-wider text-accent-700 dark:text-accent-400">Overview · {setName}</p>
          <p className="mt-2 text-lg">{message}</p>
          {audio.enabled && <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">Tap a character to hear it.</p>}
        </div>
        <ul className="grid w-full grid-cols-3 gap-3 sm:grid-cols-4">
          {entries.map(({ kana, status }) => (
            <li key={kana.id}>
              <button
                type="button"
                disabled={!audio.enabled}
                onClick={() => playClip(kana.id)}
                aria-label={`${kana.char}, ${kana.romaji}, ${BADGE[status].label}${audio.enabled ? ', play sound' : ''}`}
                className="flex w-full flex-col items-center gap-1 rounded-2xl bg-white py-3 ring-1 ring-stone-200 enabled:hover:ring-accent-400 disabled:cursor-default dark:bg-stone-800 dark:ring-stone-700"
              >
                <span className="font-kana text-5xl leading-tight" lang="ja">
                  {kana.char}
                </span>
                <span className="text-lg font-medium">{kana.romaji}</span>
                <span className={`rounded-full px-2 text-xs ${BADGE[status].className}`}>{BADGE[status].label}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <Button onClick={onContinue} className="mt-4 w-full" autoFocus>
        {newCount === 0 ? 'Done' : 'Start learning'} <KeyHint>Enter</KeyHint>
      </Button>
    </div>
  );
}

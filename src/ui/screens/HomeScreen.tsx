import { useEffect, useState } from 'react';
import { getKana } from '../../data/kana.ts';
import { setsForScript } from '../../data/sets.ts';
import { db } from '../../db/instance.ts';
import { unlockSets } from '../../db/repo.ts';
import type { KanaSet } from '../../types.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { SetStrip, StatusLegend } from '../components/SetStrip.tsx';
import { ENABLED_MODES } from '../config.ts';
import { navigate, reviewHash } from '../router.ts';
import { type HomeState, loadHomeState } from '../state/appState.ts';

const PICK_KEY = 'kana-trainer:next-set';

function readPick(): string | null {
  try {
    return localStorage.getItem(PICK_KEY);
  } catch {
    return null;
  }
}

function writePick(setId: string) {
  try {
    localStorage.setItem(PICK_KEY, setId);
  } catch {
    // Remembering the pick is a convenience only.
  }
}

const setChars = (set: KanaSet) => set.kanaIds.map((id) => getKana(id).char).join(' ');
const setLabel = (set: KanaSet) => `${set.script === 'hiragana' ? 'Hiragana' : 'Katakana'} · ${set.name}`;

export function HomeScreen() {
  const [home, setHome] = useState<HomeState | null>(null);
  const [version, setVersion] = useState(0);
  const [pick, setPick] = useState(readPick);
  const [confirming, setConfirming] = useState<KanaSet | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadHomeState(db, new Date(), ENABLED_MODES).then((h) => !cancelled && setHome(h), console.error);
    return () => {
      cancelled = true;
    };
  }, [version]);

  if (!home) {
    return <main className="flex min-h-dvh items-center justify-center text-stone-500">Loading…</main>;
  }

  const chosen = home.availableSets.find((s) => s.id === pick) ?? home.availableSets[0];
  const hasNew = home.partlySets.length > 0 || chosen !== undefined;
  const canStart = home.dueCount > 0 || hasNew;
  const start = () => navigate(reviewHash(home.partlySets.length > 0 ? undefined : chosen?.id));
  const showKatakana = home.katakanaUnlocked || setsForScript('katakana').some((s) => home.unlockedSetIds.has(s.id));

  const unlock = async (set: KanaSet) => {
    await unlockSets(db, [set.id], true, new Date());
    setConfirming(null);
    setVersion((v) => v + 1);
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-6 px-4 py-6">
      <StartOnEnter enabled={canStart && !confirming} onStart={start} />
      <header className="flex items-baseline justify-between">
        <h1 className="text-xl font-semibold">Kana Trainer</h1>
        <span className="font-kana text-2xl text-rose-700 dark:text-rose-400" lang="ja" aria-hidden>
          かな
        </span>
      </header>

      <section className="flex flex-col gap-5 rounded-3xl bg-white p-5 ring-1 ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700">
        <div>
          <p className="text-5xl font-semibold tabular-nums">{home.dueCount}</p>
          <p className="text-stone-500 dark:text-stone-400">{home.dueCount === 1 ? 'review due' : 'reviews due'}</p>
        </div>

        <NewMaterial home={home} chosen={chosen} onPick={(id) => (setPick(id), writePick(id))} />

        <Button onClick={start} disabled={!canStart} className="w-full text-lg">
          {canStart ? 'Start review' : 'All done for now'}
          {canStart && <KeyHint>Enter</KeyHint>}
        </Button>
      </section>

      <Button variant="secondary" disabled className="w-full">
        Word practice <span className="text-sm text-stone-400">· coming soon</span>
      </Button>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">Progress</h2>
        <h3 className="text-sm font-medium">Hiragana</h3>
        <SetStrip sets={setsForScript('hiragana')} statuses={home.setStatuses} onLockedClick={setConfirming} />
        {showKatakana ? (
          <>
            <h3 className="mt-2 text-sm font-medium">Katakana</h3>
            <SetStrip sets={setsForScript('katakana')} statuses={home.setStatuses} onLockedClick={setConfirming} />
          </>
        ) : (
          <p className="text-sm text-stone-500 dark:text-stone-400">
            Katakana unlocks once hiragana sets 1–10 are mastered, or manually in Settings.
          </p>
        )}
        {confirming && (
          <div
            role="alertdialog"
            aria-labelledby="unlock-title"
            className="flex flex-col gap-3 rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-300 dark:bg-amber-900/30 dark:ring-amber-700"
          >
            <p id="unlock-title" className="font-medium">
              Unlock {setLabel(confirming)} now?
            </p>
            <p className="text-sm text-stone-600 dark:text-stone-300">
              <span className="font-kana" lang="ja">
                {setChars(confirming)}
              </span>
              <br />
              It normally unlocks when the set before it is learned. You can then pick it as your next new set.
            </p>
            <div className="flex gap-3">
              <Button variant="secondary" onClick={() => setConfirming(null)} className="flex-1">
                Cancel
              </Button>
              <Button onClick={() => void unlock(confirming)} className="flex-1" autoFocus>
                Unlock
              </Button>
            </div>
          </div>
        )}
        <StatusLegend />
      </section>
    </main>
  );
}

/** Enter starts the review unless focus is on another control. */
function StartOnEnter({ enabled, onStart }: { enabled: boolean; onStart: () => void }) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.repeat) return;
      if ((e.target as HTMLElement | null)?.closest('button, input, select, textarea, a')) return;
      onStart();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled, onStart]);
  return null;
}

function NewMaterial({
  home,
  chosen,
  onPick,
}: {
  home: HomeState;
  chosen: KanaSet | undefined;
  onPick: (setId: string) => void;
}) {
  if (home.partlySets.length > 0) {
    return (
      <p className="text-sm">
        <span className="text-stone-500 dark:text-stone-400">Finishing: </span>
        {home.partlySets.map(setLabel).join(', ')}
      </p>
    );
  }
  if (chosen) {
    return (
      <label className="flex flex-col gap-1.5">
        <span className="text-sm text-stone-500 dark:text-stone-400">New set</span>
        <select
          value={chosen.id}
          onChange={(e) => onPick(e.target.value)}
          className="min-h-12 rounded-xl bg-stone-50 px-3 ring-1 ring-stone-300 dark:bg-stone-900 dark:ring-stone-600"
        >
          {home.availableSets.map((set) => (
            <option key={set.id} value={set.id}>
              {setLabel(set)} — {setChars(set)}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <p className="text-sm text-stone-500 dark:text-stone-400">
      {home.newSetsLeftToday === 0
        ? "Today's new set is started. Another one tomorrow."
        : 'No new set unlocked yet. Learn the current set to unlock the next.'}
    </p>
  );
}

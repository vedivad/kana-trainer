import { type ReactNode, useEffect, useState } from 'react';
import { getKana } from '../../data/kana.ts';
import { setsForScript } from '../../data/sets.ts';
import { db } from '../../db/instance.ts';
import { unlockSets } from '../../db/repo.ts';
import type { KanaSet } from '../../types.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { SetStrip, StatusLegend } from '../components/SetStrip.tsx';
import { ENABLED_MODES } from '../config.ts';
import { formatNextTest } from '../format.ts';
import { navigate, sessionHash } from '../router.ts';
import { type HomeState, loadHomeState } from '../state/appState.ts';

const PICK_KEY = 'kana-trainer:next-set';
/** Re-check at least this often so "next test" and the gates stay current. */
const REFRESH_MS = 60 * 60 * 1000;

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

  // Refresh when the next test becomes due (e.g. 10 minutes after learning a set).
  useEffect(() => {
    if (!home) return;
    const untilDue = home.nextDueAt ? home.nextDueAt.getTime() - Date.now() + 1000 : REFRESH_MS;
    const timer = setTimeout(() => setVersion((v) => v + 1), Math.max(1000, Math.min(untilDue, REFRESH_MS)));
    return () => clearTimeout(timer);
  }, [home]);

  if (!home) {
    return <main className="flex min-h-dvh items-center justify-center text-stone-500">Loading…</main>;
  }

  const testDue = home.dueCount > 0;
  const learnSet = home.partlySets[0] ?? home.availableSets.find((s) => s.id === pick) ?? home.availableSets[0];
  const finishing = home.partlySets.length > 0;
  const hasLearned = home.introduced.length > 0;
  const startTest = () => navigate(sessionHash('test'));
  const startLearn = () => learnSet && navigate(sessionHash('learn', learnSet.id));
  const startPractice = () => navigate(sessionHash('practice'));
  const primary = testDue ? startTest : learnSet ? startLearn : hasLearned ? startPractice : null;
  const showKatakana = home.katakanaUnlocked || setsForScript('katakana').some((s) => home.unlockedSetIds.has(s.id));
  const selectSet = (set: KanaSet) => {
    setPick(set.id);
    writePick(set.id);
  };

  const unlock = async (set: KanaSet) => {
    await unlockSets(db, [set.id], true, new Date());
    selectSet(set);
    setConfirming(null);
    setVersion((v) => v + 1);
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 py-6">
      <EnterShortcut action={confirming ? null : primary} />
      <header className="mb-2 flex items-baseline justify-between">
        <h1 className="text-xl font-semibold">Kana Trainer</h1>
        <span className="font-kana text-2xl text-rose-700 dark:text-rose-400" lang="ja" aria-hidden>
          かな
        </span>
      </header>

      <Card>
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold">Test</h2>
            <p className="text-sm text-stone-500 dark:text-stone-400">
              {testDue
                ? 'Characters due for a check, across all your sets.'
                : home.nextDueAt
                  ? `Nothing due. Next test ${formatNextTest(home.nextDueAt, new Date())}.`
                  : 'Learn your first set to get started.'}
            </p>
          </div>
          {testDue && <p className="text-4xl font-semibold tabular-nums">{home.dueCount}</p>}
        </div>
        <Button onClick={startTest} disabled={!testDue} className="w-full">
          Start test {testDue && <KeyHint>Enter</KeyHint>}
        </Button>
      </Card>

      <Card>
        <h2 className="text-lg font-semibold">Learn</h2>
        {learnSet ? (
          <div className="flex flex-col gap-1">
            <p className="text-sm text-stone-500 dark:text-stone-400">
              {finishing ? 'Finish the set you started:' : 'Next set (pick another in Progress below):'}
            </p>
            <p>
              <span className="font-medium">{setLabel(learnSet)}</span>{' '}
              <span className="font-kana text-lg" lang="ja">
                {setChars(learnSet)}
              </span>
            </p>
            {!finishing && home.setsStartedToday >= home.settings.newSetsPerDay && (
              <p className="text-sm text-amber-800 dark:text-amber-300">
                You've started {home.setsStartedToday} new {home.setsStartedToday === 1 ? 'set' : 'sets'} today; the
                suggested pace is {home.settings.newSetsPerDay}. Each new set adds tests over the next days.
              </p>
            )}
          </div>
        ) : (
          <p className="text-sm text-stone-500 dark:text-stone-400">
            You've started every unlocked set. Unlock another one in Progress below.
          </p>
        )}
        <Button onClick={startLearn} disabled={testDue || !learnSet} variant={testDue ? 'secondary' : 'primary'} className="w-full">
          {testDue ? 'Finish your test first' : learnSet ? `Learn ${learnSet.name}` : 'Nothing to learn'}
          {!testDue && learnSet && <KeyHint>Enter</KeyHint>}
        </Button>
      </Card>

      <Card>
        <h2 className="text-lg font-semibold">Practice</h2>
        <p className="text-sm text-stone-500 dark:text-stone-400">
          Questions from everything you've learned, weakest first. As often as you like; it doesn't change your
          schedule.
        </p>
        <Button onClick={startPractice} disabled={testDue || !hasLearned} variant="secondary" className="w-full">
          {testDue ? 'Finish your test first' : 'Practice'}
          {!testDue && !learnSet && hasLearned && <KeyHint>Enter</KeyHint>}
        </Button>
      </Card>

      <Button variant="secondary" disabled className="w-full">
        Word practice <span className="text-sm text-stone-400">· coming soon</span>
      </Button>

      <section className="mt-2 flex flex-col gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">Progress</h2>
        <p className="text-sm text-stone-500 dark:text-stone-400">Tap a set to learn it next, or a locked one to unlock it.</p>
        <h3 className="text-sm font-medium">Hiragana</h3>
        <SetStrip
          sets={setsForScript('hiragana')}
          statuses={home.setStatuses}
          selectedSetId={learnSet?.id}
          onSelect={selectSet}
          onLockedClick={setConfirming}
        />
        {showKatakana ? (
          <>
            <h3 className="mt-2 text-sm font-medium">Katakana</h3>
            <SetStrip
              sets={setsForScript('katakana')}
              statuses={home.setStatuses}
              selectedSetId={learnSet?.id}
              onSelect={selectSet}
              onLockedClick={setConfirming}
            />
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
              <span className="font-kana text-base" lang="ja">
                {setChars(confirming)}
              </span>
              <br />
              It normally unlocks when the set before it is learned. It becomes your next set to learn.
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

function Card({ children }: { children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-3xl bg-white p-5 ring-1 ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700">
      {children}
    </section>
  );
}

/** Enter starts the primary action unless focus is on another control. */
function EnterShortcut({ action }: { action: (() => void) | null }) {
  useEffect(() => {
    if (!action) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.repeat) return;
      if ((e.target as HTMLElement | null)?.closest('button, input, select, textarea, a')) return;
      action();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [action]);
  return null;
}

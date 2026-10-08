import { type ReactNode, useEffect, useState } from 'react';
import { getKana } from '../../data/kana.ts';
import { setsForScript } from '../../data/sets.ts';
import { db } from '../../db/instance.ts';
import { saveSettings } from '../../db/repo.ts';
import type { LearnAdvice } from '../../engine/session.ts';
import type { KanaSet, Script } from '../../types.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { SetStrip, StatusLegend } from '../components/SetStrip.tsx';
import { VOICE_CREDIT } from '../audio.ts';
import { ENABLED_MODES } from '../config.ts';
import { formatNextTest } from '../format.ts';
import { navigate, sessionHash } from '../router.ts';
import { type HomeState, loadHomeState } from '../state/appState.ts';
import { applyScript } from '../theme.ts';

/** Re-check at least this often so "next test" and the gates stay current. */
const REFRESH_MS = 60 * 60 * 1000;

const SCRIPT_NAMES: Record<Script, { native: string; english: string }> = {
  hiragana: { native: 'ひらがな', english: 'Hiragana' },
  katakana: { native: 'カタカナ', english: 'Katakana' },
};

const setChars = (set: KanaSet) => set.kanaIds.map((id) => getKana(id).char).join(' ');

export function HomeScreen() {
  const [home, setHome] = useState<HomeState | null>(null);
  const [version, setVersion] = useState(0);
  const [confirmKatakana, setConfirmKatakana] = useState(false);
  const reload = () => setVersion((v) => v + 1);

  useEffect(() => {
    let cancelled = false;
    loadHomeState(db, new Date(), ENABLED_MODES).then((h) => {
      if (cancelled) return;
      applyScript(h.script);
      setHome(h);
    }, console.error);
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

  const { script, learnSet } = home;
  const testDue = home.dueCount > 0;
  const startTest = () => navigate(sessionHash('test'));
  const startLearn = () => navigate(sessionHash('learn'));
  const startPractice = () => navigate(sessionHash('practice'));
  const primary = testDue ? startTest : learnSet ? startLearn : home.hasLearned ? startPractice : null;

  const switchTo = async (target: Script) => {
    if (target === script) return;
    if (target === 'katakana' && !home.katakanaUnlocked) {
      setConfirmKatakana(true);
      return;
    }
    setConfirmKatakana(false);
    // The look switches together with the content, once the new mode has loaded.
    await saveSettings(db, { activeScript: target }, new Date());
    reload();
  };

  const startKatakana = async () => {
    setConfirmKatakana(false);
    await saveSettings(db, { activeScript: 'katakana', katakanaUnlockedManually: true }, new Date());
    reload();
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 py-6">
      <EnterShortcut action={confirmKatakana ? null : primary} />
      <header className="mb-1 flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Kana Trainer</h1>
        <ScriptToggle script={script} onSelect={(s) => void switchTo(s)} />
      </header>

      {confirmKatakana && (
        <div
          role="alertdialog"
          aria-labelledby="katakana-title"
          className="flex flex-col gap-3 rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-300 dark:bg-amber-900/30 dark:ring-amber-700"
        >
          <p id="katakana-title" className="font-medium">
            Start katakana now?
          </p>
          <p className="text-sm text-stone-600 dark:text-stone-300">
            Katakana is easier once the basic hiragana are solid. You’ve mastered {home.baseHiraganaMastered} of{' '}
            {home.baseHiraganaTotal} so far. You can switch back and forth any time.
          </p>
          <div className="flex gap-3">
            <Button variant="secondary" onClick={() => setConfirmKatakana(false)} className="flex-1">
              Not yet
            </Button>
            <Button onClick={() => void startKatakana()} className="flex-1" autoFocus>
              Start katakana
            </Button>
          </div>
        </div>
      )}

      <Card>
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold">Test</h2>
            <p className="text-sm text-stone-500 dark:text-stone-400">
              {testDue
                ? `${SCRIPT_NAMES[script].english} due for a check, across all your sets.`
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
          <div className="flex flex-col gap-2">
            <p>
              <span className="text-sm text-stone-500 dark:text-stone-400">{home.finishing ? 'Finish: ' : 'Next: '}</span>
              <span className="font-medium">{learnSet.name}</span>{' '}
              <span className="font-kana text-lg" lang="ja">
                {setChars(learnSet)}
              </span>
            </p>
            {home.advice && <Advice advice={home.advice} />}
          </div>
        ) : (
          <p className="text-sm text-stone-500 dark:text-stone-400">
            You’ve started every {SCRIPT_NAMES[script].english.toLowerCase()} set. Tests and practice keep them fresh.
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
          Questions from everything you’ve learned, weakest first. As often as you like; it doesn’t change your
          schedule.
        </p>
        <Button onClick={startPractice} disabled={testDue || !home.hasLearned} variant="secondary" className="w-full">
          {testDue ? 'Finish your test first' : 'Practice'}
          {!testDue && !learnSet && home.hasLearned && <KeyHint>Enter</KeyHint>}
        </Button>
      </Card>

      <Card>
        <h2 className="text-lg font-semibold">Word practice</h2>
        <p className="text-sm text-stone-500 dark:text-stone-400">
          {home.wordCount > 0
            ? `Read real words made of characters you’ve learned: ${home.wordCount} so far.`
            : 'Words appear once their characters are learned, a few days of tests after learning a set.'}
        </p>
        <Button
          onClick={() => navigate('#/words')}
          disabled={testDue || home.wordCount === 0}
          variant="secondary"
          className="w-full"
        >
          {testDue && home.wordCount > 0 ? 'Finish your test first' : 'Practice words'}
        </Button>
      </Card>

      <section className="mt-2 flex flex-col gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
          {SCRIPT_NAMES[script].english} progress
        </h2>
        <SetStrip sets={setsForScript(script)} statuses={home.setStatuses} nextSetId={learnSet?.id} />
        <StatusLegend />
      </section>

      {/* Required by the voice's terms of use; moves to the About screen in Phase 9. */}
      <footer className="mt-4 text-center text-xs text-stone-400 dark:text-stone-500">Voice: {VOICE_CREDIT}</footer>
    </main>
  );
}

function ScriptToggle({ script, onSelect }: { script: Script; onSelect: (script: Script) => void }) {
  return (
    <div role="radiogroup" aria-label="Script" className="flex rounded-xl bg-stone-200/70 p-1 dark:bg-stone-800">
      {(['hiragana', 'katakana'] as const).map((s) => {
        const active = s === script;
        return (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={SCRIPT_NAMES[s].english}
            onClick={() => onSelect(s)}
            className={`min-h-10 rounded-lg px-3 font-kana text-sm transition-colors ${
              active
                ? 'bg-accent-700 text-white shadow-sm'
                : 'text-stone-600 hover:text-stone-900 dark:text-stone-300 dark:hover:text-white'
            }`}
            lang="ja"
          >
            {SCRIPT_NAMES[s].native}
          </button>
        );
      })}
    </div>
  );
}

const names = (sets: readonly KanaSet[]) =>
  sets.map((s) => s.name).join(sets.length === 2 ? ' and ' : ', ').replace(/, ([^,]*)$/, ' and $1');

/** One calm line above the Learn button; a question, not a barrier. */
function Advice({ advice }: { advice: LearnAdvice }) {
  const text =
    advice.kind === 'learned-today'
      ? `You learned ${names(advice.setsToday)} today. Feeling confident with ${advice.setsToday.length === 1 ? 'it' : 'them'}? Go ahead. Your tests will then cover the new set too, so they’ll run a little longer for a few days.`
      : `${advice.previousSet.name} still has ${advice.slips === 1 ? 'a slip' : 'a few slips'}. A practice round first might help, or go ahead if you feel ready.`;
  return (
    <p className="border-l-2 border-accent-400 pl-3 text-sm text-stone-600 dark:border-accent-500 dark:text-stone-300">{text}</p>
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

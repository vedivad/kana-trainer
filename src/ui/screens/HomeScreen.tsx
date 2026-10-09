import { type ReactNode, useEffect, useState } from 'react';
import { getKana } from '../../data/kana.ts';
import { setsForScript } from '../../data/sets.ts';
import { db } from '../../db/instance.ts';
import { saveSettings } from '../../db/repo.ts';
import type { LearnAdvice } from '../../engine/session.ts';
import type { KanaSet, Mode } from '../../types.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { PracticeOptions, Sheet } from '../components/PracticeOptions.tsx';
import { SetList, SetStrip, StatusLegend } from '../components/SetStrip.tsx';
import { TabShell } from '../components/TabShell.tsx';
import { ENABLED_MODES } from '../config.ts';
import { formatNextTest } from '../format.ts';
import { QUESTION_TYPES, SCRIPT_NAMES } from '../labels.ts';
import { navigate, sessionHash } from '../router.ts';
import { type HomeState, loadHomeState } from '../state/appState.ts';

/** Re-check at least this often so "next test" stays current. */
const REFRESH_MS = 60 * 60 * 1000;

const setChars = (set: KanaSet) => set.kanaIds.map((id) => getKana(id).char).join(' ');

export function HomeScreen() {
  return (
    <TabShell tab="study">
      <Study />
    </TabShell>
  );
}

/**
 * Study (§7.1): one main action for today (the test when one is due, else the
 * next set to learn, else practice), the other activities as tiles, and the
 * course at a glance.
 */
function Study() {
  const [home, setHome] = useState<HomeState | null>(null);
  const [version, setVersion] = useState(0);
  const [options, setOptions] = useState(false);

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
    // Once something is due, only the count changes; the hourly refresh covers that.
    const untilDue = home.nextDueAt ? home.nextDueAt.getTime() - Date.now() + 1000 : REFRESH_MS;
    const delay = untilDue > 1000 ? Math.min(untilDue, REFRESH_MS) : REFRESH_MS;
    const timer = setTimeout(() => setVersion((v) => v + 1), delay);
    return () => clearTimeout(timer);
  }, [home]);

  if (!home) return <p className="m-auto text-stone-500 dark:text-stone-400">Loading…</p>;

  const { script, learnSet } = home;
  const testDue = home.dueCount > 0;
  const startTest = () => navigate(sessionHash('test'));
  const startLearn = () => navigate(sessionHash('learn'));
  const startPractice = () => navigate(sessionHash('practice'));
  const today: 'test' | 'learn' | 'practice' = testDue ? 'test' : learnSet ? 'learn' : 'practice';
  const nextTest = home.nextDueAt ? formatNextTest(home.nextDueAt, new Date()) : null;

  const savePracticeModes = async (practiceModes: Mode[]) => {
    setHome({ ...home, settings: { ...home.settings, practiceModes } });
    await saveSettings(db, { practiceModes }, new Date());
  };
  const modes = home.settings.practiceModes;
  const kana = script === 'hiragana' ? 'あ' : 'ア';
  const practiceDetail =
    modes.length === 1 ? QUESTION_TYPES.find((t) => t.mode === modes[0])!.label(kana) : `${modes.length} question types`;

  return (
    <>
      <EnterShortcut action={options ? null : today === 'test' ? startTest : today === 'learn' ? startLearn : home.hasLearned ? startPractice : null} />

      <div className="flex flex-col gap-3 sm:gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start lg:gap-6">
        <div className="flex flex-col gap-3 sm:gap-4">
          <section className="flex flex-col gap-3 rounded-3xl bg-white p-4 ring-1 ring-stone-200 sm:gap-4 sm:p-5 dark:bg-stone-800/60 dark:ring-stone-700">
            <p className="text-xs font-semibold uppercase tracking-wider text-accent-700 dark:text-accent-400">Today</p>
            {today === 'test' && (
              <>
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <h2 className="text-2xl font-semibold">Test</h2>
                    <p className="text-sm text-stone-500 dark:text-stone-400">
                      {SCRIPT_NAMES[script].english} due for a check, across all your sets.
                    </p>
                  </div>
                  <p className="text-4xl font-semibold tabular-nums">{home.dueCount}</p>
                </div>
                <Button onClick={startTest} className="w-full">
                  Start test <KeyHint>Enter</KeyHint>
                </Button>
                <TestFirst>Learn and practice are open too, but taking the test first keeps reviews from piling up.</TestFirst>
              </>
            )}
            {today === 'learn' && learnSet && (
              <>
                <div>
                  <h2 className="text-2xl font-semibold">
                    {home.finishing ? 'Finish ' : home.hasLearned ? 'Learn ' : 'Start with '}
                    {learnSet.name}
                  </h2>
                  <p className="mt-1 font-kana text-2xl tracking-wide" lang="ja">
                    {setChars(learnSet)}
                  </p>
                </div>
                {home.advice && <Advice advice={home.advice} />}
                <Button onClick={startLearn} className="w-full">
                  Learn {learnSet.name} <KeyHint>Enter</KeyHint>
                </Button>
              </>
            )}
            {today === 'practice' && (
              <>
                <div>
                  <h2 className="text-2xl font-semibold">All caught up</h2>
                  <p className="text-sm text-stone-500 dark:text-stone-400">
                    {nextTest ? `Next test ${nextTest}. ` : ''}A practice round keeps things fresh.
                  </p>
                </div>
                <Button onClick={startPractice} className="w-full" disabled={!home.hasLearned}>
                  Practice <KeyHint>Enter</KeyHint>
                </Button>
              </>
            )}
          </section>

          <div className="grid grid-cols-3 gap-3">
            {today === 'test' ? (
              <Tile title="Learn" detail={learnSet ? learnSet.name : 'All started'} onClick={startLearn} disabled={!learnSet} />
            ) : (
              <Tile title="Test" detail={nextTest ? `Next ${nextTest}` : 'Nothing yet'} onClick={startTest} disabled />
            )}
            <Tile
              title="Practice"
              detail={practiceDetail}
              onClick={startPractice}
              disabled={!home.hasLearned}
              onOptions={() => setOptions(true)}
            />
            <Tile
              title="Words"
              detail={home.wordCount > 0 ? `${home.wordCount} to read` : 'After a set'}
              onClick={() => navigate('#/words')}
              disabled={home.wordCount === 0}
            />
          </div>
          <Week home={home} />
        </div>

        <section className="flex flex-col gap-2.5 sm:mt-1 lg:mt-0 lg:rounded-3xl lg:bg-white lg:p-5 lg:ring-1 lg:ring-stone-200 lg:dark:bg-stone-800/60 lg:dark:ring-stone-700">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            {SCRIPT_NAMES[script].english} progress
          </h2>
          <div className="lg:hidden">
            <SetStrip sets={setsForScript(script)} statuses={home.setStatuses} nextSetId={learnSet?.id} compact />
          </div>
          <div className="hidden lg:block">
            <SetList sets={setsForScript(script)} statuses={home.setStatuses} progress={home.setProgress} nextSetId={learnSet?.id} />
          </div>
          {/* Desktop rows explain themselves (name, bar, count); the chips need the legend. */}
          <div className="lg:hidden">
            <StatusLegend statuses={home.setStatuses} sets={setsForScript(script)} />
          </div>
        </section>
      </div>

      {options && (
        <Sheet title="Practice options" onClose={() => setOptions(false)}>
          <PracticeOptions
            script={script}
            settings={home.settings}
            onModesChange={(m) => void savePracticeModes(m)}
            onStartSets={(sets) => navigate(sessionHash('practice', sets))}
          />
        </Sheet>
      )}
    </>
  );
}

/** Desktop: the active script's last 7 days and characters learned (a preview of Stats). */
function Week({ home }: { home: HomeState }) {
  const total = home.week.reduce((sum, d) => sum + d.reviews, 0);
  const correct = home.week.reduce((sum, d) => sum + d.correct, 0);
  const today = home.week.at(-1)?.reviews ?? 0;
  const max = Math.max(1, ...home.week.map((d) => d.reviews));
  const { learned, mastered, total: chars } = home.charCounts;
  return (
    <section className="hidden flex-col gap-5 rounded-3xl bg-white p-5 ring-1 ring-stone-200 lg:flex dark:bg-stone-800/60 dark:ring-stone-700">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">This week</h2>
      <dl className="grid grid-cols-4 gap-4">
        <Figure label="Today" value={String(today)} detail="reviews" />
        <Figure label="7 days" value={String(total)} detail="reviews" />
        <Figure label="Accuracy" value={total > 0 ? `${Math.round((correct / total) * 100)}%` : '–'} detail="last 7 days" />
        <Figure label="Learned" value={`${learned}/${chars}`} detail={`${mastered} mastered`} />
      </dl>
      <div className="flex items-end gap-2" aria-label={`Reviews per day: ${home.week.map((d) => d.reviews).join(', ')}`}>
        {home.week.map((d, i) => (
          <div key={d.day.getTime()} className="flex flex-1 flex-col items-center gap-1.5">
            <div className="flex h-16 w-full items-end">
              <div
                className={`w-full rounded-t-md ${i === home.week.length - 1 ? 'bg-accent-600' : 'bg-accent-400/60 dark:bg-accent-500/50'}`}
                style={{ height: `${Math.max(d.reviews > 0 ? 6 : 2, (d.reviews / max) * 100)}%` }}
                title={`${d.reviews} reviews, ${d.correct} correct`}
              />
            </div>
            <span className="text-xs text-stone-500 dark:text-stone-400">
              {d.day.toLocaleDateString(undefined, { weekday: 'short' })}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

function Figure({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-stone-500 dark:text-stone-400">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
      <dd className="text-xs text-stone-500 dark:text-stone-400">{detail}</dd>
    </div>
  );
}

/** A secondary activity; Practice also has an options button. */
function Tile({
  title,
  detail,
  onClick,
  disabled,
  onOptions,
}: {
  title: string;
  detail: string;
  onClick: () => void;
  disabled?: boolean;
  onOptions?: () => void;
}) {
  return (
    <div className="relative">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className="flex h-full min-h-18 w-full flex-col items-start justify-between gap-2 rounded-2xl bg-white p-3 text-left ring-1 ring-stone-200 transition-colors hover:ring-accent-400 disabled:cursor-not-allowed disabled:hover:ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700 dark:disabled:hover:ring-stone-700"
      >
        <span className={`font-semibold ${disabled ? 'text-stone-400 dark:text-stone-500' : ''}`}>{title}</span>
        <span className="font-kana text-xs text-stone-500 dark:text-stone-400">{detail}</span>
      </button>
      {onOptions && (
        <button
          type="button"
          onClick={onOptions}
          aria-label={`${title} options`}
          className="absolute top-1.5 right-1.5 flex size-9 items-center justify-center rounded-full text-stone-500 hover:bg-stone-200/70 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-stone-700 dark:hover:text-stone-100"
        >
          <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round">
            <path d="M4 7h10m4 0h2M4 17h4m4 0h8" />
            <circle cx="16" cy="7" r="2" />
            <circle cx="10" cy="17" r="2" />
          </svg>
        </button>
      )}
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

/** Shown while a test is due: a nudge, not a gate. */
function TestFirst({ children }: { children: ReactNode }) {
  return (
    <p className="border-l-2 border-accent-400 pl-3 text-sm text-stone-600 dark:border-accent-500 dark:text-stone-300">{children}</p>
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

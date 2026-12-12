import { type ReactNode, useEffect, useState } from 'react';
import { getKana } from '../../data/kana.ts';
import { setsForScript } from '../../data/sets.ts';
import { db } from '../../db/instance.ts';
import { saveSettings } from '../../db/repo.ts';
import type { LearnAdvice } from '../../engine/session.ts';
import type { KanaSet, Mode, Script } from '../../types.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { ChartSheet } from '../components/ChartSheet.tsx';
import { PracticeOptions, QuestionTypes, SetPicker } from '../components/PracticeOptions.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { SetList, SetStrip, StatusLegend } from '../components/SetStrip.tsx';
import { ENABLED_MODES } from '../config.ts';
import { formatNextTest } from '../format.ts';
import { QUESTION_TYPES, SCRIPT_NAMES } from '../labels.ts';
import { loadPracticeSets, practiceSetsLabel, savePracticeSets } from '../practiceSets.ts';
import { lastReadingHash } from '../reading.ts';
import { navigate, sessionHash } from '../router.ts';
import { type HomeState, loadHomeState } from '../state/appState.ts';

/** Re-check at least this often so "next test" stays current. */
const REFRESH_MS = 60 * 60 * 1000;

const setChars = (set: KanaSet) => set.kanaIds.map((id) => getKana(id).char).join(' ');

/**
 * Study (§7.1): one main action for today (the test when one is due, else the
 * next set to learn, else practice), the other activities as tiles, and the
 * course at a glance.
 */
export function HomeScreen({ chart = false }: { chart?: boolean } = {}) {
  const [home, setHome] = useState<HomeState | null>(null);
  const [version, setVersion] = useState(0);
  /** Phones: question types and which kana together; desktops: which kana only (the types are on the card). */
  const [options, setOptions] = useState<'all' | 'kana' | null>(null);
  /** The sets Practice is kept to, per script; none means every learned kana. */
  const [practiceSets, setPracticeSets] = useState<Record<Script, string[]>>(() => ({ hiragana: loadPracticeSets('hiragana'), katakana: loadPracticeSets('katakana') }));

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
  const picked = practiceSets[script];
  const startPractice = () => navigate(sessionHash('practice', picked));
  // Chosen sets can be practised before anything is learned.
  const canPractise = home.hasLearned || picked.length > 0;
  const pickSets = (ids: string[]) => {
    savePracticeSets(script, ids);
    setPracticeSets({ ...practiceSets, [script]: ids });
  };
  const today: 'test' | 'learn' | 'practice' = testDue ? 'test' : learnSet ? 'learn' : 'practice';
  // The daily cap is used up while cards are still due: they wait for tomorrow, not "now".
  const capReached = !testDue && home.heldBackCount > 0;
  const nextTest = capReached ? 'tomorrow' : home.nextDueAt ? formatNextTest(home.nextDueAt, new Date()) : null;
  const capNote = `Today’s limit of ${home.settings.maxReviewsPerDay} reviews is reached; ${home.heldBackCount} more wait for tomorrow.`;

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
      <EnterShortcut action={options !== null || chart ? null : today === 'test' ? startTest : today === 'learn' ? startLearn : canPractise ? startPractice : null} />

      <div className="flex flex-col gap-3 sm:gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start lg:gap-10">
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
                <TestFirst>Best done before learning or practice, so reviews don’t pile up.</TestFirst>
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
                {home.katakanaNotice && (
                  <TestFirst>
                    Katakana is easier once the basic hiragana are solid. Start whenever you like; you can switch back and forth any time.
                  </TestFirst>
                )}
                <Button onClick={startLearn} className="w-full">
                  Learn {learnSet.name} <KeyHint>Enter</KeyHint>
                </Button>
                {!home.hasLearned && (
                  <button
                    type="button"
                    onClick={() => navigate('#/placement')}
                    className="self-center text-sm text-stone-500 underline underline-offset-4 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
                  >
                    Already know some {SCRIPT_NAMES[script].english.toLowerCase()}? Skip ahead
                  </button>
                )}
              </>
            )}
            {today === 'practice' && (
              <>
                <div>
                  <h2 className="text-2xl font-semibold">All caught up</h2>
                  <p className="text-sm text-stone-500 dark:text-stone-400">
                    {capReached ? `${capNote} ` : nextTest ? `Next test ${nextTest}. ` : ''}A practice round keeps things fresh.
                  </p>
                </div>
                <Button onClick={startPractice} className="w-full" disabled={!canPractise}>
                  Practice <KeyHint>Enter</KeyHint>
                </Button>
              </>
            )}
          </section>

          {/* Phones: four tiles, two to a row. The drills that aren't about kana are on the Language tab. */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
            {today === 'test' ? (
              <Tile
                title="Learn"
                detail={learnSet ? learnSet.name : 'All started'}
                description="A quick check, then the new characters."
                extra={learnSet && <KanaRow text={setChars(learnSet)} />}
                action={learnSet ? `Learn ${learnSet.name}` : 'Nothing to learn'}
                onClick={startLearn}
                disabled={!learnSet}
              />
            ) : (
              <Tile
                title="Test"
                detail={nextTest ? `Next ${nextTest}` : 'Nothing yet'}
                description={capReached ? `${capNote} You can raise it in Settings.` : 'Opens by itself when cards are due.'}
                action={nextTest ? `Next test ${nextTest}` : 'Start test'}
                onClick={startTest}
                disabled
              />
            )}
            <Tile
              title="Practice"
              // Desktops show the question types as toggles and which kana in the corner; phones get one line.
              detail=""
              shortDetail={picked.length > 0 ? practiceSetsLabel(picked) : practiceDetail}
              description="Weakest first. Doesn’t change your schedule."
              extra={<QuestionTypes script={script} settings={home.settings} onChange={(m) => void savePracticeModes(m)} />}
              action="Start practice"
              onClick={startPractice}
              disabled={!canPractise}
              onOptions={() => setOptions('all')}
              corner={
                <Button
                  variant="ghost"
                  onClick={() => setOptions('kana')}
                  aria-label={`Kana to practise: ${practiceSetsLabel(picked).toLowerCase()}. Change`}
                  className="-my-2 -mr-3 ml-auto min-h-10! gap-1! px-3 text-sm whitespace-nowrap text-accent-700! dark:text-accent-400!"
                >
                  {practiceSetsLabel(picked)}
                  <svg viewBox="0 0 24 24" aria-hidden className="size-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </Button>
              }
            />
            <Tile
              title="Reading"
              detail={
                home.wordCount === 0
                  ? 'After a set'
                  : home.sentenceCount > 0
                    ? `${home.wordCount} words · ${home.sentenceCount} sentences`
                    : `${home.wordCount} words`
              }
              shortDetail={home.wordCount > 0 ? `${home.wordCount} words` : 'After a set'}
              description={
                home.wordCount === 0
                  ? 'Unlocks after your first set.'
                  : home.sentenceCount > 0
                    ? 'Words and sentences from characters you know, spoken aloud.'
                    : 'Real words from characters you know. Sentences follow as you learn more.'
              }
              action="Practice words"
              onClick={() => navigate(lastReadingHash())}
              onAction={() => navigate('#/words')}
              disabled={home.wordCount === 0}
              secondary={{ label: 'Read sentences', onClick: () => navigate('#/sentences'), disabled: home.sentenceCount === 0 }}
            />
            <Tile
              title="Game"
              detail={home.bestGameScore !== null ? `Best ${home.bestGameScore}` : 'Falling kana'}
              description="Type the kana before they land. Words join as it speeds up."
              action="Play"
              onClick={() => navigate('#/game')}
              disabled={!home.hasLearned}
            />
          </div>
        </div>

        <section className="flex flex-col gap-2.5 sm:mt-1 lg:mt-0 lg:rounded-3xl lg:bg-white lg:p-5 lg:ring-1 lg:ring-stone-200 lg:dark:bg-stone-800/60 lg:dark:ring-stone-700">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold whitespace-nowrap uppercase tracking-wider text-stone-500 dark:text-stone-400">
              {SCRIPT_NAMES[script].english} progress
            </h2>
            {/* The whole chart in a sheet, each character opening its page; it was a card on a Stats tab. */}
            <a
              href="#/characters"
              className="-my-2 -mr-2 flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-accent-700 hover:bg-accent-100/60 dark:text-accent-400 dark:hover:bg-accent-900/40"
            >
              <svg viewBox="0 0 24 24" aria-hidden className="size-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                <rect x="4" y="4" width="6" height="6" rx="1.5" />
                <rect x="14" y="4" width="6" height="6" rx="1.5" />
                <rect x="4" y="14" width="6" height="6" rx="1.5" />
                <rect x="14" y="14" width="6" height="6" rx="1.5" />
              </svg>
              Chart
            </a>
          </div>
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

      {chart && <ChartSheet script={script} onClose={() => navigate('#/')} />}

      {options && (
        <Sheet title={options === 'all' ? 'Practice options' : 'Which kana'} onClose={() => setOptions(null)}>
          {options === 'all' ? (
            <PracticeOptions script={script} settings={home.settings} onModesChange={(m) => void savePracticeModes(m)} picked={picked} onSetsChange={pickSets} />
          ) : (
            <SetPicker script={script} picked={picked} onChange={pickSets} />
          )}
          <Button onClick={() => setOptions(null)} className="w-full">
            Done
          </Button>
        </Sheet>
      )}
    </>
  );
}

interface TileAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}

/**
 * A secondary activity. Phones: a compact tile (two or three across) that starts it
 * when tapped. Desktops: a card with a description and its own buttons.
 * Practice also has options (question types, which kana).
 */
function Tile({
  title,
  detail,
  shortDetail = detail,
  description,
  extra,
  action,
  onClick,
  onAction = onClick,
  disabled,
  onOptions,
  corner,
  secondary,
}: {
  title: string;
  detail: string;
  /** Phones: a shorter detail for the small tile. */
  shortDetail?: string;
  description: string;
  extra?: ReactNode;
  /** The desktop button's label. */
  action: string;
  /** Phones: tapping the tile. */
  onClick: () => void;
  /** Desktops: the main button (default: as tapping the tile). */
  onAction?: () => void;
  disabled?: boolean;
  /** Phones: an options icon on the tile. */
  onOptions?: () => void;
  /** Desktops: something in the card's top right corner (Practice: which kana). */
  corner?: ReactNode;
  /** Desktops: further buttons next to the main one. */
  secondary?: TileAction | TileAction[];
}) {
  return (
    <>
      <div className="relative lg:hidden">
        <button
          type="button"
          onClick={onClick}
          disabled={disabled}
          className="flex h-full min-h-18 w-full flex-col items-start justify-between gap-2 rounded-2xl bg-white p-3 text-left ring-1 ring-stone-200 transition-colors hover:ring-accent-400 disabled:cursor-not-allowed disabled:hover:ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700 dark:disabled:hover:ring-stone-700"
        >
          <span className={`font-semibold ${disabled ? 'text-stone-400 dark:text-stone-500' : ''}`}>{title}</span>
          <span className="font-kana text-xs text-stone-500 dark:text-stone-400">{shortDetail}</span>
        </button>
        {onOptions && (
          <button
            type="button"
            onClick={onOptions}
            aria-label={`${title} options`}
            className="absolute top-1.5 right-1.5 flex size-9 items-center justify-center rounded-full text-stone-500 hover:bg-stone-200/70 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-stone-700 dark:hover:text-stone-100"
          >
            <OptionsIcon />
          </button>
        )}
      </div>

      <section className="hidden flex-col gap-1.5 rounded-3xl bg-white px-5 py-4 ring-1 ring-stone-200 lg:flex dark:bg-stone-800/60 dark:ring-stone-700">
        <div className="flex items-baseline gap-3">
          <h3 className={`text-lg font-semibold ${disabled ? 'text-stone-400 dark:text-stone-500' : ''}`}>{title}</h3>
          <span className="font-kana text-sm text-stone-500 dark:text-stone-400">{detail}</span>
          {corner}
        </div>
        <p className="text-sm text-stone-600 dark:text-stone-300">{description}</p>
        {extra}
        <div className="mt-2 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={onAction} disabled={disabled} className="min-h-10! flex-1 px-4 text-sm">
            {action}
          </Button>
          {(Array.isArray(secondary) ? secondary : secondary ? [secondary] : []).map((s) => (
            <Button key={s.label} variant="secondary" onClick={s.onClick} disabled={s.disabled} className="min-h-10! flex-1 px-4 text-sm">
              {s.label}
            </Button>
          ))}
        </div>
      </section>
    </>
  );
}

function OptionsIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round">
      <path d="M4 7h10m4 0h2M4 17h4m4 0h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </svg>
  );
}

function KanaRow({ text }: { text: string }) {
  return (
    <span className="font-kana text-2xl tracking-wide" lang="ja">
      {text}
    </span>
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

/** One calm line of advice (a test is due; katakana before the hiragana are solid): a nudge, not a gate. */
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

import { type ReactNode, useEffect, useState, useSyncExternalStore } from 'react';
import { db } from '../../db/instance.ts';
import { requestPersistentStorage } from '../../db/persist.ts';
import { getKana } from '../../data/kana.ts';
import { PLACEMENT } from '../../engine/config.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { CheckStep } from '../components/CheckStep.tsx';
import { Segmented } from '../components/Controls.tsx';
import { ProgressBar } from '../components/ProgressBar.tsx';
import { useStepKeys } from '../keys.ts';
import { SCRIPT_NAMES } from '../labels.ts';
import { navigate } from '../router.ts';
import { applyScript } from '../theme.ts';
import type { Script } from '../../types.ts';
import { PlacementController, type PlacementSet, type PlacementStatus, type PlacementView } from '../state/PlacementController.ts';

type Pick = Extract<PlacementView, { status: 'pick' }>;
type Done = Extract<PlacementView, { status: 'done' }>;

/**
 * "Kana I already know": choose a script and sets of it, type the romaji of
 * each of their characters once, and what was typed right skips Learn.
 */
export function PlacementScreen({ from }: { from: 'home' | 'settings' }) {
  const [controller, setController] = useState<PlacementController | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    PlacementController.start(db).then(
      (c) => !cancelled && setController(c),
      (e: unknown) => {
        console.error(e);
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const back = from === 'settings' ? '#/settings' : '#/';
  if (!controller) {
    return (
      <Shell onExit={() => navigate(back)}>
        <p className="m-auto text-stone-500 dark:text-stone-400">{failed ? 'Could not load your progress.' : 'Loading…'}</p>
      </Shell>
    );
  }
  return <Placement controller={controller} back={back} />;
}

function Placement({ controller, back }: { controller: PlacementController; back: string }) {
  const view = useSyncExternalStore(controller.subscribe, controller.getView);
  // The accent colour follows the script being checked (the tabs set it back to the active one).
  useEffect(() => applyScript(view.script), [view.script]);
  const stored = view.status === 'done' && view.saved && view.known > 0;

  // Once there's progress to lose, ask the browser to keep the data (as after a Learn session).
  useEffect(() => {
    if (stored) requestPersistentStorage().catch(console.error);
  }, [stored]);

  // Before the result nothing is stored, so closing just leaves; afterwards the Kana tab shows what changed.
  const exit = () => void controller.flush().then(() => navigate(view.status === 'done' ? '#/' : back));
  return (
    <Shell onExit={exit} progress={view.status === 'check' ? { value: view.position - 1, max: view.total } : undefined}>
      {view.status === 'pick' && (
        <PickStep
          // Keyed per script: the chosen sets belong to one script.
          key={view.script}
          view={view}
          onScript={(script) => controller.chooseScript(script)}
          onStart={(setIds) => controller.begin(setIds)}
        />
      )}
      {view.status === 'check' && (
        <Check
          // Keyed per character, so the field and the timer start afresh.
          key={view.kana.id}
          view={view}
          controller={controller}
        />
      )}
      {view.status === 'done' && <Result view={view} onDone={exit} />}
    </Shell>
  );
}

function Shell({ children, onExit, progress }: { children: ReactNode; onExit: () => void; progress?: { value: number; max: number } }) {
  return (
    <main className="mx-auto flex min-h-safe w-full max-w-lg flex-col px-4 pt-3 pb-6">
      <header className="mb-2 flex items-center gap-3">
        <button
          type="button"
          onClick={onExit}
          aria-label="Close"
          className="-ml-2 flex size-11 items-center justify-center rounded-full text-2xl text-stone-500 hover:bg-stone-200/60 dark:text-stone-400 dark:hover:bg-stone-800"
        >
          ×
        </button>
        <div className="flex flex-1 flex-col gap-1">
          <h1 className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">Kana I already know</h1>
          {progress && <ProgressBar value={progress.value} max={progress.max} />}
        </div>
      </header>
      {children}
    </main>
  );
}

// ---- Which sets ----

const CHIP = 'min-h-10 rounded-xl px-1 text-[13px] whitespace-nowrap ring-1 transition-colors disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm';
const CHIP_ON = 'bg-accent-700 text-white ring-accent-700';
const CHIP_OFF = 'bg-white text-stone-700 ring-stone-300 enabled:hover:ring-stone-400 dark:bg-stone-800 dark:text-stone-200 dark:ring-stone-600';

const SCRIPTS: { value: Script; label: string }[] = [
  { value: 'hiragana', label: 'Hiragana' },
  { value: 'katakana', label: 'Katakana' },
];

function PickStep({ view, onScript, onStart }: { view: Pick; onScript: (script: Script) => void; onStart: (setIds: string[]) => void }) {
  const [picked, setPicked] = useState<readonly string[]>([]);
  const open = view.sets.filter((s) => s.left > 0);
  const name = SCRIPT_NAMES[view.script].english.toLowerCase();
  const count = open.filter((s) => picked.includes(s.set.id)).reduce((sum, s) => sum + s.left, 0);
  const minutes = Math.max(1, Math.round((count * PLACEMENT.secondsPerCharacter) / 60));
  const ids = (sets: readonly PlacementSet[]) => sets.map((s) => s.set.id);
  const basic = ids(open.filter((s) => s.set.kind === 'base'));
  const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id) => b.includes(id));
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  const start = () => count > 0 && onStart([...picked]);
  useStepKeys((key) => key === 'Enter' && start());

  const shortcut = (label: string, setIds: string[]) => (
    <button
      type="button"
      aria-pressed={setIds.length > 0 && same(picked, setIds)}
      disabled={setIds.length === 0}
      onClick={() => setPicked(same(picked, setIds) ? [] : setIds)}
      className={`${CHIP} ${setIds.length > 0 && same(picked, setIds) ? CHIP_ON : CHIP_OFF}`}
    >
      {label}
    </button>
  );

  return (
    <div className="flex flex-1 flex-col gap-4 pt-1">
      <Segmented label="Script" value={view.script} options={SCRIPTS} onChange={onScript} />
      <div>
        <h2 className="text-2xl font-semibold">Which {name} do you already know?</h2>
        <p className="mt-1.5 text-sm text-stone-600 dark:text-stone-300">
          Choose the rows, then type the romaji of each character once. What you type right skips Learn and comes up in your tests over the next days. The
          rest stays for Learn.
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-2">
          {shortcut('The basic rows', basic)}
          {shortcut(`All ${name}`, ids(open))}
        </div>
        <div className="grid grid-cols-3 gap-2" role="group" aria-label={`${SCRIPT_NAMES[view.script].english} sets`}>
          {view.sets.map(({ set, left }) => {
            const on = picked.includes(set.id);
            const partly = left > 0 && left < set.kanaIds.length;
            return (
              <button
                key={set.id}
                type="button"
                aria-pressed={on}
                disabled={left === 0}
                onClick={() => toggle(set.id)}
                title={left === 0 ? 'Already started' : partly ? `${left} left` : set.kanaIds.map((id) => getKana(id).char).join(' ')}
                className={`${CHIP} ${on ? CHIP_ON : CHIP_OFF}`}
              >
                <span className="font-kana" lang="ja">
                  {getKana(set.kanaIds[0]!).char}
                </span>{' '}
                {set.name}
                {left === 0 ? ' ✓' : partly ? <span className="hidden opacity-70 sm:inline"> · {left} left</span> : null}
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-auto flex flex-col gap-2">
        <p className="text-center text-sm text-stone-500 dark:text-stone-400">
          {open.length === 0
            ? `Every ${name} character has been started.`
            : count === 0
              ? 'Nothing chosen yet.'
              : `${count} characters · about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`}
        </p>
        <Button onClick={start} disabled={count === 0}>
          Start the check <KeyHint>Enter</KeyHint>
        </Button>
      </div>
    </div>
  );
}

// ---- The check ----

function Check({ view, controller }: { view: Extract<PlacementView, { status: 'check' }>; controller: PlacementController }) {
  const [shownAt] = useState(() => performance.now());
  const elapsed = () => Math.round(performance.now() - shownAt);
  return (
    <CheckStep
      step={{ kind: 'check', pass: 'type', kana: view.kana, position: view.position, total: view.total }}
      title="Type the romaji"
      subtitle="No feedback until the end"
      skipLabel="Stop here and keep what I typed right"
      onType={(answer) => controller.submit(answer, elapsed())}
      onPick={() => {}}
      onDontKnow={() => controller.dontKnow()}
      onSkip={() => controller.stop()}
    />
  );
}

// ---- The result ----

const TILE: Record<PlacementStatus, string> = {
  known: 'bg-emerald-100 text-emerald-950 ring-1 ring-emerald-300 dark:bg-emerald-900/50 dark:text-emerald-50 dark:ring-emerald-700',
  left: 'border border-dashed border-stone-400 text-stone-500 dark:border-stone-500 dark:text-stone-400',
  earlier: 'text-stone-400 dark:text-stone-500',
};
const STATUS_LABEL: Record<PlacementStatus, string> = { known: 'known', left: 'left for Learn', earlier: 'started before' };

function Result({ view, onDone }: { view: Done; onDone: () => void }) {
  const { known, asked, days, nextSet, wordCount, sentenceCount } = view;
  const left = asked - known;
  const name = SCRIPT_NAMES[view.script].english.toLowerCase();
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  useStepKeys((key) => key === 'Enter' && view.saved && onDone());

  return (
    <div className="flex flex-1 flex-col gap-5 pt-1">
      <div className="text-center">
        <p className="text-5xl font-semibold tabular-nums">
          {known}
          <span className="text-2xl font-normal text-stone-400 dark:text-stone-500"> of {asked}</span>
        </p>
        <p className="mt-1 text-stone-600 dark:text-stone-300">{known === 0 ? 'typed right' : 'already known'}</p>
      </div>

      <ul className="flex flex-col gap-2">
        {view.sets.map(({ set, entries }) => (
          <li key={set.id} className="flex items-center gap-3">
            <span className="w-20 shrink-0 text-sm text-stone-500 dark:text-stone-400">{set.name}</span>
            <span className="flex flex-wrap gap-1.5">
              {entries.map(({ kana, status }) => (
                <span
                  key={kana.id}
                  title={STATUS_LABEL[status]}
                  aria-label={`${kana.char}, ${STATUS_LABEL[status]}`}
                  className={`flex h-9 min-w-9 items-center justify-center rounded-lg px-1 font-kana text-lg ${TILE[status]}`}
                  lang="ja"
                >
                  {kana.char}
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>
      {known > 0 && left > 0 && (
        <p className="flex items-center justify-center gap-4 text-xs text-stone-500 dark:text-stone-400">
          <span className="flex items-center gap-1.5">
            <span className={`size-3 rounded ${TILE.known}`} aria-hidden /> Known
          </span>
          <span className="flex items-center gap-1.5">
            <span className={`size-3 rounded ${TILE.left}`} aria-hidden /> Left for Learn
          </span>
        </p>
      )}

      <div className="flex flex-col gap-2 text-sm text-stone-600 dark:text-stone-300">
        {known > 0 ? (
          <>
            <p>
              {known === 1 ? 'This character skips' : `These ${known} characters skip`} Learn. {known === 1 ? 'Its' : 'Their'} first tests start tomorrow
              {days > 1 ? `, spread over ${days} days` : ''}, in the other question types: romaji to kana, typing and listening.
            </p>
            {wordCount > 0 && (
              <p>
                You can now read {plural(wordCount, 'word', 'words')}
                {sentenceCount > 0 ? ` and ${plural(sentenceCount, 'sentence', 'sentences')}` : ''}.
              </p>
            )}
            <p>
              {left > 0 && nextSet
                ? `${plural(left, 'character is', 'characters are')} left for Learn, starting with ${nextSet.name}.`
                : nextSet
                  ? `Learn goes on with ${nextSet.name}.`
                  : `Every ${name} set is started now.`}
            </p>
          </>
        ) : (
          <p>Nothing changed. {nextSet ? `Learn starts with ${nextSet.name}.` : ''}</p>
        )}
      </div>

      {view.error && <p className="rounded-lg bg-red-100 p-3 text-sm text-red-900 dark:bg-red-900/40 dark:text-red-100">{view.error}</p>}
      <Button onClick={onDone} disabled={!view.saved && !view.error} className="mt-auto">
        {view.saved || view.error ? 'Done' : 'Saving…'} <KeyHint>Enter</KeyHint>
      </Button>
    </div>
  );
}

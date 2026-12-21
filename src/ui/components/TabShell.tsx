import { type ReactNode, useEffect, useState } from 'react';
import { db } from '../../db/instance.ts';
import { getSettings, getVocabCards, saveSettings } from '../../db/repo.ts';
import { dueCount, vocabStateFrom } from '../../engine/vocab.ts';
import type { Script } from '../../types.ts';
import { ENABLED_MODES } from '../config.ts';
import { applyUpdate, useUpdateReady } from '../appUpdate.ts';
import { SCRIPT_NAMES } from '../labels.ts';
import { ShellContext } from '../shell.ts';
import { type ScriptState, loadScriptState } from '../state/appState.ts';
import { SYNC_CHANGED_EVENT, SYNC_INTERVAL_MS, retryDelay, syncSoon, useSyncStatus } from '../sync.ts';
import { applyScript, applyTheme } from '../theme.ts';

export type Tab = 'study' | 'vocabulary' | 'grammar' | 'settings';

const TABS: { tab: Tab; label: string; href: string; icon: ReactNode }[] = [
  {
    tab: 'study',
    // Called Study until the vocabulary and language tabs made that name too wide.
    label: 'Kana',
    href: '#/',
    icon: <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5v-13ZM13 4h5.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H13V4Z" />,
  },
  {
    tab: 'vocabulary',
    label: 'Vocabulary',
    href: '#/vocabulary',
    icon: <path d="M6 4h9a3 3 0 0 1 3 3v13H9a3 3 0 0 1-3-3V4Zm0 13a3 3 0 0 1 3-3h9M10 8h4" />,
  },
  {
    // Language until the grammar course became the main part of it (the number drills are there too).
    tab: 'grammar',
    label: 'Grammar',
    href: '#/grammar',
    icon: <path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7l-4 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm3.5 4.5h7m-7 3h4" />,
  },
  {
    tab: 'settings',
    label: 'Settings',
    href: '#/settings',
    icon: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6l1.4 1.4m10 10 1.4 1.4M5.6 18.4 7 17m10-10 1.4-1.4" />
      </>
    ),
  },
];

/**
 * The frame of the main screens: the title on top, and the tabs (a bottom bar
 * on phones, under the header on wider screens). The script toggle is shown
 * only on the Kana tab, the one it changes (the others are the same in both
 * scripts): in the header on phones and tablets, above the content on
 * desktops. It sat in the header of every tab at first, where on Vocabulary,
 * Grammar and Settings it seemed to do nothing. Switching script
 * remounts the content so the tab loads the new course.
 *
 * App renders one frame for all tabs, so it stays mounted while the tab
 * changes: only the content is replaced. Each tab had its own frame at first,
 * and the header lost its toggle for a moment on every switch, which moved
 * everything below it.
 */
export function TabShell({ tab, children }: { tab: Tab; children: ReactNode }) {
  const [state, setState] = useState<ScriptState | null>(null);
  const [version, setVersion] = useState(0);
  const [headerVersion, setHeaderVersion] = useState(0);
  // Words due for their test: a dot on the Vocabulary tab, since that test is out of sight from the other tabs.
  const [wordsDue, setWordsDue] = useState(false);
  const scripted = tab === 'study';

  // The active script: read when the frame appears, and again after it or the settings changed.
  useEffect(() => {
    let cancelled = false;
    loadScriptState(db, new Date(), ENABLED_MODES).then((s) => {
      if (cancelled) return;
      applyScript(s.script);
      setState(s);
    }, console.error);
    return () => {
      cancelled = true;
    };
  }, [version, headerVersion]);

  // The dot: also checked again on every tab switch, since words come due as time passes.
  useEffect(() => {
    let cancelled = false;
    getVocabCards(db).then((cards) => !cancelled && setWordsDue(dueCount(vocabStateFrom(cards), new Date()) > 0), console.error);
    return () => {
      cancelled = true;
    };
  }, [version, headerVersion, tab]);

  // Sync (when on): as soon as the frame appears (at launch, and back from a
  // session, so what was practised goes up), when the app comes into view or
  // goes out of it, when the connection comes back, on a tab switch and every
  // few minutes; never in a session, which is outside this frame. A run that
  // brought changes reloads the tab, and the theme may have changed.
  useEffect(() => syncSoon('now'), []);
  useEffect(() => syncSoon(), [tab]);
  useEffect(() => {
    const onVisibility = () => syncSoon('now');
    const onOnline = () => syncSoon('now');
    const onTimer = () => document.visibilityState === 'visible' && syncSoon();
    const onChanged = () => {
      setVersion((v) => v + 1);
      getSettings(db).then((s) => applyTheme(s.theme), console.error);
    };
    const timer = window.setInterval(onTimer, SYNC_INTERVAL_MS);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    window.addEventListener(SYNC_CHANGED_EVENT, onChanged);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.removeEventListener(SYNC_CHANGED_EVENT, onChanged);
    };
  }, []);
  // A new version of the app is applied here, where nothing is in progress; not while a text field has the focus.
  const updateReady = useUpdateReady();
  useEffect(() => {
    if (!updateReady) return;
    const typing = () => document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement;
    const tryNow = () => !typing() && applyUpdate();
    tryNow();
    document.addEventListener('visibilitychange', tryNow);
    document.addEventListener('focusout', tryNow);
    return () => {
      document.removeEventListener('visibilitychange', tryNow);
      document.removeEventListener('focusout', tryNow);
    };
  }, [updateReady]);
  // A run that failed (no connection at launch, say) is tried again shortly, not only by the timer.
  const sync = useSyncStatus();
  useEffect(() => {
    const delay = sync.error && !sync.syncing ? retryDelay() : null;
    if (delay === null) return;
    const timer = window.setTimeout(() => syncSoon('now'), delay);
    return () => window.clearTimeout(timer);
  }, [sync.error, sync.syncing]);

  // Katakana is never locked; the Kana tab advises on its first set while the basic hiragana aren't solid.
  const switchTo = async (target: Script) => {
    if (!state || target === state.script) return;
    // The look switches together with the content, once the new mode has loaded.
    await saveSettings(db, { activeScript: target }, new Date());
    setVersion((v) => v + 1);
  };

  // Phones: header on top, tabs as a bottom bar. Tablets: tabs under the header.
  // Desktops (lg): a sidebar with the title and tabs, and wide content under the toggle.
  return (
    <div className="mx-auto flex min-h-safe w-full max-w-lg flex-col px-4 pt-3 pb-15 sm:max-w-2xl sm:pb-8 lg:grid lg:max-w-6xl lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-10 lg:px-8 lg:pt-8">
      <aside className="lg:sticky lg:top-8 lg:flex lg:flex-col lg:gap-6 lg:self-start">
        {/* As tall as the toggle on every tab, so the content doesn't move when the toggle comes and goes. */}
        <header className="flex min-h-12 items-center justify-between gap-3 lg:min-h-0">
          <h1 className="text-xl font-semibold">Kana Trainer</h1>
          {scripted && (
            <div className="lg:hidden">
              <ScriptToggle script={state?.script ?? null} onSelect={(s) => void switchTo(s)} />
            </div>
          )}
        </header>

        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-10 border-t border-stone-200 bg-stone-50/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:static sm:mt-4 sm:border-0 sm:bg-transparent sm:pb-0 lg:mt-0 dark:border-stone-800 dark:bg-stone-900/95 sm:dark:bg-transparent"
        >
          <ul className="mx-auto flex max-w-lg sm:max-w-none sm:gap-1 sm:rounded-xl sm:bg-stone-200/70 sm:p-1 lg:flex-col lg:bg-transparent lg:p-0 sm:dark:bg-stone-800 lg:dark:bg-transparent">
            {TABS.map((t) => {
              const active = t.tab === tab;
              return (
                <li key={t.tab} className="flex-1">
                  <a
                    href={t.href}
                    aria-current={active ? 'page' : undefined}
                    className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors sm:min-h-10 sm:flex-row sm:gap-2 sm:rounded-lg sm:text-sm lg:min-h-11 lg:justify-start lg:px-3 lg:text-base ${
                      active
                        ? 'text-accent-700 sm:bg-white sm:shadow-sm dark:text-accent-400 sm:dark:bg-stone-700 lg:bg-stone-200/70 lg:shadow-none lg:dark:bg-stone-800'
                        : 'text-stone-500 hover:text-stone-800 lg:hover:bg-stone-200/50 dark:text-stone-400 dark:hover:text-stone-100 lg:dark:hover:bg-stone-800/60'
                    }`}
                  >
                    <span className="relative">
                      <svg viewBox="0 0 24 24" aria-hidden className="size-6 sm:size-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                        {t.icon}
                      </svg>
                      {t.tab === 'vocabulary' && wordsDue && !active && (
                        <span className="absolute -top-0.5 -right-1 size-2 rounded-full bg-accent-600 ring-2 ring-stone-50 dark:bg-accent-400 dark:ring-stone-900" aria-hidden />
                      )}
                    </span>
                    {t.label}
                    {t.tab === 'vocabulary' && wordsDue && !active && <span className="sr-only">, words due</span>}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>

      <div className="flex flex-1 flex-col">
        <main key={version} className="mt-3 flex flex-1 flex-col gap-3 sm:mt-4 sm:gap-4 lg:mt-0">
          {scripted && (
            <div className="hidden lg:flex">
              <ScriptToggle script={state?.script ?? null} onSelect={(s) => void switchTo(s)} />
            </div>
          )}
          <ShellContext.Provider value={{ reload: () => setVersion((v) => v + 1), refreshHeader: () => setHeaderVersion((v) => v + 1) }}>
            {state ? children : <p className="m-auto text-stone-500 dark:text-stone-400">Loading…</p>}
          </ShellContext.Provider>
        </main>
      </div>
    </div>
  );
}

/**
 * Which course the Kana tab (and the chart opened from it) shows. `script` is null while it isn't
 * known yet (coming back from a session): the toggle keeps its size but stays
 * out of sight and out of reach, so nothing moves when it arrives.
 */
function ScriptToggle({ script, onSelect }: { script: Script | null; onSelect: (script: Script) => void }) {
  return (
    <div
      role="radiogroup"
      aria-label="Script"
      inert={script === null}
      className={`flex rounded-xl bg-stone-200/70 p-1 dark:bg-stone-800 ${script === null ? 'invisible' : ''}`}
    >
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
            className={`min-h-10 rounded-lg px-3 text-sm transition-colors ${
              active ? 'bg-accent-700 text-white shadow-sm' : 'text-stone-600 hover:text-stone-900 dark:text-stone-300 dark:hover:text-white'
            }`}
          >
            <span className="font-kana" lang="ja">
              {SCRIPT_NAMES[s].native}
            </span>{' '}
            <span className={`hidden text-xs sm:inline ${active ? 'text-white/80' : 'text-stone-500 dark:text-stone-400'}`}>({SCRIPT_NAMES[s].english})</span>
          </button>
        );
      })}
    </div>
  );
}

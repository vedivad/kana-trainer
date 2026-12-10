import { type ReactNode, useEffect, useState } from 'react';
import { db } from '../../db/instance.ts';
import { getVocabCards, saveSettings } from '../../db/repo.ts';
import { dueCount, vocabStateFrom } from '../../engine/vocab.ts';
import type { Script } from '../../types.ts';
import { ENABLED_MODES } from '../config.ts';
import { SCRIPT_NAMES } from '../labels.ts';
import { ShellContext } from '../shell.ts';
import { type ScriptState, loadScriptState } from '../state/appState.ts';
import { applyScript } from '../theme.ts';
import { Button } from './Button.tsx';

export type Tab = 'study' | 'vocabulary' | 'language' | 'stats' | 'settings';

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
    tab: 'language',
    label: 'Language',
    href: '#/language',
    icon: <path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7l-4 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm3.5 4.5h7m-7 3h4" />,
  },
  { tab: 'stats', label: 'Stats', href: '#/stats', icon: <path d="M5 20V11m7 9V4m7 16v-6" /> },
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
 * The frame of the main screens: the title and script toggle on top, and the
 * tabs (a bottom bar on phones, under the header on wider screens). Switching
 * script remounts the content so each screen loads the new course.
 */
export function TabShell({ tab, children }: { tab: Tab; children: ReactNode }) {
  const [state, setState] = useState<ScriptState | null>(null);
  const [version, setVersion] = useState(0);
  const [headerVersion, setHeaderVersion] = useState(0);
  const [confirmKatakana, setConfirmKatakana] = useState(false);
  // Words due for their test: a dot on the Vocabulary tab, since that test is out of sight from the other tabs.
  const [wordsDue, setWordsDue] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadScriptState(db, new Date(), ENABLED_MODES).then((s) => {
      if (cancelled) return;
      applyScript(s.script);
      setState(s);
    }, console.error);
    getVocabCards(db).then((cards) => !cancelled && setWordsDue(dueCount(vocabStateFrom(cards), new Date()) > 0), console.error);
    return () => {
      cancelled = true;
    };
  }, [version, headerVersion]);

  const switchTo = async (target: Script, unlockKatakana = false) => {
    if (!state || target === state.script) return;
    if (target === 'katakana' && !state.katakanaUnlocked && !unlockKatakana) {
      setConfirmKatakana(true);
      return;
    }
    setConfirmKatakana(false);
    // The look switches together with the content, once the new mode has loaded.
    await saveSettings(db, unlockKatakana ? { activeScript: target, katakanaUnlockedManually: true } : { activeScript: target }, new Date());
    setVersion((v) => v + 1);
  };

  // Phones: header on top, tabs as a bottom bar. Tablets: tabs under the header.
  // Desktops (lg): a sidebar with the title, toggle and tabs, and wide content.
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 pt-3 pb-[calc(3.75rem+env(safe-area-inset-bottom))] sm:max-w-2xl sm:pb-8 lg:grid lg:max-w-6xl lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-10 lg:px-8 lg:pt-8">
      <aside className="lg:sticky lg:top-8 lg:flex lg:flex-col lg:gap-6 lg:self-start">
        <header className="flex items-center justify-between gap-3 lg:flex-col lg:items-start">
          <h1 className="text-xl font-semibold">Kana Trainer</h1>
          {state && <ScriptToggle script={state.script} onSelect={(s) => void switchTo(s)} />}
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

        {confirmKatakana && state && (
          <div
            role="alertdialog"
            aria-labelledby="katakana-title"
            className="mt-3 flex flex-col gap-3 rounded-2xl bg-amber-50 p-4 lg:mt-0 lg:mb-4 ring-1 ring-amber-300 dark:bg-amber-900/30 dark:ring-amber-700"
          >
            <p id="katakana-title" className="font-medium">
              Start katakana now?
            </p>
            <p className="text-sm text-stone-600 dark:text-stone-300">
              Katakana is easier once the basic hiragana are solid. You’ve mastered {state.baseHiraganaMastered} of{' '}
              {state.baseHiraganaTotal} so far. You can switch back and forth any time.
            </p>
            <div className="flex gap-3">
              <Button variant="secondary" onClick={() => setConfirmKatakana(false)} className="flex-1">
                Not yet
              </Button>
              <Button onClick={() => void switchTo('katakana', true)} className="flex-1" autoFocus>
                Start katakana
              </Button>
            </div>
          </div>
        )}

        <main key={version} className="mt-3 flex flex-1 flex-col gap-3 sm:mt-4 sm:gap-4 lg:mt-0">
          <ShellContext.Provider value={{ reload: () => setVersion((v) => v + 1), refreshHeader: () => setHeaderVersion((v) => v + 1) }}>
            {state ? children : <p className="m-auto text-stone-500 dark:text-stone-400">Loading…</p>}
          </ShellContext.Provider>
        </main>
      </div>
    </div>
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
              active ? 'bg-accent-700 text-white shadow-sm' : 'text-stone-600 hover:text-stone-900 dark:text-stone-300 dark:hover:text-white'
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

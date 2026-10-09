import { type CSSProperties, useEffect, useState } from 'react';
import { db } from '../../db/instance.ts';
import { ENABLED_MODES } from '../config.ts';
import { navigate } from '../router.ts';
import { type CharactersState, loadCharactersState } from '../state/appState.ts';
import { TabShell } from '../components/TabShell.tsx';

/** Tile background: the character's score as a share of the "learned" green; gray if not introduced. */
/**
 * Tile tint: from a pale green (just started) to full green (solid). On a dark
 * background a faint green barely shows, so dark mode starts higher.
 */
const shade = (score: number) => 15 + score * 0.85;
const shadeDark = (score: number) => 30 + score * 0.7;
const TINT =
  'bg-[color-mix(in_oklab,var(--color-emerald-600)_var(--tint),transparent)] dark:bg-[color-mix(in_oklab,var(--color-emerald-500)_var(--tint-dark),transparent)]';

function scoreStyle(score: number | null) {
  return score === null ? undefined : ({ '--tint': `${shade(score)}%`, '--tint-dark': `${shadeDark(score)}%` } as CSSProperties);
}

/** Light text once the green is strong enough to need it. */
const strongTint = (score: number) => shade(score) >= 60;

export function CharactersScreen() {
  return (
    <TabShell tab="characters">
      <Characters />
    </TabShell>
  );
}

/** Character browser (§7.4): every set of the active script, shaded by character score. */
function Characters() {
  const [state, setState] = useState<CharactersState | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadCharactersState(db, new Date(), ENABLED_MODES).then((s) => !cancelled && setState(s), console.error);
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      {!state ? (
        <p className="m-auto text-stone-500 dark:text-stone-400">Loading…</p>
      ) : (
        <>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            Tap a character to hear it, see how it’s written and practice writing it.
          </p>
          <ScoreLegend />
          <div className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:gap-x-8 lg:gap-y-6">
            {state.sets.map(({ set, entries }) => (
              <section key={set.id} className="flex flex-col gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">{set.name}</h2>
                <ul className="grid grid-cols-5 gap-2">
                  {entries.map(({ kana, score }) => (
                    <li key={kana.id}>
                      <button
                        type="button"
                        onClick={() => navigate(`#/characters/${kana.id}`)}
                        title={score === null ? 'Not learned yet' : `Score ${score}`}
                        style={scoreStyle(score)}
                        className={`flex w-full flex-col items-center rounded-xl py-2 ring-1 transition-colors hover:ring-accent-400 ${
                          score === null
                            ? 'bg-stone-100 text-stone-400 ring-stone-200 dark:bg-stone-800/60 dark:text-stone-500 dark:ring-stone-700'
                            : `${TINT} ${strongTint(score) ? 'text-white ring-emerald-700/40' : 'text-stone-900 ring-emerald-600/30 dark:text-stone-100'}`
                        }`}
                      >
                        <span className="font-kana text-2xl leading-tight" lang="ja">
                          {kana.char}
                        </span>
                        <span className="text-xs opacity-75">{kana.romaji}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}

/** The tint scale, from not learned via just started to solid. */
function ScoreLegend() {
  return (
    <div className="flex items-center gap-3 text-xs text-stone-500 dark:text-stone-400">
      <span className="flex items-center gap-1.5">
        <span className="inline-block size-3 rounded bg-stone-100 ring-1 ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700" />
        Not learned
      </span>
      <span className="flex items-center gap-1.5">
        Just started
        <span
          aria-hidden
          className="inline-block h-3 w-24 rounded bg-[linear-gradient(to_right,color-mix(in_oklab,var(--color-emerald-600)_var(--from),transparent),var(--color-emerald-600))] dark:bg-[linear-gradient(to_right,color-mix(in_oklab,var(--color-emerald-500)_var(--from-dark),transparent),var(--color-emerald-500))]"
          style={{ '--from': `${shade(0)}%`, '--from-dark': `${shadeDark(0)}%` } as CSSProperties}
        />
        Solid
      </span>
    </div>
  );
}

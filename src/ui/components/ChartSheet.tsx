import { type ReactNode, useEffect, useState } from 'react';
import { getKana } from '../../data/kana.ts';
import { db } from '../../db/instance.ts';
import type { ConfusionPair } from '../../engine/confusions.ts';
import type { Script } from '../../types.ts';
import { ScoreLegend } from './ScoreLegend.tsx';
import { Sheet } from './Sheet.tsx';
import { ENABLED_MODES } from '../config.ts';
import { SCRIPT_NAMES } from '../labels.ts';
import { scoreStyle, scoreTileClass } from '../scoreTint.ts';
import { type ChartState, loadChartState } from '../state/appState.ts';

/**
 * The whole chart of the active script (§7.4), a sheet over the Kana tab
 * opened from its progress heading (`#/characters`, so a character's page can
 * lead back to it): every character by set, tinted by how solid it is, each
 * opening its own page; under it the characters mixed up most. It was a card
 * on a Stats tab, then briefly a page of its own.
 */
export function ChartSheet({ script, onClose }: { script: Script; onClose: () => void }) {
  const [state, setState] = useState<ChartState | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadChartState(db, new Date(), ENABLED_MODES).then((s) => !cancelled && setState(s), console.error);
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Sheet title={`${SCRIPT_NAMES[script].english} chart`} onClose={onClose}>
      {state && (
        <>
          <Chart sets={state.sets} />
          <MixUps pairs={state.pairs} />
        </>
      )}
    </Sheet>
  );
}

function Card({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h3 className="font-semibold">{title}</h3>
        {note && <p className="text-sm text-stone-500 dark:text-stone-400">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function Chart({ sets }: { sets: ChartState['sets'] }) {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <p className="text-sm text-stone-500 dark:text-stone-400">How solid each character is. It fades when a character isn’t reviewed for a while. Tap one to see it written.</p>
      <ScoreLegend />
      <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-start gap-x-2 gap-y-1.5">
        {sets.map(({ set, entries }) => (
          <div key={set.id} className="contents">
            <span className="truncate pt-1.5 text-xs text-stone-500 dark:text-stone-400">{set.name}</span>
            <ul className="flex flex-wrap gap-1">
              {entries.map(({ kana, score }) => (
                <li key={kana.id}>
                  <a
                    href={`#/characters/${kana.id}`}
                    title={`${kana.char} ${kana.romaji}: ${score === null ? 'not learned yet' : `score ${score}`}`}
                    style={scoreStyle(score)}
                    className={`flex h-8 items-center justify-center rounded-lg font-kana ring-1 transition-colors hover:ring-accent-400 ${
                      kana.char.length > 1 ? 'px-1.5 text-sm' : 'w-8 text-base'
                    } ${scoreTileClass(score)}`}
                    lang="ja"
                  >
                    {kana.char}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function MixUps({ pairs }: { pairs: ConfusionPair[] }) {
  const top = Math.max(1, ...pairs.map((p) => p.count));
  return (
    <Card title="Mixed up most" note="Characters you picked for each other, in either direction.">
      {pairs.length === 0 ? (
        <p className="py-4 text-sm text-stone-500 dark:text-stone-400">No mix-ups yet.</p>
      ) : (
        <ol className="flex flex-col gap-2.5">
          {pairs.map((p) => {
            const a = getKana(p.a);
            const b = getKana(p.b);
            return (
              <li
                key={`${p.a}|${p.b}`}
                className="grid grid-cols-[5.5rem_minmax(0,1fr)_2rem] items-center gap-3"
                title={`${a.char} taken for ${b.char}: ${p.aAsB}×, ${b.char} taken for ${a.char}: ${p.bAsA}×`}
              >
                <span className="flex items-baseline gap-2">
                  <Kana char={a.char} romaji={a.romaji} />
                  <Kana char={b.char} romaji={b.romaji} />
                </span>
                <span className="h-2 rounded-full bg-stone-100 dark:bg-stone-700/60">
                  <span className="block h-full rounded-full bg-accent-500" style={{ width: `${(p.count / top) * 100}%` }} />
                </span>
                <span className="text-right text-sm font-medium tabular-nums">{p.count}×</span>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}

function Kana({ char, romaji }: { char: string; romaji: string }) {
  return (
    <span className="flex w-10 flex-col items-center leading-tight">
      <span className="font-kana text-2xl" lang="ja">
        {char}
      </span>
      <span className="text-xs text-stone-500 dark:text-stone-400">{romaji}</span>
    </span>
  );
}

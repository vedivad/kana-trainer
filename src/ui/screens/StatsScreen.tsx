import { type PointerEvent, type ReactNode, useEffect, useState } from 'react';
import { getKana } from '../../data/kana.ts';
import { VOCABULARY } from '../../data/vocabulary.ts';
import { db } from '../../db/instance.ts';
import { getVocabReviews } from '../../db/repo.ts';
import type { ConfusionPair, DayTrend, ModeAccuracy, Progress } from '../../engine/stats.ts';
import { type VocabStats, vocabStats } from '../../engine/vocab.ts';
import { ScoreLegend } from '../components/ScoreLegend.tsx';
import { TabShell } from '../components/TabShell.tsx';
import { ENABLED_MODES, STATS } from '../config.ts';
import { QUESTION_TYPES } from '../labels.ts';
import { scoreStyle, scoreTileClass } from '../scoreTint.ts';
import { type StatsState, loadStatsState } from '../state/appState.ts';
import { loadVocab } from '../state/vocab.ts';

export function StatsScreen() {
  return (
    <TabShell tab="stats">
      <Stats />
    </TabShell>
  );
}

/** Stats (§7.5), for the active script: progress, activity, question types, the heatmap and mix-ups. */
function Stats() {
  const [state, setState] = useState<StatsState | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadStatsState(db, new Date(), ENABLED_MODES).then((s) => !cancelled && setState(s), console.error);
    return () => {
      cancelled = true;
    };
  }, []);

  if (!state) return <p className="m-auto text-stone-500 dark:text-stone-400">Loading…</p>;
  const sample = state.script === 'katakana' ? 'ア' : 'あ';

  return (
    <div className="flex flex-col gap-3 sm:gap-4 lg:gap-5">
      <Summary progress={state.progress} days={state.days} />
      {/* Desktops: two columns that fill independently, so a short card leaves no gap. */}
      <div className="flex flex-col gap-3 sm:gap-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-5">
        <div className="flex flex-col gap-3 sm:gap-4 lg:gap-5">
          <Activity days={state.days} />
          <Heatmap sets={state.sets} />
        </div>
        <div className="flex flex-col gap-3 sm:gap-4 lg:gap-5">
          <QuestionTypes modes={state.modes} sample={sample} />
          <MixUps pairs={state.pairs} />
        </div>
      </div>
      <Vocabulary />
    </div>
  );
}

function Card({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-3xl bg-white p-4 ring-1 ring-stone-200 sm:p-5 dark:bg-stone-800/60 dark:ring-stone-700">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-lg font-semibold">{title}</h2>
        {note && <p className="text-sm text-stone-500 dark:text-stone-400">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-4 text-sm text-stone-500 dark:text-stone-400">{children}</p>;
}

const percent = (share: number) => `${Math.round(share * 100)}%`;

const sum = (days: readonly DayTrend[], key: 'reviews' | 'correct') => days.reduce((n, d) => n + d[key], 0);

// ---- Vocabulary: one course for both scripts ----

function Vocabulary() {
  const [stats, setStats] = useState<VocabStats | null>(null);
  useEffect(() => {
    let cancelled = false;
    const now = new Date();
    Promise.all([loadVocab(db, now), getVocabReviews(db)]).then(([{ state }, reviews]) => {
      if (!cancelled) setStats(vocabStats(VOCABULARY, state, reviews, now, STATS.days));
    }, console.error);
    return () => {
      cancelled = true;
    };
  }, []);
  if (!stats) return null;
  const figure = (label: string, value: ReactNode, detail: string) => (
    <div className="flex flex-col">
      <span className="text-sm text-stone-500 dark:text-stone-400">{label}</span>
      <span className="text-2xl font-semibold">{value}</span>
      <span className="text-xs text-stone-500 dark:text-stone-400">{detail}</span>
    </div>
  );
  return (
    <Card title="Vocabulary" note="The words learned with their meaning; the same in hiragana and katakana mode.">
      {stats.learned === 0 ? (
        <Empty>
          No words learned yet. They start on the <a href="#/vocabulary" className="text-accent-700 underline dark:text-accent-400">Vocabulary</a> tab.
        </Empty>
      ) : (
        <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
          {figure('Learned', stats.learned, `of ${stats.total} words`)}
          {figure('Solid', stats.solid, `of ${stats.total} words`)}
          {figure('Reviews', stats.reviews, `last ${STATS.days} days`)}
          {figure('Accuracy', stats.accuracy === null ? '–' : percent(stats.accuracy), `last ${STATS.days} days`)}
        </div>
      )}
    </Card>
  );
}

// ---- Summary ----

function Summary({ progress, days }: { progress: Progress; days: DayTrend[] }) {
  const reviews = sum(days, 'reviews');
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4 lg:gap-5">
      <Tile label="Learned" value={progress.learned} detail={`of ${progress.total} characters`} />
      <Tile label="Mastered" value={progress.mastered} detail={`of ${progress.total} characters`} />
      <Tile label="Reviews" value={reviews} detail={`last ${STATS.days} days`} />
      <Tile label="Accuracy" value={reviews > 0 ? percent(sum(days, 'correct') / reviews) : '–'} detail={`last ${STATS.days} days`} />
    </div>
  );
}

function Tile({ label, value, detail }: { label: string; value: ReactNode; detail: string }) {
  return (
    <div className="flex flex-col rounded-2xl bg-white px-4 py-3 ring-1 ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700">
      <span className="text-sm text-stone-500 dark:text-stone-400">{label}</span>
      <span className="text-2xl font-semibold">{value}</span>
      <span className="text-xs text-stone-500 dark:text-stone-400">{detail}</span>
    </div>
  );
}

// ---- Activity: reviews per day and accuracy over time ----

const dayLabel = (day: Date, style: 'short' | 'long' = 'short') =>
  day.toLocaleDateString(undefined, style === 'long' ? { weekday: 'short', month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric' });

/** A round axis maximum at or above `max` (1, 2, 5, 10, 20, 50, …). */
function niceCeil(max: number): number {
  if (max <= 1) return 1;
  const step = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 5, 10].map((m) => m * step).find((v) => v >= max)!;
}

/**
 * Two charts over the same days, stacked so their columns line up: reviews
 * per day, and the rolling accuracy. Hovering or tapping a day shows its
 * numbers in the line above (keyboard: each day is a focusable column).
 */
function Activity({ days }: { days: DayTrend[] }) {
  const [active, setActive] = useState<number | null>(null);
  const reviews = sum(days, 'reviews');
  const note = `Reviews per day and how many were right, over the last ${STATS.days} days.`;
  if (reviews === 0)
    return (
      <Card title="Activity" note={note}>
        <Empty>Nothing yet. Your tests and lessons will show up here.</Empty>
      </Card>
    );

  const day = active === null ? null : days[active]!;
  const readout = day
    ? `${dayLabel(day.day, 'long')}: ${day.reviews === 0 ? 'no reviews' : `${day.reviews} ${day.reviews === 1 ? 'review' : 'reviews'}, ${percent(day.correct / day.reviews)} right`}`
    : `${reviews} reviews, ${percent(sum(days, 'correct') / reviews)} right`;
  const trendLine = day?.accuracy != null ? `${percent(day.accuracy)} over the ${STATS.accuracyWindowDays} days to then` : null;

  // Mouse: follow the pointer and clear on leaving. Touch: a tap selects a day until another tap.
  const leave = (e: PointerEvent) => e.pointerType === 'mouse' && setActive(null);

  return (
    <Card title="Activity" note={note}>
      <p className="min-h-10 text-sm" aria-live="polite">
        <span className="font-medium">{readout}</span>
        {trendLine && <span className="block text-stone-500 dark:text-stone-400">Accuracy: {trendLine}</span>}
      </p>
      <div className="relative flex flex-col gap-4" onPointerLeave={leave}>
        <ReviewBars days={days} active={active} />
        <AccuracyLine days={days} active={active} />
        <div className="absolute inset-x-0 top-0 bottom-5 grid" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
          {days.map((d, i) => (
            <button
              key={d.day.getTime()}
              type="button"
              aria-label={`${dayLabel(d.day, 'long')}: ${d.reviews} reviews, ${d.correct} right`}
              onPointerEnter={(e) => e.pointerType === 'mouse' && setActive(i)}
              onClick={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              className={`rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-accent-500 ${i === active ? 'bg-stone-500/10 dark:bg-stone-300/10' : ''}`}
            />
          ))}
        </div>
        <div className="flex justify-between text-xs text-stone-500 tabular-nums dark:text-stone-400">
          <span>{dayLabel(days[0]!.day)}</span>
          <span>Today</span>
        </div>
      </div>
    </Card>
  );
}

/** A hairline gridline with its value on top, at `bottom` percent of the plot. */
function GridLine({ bottom, label }: { bottom: number; label: string }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 border-t border-stone-200 dark:border-stone-700" style={{ bottom: `${bottom}%` }}>
      <span className="absolute -top-4 left-0 text-[0.6875rem] leading-4 text-stone-500 tabular-nums dark:text-stone-400">{label}</span>
    </div>
  );
}

function ReviewBars({ days, active }: { days: DayTrend[]; active: number | null }) {
  const top = niceCeil(Math.max(...days.map((d) => d.reviews)));
  return (
    <figure className="flex flex-col gap-1">
      <figcaption className="text-xs font-medium text-stone-600 dark:text-stone-300">Reviews</figcaption>
      <div className="relative mt-4 h-28">
        <GridLine bottom={100} label={String(top)} />
        <GridLine bottom={0} label="" />
        <div className="absolute inset-0 flex items-end gap-0.5">
          {days.map((d, i) => (
            <div key={d.day.getTime()} className="flex h-full flex-1 items-end justify-center">
              {d.reviews > 0 && (
                <div
                  className={`w-full max-w-6 rounded-t-[4px] bg-accent-500 transition-opacity ${active !== null && active !== i ? 'opacity-50' : ''}`}
                  style={{ height: `max(2px, ${(d.reviews / top) * 100}%)` }}
                />
              )}
            </div>
          ))}
        </div>
      </div>
    </figure>
  );
}

function AccuracyLine({ days, active }: { days: DayTrend[]; active: number | null }) {
  const values = days.map((d) => d.accuracy);
  const known = values.filter((v): v is number => v !== null);
  // Accuracy mostly sits high: start the axis at 50% unless it dips lower.
  const floor = Math.min(0.5, Math.floor(Math.min(...known) * 10) / 10);
  const y = (v: number) => ((v - floor) / (1 - floor)) * 100;
  const x = (i: number) => ((i + 0.5) / days.length) * 100;

  // Unbroken runs of days with a value; a gap means no reviews in the window.
  const runs: number[][] = [];
  values.forEach((v, i) => {
    if (v === null) return;
    if (i > 0 && values[i - 1] !== null) runs.at(-1)!.push(i);
    else runs.push([i]);
  });
  const last = values.findLastIndex((v) => v !== null);
  const dots = new Set([...runs.filter((r) => r.length === 1).map((r) => r[0]!), last, ...(active !== null && values[active] !== null ? [active] : [])]);

  return (
    <figure className="flex flex-col gap-1">
      <figcaption className="text-xs font-medium text-stone-600 dark:text-stone-300">
        Accuracy <span className="font-normal text-stone-500 dark:text-stone-400">({STATS.accuracyWindowDays}-day average)</span>
      </figcaption>
      <div className="relative mt-4 h-24">
        <GridLine bottom={100} label="100%" />
        <GridLine bottom={0} label={percent(floor)} />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden>
          {runs
            .filter((r) => r.length > 1)
            .map((r) => (
              <polyline
                key={r[0]}
                points={r.map((i) => `${x(i)},${100 - y(values[i]!)}`).join(' ')}
                fill="none"
                vectorEffect="non-scaling-stroke"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                className="stroke-accent-500"
              />
            ))}
        </svg>
        {[...dots].map((i) => (
          <span
            key={i}
            className="pointer-events-none absolute size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full bg-accent-500 ring-2 ring-white dark:ring-stone-800"
            style={{ left: `${x(i)}%`, bottom: `${y(values[i]!)}%` }}
          />
        ))}
      </div>
    </figure>
  );
}

// ---- Question types ----

function QuestionTypes({ modes, sample }: { modes: ModeAccuracy[]; sample: string }) {
  return (
    <Card title="Question types" note="How often each kind of question was answered right, in tests and lessons.">
      {modes.length === 0 ? (
        <Empty>Nothing yet.</Empty>
      ) : (
        <ul className="flex flex-col gap-3">
          {modes.map((m) => {
            const type = QUESTION_TYPES.find((t) => t.mode === m.mode)!;
            const share = m.correct / m.reviews;
            return (
              <li key={m.mode} className="flex flex-col gap-1">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span>
                    <span className="font-medium" lang="ja">
                      {type.label(sample)}
                    </span>{' '}
                    <span className="text-stone-500 dark:text-stone-400">{type.description}</span>
                  </span>
                  <span className="shrink-0 tabular-nums">
                    <span className="font-medium">{percent(share)}</span>{' '}
                    <span className="text-stone-500 dark:text-stone-400">of {m.reviews}</span>
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-accent-100 dark:bg-accent-900/50">
                  <div className="h-full rounded-full bg-accent-500" style={{ width: `${share * 100}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

// ---- Heatmap ----

function Heatmap({ sets }: { sets: StatsState['sets'] }) {
  return (
    <Card title="Characters" note="How solid each character is. It fades when a character isn’t reviewed for a while.">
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
    </Card>
  );
}

// ---- Mix-ups ----

function MixUps({ pairs }: { pairs: ConfusionPair[] }) {
  const top = Math.max(1, ...pairs.map((p) => p.count));
  return (
    <Card title="Mixed up most" note="Characters you picked for each other, in either direction.">
      {pairs.length === 0 ? (
        <Empty>No mix-ups yet.</Empty>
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

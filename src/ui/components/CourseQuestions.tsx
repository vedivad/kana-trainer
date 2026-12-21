// The questions of the grammar course's new lessons and practice rounds (a
// prototype on chapter 5). Each works in two modes: in a lesson, a wrong answer
// is explained and tried again (twice, then the answer is shown), with hints on
// request; in practice, the first answer counts and is explained.
import { Fragment, type ReactNode, useMemo, useRef, useState } from 'react';
import { type BuildGrade, type ChoiceOption, extraWordWhy, type LessonQuestion, type Marked, type Piece, type Support, alsoRight, buildReady, buildTiles, gapsOf, gradeBuild, gradeGaps, matchTypedForm, parseMarked, solvedText, typedForms } from '../../engine/lesson.ts';
import { rngFromTime, shuffle } from '../../engine/rng.ts';
import { dropZone, useDrag } from '../drag.tsx';
import { useStepKeys } from '../keys.ts';
import { sfx } from '../sfx.ts';
import { Button, KeyHint } from './Button.tsx';
import { Ja } from './Drill.tsx';

export type QuestionMode = 'learn' | 'practice';

/** How a question went: right at the first go without asking for help, what was answered, which gaps were wrong then. */
export interface Outcome {
  correct: boolean;
  answer: string;
  /** Indices of the gaps (in order) wrong at the first go. */
  missed: number[];
}

const ACCENT = 'font-semibold text-accent-700 dark:text-accent-300';
const NONE = '–';
const shown = (p: string) => (p === '' ? NONE : p);
/** A lesson lets a question be tried this many times before it shows the answer. */
const TRIES = 2;

// ---- Text ----

/** Japanese with its particles marked (`[に]`), each word peekable, the particles in the accent colour. */
export function MarkedText({ text, className = '' }: { text: Marked; className?: string }) {
  return (
    <span className={`font-kana ${className}`} lang="ja">
      {parseMarked(text).map((w, i) => (
        <Fragment key={i}>
          {i > 0 && ' '}
          <span className="whitespace-nowrap">
            <Ja>{w.kana}</Ja>
            {w.answers?.[0] ? <Ja className={ACCENT}>{w.answers[0]}</Ja> : null}
            {w.tail}
          </span>
        </Fragment>
      ))}
    </span>
  );
}

const JA_RUN = /[぀-ヿ㐀-鿿＿](?:[぀-ヿ㐀-鿿＿[\]|-]| (?=[぀-ヿ㐀-鿿＿]))*/g;

/** English with Japanese in it: the Japanese runs are shown as marked text. */
export function Rich({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(JA_RUN)) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(<MarkedText key={m.index} text={m[0]} />);
    last = m.index + m[0].length;
  }
  parts.push(text.slice(last));
  return <>{parts}</>;
}

// ---- Shared pieces ----

const SUPPORT_LABEL: Record<Support, string> = { guided: 'Guided', hint: 'Your turn', own: 'On your own' };

export function SupportChip({ support }: { support: Support }) {
  const look =
    support === 'guided'
      ? 'bg-accent-100 text-accent-800 dark:bg-accent-900/40 dark:text-accent-200'
      : support === 'hint'
        ? 'bg-stone-200 text-stone-700 dark:bg-stone-700 dark:text-stone-200'
        : 'bg-stone-800 text-white dark:bg-stone-200 dark:text-stone-900';
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${look}`}>{SUPPORT_LABEL[support]}</span>;
}

/** Hints shown so far, and the link to the next one, or to the answer once they are used up. */
function HintBar({ hints, shownCount, onHint, onShow }: { hints: readonly string[]; shownCount: number; onHint: () => void; onShow: () => void }) {
  return (
    <div className="flex w-full flex-col gap-2">
      {hints.slice(0, shownCount).map((h, i) => (
        <p key={i} className="rounded-xl bg-amber-50 px-3 py-2 text-left text-sm text-amber-900 ring-1 ring-amber-200 dark:bg-amber-900/20 dark:text-amber-100 dark:ring-amber-800/60">
          <span className="font-semibold">Hint{hints.length > 1 ? ` ${i + 1}` : ''}: </span>
          <Rich text={h} />
        </p>
      ))}
      <div className="flex justify-center gap-5 text-sm">
        {shownCount < hints.length && (
          <button type="button" onClick={onHint} className="text-accent-700 underline-offset-4 hover:underline dark:text-accent-400">
            {shownCount === 0 ? 'Hint' : 'Another hint'}
          </button>
        )}
        <button type="button" onClick={onShow} className="text-stone-500 underline-offset-4 hover:underline dark:text-stone-400">
          Show the answer
        </button>
      </div>
    </div>
  );
}

/** The verdict and what explains it. */
function Verdict({ tone, title, children }: { tone: 'right' | 'wrong' | 'shown'; title: string; children?: ReactNode }) {
  const look =
    tone === 'right'
      ? 'bg-emerald-50 text-emerald-900 ring-emerald-200 dark:bg-emerald-900/25 dark:text-emerald-100 dark:ring-emerald-800/60'
      : tone === 'wrong'
        ? 'bg-red-50 text-red-900 ring-red-200 dark:bg-red-900/25 dark:text-red-100 dark:ring-red-800/60'
        : 'bg-stone-100 text-stone-800 ring-stone-200 dark:bg-stone-800 dark:text-stone-100 dark:ring-stone-700';
  return (
    <div className={`w-full rounded-xl px-3 py-2 text-left text-sm ring-1 ${look}`} aria-live="polite">
      <p className="font-semibold">{title}</p>
      {children}
    </div>
  );
}

const PARTICLE_BUTTON =
  'relative flex min-h-12 items-center justify-center rounded-xl bg-white px-1 font-kana ring-1 ring-stone-300 transition-colors hover:ring-accent-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 disabled:opacity-40 dark:bg-stone-800 dark:ring-stone-600';

type GapTone = 'open' | 'filled' | 'right' | 'wrong' | 'solved';
const GAP: Record<GapTone, string> = {
  open: 'border-dashed border-stone-300 dark:border-stone-500',
  filled: 'border-solid border-accent-600 text-accent-700 dark:border-accent-400 dark:text-accent-300',
  right: 'border-solid border-emerald-600 text-emerald-700 dark:border-emerald-400 dark:text-emerald-300',
  wrong: 'border-solid border-red-600 text-red-700 line-through dark:border-red-400 dark:text-red-300',
  solved: 'border-transparent text-accent-700 dark:text-accent-300',
};
const GAP_CHOSEN = 'bg-accent-100 ring-2 ring-accent-600 dark:bg-accent-900/50 dark:ring-accent-400';

interface GapView {
  text: string;
  tone: GapTone;
  /** "No particle" was chosen: shown as such, so it differs from a gap not filled yet. */
  none?: boolean;
}

/** A sentence whose particles are gaps: empty, filled, right, wrong or solved. With `onSelect`, a gap is chosen by tapping it, and takes a particle dropped on it. */
function GapSentence({
  ja,
  gaps,
  selected = -1,
  hover = -1,
  onSelect,
  className = '',
}: {
  ja: Marked;
  gaps: readonly GapView[];
  selected?: number;
  hover?: number;
  onSelect?: (gap: number) => void;
  className?: string;
}) {
  let slot = 0;
  return (
    <p className={`flex flex-wrap items-center justify-center gap-x-[0.45em] gap-y-2 font-kana ${className}`} lang="ja">
      {parseMarked(ja).map((word, i) => {
        const at = word.answers ? slot++ : -1;
        const gap = at >= 0 ? gaps[at] : undefined;
        const hide = gap?.tone === 'solved' && gap.text === '';
        const look = gap && `mx-[0.12em] inline-flex min-h-[1.6em] min-w-[1.7em] items-center justify-center rounded-lg border-2 px-1 font-semibold ${GAP[gap.tone]} ${at === selected || at === hover ? GAP_CHOSEN : ''}`;
        const content = gap?.none ? <span className="font-sans text-xs font-medium">none</span> : gap?.text || ' ';
        return (
          <span key={i} className="inline-flex items-center whitespace-nowrap">
            <Ja>{word.kana}</Ja>
            {gap &&
              !hide &&
              (onSelect ? (
                <button type="button" data-drop={`gap-${at}`} onMouseDown={(e) => e.preventDefault()} onClick={() => onSelect(at)} aria-label={`Gap ${at + 1}${gap.none ? ': no particle' : gap.text ? `: ${gap.text}` : ''}`} aria-pressed={at === selected} className={look}>
                  {content}
                </button>
              ) : (
                <span className={look}>{content}</span>
              ))}
            {word.tail && <Ja>{word.tail}</Ja>}
          </span>
        );
      })}
    </p>
  );
}

// ---- Fill the gaps ----

/** The particle buttons fill their row: all in one up to four, else four a row on phones and one row from tablets. */
const COLUMNS: Record<number, string> = {
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
  5: 'grid-cols-5',
  6: 'grid-cols-3 sm:grid-cols-6',
  7: 'grid-cols-4 sm:grid-cols-7',
  8: 'grid-cols-4 sm:grid-cols-8',
};

/** With long pieces (じゃないです) among them: at most three a row on phones. */
const LONG_COLUMNS: Record<number, string> = {
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-2 sm:grid-cols-4',
  5: 'grid-cols-3 sm:grid-cols-5',
  6: 'grid-cols-3',
};

export interface GapsSpec {
  ja: Marked;
  en: string;
  choices: readonly Piece[];
  support?: Support;
  ask?: string;
  hints?: readonly string[];
  explain?: string;
}

/**
 * A gap is chosen (the first at the start, then the next empty one), and a
 * particle tapped goes into it (keys 1–9; ← → choose a gap, Backspace empties
 * it); a particle can also be dragged onto a gap. "No particle" is a choice of
 * its own, so a gap left empty on purpose differs from one not filled yet.
 * Check (Enter) grades the sentence once every gap has a choice. `whyNot`
 * explains a wrong particle in a gap.
 */
export function GapsQuestion({
  spec,
  mode,
  active,
  effects,
  whyNot,
  onDone,
}: {
  spec: GapsSpec;
  mode: QuestionMode;
  active: boolean;
  effects: boolean;
  whyNot: (gap: number, picked: Piece) => string;
  onDone: (outcome: Outcome) => void;
}) {
  const gaps = useMemo(() => gapsOf(spec.ja), [spec.ja]);
  const hints = spec.hints ?? [];
  const [picks, setPicks] = useState<(Piece | undefined)[]>(() => gaps.map(() => undefined));
  const [locked, setLocked] = useState<boolean[]>(() => gaps.map(() => false));
  const [selected, setSelected] = useState(0);
  const [missing, setMissing] = useState(false);
  /** The latest check: which gaps were right. */
  const [checked, setChecked] = useState<boolean[] | null>(null);
  const [tries, setTries] = useState(0);
  const [hintsShown, setHintsShown] = useState(spec.support === 'guided' && hints.length > 0 ? 1 : 0);
  const [asked, setAsked] = useState(false);
  const [state, setState] = useState<'open' | 'wrong' | 'right' | 'shown'>('open');
  const [first, setFirst] = useState<Outcome | null>(null);
  const open = state === 'open';
  const finished = state === 'right' || state === 'shown';

  const finish = (outcome: Outcome, end: 'right' | 'shown') => {
    setState(end);
    onDone(outcome);
  };

  /** The next gap after `from` that is still empty (round to the start), else `from`. */
  const nextEmpty = (now: readonly (Piece | undefined)[], from: number) => {
    for (let k = 1; k <= now.length; k++) {
      const j = (from + k) % now.length;
      if (now[j] === undefined && !locked[j]) return j;
    }
    return from;
  };
  const put = (at: number, p: Piece) => {
    if (!open || locked[at]) return;
    const now = picks.map((x, i) => (i === at ? p : x));
    setPicks(now);
    setMissing(false);
    setSelected(nextEmpty(now, at));
  };
  const select = (at: number) => {
    if (open && !locked[at]) setSelected(at);
  };
  const clear = () => {
    if (!open) return;
    const at = picks[selected] !== undefined && !locked[selected] ? selected : picks.findLastIndex((x, i) => x !== undefined && !locked[i]);
    if (at < 0) return;
    setPicks(picks.map((x, i) => (i === at ? undefined : x)));
    setSelected(at);
  };
  const step = (by: 1 | -1) => {
    for (let k = 1; k < gaps.length; k++) {
      const j = (selected + by * k + gaps.length) % gaps.length;
      if (!locked[j]) return setSelected(j);
    }
  };

  const check = () => {
    if (!open) return;
    if (picks.some((x) => x === undefined)) return setMissing(true);
    const result = gradeGaps(spec.ja, picks as Piece[]);
    const right = result.every(Boolean);
    const outcome = first ?? { correct: right && !asked, answer: picks.map((p) => shown(p ?? '?')).join(' '), missed: result.flatMap((ok, i) => (ok ? [] : [i])) };
    if (!first) setFirst(outcome);
    setChecked(result);
    setTries((t) => t + 1);
    if (effects) sfx.play(right ? 'right' : 'wrong');
    if (right) finish(outcome, 'right');
    else if (mode === 'practice' || tries + 1 >= TRIES) finish(outcome, 'shown');
    else setState('wrong');
  };
  const again = () => {
    setLocked(checked!);
    setPicks(picks.map((x, i) => (checked![i] ? x : undefined)));
    setSelected(Math.max(0, checked!.indexOf(false)));
    setChecked(null);
    setState('open');
  };
  const show = () => {
    setAsked(true);
    finish(first ?? { correct: false, answer: '?', missed: gaps.map((_, i) => i) }, 'shown');
  };

  const gapOf = (zone: string | null) => (zone?.startsWith('gap-') ? Number(zone.slice(4)) : -1);
  const { drag, source, ghost } = useDrag<Piece>((p, over) => {
    const at = gapOf(dropZone(over));
    if (at >= 0) put(at, p);
  });

  useStepKeys((key, e) => {
    if (!active || !open) return;
    if (key === 'Backspace') clear();
    else if (key === 'ArrowRight') step(1);
    else if (key === 'ArrowLeft') step(-1);
    else if (key === 'Enter') {
      // Cancelled, so the button the check brings up (Try again, Continue) doesn't take the same press.
      e.preventDefault();
      check();
    } else if (/^[1-9]$/.test(key)) {
      const choice = spec.choices[Number(key) - 1];
      if (choice !== undefined) put(selected, choice);
    }
  });

  const tones = gaps.map((gap, i): GapView => {
    if (state === 'shown') return { text: gap.answers![0]!, tone: checked && checked[i] ? 'right' : 'solved' };
    const p = picks[i];
    if (p === undefined) return { text: '', tone: 'open' };
    const tone: GapTone = checked ? (checked[i] ? 'right' : 'wrong') : locked[i] ? 'right' : 'filled';
    return { text: p, tone, none: p === '' };
  });
  /** Endings such as じゃないです among the choices: fewer to a row. */
  const long = spec.choices.some((p) => p.length > 2);
  const wrongs = checked ? gaps.flatMap((_, i) => (!checked[i] && picks[i] !== undefined ? [{ gap: i, picked: picks[i]! }] : [])) : [];
  const notes = state === 'right' ? gaps.flatMap((gap, i) => alsoRight(gap.kana, picks[i]!, gap.answers!) ?? []) : [];

  return (
    <div className="flex w-full flex-col items-center gap-3 text-center">
      <div className="flex min-h-28 w-full flex-col items-center justify-center gap-2 rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700">
        <GapSentence ja={spec.ja} gaps={tones} selected={open ? selected : -1} hover={drag ? gapOf(dropZone(drag.over)) : -1} onSelect={open ? select : undefined} className="text-2xl" />
        <p className="text-sm text-stone-500 dark:text-stone-400">{spec.en}</p>
      </div>
      {open && (
        <>
          <div className={`grid w-full gap-2 ${long ? (LONG_COLUMNS[spec.choices.length] ?? 'grid-cols-3') : (COLUMNS[spec.choices.length] ?? 'grid-cols-4')}`} role="group" aria-label="Particles">
            {spec.choices.map((p, i) => (
              <button key={p} type="button" onClick={() => put(selected, p)} aria-label={p === '' ? 'No particle' : p} className={`${PARTICLE_BUTTON} ${p.length > 2 ? 'text-lg' : 'text-2xl'}`} lang="ja" {...source(p, p === '' ? 'No particle' : p)}>
                {p === '' ? <span className="font-sans text-sm leading-tight">No particle</span> : <Ja>{p}</Ja>}
                <span className="absolute top-1 right-1.5 hidden font-sans text-[0.65rem] text-stone-400 lg:block">{i + 1}</span>
              </button>
            ))}
          </div>
          <Button onClick={check} className="w-full">
            Check <KeyHint>Enter</KeyHint>
          </Button>
          {missing && <p className="text-sm text-red-700 dark:text-red-300">Choose something for every gap first. If a word takes none, choose No particle.</p>}
          {mode === 'learn' && <HintBar hints={hints} shownCount={hintsShown} onHint={() => (setHintsShown((n) => n + 1), setAsked(true))} onShow={show} />}
          {mode === 'practice' && (
            <button type="button" onClick={show} className="text-sm text-stone-500 underline-offset-4 hover:underline dark:text-stone-400">
              I don’t know
            </button>
          )}
        </>
      )}
      {state === 'wrong' && (
        <>
          <Verdict tone="wrong" title="Not quite">
            {wrongs.map(({ gap, picked }) => (
              <p key={gap} className="mt-1">
                <Rich text={whyNot(gap, picked)} />
              </p>
            ))}
          </Verdict>
          <div className="grid w-full grid-cols-2 gap-3">
            <Button variant="secondary" onClick={show}>
              Show the answer
            </Button>
            <Button onClick={again} autoFocus>
              Try again
            </Button>
          </div>
        </>
      )}
      {finished && (
        <Verdict tone={state === 'right' ? 'right' : mode === 'practice' ? 'wrong' : 'shown'} title={state === 'right' ? (tries === 1 && !asked ? 'Right' : 'Right this time') : mode === 'practice' ? 'Not quite' : 'The answer'}>
          {state === 'shown' &&
            wrongs.map(({ gap, picked }) => (
              <p key={gap} className="mt-1">
                <Rich text={whyNot(gap, picked)} />
              </p>
            ))}
          {notes.map((note) => (
            <p key={note} className="mt-1">
              <Rich text={note} />
            </p>
          ))}
          {spec.explain && (
            <p className="mt-1">
              <Rich text={spec.explain} />
            </p>
          )}
        </Verdict>
      )}
      {ghost}
    </div>
  );
}

// ---- Choose one ----

export interface ChooseSpec {
  shown?: string;
  en?: string;
  options: readonly ChoiceOption[];
  answer: number;
  support?: Support;
  hints?: readonly string[];
  explain?: string;
}

const isJapanese = (s: string) => /[぀-ヿ]/.test(s) && !/[a-z]{3}/i.test(s);

/** One of a few options; a wrong one is explained and greyed, and another can be tried (lesson only). */
export function ChooseQuestion({ spec, active, effects, onDone }: { spec: ChooseSpec; active: boolean; effects: boolean; onDone: (outcome: Outcome) => void }) {
  const [order] = useState(() => shuffle(rngFromTime(new Date()), spec.options.map((_, i) => i)));
  const hints = spec.hints ?? [];
  const [wrong, setWrong] = useState<number[]>([]);
  const [hintsShown, setHintsShown] = useState(spec.support === 'guided' && hints.length > 0 ? 1 : 0);
  const [asked, setAsked] = useState(false);
  const [state, setState] = useState<'open' | 'right' | 'shown'>('open');
  const [firstPick, setFirstPick] = useState<number | null>(null);

  const finish = (end: 'right' | 'shown', picked: number) => {
    setState(end);
    const firstPicked = firstPick ?? picked;
    onDone({ correct: end === 'right' && wrong.length === 0 && !asked, answer: spec.options[firstPicked]?.text ?? '?', missed: [] });
  };
  const pick = (i: number) => {
    if (state !== 'open' || wrong.includes(i)) return;
    if (firstPick === null) setFirstPick(i);
    const right = i === spec.answer;
    if (effects) sfx.play(right ? 'right' : 'wrong');
    if (right) return finish('right', i);
    const now = [...wrong, i];
    setWrong(now);
    if (now.length >= TRIES || now.length >= spec.options.length - 1) finish('shown', i);
  };
  const show = () => {
    setAsked(true);
    finish('shown', firstPick ?? -1);
  };
  useStepKeys((key) => {
    if (!active || state !== 'open' || !/^[1-9]$/.test(key)) return;
    const i = order[Number(key) - 1];
    if (i !== undefined) pick(i);
  });

  return (
    <div className="flex w-full flex-col items-center gap-3 text-center">
      {(spec.shown || spec.en) && (
        <div className="flex min-h-20 w-full flex-col items-center justify-center gap-1 rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700">
          {spec.shown && (isJapanese(spec.shown) ? <MarkedText text={spec.shown} className="text-2xl" /> : <p className="text-lg">{spec.shown}</p>)}
          {spec.en && <p className="text-sm text-stone-500 dark:text-stone-400">{spec.en}</p>}
        </div>
      )}
      <div className="flex w-full flex-col gap-2">
        {order.map((i, at) => {
          const option = spec.options[i]!;
          const isWrong = wrong.includes(i);
          const reveal = state !== 'open' && i === spec.answer;
          const look = reveal
            ? 'bg-emerald-100 ring-2 ring-emerald-600 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100'
            : isWrong
              ? 'bg-red-50 ring-1 ring-red-300 text-red-900 dark:bg-red-900/30 dark:text-red-100 dark:ring-red-800'
              : state !== 'open'
                ? 'bg-white ring-1 ring-stone-200 opacity-60 dark:bg-stone-800 dark:ring-stone-700'
                : 'bg-white ring-1 ring-stone-300 hover:bg-stone-100 dark:bg-stone-800 dark:ring-stone-600 dark:hover:bg-stone-700';
          return (
            <div key={i} className="flex flex-col gap-1">
              <button type="button" disabled={state !== 'open' || isWrong} onClick={() => pick(i)} className={`relative flex min-h-12 items-center justify-center rounded-xl px-4 py-2 transition-colors ${look}`}>
                {isJapanese(option.text) ? <MarkedText text={option.text} className="text-xl" /> : <span>{option.text}</span>}
                <span className="absolute top-1 right-2 hidden text-[0.65rem] text-stone-400 lg:block">{at + 1}</span>
              </button>
              {isWrong && option.why && (
                <p className="px-2 text-left text-sm text-red-800 dark:text-red-200">
                  <Rich text={option.why} />
                </p>
              )}
            </div>
          );
        })}
      </div>
      {state === 'open' && <HintBar hints={hints} shownCount={hintsShown} onHint={() => (setHintsShown((n) => n + 1), setAsked(true))} onShow={show} />}
      {state !== 'open' && (
        <Verdict tone={state === 'right' ? 'right' : 'shown'} title={state === 'right' ? (wrong.length === 0 && !asked ? 'Right' : 'Right this time') : 'The answer'}>
          {spec.explain && (
            <p className="mt-1">
              <Rich text={spec.explain} />
            </p>
          )}
        </Verdict>
      )}
    </div>
  );
}

// ---- Build the sentence ----

export interface BuildSpec {
  ja: Marked;
  en: string;
  extras: readonly Piece[];
  extraWords?: readonly string[];
  support?: Support;
  hints?: readonly string[];
  explain?: string;
}

const TILE = 'flex min-h-12 min-w-12 items-center justify-center rounded-xl px-3 font-kana text-xl ring-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600';

type BuildDrag = { from: 'tray'; id: number } | { from: 'line'; at: number };

/** Where in the line a tile dropped at (x, y) goes: before the first placed tile it lands before, reading left to right and row by row. */
function insertIndex(line: HTMLElement | null, x: number, y: number): number {
  const tiles = line ? [...line.querySelectorAll('[data-placed]')] : [];
  for (let i = 0; i < tiles.length; i++) {
    const r = tiles[i]!.getBoundingClientRect();
    if (y < r.top) return i;
    if (y <= r.bottom && x < r.left + r.width / 2) return i;
  }
  return tiles.length;
}

/** Where the drop marker goes for an insert at `index`, relative to the line. */
function markerAt(line: HTMLElement | null, index: number): { left: number; top: number; height: number } | null {
  if (!line) return null;
  const box = line.getBoundingClientRect();
  const tiles = [...line.querySelectorAll('[data-placed]')].map((t) => t.getBoundingClientRect());
  if (tiles.length === 0) return null;
  const r = tiles[Math.min(index, tiles.length - 1)]!;
  const left = index < tiles.length ? r.left - 4 : r.right + 3;
  return { left: left - box.left, top: r.top - box.top, height: r.height };
}

/**
 * The sentence put together from word and particle tiles, some particles
 * extra. A tile tapped goes to the end of the sentence; dragged, it goes where
 * it is dropped, and a placed tile can be dragged to another place, or out to
 * take it back (a word with its particles, so a phrase stays together). A placed particle tapped is chosen: the next particle tapped
 * takes its place, and tapping it again takes it back (a word tapped goes back
 * at once). The tiles stay where they are, an outline where one is used.
 * Check (Enter) once every word is down. Word order before the verb is free.
 */
export function BuildQuestion({
  spec,
  mode,
  active,
  effects,
  whyNot,
  onDone,
}: {
  spec: BuildSpec;
  mode: QuestionMode;
  active: boolean;
  effects: boolean;
  /** Why a particle is wrong after a word (given by its gap's index in the sentence, or -1 for a word that takes none). */
  whyNot: (word: string, gap: number, got: string) => string;
  onDone: (outcome: Outcome) => void;
}) {
  const [tiles] = useState(() => shuffle(rngFromTime(new Date()), buildTiles(spec.ja, spec.extras, spec.extraWords)));
  const hints = spec.hints ?? [];
  const gaps = useMemo(() => gapsOf(spec.ja), [spec.ja]);
  const [placed, setPlaced] = useState<number[]>([]);
  /** A placed particle chosen to be swapped (its index in the sentence). */
  const [chosen, setChosen] = useState<number | null>(null);
  const [missing, setMissing] = useState(false);
  const [grade, setGrade] = useState<BuildGrade | null>(null);
  const [tries, setTries] = useState(0);
  const [hintsShown, setHintsShown] = useState(spec.support === 'guided' && hints.length > 0 ? 1 : 0);
  const [asked, setAsked] = useState(false);
  const [state, setState] = useState<'open' | 'wrong' | 'right' | 'shown'>('open');
  const [first, setFirst] = useState<Outcome | null>(null);
  const line = useRef<HTMLDivElement>(null);
  /** Where a tile dragged over the sentence would go. */
  const [marker, setMarker] = useState<{ left: number; top: number; height: number } | null>(null);
  const open = state === 'open';
  const tileOf = (id: number) => tiles.find((t) => t.id === id)!;
  const built = placed.map(tileOf);
  const wordsDown = buildReady(spec.ja, built);

  const finish = (outcome: Outcome, end: 'right' | 'shown') => {
    setState(end);
    onDone(outcome);
  };
  const check = () => {
    if (!open) return;
    if (!wordsDown) return setMissing(true);
    const g = gradeBuild(spec.ja, built);
    const outcome = first ?? {
      correct: g.correct && !asked,
      answer: built.map((t) => t.text).join(''),
      missed: g.phrases.flatMap((p) => (p.correct ? [] : [gaps.findIndex((w) => w.kana === p.word)])).filter((i) => i >= 0),
    };
    if (!first) setFirst(outcome);
    setGrade(g);
    setChosen(null);
    setTries((t) => t + 1);
    if (effects) sfx.play(g.correct ? 'right' : 'wrong');
    if (g.correct) finish(outcome, 'right');
    else if (mode === 'practice' || tries + 1 >= TRIES) finish(outcome, 'shown');
    else setState('wrong');
  };

  const change = (now: number[]) => {
    setPlaced(now);
    setChosen(null);
    setMissing(false);
  };
  /** Where the phrase starting at `at` ends: after a word's particles; a particle alone is its own. */
  const phraseEnd = (at: number) => {
    let end = at + 1;
    if (tileOf(placed[at]!).kind === 'word') while (end < placed.length && tileOf(placed[end]!).kind === 'particle') end++;
    return end;
  };
  const tapTile = (id: number) => {
    if (!open || placed.includes(id)) return;
    const swapping = chosen !== null && tileOf(id).kind === 'particle';
    change(swapping ? placed.map((x, i) => (i === chosen ? id : x)) : [...placed, id]);
  };
  const tapPlaced = (at: number) => {
    if (!open) return;
    if (tileOf(placed[at]!).kind === 'particle' && chosen !== at) return setChosen(at);
    change(placed.filter((_, i) => i !== at));
  };
  const { drag, source, ghost } = useDrag<BuildDrag>((d, over, point) => {
    if (!open) return;
    if (dropZone(over) === 'line') {
      const at = insertIndex(line.current, point.x, point.y);
      if (d.from === 'tray') {
        if (!placed.includes(d.id)) change([...placed.slice(0, at), d.id, ...placed.slice(at)]);
      } else {
        // A word moves with its particles, so a phrase put together stays together.
        const end = phraseEnd(d.at);
        if (at >= d.at && at <= end) return setMarker(null);
        const phrase = placed.slice(d.at, end);
        const rest = [...placed.slice(0, d.at), ...placed.slice(end)];
        const to = at > end ? at - phrase.length : at;
        change([...rest.slice(0, to), ...phrase, ...rest.slice(to)]);
      }
    } else if (d.from === 'line') change([...placed.slice(0, d.at), ...placed.slice(phraseEnd(d.at))]);
    setMarker(null);
  }, (_, over, point) => setMarker(dropZone(over) === 'line' ? markerAt(line.current, insertIndex(line.current, point.x, point.y)) : null));
  const again = () => {
    setGrade(null);
    setState('open');
  };
  const show = () => {
    setAsked(true);
    finish(first ?? { correct: false, answer: '?', missed: gaps.map((_, i) => i) }, 'shown');
  };
  useStepKeys((key, e) => {
    if (!active || !open) return;
    if (key === 'Backspace') {
      if (chosen !== null) change(placed.filter((_, i) => i !== chosen));
      else change(placed.slice(0, -1));
    } else if (key === 'Enter') {
      // Cancelled, so the button the check brings up (Fix it, Continue) doesn't take the same press.
      e.preventDefault();
      check();
    }
  });

  const words = parseMarked(spec.ja);
  const ending = words.at(-1)!.answers?.[0];
  const problems = grade
    ? [
        ...grade.phrases.filter((p) => !p.correct).map((p) => (p.extra ? extraWordWhy(spec.ja, p.word) : whyNot(p.word, gaps.findIndex((w) => w.kana === p.word), p.got))),
        ...grade.loose.map(({ word, next }) => `${word}${words.find((w) => w.kana === word)?.answers?.[0] ?? ''} goes right before ${next}.`),
        ...(grade.leadingParticle ? ['A particle comes after its word, never first.'] : []),
        ...(grade.verbNotLast ? [ending ? `The sentence ends in ${words.at(-1)!.kana}${ending}.` : 'The verb comes last, with nothing after it.'] : []),
      ]
    : [];
  const wrongWords = new Set(grade?.phrases.filter((p) => !p.correct).map((p) => p.word));
  const model = solvedText(spec.ja);
  const builtText = built.reduce((s, t, i) => s + (t.kind === 'word' && i > 0 ? ' ' : '') + t.text, '');
  const overLine = drag !== null && dropZone(drag.over) === 'line';

  return (
    <div className="flex w-full flex-col items-center gap-3 text-center">
      <div className="flex w-full flex-col items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700">
        <p className="text-lg font-medium">{spec.en}</p>
        <div
          ref={line}
          data-drop="line"
          className={`relative flex min-h-16 w-full flex-wrap items-center justify-center gap-y-1.5 rounded-xl border-2 border-dashed p-1.5 ${overLine ? 'border-accent-500 bg-accent-50/60 dark:bg-accent-900/20' : 'border-stone-300 dark:border-stone-600'}`}
          role="group"
          aria-label="Your sentence"
        >
          {built.length === 0 && open && <span className="text-sm text-stone-400">Tap the tiles in order, or drag them here</span>}
          {built.map((t, at) => {
            const phraseWord = [...built.slice(0, at + 1)].reverse().find((x) => x.kind === 'word')?.text;
            const bad = grade && phraseWord !== undefined && wrongWords.has(phraseWord);
            const look = grade
              ? grade.correct
                ? 'bg-emerald-100 ring-emerald-500 dark:bg-emerald-900/40'
                : bad
                  ? 'bg-red-100 ring-red-500 dark:bg-red-900/40'
                  : 'bg-white ring-stone-300 dark:bg-stone-800 dark:ring-stone-600'
              : t.kind === 'particle'
                ? 'bg-accent-100 text-accent-800 ring-accent-300 dark:bg-accent-900/40 dark:text-accent-100 dark:ring-accent-700'
                : 'bg-white ring-stone-300 dark:bg-stone-800 dark:ring-stone-600';
            // A particle sits against its word; a new phrase starts after a space.
            const space = at === 0 ? '' : t.kind === 'word' ? 'ml-3' : 'ml-0.5';
            const dragged = drag?.payload.from === 'line' && at >= drag.payload.at && at < phraseEnd(drag.payload.at);
            return (
              <button
                key={t.id}
                type="button"
                data-placed
                disabled={!open}
                onClick={() => tapPlaced(at)}
                aria-label={t.kind === 'particle' ? (chosen === at ? `Take ${t.text} back` : `Choose ${t.text} to swap it`) : `Take ${t.text} back`}
                aria-pressed={t.kind === 'particle' ? chosen === at : undefined}
                className={`${TILE} ${chosen === at ? 'bg-accent-600 text-white ring-2 ring-accent-600 dark:bg-accent-500 dark:ring-accent-400' : look} ${space} ${dragged ? 'opacity-40' : ''}`}
                lang="ja"
                {...(open ? source({ from: 'line', at }, placed.slice(at, phraseEnd(at)).map((id) => tileOf(id).text).join('')) : {})}
              >
                {t.text}
              </button>
            );
          })}
          {overLine && marker && <span aria-hidden className="pointer-events-none absolute w-0.5 rounded bg-accent-600 dark:bg-accent-400" style={marker} />}
        </div>
        {open && (
          // Always one line, so nothing below moves when it changes.
          <p className="h-5 truncate text-sm text-stone-500 dark:text-stone-400">
            {chosen !== null ? 'Now tap the particle to swap in.' : built.some((t) => t.kind === 'particle') ? 'Tap a placed particle to swap it.' : ''}
          </p>
        )}
      </div>
      {open && (
        <>
          <div className="flex flex-wrap justify-center gap-2" role="group" aria-label="Tiles" data-drop="tray">
            {tiles.map((t) =>
              placed.includes(t.id) ? (
                <span key={t.id} className={`${TILE} border-2 border-dashed border-stone-200 text-transparent ring-0 dark:border-stone-700`} aria-hidden>
                  {t.text}
                </span>
              ) : (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => tapTile(t.id)}
                  className={`${TILE} ${t.kind === 'particle' ? 'bg-accent-50 text-accent-800 ring-accent-300 hover:bg-accent-100 dark:bg-accent-900/30 dark:text-accent-100 dark:ring-accent-700' : 'bg-white ring-stone-300 hover:bg-stone-100 dark:bg-stone-800 dark:ring-stone-600 dark:hover:bg-stone-700'}`}
                  lang="ja"
                  {...source({ from: 'tray', id: t.id }, t.text)}
                >
                  <Ja>{t.text}</Ja>
                </button>
              ),
            )}
          </div>
          <Button onClick={check} className="w-full">
            Check <KeyHint>Enter</KeyHint>
          </Button>
          {missing && <p className="text-sm text-red-700 dark:text-red-300">Put every word in the sentence first.</p>}
          {mode === 'learn' ? (
            <HintBar hints={hints} shownCount={hintsShown} onHint={() => (setHintsShown((n) => n + 1), setAsked(true))} onShow={show} />
          ) : (
            <button type="button" onClick={show} className="text-sm text-stone-500 underline-offset-4 hover:underline dark:text-stone-400">
              I don’t know
            </button>
          )}
        </>
      )}
      {state === 'wrong' && (
        <>
          <Verdict tone="wrong" title="Not quite">
            {problems.map((p, i) => (
              <p key={i} className="mt-1">
                <Rich text={p} />
              </p>
            ))}
          </Verdict>
          <div className="grid w-full grid-cols-2 gap-3">
            <Button variant="secondary" onClick={show}>
              Show the answer
            </Button>
            <Button onClick={again} autoFocus>
              Fix it
            </Button>
          </div>
        </>
      )}
      {(state === 'right' || state === 'shown') && (
        <Verdict tone={state === 'right' ? 'right' : mode === 'practice' ? 'wrong' : 'shown'} title={state === 'right' ? (tries === 1 && !asked ? 'Right' : 'Right this time') : mode === 'practice' ? 'Not quite' : 'The answer'}>
          {state === 'shown' &&
            problems.map((p, i) => (
              <p key={i} className="mt-1">
                <Rich text={p} />
              </p>
            ))}
          <p className="mt-1 text-base">
            <MarkedText text={spec.ja} />
          </p>
          {state === 'right' && builtText.replace(/\s/g, '') !== model.replace(/\s/g, '') && <p className="mt-1">Other orders before the verb are right too; this is the usual one.</p>}
          {spec.explain && (
            <p className="mt-1">
              <Rich text={spec.explain} />
            </p>
          )}
        </Verdict>
      )}
      {ghost}
    </div>
  );
}

// ---- What it means ----

export interface MeaningOption {
  en: string;
  /** For a wrong one: its Japanese, and why it isn't that. */
  wrong?: { ja: string; reason: string };
}

/** A sentence and three meanings; the first pick counts, and a wrong one shows what it would have been in Japanese. */
export function MeaningQuestion({ text, options, active, effects, onDone }: { text: string; options: readonly MeaningOption[]; active: boolean; effects: boolean; onDone: (outcome: Outcome) => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const pick = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    const right = !options[i]!.wrong;
    if (effects) sfx.play(right ? 'right' : 'wrong');
    onDone({ correct: right, answer: options[i]!.en, missed: [] });
  };
  useStepKeys((key) => {
    if (!active || picked !== null || !/^[1-9]$/.test(key)) return;
    if (options[Number(key) - 1]) pick(Number(key) - 1);
  });
  const chosen = picked === null ? null : options[picked]!;
  return (
    <div className="flex w-full flex-col items-center gap-3 text-center">
      <div className="flex min-h-24 w-full items-center justify-center rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700">
        <Ja wrap className="text-2xl">
          {text}
        </Ja>
      </div>
      <div className="flex w-full flex-col gap-2">
        {options.map((o, i) => {
          const look =
            picked === null
              ? 'bg-white ring-1 ring-stone-300 hover:bg-stone-100 dark:bg-stone-800 dark:ring-stone-600 dark:hover:bg-stone-700'
              : !o.wrong
                ? 'bg-emerald-100 ring-2 ring-emerald-600 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100'
                : i === picked
                  ? 'bg-red-100 ring-2 ring-red-600 text-red-900 dark:bg-red-900/50 dark:text-red-100'
                  : 'bg-white ring-1 ring-stone-200 opacity-60 dark:bg-stone-800 dark:ring-stone-700';
          return (
            <button key={i} type="button" disabled={picked !== null} onClick={() => pick(i)} className={`relative min-h-12 rounded-xl px-4 py-2 transition-colors ${look}`}>
              {o.en}
              <span className="absolute top-1 right-2 hidden text-[0.65rem] text-stone-400 lg:block">{i + 1}</span>
            </button>
          );
        })}
      </div>
      {chosen && (
        <Verdict tone={chosen.wrong ? 'wrong' : 'right'} title={chosen.wrong ? 'Not quite' : 'Right'}>
          {chosen.wrong && (
            <>
              <p className="mt-1">
                “{chosen.en}” would be <Ja wrap>{chosen.wrong.ja}</Ja>
              </p>
              <p className="mt-1">
                <Rich text={chosen.wrong.reason} />
              </p>
            </>
          )}
        </Verdict>
      )}
    </div>
  );
}

// ---- Type it ----

export interface TypeSpec {
  /** Japanese (marked) with ＿ where the typed part goes, or a number or English to say. */
  shown: Marked;
  en?: string;
  /** In kana; romaji and the forms that mean the same are taken too. */
  answer: string;
  support?: Support;
  hints?: readonly string[];
  explain?: string;
  /** Why a typed answer is wrong, by its kana. */
  why?: Readonly<Record<string, string>>;
}

/** Endings a typed answer is often mistaken for, so a wrong one can be named. */
const TYPED_PIECES = ['です', 'じゃないです', 'ですか'];

/** The line for a wrong typed answer: the one written for it, else what the ending typed says; null when nothing fits. */
function typedWhy(spec: TypeSpec, typed: string): string | null {
  const written = Object.entries(spec.why ?? {}).find(([kana]) => matchTypedForm(kana, typed) !== null);
  if (written) return written[1];
  const piece = TYPED_PIECES.find((p) => p !== spec.answer && matchTypedForm(p, typed) !== null);
  if (piece && TYPED_PIECES.includes(spec.answer)) return `${piece} isn’t it: the English says something else.`;
  return null;
}

const hasKana = (s: string) => /[぀-ヿ]/.test(s);

/**
 * A typed question's sentence with its answer in place; null when there is no
 * sentence (a number to say). A blank for a word (＿[です]: an age) takes the
 * answer as the word; a blank after a word, as its ending.
 */
function solvedTyped(shown: Marked, answer: string): Marked | null {
  if (!shown.includes('＿')) return null;
  return shown.includes('＿[') ? shown.replace('＿', answer) : shown.replace(/(\S*)＿/, (_, word: string) => `${word}[${answer}]`);
}

/**
 * A lesson question answered on an earlier visit, as it ended: its sentence
 * solved, and whether it was right first time, with its answer and why. Its
 * question isn't asked again, so going on (or back) finds it finished.
 */
export function AnsweredQuestion({ q, correct }: { q: LessonQuestion; correct: boolean }) {
  const solved = q.kind === 'gaps' || q.kind === 'build' ? q.ja : q.kind === 'type' ? solvedTyped(q.shown, q.answer) : q.shown && hasKana(q.shown) ? q.shown : null;
  const plain = q.kind === 'type' ? (solved ? null : q.shown) : q.kind === 'choose' && q.shown && !solved ? q.shown : null;
  const answer = q.kind === 'choose' ? q.options[q.answer]!.text : q.kind === 'type' && !solved ? q.answer : null;
  return (
    <div className="flex w-full flex-col items-center gap-3 text-center">
      {(solved || plain || q.en) && (
        <div className="flex min-h-20 w-full flex-col items-center justify-center gap-1 rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700">
          {solved && <MarkedText text={solved} className="text-2xl" />}
          {plain && <p className="text-2xl font-semibold">{plain}</p>}
          {q.en && <p className="text-sm text-stone-500 dark:text-stone-400">{q.en}</p>}
        </div>
      )}
      <Verdict tone={correct ? 'right' : 'shown'} title={correct ? 'Right' : 'The answer'}>
        {answer && (
          <p className="mt-1">
            {hasKana(answer) ? <Ja className="text-base">{answer}</Ja> : answer}
          </p>
        )}
        <p className="mt-1">
          <Rich text={q.explain} />
        </p>
      </Verdict>
    </div>
  );
}

/**
 * A form typed in romaji or kana (spacing and case free), with the forms that
 * mean the same taken too (じゃありません for じゃないです). In a lesson a
 * wrong answer can be typed again, twice; in practice the first one counts.
 */
export function TypeQuestion({ spec, mode, active, effects, onDone }: { spec: TypeSpec; mode: QuestionMode; active: boolean; effects: boolean; onDone: (outcome: Outcome) => void }) {
  const hints = spec.hints ?? [];
  const [typed, setTyped] = useState('');
  const [tries, setTries] = useState(0);
  const [hintsShown, setHintsShown] = useState(spec.support === 'guided' && hints.length > 0 ? 1 : 0);
  const [asked, setAsked] = useState(false);
  const [state, setState] = useState<'open' | 'wrong' | 'right' | 'shown'>('open');
  const [first, setFirst] = useState<Outcome | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  const [matched, setMatched] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const editable = state === 'open' || state === 'wrong';
  const finished = state === 'right' || state === 'shown';

  const finish = (outcome: Outcome, end: 'right' | 'shown') => {
    setState(end);
    onDone(outcome);
  };
  const check = () => {
    if (!editable || !typed.trim()) return;
    const form = matchTypedForm(spec.answer, typed);
    const right = form !== null;
    const outcome = first ?? { correct: right && !asked, answer: typed.trim(), missed: right ? [] : [0] };
    if (!first) setFirst(outcome);
    setTries((t) => t + 1);
    if (effects) sfx.play(right ? 'right' : 'wrong');
    setWhy(right ? null : typedWhy(spec, typed));
    if (right) {
      setMatched(form);
      finish(outcome, 'right');
    } else if (mode === 'practice' || tries + 1 >= TRIES) finish(outcome, 'shown');
    else {
      setState('wrong');
      input.current?.select();
    }
  };
  const show = () => {
    setAsked(true);
    finish(first ?? { correct: false, answer: typed.trim() || '?', missed: [0] }, 'shown');
  };
  const wordBlank = spec.shown.includes('＿[');
  const solved = solvedTyped(spec.shown, spec.answer);
  const other = matched !== null && matched !== spec.answer ? matched : null;
  const romaji = typedForms(spec.answer)[0]!.romaji;
  return (
    <div className="flex w-full flex-col items-center gap-3 text-center">
      <div className="flex min-h-24 w-full flex-col items-center justify-center gap-1 rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700">
        {finished && solved ? (
          <MarkedText text={solved} className="text-2xl" />
        ) : hasKana(spec.shown) ? (
          <MarkedText text={spec.shown.replace('＿', '＿＿＿')} className="text-2xl" />
        ) : (
          <p className="text-3xl font-semibold tabular-nums">{spec.shown}</p>
        )}
        {spec.en && <p className="text-sm text-stone-500 dark:text-stone-400">{spec.en}</p>}
      </div>
      <form
        className="flex w-full flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          check();
        }}
      >
        <label className="w-full">
          <span className="sr-only">Your answer, in romaji or kana</span>
          <input
            ref={input}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            readOnly={!editable || !active}
            autoFocus={active}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="done"
            lang="en"
            placeholder="romaji or kana"
            className={`min-h-14 w-full rounded-2xl px-4 text-center text-2xl placeholder:text-stone-300 focus:outline-none dark:placeholder:text-stone-600 ${
              state === 'right'
                ? 'bg-emerald-50 ring-2 ring-emerald-500 dark:bg-emerald-900/30'
                : state === 'shown' || state === 'wrong'
                  ? 'bg-red-50 ring-2 ring-red-400 dark:bg-red-900/30'
                  : 'bg-white ring-1 ring-stone-300 focus:ring-2 focus:ring-accent-600 dark:bg-stone-800 dark:ring-stone-600'
            }`}
          />
        </label>
        {editable && (
          <Button type="submit" disabled={!typed.trim()} className="w-full">
            Check <KeyHint>Enter</KeyHint>
          </Button>
        )}
      </form>
      {state === 'wrong' && (
        <Verdict tone="wrong" title="Not quite">
          <p className="mt-1">{why ? <Rich text={why} /> : 'Change it and check again, or take a hint.'}</p>
        </Verdict>
      )}
      {editable && mode === 'learn' && <HintBar hints={hints} shownCount={hintsShown} onHint={() => (setHintsShown((n) => n + 1), setAsked(true))} onShow={show} />}
      {editable && mode === 'practice' && (
        <button type="button" onClick={show} className="text-sm text-stone-500 underline-offset-4 hover:underline dark:text-stone-400">
          I don’t know
        </button>
      )}
      {finished && (
        <Verdict tone={state === 'right' ? 'right' : mode === 'practice' ? 'wrong' : 'shown'} title={state === 'right' ? (tries === 1 && !asked ? 'Right' : 'Right this time') : mode === 'practice' ? 'Not quite' : 'The answer'}>
          {state === 'shown' && why && (
            <p className="mt-1">
              <Rich text={why} />
            </p>
          )}
          {/* A sentence shows its ending filled in; a number or a word to say gets it here, with its romaji. */}
          {(!solved || wordBlank) && (
            <p className="mt-1">
              <Ja className="text-base">{spec.answer}</Ja> <span className="text-stone-500 dark:text-stone-400">({romaji})</span>
            </p>
          )}
          {other && (
            <p className="mt-1">
              <Ja>{other}</Ja> is right too: it means the same, a little more formally.
            </p>
          )}
          {spec.explain && (
            <p className="mt-1">
              <Rich text={spec.explain} />
            </p>
          )}
        </Verdict>
      )}
    </div>
  );
}

// ---- Pick the answer ----

export interface PickOption {
  /** Japanese (marked) or English. */
  text: string;
  right: boolean;
  /** For a wrong one: why it isn't that. */
  why?: string;
}

/**
 * A prompt (a situation in English, a sentence in Japanese) and a few
 * options, of which the first pick counts; a wrong one is explained.
 */
export function PickQuestion({ context, ja, options, active, effects, onDone }: { context?: string; ja?: Marked; options: readonly PickOption[]; active: boolean; effects: boolean; onDone: (outcome: Outcome) => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const pick = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    const right = options[i]!.right;
    if (effects) sfx.play(right ? 'right' : 'wrong');
    onDone({ correct: right, answer: options[i]!.text, missed: right ? [] : [0] });
  };
  useStepKeys((key) => {
    if (!active || picked !== null || !/^[1-9]$/.test(key)) return;
    if (options[Number(key) - 1]) pick(Number(key) - 1);
  });
  const chosen = picked === null ? null : options[picked]!;
  return (
    <div className="flex w-full flex-col items-center gap-3 text-center">
      <div className="flex min-h-24 w-full flex-col items-center justify-center gap-2 rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700">
        {context && <p className="text-stone-600 dark:text-stone-300">{context}</p>}
        {ja && <MarkedText text={ja} className="text-2xl" />}
      </div>
      <div className="flex w-full flex-col gap-2">
        {options.map((o, i) => {
          const look =
            picked === null
              ? 'bg-white ring-1 ring-stone-300 hover:bg-stone-100 dark:bg-stone-800 dark:ring-stone-600 dark:hover:bg-stone-700'
              : o.right
                ? 'bg-emerald-100 ring-2 ring-emerald-600 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100'
                : i === picked
                  ? 'bg-red-100 ring-2 ring-red-600 text-red-900 dark:bg-red-900/50 dark:text-red-100'
                  : 'bg-white ring-1 ring-stone-200 opacity-60 dark:bg-stone-800 dark:ring-stone-700';
          return (
            <button key={i} type="button" disabled={picked !== null} onClick={() => pick(i)} className={`relative flex min-h-12 items-center justify-center rounded-xl px-4 py-2 transition-colors ${look}`}>
              {isJapanese(o.text) ? <MarkedText text={o.text} className="text-xl" /> : <span>{o.text}</span>}
              <span className="absolute top-1 right-2 hidden text-[0.65rem] text-stone-400 lg:block">{i + 1}</span>
            </button>
          );
        })}
      </div>
      {chosen && (
        <Verdict tone={chosen.right ? 'right' : 'wrong'} title={chosen.right ? 'Right' : 'Not quite'}>
          {chosen.why && (
            <p className="mt-1">
              <Rich text={chosen.why} />
            </p>
          )}
        </Verdict>
      )}
    </div>
  );
}

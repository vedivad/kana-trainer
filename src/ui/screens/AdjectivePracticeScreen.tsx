import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { db } from '../../db/instance.ts';
import { getAdjectiveAttempts } from '../../db/repo.ts';
import {
  type Adjective,
  type AdjectiveForm,
  type AdjectiveLevel,
  type AdjectivePiece,
  type AdjectiveQuestion,
  type Cue,
  ADJECTIVES_ALL,
  ADJECTIVE_FORMS,
  ADJECTIVE_LEVELS,
  DEGREE_CUES,
  FORM_INFO,
  LEVEL_SCOPE,
  TIME_CUES,
  adjectiveById,
  conjugate,
} from '../../engine/adjectives.ts';
import { ADJECTIVES } from '../../engine/config.ts';
import type { AdjectiveAttemptRecord } from '../../types.ts';
import { ADJECTIVE_LEVEL_INFO, loadAdjectiveLevel, saveAdjectiveLevel } from '../adjectiveLevels.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { DrillHeader, Ja, LevelChips } from '../components/Drill.tsx';
import { Peek } from '../components/Peek.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { type FromPoint, CARD, NOTE, PROMPT, recentScore, useAnsweredKeys } from '../drill.ts';
import { navigate } from '../router.ts';
import { type AdjectiveFeedback, type AdjectiveItem, type AdjectiveView, AdjectivePracticeController } from '../state/AdjectivePracticeController.ts';
import { useRoundSounds } from '../useRoundSounds.ts';

type Active = Extract<AdjectiveView, { status: 'active' }>;

/** The adjectives the rules are shown on. */
const EXAMPLE = { i: adjectiveById('takai')!, na: adjectiveById('shizuka')!, yo: adjectiveById('ii')! };

/**
 * Adjective forms: pick a level, then rounds of adjectives to change into the
 * form asked for and sentences whose cue words decide the form.
 */
export function AdjectivePracticeScreen({ point }: { point?: FromPoint<AdjectiveLevel> } = {}) {
  const [level, setLevel] = useState<AdjectiveLevel>(() => point?.level ?? loadAdjectiveLevel());
  /** Null on the start page; counts rounds, so each gets a fresh controller. From a point of the course a round starts at once. */
  const [round, setRound] = useState<number | null>(point ? 1 : null);
  const home = point?.back ?? '#/language';
  const [controller, setController] = useState<AdjectivePracticeController | null>(null);
  const [forms, setForms] = useState(false);

  useEffect(() => {
    if (round === null) return;
    let cancelled = false;
    AdjectivePracticeController.start(db, level).then((c) => !cancelled && setController(c), console.error);
    return () => {
      cancelled = true;
    };
  }, [round, level]);

  const flush = () => controller?.flush() ?? Promise.resolve();
  const exit = () => void flush().then(() => navigate(home));
  const choose = useCallback(
    (next: AdjectiveLevel) => {
      // The level remembered is the drill's own, not the one a point brought.
      if (!point) saveAdjectiveLevel(next);
      setLevel(next);
    },
    [point],
  );
  const start = useCallback(
    (next: AdjectiveLevel) => {
      choose(next);
      setController(null);
      setRound((r) => (r ?? 0) + 1);
    },
    [choose],
  );
  const toLevels = () =>
    void flush().then(() => {
      if (point) return navigate(home);
      setController(null);
      setRound(null);
    });
  const showForms = useCallback(() => setForms(true), []);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 pt-3 pb-6">
      {round === null ? (
        <>
          <DrillHeader title="Adjectives" onExit={exit} onForms={showForms} />
          <Start level={level} onLevel={choose} onStart={start} paused={forms} />
        </>
      ) : controller ? (
        <Round key={round} controller={controller} onExit={exit} onLevels={toLevels} onStart={start} onForms={showForms} fromPoint={point !== undefined} />
      ) : (
        <>
          <DrillHeader title="Adjectives" onExit={exit} />
          <p className="m-auto text-stone-500 dark:text-stone-400">Loading…</p>
        </>
      )}
      {forms && (
        <Sheet title="All forms" onClose={() => setForms(false)}>
          <AllForms />
        </Sheet>
      )}
    </main>
  );
}

// ---- Start: the level, and its rule ----

const RULES: Record<AdjectiveLevel, { heading: string; tables: readonly Adjective[]; note: React.ReactNode }> = {
  iNow: {
    heading: 'New at this level: the い becomes くない',
    tables: [EXAMPLE.i],
    note: (
      <>
        The adjective itself changes; <Ja>です</Ja> only makes it polite. One exception: <Ja>いい</Ja> (good) becomes <Ja>よくない</Ja>.
      </>
    ),
  },
  iPast: {
    heading: 'New at this level: かった and くなかった',
    tables: [EXAMPLE.i],
    note: (
      <>
        The adjective carries the past, so <Ja>です</Ja> stays: never <Ja>たかいでした</Ja>. <Ja>いい</Ja> becomes <Ja>よかった</Ja> and <Ja>よくなかった</Ja>.
      </>
    ),
  },
  na: {
    heading: 'New at this level: the adjective stays, です changes',
    tables: [EXAMPLE.na],
    note: (
      <>
        Careful: <Ja>きれい</Ja> and <Ja>きらい</Ja> end in <Ja>い</Ja> but belong here, so <Ja>きれいじゃないです</Ja>.
      </>
    ),
  },
  mixed: {
    heading: 'Both kinds, chosen by the words around the adjective',
    tables: [EXAMPLE.i, EXAMPLE.na],
    note: (
      <>
        <Ja>きのう</Ja> and <Ja>せんしゅう</Ja> need the past; <Ja>あまり</Ja> and <Ja>ぜんぜん</Ja> need the negative; <Ja>とても</Ja> and <Ja>すごく</Ja> go with the positive.
      </>
    ),
  },
};

function Start({
  level,
  onLevel,
  onStart,
  paused,
}: {
  level: AdjectiveLevel;
  onLevel: (level: AdjectiveLevel) => void;
  onStart: (level: AdjectiveLevel) => void;
  /** A sheet is open over the page: keys go to it. */
  paused: boolean;
}) {
  const [attempts, setAttempts] = useState<AdjectiveAttemptRecord[]>([]);
  useEffect(() => {
    let cancelled = false;
    getAdjectiveAttempts(db).then((a) => !cancelled && setAttempts(a), console.error);
    return () => {
      cancelled = true;
    };
  }, []);

  // Enter starts; 1–4 and the arrow keys choose the level.
  useEffect(() => {
    if (paused) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const index = ADJECTIVE_LEVELS.indexOf(level);
      const picked = e.key === 'ArrowLeft' ? ADJECTIVE_LEVELS[index - 1] : e.key === 'ArrowRight' ? ADJECTIVE_LEVELS[index + 1] : ADJECTIVE_LEVELS[Number(e.key) - 1];
      if (picked) onLevel(picked);
      else if (e.key === 'Enter' && !(e.target as HTMLElement | null)?.closest('button, a')) onStart(level);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paused, level, onLevel, onStart]);

  const { name, example } = ADJECTIVE_LEVEL_INFO[level];
  const score = recentScore(attempts, level, ADJECTIVES);
  const rule = RULES[level];
  return (
    <div className="flex flex-1 flex-col gap-4 pt-1">
      <div className="text-center">
        <p className="text-2xl font-semibold">What is it like?</p>
        <p className="text-stone-500 dark:text-stone-400">
          <Ja wrap>どうですか</Ja>
        </p>
      </div>
      <div className="flex flex-col items-center gap-3">
        <LevelChips
          levels={ADJECTIVE_LEVELS.map((id) => ({ id, name: ADJECTIVE_LEVEL_INFO[id].name, passed: recentScore(attempts, id, ADJECTIVES)?.passed ?? false }))}
          selected={level}
          onSelect={onLevel}
        />
        <div className="mt-1 text-center">
          <p className="font-medium">{name}</p>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            <Ja>{example}</Ja>
            {score && ` · last ${score.total}: ${score.right} right`}
          </p>
        </div>
      </div>
      <section className={CARD} aria-label="The rule at this level">
        <h2 className="px-1 text-sm text-stone-500 dark:text-stone-400">{rule.heading}</h2>
        {rule.tables.map((adjective) => (
          <FormTable key={adjective.id} adjective={adjective} shown={LEVEL_SCOPE[level].forms} />
        ))}
        <p className={NOTE}>{rule.note}</p>
      </section>
      <Button onClick={() => onStart(level)} className="mt-auto">
        Start <KeyHint>Enter</KeyHint>
      </Button>
    </div>
  );
}

/** The four forms of an adjective, now and past by yes and no; forms outside `shown` are dimmed. */
function FormTable({ adjective, shown = ADJECTIVE_FORMS }: { adjective: Adjective; shown?: readonly AdjectiveForm[] }) {
  const cell = (form: AdjectiveForm) => {
    const piece = conjugate(adjective, form);
    return (
      <div key={form} className={`flex flex-col items-center px-1 py-2 text-center ${shown.includes(form) ? '' : 'opacity-40'}`}>
        <FormKana piece={piece} className="whitespace-nowrap sm:text-lg" />
        <span className="text-xs text-stone-500 dark:text-stone-400">{piece.romaji}</span>
        <span className="text-xs text-stone-500 dark:text-stone-400">{piece.meaning}</span>
      </div>
    );
  };
  const label = 'text-xs text-stone-500 dark:text-stone-400';
  return (
    <div className="mt-2 grid grid-cols-[auto_1fr_1fr] items-center gap-x-2 gap-y-1">
      <span />
      <span className={`${label} text-center`}>yes</span>
      <span className={`${label} text-center`}>no</span>
      <span className={label}>now</span>
      {cell('now')}
      {cell('negative')}
      <span className={label}>past</span>
      {cell('past')}
      {cell('pastNegative')}
    </div>
  );
}

/** An adjective form with the part its form changes in the accent colour. */
function FormKana({ piece, className = '' }: { piece: AdjectivePiece; className?: string }) {
  return (
    <span className={`font-kana ${className}`} lang="ja">
      <Peek romaji={piece.romaji}>
        {piece.head}
        <span className="font-semibold text-accent-700 dark:text-accent-300">{piece.change}</span>
        {piece.tail}
      </Peek>
    </span>
  );
}

function WordList({ title, words }: { title: string; words: readonly { key: string; kana: string; meaning: string }[] }) {
  return (
    <div className={CARD}>
      <h3 className="px-1 text-sm font-semibold">{title}</h3>
      <ul className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 px-1">
        {words.map((w) => (
          <li key={w.key} className="flex items-baseline justify-between gap-2">
            <Ja>{w.kana}</Ja>
            <span className="text-right text-xs text-stone-500 dark:text-stone-400">{w.meaning}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const asWords = (kind: Adjective['kind']) => ADJECTIVES_ALL.filter((a) => a.kind === kind).map((a) => ({ key: a.id, kana: a.kana, meaning: a.meaning }));
const cueWords = (cues: readonly Cue[]) => cues.map((c) => ({ key: c.key, kana: c.kana, meaning: c.meaning }));

/** The whole reference, in a sheet: both kinds' forms, いい, the cue words and the adjectives. */
function AllForms() {
  return (
    <div className="flex flex-col gap-3">
      <div className={CARD}>
        <h3 className="px-1 text-sm font-semibold">い-adjectives: the い changes</h3>
        <FormTable adjective={EXAMPLE.i} />
      </div>
      <div className={CARD}>
        <h3 className="px-1 text-sm font-semibold">The exception: いい is built on よ</h3>
        <FormTable adjective={EXAMPLE.yo} />
        <p className={NOTE}>
          <Ja>かっこいい</Ja> (cool) changes the same way: <Ja>かっこよくない</Ja>.
        </p>
      </div>
      <div className={CARD}>
        <h3 className="px-1 text-sm font-semibold">な-adjectives: です changes</h3>
        <FormTable adjective={EXAMPLE.na} />
        <p className={NOTE}>
          Also right for “isn’t”: <Ja>たかくありません</Ja> and <Ja>しずかじゃありません</Ja>.
        </p>
      </div>
      <WordList title="Words that need the past" words={cueWords(TIME_CUES.past)} />
      <WordList title="Words that need the negative" words={cueWords(DEGREE_CUES.negative)} />
      <WordList title="Words that go with the positive" words={cueWords(DEGREE_CUES.positive)} />
      <WordList title="い-adjectives" words={asWords('i')} />
      <WordList title="な-adjectives" words={asWords('na')} />
    </div>
  );
}

// ---- A round ----

function Round({
  controller,
  onExit,
  onLevels,
  onStart,
  onForms,
  fromPoint,
}: {
  controller: AdjectivePracticeController;
  onExit: () => void;
  onLevels: () => void;
  onStart: (level: AdjectiveLevel) => void;
  onForms: () => void;
  fromPoint: boolean;
}) {
  const view = useSyncExternalStore(controller.subscribe, controller.getView);
  useRoundSounds(view.status === 'active' ? view.feedback?.grade ?? null : null, view.status === 'done', view.audio.effects);
  return (
    <>
      <DrillHeader
        title="Adjectives"
        onExit={onExit}
        levelName={ADJECTIVE_LEVEL_INFO[view.level].name}
        progress={view.status === 'active' ? { value: view.position, max: view.total } : undefined}
      />
      {view.status === 'active' && <Step key={view.position} view={view} controller={controller} onForms={onForms} />}
      {view.status === 'done' && <Summary view={view} onLevels={onLevels} onStart={onStart} fromPoint={fromPoint} />}
    </>
  );
}

const ANSWER_BOX = {
  idle: 'bg-white ring-1 ring-stone-300 dark:bg-stone-800 dark:ring-stone-600',
  correct: 'bg-emerald-100 text-emerald-900 ring-2 ring-emerald-600 dark:bg-emerald-900/50 dark:text-emerald-100',
  wrong: 'bg-red-100 text-red-900 ring-2 ring-red-600 dark:bg-red-900/50 dark:text-red-100',
} as const;

/** A sentence question's words in order; the adjective's place is after the last one. */
/** The words in front of the adjective; `attached`: it ends in a particle (とけいは), which a peek reads apart. */
function sentenceWords(q: AdjectiveQuestion): { kana: string; meaning: string; attached?: boolean }[] {
  return [...(q.time ? [q.time] : []), { ...q.adjective.topic, attached: true }, ...(q.degree ? [q.degree] : [])];
}

const noop = () => {};

function Step({ view, controller, onForms }: { view: Active; controller: AdjectivePracticeController; onForms: () => void }) {
  const { item, feedback } = view;
  const { question, piece } = item;
  const [typed, setTyped] = useState('');
  const next = useCallback(() => controller.next(), [controller]);
  useAnsweredKeys(feedback !== null, noop, next);
  const shown = conjugate(question.adjective, question.from ?? 'now');

  return (
    <div className="flex flex-1 flex-col">
      <form
        className="flex flex-col items-center gap-3 pt-4 text-center"
        onSubmit={(e) => {
          e.preventDefault();
          if (!feedback && typed.trim()) controller.submit(typed);
        }}
      >
        <p className={PROMPT}>{question.mode === 'change' ? 'Change it' : 'Finish the sentence'}</p>
        <div className="flex min-h-32 w-full flex-col items-center justify-center gap-2 rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700">
          {question.mode === 'change' ? (
            <>
              <FormKana piece={shown} className="text-3xl" />
              <p className="text-sm text-stone-500 dark:text-stone-400">{shown.meaning}</p>
              <p className="rounded-full bg-accent-100 px-3 py-1 text-sm text-accent-800 dark:bg-accent-900/40 dark:text-accent-100">
                → {piece.meaning} · {FORM_INFO[question.target].label}
              </p>
            </>
          ) : (
            <>
              <p className="flex flex-wrap items-baseline justify-center gap-x-[0.5em] gap-y-1 font-kana text-2xl" lang="ja">
                {sentenceWords(question).map((w, i) => (
                  <Ja key={i} attached={w.attached}>{w.kana}</Ja>
                ))}
                <span className="text-accent-700 dark:text-accent-300">＿＿＿</span>
              </p>
              <p className="text-sm text-stone-500 dark:text-stone-400">
                <Ja>{question.adjective.kana}</Ja> · {question.adjective.meaning}. Type it with <Ja>です</Ja>.
              </p>
            </>
          )}
        </div>
        <label className="w-full">
          <span className="sr-only">The adjective in romaji</span>
          <input
            value={feedback ? feedback.answer : typed}
            onChange={(e) => setTyped(e.target.value)}
            readOnly={feedback !== null}
            autoFocus
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="done"
            lang="en"
            placeholder="romaji"
            className={`min-h-14 w-full rounded-2xl px-4 text-center text-2xl placeholder:text-stone-300 focus:outline-none dark:placeholder:text-stone-600 ${
              !feedback ? `${ANSWER_BOX.idle} focus:ring-2 focus:ring-accent-600` : feedback.grade.correct ? ANSWER_BOX.correct : ANSWER_BOX.wrong
            }`}
          />
        </label>
        {!feedback && (
          <div className="grid w-full grid-cols-2 gap-3">
            <Button type="button" variant="secondary" onClick={() => controller.dontKnow()}>
              I don’t know
            </Button>
            <Button type="submit" disabled={!typed.trim()}>
              Check <KeyHint>Enter</KeyHint>
            </Button>
          </div>
        )}
      </form>
      {feedback && <Answer item={item} feedback={feedback} onForms={onForms} onNext={next} />}
    </div>
  );
}

/** What to say about an answer: the mistake it made, the cue word it ignored, or how a right one differs from the form shown. */
function remarks(item: AdjectiveItem, feedback: AdjectiveFeedback): string[] {
  const { question, piece } = item;
  const { adjective } = question;
  const { grade } = feedback;
  if (grade.note === 'other') return [`Also right. In the course: ${piece.kana}.`];
  if (grade.note === 'plain') return ['Right, in the plain style. です makes it polite.'];
  if (grade.mistake === 'irregular') return [`${adjective.kana} is built on よ in every form but this one.`];
  if (grade.mistake === 'kind') {
    return [
      adjective.kind === 'i'
        ? `${adjective.kana} is an い-adjective: its い changes, and です stays です.`
        : `${adjective.kana} is a な-adjective: it stays as it is, and です changes.`,
    ];
  }
  if (grade.typed === null || grade.correct) return [];
  if (question.mode === 'change') return [`You typed “${conjugate(adjective, grade.typed).meaning}”.`];
  const want = FORM_INFO[question.target];
  const out: string[] = [];
  if (grade.tense) out.push(question.time ? `${question.time.kana} (${question.time.meaning}) ${want.past ? 'needs the past' : 'isn’t past'}.` : 'Nothing here is past.');
  if (grade.polarity) {
    out.push(question.degree ? `${question.degree.kana} (${question.degree.meaning}) ${want.negative ? 'needs the negative' : 'goes with the positive'}.` : 'Nothing here makes it negative.');
  }
  return out;
}

/** After answering: the verdict, the form taken apart, a remark, a sentence's words and Next. */
function Answer({ item, feedback, onForms, onNext }: { item: AdjectiveItem; feedback: AdjectiveFeedback; onForms: () => void; onNext: () => void }) {
  const { question, piece } = item;
  const { correct, note } = feedback.grade;
  return (
    <div className="mt-4 flex flex-col items-center gap-2.5 text-center" aria-live="polite">
      <p className={`font-medium ${correct ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
        {correct ? 'Correct' : feedback.answer === '' ? 'It’s' : 'Not quite, it’s'}
      </p>
      <div>
        <FormKana piece={piece} className="text-3xl" />
        <p className="text-lg text-stone-600 dark:text-stone-300">{piece.romaji}</p>
        <p className="text-sm text-stone-500 dark:text-stone-400">
          {piece.meaning} ·{' '}
          <Ja>{piece.written}</Ja>
        </p>
      </div>
      {remarks(item, feedback).map((remark) => (
        <p key={remark} className={`text-sm ${note ? 'text-stone-600 dark:text-stone-300' : 'text-red-700 dark:text-red-400'}`}>
          <Ja wrap>{remark}</Ja>
        </p>
      ))}
      {question.mode === 'sentence' && (
        <ul className="w-full divide-y divide-stone-200 rounded-2xl bg-white text-left ring-1 ring-stone-200 dark:divide-stone-700 dark:bg-stone-800 dark:ring-stone-700">
          {[...sentenceWords(question), { kana: piece.kana, meaning: piece.meaning }].map((w, i) => (
            <li key={i} className="flex items-baseline justify-between gap-3 px-4 py-1.5">
              <Ja className="text-lg">{w.kana}</Ja>
              <span className="text-sm text-stone-500 dark:text-stone-400">{w.meaning}</span>
            </li>
          ))}
        </ul>
      )}
      {!correct && (
        <button type="button" onClick={onForms} className="text-sm text-accent-700 underline-offset-4 hover:underline dark:text-accent-400">
          See all forms
        </button>
      )}
      <Button onClick={onNext} className="mt-1 w-full" autoFocus>
        Next <KeyHint>Enter</KeyHint>
      </Button>
    </div>
  );
}

/** `fromPoint`: opened from a point of the grammar course, so no next level, and "Done" leads back to the point. */
function Summary({
  view,
  onLevels,
  onStart,
  fromPoint,
}: {
  view: Extract<AdjectiveView, { status: 'done' }>;
  onLevels: () => void;
  onStart: (level: AdjectiveLevel) => void;
  fromPoint: boolean;
}) {
  const correct = view.results.filter((r) => r.correct).length;
  const next = ADJECTIVE_LEVELS[ADJECTIVE_LEVELS.indexOf(view.level) + 1];
  const levelUp = !fromPoint && next !== undefined && correct >= ADJECTIVES.levelUpScore;
  return (
    <div className="flex flex-1 flex-col gap-5 pt-6">
      <div className="text-center">
        <p className="text-3xl font-semibold">
          {correct} of {view.results.length} right
        </p>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          {ADJECTIVE_LEVEL_INFO[view.level].name}
          {levelUp && `. Ready for the next level: ${ADJECTIVE_LEVEL_INFO[next].name}.`}
        </p>
      </div>
      <ul className="flex flex-col divide-y divide-stone-200 rounded-2xl bg-white ring-1 ring-stone-200 dark:divide-stone-700 dark:bg-stone-800 dark:ring-stone-700">
        {view.results.map(({ item, correct: ok }, i) => (
          <li key={i} className="flex items-center gap-3 px-4 py-2">
            <span className={ok ? 'text-emerald-600' : 'text-red-600'} aria-label={ok ? 'right' : 'wrong'}>
              {ok ? '✓' : '✗'}
            </span>
            <FormKana piece={item.piece} className="min-w-0 flex-1 text-lg" />
            <span className="shrink-0 text-sm text-stone-500 dark:text-stone-400">{item.piece.meaning}</span>
          </li>
        ))}
      </ul>
      <div className="mt-auto flex flex-col gap-3">
        {levelUp && (
          <Button onClick={() => onStart(next)} autoFocus>
            Next level: {ADJECTIVE_LEVEL_INFO[next].name}
          </Button>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" onClick={onLevels}>
            {fromPoint ? 'Done' : 'Levels'}
          </Button>
          <Button variant={levelUp ? 'secondary' : 'primary'} onClick={() => onStart(view.level)} autoFocus={!levelUp}>
            Another round
          </Button>
        </div>
      </div>
    </div>
  );
}

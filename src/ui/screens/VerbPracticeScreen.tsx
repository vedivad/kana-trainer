import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { db } from '../../db/instance.ts';
import { getVerbAttempts } from '../../db/repo.ts';
import { VERBS } from '../../engine/config.ts';
import {
  type Cue,
  type VerbForm,
  type VerbLevel,
  type VerbPiece,
  type VerbQuestion,
  FORM_INFO,
  LEVEL_FORMS,
  NEGATIVE_CUES,
  TIME_CUES,
  VERBS_ALL,
  VERB_FORMS,
  VERB_LEVELS,
  conjugate,
  verbById,
} from '../../engine/verbs.ts';
import type { VerbAttemptRecord } from '../../types.ts';
import { hasClips, playClips } from '../audio.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { DrillHeader, Ja, LevelChips } from '../components/Drill.tsx';
import { Peek } from '../components/Peek.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { SpeakerButton } from '../components/SpeakerButton.tsx';
import { CARD, NOTE, PROMPT, recentScore, useAnsweredKeys } from '../drill.ts';
import { navigate } from '../router.ts';
import { type VerbFeedback, type VerbItem, type VerbView, VerbPracticeController } from '../state/VerbPracticeController.ts';
import { useAudioEnabled } from '../state/useAudioEnabled.ts';
import { VERB_LEVEL_INFO, loadVerbLevel, saveVerbLevel } from '../verbLevels.ts';
import { useRoundSounds } from '../useRoundSounds.ts';

type Active = Extract<VerbView, { status: 'active' }>;

/** The verb the rules are shown on. */
const EXAMPLE = verbById('tabemasu')!;

/**
 * Verb forms: pick a level, then rounds of verbs to change into the form asked
 * for and sentences whose cue words decide the form.
 */
export function VerbPracticeScreen() {
  const [level, setLevel] = useState<VerbLevel>(loadVerbLevel);
  /** Null on the start page; counts rounds, so each gets a fresh controller. */
  const [round, setRound] = useState<number | null>(null);
  const [controller, setController] = useState<VerbPracticeController | null>(null);
  const [forms, setForms] = useState(false);
  const audioEnabled = useAudioEnabled();

  useEffect(() => {
    if (round === null) return;
    let cancelled = false;
    VerbPracticeController.start(db, level).then((c) => !cancelled && setController(c), console.error);
    return () => {
      cancelled = true;
    };
  }, [round, level]);

  const flush = () => controller?.flush() ?? Promise.resolve();
  const exit = () => void flush().then(() => navigate('#/language'));
  const choose = useCallback((next: VerbLevel) => {
    saveVerbLevel(next);
    setLevel(next);
  }, []);
  const start = useCallback(
    (next: VerbLevel) => {
      choose(next);
      setController(null);
      setRound((r) => (r ?? 0) + 1);
    },
    [choose],
  );
  const toLevels = () =>
    void flush().then(() => {
      setController(null);
      setRound(null);
    });
  const showForms = useCallback(() => setForms(true), []);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 pt-3 pb-6">
      {round === null ? (
        <>
          <DrillHeader title="Verbs" onExit={exit} onForms={showForms} />
          <Start level={level} onLevel={choose} onStart={start} audioEnabled={audioEnabled} paused={forms} />
        </>
      ) : controller ? (
        <Round key={round} controller={controller} onExit={exit} onLevels={toLevels} onStart={start} onForms={showForms} />
      ) : (
        <>
          <DrillHeader title="Verbs" onExit={exit} />
          <p className="m-auto text-stone-500 dark:text-stone-400">Loading…</p>
        </>
      )}
      {forms && (
        <Sheet title="All forms" onClose={() => setForms(false)}>
          <AllForms audioEnabled={audioEnabled} />
        </Sheet>
      )}
    </main>
  );
}

// ---- Start: the level, and its rule ----

function Start({
  level,
  onLevel,
  onStart,
  audioEnabled,
  paused,
}: {
  level: VerbLevel;
  onLevel: (level: VerbLevel) => void;
  onStart: (level: VerbLevel) => void;
  audioEnabled: boolean;
  /** A sheet is open over the page: keys go to it. */
  paused: boolean;
}) {
  const [attempts, setAttempts] = useState<VerbAttemptRecord[]>([]);
  useEffect(() => {
    let cancelled = false;
    getVerbAttempts(db).then((a) => !cancelled && setAttempts(a), console.error);
    return () => {
      cancelled = true;
    };
  }, []);

  // Enter starts; 1–3 and the arrow keys choose the level.
  useEffect(() => {
    if (paused) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const index = VERB_LEVELS.indexOf(level);
      const picked = e.key === 'ArrowLeft' ? VERB_LEVELS[index - 1] : e.key === 'ArrowRight' ? VERB_LEVELS[index + 1] : VERB_LEVELS[Number(e.key) - 1];
      if (picked) onLevel(picked);
      else if (e.key === 'Enter' && !(e.target as HTMLElement | null)?.closest('button, a')) onStart(level);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paused, level, onLevel, onStart]);

  const { name, example } = VERB_LEVEL_INFO[level];
  const score = recentScore(attempts, level, VERBS);
  return (
    <div className="flex flex-1 flex-col gap-4 pt-1">
      <div className="text-center">
        <p className="text-2xl font-semibold">Which form?</p>
        <p className="text-stone-500 dark:text-stone-400">
          <Ja wrap>なにを しますか</Ja>
        </p>
      </div>
      <div className="flex flex-col items-center gap-3">
        <LevelChips
          levels={VERB_LEVELS.map((id) => ({ id, name: VERB_LEVEL_INFO[id].name, passed: recentScore(attempts, id, VERBS)?.passed ?? false }))}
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
        <h2 className="px-1 text-sm text-stone-500 dark:text-stone-400">
          {level === 'all' ? 'All four endings, chosen by the words around the verb' : 'New at this level: two endings'}
        </h2>
        <FormTable shown={LEVEL_FORMS[level]} audioEnabled={audioEnabled} />
        <p className={NOTE}>
          {level === 'all' ? (
            <>
              <Ja>きのう</Ja> and <Ja>せんしゅう</Ja> need the past; <Ja>あまり</Ja> and <Ja>ぜんぜん</Ja> need the negative.
            </>
          ) : (
            <>
              Only the ending changes, and it is the same for every verb and every person: <Ja>たべます</Ja> is “I eat”, “you eat” and “they eat”.
            </>
          )}
        </p>
      </section>
      <Button onClick={() => onStart(level)} className="mt-auto">
        Start <KeyHint>Enter</KeyHint>
      </Button>
    </div>
  );
}

/** The four forms of the example verb, now and past by yes and no; forms outside `shown` are dimmed. Tap to hear. */
function FormTable({ shown, audioEnabled }: { shown: readonly VerbForm[]; audioEnabled: boolean }) {
  const cell = (form: VerbForm) => {
    const piece = conjugate(EXAMPLE, form);
    const playable = audioEnabled && hasClips([piece.id]);
    return (
      <button
        key={form}
        type="button"
        disabled={!playable}
        onClick={() => playClips([piece.id])}
        className={`flex flex-col items-center rounded-xl px-1 py-2 text-center ${shown.includes(form) ? '' : 'opacity-40'} ${playable ? 'hover:bg-stone-100 dark:hover:bg-stone-700/60' : ''}`}
      >
        <FormKana piece={piece} className="whitespace-nowrap sm:text-lg" />
        <span className="text-xs text-stone-500 dark:text-stone-400">{piece.romaji}</span>
        <span className="text-xs text-stone-500 dark:text-stone-400">{piece.meaning}</span>
      </button>
    );
  };
  const label = 'text-xs text-stone-500 dark:text-stone-400';
  return (
    <div className="mt-2 grid grid-cols-[auto_1fr_1fr] items-center gap-x-2 gap-y-1">
      <span />
      <span className={`${label} text-center`}>yes</span>
      <span className={`${label} text-center`}>no</span>
      <span className={label}>now</span>
      {cell('masu')}
      {cell('masen')}
      <span className={label}>past</span>
      {cell('mashita')}
      {cell('masendeshita')}
    </div>
  );
}

/** A verb form with its ending in the accent colour. */
function FormKana({ piece, className = '' }: { piece: VerbPiece; className?: string }) {
  return (
    <span className={`font-kana ${className}`} lang="ja">
      <Peek romaji={piece.romaji}>
        {piece.stem}
        <span className="font-semibold text-accent-700 dark:text-accent-300">{piece.ending}</span>
      </Peek>
    </span>
  );
}

function CueList({ title, cues }: { title: string; cues: readonly Cue[] }) {
  return (
    <div className={CARD}>
      <h3 className="px-1 text-sm font-semibold">{title}</h3>
      <ul className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 px-1">
        {cues.map((c) => (
          <li key={c.key} className="flex items-baseline justify-between gap-2">
            <Ja>{c.kana}</Ja>
            <span className="text-xs text-stone-500 dark:text-stone-400">{c.meaning}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The whole reference, in a sheet: the four forms, the cue words and the verbs. */
function AllForms({ audioEnabled }: { audioEnabled: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      <div className={CARD}>
        <h3 className="px-1 text-sm font-semibold">The four polite forms</h3>
        <FormTable shown={VERB_FORMS} audioEnabled={audioEnabled} />
        <p className={NOTE}>The same endings on every verb, whoever does it. “Now” is also the future.</p>
      </div>
      <CueList title="Words that keep it now or future" cues={TIME_CUES.now} />
      <CueList title="Words that need the past" cues={TIME_CUES.past} />
      <CueList title="Words that need the negative" cues={NEGATIVE_CUES} />
      <div className={CARD}>
        <h3 className="px-1 text-sm font-semibold">The verbs</h3>
        <ul className="mt-1 grid grid-cols-1 gap-x-3 gap-y-1 px-1 sm:grid-cols-2">
          {VERBS_ALL.map((v) => (
            <li key={v.id} className="flex items-baseline justify-between gap-2">
              <Ja>{v.masu}</Ja>
              <span className="text-xs text-stone-500 dark:text-stone-400">{v.meaning[0]}</span>
            </li>
          ))}
        </ul>
      </div>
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
}: {
  controller: VerbPracticeController;
  onExit: () => void;
  onLevels: () => void;
  onStart: (level: VerbLevel) => void;
  onForms: () => void;
}) {
  const view = useSyncExternalStore(controller.subscribe, controller.getView);
  useRoundSounds(view.status === 'active' ? view.feedback?.grade ?? null : null, view.status === 'done', view.audio.effects);
  return (
    <>
      <DrillHeader
        title="Verbs"
        onExit={onExit}
        levelName={VERB_LEVEL_INFO[view.level].name}
        progress={view.status === 'active' ? { value: view.position, max: view.total } : undefined}
      />
      {view.status === 'active' && <Step key={view.position} view={view} controller={controller} onForms={onForms} />}
      {view.status === 'done' && <Summary view={view} onLevels={onLevels} onStart={onStart} />}
    </>
  );
}

const ANSWER_BOX = {
  idle: 'bg-white ring-1 ring-stone-300 dark:bg-stone-800 dark:ring-stone-600',
  correct: 'bg-emerald-100 text-emerald-900 ring-2 ring-emerald-600 dark:bg-emerald-900/50 dark:text-emerald-100',
  wrong: 'bg-red-100 text-red-900 ring-2 ring-red-600 dark:bg-red-900/50 dark:text-red-100',
} as const;

/** The words of a sentence question in front of the verb, in order. */
/** The words in front of the verb; `attached`: it ends in a particle (すしを), which a peek reads apart. */
function sentenceWords(q: VerbQuestion): { kana: string; meaning: string; attached?: boolean }[] {
  return [...(q.time ? [q.time] : []), ...(q.frequency ? [q.frequency] : []), { ...q.verb.phrase, attached: true }];
}

function Step({ view, controller, onForms }: { view: Active; controller: VerbPracticeController; onForms: () => void }) {
  const { item, feedback } = view;
  const { question, piece } = item;
  const [typed, setTyped] = useState('');
  const speak = useCallback(() => {
    if (view.spoken) playClips([piece.id]);
  }, [view.spoken, piece.id]);
  const next = useCallback(() => controller.next(), [controller]);

  // After answering, the form is spoken.
  useEffect(() => {
    if (feedback) speak();
  }, [feedback, speak]);
  useAnsweredKeys(feedback !== null, speak, next);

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
              <FormKana piece={conjugate(question.verb, question.from ?? 'masu')} className="text-3xl" />
              <p className="text-sm text-stone-500 dark:text-stone-400">{conjugate(question.verb, question.from ?? 'masu').meaning}</p>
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
                <span className="whitespace-nowrap">
                  {piece.stem}
                  <span className="text-accent-700 dark:text-accent-300">＿＿＿</span>
                </span>
              </p>
              <p className="text-sm text-stone-500 dark:text-stone-400">
                <Ja>{question.verb.masu}</Ja> · {question.verb.meaning[0]}. Type the whole verb.
              </p>
            </>
          )}
        </div>
        <label className="w-full">
          <span className="sr-only">The verb in romaji</span>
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
      {feedback && <Answer item={item} feedback={feedback} speak={view.spoken ? speak : null} onForms={onForms} onNext={next} />}
    </div>
  );
}

/** Why a wrong form was wrong: the cue word it ignored, or the form it was instead. */
function reasons(item: VerbItem, feedback: VerbFeedback): string[] {
  const { question } = item;
  const { grade } = feedback;
  if (grade.typed === null) return [];
  if (question.mode === 'change') return [`You typed “${conjugate(question.verb, grade.typed).meaning}”.`];
  const want = FORM_INFO[question.target];
  const out: string[] = [];
  if (grade.tense) out.push(question.time ? `${question.time.kana} (${question.time.meaning}) ${want.past ? 'needs the past' : 'isn’t past'}.` : 'Nothing here is past.');
  if (grade.polarity) out.push(question.frequency ? `${question.frequency.kana} (${question.frequency.meaning}) needs the negative.` : 'Nothing here makes it negative.');
  return out;
}

/** After answering: the verdict, the form taken apart, why a wrong one was wrong, a sentence's words, replay and Next. */
function Answer({ item, feedback, speak, onForms, onNext }: { item: VerbItem; feedback: VerbFeedback; speak: (() => void) | null; onForms: () => void; onNext: () => void }) {
  const { question, piece } = item;
  const { correct } = feedback.grade;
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
      {reasons(item, feedback).map((reason) => (
        <p key={reason} className="text-sm text-red-700 dark:text-red-400">
          <Ja wrap>{reason}</Ja>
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
      <div className="mt-1 flex w-full items-center gap-3">
        {speak && <SpeakerButton onPlay={speak} label="Play the verb" />}
        <Button onClick={onNext} className="flex-1" autoFocus>
          Next <KeyHint>Enter</KeyHint>
        </Button>
      </div>
    </div>
  );
}

function Summary({ view, onLevels, onStart }: { view: Extract<VerbView, { status: 'done' }>; onLevels: () => void; onStart: (level: VerbLevel) => void }) {
  const correct = view.results.filter((r) => r.correct).length;
  const next = VERB_LEVELS[VERB_LEVELS.indexOf(view.level) + 1];
  const levelUp = next !== undefined && correct >= VERBS.levelUpScore;
  const play = (piece: VerbPiece) => view.audio.enabled && hasClips([piece.id]) && playClips([piece.id]);
  return (
    <div className="flex flex-1 flex-col gap-5 pt-6">
      <div className="text-center">
        <p className="text-3xl font-semibold">
          {correct} of {view.results.length} right
        </p>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          {VERB_LEVEL_INFO[view.level].name}
          {levelUp && `. Ready for the next level: ${VERB_LEVEL_INFO[next].name.toLowerCase()}.`}
        </p>
      </div>
      <ul className="flex flex-col divide-y divide-stone-200 rounded-2xl bg-white ring-1 ring-stone-200 dark:divide-stone-700 dark:bg-stone-800 dark:ring-stone-700">
        {view.results.map(({ item, correct: ok }, i) => (
          <li key={i} className="flex items-center gap-3 px-4 py-2">
            <span className={ok ? 'text-emerald-600' : 'text-red-600'} aria-label={ok ? 'right' : 'wrong'}>
              {ok ? '✓' : '✗'}
            </span>
            <button type="button" onClick={() => play(item.piece)} className="min-w-0 flex-1 text-left" aria-label={`${item.piece.kana}, play`}>
              <FormKana piece={item.piece} className="text-lg" />
            </button>
            <span className="shrink-0 text-sm text-stone-500 dark:text-stone-400">{item.piece.meaning}</span>
          </li>
        ))}
      </ul>
      <div className="mt-auto flex flex-col gap-3">
        {levelUp && (
          <Button onClick={() => onStart(next)} autoFocus>
            Next level: {VERB_LEVEL_INFO[next].name}
          </Button>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" onClick={onLevels}>
            Levels
          </Button>
          <Button variant={levelUp ? 'secondary' : 'primary'} onClick={() => onStart(view.level)} autoFocus={!levelUp}>
            Another round
          </Button>
        </div>
      </div>
    </div>
  );
}

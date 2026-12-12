import { type ReactNode, useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { db } from '../../db/instance.ts';
import { getVerbAttempts } from '../../db/repo.ts';
import { VERB_PLAIN } from '../../engine/config.ts';
import { GROUP_INFO, isCompound, isTrap } from '../../engine/verbGroups.ts';
import { type PlainLevel, type PlainMistake, PLAIN_FORM_INFO, PLAIN_LEVELS, naiRule } from '../../engine/verbPlain.ts';
import { tePiece } from '../../engine/verbTe.ts';
import type { Verb } from '../../engine/verbs.ts';
import { toRomaji } from '../../engine/romaji.ts';
import type { VerbAttemptRecord } from '../../types.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { DrillHeader, Ja, LevelChips } from '../components/Drill.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { TypedForm } from '../components/VerbDrill.tsx';
import { type FromPoint, ANSWER_BOX, PROMPT, QUESTION_CARD, recentScore, useAnsweredKeys } from '../drill.ts';
import { navigate } from '../router.ts';
import { type PlainFeedback, type PlainItem, type PlainView, VerbPlainController } from '../state/VerbPlainController.ts';
import { useRoundSounds } from '../useRoundSounds.ts';
import { PLAIN_LEVEL_INFO, loadPlainLevel, savePlainLevel } from '../verbLevels.ts';
import { PlainAllForms, PlainKana, PlainLessonContent, PlainLessonPage } from './VerbPlainLesson.tsx';

type Active = Extract<PlainView, { status: 'active' }>;

/** "る-verb (Group 2)" */
const groupName = (verb: Verb) => `${GROUP_INFO[verb.group].name} (${GROUP_INFO[verb.group].number})`;

/** How a verb gets from its dictionary form to the form asked: "う becomes わない", "て-form かいて → かいた". */
function ruleOf(item: PlainItem): string {
  const { verb, form } = item.question;
  const dictionary = item.dictionary.kana;
  if (form === 'ta') return `て-form ${tePiece(verb).kana} → ${item.piece.kana}`;
  const end = form === 'nai' ? 'ない' : 'なかった';
  switch (naiRule(verb)) {
    case 'ru':
      return `る becomes ${end}`;
    case 'irregular':
      return isCompound(verb) ? `like する: ${item.piece.kana}` : `no rule: ${item.piece.kana}`;
    case 'aru':
      return `the one exception: ${item.piece.kana}`;
    default:
      return `${dictionary.slice(-1)} becomes ${item.piece.kana.slice(dictionary.length - 1)}`;
  }
}

/** The lesson that explains what an item asks. */
function lessonOf(item: PlainItem, mistake: PlainMistake | null): PlainLevel {
  const { verb, form } = item.question;
  if (form === 'ta') return 'plain-ta';
  if (form === 'nakatta' && (mistake?.kind === 'form' || mistake === null)) return 'plain-nakatta';
  return verb.group === 'u' ? 'plain-u' : 'plain-ru';
}

/**
 * The plain forms, a part of the Verbs drill: pick a level, then rounds. The
 * ない form comes first (る-verbs, then う-verbs), then た and なかった; the
 * last level mixes them. Explaining is the lessons' job (VerbPlainLesson.tsx),
 * as for the て-form.
 */
export function PlainVerbs({ parts, point }: { parts: ReactNode; point?: FromPoint<PlainLevel> }) {
  const [level, setLevel] = useState<PlainLevel>(() => point?.level ?? loadPlainLevel());
  /** Null on the start page; counts rounds, so each gets a fresh controller. From a point of the course a round starts at once. */
  const [round, setRound] = useState<number | null>(point ? 1 : null);
  const home = point?.back ?? '#/language';
  const [controller, setController] = useState<VerbPlainController | null>(null);
  const [forms, setForms] = useState(false);
  /** The level's lesson is open in place of the start page. */
  const [reading, setReading] = useState(false);
  /** A lesson opened over a round, for what an answer missed. */
  const [why, setWhy] = useState<PlainLevel | null>(null);

  useEffect(() => {
    if (round === null) return;
    let cancelled = false;
    VerbPlainController.start(db, level).then((c) => !cancelled && setController(c), console.error);
    return () => {
      cancelled = true;
    };
  }, [round, level]);

  const flush = () => controller?.flush() ?? Promise.resolve();
  const exit = () => void flush().then(() => navigate(home));
  const choose = useCallback(
    (next: PlainLevel) => {
      // The level remembered is the drill's own, not the one a point brought.
      if (!point) savePlainLevel(next);
      setLevel(next);
    },
    [point],
  );
  const start = useCallback(
    (next: PlainLevel) => {
      choose(next);
      setReading(false);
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
  const openLesson = useCallback(() => setReading(true), []);
  const closeLesson = useCallback(() => setReading(false), []);
  const practise = useCallback(() => start(level), [start, level]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 pt-3 pb-6">
      {round === null && reading ? (
        <PlainLessonPage level={level} onLevel={choose} onBack={closeLesson} onPractise={practise} />
      ) : round === null ? (
        <>
          <DrillHeader title="Verbs" onExit={exit} onForms={showForms} />
          <Start parts={parts} level={level} onLevel={choose} onStart={start} onLesson={openLesson} paused={forms} />
        </>
      ) : controller ? (
        <Round key={round} controller={controller} onExit={exit} onLevels={toLevels} onStart={start} onForms={showForms} onLesson={setWhy} fromPoint={point !== undefined} />
      ) : (
        <>
          <DrillHeader title="Verbs" onExit={exit} />
          <p className="m-auto text-stone-500 dark:text-stone-400">Loading…</p>
        </>
      )}
      {forms && (
        <Sheet title="All forms" onClose={() => setForms(false)}>
          <PlainAllForms />
        </Sheet>
      )}
      {why && (
        <Sheet title={`Lesson ${PLAIN_LEVELS.indexOf(why) + 1}: ${PLAIN_LEVEL_INFO[why].name}`} onClose={() => setWhy(null)}>
          <PlainLessonContent level={why} />
        </Sheet>
      )}
    </main>
  );
}

// ---- Start: the level, and the way into its lesson ----

function Start({
  parts,
  level,
  onLevel,
  onStart,
  onLesson,
  paused,
}: {
  /** The switch between the drill's parts. */
  parts: ReactNode;
  level: PlainLevel;
  onLevel: (level: PlainLevel) => void;
  onStart: (level: PlainLevel) => void;
  onLesson: () => void;
  /** A sheet is open over the page: keys go to it. */
  paused: boolean;
}) {
  /** Null until read: whether the lesson or practice comes first depends on it. */
  const [attempts, setAttempts] = useState<VerbAttemptRecord[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    getVerbAttempts(db).then((a) => !cancelled && setAttempts(a), console.error);
    return () => {
      cancelled = true;
    };
  }, []);
  /** A level not practised yet is read about first. */
  const played = attempts?.some((a) => a.level === level) ?? false;

  // Enter goes on (to the lesson of a new level, else into a round); 1–5 and the arrow keys choose the level.
  useEffect(() => {
    if (paused) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const index = PLAIN_LEVELS.indexOf(level);
      const picked = e.key === 'ArrowLeft' ? PLAIN_LEVELS[index - 1] : e.key === 'ArrowRight' ? PLAIN_LEVELS[index + 1] : PLAIN_LEVELS[Number(e.key) - 1];
      if (picked) onLevel(picked);
      else if (e.key === 'Enter' && attempts && !(e.target as HTMLElement | null)?.closest('button, a')) {
        if (played) onStart(level);
        else onLesson();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paused, level, attempts, played, onLevel, onStart, onLesson]);

  const { name, example } = PLAIN_LEVEL_INFO[level];
  const score = recentScore(attempts ?? [], level, VERB_PLAIN);
  const number = PLAIN_LEVELS.indexOf(level) + 1;
  return (
    <div className="flex flex-1 flex-col gap-4 pt-1">
      {parts}
      <div className="text-center">
        <p className="text-2xl font-semibold">Plain forms</p>
        <p className="text-stone-500 dark:text-stone-400">The casual twins of the polite forms</p>
      </div>
      <div className="flex flex-col items-center gap-3">
        <LevelChips
          levels={PLAIN_LEVELS.map((id) => ({ id, name: PLAIN_LEVEL_INFO[id].name, passed: recentScore(attempts ?? [], id, VERB_PLAIN)?.passed ?? false }))}
          selected={level}
          onSelect={onLevel}
        />
        <div className="mt-1 text-center">
          <p className="font-medium">
            <Ja>{name}</Ja>
          </p>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            <Ja>{example}</Ja>
            {score && ` · last ${score.total}: ${score.right} right`}
          </p>
        </div>
      </div>
      {attempts &&
        (played ? (
          <>
            <button
              type="button"
              onClick={onLesson}
              className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3 text-left ring-1 ring-stone-200 transition-colors hover:ring-accent-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 dark:bg-stone-800/60 dark:ring-stone-700"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium">Lesson {number}</span>
                <span className="text-sm text-stone-500 dark:text-stone-400">How it works, with examples</span>
              </span>
              <span className="text-xl text-stone-400" aria-hidden>
                ›
              </span>
            </button>
            <Button onClick={() => onStart(level)} className="mt-auto">
              Start <KeyHint>Enter</KeyHint>
            </Button>
          </>
        ) : (
          <div className="mt-auto flex flex-col gap-3">
            <p className="text-center text-sm text-stone-500 dark:text-stone-400">New level. Its lesson explains the rule first.</p>
            <Button onClick={onLesson}>
              Read lesson {number} <KeyHint>Enter</KeyHint>
            </Button>
            <Button variant="secondary" onClick={() => onStart(level)}>
              Skip to practice
            </Button>
          </div>
        ))}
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
  onLesson,
  fromPoint,
}: {
  controller: VerbPlainController;
  onExit: () => void;
  onLevels: () => void;
  onStart: (level: PlainLevel) => void;
  onForms: () => void;
  /** Opens a level's lesson over the round. */
  onLesson: (level: PlainLevel) => void;
  fromPoint: boolean;
}) {
  const view = useSyncExternalStore(controller.subscribe, controller.getView);
  useRoundSounds(view.status === 'active' ? (view.feedback?.grade ?? null) : null, view.status === 'done', view.audio.effects);
  return (
    <>
      <DrillHeader
        title="Verbs · plain forms"
        onExit={onExit}
        levelName={PLAIN_LEVEL_INFO[view.level].name}
        progress={view.status === 'active' ? { value: view.position, max: view.total } : undefined}
      />
      {view.status === 'active' &&
        (view.item.question.mode === 'pick' ? (
          <PickStep key={view.position} view={view} controller={controller} onForms={onForms} onLesson={onLesson} />
        ) : (
          <Step key={view.position} view={view} controller={controller} onForms={onForms} onLesson={onLesson} />
        ))}
      {view.status === 'done' && <Summary view={view} onLevels={onLevels} onStart={onStart} fromPoint={fromPoint} />}
    </>
  );
}

const noSound = () => {};

interface StepProps {
  view: Active;
  controller: VerbPlainController;
  onForms: () => void;
  onLesson: (level: PlainLevel) => void;
}

/** The form asked for, as a chip: "→ didn’t eat · plain past, negative", or "→ plain" from the polite form. */
function Asked({ item }: { item: PlainItem }) {
  const { form, mode } = item.question;
  return (
    <p className="rounded-full bg-accent-100 px-3 py-1 text-sm text-accent-800 dark:bg-accent-900/40 dark:text-accent-100">
      → {mode === 'casual' ? 'plain' : `${item.piece.meaning} · ${PLAIN_FORM_INFO[form].label}`}
    </p>
  );
}

/** The verb as a question shows it: its dictionary form, or its polite form with the dictionary form named (the polite form doesn't always say the group). */
function Shown({ item }: { item: PlainItem }) {
  if (item.question.mode === 'casual') {
    return (
      <>
        <Ja className="text-3xl">{item.polite.kana}</Ja>
        <p className="text-sm text-stone-500 dark:text-stone-400">
          {item.polite.meaning} · the verb: <Ja>{item.dictionary.kana}</Ja>
        </p>
      </>
    );
  }
  return (
    <>
      <Ja className="text-3xl">{item.dictionary.kana}</Ja>
      <p className="text-sm text-stone-500 dark:text-stone-400">{item.question.verb.meaning[0]} · dictionary form</p>
    </>
  );
}

/** A plain form to type, from the dictionary form or from the polite twin. */
function Step({ view, controller, onForms, onLesson }: StepProps) {
  const { item, feedback } = view;
  const next = useCallback(() => controller.next(), [controller]);
  useAnsweredKeys(feedback !== null, noSound, next);
  return (
    <div className="flex flex-1 flex-col">
      <TypedForm
        prompt={item.question.mode === 'casual' ? 'Say it casually' : 'Change it'}
        answered={feedback && { answer: feedback.answer, correct: feedback.grade.correct }}
        onSubmit={(typed) => controller.submit(typed)}
        onDontKnow={() => controller.dontKnow()}
      >
        <Shown item={item} />
        <Asked item={item} />
      </TypedForm>
      {feedback && <Answer item={item} feedback={feedback} onForms={onForms} onLesson={onLesson} onNext={next} />}
    </div>
  );
}

/** The right form to pick among three (keys 1–3). */
function PickStep({ view, controller, onForms, onLesson }: StepProps) {
  const { item, feedback } = view;
  const next = useCallback(() => controller.next(), [controller]);
  useAnsweredKeys(feedback !== null, noSound, next);

  useEffect(() => {
    if (feedback) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement | null)?.closest('[role=dialog]')) return;
      const option = item.options[Number(e.key) - 1];
      if (option) controller.pick(option);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [feedback, controller, item.options]);

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-col items-center gap-3 pt-4 text-center">
        <p className={PROMPT}>Which is right?</p>
        <div className={QUESTION_CARD}>
          <Shown item={item} />
          <Asked item={item} />
        </div>
        <div className="flex w-full flex-col gap-2" role="group" aria-label="The forms to pick from">
          {item.options.map((option, i) => {
            const state = !feedback ? 'idle' : option === item.piece.kana ? 'correct' : feedback.answer === option ? 'wrong' : 'dim';
            return (
              <button
                key={option}
                type="button"
                disabled={feedback !== null}
                onClick={() => controller.pick(option)}
                className={`flex min-h-14 items-center justify-center gap-3 rounded-2xl px-3 py-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 ${
                  state === 'idle' ? `${ANSWER_BOX.idle} hover:ring-accent-400` : state === 'dim' ? `${ANSWER_BOX.idle} opacity-40` : ANSWER_BOX[state]
                }`}
              >
                <span className="font-kana text-xl font-medium" lang="ja">
                  {option}
                </span>
                <span className="text-xs text-stone-500 dark:text-stone-400">
                  {toRomaji(option)} <KeyHint>{String(i + 1)}</KeyHint>
                </span>
              </button>
            );
          })}
        </div>
        {!feedback && (
          <Button variant="secondary" onClick={() => controller.dontKnow()} className="w-full">
            I don’t know
          </Button>
        )}
      </div>
      {feedback && <Answer item={item} feedback={feedback} onForms={onForms} onLesson={onLesson} onNext={next} />}
    </div>
  );
}

/** Why a wrong answer was wrong: what it did instead. */
function reasons(item: PlainItem, feedback: PlainFeedback): string[] {
  const { mistake } = feedback.grade;
  if (!mistake) return [];
  const { verb, form } = item.question;
  const shown = item.dictionary.kana;
  const right = item.piece.kana;
  const noRule = isCompound(verb) ? `${shown} goes like する, which follows no rule: ${right}.` : `${shown} follows no rule: ${right}.`;
  switch (mistake.kind) {
    case 'a':
      return [`う becomes わ, not あ: ${right}.`];
    case 'stem':
      return form === 'ta' ? [`た doesn’t go where ます goes on an う-verb. The た form is the て-form with た: ${right}.`] : [`ない goes on the a-sound, not where ます goes: ${shown} is an う-verb.`];
    case 'dict':
      return [`ない doesn’t go on the dictionary form. ${verb.group === 'u' ? 'An う-verb changes u to a first.' : 'A る-verb drops its る first.'}`];
    case 'aru':
      return ['ある is the one exception: its plain negative is just ない.'];
    case 'group':
      if (verb.group === 'irregular') return [noRule];
      if (mistake.as === 'u') return [`${shown} is a る-verb: only its る goes.`];
      return [isTrap(verb) ? `${shown} is an う-verb, although it ends like a る-verb.` : `${shown} is an う-verb: a る-verb has an i- or e-sound before its る.`];
    case 'rule': {
      if (verb.group === 'irregular') return [noRule];
      const te = tePiece(verb).kana;
      return [`The た form follows the て-form, ${te}: ${te} → ${right}.`];
    }
    case 'te':
      return [`That’s the て-form. The plain past turns its ${right.endsWith('だ') ? 'で into だ' : 'て into た'}.`];
    case 'form':
      return [`That’s the ${PLAIN_FORM_INFO[mistake.as].name}, not the ${PLAIN_FORM_INFO[form].name}.`];
    case 'polite':
      return [`That’s the polite form. Its plain twin is ${right}.`];
  }
}

/** After answering: the verdict, the form with what was changed, why a wrong one was wrong, the verb's group and rule, the way to its lesson, and Next. */
function Answer({ item, feedback, onForms, onLesson, onNext }: { item: PlainItem; feedback: PlainFeedback; onForms: () => void; onLesson: (level: PlainLevel) => void; onNext: () => void }) {
  const { question, piece, dictionary } = item;
  const { correct } = feedback.grade;
  const { verb } = question;
  return (
    <div className="mt-4 flex flex-col items-center gap-2.5 text-center" aria-live="polite">
      <p className={`font-medium ${correct ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
        {correct ? 'Correct' : feedback.answer === '' ? 'It’s' : 'Not quite, it’s'}
      </p>
      <div>
        <PlainKana piece={piece} className="text-3xl" />
        <p className="text-lg text-stone-600 dark:text-stone-300">{piece.romaji}</p>
        <p className="text-sm text-stone-500 dark:text-stone-400">
          {piece.meaning} · <Ja>{piece.written}</Ja> · polite: <Ja>{item.polite.kana}</Ja>
        </p>
      </div>
      {reasons(item, feedback).map((reason) => (
        <p key={reason} className="text-sm text-red-700 dark:text-red-400">
          <Ja wrap>{reason}</Ja>
        </p>
      ))}
      <p className="w-full rounded-2xl bg-white px-4 py-2 text-sm ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700">
        <Ja>{dictionary.kana}</Ja>
        <span className="font-medium"> · {groupName(verb)}</span>
        <span className="text-stone-600 dark:text-stone-300">
          {' · '}
          <Ja wrap>{ruleOf(item)}</Ja>
        </span>
      </p>
      {!correct && (
        <p className="flex gap-5 text-sm text-accent-700 dark:text-accent-400">
          <button type="button" onClick={() => onLesson(lessonOf(item, feedback.grade.mistake))} className="underline-offset-4 hover:underline">
            Read the lesson
          </button>
          <button type="button" onClick={onForms} className="underline-offset-4 hover:underline">
            See all forms
          </button>
        </p>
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
  view: Extract<PlainView, { status: 'done' }>;
  onLevels: () => void;
  onStart: (level: PlainLevel) => void;
  fromPoint: boolean;
}) {
  const correct = view.results.filter((r) => r.correct).length;
  const next = PLAIN_LEVELS[PLAIN_LEVELS.indexOf(view.level) + 1];
  const levelUp = !fromPoint && next !== undefined && correct >= VERB_PLAIN.levelUpScore;
  return (
    <div className="flex flex-1 flex-col gap-5 pt-6">
      <div className="text-center">
        <p className="text-3xl font-semibold">
          {correct} of {view.results.length} right
        </p>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          <Ja wrap>{`${PLAIN_LEVEL_INFO[view.level].name}${levelUp ? `. Ready for the next level: ${PLAIN_LEVEL_INFO[next].name}.` : ''}`}</Ja>
        </p>
      </div>
      <ul className="flex flex-col divide-y divide-stone-200 rounded-2xl bg-white ring-1 ring-stone-200 dark:divide-stone-700 dark:bg-stone-800 dark:ring-stone-700">
        {view.results.map(({ item, correct: ok }, i) => (
          <li key={i} className="flex items-baseline gap-3 px-4 py-2">
            <span className={ok ? 'text-emerald-600' : 'text-red-600'} aria-label={ok ? 'right' : 'wrong'}>
              {ok ? '✓' : '✗'}
            </span>
            <span className="min-w-0 flex-1">
              <Ja className="text-lg text-stone-500 dark:text-stone-400">{item.question.mode === 'casual' ? item.polite.kana : item.dictionary.kana}</Ja>
              <span className="mx-2 text-stone-400">→</span>
              <PlainKana piece={item.piece} className="text-lg" />
            </span>
            <span className="shrink-0 text-sm text-stone-500 dark:text-stone-400">{item.piece.meaning}</span>
          </li>
        ))}
      </ul>
      <div className="mt-auto flex flex-col gap-3">
        {levelUp && (
          <Button onClick={() => onStart(next)} autoFocus>
            <Ja wrap>{`Next level: ${PLAIN_LEVEL_INFO[next].name}`}</Ja>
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

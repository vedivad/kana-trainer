import { type ReactNode, useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { db } from '../../db/instance.ts';
import { getVerbAttempts } from '../../db/repo.ts';
import { VERB_TE } from '../../engine/config.ts';
import { GROUP_INFO, dictionaryPiece, isCompound, isTrap } from '../../engine/verbGroups.ts';
import { type TeLevel, TE_ENDINGS, TE_LEVELS, TE_RULE_INFO, teLevelOfRule, tePiece, teRule } from '../../engine/verbTe.ts';
import type { Verb } from '../../engine/verbs.ts';
import { toRomaji } from '../../engine/romaji.ts';
import type { VerbAttemptRecord } from '../../types.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { DrillHeader, Ja, LevelChips } from '../components/Drill.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { TypedForm } from '../components/VerbDrill.tsx';
import { type FromPoint, ANSWER_BOX, PROMPT, QUESTION_CARD, recentScore, useAnsweredKeys } from '../drill.ts';
import { navigate } from '../router.ts';
import { type TeFeedback, type TeItem, type TeView, VerbTeController } from '../state/VerbTeController.ts';
import { useRoundSounds } from '../useRoundSounds.ts';
import { TE_LEVEL_INFO, loadTeLevel, saveTeLevel } from '../verbLevels.ts';
import { TeAllForms, TeKana, TeLessonContent, TeLessonPage } from './VerbTeLesson.tsx';

type Active = Extract<TeView, { status: 'active' }>;

/** "る-verb (Group 2)" */
const groupName = (verb: Verb) => `${GROUP_INFO[verb.group].name} (${GROUP_INFO[verb.group].number})`;

/** How a verb gets from its dictionary form to its て-form: "く becomes いて". */
function ruleOf(verb: Verb): string {
  const rule = teRule(verb);
  const dictionary = dictionaryPiece(verb);
  const te = tePiece(verb);
  if (rule === 'irregular') return `${isCompound(verb) ? 'like する' : 'no rule'}: ${dictionary.tail} becomes ${te.kana.slice(te.head.length)}`;
  const change = `${dictionary.kana.slice(-1)} becomes ${TE_RULE_INFO[rule].to}`;
  return rule === 'iku' ? `the one exception: ${change}` : change;
}

/**
 * The て-form, a part of the Verbs drill: pick a level, then rounds. Four
 * levels each add a rule; the last asks every verb, and sometimes only for
 * the ending. Explaining is the lessons' job (VerbTeLesson.tsx): this page
 * only leads to them, and a wrong answer to the lesson of the rule it missed.
 */
export function TeVerbs({ parts, point }: { parts: ReactNode; point?: FromPoint<TeLevel> }) {
  const [level, setLevel] = useState<TeLevel>(() => point?.level ?? loadTeLevel());
  /** Null on the start page; counts rounds, so each gets a fresh controller. From a point of the course a round starts at once. */
  const [round, setRound] = useState<number | null>(point ? 1 : null);
  const home = point?.back ?? '#/language';
  const [controller, setController] = useState<VerbTeController | null>(null);
  const [forms, setForms] = useState(false);
  /** The level's lesson is open in place of the start page. */
  const [reading, setReading] = useState(false);
  /** A lesson opened over a round, for the rule an answer missed. */
  const [why, setWhy] = useState<TeLevel | null>(null);

  useEffect(() => {
    if (round === null) return;
    let cancelled = false;
    VerbTeController.start(db, level).then((c) => !cancelled && setController(c), console.error);
    return () => {
      cancelled = true;
    };
  }, [round, level]);

  const flush = () => controller?.flush() ?? Promise.resolve();
  const exit = () => void flush().then(() => navigate(home));
  const choose = useCallback(
    (next: TeLevel) => {
      // The level remembered is the drill's own, not the one a point brought.
      if (!point) saveTeLevel(next);
      setLevel(next);
    },
    [point],
  );
  const start = useCallback(
    (next: TeLevel) => {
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
        <TeLessonPage level={level} onLevel={choose} onBack={closeLesson} onPractise={practise} />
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
          <TeAllForms />
        </Sheet>
      )}
      {why && (
        <Sheet title={`Lesson ${TE_LEVELS.indexOf(why) + 1}: ${TE_LEVEL_INFO[why].name}`} onClose={() => setWhy(null)}>
          <TeLessonContent level={why} />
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
  level: TeLevel;
  onLevel: (level: TeLevel) => void;
  onStart: (level: TeLevel) => void;
  /** Opens the level's lesson. */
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
      const index = TE_LEVELS.indexOf(level);
      const picked = e.key === 'ArrowLeft' ? TE_LEVELS[index - 1] : e.key === 'ArrowRight' ? TE_LEVELS[index + 1] : TE_LEVELS[Number(e.key) - 1];
      if (picked) onLevel(picked);
      else if (e.key === 'Enter' && attempts && !(e.target as HTMLElement | null)?.closest('button, a')) {
        if (played) onStart(level);
        else onLesson();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paused, level, attempts, played, onLevel, onStart, onLesson]);

  const { name, example } = TE_LEVEL_INFO[level];
  const score = recentScore(attempts ?? [], level, VERB_TE);
  const number = TE_LEVELS.indexOf(level) + 1;
  return (
    <div className="flex flex-1 flex-col gap-4 pt-1">
      {parts}
      <div className="text-center">
        <p className="text-2xl font-semibold">The て-form</p>
        <p className="text-stone-500 dark:text-stone-400">Links a verb to what comes next</p>
      </div>
      <div className="flex flex-col items-center gap-3">
        <LevelChips
          levels={TE_LEVELS.map((id) => ({ id, name: TE_LEVEL_INFO[id].name, passed: recentScore(attempts ?? [], id, VERB_TE)?.passed ?? false }))}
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
  controller: VerbTeController;
  onExit: () => void;
  onLevels: () => void;
  onStart: (level: TeLevel) => void;
  onForms: () => void;
  /** Opens a level's lesson over the round. */
  onLesson: (level: TeLevel) => void;
  fromPoint: boolean;
}) {
  const view = useSyncExternalStore(controller.subscribe, controller.getView);
  useRoundSounds(view.status === 'active' ? (view.feedback?.grade ?? null) : null, view.status === 'done', view.audio.effects);
  return (
    <>
      <DrillHeader
        title="Verbs · て-form"
        onExit={onExit}
        levelName={TE_LEVEL_INFO[view.level].name}
        progress={view.status === 'active' ? { value: view.position, max: view.total } : undefined}
      />
      {view.status === 'active' &&
        (view.item.question.mode === 'ending' ? (
          <EndingStep key={view.position} view={view} controller={controller} onForms={onForms} onLesson={onLesson} />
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
  controller: VerbTeController;
  onForms: () => void;
  onLesson: (level: TeLevel) => void;
}

/** The verb as every question shows it: plain (marking what changes would give the rule away), with its meaning. */
function Shown({ item }: { item: TeItem }) {
  return (
    <>
      <Ja className="text-3xl">{item.dictionary.kana}</Ja>
      <p className="text-sm text-stone-500 dark:text-stone-400">{item.question.verb.meaning[0]} · dictionary form</p>
    </>
  );
}

/** The て-form to type for a verb in its dictionary form. */
function Step({ view, controller, onForms, onLesson }: StepProps) {
  const { item, feedback } = view;
  const next = useCallback(() => controller.next(), [controller]);
  useAnsweredKeys(feedback !== null, noSound, next);
  return (
    <div className="flex flex-1 flex-col">
      <TypedForm
        prompt="Change it"
        answered={feedback && { answer: feedback.answer, correct: feedback.grade.correct }}
        onSubmit={(typed) => controller.submit(typed)}
        onDontKnow={() => controller.dontKnow()}
      >
        <Shown item={item} />
        <p className="rounded-full bg-accent-100 px-3 py-1 text-sm text-accent-800 dark:bg-accent-900/40 dark:text-accent-100">
          → <Ja>て-form</Ja>
        </p>
      </TypedForm>
      {feedback && <Answer item={item} feedback={feedback} onForms={onForms} onLesson={onLesson} onNext={next} />}
    </div>
  );
}

/** The ending to pick for a verb in its dictionary form (keys 1–6). */
function EndingStep({ view, controller, onForms, onLesson }: StepProps) {
  const { item, feedback } = view;
  const right = TE_RULE_INFO[item.piece.rule].to;
  const next = useCallback(() => controller.next(), [controller]);
  useAnsweredKeys(feedback !== null, noSound, next);

  useEffect(() => {
    if (feedback) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement | null)?.closest('[role=dialog]')) return;
      const ending = TE_ENDINGS[Number(e.key) - 1];
      if (ending) controller.pick(ending);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [feedback, controller]);

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-col items-center gap-3 pt-4 text-center">
        <p className={PROMPT}>Which ending?</p>
        <div className={QUESTION_CARD}>
          <Shown item={item} />
        </div>
        <div className="grid w-full grid-cols-3 gap-2" role="group" aria-label="The ending of the て-form">
          {TE_ENDINGS.map((ending, i) => {
            const state = !feedback ? 'idle' : ending === right ? 'correct' : feedback.answer === ending ? 'wrong' : 'dim';
            return (
              <button
                key={ending}
                type="button"
                disabled={feedback !== null}
                onClick={() => controller.pick(ending)}
                className={`flex min-h-16 flex-col items-center justify-center rounded-2xl px-1 py-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 ${
                  state === 'idle' ? `${ANSWER_BOX.idle} hover:ring-accent-400` : state === 'dim' ? `${ANSWER_BOX.idle} opacity-40` : ANSWER_BOX[state]
                }`}
              >
                <span className="font-kana text-xl font-medium" lang="ja">
                  {ending}
                </span>
                <span className="text-xs text-stone-500 dark:text-stone-400">
                  {toRomaji(ending)} <KeyHint>{String(i + 1)}</KeyHint>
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

/** Why a wrong answer was wrong: the rule it followed instead, or the form it was instead. */
function reasons(item: TeItem, feedback: TeFeedback): string[] {
  const { mistake } = feedback.grade;
  if (!mistake) return [];
  const { verb } = item.question;
  const shown = item.dictionary.kana;
  const { rule } = item.piece;
  if (mistake.kind === 'ta') return [`You typed the た-form, which is the past. The て-form ends in ${item.piece.kana.slice(-1)}.`];
  if (rule === 'irregular') return [isCompound(verb) ? `${shown} goes like する, which follows no rule.` : `${shown} follows no rule.`];
  if (rule === 'ru') return [`${shown} is a る-verb: only its る goes.`];
  if (mistake.kind === 'stem') return [`Only a る-verb puts て where ます goes. ${shown} is an う-verb, which changes by its last kana.`];
  if (mistake.as === 'ru' && shown.endsWith('る')) {
    return [isTrap(verb) ? `${shown} is an う-verb, although it ends like a る-verb.` : `${shown} is an う-verb: a る-verb has an i- or e-sound before its る.`];
  }
  if (rule === 'iku') return ['いく is the one exception: いって, not いいて.'];
  const { from, to } = TE_RULE_INFO[mistake.as];
  return [mistake.as === 'ru' ? `て alone is for る-verbs. ${shown} doesn’t end in る.` : `${to} is what ${from.join(' ')} ${from.length > 1 ? 'become' : 'becomes'}.`];
}

/** After answering: the verdict, the form with what was changed, why a wrong one was wrong, the verb's group and rule, the way to its lesson, and Next. */
function Answer({ item, feedback, onForms, onLesson, onNext }: { item: TeItem; feedback: TeFeedback; onForms: () => void; onLesson: (level: TeLevel) => void; onNext: () => void }) {
  const { question, piece, dictionary } = item;
  const { correct } = feedback.grade;
  const { verb } = question;
  return (
    <div className="mt-4 flex flex-col items-center gap-2.5 text-center" aria-live="polite">
      <p className={`font-medium ${correct ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
        {correct ? 'Correct' : feedback.answer === '' ? 'It’s' : 'Not quite, it’s'}
      </p>
      <div>
        <TeKana piece={piece} className="text-3xl" />
        <p className="text-lg text-stone-600 dark:text-stone-300">{piece.romaji}</p>
        <p className="text-sm text-stone-500 dark:text-stone-400">
          {verb.meaning[0]} · <Ja>{piece.written}</Ja>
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
          <Ja wrap>{ruleOf(verb)}</Ja>
        </span>
      </p>
      {!correct && (
        <p className="flex gap-5 text-sm text-accent-700 dark:text-accent-400">
          {/* The lesson that teaches the rule this verb follows. */}
          <button type="button" onClick={() => onLesson(teLevelOfRule(piece.rule))} className="underline-offset-4 hover:underline">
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
  view: Extract<TeView, { status: 'done' }>;
  onLevels: () => void;
  onStart: (level: TeLevel) => void;
  fromPoint: boolean;
}) {
  const correct = view.results.filter((r) => r.correct).length;
  const next = TE_LEVELS[TE_LEVELS.indexOf(view.level) + 1];
  const levelUp = !fromPoint && next !== undefined && correct >= VERB_TE.levelUpScore;
  return (
    <div className="flex flex-1 flex-col gap-5 pt-6">
      <div className="text-center">
        <p className="text-3xl font-semibold">
          {correct} of {view.results.length} right
        </p>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          <Ja wrap>{`${TE_LEVEL_INFO[view.level].name}${levelUp ? `. Ready for the next level: ${TE_LEVEL_INFO[next].name}.` : ''}`}</Ja>
        </p>
      </div>
      <ul className="flex flex-col divide-y divide-stone-200 rounded-2xl bg-white ring-1 ring-stone-200 dark:divide-stone-700 dark:bg-stone-800 dark:ring-stone-700">
        {view.results.map(({ item, correct: ok }, i) => (
          <li key={i} className="flex items-baseline gap-3 px-4 py-2">
            <span className={ok ? 'text-emerald-600' : 'text-red-600'} aria-label={ok ? 'right' : 'wrong'}>
              {ok ? '✓' : '✗'}
            </span>
            <span className="min-w-0 flex-1">
              <Ja className="text-lg text-stone-500 dark:text-stone-400">{item.dictionary.kana}</Ja>
              <span className="mx-2 text-stone-400">→</span>
              <TeKana piece={item.piece} className="text-lg" />
            </span>
            <span className="shrink-0 text-sm text-stone-500 dark:text-stone-400">{item.question.verb.meaning[0]}</span>
          </li>
        ))}
      </ul>
      <div className="mt-auto flex flex-col gap-3">
        {levelUp && (
          <Button onClick={() => onStart(next)} autoFocus>
            <Ja wrap>{`Next level: ${TE_LEVEL_INFO[next].name}`}</Ja>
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

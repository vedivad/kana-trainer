import { useCallback, useEffect, useMemo, useState } from 'react';
import { GRAMMAR_COURSE } from '../../data/grammarCourse.ts';
import { NEW_COURSE } from '../../data/newCourse.ts';
import { db } from '../../db/instance.ts';
import {
  type GrammarPoint,
  type PointProgress,
  type PointStep,
  type TryQuestion,
  NO_PROGRESS,
  allPoints,
  gradeTry,
  matchTyped,
  triedWell,
  nextStep,
  optionOrder,
  pointById,
  pointSteps,
  stepDone,
} from '../../engine/grammar.ts';
import { normalizeRomajiAnswer } from '../../engine/pieces.ts';
import { rngFromTime } from '../../engine/rng.ts';
import { toRomaji } from '../../engine/romaji.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { DrillHeader, Ja } from '../components/Drill.tsx';
import { TypedForm } from '../components/VerbDrill.tsx';
import {
  ANSWER_BOX,
  PROMPT,
  QUESTION_CARD,
  useAnsweredKeys,
} from '../drill.ts';
import { getSettings } from '../../db/repo.ts';
import { GRAMMAR } from '../../engine/config.ts';
import { loadCourseProgress, markPoint } from '../grammarProgress.ts';
import { navigate } from '../router.ts';
import { useRoundSounds } from '../useRoundSounds.ts';
import { AdjectivePracticeScreen } from './AdjectivePracticeScreen.tsx';
import { InteractivePoint } from './CourseLesson.tsx';
import { CoursePracticeScreen } from './CoursePracticeScreen.tsx';
import { GrammarLesson } from './GrammarLessons.tsx';
import { PlainVerbs } from './VerbPlainPart.tsx';
import { TeVerbs } from './VerbTePart.tsx';
import { ParticlePracticeScreen } from './ParticlePracticeScreen.tsx';
import { VerbPracticeScreen } from './VerbPracticeScreen.tsx';

const pointHash = (point: GrammarPoint) => `#/grammar/${point.id}`;
const DRILL_NAME = { verbs: 'Verbs', particles: 'Particles', adjectives: 'Adjectives', verbTe: 'Verbs · て-form', verbPlain: 'Verbs · plain forms', course: 'generated sentences' } as const;

/**
 * A point of the grammar course: its three steps (read the lesson, try a few
 * guided questions, practise in its drill), the next one to do as the main
 * button. A new point runs through them in a row; afterwards each can be
 * opened again from here.
 */
/** `learn`: open a lesson taught the new way straight into the lesson (from the Grammar tab's Today card). */
export function GrammarPointScreen({ pointId, learn = false }: { pointId: string; learn?: boolean }) {
  const preview = pointById(NEW_COURSE, pointId);
  return preview ? <InteractivePoint point={preview} learn={learn} /> : <ClassicPoint pointId={pointId} />;
}

function ClassicPoint({ pointId }: { pointId: string }) {
  const point = pointById(GRAMMAR_COURSE, pointId);
  const [view, setView] = useState<'steps' | PointStep>('steps');
  /** Null until read: which step comes next depends on it. */
  const [progress, setProgress] = useState<PointProgress | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!point) return navigate('#/grammar');
    let cancelled = false;
    loadCourseProgress(db, GRAMMAR_COURSE).then(
      (all) => !cancelled && setProgress(all.get(point.id) ?? NO_PROGRESS),
      console.error,
    );
    return () => {
      cancelled = true;
    };
  }, [point, version]);

  const toSteps = useCallback(() => setView('steps'), []);
  const practise = useCallback(
    () => point && navigate(`${pointHash(point)}/practice`),
    [point],
  );
  const open = useCallback(
    (step: PointStep) => {
      if (step === 'practise') practise();
      else setView(step);
    },
    [practise],
  );
  /** A step was finished: remember it and go on. */
  const done = useCallback(
    (step: 'read' | { right: number; total: number }) => {
      if (!point) return;
      markPoint(db, point.id, step).then(() => setVersion((v) => v + 1), console.error);
    },
    [point],
  );
  const readDone = useCallback(() => {
    done('read');
    setView('try');
  }, [done]);
  const triedDone = useCallback((right: number, total: number) => done({ right, total }), [done]);

  // A step starts at the top of its page.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);

  if (!point) return null;
  return (
    <main className="mx-auto flex min-h-safe w-full max-w-lg flex-col px-4 pt-3 pb-6">
      {view === 'read' ? (
        <Read point={point} onBack={toSteps} onDone={readDone} />
      ) : view === 'try' ? (
        <Try
          point={point}
          onBack={toSteps}
          onDone={triedDone}
          onPractise={practise}
        />
      ) : (
        <Steps point={point} progress={progress} onOpen={open} />
      )}
    </main>
  );
}

/** A round of the drill that practises a point, started at once; leaving it leads back to the point. */
export function GrammarPracticeScreen({ pointId }: { pointId: string }) {
  const point = pointById([...GRAMMAR_COURSE, ...NEW_COURSE], pointId);
  const target = point?.target;
  useEffect(() => {
    // A point without a round leads back to its page.
    if (!target) navigate(point ? pointHash(point) : '#/grammar');
  }, [point, target]);
  if (!point || !target) return null;
  const back = pointHash(point);
  switch (target.drill) {
    case 'verbs':
      return <VerbPracticeScreen point={{ level: target.level, back }} />;
    case 'particles':
      return <ParticlePracticeScreen point={{ level: target.level, back }} />;
    case 'adjectives':
      return <AdjectivePracticeScreen point={{ level: target.level, back }} />;
    case 'verbTe':
      return <TeVerbs parts={null} point={{ level: target.level, back }} />;
    case 'verbPlain':
      return <PlainVerbs parts={null} point={{ level: target.level, back }} />;
    case 'course':
      return <CoursePracticeScreen pointId={point.id} />;
  }
}

// ---- The point's page ----

const STEP_INFO: Record<PointStep, { name: string; go: string }> = {
  read: { name: 'Read', go: 'Read the lesson' },
  try: { name: 'Try', go: 'Try it' },
  practise: { name: 'Practise', go: 'Practise' },
};

function stepNote(
  step: PointStep,
  point: GrammarPoint,
  progress: PointProgress,
): string {
  if (step === 'read')
    return 'The lesson: what it is for, how it is made, the trap';
  if (step === 'try')
    return `${point.tries.length} easy questions, nothing counted`;
  const { score } = progress;
  return `Rounds of ten in ${point.target ? DRILL_NAME[point.target.drill] : ''}${score ? ` · last ${score.total}: ${score.right} right` : ''}`;
}

function Steps({
  point,
  progress,
  onOpen,
}: {
  point: GrammarPoint;
  progress: PointProgress | null;
  onOpen: (step: PointStep) => void;
}) {
  const chapter = GRAMMAR_COURSE.find((c) => c.points.includes(point));
  const points = allPoints(GRAMMAR_COURSE);
  const following = points[points.indexOf(point) + 1];
  const next = progress && nextStep(point, progress);
  /** All three done: the main button leads on to the next point, if there is one. */
  const onward = progress !== null && next === null && following !== undefined;
  const main = useCallback(() => {
    if (!progress) return;
    if (onward) navigate(pointHash(following));
    else onOpen(next ?? pointSteps(point).at(-1)!);
  }, [progress, onward, following, next, onOpen, point]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') navigate('#/grammar');
      else if (
        e.key === 'Enter' &&
        !(e.target as HTMLElement | null)?.closest('button, a')
      )
        main();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [main]);

  return (
    <>
      <DrillHeader
        title="Grammar"
        onExit={() => navigate('#/grammar')}
        levelName={chapter?.title}
      />
      <div className="flex flex-1 flex-col gap-5 pt-2">
        <div>
          <h2 className="text-2xl font-semibold">
            <Ja wrap>{point.title}</Ja>
          </h2>
          <p className="text-stone-500 dark:text-stone-400">{point.summary}</p>
        </div>
        <ol className="flex flex-col gap-3">
          {pointSteps(point).map((step, i) => {
            const isDone = progress !== null && stepDone(point, step, progress);
            const isNext = step === next;
            return (
              <li key={step}>
                <button
                  type="button"
                  onClick={() => onOpen(step)}
                  className={`flex w-full items-center gap-4 rounded-2xl bg-white p-4 text-left transition-colors hover:ring-accent-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 dark:bg-stone-800/60 ${
                    isNext
                      ? 'ring-2 ring-accent-600 dark:ring-accent-400'
                      : 'ring-1 ring-stone-200 dark:ring-stone-700'
                  }`}
                >
                  <span
                    className={`flex size-9 shrink-0 items-center justify-center rounded-full font-medium tabular-nums ${
                      isDone
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200'
                        : 'bg-stone-100 text-stone-600 dark:bg-stone-700 dark:text-stone-300'
                    }`}
                    aria-label={isDone ? 'done' : undefined}
                  >
                    {isDone ? '✓' : i + 1}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold">
                      {STEP_INFO[step].name}
                    </span>
                    <span className="text-sm text-stone-500 dark:text-stone-400">
                      {progress ? stepNote(step, point, progress) : ' '}
                    </span>
                  </span>
                  <span className="text-xl text-stone-400" aria-hidden>
                    ›
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        {progress && (
          <div className="mt-auto flex flex-col gap-3">
            <Button onClick={main}>
              {onward ? (
                <>
                  Next point: <Ja>{following.title}</Ja>
                </>
              ) : (
                STEP_INFO[next ?? pointSteps(point).at(-1)!].go
              )}{' '}
              <KeyHint>Enter</KeyHint>
            </Button>
          </div>
        )}
      </div>
    </>
  );
}

// ---- Read ----

function BackHeader({ label, onBack }: { label: string; onBack: () => void }) {
  return (
    <header className="mb-2 flex min-h-11 items-center gap-3">
      <button
        type="button"
        onClick={onBack}
        aria-label="Back to the point"
        className="-ml-2 flex size-11 items-center justify-center rounded-full text-2xl text-stone-500 hover:bg-stone-200/60 dark:text-stone-400 dark:hover:bg-stone-800"
      >
        ‹
      </button>
      <p className="flex-1 text-xs font-semibold tracking-wider text-stone-500 uppercase dark:text-stone-400">
        {label}
      </p>
    </header>
  );
}

function Read({
  point,
  onBack,
  onDone,
}: {
  point: GrammarPoint;
  onBack: () => void;
  onDone: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') onBack();
      else if (
        e.key === 'Enter' &&
        !(e.target as HTMLElement | null)?.closest('button, a')
      )
        onDone();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack, onDone]);
  return (
    <article className="flex flex-1 flex-col">
      <BackHeader label="Lesson" onBack={onBack} />
      <h2 className="mt-2 mb-5 text-2xl font-semibold">
        <Ja wrap>{point.title}</Ja>
      </h2>
      <GrammarLesson pointId={point.id} />
      <Button onClick={onDone} className="mt-8">
        Try it <KeyHint>Enter</KeyHint>
      </Button>
    </article>
  );
}

// ---- Try ----

const noSound = () => {};

/** What was answered: the place picked or the romaji typed ('' for "I don't know"), and whether it was right. */
interface Given {
  answer: number | string;
  correct: boolean;
}

/** The guided questions, one at a time, each explained once answered. Nothing is logged. */
function Try({
  point,
  onBack,
  onDone,
  onPractise,
}: {
  point: GrammarPoint;
  onBack: () => void;
  onDone: (right: number, total: number) => void;
  onPractise: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [tried, setTried] = useState<Given | null>(null);
  const [right, setRight] = useState(0);
  const question = point.tries[index];

  // Right and wrong as in the drills, and the chime when the last one is answered.
  const [effects, setEffects] = useState(false);
  useEffect(() => {
    let cancelled = false;
    getSettings(db).then((s) => !cancelled && setEffects(s.soundEffects), console.error);
    return () => {
      cancelled = true;
    };
  }, []);
  useRoundSounds(tried, !question, effects);

  const answer = useCallback(
    (given: number | string) => {
      if (!question || tried) return;
      const correct = gradeTry(question, given);
      setTried({
        answer:
          typeof given === 'string' ? normalizeRomajiAnswer(given) : given,
        correct,
      });
      if (correct) setRight((n) => n + 1);
    },
    [question, tried],
  );
  const next = useCallback(() => {
    if (!tried) return;
    if (index + 1 === point.tries.length) onDone(right, point.tries.length);
    setTried(null);
    setIndex((i) => i + 1);
  }, [tried, index, right, point.tries.length, onDone]);
  const again = useCallback(() => {
    setIndex(0);
    setRight(0);
  }, []);

  if (!question)
    return (
      <TriedAll
        point={point}
        right={right}
        onBack={onBack}
        onPractise={onPractise}
        onAgain={again}
      />
    );
  return (
    <>
      <DrillHeader
        title="Try it"
        onExit={onBack}
        progress={{ value: index, max: point.tries.length }}
      />
      <div className="flex flex-1 flex-col">
        {question.kind === 'pick' ? (
          <Pick
            key={index}
            question={question}
            tried={tried}
            onAnswer={answer}
          />
        ) : (
          <TypedForm
            key={index}
            prompt={question.ask}
            answered={
              tried && { answer: String(tried.answer), correct: tried.correct }
            }
            onSubmit={answer}
            onDontKnow={() => answer('')}
          >
            <Shown text={question.shown ?? ''} />
          </TypedForm>
        )}
        {tried && <Explained question={question} tried={tried} onNext={next} />}
      </div>
    </>
  );
}

/**
 * What a question shows, wrapping on narrow screens. A sentence with a gap
 * names its verb after " · " (きのう すしを ＿＿＿ · たべる): the verb goes on
 * a line of its own under it, as in the Verbs drill.
 */
function Shown({ text }: { text: string }) {
  const [sentence, named] = text.split(' · ');
  return (
    <div className="flex flex-col items-center gap-2">
      <Ja className="text-3xl" wrap>
        {sentence ?? ''}
      </Ja>
      {named && (
        <span className="text-sm text-stone-500 dark:text-stone-400">
          the verb:{' '}
          <Ja className="text-lg text-stone-800 dark:text-stone-100">
            {named}
          </Ja>
        </span>
      )}
    </div>
  );
}

/** A question answered by tapping one of a few options (keys 1 to 3). */
function Pick({
  question,
  tried,
  onAnswer,
}: {
  question: Extract<TryQuestion, { kind: 'pick' }>;
  tried: Given | null;
  onAnswer: (index: number) => void;
}) {
  /** The options' indices in the order shown, shuffled once per question. */
  const order = useMemo(() => optionOrder(question, rngFromTime(new Date())), [question]);
  useEffect(() => {
    if (tried) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const picked = order[Number(e.key) - 1];
      if (picked !== undefined) onAnswer(picked);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tried, order, onAnswer]);

  /** Short options (particles, groups) stand side by side; longer ones under each other. */
  const sideBySide = question.options.every((o) => o.length <= 6);
  return (
    <div className="flex flex-col items-center gap-3 pt-4 text-center">
      <p className={PROMPT}>{question.ask}</p>
      {question.shown && (
        <div className={QUESTION_CARD}>
          <Shown text={question.shown} />
        </div>
      )}
      <div
        className={`grid w-full gap-2 ${sideBySide ? (question.options.length === 2 ? 'grid-cols-2' : 'grid-cols-3') : ''}`}
        role="group"
        aria-label="The answers"
      >
        {order.map((i, place) => {
          const option = question.options[i]!;
          const state = !tried
            ? 'idle'
            : i === question.answer
              ? 'correct'
              : tried.answer === i
                ? 'wrong'
                : 'dim';
          return (
            <button
              key={option}
              type="button"
              disabled={tried !== null}
              onClick={() => onAnswer(i)}
              className={`flex min-h-14 items-center justify-center gap-2 rounded-2xl px-3 py-2 text-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 ${
                state === 'idle'
                  ? `${ANSWER_BOX.idle} hover:ring-accent-400`
                  : state === 'dim'
                    ? `${ANSWER_BOX.idle} opacity-40`
                    : ANSWER_BOX[state]
              }`}
            >
              <Ja wrap>{option}</Ja>
              <KeyHint>{String(place + 1)}</KeyHint>
            </button>
          );
        })}
      </div>
      {!tried && (
        <Button
          variant="secondary"
          onClick={() => onAnswer(-1)}
          className="w-full"
        >
          I don’t know
        </Button>
      )}
    </div>
  );
}

/** After answering: the verdict, a typed question's answer, why, and Next. */
function Explained({
  question,
  tried,
  onNext,
}: {
  question: TryQuestion;
  tried: Given;
  onNext: () => void;
}) {
  useAnsweredKeys(true, noSound, onNext);
  const given = tried.answer !== '' && tried.answer !== -1;
  // Right with another form that means the same (じゃありません for じゃないです).
  const other = question.kind === 'type' && tried.correct && matchTyped(question, String(tried.answer)) !== question.answer;
  return (
    <div
      className="mt-4 flex flex-col items-center gap-2.5 text-center"
      aria-live="polite"
    >
      <p
        className={`font-medium ${tried.correct ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}
      >
        {other ? 'Also right' : tried.correct ? 'Correct' : given ? 'Not quite' : 'Here is how'}
      </p>
      {other && <p className="text-sm text-stone-500 dark:text-stone-400">It means the same. The form this lesson uses:</p>}
      {question.kind === 'type' && (
        <div>
          <Ja className="text-3xl">{question.answer}</Ja>
          <p className="text-lg text-stone-600 dark:text-stone-300">
            {toRomaji(question.answer)}
          </p>
        </div>
      )}
      <p className="w-full rounded-2xl bg-white px-4 py-3 text-sm ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700">
        <Ja wrap>{question.why}</Ja>
      </p>
      <Button onClick={onNext} className="mt-1 w-full" autoFocus>
        Next <KeyHint>Enter</KeyHint>
      </Button>
    </div>
  );
}

/** The guided questions are through: on to practice, or, for a point without a round, on to the next point. */
function TriedAll({
  point,
  right,
  onBack,
  onPractise,
  onAgain,
}: {
  point: GrammarPoint;
  right: number;
  onBack: () => void;
  onPractise: () => void;
  onAgain: () => void;
}) {
  const points = allPoints(GRAMMAR_COURSE);
  const following = points[points.indexOf(point) + 1];
  const total = point.tries.length;
  // A point without a round has Try as its check: below the bar, another go comes first (nothing is locked).
  const retry = !point.target && !triedWell(right, total);
  const needed = Math.ceil(total * GRAMMAR.tryPassShare - 1e-9);
  const onward = useCallback(() => {
    if (point.target) onPractise();
    else if (following) navigate(pointHash(following));
    else onBack();
  }, [point.target, following, onPractise, onBack]);
  const primary = retry ? onAgain : onward;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') onBack();
      else if (
        e.key === 'Enter' &&
        !(e.target as HTMLElement | null)?.closest('button, a')
      )
        primary();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack, primary]);
  const onwardLabel = point.target ? (
    'Practise'
  ) : following ? (
    <>
      Next point: <Ja>{following.title}</Ja>
    </>
  ) : (
    'Back to the point'
  );
  return (
    <>
      <DrillHeader title="Try it" onExit={onBack} />
      <div className="flex flex-1 flex-col gap-5 pt-6">
        <div className="text-center">
          <p className="text-3xl font-semibold">
            {right} of {total} right
          </p>
          <p className="mt-2 text-stone-600 dark:text-stone-300">
            {point.target ? (
              <>
                That was the idea. Practice asks the same thing on many more{' '}
                {point.target.drill === 'verbs' ? 'verbs' : 'sentences'}, keeps
                score, and brings back what you miss.
              </>
            ) : retry ? (
              <>
                This point has no practice round yet, so these questions are its
                check: it counts as solid from {needed} of {total} right. The
                lesson can help before another go.
              </>
            ) : (
              <Ja wrap>{point.noRound ?? ''}</Ja>
            )}
          </p>
        </div>
        <div className="mt-auto flex flex-col gap-3">
          <Button onClick={primary} autoFocus>
            {retry ? 'Try again' : onwardLabel} <KeyHint>Enter</KeyHint>
          </Button>
          {retry && following && (
            <Button variant="secondary" onClick={onward}>
              {onwardLabel}
            </Button>
          )}
          {(point.target || following) && (
            <Button variant="secondary" onClick={onBack}>
              Back to the point
            </Button>
          )}
        </div>
      </div>
    </>
  );
}

import { type ReactNode, useEffect, useState, useSyncExternalStore } from 'react';
import { db } from '../../db/instance.ts';
import { requestPersistentStorage } from '../../db/persist.ts';
import { CheckStep } from '../components/CheckStep.tsx';
import { IntroStep } from '../components/IntroStep.tsx';
import { OverviewStep } from '../components/OverviewStep.tsx';
import { RuleStep } from '../components/RuleStep.tsx';
import { ProgressBar } from '../components/ProgressBar.tsx';
import { QuestionStep } from '../components/QuestionStep.tsx';
import { TypedQuestion } from '../components/TypedQuestion.tsx';
import { WritingQuestion } from '../components/WritingQuestion.tsx';
import { SessionSummary } from '../components/SessionSummary.tsx';
import { isPlaying, playClip, whenFinished } from '../audio.ts';
import { PACING } from '../config.ts';
import { isEditing } from '../keys.ts';
import { sfx } from '../sfx.ts';
import { navigate } from '../router.ts';
import type { SessionController, SessionKind, SessionView } from '../state/sessionTypes.ts';
import { startSession } from '../state/startSession.ts';


export function SessionScreen({ kind, sets }: { kind: SessionKind; sets?: readonly string[] }) {
  const [controller, setController] = useState<SessionController | null>(null);
  const [failed, setFailed] = useState(false);
  // A string, so a re-render with an equal array doesn't restart the session.
  const setsKey = sets?.join(',') ?? '';

  useEffect(() => {
    let cancelled = false;
    startSession(db, { kind, sets: setsKey ? setsKey.split(',') : undefined }).then(
      (c) => !cancelled && setController(c),
      (e: unknown) => {
        console.error(e);
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [kind, setsKey]);

  if (!controller) {
    return (
      <Shell onExit={() => navigate('#/')}>
        <p className="m-auto text-stone-500 dark:text-stone-400">{failed ? 'Could not start the session.' : 'Loading…'}</p>
      </Shell>
    );
  }
  return <Session controller={controller} />;
}

function Session({ controller }: { controller: SessionController }) {
  const view = useSyncExternalStore(controller.subscribe, controller.getView);
  const exit = () => void controller.flush().then(() => navigate('#/'));
  const learnedSomething = view.status === 'done' && view.kind === 'learn' && view.summary.introduced > 0;

  // A short chime when the session is done.
  const done = view.status === 'done';
  useEffect(() => {
    if (done && view.audio.effects) sfx.play('complete');
  }, [done, view.audio.effects]);

  // Once there's progress to lose, ask the browser to keep the data (Firefox asks the learner, once).
  useEffect(() => {
    if (learnedSomething) requestPersistentStorage().catch(console.error);
  }, [learnedSomething]);

  return (
    <Shell onExit={exit} title={view.title} progress={view.status === 'active' ? view : undefined}>
      {view.error && <p className="mb-3 rounded-lg bg-red-100 p-3 text-sm text-red-900 dark:bg-red-900/40 dark:text-red-100">{view.error}</p>}
      {view.status === 'done' ? (
        <SessionSummary kind={view.kind} title={view.title} summary={view.summary} onDone={exit} />
      ) : (
        // Keyed per step so per-step state (timer, reveal) resets every time.
        <ActiveStep key={stepKey(view)} view={view} controller={controller} onExit={exit} />
      )}
    </Shell>
  );
}

function stepKey(view: Extract<SessionView, { status: 'active' }>): string {
  const { step } = view;
  if (step.kind === 'check') return `check:${step.pass}:${step.kana.id}`;
  return `${step.kind}:${view.position}`;
}

function ActiveStep({
  view,
  controller,
  onExit,
}: {
  view: Extract<SessionView, { status: 'active' }>;
  controller: SessionController;
  onExit: () => void;
}) {
  const { step } = view;
  const [shownAt] = useState(() => performance.now());
  const [revealed, setRevealed] = useState(false);
  const elapsed = () => Math.round(performance.now() - shownAt);
  const selfRate = (knewIt: boolean) => {
    controller.selfRate(knewIt, elapsed());
    controller.next();
  };

  // Right or wrong, heard at once (the quick check gives no feedback, so it stays silent).
  const feedback = step.kind === 'question' || step.kind === 'typed' || step.kind === 'writing' ? step.feedback : null;
  useEffect(() => {
    if (feedback && view.audio.effects) sfx.play(feedback.correct ? 'right' : 'wrong');
  }, [feedback, view.audio.effects]);

  // A clean correct answer moves on by itself; misses and accepted typos wait for Continue.
  const autoAdvance =
    (step.kind === 'question' && step.feedback?.correct === true) ||
    (step.kind === 'typed' && step.feedback?.correct === true && step.feedback.exact) ||
    (step.kind === 'writing' && step.feedback?.correct === true && step.feedback.corrections === 0);
  // Moves on after the hold, and never before the answer's clip has finished (see PACING).
  useEffect(() => {
    if (!autoAdvance) return;
    let cancelled = false;
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const clipDone = isPlaying() ? whenFinished().then(() => wait(PACING.afterClipMs)) : Promise.resolve();
    void Promise.all([wait(PACING.feedbackHoldMs), clipDone]).then(() => {
      if (!cancelled) controller.next();
    });
    return () => {
      cancelled = true;
    };
  }, [autoAdvance, controller]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      // Typing into a field (the quick check) is handled by the field's own form.
      if (isEditing(target)) return;
      if (e.key === 'Escape') return onExit();
      const onControl = target?.closest('button, a');
      if (e.key === 'Enter') {
        // A focused button already handles Enter itself.
        if (onControl) return;
        if (step.kind === 'intro' || step.kind === 'rule') controller.continueIntro();
        else if (step.kind === 'overview') controller.continueOverview();
        else if ((step.kind === 'question' || step.kind === 'typed' || step.kind === 'writing') && step.feedback) controller.next();
        else if (step.kind === 'question' && step.selfCheck && !revealed) setRevealed(true);
        return;
      }
      if (e.key === 'r' || e.key === 'R') {
        // Replay: intros and listening prompts any time, other questions once answered.
        const answered = (step.kind === 'question' || step.kind === 'typed' || step.kind === 'writing') && step.feedback !== null;
        const audible = step.kind === 'intro' || answered || (step.kind === 'question' && step.mode === 'listening');
        if (audible && view.audio.enabled) playClip(step.kana.id);
        return;
      }
      const n = Number(e.key);
      if (!Number.isInteger(n)) return;
      if (step.kind === 'check') {
        if (step.pass !== 'pick') return;
        if (n === 0) controller.dontKnow();
        else if (n >= 1 && n <= step.options.length) controller.answer(n - 1, elapsed());
        return;
      }
      if (step.kind !== 'question' || step.feedback || n < 1) return;
      if (step.selfCheck) {
        if (revealed && (n === 1 || n === 2)) selfRate(n === 2);
      } else if (n <= step.options.length) {
        controller.answer(n - 1, elapsed());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  switch (step.kind) {
    case 'check':
      return (
        <CheckStep
          step={step}
          onType={(answer) => controller.submitTyped(answer, elapsed())}
          onPick={(i) => controller.answer(i, elapsed())}
          onDontKnow={() => controller.dontKnow()}
          onSkip={() => controller.skipCheck()}
        />
      );
    case 'overview':
      return <OverviewStep step={step} audio={view.audio} onContinue={() => controller.continueOverview()} />;
    case 'intro':
      return (
        <IntroStep
          kana={step.kana}
          setName={step.setName}
          lookAlikes={step.lookAlikes}
          audio={view.audio}
          onContinue={() => controller.continueIntro()}
        />
      );
    case 'rule':
      return <RuleStep step={step} audio={view.audio} onContinue={() => controller.continueIntro()} />;
    case 'typed':
      return (
        <TypedQuestion
          step={step}
          audio={view.audio}
          onSubmit={(answer) => controller.submitTyped(answer, elapsed())}
          onContinue={() => controller.next()}
        />
      );
    case 'writing':
      return (
        <WritingQuestion
          step={step}
          audio={view.audio}
          onSubmit={(outcome) => controller.submitWriting(outcome, elapsed())}
          onContinue={() => controller.next()}
        />
      );
    case 'question':
      return (
        <QuestionStep
          step={step}
          audio={view.audio}
          revealed={revealed}
          onAnswer={(i) => controller.answer(i, elapsed())}
          onReveal={() => setRevealed(true)}
          onSelfRate={selfRate}
          onContinue={() => controller.next()}
        />
      );
  }
}

function Shell({
  children,
  onExit,
  title,
  progress,
}: {
  children: ReactNode;
  onExit: () => void;
  title?: string;
  progress?: { position: number; total: number };
}) {
  return (
    <main className="mx-auto flex min-h-safe w-full max-w-lg flex-col px-4 pt-3 pb-6">
      <header className="mb-2 flex items-center gap-3">
        <button
          type="button"
          onClick={onExit}
          aria-label="End session"
          className="-ml-2 flex size-11 items-center justify-center rounded-full text-2xl text-stone-500 hover:bg-stone-200/60 dark:text-stone-400 dark:hover:bg-stone-800"
        >
          ×
        </button>
        <div className="flex flex-1 flex-col gap-1">
          {title && <p className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">{title}</p>}
          {progress && <ProgressBar value={progress.position} max={progress.total} />}
        </div>
      </header>
      {children}
    </main>
  );
}

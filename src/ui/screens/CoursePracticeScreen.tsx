// A practice round of a point taught the new way (a prototype on chapter 5):
// ten generated questions (fill the gaps, build the sentence, pick what it
// means), only with grammar met so far and preferring words learned in
// Vocabulary. The first answer counts and is explained. Attempts go to the
// particle log under the level `course:<point id>`, which makes the point's score.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { VOCABULARY_BY_ID } from '../../data/vocabulary.ts';
import { db } from '../../db/instance.ts';
import { addParticleAttempt, getSettings, getVocabCards } from '../../db/repo.ts';
import { COURSE_PRACTICE } from '../../engine/config.ts';
import { type CoursePointId, type CourseQuestion, buildCourseRound, frameConcepts, frameText, gapConcepts, whyNot } from '../../engine/coursePractice.ts';
import { pointById } from '../../engine/grammar.ts';
import type { Particle } from '../../engine/particles.ts';
import { rngFromTime } from '../../engine/rng.ts';
import { CHAPTER_5 } from '../../data/chapter5.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { BuildQuestion, GapsQuestion, MarkedText, MeaningQuestion, type Outcome } from '../components/CourseQuestions.tsx';
import { DrillHeader, Ja } from '../components/Drill.tsx';
import { PROMPT } from '../drill.ts';
import { useStepKeys } from '../keys.ts';
import { navigate } from '../router.ts';
import { sfx } from '../sfx.ts';

interface Loaded {
  effects: boolean;
  familiar: ReadonlySet<string>;
}

export function CoursePracticeScreen({ pointId }: { pointId: string }) {
  const point = pointById([CHAPTER_5], pointId);
  const back = `#/grammar/${pointId}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void Promise.all([getSettings(db), getVocabCards(db)]).then(([settings, cards]) => {
      if (cancelled) return;
      const familiar = new Set(cards.flatMap((c) => VOCABULARY_BY_ID.get(c.wordId)?.kana ?? []));
      setLoaded({ effects: settings.soundEffects, familiar });
    }, console.error);
    return () => {
      cancelled = true;
    };
  }, []);
  if (!point) {
    navigate('#/language');
    return null;
  }
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 pt-3 pb-6">
      {loaded && <Round key={round} point={pointId as CoursePointId} title={point.title} loaded={loaded} onExit={() => navigate(back)} onAgain={() => setRound((r) => r + 1)} />}
    </main>
  );
}

interface Result {
  question: CourseQuestion;
  outcome: Outcome;
}

const ASK: Record<CourseQuestion['kind'], string> = { fill: 'Fill the gaps', build: 'Build the sentence', meaning: 'What does it mean?' };

function Round({ point, title, loaded, onExit, onAgain }: { point: CoursePointId; title: string; loaded: Loaded; onExit: () => void; onAgain: () => void }) {
  const questions = useMemo(() => buildCourseRound({ point, rng: rngFromTime(new Date()), familiar: loaded.familiar }), [point, loaded.familiar]);
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const question = questions[index];
  const answered = results.length > index;

  const done = useCallback(
    (outcome: Outcome) => {
      const q = questions[index]!;
      setResults((r) => [...r, { question: q, outcome }]);
      const concepts = gapConcepts(q.frame);
      const variant = q.kind === 'meaning' ? q.options.find((o) => o.en === outcome.answer)?.variant : undefined;
      const missed = q.kind === 'meaning' ? (variant?.concept ? [variant.concept] : []) : [...new Set(outcome.missed.map((i) => concepts[i]!))];
      void addParticleAttempt(
        db,
        { sentence: frameText(q.frame), level: `course:${point}`, correct: outcome.correct, answer: outcome.answer, keys: [...new Set(frameConcepts(q.frame))], missed },
        new Date(),
      ).catch(console.error);
    },
    [questions, index, point],
  );
  const next = useCallback(() => {
    if (index + 1 === questions.length && loaded.effects) sfx.play('complete');
    setIndex((i) => i + 1);
  }, [index, questions.length, loaded.effects]);
  useStepKeys((key, e) => {
    if (key === 'Escape') onExit();
    else if (key === 'Enter' && answered && question) {
      e.preventDefault();
      next();
    }
  });

  if (!question) return <Summary title={title} results={results} onAgain={onAgain} onDone={onExit} />;
  return (
    <>
      <DrillHeader title="Practice" onExit={onExit} levelName={title} progress={{ value: index, max: questions.length }} />
      <div className="flex flex-1 flex-col items-center gap-3 pt-4">
        <p className={PROMPT}>{ASK[question.kind]}</p>
        <Question key={index} question={question} effects={loaded.effects} onDone={done} />
        {answered && (
          <Button onClick={next} className="mt-2 w-full" autoFocus>
            Next <KeyHint>Enter</KeyHint>
          </Button>
        )}
      </div>
    </>
  );
}

function Question({ question: q, effects, onDone }: { question: CourseQuestion; effects: boolean; onDone: (outcome: Outcome) => void }) {
  const concepts = gapConcepts(q.frame);
  if (q.kind === 'fill') return <GapsQuestion spec={q} mode="practice" active effects={effects} whyNot={(gap, picked) => whyNot(concepts[gap]!, picked)} onDone={onDone} />;
  if (q.kind === 'build')
    return (
      <BuildQuestion
        spec={q}
        mode="practice"
        active
        effects={effects}
        whyNot={(word, gap, got) => (gap < 0 ? `${word} takes no particle.` : got.length > 1 ? `One particle after ${word}.` : whyNot(concepts[gap]!, got as Particle))}
        onDone={onDone}
      />
    );
  return (
    <MeaningQuestion
      text={q.text}
      options={q.options.map((o) => ({ en: o.en, wrong: o.variant ? { ja: frameText(o.variant.frame), reason: o.variant.reason } : undefined }))}
      active
      effects={effects}
      onDone={onDone}
    />
  );
}

function Summary({ title, results, onAgain, onDone }: { title: string; results: readonly Result[]; onAgain: () => void; onDone: () => void }) {
  const right = results.filter((r) => r.outcome.correct).length;
  const passed = right >= COURSE_PRACTICE.levelUpScore;
  const missed = results.filter((r) => !r.outcome.correct);
  useStepKeys((key) => key === 'Escape' && onDone());
  return (
    <div className="flex flex-1 flex-col gap-5 pt-6">
      <div>
        <p className="text-sm font-semibold tracking-wider text-stone-500 uppercase dark:text-stone-400">Round done</p>
        <h2 className="text-2xl font-semibold">
          <Ja wrap>{title}</Ja>
        </h2>
      </div>
      <p className="text-4xl font-semibold tabular-nums">
        {right} <span className="text-xl font-normal text-stone-500 dark:text-stone-400">of {results.length}</span>
      </p>
      <p className="text-stone-600 dark:text-stone-300">
        {passed ? 'That makes this point solid. More rounds still help.' : `${COURSE_PRACTICE.levelUpScore} of ${results.length} in a round makes the point solid.`}
      </p>
      {missed.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-stone-500 dark:text-stone-400">To look at again</p>
          <ul className="divide-y divide-stone-200 rounded-2xl bg-white ring-1 ring-stone-200 dark:divide-stone-700 dark:bg-stone-800/60 dark:ring-stone-700">
            {missed.map(({ question }, i) => (
              <li key={i} className="px-3 py-2">
                {question.kind === 'meaning' ? <Ja wrap className="text-lg">{question.text}</Ja> : <MarkedText text={question.ja} className="text-lg" />}
                <p className="text-sm text-stone-500 dark:text-stone-400">{question.kind === 'meaning' ? question.options.find((o) => !o.variant)?.en : question.en}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-auto flex flex-col gap-3">
        <Button onClick={onAgain} autoFocus>
          Another round <KeyHint>Enter</KeyHint>
        </Button>
        <Button variant="secondary" onClick={onDone}>
          Back to the point
        </Button>
      </div>
    </div>
  );
}

// A practice round of a point taught the new way (chapters 1, 2
// and 5): ten generated questions (fill the gaps, build the sentence, pick
// what it means; for です sentences also type the ending and answer a
// question), only with grammar met so far and preferring words learned in
// Vocabulary. The first answer counts and is explained. Attempts go to the
// particle log under the level `course:<point id>`, which makes the point's score.
// The Grammar tab's Practice is a mixed round over every point learned, more
// of what slipped lately; it is logged as `course:mixed` and changes no point's score.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { VOCABULARY_BY_ID } from '../../data/vocabulary.ts';
import { db } from '../../db/instance.ts';
import { addParticleAttempt, getParticleAttempts, getSettings, getVocabCards } from '../../db/repo.ts';
import { COURSE_PRACTICE } from '../../engine/config.ts';
import {
  type CoursePointId,
  type CourseQuestion,
  MIXED_LEVEL,
  askedConcept,
  buildCourseRound,
  frameConcepts,
  frameEnglish,
  frameMarked,
  frameText,
  gapConcepts,
  mixWeights,
  shownWhere,
  whyNot,
} from '../../engine/coursePractice.ts';
import { pointById } from '../../engine/grammar.ts';
import { rngFromTime } from '../../engine/rng.ts';
import { NEW_COURSE } from '../../data/newCourse.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { BuildQuestion, GapsQuestion, MarkedText, MeaningQuestion, type Outcome, PickQuestion, TypeQuestion } from '../components/CourseQuestions.tsx';
import { DrillHeader, Ja } from '../components/Drill.tsx';
import { WhereStrip } from '../components/WhereStrip.tsx';
import { PROMPT } from '../drill.ts';
import { learnedPoints, loadCourseProgress } from '../grammarProgress.ts';
import { useStepKeys } from '../keys.ts';
import { navigate } from '../router.ts';
import { sfx } from '../sfx.ts';

/** Endings, which are longer than a particle but still one tile. */
const ENDING_PIECES: ReadonlySet<string> = new Set(['です', 'じゃないです', 'ですか']);

interface Loaded {
  effects: boolean;
  familiar: ReadonlySet<string>;
  /** A mixed round's points and their weights; undefined for a point's own round. */
  weights?: ReadonlyMap<CoursePointId, number>;
}

export function CoursePracticeScreen(props: { pointId: string } | { mixed: true }) {
  const pointId = 'pointId' in props ? props.pointId : null;
  const point = pointId === null ? null : pointById(NEW_COURSE, pointId);
  const back = pointId === null ? '#/grammar' : `#/grammar/${pointId}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void Promise.all([getSettings(db), getVocabCards(db), pointId === null ? Promise.all([loadCourseProgress(db, NEW_COURSE), getParticleAttempts(db)]) : null]).then(([settings, cards, mixed]) => {
      if (cancelled) return;
      const familiar = new Set(cards.flatMap((c) => VOCABULARY_BY_ID.get(c.wordId)?.kana ?? []));
      setLoaded({ effects: settings.soundEffects, familiar, weights: mixed ? mixWeights(learnedPoints(mixed[0]), mixed[1]) : undefined });
    }, console.error);
    return () => {
      cancelled = true;
    };
    // Read once: reading again for "Another round" would change the weights, and so the questions, of a round already shown.
  }, [pointId]);
  const learned = loaded?.weights ? [...loaded.weights.keys()] : [];
  // Nothing learned yet: a mixed round has nothing to mix.
  const nothing = pointId === null && loaded !== null && learned.length === 0;
  useEffect(() => {
    if ((pointId !== null && !point) || nothing) navigate('#/grammar');
  }, [pointId, point, nothing]);
  if ((pointId !== null && !point) || nothing) return null;
  return (
    <main className="mx-auto flex min-h-safe w-full max-w-lg flex-col px-4 pt-3 pb-6">
      {loaded &&
        (point ? (
          <Round key={round} point={point.id as CoursePointId} title={point.title} loaded={loaded} onExit={() => navigate(back)} onAgain={() => setRound((r) => r + 1)} />
        ) : (
          <Round key={round} point={learned.at(-1)!} title="Everything so far" loaded={loaded} mixed onExit={() => navigate(back)} onAgain={() => setRound((r) => r + 1)} />
        ))}
    </main>
  );
}

interface Result {
  question: CourseQuestion;
  outcome: Outcome;
}

const ASK: Record<CourseQuestion['kind'], string> = { fill: 'Fill the gaps', build: 'Build the sentence', meaning: 'What does it mean?', type: 'Type the end of the sentence', answer: 'Answer the question' };

/** What a question asks for; a typed question about an age, a price or the word pointing at something says so. */
function promptOf(q: CourseQuestion): string {
  if (q.kind !== 'type') return ASK[q.kind];
  if (q.frame.be?.noun.age !== undefined) return 'Say the age';
  if (q.frame.thing?.price !== undefined) return 'Say the price';
  if (q.frame.thing) return 'Type the word that points at it';
  return ASK.type;
}

function Round({ point, title, loaded, mixed = false, onExit, onAgain }: { point: CoursePointId; title: string; loaded: Loaded; mixed?: boolean; onExit: () => void; onAgain: () => void }) {
  const questions = useMemo(() => buildCourseRound({ point, rng: rngFromTime(new Date()), familiar: loaded.familiar, weights: loaded.weights }), [point, loaded.familiar, loaded.weights]);
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const question = questions[index];
  const answered = results.length > index;
  const where = question ? shownWhere(question) : null;

  const done = useCallback(
    (outcome: Outcome) => {
      const q = questions[index]!;
      setResults((r) => [...r, { question: q, outcome }]);
      const concepts = gapConcepts(q.frame);
      const variant = q.kind === 'meaning' ? q.options.find((o) => o.en === outcome.answer)?.variant : undefined;
      // A typed ending or an answer is about the sentence's ending, its age or price, or the word pointing at something.
      const missed =
        q.kind === 'meaning' ? (variant?.concept ? [variant.concept] : []) : q.kind === 'type' || q.kind === 'answer' ? (outcome.correct ? [] : [askedConcept(q)]) : [...new Set(outcome.missed.map((i) => concepts[i]!))];
      void addParticleAttempt(
        db,
        { sentence: frameText(q.frame), level: mixed ? MIXED_LEVEL : `course:${point}`, correct: outcome.correct, answer: outcome.answer, keys: [...new Set(frameConcepts(q.frame))], missed },
        new Date(),
      ).catch(console.error);
    },
    [questions, index, point, mixed],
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

  if (!question) return <Summary title={title} results={results} mixed={mixed} onAgain={onAgain} onDone={onExit} />;
  return (
    <>
      <DrillHeader title="Practice" onExit={onExit} levelName={title} progress={{ value: index, max: questions.length }} />
      <div className="flex flex-1 flex-col items-center gap-3 pt-4">
        <p className={PROMPT}>{promptOf(question)}</p>
        {where && <WhereStrip at={where.at} person={where.person} />}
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
        whyNot={(word, gap, got) => (gap < 0 ? `${word} takes no particle.` : got.length > 1 && !ENDING_PIECES.has(got) ? `One particle after ${word}.` : whyNot(concepts[gap]!, got))}
        onDone={onDone}
      />
    );
  if (q.kind === 'type') return <TypeQuestion spec={{ shown: q.shown, en: q.en, answer: q.answer, why: q.why }} mode="practice" active effects={effects} onDone={onDone} />;
  if (q.kind === 'answer') return <PickQuestion context={q.context} ja={q.ja} options={q.options} active effects={effects} onDone={onDone} />;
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

function Summary({ title, results, mixed, onAgain, onDone }: { title: string; results: readonly Result[]; mixed: boolean; onAgain: () => void; onDone: () => void }) {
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
        {mixed
          ? 'A mixed round keeps what you learned fresh. What you missed comes up more often next time.'
          : passed
            ? 'That makes this point solid. More rounds still help.'
            : `${COURSE_PRACTICE.levelUpScore} of ${results.length} in a round makes the point solid.`}
      </p>
      {missed.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-stone-500 dark:text-stone-400">To look at again</p>
          <ul className="divide-y divide-stone-200 rounded-2xl bg-white ring-1 ring-stone-200 dark:divide-stone-700 dark:bg-stone-800/60 dark:ring-stone-700">
            {missed.map(({ question }, i) => (
              <li key={i} className="px-3 py-2">
                {question.kind === 'meaning' ? <Ja wrap className="text-lg">{question.text}</Ja> : <MarkedText text={frameMarked(question.frame)} className="text-lg" />}
                <p className="text-sm text-stone-500 dark:text-stone-400">{frameEnglish(question.frame)}</p>
                {/* A question answered: its right answer too. */}
                {question.kind === 'answer' && (
                  <MarkedText text={question.options.find((o) => o.right)!.text} className="mt-1 text-base" />
                )}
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
          {mixed ? 'Done' : 'Back to the point'}
        </Button>
      </div>
    </div>
  );
}

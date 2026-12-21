// A point of the grammar course taught the new way (chapters 1, 2 and 5):
// its page (Learn, then Practise, with Notes to look things up), and the
// lesson itself, one teaching moment a screen like a tutor at a textbook: an
// explanation with its example, a question, the next explanation. Each screen
// replaces the one before; ← goes back, and a lesson left part of the way
// through goes on where it was left.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { COURSE_LESSONS, NEW_COURSE, chapterLabel, chapterOf } from '../../data/newCourse.ts';
import { db } from '../../db/instance.ts';
import { getSettings } from '../../db/repo.ts';
import { type GrammarPoint, NO_PROGRESS, allPoints, nextStep, stepDone } from '../../engine/grammar.ts';
import { type Lesson, type LessonBeat, type LessonQuestion, gapsOf, generalWhy, isQuestion, lessonScreens } from '../../engine/lesson.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { WhereStrip } from '../components/WhereStrip.tsx';
import { AnsweredQuestion, BuildQuestion, ChooseQuestion, GapsQuestion, MarkedText, type Outcome, Rich, SupportChip, TypeQuestion } from '../components/CourseQuestions.tsx';
import { DrillHeader, Ja } from '../components/Drill.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { type CourseProgress, type LessonPlace, loadCourseProgress, markPoint, saveLessonPlace } from '../grammarProgress.ts';
import { useStepKeys } from '../keys.ts';
import { navigate } from '../router.ts';
import { sfx } from '../sfx.ts';
import { CourseNotes } from './CourseNotes.tsx';

const pointHash = (point: GrammarPoint) => `#/grammar/${point.id}`;
const GRAMMAR_TAB = '#/grammar';

/** A point taught by an interactive lesson: its page, the lesson, and its notes in a sheet over either. */
export function InteractivePoint({ point, learn = false }: { point: GrammarPoint; learn?: boolean }) {
  const lesson = COURSE_LESSONS[point.id]!;
  const [view, setView] = useState<'steps' | 'learn'>(learn ? 'learn' : 'steps');
  const [notes, setNotes] = useState(false);
  const [progress, setProgress] = useState<CourseProgress | null>(null);
  /** The lesson opened from its start ("Start the lesson from the beginning"), not where it was left. */
  const [fromStart, setFromStart] = useState(false);
  const [effects, setEffects] = useState(true);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void Promise.all([loadCourseProgress(db, NEW_COURSE), getSettings(db)]).then(([all, settings]) => {
      if (cancelled) return;
      setProgress(all.get(point.id) ?? { ...NO_PROGRESS, place: null });
      setEffects(settings.soundEffects);
    }, console.error);
    return () => {
      cancelled = true;
    };
  }, [point, version]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);

  const practise = useCallback(() => navigate(`${pointHash(point)}/practice`), [point]);
  const learned = useCallback(
    (right: number, total: number) => {
      void (async () => {
        await markPoint(db, point.id, 'read');
        await markPoint(db, point.id, { right, total });
        setVersion((v) => v + 1);
      })().catch(console.error);
    },
    [point],
  );

  return (
    <main className="mx-auto flex min-h-safe w-full max-w-lg flex-col px-4 pt-3 pb-6">
      {view === 'learn' ? (
        // Opened straight from the tab, closing it goes back there; to the point's page, that page reads where it was left again.
        progress && (
          <LessonPlayer
            point={point}
            lesson={lesson}
            saved={fromStart ? null : progress.place}
            effects={effects}
            paused={notes}
            onExit={() => {
              if (learn) navigate(GRAMMAR_TAB);
              else {
                setView('steps');
                setVersion((v) => v + 1);
              }
            }}
            onNotes={() => setNotes(true)}
            onLearned={learned}
            onPractise={practise}
          />
        )
      ) : (
        <PointSteps
          point={point}
          lesson={lesson}
          progress={progress}
          paused={notes}
          onLearn={(again) => {
            if (again) saveLessonPlace(db, point.id, null).catch(console.error);
            setFromStart(again);
            setView('learn');
          }}
          onPractise={practise}
          onNotes={() => setNotes(true)}
        />
      )}
      {notes && (
        <Sheet title="Notes" onClose={() => setNotes(false)}>
          <h3 className="text-xl font-semibold">
            <Ja wrap>{point.title}</Ja>
          </h3>
          <CourseNotes pointId={point.id} />
        </Sheet>
      )}
    </main>
  );
}

// ---- The point's page ----

function PointSteps({
  point,
  lesson,
  progress,
  paused,
  onLearn,
  onPractise,
  onNotes,
}: {
  point: GrammarPoint;
  lesson: Lesson;
  progress: CourseProgress | null;
  paused: boolean;
  onLearn: (fromStart: boolean) => void;
  onPractise: () => void;
  onNotes: () => void;
}) {
  const screens = lessonScreens(lesson.beats).length;
  const chapter = chapterOf(point);
  const place = progress?.place ?? null;
  const points = allPoints(NEW_COURSE);
  const following = points[points.indexOf(point) + 1];
  const next = progress && nextStep(point, progress);
  const onward = progress !== null && next === null && following !== undefined;
  const questions = lesson.beats.filter(isQuestion).length;
  const main = useCallback(() => {
    if (!progress) return;
    if (onward) navigate(pointHash(following));
    else if (next === 'read') onLearn(false);
    else onPractise();
  }, [progress, onward, following, next, onLearn, onPractise]);
  useStepKeys((key, e) => {
    if (paused) return;
    if (key === 'Escape') navigate(GRAMMAR_TAB);
    else if (key === 'Enter') {
      e.preventDefault();
      main();
    }
  });

  const score = progress?.score;
  const rows = [
    { id: 'read' as const, name: 'Learn', note: place ? `Left at screen ${place.screen + 1} of ${screens}` : `An interactive lesson: ${screens} screens, ${questions} of them questions`, open: () => onLearn(false) },
    { id: 'practise' as const, name: 'Practise', note: `Rounds of ten, new sentences every time${score ? ` · last ${score.total}: ${score.right} right` : ''}`, open: onPractise },
  ];
  return (
    <>
      <DrillHeader title="Grammar" onExit={() => navigate(GRAMMAR_TAB)} levelName={chapter ? chapterLabel(chapter) : undefined} onForms={onNotes} formsLabel="Notes" />
      <div className="flex flex-1 flex-col gap-5 pt-2">
        <div>
          <h2 className="text-2xl font-semibold">
            <Ja wrap>{point.title}</Ja>
          </h2>
          <p className="text-stone-500 dark:text-stone-400">
            <Rich text={point.summary} />
          </p>
        </div>
        <ol className="flex flex-col gap-3">
          {rows.map((row, i) => {
            const done = progress !== null && stepDone(point, row.id, progress);
            const isNext = row.id === next;
            return (
              <li key={row.id}>
                <button
                  type="button"
                  onClick={row.open}
                  className={`flex w-full items-center gap-4 rounded-2xl bg-white p-4 text-left transition-colors hover:ring-accent-400 dark:bg-stone-800/60 ${isNext ? 'ring-2 ring-accent-600 dark:ring-accent-400' : 'ring-1 ring-stone-200 dark:ring-stone-700'}`}
                >
                  <span
                    className={`flex size-9 shrink-0 items-center justify-center rounded-full font-medium ${done ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200' : 'bg-stone-100 text-stone-600 dark:bg-stone-700 dark:text-stone-300'}`}
                    aria-label={done ? 'done' : undefined}
                  >
                    {done ? '✓' : i + 1}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold">{row.name}</span>
                    <span className="text-sm text-stone-500 dark:text-stone-400">{progress ? row.note : ' '}</span>
                  </span>
                  <span className="text-xl text-stone-400" aria-hidden>
                    ›
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        {place && (
          <button type="button" onClick={() => onLearn(true)} className="self-start px-1 text-sm text-accent-700 underline-offset-4 hover:underline dark:text-accent-400">
            Start the lesson from the beginning
          </button>
        )}
        <p className="px-1 text-sm text-stone-500 dark:text-stone-400">
          The notes (top right) have everything of the lesson in one page, to look up later.
        </p>
        {progress && (
          <Button onClick={main} className="mt-auto">
            {onward ? (
              <>
                Next point: <Ja>{following.title}</Ja>
              </>
            ) : next === 'read' ? (
              place ? 'Continue the lesson' : 'Start the lesson'
            ) : (
              'Practise'
            )}{' '}
            <KeyHint>Enter</KeyHint>
          </Button>
        )}
      </div>
    </>
  );
}

// ---- The lesson ----

/** How a lesson question explains a wrong particle: the line written for it, else a general one. */
function lessonWhy(q: LessonQuestion) {
  const gaps = q.kind === 'gaps' || q.kind === 'build' ? gapsOf(q.ja) : [];
  return {
    gap: (gap: number, picked: string) => (q.kind === 'gaps' ? q.why?.[gap]?.[picked as never] : undefined) ?? generalWhy(picked, gaps[gap]?.answers ?? ['']),
    word: (word: string, gap: number, got: string) => (q.kind === 'build' ? q.why?.[word]?.[got as never] : undefined) ?? (gap < 0 ? (got ? `${word} takes no particle.` : '') : generalWhy(got, gaps[gap]!.answers!)),
  };
}

function LessonPlayer({
  point,
  lesson,
  saved,
  effects,
  paused,
  onExit,
  onNotes,
  onLearned,
  onPractise,
}: {
  point: GrammarPoint;
  lesson: Lesson;
  /** Where the lesson was left, to go on from there. */
  saved: LessonPlace | null;
  effects: boolean;
  paused: boolean;
  onExit: () => void;
  onNotes: () => void;
  onLearned: (right: number, total: number) => void;
  onPractise: () => void;
}) {
  const { beats } = lesson;
  const screens = useMemo(() => lessonScreens(beats), [beats]);
  const resumeAt = saved && saved.screen < screens.length ? saved.screen : 0;
  /** The screen shown, and the furthest one reached (the screens up to it stay mounted, so going back finds them as they were). */
  const [at, setAt] = useState(resumeAt);
  const [reached, setReached] = useState(resumeAt);
  const [outcomes, setOutcomes] = useState<Record<number, Outcome>>(saved?.outcomes ?? {});
  /** Questions answered on an earlier visit: shown as they ended, not asked again. */
  const [restored] = useState(() => new Set(Object.keys(saved?.outcomes ?? {}).map(Number)));
  const [finished, setFinished] = useState(false);
  const question = screens[at]!.find((i) => isQuestion(beats[i]!));
  const waiting = question !== undefined && !outcomes[question];

  useEffect(() => {
    if (!finished && (reached > 0 || Object.keys(outcomes).length > 0)) saveLessonPlace(db, point.id, { screen: reached, outcomes }).catch(console.error);
  }, [point.id, reached, outcomes, finished]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [at, finished]);

  const advance = useCallback(() => {
    if (waiting) return;
    if (at < reached) setAt(at + 1);
    else if (at + 1 < screens.length) {
      setAt(at + 1);
      setReached(at + 1);
    } else {
      const asked = Object.values(outcomes);
      saveLessonPlace(db, point.id, null).catch(console.error);
      onLearned(asked.filter((o) => o.correct).length, asked.length);
      if (effects) sfx.play('complete');
      setFinished(true);
    }
  }, [waiting, at, reached, screens.length, outcomes, point.id, onLearned, effects]);
  const back = useCallback(() => setAt((a) => Math.max(0, a - 1)), []);

  useStepKeys((key, e) => {
    if (paused) return;
    if (key === 'Escape') onExit();
    else if (key === 'Enter' && (finished || !waiting)) {
      // Cancelled where it acts, so a button that appears now (Continue, Practise now) doesn't take the same press; while a question waits, Enter is the question's.
      e.preventDefault();
      if (finished) onPractise();
      else advance();
    }
  });

  if (finished) {
    const asked = Object.values(outcomes);
    return <LessonDone point={point} lesson={lesson} right={asked.filter((o) => o.correct).length} total={asked.length} onPractise={onPractise} onBack={onExit} />;
  }
  const last = at + 1 === screens.length;
  return (
    <>
      <DrillHeader title="Lesson" onExit={onExit} onBack={at > 0 ? back : undefined} onForms={onNotes} formsLabel="Notes" progress={{ value: at + (waiting ? 0 : 1), max: screens.length }} />
      <div className="flex flex-1 flex-col">
        {screens.slice(0, reached + 1).map((indices, s) => (
          <div key={s} className={s === at ? 'flex flex-col gap-5 pt-2' : 'hidden'}>
            {s === 0 && (
              <h2 className="text-2xl font-semibold">
                <Ja wrap>{point.title}</Ja>
              </h2>
            )}
            {indices.map((i) => (
              <Beat key={i} beat={beats[i]!} restored={restored.has(i) ? outcomes[i] : undefined} active={s === at && !paused} effects={effects} onDone={(outcome) => setOutcomes((o) => (o[i] ? o : { ...o, [i]: outcome }))} />
            ))}
          </div>
        ))}
        <div className="sticky bottom-0 -mx-4 mt-auto bg-stone-50/95 px-4 pt-6 pb-2 backdrop-blur dark:bg-stone-900/95">
          {!waiting && (
            <Button key={at} onClick={advance} className="w-full" autoFocus>
              {last ? 'Finish the lesson' : 'Continue'} <KeyHint>Enter</KeyHint>
            </Button>
          )}
        </div>
      </div>
    </>
  );
}

function Beat({ beat, restored, active, effects, onDone }: { beat: LessonBeat; restored?: Outcome; active: boolean; effects: boolean; onDone: (outcome: Outcome) => void }) {
  switch (beat.kind) {
    case 'say':
      return (
        <p className="text-lg leading-relaxed text-stone-800 dark:text-stone-100">
          <Rich text={beat.text} />
        </p>
      );
    case 'example':
      return (
        <div className="flex flex-col gap-2 rounded-2xl bg-white px-4 py-3 text-center ring-1 ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700">
          {beat.where && <WhereStrip at={beat.where.at} person={beat.where.person} />}
          <MarkedText text={beat.ja} className="text-2xl" />
          <p className="mt-1 text-stone-600 dark:text-stone-300">{beat.en}</p>
          {beat.note && (
            <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
              <Rich text={beat.note} />
            </p>
          )}
        </div>
      );
    case 'compare':
      return (
        <div className="flex flex-col gap-2">
          {beat.intro && (
            <p className="text-stone-600 dark:text-stone-300">
              <Rich text={beat.intro} />
            </p>
          )}
          <div className="divide-y divide-stone-200 rounded-2xl bg-white ring-1 ring-stone-200 dark:divide-stone-700 dark:bg-stone-800/60 dark:ring-stone-700">
            {beat.rows.map((row, i) => (
              <div key={i} className="px-4 py-2.5">
                <MarkedText text={row.ja} className="text-xl" />
                <p className="text-stone-600 dark:text-stone-300">
                  {row.en}
                  {row.note && (
                    <span className="text-sm text-stone-500 dark:text-stone-400">
                      {' · '}
                      <Rich text={row.note} />
                    </span>
                  )}
                </p>
              </div>
            ))}
          </div>
        </div>
      );
    case 'words':
      return (
        <div className="flex flex-col gap-2">
          {beat.intro && <p className="text-stone-600 dark:text-stone-300">{beat.intro}</p>}
          <div className="flex flex-wrap gap-2">
            {beat.items.map((item) => (
              <span key={item.ja} className="flex items-baseline gap-2 rounded-xl bg-white px-3 py-1.5 ring-1 ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700">
                <Ja className="text-lg">{item.ja}</Ja>
                <span className="text-sm text-stone-500 dark:text-stone-400">{item.en}</span>
              </span>
            ))}
          </div>
        </div>
      );
    default:
      return <QuestionBeat q={beat} restored={restored} active={active} effects={effects} onDone={onDone} />;
  }
}

function QuestionBeat({ q, restored, active, effects, onDone }: { q: LessonQuestion; restored?: Outcome; active: boolean; effects: boolean; onDone: (outcome: Outcome) => void }) {
  const why = lessonWhy(q);
  return (
    <section className="flex flex-col gap-3 rounded-3xl bg-stone-100 p-3 sm:p-4 dark:bg-stone-900">
      <div className="flex items-center gap-2">
        <SupportChip support={q.support} />
        <p className="text-sm font-medium text-stone-600 dark:text-stone-300">
          <Rich text={q.ask} />
        </p>
      </div>
      {q.where && <WhereStrip at={q.where.at} person={q.where.person} />}
      {restored && <AnsweredQuestion q={q} correct={restored.correct} />}
      {!restored && q.kind === 'gaps' && <GapsQuestion spec={q} mode="learn" active={active} effects={effects} whyNot={why.gap} onDone={onDone} />}
      {!restored && q.kind === 'choose' && <ChooseQuestion spec={q} active={active} effects={effects} onDone={onDone} />}
      {!restored && q.kind === 'build' && <BuildQuestion spec={q} mode="learn" active={active} effects={effects} whyNot={why.word} onDone={onDone} />}
      {!restored && q.kind === 'type' && <TypeQuestion spec={q} mode="learn" active={active} effects={effects} onDone={onDone} />}
    </section>
  );
}

function LessonDone({ point, lesson, right, total, onPractise, onBack }: { point: GrammarPoint; lesson: Lesson; right: number; total: number; onPractise: () => void; onBack: () => void }) {
  return (
    <div className="flex flex-1 flex-col gap-5 pt-6">
      <div>
        <p className="text-sm font-semibold tracking-wider text-stone-500 uppercase dark:text-stone-400">Lesson done</p>
        <h2 className="text-2xl font-semibold">
          <Ja wrap>{point.title}</Ja>
        </h2>
      </div>
      <ul className="flex flex-col gap-2 rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700">
        {lesson.recap.map((line) => (
          <li key={line} className="flex gap-2">
            <span className="text-accent-600 dark:text-accent-400" aria-hidden>
              •
            </span>
            <span>
              <Rich text={line} />
            </span>
          </li>
        ))}
      </ul>
      <p className="text-stone-600 dark:text-stone-300">
        Right the first time, without hints: {right} of {total} questions.
      </p>
      <div className="mt-auto flex flex-col gap-3">
        <Button onClick={onPractise} autoFocus>
          Practise now <KeyHint>Enter</KeyHint>
        </Button>
        <Button variant="secondary" onClick={onBack}>
          Back to the point
        </Button>
      </div>
    </div>
  );
}

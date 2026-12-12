import { type ReactNode, useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { db } from '../../db/instance.ts';
import { getParticleAttempts } from '../../db/repo.ts';
import { PARTICLES } from '../../engine/config.ts';
import { type Job, type Particle, type ParticleLevel, type Token, CONTRAST, JOB_INFO, PARTICLE_LEVELS, levelParticles, slotsOf } from '../../engine/particles.ts';
import type { ParticleAttemptRecord } from '../../types.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { DrillHeader, Ja, LevelChips } from '../components/Drill.tsx';
import { Example } from '../components/Lesson.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { type FromPoint, CARD, NOTE, PROMPT, recentScore, useAnsweredKeys } from '../drill.ts';
import { PARTICLE_LEVEL_INFO, loadParticleLevel, saveParticleLevel } from '../particleLevels.ts';
import { navigate } from '../router.ts';
import { type ParticleFeedback, type ParticleView, ParticlePracticeController } from '../state/ParticlePracticeController.ts';
import { useRoundSounds } from '../useRoundSounds.ts';

type Active = Extract<ParticleView, { status: 'active' }>;

const ACCENT = 'font-semibold text-accent-700 dark:text-accent-300';
/** How "no particle" is written on a button and in an answer. */
const NONE = '–';
const shown = (p: Particle) => (p === '' ? NONE : p);

/**
 * Particles: pick a level, then rounds of sentences whose particles are all
 * gaps, filled from the left out of every particle met so far.
 */
export function ParticlePracticeScreen({ point }: { point?: FromPoint<ParticleLevel> } = {}) {
  const [level, setLevel] = useState<ParticleLevel>(() => point?.level ?? loadParticleLevel());
  /** Null on the start page; counts rounds, so each gets a fresh controller. From a point of the course a round starts at once. */
  const [round, setRound] = useState<number | null>(point ? 1 : null);
  const home = point?.back ?? '#/language';
  const [controller, setController] = useState<ParticlePracticeController | null>(null);
  const [forms, setForms] = useState(false);

  useEffect(() => {
    if (round === null) return;
    let cancelled = false;
    ParticlePracticeController.start(db, level).then((c) => !cancelled && setController(c), console.error);
    return () => {
      cancelled = true;
    };
  }, [round, level]);

  const flush = () => controller?.flush() ?? Promise.resolve();
  const exit = () => void flush().then(() => navigate(home));
  const choose = useCallback(
    (next: ParticleLevel) => {
      // The level remembered is the drill's own, not the one a point brought.
      if (!point) saveParticleLevel(next);
      setLevel(next);
    },
    [point],
  );
  const start = useCallback(
    (next: ParticleLevel) => {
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
          <DrillHeader title="Particles" onExit={exit} onForms={showForms} formsLabel="All particles" />
          <Start level={level} onLevel={choose} onStart={start} paused={forms} />
        </>
      ) : controller ? (
        <Round key={round} controller={controller} onExit={exit} onLevels={toLevels} onStart={start} onForms={showForms} paused={forms} fromPoint={point !== undefined} />
      ) : (
        <>
          <DrillHeader title="Particles" onExit={exit} />
          <p className="m-auto text-stone-500 dark:text-stone-400">Loading…</p>
        </>
      )}
      {forms && (
        <Sheet title="All particles" onClose={() => setForms(false)}>
          <AllParticles />
        </Sheet>
      )}
    </main>
  );
}

// ---- Start: the level, and its rule ----

interface Rule {
  example: string;
  meaning: string;
  job: string;
}
const rule = (example: string, meaning: string, job: string): Rule => ({ example, meaning, job });

/**
 * Three particles aren't read as their kana is: a peek shows "wa", "e" and
 * "o", so the level that brings one in says so, and so does the reference.
 */
const READ_AS: Partial<Record<Particle, string>> = { は: 'wa', へ: 'e', を: 'o' };

const RULES: Record<ParticleLevel, { heading: string; rules: readonly Rule[]; note: ReactNode }> = {
  desu: {
    heading: 'New at this level: three particles in です sentences',
    rules: [rule('わたし[は] がくせいです', 'I am a student', 'who it is about'), rule('わたし[の] ほん', 'my book', 'whose'), rule('わたし[も] がくせいです', 'I am a student too', 'also')],
    note: (
      <>
        A particle comes after its word and says what that word does in the sentence. As a particle, <Ja>は</Ja> is read “{READ_AS.は}”, not “ha”.
      </>
    ),
  },
  doing: {
    heading: 'New at this level: what is done, and where',
    rules: [rule('すし[を] たべます', 'eat sushi', 'what it is done to'), rule('うち[で] たべます', 'eat at home', 'where it is done')],
    note: (
      <>
        <Ja>を</Ja> is read “{READ_AS.を}”, and is only ever this particle. Every particle in a sentence is a gap: fill them from the left.
      </>
    ),
  },
  going: {
    heading: 'New at this level: where to, and when',
    rules: [
      rule('がっこう[に] いきます', 'go to school', 'where one goes'),
      rule('がっこう[へ] いきます', 'go to school', 'the same: へ is right here too'),
      rule('しちじ[に] おきます', 'get up at seven', 'at what time (never へ)'),
      rule('あした いきます', 'go tomorrow', 'no particle'),
    ],
    note: (
      <>
        As a particle, <Ja>へ</Ja> is read “{READ_AS.へ}”, not “he”. It marks a direction, so it can stand for <Ja>に</Ja> only where someone goes. Times counted from today (
        <Ja>あした</Ja>, <Ja>きょう</Ja>, <Ja>まいにち</Ja>) take no particle: pick {NONE}.
      </>
    ),
  },
  niDe: {
    heading: 'Nothing new, one decision: the same place, two jobs',
    rules: [
      rule('がっこう[に] いきます', 'go to school', 'where one goes'),
      rule('がっこう[で] べんきょうします', 'study at school', 'where it is done'),
      rule('ともだち[に] あいます', 'meet a friend', 'this verb takes に'),
    ],
    note: (
      <>
        The place doesn’t decide; the verb does. <Ja>あいます</Ja> (meet) and <Ja>のります</Ja> (get on) take <Ja>に</Ja> where English has no word at all.
      </>
    ),
  },
  ga: {
    heading: 'New at this level: what there is, and what is liked',
    rules: [rule('へや[に] つくえ[が] あります', 'there is a desk in the room', 'where it is, what is there'), rule('わたし[は] すし[が] すきです', 'I like sushi', 'what is liked')],
    note: (
      <>
        With <Ja>あります</Ja> and <Ja>います</Ja> the place takes <Ja>に</Ja>, not <Ja>で</Ja>: nothing is being done there.
      </>
    ),
  },
  all: {
    heading: 'New at this level: と, and everything so far',
    rules: [rule('ともだち[と] いきます', 'go with a friend', 'together with'), rule('やさい[と] さかな', 'vegetables and fish', 'and')],
    note: 'Half of each round comes from the earlier levels, in longer sentences.',
  },
};

function Start({
  level,
  onLevel,
  onStart,
  paused,
}: {
  level: ParticleLevel;
  onLevel: (level: ParticleLevel) => void;
  onStart: (level: ParticleLevel) => void;
  /** A sheet is open over the page: keys go to it. */
  paused: boolean;
}) {
  const [attempts, setAttempts] = useState<ParticleAttemptRecord[]>([]);
  useEffect(() => {
    let cancelled = false;
    getParticleAttempts(db).then((a) => !cancelled && setAttempts(a), console.error);
    return () => {
      cancelled = true;
    };
  }, []);

  // Enter starts; 1–6 and the arrow keys choose the level.
  useEffect(() => {
    if (paused) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const index = PARTICLE_LEVELS.indexOf(level);
      const picked = e.key === 'ArrowLeft' ? PARTICLE_LEVELS[index - 1] : e.key === 'ArrowRight' ? PARTICLE_LEVELS[index + 1] : PARTICLE_LEVELS[Number(e.key) - 1];
      if (picked) onLevel(picked);
      else if (e.key === 'Enter' && !(e.target as HTMLElement | null)?.closest('button, a')) onStart(level);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paused, level, onLevel, onStart]);

  const { name, example } = PARTICLE_LEVEL_INFO[level];
  const score = recentScore(attempts, level, PARTICLES);
  const { heading, rules, note } = RULES[level];
  return (
    <div className="flex flex-1 flex-col gap-4 pt-1">
      <div className="text-center">
        <p className="text-2xl font-semibold">Which particle?</p>
        <p className="text-stone-500 dark:text-stone-400">
          <Ja wrap>は、を、に、で</Ja>
        </p>
      </div>
      <div className="flex flex-col items-center gap-3">
        <LevelChips
          levels={PARTICLE_LEVELS.map((id) => ({ id, name: PARTICLE_LEVEL_INFO[id].name, passed: recentScore(attempts, id, PARTICLES)?.passed ?? false }))}
          selected={level}
          onSelect={onLevel}
        />
        <div className="mt-1 text-center">
          <p className="font-medium">
            <Ja>{name}</Ja>
          </p>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            {example}
            {score && ` · last ${score.total}: ${score.right} right`}
          </p>
        </div>
      </div>
      <section className={CARD} aria-label="The rule at this level">
        <h2 className="px-1 text-sm text-stone-500 dark:text-stone-400">{heading}</h2>
        <ul className="mt-2 flex flex-col gap-2.5 px-1">
          {rules.map((r) => (
            <li key={r.example}>
              <Example text={r.example} className="text-xl" />
              <p className="text-sm text-stone-500 dark:text-stone-400">
                {r.meaning} · {r.job}
              </p>
            </li>
          ))}
        </ul>
        <p className={NOTE}>{note}</p>
      </section>
      <Button onClick={() => onStart(level)} className="mt-auto">
        Start <KeyHint>Enter</KeyHint>
      </Button>
    </div>
  );
}

/** An example for every job, for the reference. */
const JOB_EXAMPLES: Record<Job, [string, string]> = {
  'wa:topic': ['わたし[は] がくせいです', 'I am a student'],
  'no:of': ['わたし[の] ほん', 'my book'],
  'mo:also': ['わたし[も] いきます', 'I go too'],
  'o:object': ['ほん[を] よみます', 'read a book'],
  'de:place': ['うち[で] たべます', 'eat at home'],
  'ni:destination': ['がっこう[に] いきます', 'go to school (へ too)'],
  'ni:time': ['しちじ[に] おきます', 'get up at seven'],
  'none:time': ['あした いきます', 'go tomorrow'],
  'ni:verb': ['ともだち[に] あいます', 'meet a friend'],
  'ni:exists': ['へや[に] あります', 'it is in the room'],
  'ga:exists': ['ほん[が] あります', 'there is a book'],
  'ga:liked': ['すし[が] すきです', 'like sushi'],
  'to:with': ['ともだち[と] いきます', 'go with a friend'],
  'to:and': ['やさい[と] さかな', 'vegetables and fish'],
};

/** The whole reference, in a sheet: every particle with each of its jobs. */
function AllParticles() {
  const particles = levelParticles('all');
  const jobs = Object.keys(JOB_INFO) as Job[];
  return (
    <div className="flex flex-col gap-3">
      {particles.map((p) => (
        <div key={p} className={CARD}>
          <h3 className="px-1 font-semibold">
            <Ja className={`text-xl ${ACCENT}`}>{shown(p)}</Ja>
            {p === '' && <span className="ml-2 text-sm font-normal text-stone-500 dark:text-stone-400">no particle</span>}
            {READ_AS[p] && <span className="ml-2 text-sm font-normal text-stone-500 dark:text-stone-400">read “{READ_AS[p]}”</span>}
            {p === 'へ' && <span className="text-sm font-normal text-stone-500 dark:text-stone-400"> · a direction; as に for going somewhere</span>}
          </h3>
          <ul className="mt-1 flex flex-col gap-1.5 px-1">
            {jobs
              .filter((job) => JOB_INFO[job].particle === (p === 'へ' ? 'に' : p) && (p !== 'へ' || job === 'ni:destination'))
              .map((job) => (
                <li key={job} className="flex items-baseline justify-between gap-3">
                  <span>
                    <Example text={p === 'へ' ? 'がっこう[へ] いきます' : JOB_EXAMPLES[job][0]} />
                    <span className="block text-xs text-stone-500 dark:text-stone-400">{p === 'へ' ? 'go to school' : JOB_EXAMPLES[job][1]}</span>
                  </span>
                  <span className="text-right text-sm text-stone-500 dark:text-stone-400">{JOB_INFO[job].label}</span>
                </li>
              ))}
          </ul>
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
  paused,
  fromPoint,
}: {
  controller: ParticlePracticeController;
  onExit: () => void;
  onLevels: () => void;
  onStart: (level: ParticleLevel) => void;
  onForms: () => void;
  paused: boolean;
  fromPoint: boolean;
}) {
  const view = useSyncExternalStore(controller.subscribe, controller.getView);
  useRoundSounds(view.status === 'active' ? view.feedback : null, view.status === 'done', view.audio.effects);
  return (
    <>
      <DrillHeader
        title="Particles"
        onExit={onExit}
        levelName={PARTICLE_LEVEL_INFO[view.level].name}
        progress={view.status === 'active' ? { value: view.position, max: view.total } : undefined}
      />
      {view.status === 'active' && <Step key={view.position} view={view} controller={controller} onForms={onForms} paused={paused} />}
      {view.status === 'done' && <Summary view={view} onLevels={onLevels} onStart={onStart} fromPoint={fromPoint} />}
    </>
  );
}

type GapTone = 'open' | 'next' | 'filled' | 'solved';
const GAP: Record<GapTone, string> = {
  open: 'border-stone-300 dark:border-stone-600',
  next: 'border-accent-600 bg-accent-100 dark:border-accent-400 dark:bg-accent-900/40',
  filled: 'border-accent-600 text-accent-700 dark:border-accent-400 dark:text-accent-300',
  solved: 'text-accent-700 dark:text-accent-300',
};

/** The sentence, each word with its gap: empty, filled, or solved. */
function Sentence({ tokens, gaps, className = '' }: { tokens: readonly Token[]; gaps: readonly { text: string; tone: GapTone }[]; className?: string }) {
  let slot = 0;
  return (
    <p className={`flex flex-wrap items-baseline justify-center gap-x-[0.45em] gap-y-2 font-kana ${className}`} lang="ja">
      {tokens.map((token, i) => {
        const gap = token.slot ? gaps[slot++] : undefined;
        const solved = gap?.tone === 'solved';
        return (
          <span key={i} className="whitespace-nowrap">
            <Ja>{token.kana}</Ja>
            {gap && (solved ? gap.text !== '' : true) && (
              <span className={`inline-block text-center font-semibold ${solved ? '' : 'mx-[0.12em] min-w-[1.3em] rounded-t-md border-b-2'} ${GAP[gap.tone]}`}>{gap.text || ' '}</span>
            )}
          </span>
        );
      })}
    </p>
  );
}

function Step({ view, controller, onForms, paused }: { view: Active; controller: ParticlePracticeController; onForms: () => void; paused: boolean }) {
  const { sentence, options, picks, feedback } = view;
  const slots = slotsOf(sentence);
  const next = useCallback(() => controller.next(), [controller]);
  useAnsweredKeys(feedback !== null, noop, next);

  // 1–9 and 0 pick a particle; Backspace empties the last gap.
  useEffect(() => {
    if (feedback || paused) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Backspace') controller.undo();
      else if (/^[0-9]$/.test(e.key)) {
        const option = options[(Number(e.key) + 9) % 10];
        if (option !== undefined) controller.pick(option);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [feedback, paused, options, controller]);

  const gaps = slots.map((slot, i): { text: string; tone: GapTone } =>
    feedback
      ? { text: slot.answers[0]!, tone: 'solved' }
      : i < picks.length
        ? { text: shown(picks[i]!), tone: 'filled' }
        : { text: '', tone: i === picks.length ? 'next' : 'open' },
  );

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-col items-center gap-3 pt-4 text-center">
        <p className={PROMPT}>{slots.length === 1 ? 'Fill the gap' : 'Fill the gaps'}</p>
        <div className="flex min-h-32 w-full flex-col items-center justify-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700">
          <Sentence tokens={sentence.tokens} gaps={gaps} className="text-2xl" />
          <p className="text-sm text-stone-500 dark:text-stone-400">{sentence.meaning}</p>
        </div>
        {!feedback && (
          <>
            <div className="grid w-full grid-cols-5 gap-2" role="group" aria-label="Particles">
              {options.map((p, i) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => controller.pick(p)}
                  aria-label={p === '' ? 'No particle' : p}
                  className="relative flex min-h-14 items-center justify-center rounded-xl bg-white font-kana text-2xl ring-1 ring-stone-300 transition-colors hover:ring-accent-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 dark:bg-stone-800 dark:ring-stone-600"
                  lang="ja"
                >
                  <Ja>{shown(p)}</Ja>
                  <span className="absolute top-1 right-1.5 hidden font-sans text-[0.65rem] text-stone-400 lg:block">{(i + 1) % 10}</span>
                </button>
              ))}
            </div>
            <div className="grid w-full grid-cols-2 gap-3">
              <Button type="button" variant="secondary" onClick={() => controller.giveUp()}>
                I don’t know
              </Button>
              <Button type="button" variant="secondary" disabled={picks.length === 0} onClick={() => controller.undo()}>
                Undo
              </Button>
            </div>
          </>
        )}
      </div>
      {feedback && <Answer view={view} feedback={feedback} onForms={onForms} onNext={next} />}
    </div>
  );
}

const noop = () => {};

/** After the last gap: the verdict, each particle's job, and for a wrong pick a sentence where it would have been right. */
function Answer({ view, feedback, onForms, onNext }: { view: Active; feedback: ParticleFeedback; onForms: () => void; onNext: () => void }) {
  const { sentence } = view;
  const marked = sentence.tokens.filter((t) => t.slot);
  const wrongPicks = [...new Set(feedback.results.flatMap((r) => (!r.correct && r.picked !== null ? [r.picked] : [])))];
  const others = feedback.results.some((r) => r.other);
  return (
    <div className="mt-4 flex flex-col items-center gap-2.5 text-center" aria-live="polite">
      <p className={`font-medium ${feedback.correct ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>{feedback.correct ? 'Correct' : 'Not quite'}</p>
      <ul className="w-full divide-y divide-stone-200 rounded-2xl bg-white text-left ring-1 ring-stone-200 dark:divide-stone-700 dark:bg-stone-800 dark:ring-stone-700">
        {marked.map((token, i) => {
          const result = feedback.results[i]!;
          const slot = token.slot!;
          return (
            <li key={i} className="flex items-baseline justify-between gap-3 px-4 py-1.5">
              <span className="font-kana text-lg whitespace-nowrap" lang="ja">
                <Ja>{token.kana}</Ja>
                <Ja className={ACCENT}>{slot.answers[0]!}</Ja>
              </span>
              <span className="text-right text-sm text-stone-500 dark:text-stone-400">
                {JOB_INFO[slot.job].label}
                {!result.correct && result.picked !== null && (
                  <span className="block text-red-700 dark:text-red-400">
                    you picked{' '}
                    <Ja>{shown(result.picked)}</Ja>
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {others && (
        <p className="text-sm text-stone-600 dark:text-stone-300">
          <Ja>へ</Ja> is right too: for going somewhere, <Ja>に</Ja> and <Ja>へ</Ja> mean the same.
        </p>
      )}
      {wrongPicks.map((p) => (
        <div key={p} className="w-full rounded-2xl bg-stone-100 px-4 py-2.5 text-left dark:bg-stone-800/60">
          <p className="text-sm text-stone-600 dark:text-stone-300">
            {p === '' ? (
              `${CONTRAST[p].job}:`
            ) : (
              <>
                <Ja>{p}</Ja> {CONTRAST[p].job}:
              </>
            )}
          </p>
          <p>
            <Example text={CONTRAST[p].example} className="text-lg" /> <span className="text-sm text-stone-500 dark:text-stone-400">· {CONTRAST[p].meaning}</span>
          </p>
        </div>
      ))}
      {!feedback.correct && (
        <button type="button" onClick={onForms} className="text-sm text-accent-700 underline-offset-4 hover:underline dark:text-accent-400">
          See all particles
        </button>
      )}
      <Button onClick={onNext} className="mt-1 w-full" autoFocus>
        Next <KeyHint>Enter</KeyHint>
      </Button>
    </div>
  );
}

function Summary({
  view,
  onLevels,
  onStart,
  fromPoint,
}: {
  view: Extract<ParticleView, { status: 'done' }>;
  onLevels: () => void;
  onStart: (level: ParticleLevel) => void;
  /** Opened from a point of the course: no next level is offered, and leaving goes back to the point. */
  fromPoint: boolean;
}) {
  const correct = view.results.filter((r) => r.correct).length;
  const next = PARTICLE_LEVELS[PARTICLE_LEVELS.indexOf(view.level) + 1];
  const levelUp = !fromPoint && next !== undefined && correct >= PARTICLES.levelUpScore;
  return (
    <div className="flex flex-1 flex-col gap-5 pt-6">
      <div className="text-center">
        <p className="text-3xl font-semibold">
          {correct} of {view.results.length} right
        </p>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          <Ja>{PARTICLE_LEVEL_INFO[view.level].name}</Ja>
          {levelUp && (
            <>
              . Ready for the next level: <Ja>{PARTICLE_LEVEL_INFO[next].name}</Ja>.
            </>
          )}
        </p>
      </div>
      <ul className="flex flex-col divide-y divide-stone-200 rounded-2xl bg-white ring-1 ring-stone-200 dark:divide-stone-700 dark:bg-stone-800 dark:ring-stone-700">
        {view.results.map(({ sentence, correct: ok }, i) => (
          <li key={i} className="flex items-baseline gap-3 px-4 py-2">
            <span className={ok ? 'text-emerald-600' : 'text-red-600'} aria-label={ok ? 'right' : 'wrong'}>
              {ok ? '✓' : '✗'}
            </span>
            <span className="min-w-0 flex-1">
              <Example text={sentence.tokens.map((t) => `${t.kana}${t.slot?.answers[0] ? `[${t.slot.answers[0]}]` : ''}`).join(' ')} />
              <span className="block text-xs text-stone-500 dark:text-stone-400">{sentence.meaning}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-auto flex flex-col gap-3">
        {levelUp && (
          <Button onClick={() => onStart(next)} autoFocus>
            Next level: <Ja>{PARTICLE_LEVEL_INFO[next].name}</Ja>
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

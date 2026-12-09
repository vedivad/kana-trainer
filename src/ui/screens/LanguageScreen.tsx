import { type ReactNode, useEffect, useState } from 'react';
import { db } from '../../db/instance.ts';
import { getCounterAttempts, getDateAttempts, getNumberAttempts, getAdjectiveAttempts, getParticleAttempts, getTimeAttempts, getVerbAttempts } from '../../db/repo.ts';
import { ADJECTIVE_LEVELS } from '../../engine/adjectives.ts';
import { TIME_LEVELS } from '../../engine/clock.ts';
import { ADJECTIVES, COUNTERS, DATES, NUMBERS, PARTICLES, TIME, VERBS } from '../../engine/config.ts';
import { COUNTER_LEVELS } from '../../engine/counters.ts';
import { DATE_LEVELS } from '../../engine/dates.ts';
import { PARTICLE_LEVELS } from '../../engine/particles.ts';
import { NUMBER_LEVELS } from '../../engine/numbers.ts';
import { SCENES } from '../../engine/story.ts';
import { VERB_LEVELS } from '../../engine/verbs.ts';
import { ADJECTIVE_LEVEL_INFO, loadAdjectiveLevel } from '../adjectiveLevels.ts';
import { Clock } from '../components/Clock.tsx';
import { TabShell } from '../components/TabShell.tsx';
import { ThingIcon } from '../components/Things.tsx';
import { COUNTER_LEVEL_INFO, loadCounterLevel } from '../counterLevels.ts';
import { DATE_LEVEL_INFO, loadDateLevel } from '../dateLevels.ts';
import { type LevelScore, recentScore } from '../drill.ts';
import { NUMBER_LEVEL_INFO, loadNumberLevel } from '../numberLevels.ts';
import { PARTICLE_LEVEL_INFO, loadParticleLevel } from '../particleLevels.ts';
import { navigate } from '../router.ts';
import { LEVELS, loadTimeLevel } from '../timeLevels.ts';
import { VERB_LEVEL_INFO, loadVerbLevel } from '../verbLevels.ts';

/**
 * The Language tab: the drills that aren't about kana, each with its own
 * levels and start page. They are the same whichever script is being studied.
 */
export function LanguageScreen() {
  return (
    <TabShell tab="language">
      <Drills />
    </TabShell>
  );
}

type DrillId = 'counting' | 'time' | 'dates' | 'counters' | 'verbs' | 'adjectives' | 'particles';

function Drills() {
  const [numberLevel] = useState(loadNumberLevel);
  const [timeLevel] = useState(loadTimeLevel);
  const [dateLevel] = useState(loadDateLevel);
  const [counterLevel] = useState(loadCounterLevel);
  const [verbLevel] = useState(loadVerbLevel);
  const [adjectiveLevel] = useState(loadAdjectiveLevel);
  const [particleLevel] = useState(loadParticleLevel);
  const [scores, setScores] = useState<Record<DrillId, LevelScore | null>>({ counting: null, time: null, dates: null, counters: null, verbs: null, adjectives: null, particles: null });

  useEffect(() => {
    let cancelled = false;
    Promise.all([getNumberAttempts(db), getTimeAttempts(db), getDateAttempts(db), getCounterAttempts(db), getVerbAttempts(db), getAdjectiveAttempts(db), getParticleAttempts(db)]).then(
      ([numbers, times, dates, counters, verbs, adjectives, particles]) => {
        if (cancelled) return;
        setScores({
          counting: recentScore(numbers, numberLevel, NUMBERS),
          time: recentScore(times, timeLevel, TIME),
          dates: recentScore(dates, dateLevel, DATES),
          counters: recentScore(counters, counterLevel, COUNTERS),
          verbs: recentScore(verbs, verbLevel, VERBS),
          adjectives: recentScore(adjectives, adjectiveLevel, ADJECTIVES),
          particles: recentScore(particles, particleLevel, PARTICLES),
        });
      },
      console.error,
    );
    return () => {
      cancelled = true;
    };
  }, [numberLevel, timeLevel, dateLevel, counterLevel, verbLevel, adjectiveLevel, particleLevel]);

  return (
    <div className="flex flex-col gap-5 lg:gap-8">
      <Group title="Scenes">
        {SCENES.map((scene) => (
          <Row
            key={scene.id}
            name={scene.title}
            description={scene.description}
            detail={`You are the ${scene.you.toLowerCase()} · a conversation to take part in`}
            hash={`#/scene/${scene.id}`}
            icon={
              <span className="font-kana text-lg font-semibold text-accent-700 dark:text-accent-400" lang="ja">
                「」
              </span>
            }
          />
        ))}
      </Group>
      <Group title="Numbers">
        <Drill
          name="Counting"
          description="Say a number, or write down the one you hear."
          level={NUMBER_LEVELS.indexOf(numberLevel) + 1}
          levelName={NUMBER_LEVEL_INFO[numberLevel].name}
          score={scores.counting}
          hash="#/counting"
          icon={<span className="text-lg font-semibold tabular-nums text-accent-700 dark:text-accent-400">123</span>}
        />
        <Drill
          name="Time"
          description="Read a clock, or find the clock for a time you hear."
          level={TIME_LEVELS.indexOf(timeLevel) + 1}
          levelName={LEVELS[timeLevel].name}
          score={scores.time}
          hash="#/time"
          icon={<Clock time={{ hour: 4, minute: 0 }} size="small" className="size-9" />}
        />
        <Drill
          name="Dates"
          description="Read a calendar page, or find a date you hear on the calendar."
          level={DATE_LEVELS.indexOf(dateLevel) + 1}
          levelName={DATE_LEVEL_INFO[dateLevel].name}
          score={scores.dates}
          hash="#/dates"
          icon={
            <span className="flex size-9 flex-col overflow-hidden rounded-md bg-white text-center ring-1 ring-stone-300 dark:bg-stone-800 dark:ring-stone-600">
              <span className="h-2.5 bg-accent-600 dark:bg-accent-400" />
              <span className="text-sm leading-6 font-semibold tabular-nums">14</span>
            </span>
          }
        />
        <Drill
          name="Counters"
          description="Count things, people and animals, or pick the picture for a count you hear."
          level={COUNTER_LEVELS.indexOf(counterLevel) + 1}
          levelName={COUNTER_LEVEL_INFO[counterLevel].name}
          score={scores.counters}
          hash="#/counters"
          icon={<ThingIcon counter="hon" className="size-9 text-accent-700 dark:text-accent-300" />}
        />
      </Group>
      <Group title="Grammar">
        <Drill
          name="Particles"
          description="The small words after a noun: fill every gap in a sentence."
          level={PARTICLE_LEVELS.indexOf(particleLevel) + 1}
          levelName={PARTICLE_LEVEL_INFO[particleLevel].name}
          score={scores.particles}
          hash="#/particles"
          icon={
            <span className="font-kana text-lg font-semibold text-accent-700 dark:text-accent-400" lang="ja">
              は·を
            </span>
          }
        />
        <Drill
          name="Verbs"
          description="The polite forms: now and past, yes and no, and which one a sentence needs."
          level={VERB_LEVELS.indexOf(verbLevel) + 1}
          levelName={VERB_LEVEL_INFO[verbLevel].name}
          score={scores.verbs}
          hash="#/verbs"
          icon={
            <span className="font-kana text-lg font-semibold text-accent-700 dark:text-accent-400" lang="ja">
              ます
            </span>
          }
        />
        <Drill
          name="Adjectives"
          description="Is, isn’t, was and wasn’t, for both kinds of adjective."
          level={ADJECTIVE_LEVELS.indexOf(adjectiveLevel) + 1}
          levelName={ADJECTIVE_LEVEL_INFO[adjectiveLevel].name}
          score={scores.adjectives}
          hash="#/adjectives"
          icon={
            <span className="font-kana text-lg font-semibold text-accent-700 dark:text-accent-400" lang="ja">
              い·な
            </span>
          }
        />
      </Group>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">{title}</h2>
      <ul className="grid gap-3 lg:grid-cols-2">{children}</ul>
    </section>
  );
}

function Drill({
  level,
  levelName,
  score,
  ...row
}: {
  name: string;
  description: string;
  level: number;
  levelName: string;
  score: LevelScore | null;
  hash: string;
  icon: ReactNode;
}) {
  return <Row {...row} detail={`Level ${level} · ${levelName}${score ? ` · last ${score.total}: ${score.right} right` : ''}`} />;
}

function Row({ name, description, detail, hash, icon }: { name: string; description: string; detail: string; hash: string; icon: ReactNode }) {
  return (
    <li>
      <button
        type="button"
        onClick={() => navigate(hash)}
        className="flex h-full w-full items-center gap-4 rounded-2xl bg-white p-4 text-left ring-1 ring-stone-200 transition-colors hover:ring-accent-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 dark:bg-stone-800/60 dark:ring-stone-700"
      >
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-accent-100 dark:bg-accent-900/40">{icon}</span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-lg font-semibold">{name}</span>
          <span className="text-sm text-stone-600 dark:text-stone-300">{description}</span>
          <span className="mt-1 text-sm text-stone-500 dark:text-stone-400">{detail}</span>
        </span>
        <span className="text-xl text-stone-400" aria-hidden>
          ›
        </span>
      </button>
    </li>
  );
}

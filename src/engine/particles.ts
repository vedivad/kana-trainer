// Particles: the small words after a noun that say what it does in the
// sentence. One thing is practised: which particle goes in each gap, given
// what the sentence means. Sentences are generated from a small vocabulary
// (data/particles.ts) by patterns, one set per level. Levels accumulate: the
// choices are every particle met so far, and earlier levels' sentences keep
// coming, since a particle only means something next to the others.
import { type TimeAttemptLike, weakSpots } from './clock.ts';
import { PARTICLES } from './config.ts';
import { pickWeightedRound } from './pieces.ts';
import { type Rng, shuffle } from './rng.ts';
import {
  ACTIONS,
  BELONGINGS,
  CLOCK_TIMES,
  COMPANIONS,
  DAYS,
  EXISTENCE,
  LIKES,
  NI_VERBS,
  PAIRS,
  PEOPLE,
  PLACES,
  type PlaceId,
  RELATIVE_TIMES,
  ROLES,
} from '../data/particles.ts';

/** '' is "no particle" (あした いきます). */
export type Particle = 'は' | 'の' | 'も' | 'を' | 'で' | 'に' | 'へ' | 'が' | 'と' | '';

/** What a particle does in one place; weak spots are counted by these. */
export type Job =
  | 'wa:topic'
  | 'no:of'
  | 'mo:also'
  | 'o:object'
  | 'de:place'
  | 'ni:destination'
  | 'ni:time'
  | 'none:time'
  | 'ni:verb'
  | 'ni:exists'
  | 'ga:exists'
  | 'ga:liked'
  | 'to:with'
  | 'to:and';

export const JOB_INFO: Record<Job, { particle: Particle; label: string }> = {
  'wa:topic': { particle: 'は', label: 'who or what it is about' },
  'no:of': { particle: 'の', label: 'whose, or what kind' },
  'mo:also': { particle: 'も', label: 'also, too' },
  'o:object': { particle: 'を', label: 'what it is done to' },
  'de:place': { particle: 'で', label: 'where it is done' },
  'ni:destination': { particle: 'に', label: 'where one goes' },
  'ni:time': { particle: 'に', label: 'at what time, on what day' },
  'none:time': { particle: '', label: 'no particle: counted from today' },
  'ni:verb': { particle: 'に', label: 'あいます and のります take に' },
  'ni:exists': { particle: 'に', label: 'where it is' },
  'ga:exists': { particle: 'が', label: 'what is there' },
  'ga:liked': { particle: 'が', label: 'what is liked' },
  'to:with': { particle: 'と', label: 'together with' },
  'to:and': { particle: 'と', label: 'and, between two things' },
};

export interface Slot {
  job: Job;
  /** The particles that are right; the first is the one shown. */
  answers: readonly Particle[];
}

export interface Token {
  kana: string;
  /** The gap after this word. */
  slot?: Slot;
}

export type ParticleLevel = 'desu' | 'doing' | 'going' | 'niDe' | 'ga' | 'all';
export const PARTICLE_LEVELS: readonly ParticleLevel[] = ['desu', 'doing', 'going', 'niDe', 'ga', 'all'];

/** What each level adds to the choices; a level offers everything up to its own. */
const ADDED: Record<ParticleLevel, readonly Particle[]> = {
  desu: ['は', 'の', 'も'],
  doing: ['を', 'で'],
  going: ['に', 'へ', ''],
  niDe: [],
  ga: ['が'],
  all: ['と'],
};

/** The particles to choose from at a level, "no particle" last. */
export function levelParticles(level: ParticleLevel): Particle[] {
  const upTo = PARTICLE_LEVELS.slice(0, PARTICLE_LEVELS.indexOf(level) + 1).flatMap((l) => ADDED[l]);
  return [...upTo.filter((p) => p !== ''), ...upTo.filter((p) => p === '')];
}

export interface ParticleSentence {
  /** The sentence as shown when solved: うちで おんがくを ききます. */
  id: string;
  /** The level whose pattern it comes from. */
  level: ParticleLevel;
  tokens: readonly Token[];
  meaning: string;
}

const word = (kana: string): Token => ({ kana });
const mark = (kana: string, job: Job, ...more: Particle[]): Token => ({ kana, slot: { job, answers: [JOB_INFO[job].particle, ...more] } });
/** に and へ mean the same for going somewhere. */
const destination = (kana: string) => mark(kana, 'ni:destination', 'へ');

/** The solved sentence: each word with its particle. */
export const solved = (tokens: readonly Token[]) => tokens.map((t) => `${t.kana}${t.slot?.answers[0] ?? ''}`).join(' ');
const sentence = (level: ParticleLevel, meaning: string, ...tokens: Token[]): ParticleSentence => ({ id: solved(tokens), level, tokens, meaning });
const lower = (s: string) => `${s[0]!.toLowerCase()}${s.slice(1)}`;

/** Places one can go to, with the verb that takes one there. */
interface Trip {
  id: PlaceId;
  kana: string;
  verb: string;
  meaning: string;
}
const TRIPS = (Object.keys(PLACES) as PlaceId[]).flatMap((id): Trip[] => {
  const { kana, to } = PLACES[id];
  if (to === null) return [];
  if (id === 'uchi') return [{ id, kana, verb: 'かえります', meaning: 'go home' }];
  return [
    { id, kana, verb: 'いきます', meaning: `go ${to}` },
    ...(['gakkou', 'toshokan'].includes(id) ? [{ id, kana, verb: 'きます', meaning: `come ${to}` }] : []),
  ];
});
const GOING = TRIPS.filter((t) => t.verb !== 'きます');
const doing = (a: (typeof ACTIONS)[number]) => `${a.verbMeaning} ${a.objectMeaning}`;

function desu(): ParticleSentence[] {
  const level = 'desu';
  return [
    ...PEOPLE.flatMap((p) =>
      ROLES.flatMap((r) => [
        sentence(level, `${p.subject} ${p.be} ${r.meaning}.`, mark(p.kana, 'wa:topic'), word(`${r.kana}です`)),
        sentence(level, `${p.subject} ${p.be} ${r.meaning} too.`, mark(p.kana, 'mo:also'), word(`${r.kana}です`)),
      ]),
    ),
    ...[...PEOPLE, { kana: 'せんせい', of: 'the teacher’s' }].flatMap((p) =>
      BELONGINGS.map((b) => sentence(level, `This is ${p.of} ${b.meaning}.`, mark('これ', 'wa:topic'), mark(p.kana, 'no:of'), word(`${b.kana}です`))),
    ),
    sentence(level, 'Tanaka-san is a teacher of Japanese.', mark('たなかさん', 'wa:topic'), mark('にほんご', 'no:of'), word('せんせいです')),
    sentence(level, 'My friend is a university student.', mark('ともだち', 'wa:topic'), mark('だいがく', 'no:of'), word('がくせいです')),
  ];
}

function doingSomething(level: ParticleLevel = 'doing'): ParticleSentence[] {
  return ACTIONS.flatMap((a) => [
    sentence(level, `I ${doing(a)}.`, mark(a.object, 'o:object'), word(a.verb)),
    ...a.places.map((id) => sentence(level, `I ${doing(a)} ${PLACES[id].at}.`, mark(PLACES[id].kana, 'de:place'), mark(a.object, 'o:object'), word(a.verb))),
  ]);
}

function going(): ParticleSentence[] {
  const level = 'going';
  return [
    ...TRIPS.map((t) => sentence(level, `I ${t.meaning}.`, destination(t.kana), word(t.verb))),
    ...CLOCK_TIMES.map((t) => sentence(level, `I ${t.verbMeaning} ${t.meaning}.`, mark(t.kana, 'ni:time'), word(t.verb))),
    ...DAYS.flatMap((d) => GOING.map((t) => sentence(level, `${d.meaning} I ${t.meaning}.`, mark(d.kana, 'ni:time'), destination(t.kana), word(t.verb)))),
    ...RELATIVE_TIMES.flatMap((r) => GOING.map((t) => sentence(level, `${r.meaning} I ${t.meaning}.`, mark(r.kana, 'none:time'), destination(t.kana), word(t.verb)))),
  ];
}

/** に or で: the same places as somewhere to go and as somewhere to do something, and the verbs that take に. */
function niOrDe(): ParticleSentence[] {
  const level = 'niDe';
  const both = new Set(ACTIONS.flatMap((a) => a.places));
  return [
    ...GOING.filter((t) => both.has(t.id)).map((t) => sentence(level, `I ${t.meaning}.`, destination(t.kana), word(t.verb))),
    ...doingSomething(level).filter((s) => s.tokens.length === 3),
    ...NI_VERBS.flatMap((v) => [
      sentence(level, `I ${v.meaning}.`, mark(v.noun, 'ni:verb'), word(v.verb)),
      ...v.places.map((id) => sentence(level, `I ${v.meaning} ${PLACES[id].at}.`, mark(PLACES[id].kana, 'de:place'), mark(v.noun, 'ni:verb'), word(v.verb))),
    ]),
    // A time in front: one day and one "tomorrow" kind per action, at its usual place.
    ...ACTIONS.flatMap((a, i) => {
      const where = PLACES[a.places[0]!];
      const day = DAYS[i % DAYS.length]!;
      const relative = RELATIVE_TIMES[i % RELATIVE_TIMES.length]!;
      const rest = [mark(where.kana, 'de:place'), mark(a.object, 'o:object'), word(a.verb)];
      return [
        sentence(level, `${day.meaning} I ${doing(a)} ${where.at}.`, mark(day.kana, 'ni:time'), ...rest),
        sentence(level, `${relative.meaning} I ${doing(a)} ${where.at}.`, mark(relative.kana, 'none:time'), ...rest),
      ];
    }),
  ];
}

function ga(): ParticleSentence[] {
  const level = 'ga';
  return [
    ...EXISTENCE.map((e) => sentence(level, `There is ${e.meaning} ${e.where}.`.replace('There is my friend', 'My friend is').replace('There is the teacher', 'The teacher is'), mark(e.place, 'ni:exists'), mark(e.thing, 'ga:exists'), word(e.verb))),
    ...PEOPLE.flatMap((p) => LIKES.map((l) => sentence(level, `${p.subject} ${p.like} ${l.meaning}.`, mark(p.kana, 'wa:topic'), mark(l.kana, 'ga:liked'), word('すきです')))),
  ];
}

function together(): ParticleSentence[] {
  const level = 'all';
  return [
    ...COMPANIONS.flatMap((c) => [
      ...ACTIONS.map((a) => sentence(level, `I ${doing(a)} ${c.meaning}.`, mark(c.kana, 'to:with'), mark(a.object, 'o:object'), word(a.verb))),
      ...GOING.map((t) => sentence(level, `I ${t.meaning} ${c.meaning}.`, mark(c.kana, 'to:with'), destination(t.kana), word(t.verb))),
    ]),
    ...PAIRS.map((p) =>
      p.verb === 'すきです'
        ? sentence(level, `I ${p.meaning}.`, mark('わたし', 'wa:topic'), mark(p.first, 'to:and'), mark(p.second, 'ga:liked'), word(p.verb))
        : sentence(level, `I ${p.meaning}.`, mark(p.first, 'to:and'), mark(p.second, 'o:object'), word(p.verb)),
    ),
    ...GOING.map((t) => sentence(level, `I ${t.meaning} too.`, mark('わたし', 'mo:also'), destination(t.kana), word(t.verb))),
    // Everything in one sentence: who, when, where, what.
    ...ACTIONS.map((a, i) => {
      const where = PLACES[a.places[0]!];
      const day = DAYS[i % DAYS.length]!;
      return sentence(level, `As for me, ${lower(day.meaning)} I ${doing(a)} ${where.at}.`, mark('わたし', 'wa:topic'), mark(day.kana, 'ni:time'), mark(where.kana, 'de:place'), mark(a.object, 'o:object'), word(a.verb));
    }),
  ];
}

const OWN: Record<ParticleLevel, () => ParticleSentence[]> = { desu, doing: () => doingSomething(), going, niDe: niOrDe, ga, all: together };
const SENTENCES = new Map<ParticleLevel, readonly ParticleSentence[]>();

/** The sentences a level's own patterns make. */
export function levelSentences(level: ParticleLevel): readonly ParticleSentence[] {
  if (!SENTENCES.has(level)) SENTENCES.set(level, OWN[level]());
  return SENTENCES.get(level)!;
}

// ---- Rounds ----

export interface ParticleRoundInput {
  level: ParticleLevel;
  attempts: readonly TimeAttemptLike[];
  rng: Rng;
  size?: number;
}

export const slotsOf = (s: ParticleSentence): Slot[] => s.tokens.flatMap((t) => (t.slot ? [t.slot] : []));
/** The keys an attempt is counted by: the job of every gap. */
export const sentenceKeys = (s: ParticleSentence): string[] => [...new Set(slotsOf(s).map((slot) => slot.job))];

/** The jobs a level brings in: in its own sentences and in none of the levels before it. */
export function newJobs(level: ParticleLevel): Job[] {
  const before = new Set(
    PARTICLE_LEVELS.slice(0, PARTICLE_LEVELS.indexOf(level))
      .flatMap((l) => levelSentences(l))
      .flatMap((s) => slotsOf(s).map((slot) => slot.job)),
  );
  return [...new Set(levelSentences(level).flatMap((s) => slotsOf(s).map((slot) => slot.job)))].filter((job) => !before.has(job));
}

/**
 * A round for a level without repeats: mostly its own sentences, the rest
 * from the levels before it, and everywhere more of those with a job missed
 * lately. Every job the level brings in comes up at least
 * `PARTICLES.minPerNewJob` times, so a round can't be passed without the new
 * thing (も, と as "and", あいます with に) showing up.
 */
export function pickParticleRound({ level, attempts, rng, size = PARTICLES.roundSize }: ParticleRoundInput): ParticleSentence[] {
  const weak = weakSpots(attempts);
  const own = levelSentences(level);
  const taken = new Set(own.map((s) => s.id));
  const earlier = PARTICLE_LEVELS.slice(0, PARTICLE_LEVELS.indexOf(level))
    .flatMap((l) => levelSentences(l))
    .filter((s) => !taken.has(s.id) && taken.add(s.id));
  const ownShare = earlier.length === 0 ? 1 : level === 'all' ? PARTICLES.ownShareAll : PARTICLES.ownShare;
  const weighted = (sentences: readonly ParticleSentence[], share: number) =>
    sentences.map((item) => ({ item, weight: (share / sentences.length) * (1 + PARTICLES.missBonus * sentenceKeys(item).reduce((sum, key) => sum + (weak.get(key) ?? 0), 0)) }));
  const pool = [...weighted(own, ownShare), ...weighted(earlier, 1 - ownShare)];

  // First the level's new jobs, each up to its minimum, from sentences that have it.
  const chosen: ParticleSentence[] = [];
  const has = (s: ParticleSentence, job: Job) => slotsOf(s).some((slot) => slot.job === job);
  for (const job of shuffle(rng, newJobs(level))) {
    while (chosen.length < size && chosen.filter((s) => has(s, job)).length < PARTICLES.minPerNewJob) {
      const options = pool.filter((x) => has(x.item, job) && !chosen.includes(x.item));
      const [next] = pickWeightedRound(options, 1, rng, (s) => s.id);
      if (!next) break;
      chosen.push(next);
    }
  }
  // Then the rest, with the level's own sentences topped up only to their share
  // (the ones chosen above count towards it), and everything in a fresh order.
  const left = size - chosen.length;
  const restOwnShare = earlier.length === 0 || left === 0 ? 1 : Math.min(1, Math.max(0, size * ownShare - chosen.length) / left);
  const rest = pickWeightedRound(
    [...weighted(own, restOwnShare), ...weighted(earlier, 1 - restOwnShare)].filter((x) => x.weight > 0 && !chosen.includes(x.item)),
    left,
    rng,
    (s) => s.id,
  );
  return shuffle(rng, [...chosen, ...rest]);
}

// ---- Answers ----

export interface PickResult {
  /** Null for a gap given up on. */
  picked: Particle | null;
  correct: boolean;
  /** Right, but not the one shown (へ for に). */
  other: boolean;
}

export const gradePick = (slot: Slot, picked: Particle | null): PickResult => {
  const correct = picked !== null && slot.answers.includes(picked);
  return { picked, correct, other: correct && picked !== slot.answers[0] };
};

/** A short sentence where each particle is right, to set next to a wrong pick. `[ ]` marks the particle. */
export const CONTRAST: Record<Particle, { example: string; meaning: string; job: string }> = {
  は: { example: 'わたし[は] がくせいです', meaning: 'I am a student', job: 'names who or what it is about' },
  の: { example: 'わたし[の] ほん', meaning: 'my book', job: 'says whose, or what kind' },
  も: { example: 'わたし[も] いきます', meaning: 'I go too', job: 'means “also”' },
  を: { example: 'ほん[を] よみます', meaning: 'read a book', job: 'marks what something is done to' },
  で: { example: 'うち[で] たべます', meaning: 'eat at home', job: 'marks where something is done' },
  に: { example: 'うち[に] かえります', meaning: 'go home', job: 'marks a destination, a point in time, or where something is' },
  へ: { example: 'がっこう[へ] いきます', meaning: 'go to school', job: 'marks a direction' },
  が: { example: 'ほん[が] あります', meaning: 'there is a book', job: 'marks what is there, or what is liked' },
  と: { example: 'ともだち[と] いきます', meaning: 'go with a friend', job: 'means “with” or “and”' },
  '': { example: 'あした いきます', meaning: 'go tomorrow', job: 'Only あした, きょう, まいにち and the like go without a particle' },
};

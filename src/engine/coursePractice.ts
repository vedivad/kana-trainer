// The grammar course's practice round (a prototype on chapter 5, "Going
// places"): generated, unlike the lesson before it. A sentence is a frame
// (who, when, with whom, how, where, what, the verb) that renders both its
// Japanese and its English, so every question can be made fresh:
// - fill: the particles are gaps;
// - build: the sentence is put together from word and particle tiles, a few of them extra;
// - meaning: the English is picked among three, the wrong ones each the same
//   sentence with one thing changed (と for は, a vehicle got on rather than
//   gone by), so every wrong option is a contrast worth seeing.
// A round only uses grammar met so far (the course's stages) and prefers words
// learned in Vocabulary.
import { ACTIONS, COMPANIONS, DAYS, NI_VERBS, PEOPLE, PLACES, type PlaceId, RELATIVE_TIMES, VEHICLES } from '../data/particles.ts';
import { COURSE_PRACTICE } from './config.ts';
import { type Marked, gapsOf } from './lesson.ts';
import { CONTRAST, JOB_INFO, type Job, type Particle } from './particles.ts';
import { type Rng, shuffle } from './rng.ts';

/** What a particle does in one place: the particle drill's jobs, and で as "by". */
export type Concept = Job | 'de:means';

export const CONCEPT_INFO: Record<Concept, { particle: Particle; label: string }> = {
  ...JOB_INFO,
  'de:means': { particle: 'で', label: 'how: by train, by bus' },
};

// ---- Stages ----

type PatternId = 'go' | 'do' | 'meet' | 'by' | 'withGo' | 'withDo' | 'who';

/** What the course has taught before chapter 5: は, も, を and で, and times. */
const BEFORE = { concepts: ['wa:topic', 'mo:also', 'o:object', 'de:place', 'ni:time', 'none:time'] as Concept[], patterns: ['do', 'who'] as PatternId[] };

/** Chapter 5's points in order, each with what it adds and the patterns its round is mostly made of. */
export const COURSE_STAGES = [
  { point: 'go-ni-he', adds: ['ni:destination'], focus: ['go'] },
  { point: 'go-ni-de', adds: ['ni:verb'], focus: ['go', 'do', 'meet'] },
  { point: 'go-de-means', adds: ['de:means'], focus: ['by'] },
  { point: 'go-to-with', adds: ['to:with'], focus: ['withGo', 'withDo'] },
] as const satisfies readonly { point: string; adds: readonly Concept[]; focus: readonly PatternId[] }[];
export type CoursePointId = (typeof COURSE_STAGES)[number]['point'];

export interface Scope {
  concepts: ReadonlySet<Concept>;
  patterns: readonly PatternId[];
  focus: readonly PatternId[];
}

/** The grammar a point's round may use: everything up to and including the point. */
export function scopeOf(point: CoursePointId): Scope {
  const upTo = COURSE_STAGES.slice(0, COURSE_STAGES.findIndex((s) => s.point === point) + 1);
  return {
    concepts: new Set<Concept>([...BEFORE.concepts, ...upTo.flatMap((s) => s.adds)]),
    patterns: [...new Set<PatternId>([...BEFORE.patterns, ...upTo.flatMap((s) => s.focus)])],
    focus: upTo.at(-1)!.focus,
  };
}

const ORDER: readonly Particle[] = ['は', 'も', 'を', 'で', 'に', 'へ', 'と', ''];

/** The particles a round offers: those of the grammar in scope, へ with に for going, "no particle" last. */
export function scopeParticles(scope: Scope): Particle[] {
  const used = new Set<Particle>([...scope.concepts].map((c) => CONCEPT_INFO[c].particle));
  if (scope.concepts.has('ni:destination')) used.add('へ');
  return ORDER.filter((p) => used.has(p));
}

// ---- Frames ----

interface Person {
  kana: string;
  /** As the subject of an English sentence: "Tanaka-san", "My friend". */
  subject: string;
}

export interface Frame {
  /** `none`: a time that takes no particle; `day`: a day of the week, whose に may be left out. */
  time?: { kana: string; meaning: string; none: boolean; day?: boolean };
  who?: { person: Person; also: boolean };
  with?: { person: Person; meaning: string };
  by?: (typeof VEHICLES)[number];
  at?: PlaceId;
  to?: PlaceId;
  /** What it is done to (を; も with `also`). */
  what?: { kana: string; also: boolean; meaning: string };
  /** Who is met, what is got on (に). */
  target?: { kana: string };
  /** The verb, and its English with what it is done to ("eat sushi", "meet a friend"). */
  verb: { kana: string; en: string };
  negative: boolean;
}

const COMPANION_SUBJECT: Record<string, string> = { ともだち: 'My friend', かぞく: 'My family', たなかさん: 'Tanaka-san' };
const COMPANIONS_AS_PEOPLE = COMPANIONS.map((c) => ({ person: { kana: c.kana, subject: COMPANION_SUBJECT[c.kana]! }, meaning: c.meaning }));
const SUBJECTS: readonly Person[] = PEOPLE.filter((p) => p.kana !== 'わたし');

/** Places one goes to, with the verb that takes one there. */
const TRIPS = (Object.keys(PLACES) as PlaceId[]).flatMap((id): { id: PlaceId; verb: { kana: string; en: string } }[] => {
  if (PLACES[id].to === null) return [];
  if (id === 'uchi') return [{ id, verb: { kana: 'かえります', en: 'go back' } }];
  return [
    { id, verb: { kana: 'いきます', en: 'go' } },
    ...(id === 'gakkou' || id === 'toshokan' ? [{ id, verb: { kana: 'きます', en: 'come' } }] : []),
  ];
});
/** Vehicles got on at the station. */
const AT_STATION: ReadonlySet<string> = new Set(['でんしゃ', 'バス', 'ちかてつ']);

/** Verb + s, for an English subject that isn't "I": goes, watches, studies. */
export function thirdPerson(phrase: string): string {
  const [first, ...rest] = phrase.split(' ');
  const verb = first!;
  const s = /(s|sh|ch|x|o)$/.test(verb) ? `${verb}es` : /[^aeiou]y$/.test(verb) ? `${verb.slice(0, -1)}ies` : `${verb}s`;
  return [s, ...rest].join(' ');
}

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** The frame's English: "On Sunday I go to the park by bus with a friend." */
export function frameEnglish(frame: Frame): string {
  const subject = frame.who?.person.subject ?? 'I';
  const third = subject !== 'I';
  const verb = frame.negative ? `${third ? 'doesn’t' : 'don’t'} ${frame.verb.en}` : third ? thirdPerson(frame.verb.en) : frame.verb.en;
  const parts = [
    verb,
    frame.to && PLACES[frame.to].to,
    frame.by?.by,
    frame.with?.meaning,
    frame.at && PLACES[frame.at].at,
  ].filter(Boolean);
  const too = frame.who?.also || frame.what?.also ? ' too' : '';
  const sentence = `${subject} ${parts.join(' ')}${too}.`;
  if (!frame.time) return sentence;
  return `${cap(frame.time.meaning)} ${subject.startsWith('My ') ? `m${subject.slice(1)}` : subject} ${parts.join(' ')}${too}.`;
}

export interface FrameWord {
  kana: string;
  /** The particles that are right after it; none for the verb. */
  answers?: readonly Particle[];
  concept?: Concept;
}

/** The frame's Japanese, word by word in the order Japanese puts them. */
export function frameWords(frame: Frame): FrameWord[] {
  const words: FrameWord[] = [];
  const add = (kana: string, concept: Concept, ...more: Particle[]) => words.push({ kana, concept, answers: [CONCEPT_INFO[concept].particle, ...more] });
  if (frame.time) add(frame.time.kana, frame.time.none ? 'none:time' : 'ni:time', ...(frame.time.day ? (['' as Particle]) : []));
  if (frame.who) add(frame.who.person.kana, frame.who.also ? 'mo:also' : 'wa:topic');
  if (frame.with) add(frame.with.person.kana, 'to:with');
  if (frame.by) add(frame.by.kana, 'de:means');
  if (frame.at) add(PLACES[frame.at].kana, 'de:place');
  if (frame.to) add(PLACES[frame.to].kana, 'ni:destination', 'へ');
  if (frame.target) add(frame.target.kana, 'ni:verb');
  if (frame.what) add(frame.what.kana, frame.what.also ? 'mo:also' : 'o:object');
  words.push({ kana: frame.negative ? frame.verb.kana.replace(/ます$/, 'ません') : frame.verb.kana });
  return words;
}

/** The frame as a lesson's marked text: がっこう[に|へ] いきます. */
export const frameMarked = (frame: Frame): Marked =>
  frameWords(frame)
    .map((w) => (w.answers ? `${w.kana}[${w.answers.map((p) => p || '-').join('|')}]` : w.kana))
    .join(' ');

/** The marked text with へ as the first answer where it is one: a sentence to build then has a へ tile there, not に. */
export const heFirst = (text: Marked): Marked => text.replace(/\[に\|へ\]/g, '[へ|に]');

/** The frame as it reads: がっこうに いきます. */
export const frameText = (frame: Frame): string =>
  frameWords(frame)
    .map((w) => w.kana + (w.answers?.[0] ?? ''))
    .join(' ');

export const frameConcepts = (frame: Frame): Concept[] => frameWords(frame).flatMap((w) => (w.concept ? [w.concept] : []));

// ---- Making frames ----

type Pick = <T>(items: readonly T[], kanaOf: (item: T) => string) => T;

/** A weighted pick that prefers familiar words. */
function picker(rng: Rng, familiar: ReadonlySet<string>): Pick {
  return (items, kanaOf) => {
    const weights = items.map((item) => (familiar.has(kanaOf(item)) ? COURSE_PRACTICE.familiarWeight : 1));
    let r = rng() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < items.length; i++) {
      r -= weights[i]!;
      if (r < 0) return items[i]!;
    }
    return items.at(-1)!;
  };
}

const placeKana = (id: PlaceId) => PLACES[id].kana;

function trip(pick: Pick) {
  const t = pick(TRIPS, (x) => placeKana(x.id));
  return { to: t.id, verb: t.verb };
}

function action(pick: Pick) {
  const a = pick(ACTIONS, (x) => x.object);
  return { at: pick(a.places, placeKana), what: { kana: a.object, also: false, meaning: a.objectMeaning }, verb: { kana: a.verb, en: `${a.verbMeaning} ${a.objectMeaning}` } };
}

/** A sentence of a pattern, with or without a time in front. */
export function makeFrame(pattern: PatternId, scope: Scope, rng: Rng, familiar: ReadonlySet<string> = new Set()): Frame {
  const pick = picker(rng, familiar);
  const time = (): Frame['time'] => {
    if (rng() >= COURSE_PRACTICE.timeChance) return undefined;
    if (rng() < 0.5) {
      const d = pick(DAYS, (x) => x.kana);
      return { kana: d.kana, meaning: d.meaning, none: false, day: true };
    }
    const r = pick(RELATIVE_TIMES, (x) => x.kana);
    return { kana: r.kana, meaning: r.meaning, none: true };
  };
  const base = { time: time(), negative: false };
  switch (pattern) {
    case 'go':
      return { ...base, ...trip(pick) };
    case 'do':
      return { ...base, ...action(pick) };
    case 'meet': {
      if (rng() < 0.5) {
        const v = pick(NI_VERBS, (x) => x.noun);
        return { ...base, target: { kana: v.noun }, verb: { kana: v.verb, en: v.meaning }, ...(rng() < 0.5 ? { at: pick(v.places, placeKana) } : {}) };
      }
      const v = pick(VEHICLES, (x) => x.kana);
      return { ...base, target: { kana: v.kana }, verb: { kana: 'のります', en: v.on }, ...(AT_STATION.has(v.kana) && rng() < 0.5 ? { at: 'eki' as const } : {}) };
    }
    case 'by':
      return { ...base, by: pick(VEHICLES, (x) => x.kana), ...trip(pick) };
    case 'withGo': {
      const w = pick(COMPANIONS_AS_PEOPLE, (x) => x.person.kana);
      return { ...base, with: w, ...(scope.concepts.has('de:means') && rng() < 0.4 ? { by: pick(VEHICLES, (x) => x.kana) } : {}), ...trip(pick) };
    }
    case 'withDo':
      return { ...base, with: pick(COMPANIONS_AS_PEOPLE, (x) => x.person.kana), ...action(pick) };
    case 'who': {
      const who = { person: pick(SUBJECTS, (x) => x.kana), also: rng() < 0.25 };
      return { ...base, who, ...(scope.concepts.has('ni:destination') && rng() < 0.5 ? trip(pick) : action(pick)) };
    }
  }
}

// ---- What it means: the same sentence with one thing changed ----

export interface Variant {
  frame: Frame;
  /** Why it isn't that, set next to its Japanese. */
  reason: string;
  /** The concept the mix-up is about, for weak spots; none for a change of tense or polarity. */
  concept?: Concept;
}

type Change = (frame: Frame, scope: Scope, pick: Pick) => Variant | null;

const CHANGES: Record<string, Change> = {
  withToWho: (f) =>
    f.with && !f.who ? { frame: { ...f, with: undefined, who: { person: f.with.person, also: false } }, concept: 'to:with', reason: `With は, ${f.with.person.kana} is the one who does it, without you. と is “with”.` } : null,
  withToAlso: (f, s) =>
    f.with && !f.who && s.concepts.has('mo:also') ? { frame: { ...f, with: undefined, who: { person: f.with.person, also: true } }, concept: 'to:with', reason: `も would mean ${f.with.person.kana} does it too. と is “with”.` } : null,
  whoToWith: (f, s) =>
    f.who && !f.who.also && !f.with && s.concepts.has('to:with') ? { frame: { ...f, who: undefined, with: { person: f.who.person, meaning: `with ${f.who.person.subject.replace(/^My/, 'my')}` } }, concept: 'wa:topic', reason: `と would mean “with”. は makes ${f.who.person.kana} the one who does it.` } : null,
  byToRide: (f) =>
    f.by && f.to && !f.with && !f.who ? { frame: { time: f.time, negative: f.negative, at: f.to, target: { kana: f.by.kana }, verb: { kana: 'のります', en: f.by.on } }, concept: 'de:means', reason: '“Get on” is のります, with に after the vehicle. で after a vehicle is “by”.' } : null,
  rideToBy: (f) => {
    const v = VEHICLES.find((x) => x.kana === f.target?.kana);
    return v && f.at && PLACES[f.at].to ? { frame: { time: f.time, negative: f.negative, by: v, to: f.at, verb: { kana: 'いきます', en: 'go' } }, concept: 'ni:verb', reason: 'で after a vehicle is “by”. のります with に is getting on it.' } : null;
  },
  toToAt: (f, _s, pick) => {
    if (!f.to || f.by || f.with || f.who) return null;
    const there = ACTIONS.filter((a) => a.places.includes(f.to!));
    if (there.length === 0) return null;
    const a = pick(there, (x) => x.object);
    return { frame: { time: f.time, negative: f.negative, at: f.to, what: { kana: a.object, also: false, meaning: a.objectMeaning }, verb: { kana: a.verb, en: `${a.verbMeaning} ${a.objectMeaning}` } }, concept: 'ni:destination', reason: 'で marks where something is done. に marks where you go.' };
  },
  objectAlso: (f, s) =>
    f.what && !f.what.also && !f.who?.also && s.concepts.has('mo:also') ? { frame: { ...f, what: { ...f.what, also: true } }, concept: 'o:object', reason: `も would mean “${f.what.meaning} too”. を just marks what it is done to.` } : null,
  negate: (f) => ({ frame: { ...f, negative: !f.negative }, reason: 'ません is “not”; this sentence ends in ます.' }),
};

/** The changes that are about the point's own grammar come first. */
const RELEVANT: Record<CoursePointId, readonly string[]> = {
  'go-ni-he': ['toToAt'],
  'go-ni-de': ['toToAt', 'rideToBy'],
  'go-de-means': ['byToRide'],
  'go-to-with': ['withToWho', 'withToAlso'],
};

/** Up to two wrong meanings for a frame, each with one thing changed; fewer when the frame allows fewer. */
export function variantsOf(frame: Frame, point: CoursePointId, rng: Rng, familiar: ReadonlySet<string> = new Set()): Variant[] {
  const scope = scopeOf(point);
  const pick = picker(rng, familiar);
  const relevant = RELEVANT[point];
  const others = Object.keys(CHANGES).filter((k) => !relevant.includes(k) && k !== 'negate');
  const order = [...shuffle(rng, relevant), ...shuffle(rng, others), 'negate'];
  const english = new Set([frameEnglish(frame)]);
  const out: Variant[] = [];
  for (const key of order) {
    if (out.length === 2) break;
    const v = CHANGES[key]!(frame, scope, pick);
    if (!v) continue;
    const en = frameEnglish(v.frame);
    if (english.has(en)) continue;
    english.add(en);
    out.push(v);
  }
  return out;
}

// ---- Rounds ----

export type CourseQuestion =
  | { kind: 'fill'; frame: Frame; ja: Marked; en: string; choices: Particle[] }
  | { kind: 'build'; frame: Frame; ja: Marked; en: string; extras: Particle[] }
  | { kind: 'meaning'; frame: Frame; text: string; options: { en: string; variant: Variant | null }[] };

/** Particles easily put where each concept's goes. */
const CONFUSED: Record<Concept, readonly Particle[]> = {
  'wa:topic': ['も', 'と'],
  'no:of': ['は'],
  'mo:also': ['は'],
  'o:object': ['に', 'で'],
  'de:place': ['に'],
  'ni:destination': ['で', 'を'],
  'ni:time': ['で'],
  'none:time': ['に'],
  'ni:verb': ['を', 'で'],
  'ni:exists': ['で'],
  'ga:exists': ['は'],
  'ga:liked': ['を'],
  'to:with': ['は', 'も'],
  'to:and': ['も'],
  'de:means': ['に', 'と'],
};

/** Two particle tiles that don't belong: ones easily confused with the sentence's own, else others in scope. */
export function extraParticles(frame: Frame, scope: Scope, rng: Rng): Particle[] {
  const own = new Set(frameWords(frame).flatMap((w) => w.answers ?? []));
  const offered = new Set(scopeParticles(scope));
  const candidates = shuffle(rng, [...new Set(frameConcepts(frame).flatMap((c) => CONFUSED[c]))]).filter((p) => p !== '' && offered.has(p) && !own.has(p));
  const fill = shuffle(rng, scopeParticles(scope)).filter((p) => p !== '' && !own.has(p) && !candidates.includes(p));
  // A short sentence with most particles of the scope in it gets a second tile of one of its own.
  const again = shuffle(rng, [...own]).filter((p) => p !== '' && p !== 'へ');
  return [...candidates, ...fill.filter((p) => p !== 'へ'), ...fill.filter((p) => p === 'へ'), ...again].slice(0, 2);
}

export interface CourseRoundInput {
  /** The point the round is for; in a mixed round, the last point learned, which sets the grammar in scope. */
  point: CoursePointId;
  rng: Rng;
  /** Kana of words learned in Vocabulary, preferred in sentences. */
  familiar?: ReadonlySet<string>;
  size?: number;
  /**
   * A mixed round: the sentence patterns of every point up to `point`, each
   * point drawn by its weight (`mixWeights`), instead of mostly the point's own.
   */
  weights?: ReadonlyMap<CoursePointId, number>;
}

/** The level a mixed round's attempts are logged under; it is no point's, so it changes no point's score. */
export const MIXED_LEVEL = 'course:mixed';

/**
 * How much of a mixed round each learned point gets: 1, plus a share for
 * every one of its concepts missed lately (in the latest attempts of the
 * course's rounds, mixed or not), up to `COURSE_PRACTICE.mixed.maxWeight`.
 * So what slipped lately comes up more often.
 */
export function mixWeights(learned: readonly CoursePointId[], attempts: readonly { level: string; at: string; missed: readonly string[] }[]): Map<CoursePointId, number> {
  const { recentAttempts, missWeight, maxWeight } = COURSE_PRACTICE.mixed;
  const recent = attempts
    .filter((a) => a.level.startsWith('course:'))
    .toSorted((a, b) => b.at.localeCompare(a.at))
    .slice(0, recentAttempts);
  const missed = new Map<string, number>();
  for (const a of recent) for (const m of a.missed) missed.set(m, (missed.get(m) ?? 0) + 1);
  return new Map(
    COURSE_STAGES.filter((s) => learned.includes(s.point)).map((s) => [s.point, Math.min(maxWeight, 1 + missWeight * s.adds.reduce((n, c) => n + (missed.get(c) ?? 0), 0))]),
  );
}

/** One of the keys, drawn by its weight. */
function drawWeighted<T>(rng: Rng, weights: ReadonlyMap<T, number>): T {
  const entries = [...weights];
  let left = rng() * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [key, w] of entries) if ((left -= w) < 0) return key;
  return entries.at(-1)![0];
}

/** The patterns a round is made of: mostly the point's own, or in a mixed round by the learned points' weights. */
function roundPatterns(scope: Scope, rng: Rng, size: number, weights?: ReadonlyMap<CoursePointId, number>): PatternId[] {
  if (weights && weights.size > 0) {
    return Array.from({ length: size }, () => {
      const drawn = drawWeighted(rng, weights);
      const focus = COURSE_STAGES.find((s) => s.point === drawn)!.focus;
      return focus[Math.floor(rng() * focus.length)]!;
    });
  }
  const others = scope.patterns.filter((p) => !scope.focus.includes(p));
  const own = others.length === 0 ? size : Math.ceil(size * COURSE_PRACTICE.ownShare);
  return shuffle(rng, Array.from({ length: size }, (_, i) => (i < own ? scope.focus[i % scope.focus.length]! : others[i % others.length]!)));
}

/**
 * A round: mostly sentences of the point's own patterns (at least
 * `COURSE_PRACTICE.ownShare`), the rest combining grammar met before; asked
 * as fill, build and meaning in a shuffled order, no sentence twice.
 */
export function buildCourseRound({ point, rng, familiar = new Set(), size = COURSE_PRACTICE.roundSize, weights }: CourseRoundInput): CourseQuestion[] {
  const scope = scopeOf(point);
  const patterns = roundPatterns(scope, rng, size, weights);
  const { fill, build } = COURSE_PRACTICE.kinds;
  const kinds = shuffle(rng, Array.from({ length: size }, (_, i): CourseQuestion['kind'] => (i < fill ? 'fill' : i < fill + build ? 'build' : 'meaning')));
  const seen = new Set<string>();
  const fresh = (pattern: PatternId, ok: (f: Frame) => boolean = () => true) => {
    for (let tries = 0; tries < 40; tries++) {
      const f = makeFrame(pattern, scope, rng, familiar);
      if (!seen.has(frameText(f)) && ok(f)) return f;
    }
    return null;
  };
  return patterns.map((pattern, i): CourseQuestion => {
    let kind = kinds[i]!;
    let frame = kind === 'meaning' ? fresh(pattern, (f) => variantsOf(f, point, rng, familiar).length === 2) : null;
    if (!frame) {
      if (kind === 'meaning') kind = 'fill';
      frame = fresh(pattern) ?? makeFrame(pattern, scope, rng, familiar);
    }
    seen.add(frameText(frame));
    const ja = frameMarked(frame);
    const en = frameEnglish(frame);
    if (kind === 'fill') return { kind, frame, ja, en, choices: scopeParticles(scope) };
    if (kind === 'build') return { kind, frame, ja: rng() < COURSE_PRACTICE.heTileChance ? heFirst(ja) : ja, en, extras: extraParticles(frame, scope, rng) };
    const variants = variantsOf(frame, point, rng, familiar);
    return { kind, frame, text: frameText(frame), options: shuffle(rng, [{ en, variant: null }, ...variants.map((v) => ({ en: frameEnglish(v.frame), variant: v }))]) };
  });
}

// ---- Why a particle is wrong ----

const WHY_NOT: Partial<Record<Concept, Partial<Record<Particle, string>>>> = {
  'ni:destination': {
    で: 'Going ends at the place, so に (or へ). で would say something happens there.',
    を: 'を is for what something is done to. Where you go takes に.',
    '': 'A place you go to needs に (or へ).',
    と: 'と is “with” a person. Where you go takes に.',
  },
  'de:place': {
    に: 'Something happens at the place, so で. に would mean going there.',
    を: 'を is for what something is done to. Where it is done takes で.',
    '': 'Where something is done needs で.',
  },
  'de:means': {
    に: 'After a vehicle, で is “by”. に would be getting on it (のります).',
    と: 'と is “with” a person. How you go is で.',
    '': 'How you get there needs で: “by”.',
  },
  'to:with': {
    は: 'は would make them the one who does it, without you. “With” is と.',
    も: 'も would mean they do it too. “With” is と.',
    で: 'で after a person isn’t “with”. と is.',
    に: 'に after a person is who you meet (あいます). “With” is と.',
  },
  'ni:verb': {
    を: 'あいます and のります take に, although English says “meet a friend”.',
    で: 'で would be where or how. Who you meet and what you get on take に.',
  },
  'o:object': {
    に: 'What the action is done to takes を.',
    で: 'What the action is done to takes を.',
  },
  'ni:time': {
    '': 'A time you could circle on a clock or a calendar takes に.',
    で: 'A point in time takes に.',
  },
  'none:time': {
    に: 'You can’t circle あした, きょう or まいにち on a calendar: they take no particle.',
  },
  'mo:also': { は: 'は just names who or what it is about. “Too” is も.' },
  'wa:topic': { も: 'も would mean “too”. Here it just names who it is about: は.' },
};

/** Why a particle is wrong where a concept's goes: a line written for the pair, else what the particle does and what this gap needs. */
export function whyNot(concept: Concept, picked: Particle): string {
  const written = WHY_NOT[concept]?.[picked];
  if (written) return written;
  const { particle, label } = CONCEPT_INFO[concept];
  const what = picked === '' ? 'No particle' : `${picked} ${CONTRAST[picked].job}`;
  return `${what.endsWith('.') ? what : `${what}.`} This gap is ${label}: ${particle || 'no particle'}.`;
}

/** The concept of each gap of a question's sentence, in order. */
export const gapConcepts = (frame: Frame): Concept[] => frameWords(frame).flatMap((w) => (w.concept ? [w.concept] : []));

/** For checks: the gaps of a frame's marked text line up with its concepts. */
export const gapsLineUp = (frame: Frame): boolean => gapsOf(frameMarked(frame)).length === gapConcepts(frame).length;

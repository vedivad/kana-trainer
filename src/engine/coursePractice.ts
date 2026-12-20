// The grammar course's practice round (a prototype on chapters 1 and 5):
// generated, unlike the lesson before it. A sentence is a frame (who, when,
// with whom, how, where, what, the verb; or who and what they are, for a です
// sentence) that renders both its Japanese and its English, so every question
// can be made fresh:
// - fill: the particles (and a です sentence's ending) are gaps;
// - build: the sentence is put together from word and particle tiles, a few of them extra;
// - meaning: the English is picked among three, the wrong ones each the same
//   sentence with one thing changed (と for は, a vehicle got on rather than
//   gone by), so every wrong option is a contrast worth seeing;
// - type: a です sentence's ending is typed (じゃないです, ですか), or an age;
// - answer: a question is answered, はい or いいえ with the right ending, or
//   なんさいですか with the age.
// A round only uses grammar met so far (the course's stages) and prefers words
// learned in Vocabulary.
import { ACTIONS, COMPANIONS, DAYS, NATIONALITIES, NI_VERBS, PEOPLE, PLACES, type PlaceId, RELATIVE_TIMES, ROLES, VEHICLES } from '../data/particles.ts';
import { ageKana, confusableAges, drawAge, regularAge, regularAgeWhy } from './age.ts';
import { COURSE_PRACTICE } from './config.ts';
import { type Marked, type Piece, gapsOf } from './lesson.ts';
import { CONTRAST, JOB_INFO, type Job, type Particle } from './particles.ts';
import { type Rng, shuffle } from './rng.ts';

/** What a particle does in one place: the particle drill's jobs, で as "by", and the endings of a です sentence. */
export type Concept = Job | 'de:means' | 'desu:is' | 'desu:not' | 'ka:question' | 'age:say';

export const CONCEPT_INFO: Record<Concept, { particle: Piece; label: string }> = {
  ...JOB_INFO,
  'de:means': { particle: 'で', label: 'how: by train, by bus' },
  'desu:is': { particle: 'です', label: 'what someone is' },
  'desu:not': { particle: 'じゃないです', label: 'what someone isn’t' },
  'ka:question': { particle: 'ですか', label: 'a question' },
  /** Not a gap: an age said or read (its sound changes). */
  'age:say': { particle: 'さい', label: 'an age' },
};

/** The endings of a です sentence, by what it does. */
export type Ending = 'is' | 'not' | 'ask';
const ENDING: Record<Ending, { piece: string; concept: Concept }> = {
  is: { piece: 'です', concept: 'desu:is' },
  not: { piece: 'じゃないです', concept: 'desu:not' },
  ask: { piece: 'ですか', concept: 'ka:question' },
};

// ---- Stages ----

type PatternId = 'go' | 'do' | 'meet' | 'by' | 'withGo' | 'withDo' | 'who' | 'is' | 'isNot' | 'ask' | 'also' | 'age' | 'howOld';

/** How a round's questions are asked, and how many of ten of each. */
export type QuestionKind = 'fill' | 'build' | 'meaning' | 'type' | 'answer';
type Kinds = Partial<Record<QuestionKind, number>>;

/** What chapters 2 to 4 will teach, which chapter 5 builds on: を and で, and times (taught by the first course until they are rebuilt). */
const CHAPTERS_2_TO_4 = { concepts: ['o:object', 'de:place', 'ni:time', 'none:time'] as Concept[], patterns: ['do', 'who'] as PatternId[] };

/** Every pattern whose sentences may carry a time (any with a verb). */
const VERB_PATTERNS: readonly PatternId[] = ['go', 'do', 'meet', 'by', 'withGo', 'withDo', 'who'];

/**
 * The patterns that ask what chapters 2 to 4 teach. No point of the course
 * adds it yet, so a slip with it counts for the points whose sentences ask it
 * (`mixWeights`); without this, a missed を or time raised nothing.
 */
const CARRIED_BY: Readonly<Record<string, readonly PatternId[]>> = {
  'o:object': ['do', 'who'],
  'de:place': ['do', 'who'],
  'ni:time': VERB_PATTERNS,
  'none:time': VERB_PATTERNS,
};

/**
 * The points practised by generated rounds, in course order, each with what
 * it adds, the patterns its round is mostly made of and how its questions are
 * asked (`COURSE_PRACTICE.kinds` where none are given). `before`: grammar
 * the course teaches in between, in chapters not rebuilt yet. `ownOnly`: the
 * round asks only the point's own patterns (ages: earlier grammar would take
 * turns from what the point is about).
 */
export const COURSE_STAGES = [
  { point: 'intro-wa-desu', adds: ['wa:topic', 'desu:is'], focus: ['is'], kinds: { fill: 3, build: 4, meaning: 3 } },
  { point: 'intro-ja-nai', adds: ['desu:not'], focus: ['isNot'], kinds: { fill: 3, type: 3, build: 1, meaning: 3 } },
  { point: 'intro-ka', adds: ['ka:question'], focus: ['ask'], kinds: { answer: 3, fill: 2, type: 1, build: 1, meaning: 3 } },
  { point: 'intro-mo', adds: ['mo:also'], focus: ['also'], kinds: { fill: 4, build: 3, meaning: 3 } },
  { point: 'intro-numbers', adds: ['age:say'], focus: ['age', 'howOld'], kinds: { type: 4, answer: 3, meaning: 3 }, ownOnly: true },
  { point: 'go-ni-he', adds: ['ni:destination'], focus: ['go'], before: CHAPTERS_2_TO_4 },
  { point: 'go-ni-de', adds: ['ni:verb'], focus: ['go', 'do', 'meet'] },
  { point: 'go-de-means', adds: ['de:means'], focus: ['by'] },
  { point: 'go-to-with', adds: ['to:with'], focus: ['withGo', 'withDo'] },
] as const satisfies readonly { point: string; adds: readonly Concept[]; focus: readonly PatternId[]; kinds?: Kinds; ownOnly?: boolean; before?: { concepts: readonly Concept[]; patterns: readonly PatternId[] } }[];
export type CoursePointId = (typeof COURSE_STAGES)[number]['point'];
type Stage = (typeof COURSE_STAGES)[number];
const stageOf = (point: CoursePointId): Stage => COURSE_STAGES.find((s) => s.point === point)!;
const kindsOf = (stage: Stage): Kinds => ('kinds' in stage ? stage.kinds : COURSE_PRACTICE.kinds);

export interface Scope {
  concepts: ReadonlySet<Concept>;
  patterns: readonly PatternId[];
  focus: readonly PatternId[];
}

/** The grammar a point's round may use: everything up to and including the point. */
export function scopeOf(point: CoursePointId): Scope {
  const upTo = COURSE_STAGES.slice(0, COURSE_STAGES.findIndex((s) => s.point === point) + 1);
  const before = upTo.flatMap((s) => ('before' in s ? [s.before] : []));
  return {
    concepts: new Set<Concept>([...before.flatMap((b) => b.concepts), ...upTo.flatMap((s) => s.adds)]),
    patterns: [...new Set<PatternId>([...upTo.flatMap((s) => [...('before' in s ? s.before.patterns : []), ...s.focus])])],
    focus: upTo.at(-1)!.focus,
  };
}

const ORDER: readonly Piece[] = ['は', 'も', 'を', 'で', 'に', 'へ', 'と', '', 'です', 'じゃないです', 'ですか'];
const ENDINGS: ReadonlySet<Piece> = new Set(Object.values(ENDING).map((e) => e.piece));
/** The particles a です sentence offers besides its endings. */
const TOPIC_PARTICLES: ReadonlySet<Piece> = new Set(['は', 'も']);

/**
 * The particles a round offers: those of the grammar in scope, へ with に for
 * going, "no particle" last. For a sentence, only what could go in it: a です
 * sentence offers は, も and the endings; a verb sentence no endings.
 */
export function scopeParticles(scope: Scope, frame?: Frame): Piece[] {
  const used = new Set<Piece>([...scope.concepts].map((c) => CONCEPT_INFO[c].particle));
  if (scope.concepts.has('ni:destination')) used.add('へ');
  const fits = (p: Piece) => (frame === undefined ? true : frame.be ? TOPIC_PARTICLES.has(p) || ENDINGS.has(p) : !ENDINGS.has(p));
  return ORDER.filter((p) => used.has(p) && fits(p));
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
  /** The verb, and its English with what it is done to ("eat sushi", "meet a friend"); none in a です sentence. */
  verb?: { kana: string; en: string };
  /**
   * A です sentence: what `who` is ("a student", "Japanese", an age: `age`),
   * and its ending. Asking someone's age, the noun is なんさい or おいくつ and
   * `known` is the age, for a question that answers it.
   */
  be?: { noun: { kana: string; meaning: string; age?: number }; ending: Ending; known?: number };
  negative: boolean;
}

const COMPANION_SUBJECT: Record<string, string> = { ともだち: 'My friend', かぞく: 'My family', たなかさん: 'Tanaka-san' };
const COMPANIONS_AS_PEOPLE = COMPANIONS.map((c) => ({ person: { kana: c.kana, subject: COMPANION_SUBJECT[c.kana]! }, meaning: c.meaning }));
const SUBJECTS: readonly Person[] = PEOPLE.filter((p) => p.kana !== 'わたし');
/** Who a です sentence is about. */
const BE_PEOPLE: readonly Person[] = [...PEOPLE.map((p) => ({ kana: p.kana, subject: p.subject })), { kana: 'やまださん', subject: 'Yamada-san' }];
/** What someone is, in two kinds: a wrong answer swaps a role for a role, a nationality for a nationality. */
const BE_NOUN_KINDS: readonly (readonly { kana: string; meaning: string }[])[] = [ROLES, NATIONALITIES];
const nounKind = (kana: string) => BE_NOUN_KINDS.find((kind) => kind.some((n) => n.kana === kana))!;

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

/** The words that ask someone's age: なんさい, and the politer おいくつ. */
const HOW_OLD: readonly { kana: string; meaning: string }[] = [
  { kana: 'なんさい', meaning: 'how old' },
  { kana: 'おいくつ', meaning: 'how old' },
];
/** Whether a frame asks someone's age. */
export const asksAge = (frame: Frame): boolean => HOW_OLD.some((h) => h.kana === frame.be?.noun.kana);
/** Whether a frame says or asks an age. */
const aboutAge = (frame: Frame): boolean => frame.be?.noun.age !== undefined || asksAge(frame);
/** An age as the noun of a です sentence: "Tanaka-san is 25." */
const ageNoun = (n: number) => ({ kana: ageKana(n), meaning: String(n), age: n });

/** A subject inside an English sentence: "my friend", not "My friend". */
const inner = (subject: string) => (subject.startsWith('My ') ? `m${subject.slice(1)}` : subject);

/** A です sentence's English: "Tanaka-san isn’t a teacher.", "Is my friend Japanese?", "I am a student too." */
function beEnglish(frame: Frame & { be: NonNullable<Frame['be']> }): string {
  const subject = frame.who?.person.subject ?? 'I';
  const { noun, ending } = frame.be;
  const also = frame.who?.also ?? false;
  if (asksAge(frame)) return `How old ${subject === 'I' ? 'am I' : `is ${inner(subject)}`}?`;
  if (ending === 'ask') return `${subject === 'I' ? 'Am I' : `Is ${inner(subject)}`} ${noun.meaning}${also ? ' too' : ''}?`;
  if (ending === 'not') return `${subject === 'I' ? 'I’m not' : `${subject} isn’t`} ${noun.meaning}${also ? ' either' : ''}.`;
  return `${subject} ${subject === 'I' ? 'am' : 'is'} ${noun.meaning}${also ? ' too' : ''}.`;
}

/** The frame's English: "On Sunday I go to the park by bus with a friend." */
export function frameEnglish(frame: Frame): string {
  if (frame.be) return beEnglish({ ...frame, be: frame.be });
  const subject = frame.who?.person.subject ?? 'I';
  const third = subject !== 'I';
  const en = frame.verb!.en;
  const verb = frame.negative ? `${third ? 'doesn’t' : 'don’t'} ${en}` : third ? thirdPerson(en) : en;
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
  return `${cap(frame.time.meaning)} ${inner(subject)} ${parts.join(' ')}${too}.`;
}

export interface FrameWord {
  kana: string;
  /** The particles that are right after it (a です sentence's last word: its ending); none for the verb. */
  answers?: readonly Piece[];
  concept?: Concept;
}

/** The frame's Japanese, word by word in the order Japanese puts them. */
export function frameWords(frame: Frame): FrameWord[] {
  const words: FrameWord[] = [];
  const add = (kana: string, concept: Concept, ...more: Piece[]) => words.push({ kana, concept, answers: [CONCEPT_INFO[concept].particle, ...more] });
  if (frame.be) {
    if (frame.who) add(frame.who.person.kana, frame.who.also ? 'mo:also' : 'wa:topic');
    add(frame.be.noun.kana, ENDING[frame.be.ending].concept);
    return words;
  }
  if (frame.time) add(frame.time.kana, frame.time.none ? 'none:time' : 'ni:time', ...(frame.time.day ? (['' as Particle]) : []));
  if (frame.who) add(frame.who.person.kana, frame.who.also ? 'mo:also' : 'wa:topic');
  if (frame.with) add(frame.with.person.kana, 'to:with');
  if (frame.by) add(frame.by.kana, 'de:means');
  if (frame.at) add(PLACES[frame.at].kana, 'de:place');
  if (frame.to) add(PLACES[frame.to].kana, 'ni:destination', 'へ');
  if (frame.target) add(frame.target.kana, 'ni:verb');
  if (frame.what) add(frame.what.kana, frame.what.also ? 'mo:also' : 'o:object');
  const verb = frame.verb!.kana;
  words.push({ kana: frame.negative ? verb.replace(/ます$/, 'ません') : verb });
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

/** What a frame practises: its gaps' concepts, and saying an age where it has one. */
export const frameConcepts = (frame: Frame): Concept[] => [...gapConcepts(frame), ...(aboutAge(frame) ? (['age:say'] as const) : [])];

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
  const be = (ending: Ending, also = false): Frame => {
    // Nobody asks about themselves: a question is about someone else.
    const people = ending === 'ask' ? BE_PEOPLE.filter((p) => p.kana !== 'わたし') : BE_PEOPLE;
    const kind = BE_NOUN_KINDS[Math.floor(rng() * BE_NOUN_KINDS.length)]!;
    return { negative: false, who: { person: pick(people, (x) => x.kana), also }, be: { noun: pick(kind, (x) => x.kana), ending } };
  };
  if (pattern === 'is') return be('is');
  if (pattern === 'isNot') return be('not');
  if (pattern === 'ask') return be('ask');
  if (pattern === 'also') return be(scope.concepts.has('desu:not') && rng() < 0.4 ? 'not' : 'is', true);
  if (pattern === 'age') return { negative: false, who: { person: pick(BE_PEOPLE, (x) => x.kana), also: false }, be: { noun: ageNoun(drawAge(rng)), ending: 'is' } };
  if (pattern === 'howOld') {
    const asked = BE_PEOPLE.filter((p) => p.kana !== 'わたし');
    return { negative: false, who: { person: pick(asked, (x) => x.kana), also: false }, be: { noun: HOW_OLD[rng() < 0.7 ? 0 : 1]!, ending: 'ask', known: drawAge(rng) } };
  }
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

/** The same for a です sentence: its ending, も for は, and (last, where nothing else fits) who or what. */
const BE_CHANGES: Record<string, Change> = {
  negate: (f, s) =>
    f.be && f.be.ending !== 'ask' && s.concepts.has('desu:not')
      ? f.be.ending === 'is'
        ? { frame: { ...f, be: { ...f.be, ending: 'not' } }, concept: 'desu:is', reason: 'This one ends in です: it says someone is. “Isn’t” would be じゃないです.' }
        : { frame: { ...f, be: { ...f.be, ending: 'is' } }, concept: 'desu:not', reason: 'じゃないです is “isn’t”.' }
      : null,
  ask: (f, s) =>
    f.be && f.be.ending !== 'ask' && !f.who?.also && f.who?.person.kana !== 'わたし' && s.concepts.has('ka:question')
      ? { frame: { ...f, be: { ...f.be, ending: 'ask' } }, concept: 'ka:question', reason: 'A question would end in か. This one says it.' }
      : null,
  tell: (f) => (f.be?.ending === 'ask' && !asksAge(f) ? { frame: { ...f, be: { ...f.be, ending: 'is' } }, concept: 'ka:question', reason: 'This one ends in か: it asks.' } : null),
  also: (f, s) =>
    f.be && f.who && f.be.ending !== 'ask' && s.concepts.has('mo:also')
      ? f.who.also
        ? { frame: { ...f, who: { ...f.who, also: false } }, concept: 'mo:also', reason: `も is “${f.be.ending === 'not' ? 'either' : 'too'}”.` }
        : { frame: { ...f, who: { ...f.who, also: true } }, concept: 'wa:topic', reason: `も would add “${f.be.ending === 'not' ? 'either' : 'too'}”. は just says who it is about.` }
      : null,
  otherNoun: (f, _s, pick) => {
    if (!f.be || aboutAge(f)) return null;
    const noun = pick(
      nounKind(f.be.noun.kana).filter((n) => n.kana !== f.be!.noun.kana),
      (x) => x.kana,
    );
    return { frame: { ...f, be: { ...f.be, noun } }, reason: `${f.be.noun.kana} is “${f.be.noun.meaning.replace(/^an? /, '')}”.` };
  },
  otherWho: (f, _s, pick) => {
    if (!f.be || !f.who) return null;
    const asks = f.be.ending === 'ask';
    const person = pick(
      BE_PEOPLE.filter((p) => p.kana !== f.who!.person.kana && !(asks && p.kana === 'わたし')),
      (x) => x.kana,
    );
    return { frame: { ...f, who: { ...f.who, person } }, reason: `${f.who.person.kana} is “${f.who.person.subject}”.` };
  },
  /** Two ages easily taken for this one: 8 for 18, 80 for 8. */
  otherAge: (f, _s, pick) => otherAge(f, pick, 0),
  otherAge2: (f, _s, pick) => otherAge(f, pick, 1),
  /** Asking someone's age taken as saying it, or as asking whether they are that age. */
  tellAge: (f) =>
    asksAge(f) && f.be?.known !== undefined
      ? { frame: { ...f, be: { noun: ageNoun(f.be.known), ending: 'is' } }, concept: 'age:say', reason: `${f.be.noun.kana} is “how old”: this one asks.` }
      : null,
  askAge: (f) =>
    asksAge(f) && f.be?.known !== undefined
      ? { frame: { ...f, be: { noun: ageNoun(f.be.known), ending: 'ask' } }, concept: 'age:say', reason: `${f.be.noun.kana} is “how old”: it asks for the age, not whether it is ${f.be.known}.` }
      : null,
};

/** An age easily taken for the frame's: the first of two changes picks among the likeliest two, the second among the rest, so they differ. */
function otherAge(f: Frame, pick: Pick, which: 0 | 1): Variant | null {
  const age = f.be?.noun.age;
  if (age === undefined) return null;
  const all = confusableAges(age);
  const among = all.length <= 2 ? [all[which]!] : which === 0 ? all.slice(0, 2) : all.slice(2);
  const other = pick(among, (m) => ageKana(m));
  return { frame: { ...f, be: { ...f.be!, noun: ageNoun(other) } }, concept: 'age:say', reason: `${ageKana(age)} is ${age}.` };
}
/** Changes of who or what, which are about words rather than grammar: tried last. */
const LAST = new Set(['negate', 'otherNoun', 'otherWho']);

/** The changes that are about the point's own grammar come first. */
const RELEVANT: Record<CoursePointId, readonly string[]> = {
  'intro-wa-desu': ['otherWho', 'otherNoun'],
  'intro-ja-nai': ['negate'],
  'intro-ka': ['tell', 'ask'],
  'intro-mo': ['also'],
  'intro-numbers': ['otherAge', 'otherAge2', 'tellAge', 'askAge'],
  'go-ni-he': ['toToAt'],
  'go-ni-de': ['toToAt', 'rideToBy'],
  'go-de-means': ['byToRide'],
  'go-to-with': ['withToWho', 'withToAlso'],
};

/** Up to two wrong meanings for a frame, each with one thing changed; fewer when the frame allows fewer. */
export function variantsOf(frame: Frame, point: CoursePointId, rng: Rng, familiar: ReadonlySet<string> = new Set()): Variant[] {
  const scope = scopeOf(point);
  const pick = picker(rng, familiar);
  const table = frame.be ? BE_CHANGES : CHANGES;
  const relevant = RELEVANT[point].filter((k) => k in table);
  const others = Object.keys(table).filter((k) => !relevant.includes(k) && !LAST.has(k));
  const last = Object.keys(table).filter((k) => !relevant.includes(k) && LAST.has(k));
  const order = [...shuffle(rng, relevant), ...shuffle(rng, others), ...shuffle(rng, last)];
  const english = new Set([frameEnglish(frame)]);
  const out: Variant[] = [];
  for (const key of order) {
    if (out.length === 2) break;
    const v = table[key]!(frame, scope, pick);
    if (!v) continue;
    const en = frameEnglish(v.frame);
    if (english.has(en)) continue;
    english.add(en);
    out.push(v);
  }
  return out;
}

// ---- Rounds ----

/** An option of an `answer` question. */
export interface AnswerOption {
  text: Marked;
  right: boolean;
  why?: string;
}

export type CourseQuestion =
  | { kind: 'fill'; frame: Frame; ja: Marked; en: string; choices: Piece[] }
  | { kind: 'build'; frame: Frame; ja: Marked; en: string; extras: Piece[]; extraWords: string[] }
  | { kind: 'meaning'; frame: Frame; text: string; options: { en: string; variant: Variant | null }[] }
  /** A です sentence with its ending to type: `shown` has ＿ where it goes. */
  | { kind: 'type'; frame: Frame; shown: Marked; en: string; answer: string; why?: Readonly<Record<string, string>> }
  /** A question to answer, with what is known about the person in English. */
  | { kind: 'answer'; frame: Frame; context: string; ja: Marked; options: AnswerOption[] };

/** Particles easily put where each concept's goes. */
const CONFUSED: Record<Concept, readonly Piece[]> = {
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
  'desu:is': ['じゃないです', 'ですか'],
  'desu:not': ['です'],
  'ka:question': ['です'],
  'age:say': [],
};

/** Two particle tiles that don't belong: ones easily confused with the sentence's own, else others in scope. */
export function extraParticles(frame: Frame, scope: Scope, rng: Rng): Piece[] {
  const own = new Set(frameWords(frame).flatMap((w) => w.answers ?? []));
  const offered = new Set(scopeParticles(scope, frame));
  const candidates = shuffle(rng, [...new Set(frameConcepts(frame).flatMap((c) => CONFUSED[c]))]).filter((p) => p !== '' && offered.has(p) && !own.has(p));
  const fill = shuffle(rng, scopeParticles(scope, frame)).filter((p) => p !== '' && !own.has(p) && !candidates.includes(p));
  if (frame.be) return [...candidates, ...fill].slice(0, 2);
  // A short sentence with most particles of the scope in it gets a second tile of one of its own.
  const again = shuffle(rng, [...own]).filter((p) => p !== '' && p !== 'へ');
  return [...candidates, ...fill.filter((p) => p !== 'へ'), ...fill.filter((p) => p === 'へ'), ...again].slice(0, 2);
}

/**
 * A word tile that doesn't belong, for a です sentence with fewer than two
 * extra particles (early on there are none to offer): another person, or
 * another thing they could be.
 */
function extraWordsFor(frame: Frame, extras: number, rng: Rng): string[] {
  if (!frame.be || extras >= 2) return [];
  const own = frame.be.noun.kana;
  // Ages come after the endings, so a sentence about one always has two extra particles.
  if (aboutAge(frame)) return [];
  const others = rng() < 0.5 ? nounKind(own).map((n) => n.kana) : BE_PEOPLE.map((p) => p.kana);
  return shuffle(rng, others.filter((k) => k !== own && k !== frame.who?.person.kana)).slice(0, 2 - extras);
}

/** A question about someone and what is known of them: answered はい or いいえ with the ending that goes with it. */
function answerQuestion(frame: Frame & { be: NonNullable<Frame['be']> }, rng: Rng): Extract<CourseQuestion, { kind: 'answer' }> {
  const who = frame.who!.person.subject;
  const { noun } = frame.be;
  const yes = rng() < 0.5;
  const fact = yes ? noun : shuffle(rng, nounKind(noun.kana).filter((n) => n.kana !== noun.kana))[0]!;
  const options: AnswerOption[] = yes
    ? [
        { text: `はい、 ${noun.kana}[です]`, right: true },
        { text: `いいえ、 ${noun.kana}[じゃないです]`, right: false, why: `${who} is ${noun.meaning}, so the answer is yes: はい.` },
        { text: `はい、 ${noun.kana}[じゃないです]`, right: false, why: 'はい goes with です: “Yes, … is.”' },
      ]
    : [
        { text: `いいえ、 ${noun.kana}[じゃないです]`, right: true },
        { text: `はい、 ${noun.kana}[です]`, right: false, why: `${who} isn’t ${noun.meaning}, so the answer is no: いいえ.` },
        { text: `いいえ、 ${noun.kana}[です]`, right: false, why: 'いいえ goes with じゃないです: “No, … isn’t.”' },
      ];
  return { kind: 'answer', frame, context: `You know ${inner(who)} is ${fact.meaning}.`, ja: frameMarked(frame), options: shuffle(rng, options) };
}

/** Asked someone's age, and knowing it: the age with です, among the number and さい unchanged and an age easily taken for it. */
function ageAnswerQuestion(frame: Frame & { be: NonNullable<Frame['be']> }, rng: Rng): Extract<CourseQuestion, { kind: 'answer' }> {
  const n = frame.be.known!;
  const regular = regularAgeWhy(n);
  const wrong = [
    ...(regular ? [{ text: `${regularAge(n)}[です]`, right: false, why: regular }] : []),
    ...shuffle(rng, confusableAges(n)).map((m) => ({ text: `${ageKana(m)}[です]`, right: false, why: `${ageKana(m)} is ${m}.` })),
  ].slice(0, 2);
  return {
    kind: 'answer',
    frame,
    context: `You know ${inner(frame.who!.person.subject)} is ${n}.`,
    ja: frameMarked(frame),
    options: shuffle(rng, [{ text: `${ageKana(n)}[です]`, right: true }, ...wrong]),
  };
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
    COURSE_STAGES.filter((s) => learned.includes(s.point)).map((s) => [s.point, Math.min(maxWeight, 1 + missWeight * conceptsOf(s).reduce((n, c) => n + (missed.get(c) ?? 0), 0))]),
  );
}

/** What a point's sentences ask that counts towards its weight: what it adds, and what chapters 2 to 4 teach where its patterns ask it. */
function conceptsOf(stage: Stage): readonly Concept[] {
  const carried = Object.entries(CARRIED_BY).filter(([, patterns]) => stage.focus.some((p) => patterns.includes(p)));
  return [...stage.adds, ...carried.map(([c]) => c as Concept)];
}

/** One of the keys, drawn by its weight. */
function drawWeighted<T>(rng: Rng, weights: ReadonlyMap<T, number>): T {
  const entries = [...weights];
  let left = rng() * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [key, w] of entries) if ((left -= w) < 0) return key;
  return entries.at(-1)![0];
}

/** The kinds a pattern's sentences can be asked as: typing an ending and answering only for です sentences, answering only a question. */
function fits(kind: QuestionKind, pattern: PatternId): boolean {
  const be = pattern === 'is' || pattern === 'isNot' || pattern === 'ask' || pattern === 'also' || pattern === 'age';
  if (kind === 'answer') return pattern === 'ask' || pattern === 'howOld';
  if (kind === 'type') return be;
  return true;
}

/** A round's kinds in a shuffled order, as many of each as `kinds` gives for ten. */
function kindList(kinds: Kinds, size: number, rng: Rng): QuestionKind[] {
  const ten = (Object.entries(kinds) as [QuestionKind, number][]).flatMap(([kind, n]) => Array.from({ length: n }, () => kind));
  return shuffle(rng, Array.from({ length: size }, (_, i) => ten[i % ten.length]!));
}

/** A kind drawn by a stage's shares, among those that fit the pattern. */
function drawKind(kinds: Kinds, pattern: PatternId, rng: Rng): QuestionKind {
  const fitting = new Map((Object.entries(kinds) as [QuestionKind, number][]).filter(([kind]) => fits(kind, pattern)));
  return fitting.size > 0 ? drawWeighted(rng, fitting) : 'fill';
}

/**
 * The patterns and kinds a round is made of: mostly the point's own patterns,
 * each kind put on a pattern it fits (an answer on a question); or, in a mixed
 * round, a point drawn by weight for each question, with one of its patterns
 * and kinds.
 */
function roundPlan(point: CoursePointId, scope: Scope, rng: Rng, size: number, weights?: ReadonlyMap<CoursePointId, number>): { pattern: PatternId; kind: QuestionKind }[] {
  if (weights && weights.size > 0) {
    return Array.from({ length: size }, () => {
      const stage = stageOf(drawWeighted(rng, weights));
      const pattern = stage.focus[Math.floor(rng() * stage.focus.length)]!;
      return { pattern, kind: drawKind(kindsOf(stage), pattern, rng) };
    });
  }
  const stage = stageOf(point);
  const others = 'ownOnly' in stage ? [] : scope.patterns.filter((p) => !scope.focus.includes(p));
  const own = others.length === 0 ? size : Math.ceil(size * COURSE_PRACTICE.ownShare);
  // Earlier patterns in a shuffled order, so every one of them comes up over the rounds, not only the first few.
  const review = shuffle(rng, others);
  const patterns = shuffle(rng, Array.from({ length: size }, (_, i) => (i < own ? scope.focus[i % scope.focus.length]! : review[(i - own) % review.length]!)));
  const kinds = kindList(kindsOf(stage), size, rng);
  // A kind on a pattern it doesn't fit trades places with one that fits there; failing that, it becomes a fill.
  for (let i = 0; i < size; i++) {
    if (fits(kinds[i]!, patterns[i]!)) continue;
    const j = kinds.findIndex((k, at) => at !== i && fits(kinds[i]!, patterns[at]!) && fits(k, patterns[i]!));
    if (j >= 0) [kinds[i], kinds[j]] = [kinds[j]!, kinds[i]!];
    else kinds[i] = 'fill';
  }
  return patterns.map((pattern, i) => ({ pattern, kind: kinds[i]! }));
}

/**
 * A round: mostly sentences of the point's own patterns (at least
 * `COURSE_PRACTICE.ownShare`), the rest combining grammar met before; asked
 * in the point's kinds in a shuffled order, no sentence twice.
 */
export function buildCourseRound({ point, rng, familiar = new Set(), size = COURSE_PRACTICE.roundSize, weights }: CourseRoundInput): CourseQuestion[] {
  const scope = scopeOf(point);
  const plan = roundPlan(point, scope, rng, size, weights);
  const seen = new Set<string>();
  const fresh = (pattern: PatternId, ok: (f: Frame) => boolean = () => true) => {
    for (let tries = 0; tries < 40; tries++) {
      const f = makeFrame(pattern, scope, rng, familiar);
      if (!seen.has(frameKey(f)) && ok(f)) return f;
    }
    return null;
  };
  return plan.map(({ pattern, kind: planned }): CourseQuestion => {
    let kind = planned;
    let frame = kind === 'meaning' ? fresh(pattern, (f) => variantsOf(f, point, rng, familiar).length === 2) : null;
    if (!frame) {
      if (kind === 'meaning') kind = 'fill';
      frame = fresh(pattern) ?? makeFrame(pattern, scope, rng, familiar);
    }
    seen.add(frameKey(frame));
    const ja = frameMarked(frame);
    const en = frameEnglish(frame);
    if (frame.be && kind === 'answer' && asksAge(frame)) return ageAnswerQuestion({ ...frame, be: frame.be }, rng);
    if (frame.be && kind === 'answer' && frame.be.ending === 'ask') return answerQuestion({ ...frame, be: frame.be }, rng);
    const age = frame.be?.noun.age;
    if (age !== undefined && kind === 'type') {
      // The age is typed; the rest of the sentence is shown.
      const who = frame.who!;
      const regular = regularAgeWhy(age);
      return { kind, frame, shown: `${who.person.kana}[${who.also ? 'も' : 'は'}] ＿[です]`, en, answer: ageKana(age), ...(regular ? { why: { [regularAge(age)]: regular } } : {}) };
    }
    if (frame.be && kind === 'type') {
      const words = frameWords(frame);
      const shown = words.map((w, i) => (i === words.length - 1 ? `${w.kana}＿` : `${w.kana}${w.answers?.[0] ?? ''}`)).join(' ');
      return { kind, frame, shown, en, answer: words.at(-1)!.answers![0]! };
    }
    if (kind === 'build') {
      const extras = extraParticles(frame, scope, rng);
      return { kind, frame, ja: rng() < COURSE_PRACTICE.heTileChance ? heFirst(ja) : ja, en, extras, extraWords: extraWordsFor(frame, extras.length, rng) };
    }
    if (kind === 'meaning') {
      const variants = variantsOf(frame, point, rng, familiar);
      return { kind, frame, text: frameText(frame), options: shuffle(rng, [{ en, variant: null }, ...variants.map((v) => ({ en: frameEnglish(v.frame), variant: v }))]) };
    }
    return { kind: 'fill', frame, ja, en, choices: scopeParticles(scope, frame) };
  });
}

/** What tells two questions apart: the sentence, and for one asking an age, the age known. */
export const frameKey = (frame: Frame): string => `${frameText(frame)}${frame.be?.known ?? ''}`;

// ---- Why a particle is wrong ----

const WHY_NOT: Partial<Record<Concept, Partial<Record<Piece, string>>>> = {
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
    '': 'A fixed time (a clock time, a day, a month) takes に.',
    で: 'A point in time takes に.',
  },
  'none:time': {
    に: 'A time counted from today (あした, きょう) or an every-… word (まいにち) takes no particle.',
  },
  'mo:also': { は: 'は just names who or what it is about. “Too” is も.' },
  'wa:topic': { も: 'も would mean “too”. Here it just names who it is about: は.' },
  'desu:is': {
    じゃないです: 'じゃないです would be “isn’t”. The English says someone is: です.',
    ですか: 'ですか would ask. The English says it: です.',
  },
  'desu:not': {
    です: 'です would say someone is. “Isn’t” is じゃないです.',
    ですか: 'ですか would ask. “Isn’t” is じゃないです.',
  },
  'ka:question': {
    です: 'です says it. The English asks: ですか.',
    じゃないです: 'じゃないです says someone isn’t. The English asks: ですか.',
  },
};

/** Why a particle is wrong where a concept's goes: a line written for the pair, else what the particle does and what this gap needs. */
export function whyNot(concept: Concept, picked: Piece): string {
  const written = WHY_NOT[concept]?.[picked];
  if (written) return written;
  const { particle, label } = CONCEPT_INFO[concept];
  const job = CONTRAST[picked as Particle]?.job;
  const what = picked === '' ? 'No particle' : job ? `${picked} ${job}` : `${picked} doesn’t go here`;
  return `${what.endsWith('.') ? what : `${what}.`} This gap is ${label}: ${particle || 'no particle'}.`;
}

/** The concept of each gap of a question's sentence, in order. */
export const gapConcepts = (frame: Frame): Concept[] => frameWords(frame).flatMap((w) => (w.concept ? [w.concept] : []));

/** For checks: the gaps of a frame's marked text line up with its concepts. */
export const gapsLineUp = (frame: Frame): boolean => gapsOf(frameMarked(frame)).length === gapConcepts(frame).length;

// The grammar course's practice round (chapters 1, 2 and 5):
// generated, unlike the lesson before it. A sentence is a frame (who, when,
// with whom, how, where, what, the verb; or who and what they are, for a です
// sentence) that renders both its Japanese and its English, so every question
// can be made fresh:
// - fill: the particles (and a です sentence's ending) are gaps;
// - build: the sentence is put together from word and particle tiles, a few of them extra;
// - meaning: the English is picked among three, the wrong ones each the same
//   sentence with one thing changed (と for は, a vehicle got on rather than
//   gone by), so every wrong option is a contrast worth seeing;
// - type: a です sentence's ending is typed (じゃないです, ですか), or an age, a
//   price, or the word pointing at something (これ, この);
// - answer: a question is answered, はい or いいえ with the right ending, or
//   なんさいですか with the age, なん and だれ with これ and それ turned round,
//   いくらですか with the price.
// A round only uses grammar met so far (the course's stages) and prefers words
// learned in Vocabulary.
import { ACTIONS, COMPANIONS, DAYS, NATIONALITIES, NI_VERBS, PEOPLE, PLACES, type PlaceId, RELATIVE_TIMES, ROLES, VEHICLES } from '../data/particles.ts';
import { ageKana, confusableAges, drawAge, regularAge, regularAgeWhy } from './age.ts';
import { COURSE_PRACTICE } from './config.ts';
import { type Marked, type Piece, type Where, WHERE_LABEL, demonstrativeWhy, gapsOf } from './lesson.ts';
import { confusablePrices, drawPrice, formatPrice, priceKana, regularPrice, regularPriceWhy, unchangedPrices } from './price.ts';
import { CONTRAST, JOB_INFO, type Job, type Particle } from './particles.ts';
import { type Rng, shuffle } from './rng.ts';

/** What a particle does in one place: the particle drill's jobs, で as "by", and the endings of a です sentence. */
export type Concept = Job | 'de:means' | 'desu:is' | 'desu:not' | 'ka:question' | 'age:say' | Pointing | 'nan:what' | 'dare:who' | 'price:say';
/** Chapter 2's pointing words, by where the thing is and whether a noun follows (この かさ). */
export type Pointing = 'ko:near' | 'so:yours' | 'a:far' | 'kono:near' | 'sono:yours' | 'ano:far';
const POINTING: Record<Where, { alone: Pointing; noun: Pointing }> = {
  near: { alone: 'ko:near', noun: 'kono:near' },
  you: { alone: 'so:yours', noun: 'sono:yours' },
  far: { alone: 'a:far', noun: 'ano:far' },
};

export const CONCEPT_INFO: Record<Concept, { particle: Piece; label: string }> = {
  ...JOB_INFO,
  'de:means': { particle: 'で', label: 'how: by train, by bus' },
  'desu:is': { particle: 'です', label: 'what someone is' },
  'desu:not': { particle: 'じゃないです', label: 'what someone isn’t' },
  'ka:question': { particle: 'ですか', label: 'a question' },
  /** Not a gap: an age said or read (its sound changes). */
  'age:say': { particle: 'さい', label: 'an age' },
  'ko:near': { particle: 'これ', label: 'something near me' },
  'so:yours': { particle: 'それ', label: 'something near you' },
  'a:far': { particle: 'あれ', label: 'something over there' },
  'kono:near': { particle: 'この', label: 'a thing near me, named' },
  'sono:yours': { particle: 'その', label: 'a thing near you, named' },
  'ano:far': { particle: 'あの', label: 'a thing over there, named' },
  'nan:what': { particle: 'なん', label: 'what it is' },
  'dare:who': { particle: 'だれ', label: 'who it is, or whose' },
  /** Not a gap: a price said or read (its sound changes). */
  'price:say': { particle: 'えん', label: 'a price' },
};

/** The endings of a です sentence, by what it does. */
export type Ending = 'is' | 'not' | 'ask';
const ENDING: Record<Ending, { piece: string; concept: Concept }> = {
  is: { piece: 'です', concept: 'desu:is' },
  not: { piece: 'じゃないです', concept: 'desu:not' },
  ask: { piece: 'ですか', concept: 'ka:question' },
};

// ---- Stages ----

type PatternId =
  | 'go'
  | 'do'
  | 'meet'
  | 'by'
  | 'withGo'
  | 'withDo'
  | 'who'
  | 'is'
  | 'isNot'
  | 'ask'
  | 'also'
  | 'age'
  | 'howOld'
  // Chapter 2: pointing at a thing (これは ほんです), whose (わたしの ほん; わたしのです), named (この かさ, あの ひと), asking (なん, だれ, だれの), prices.
  | 'this'
  | 'whose'
  | 'mine'
  | 'thisOne'
  | 'thatPerson'
  | 'what'
  | 'whoIs'
  | 'whoseIs'
  | 'price'
  | 'howMuch';

/** How a round's questions are asked, and how many of ten of each. */
export type QuestionKind = 'fill' | 'build' | 'meaning' | 'type' | 'answer';
type Kinds = Partial<Record<QuestionKind, number>>;

/** What chapters 2 to 4 will teach, which chapter 5 builds on: を and で, and times (taught by the first course until they are rebuilt). */
const CHAPTERS_3_AND_4 = { concepts: ['o:object', 'de:place', 'ni:time', 'none:time'] as Concept[], patterns: ['do', 'who'] as PatternId[] };

/** Every pattern whose sentences may carry a time (any with a verb). */
const VERB_PATTERNS: readonly PatternId[] = ['go', 'do', 'meet', 'by', 'withGo', 'withDo', 'who'];

/**
 * The patterns that ask what chapters 3 and 4 teach. No point of the course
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
  { point: 'things-kore', adds: ['ko:near', 'so:yours', 'a:far'], focus: ['this'], kinds: { fill: 3, type: 2, build: 2, meaning: 3 } },
  { point: 'things-no', adds: ['no:of'], focus: ['whose', 'mine'], kinds: { fill: 4, build: 3, meaning: 3 } },
  { point: 'things-kono', adds: ['kono:near', 'sono:yours', 'ano:far'], focus: ['thisOne', 'thatPerson'], kinds: { fill: 3, type: 2, build: 2, meaning: 3 } },
  { point: 'things-nan-dare', adds: ['nan:what', 'dare:who'], focus: ['what', 'whoIs', 'whoseIs'], kinds: { answer: 3, fill: 3, build: 1, meaning: 3 } },
  { point: 'things-ikura', adds: ['price:say'], focus: ['price', 'howMuch'], kinds: { type: 4, answer: 3, meaning: 3 }, ownOnly: true },
  { point: 'go-ni-he', adds: ['ni:destination'], focus: ['go'], before: CHAPTERS_3_AND_4 },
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

const ORDER: readonly Piece[] = ['これ', 'それ', 'あれ', 'この', 'その', 'あの', 'なん', 'だれ', 'は', 'も', 'の', 'を', 'で', 'に', 'へ', 'と', '', 'です', 'じゃないです', 'ですか'];
/** Chapter 2's words that stand in gaps of their own, and の: never offered in a verb sentence. */
const THING_PIECES: ReadonlySet<Piece> = new Set(['これ', 'それ', 'あれ', 'この', 'その', 'あの', 'なん', 'だれ', 'の']);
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
  if (frame?.thing) return thingChoices(frame, used);
  const fits = (p: Piece) => (frame === undefined ? true : frame.be ? TOPIC_PARTICLES.has(p) || ENDINGS.has(p) : !ENDINGS.has(p) && !THING_PIECES.has(p));
  return ORDER.filter((p) => used.has(p) && fits(p));
}

/**
 * What a sentence that points at something offers: for each of its gaps, the
 * words it is easily taken for (the other places; これ for この once both are
 * known), の with は, なん with だれ, and the endings met so far.
 */
function thingChoices(frame: Frame, used: ReadonlySet<Piece>): Piece[] {
  const offered = new Set<Piece>();
  for (const c of gapConcepts(frame)) {
    const piece = CONCEPT_INFO[c].particle;
    if (Object.values(POINTING).some((p) => p.alone === c)) ['これ', 'それ', 'あれ', 'この'].forEach((p) => offered.add(p));
    else if (Object.values(POINTING).some((p) => p.noun === c)) ['この', 'その', 'あの', 'これ'].forEach((p) => offered.add(p));
    else if (c === 'no:of') ['の', 'は'].forEach((p) => offered.add(p));
    else if (c === 'nan:what' || c === 'dare:who') ['なん', 'だれ'].forEach((p) => offered.add(p));
    else if (ENDINGS.has(piece)) ENDINGS.forEach((p) => offered.add(p));
    else offered.add(piece);
  }
  return ORDER.filter((p) => offered.has(p) && used.has(p));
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
  /** A sentence about something pointed at (chapter 2): これは ほんです, この かさは わたしのです, あれは なんですか. */
  thing?: ThingSentence;
  negative: boolean;
}

/** Whose something is (わたしの: "my", "mine"), or what kind (にほんの: "Japanese"). */
export interface Owner {
  kana: string;
  /** Before a noun: "my", "Tanaka-san’s", "Japanese". */
  of: string;
  /** On its own: "mine", "Tanaka-san’s"; none for a kind. */
  mine?: string;
}

export interface Thing {
  kana: string;
  /** "umbrella"; with an article, `a`: "an umbrella". */
  en: string;
  a: string;
  person?: boolean;
}

export interface ThingSentence {
  /** Where it is, as the speaker sees it. */
  at: Where;
  /** The noun after この, その or あの; none: これ, それ, あれ alone. */
  noun?: Thing;
  /** Whether the pointing word is a gap (not in a sentence about a price, where the price is asked). */
  pointGap: boolean;
  /** What it is: a thing, with whose it is or what kind; a role for a person. */
  is?: Thing & { owner?: Owner };
  /** Whose it is, the thing left out: わたしのです. */
  whose?: Owner;
  /** A question word in place of what it is (なん), who (だれ) or whose (だれの, with `is` as the thing). */
  asks?: 'what' | 'who' | 'whose';
  /** For a question to answer: what is known (the thing, the person, the owner). */
  known?: Thing | Owner;
  /** A price: said (with `ending`), or asked (`howMuch`) and known. */
  price?: number;
  howMuch?: boolean;
  ending: Ending;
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

// ---- Chapter 2: things pointed at ----

const thing = (kana: string, en: string): Thing => ({ kana, en, a: `${/^[aeiou]/i.test(en) ? 'an' : 'a'} ${en}` });
/** Things to point at, ask about and price. */
export const THINGS: readonly Thing[] = [
  thing('ほん', 'book'),
  thing('かさ', 'umbrella'),
  thing('かばん', 'bag'),
  thing('とけい', 'watch'),
  thing('じしょ', 'dictionary'),
  thing('さいふ', 'wallet'),
  thing('えんぴつ', 'pencil'),
  thing('くるま', 'car'),
  thing('しんぶん', 'newspaper'),
  thing('ざっし', 'magazine'),
  thing('ぼうし', 'hat'),
  thing('しゃしん', 'photo'),
];
const PERSON_NOUN: Thing = { kana: 'ひと', en: 'person', a: 'a person', person: true };
/** Whose something is. */
const OWNERS: readonly Owner[] = [
  { kana: 'わたし', of: 'my', mine: 'mine' },
  { kana: 'たなかさん', of: 'Tanaka-san’s', mine: 'Tanaka-san’s' },
  { kana: 'ともだち', of: 'my friend’s', mine: 'my friend’s' },
  { kana: 'せんせい', of: 'the teacher’s', mine: 'the teacher’s' },
];
/** What kind something is, and the things it goes with. */
const KINDS: readonly (Owner & { things: readonly string[] })[] = [
  { kana: 'にほん', of: 'Japanese', things: ['くるま', 'とけい', 'かさ', 'かばん'] },
  { kana: 'アメリカ', of: 'American', things: ['くるま', 'とけい'] },
  { kana: 'にほんご', of: 'Japanese', things: ['ほん', 'じしょ', 'しんぶん', 'ざっし'] },
  { kana: 'えいご', of: 'English', things: ['ほん', 'じしょ', 'しんぶん'] },
];
/** Someone pointed at, by name, for だれ. */
const NAMES: readonly Thing[] = [
  { kana: 'やまださん', en: 'Yamada-san', a: 'Yamada-san', person: true },
  { kana: 'すずきさん', en: 'Suzuki-san', a: 'Suzuki-san', person: true },
  { kana: 'さとうさん', en: 'Sato-san', a: 'Sato-san', person: true },
];
/** What someone pointed at is: a role or where they are from. */
const PERSON_IS: readonly Thing[] = [...ROLES, ...NATIONALITIES].map((n) => ({ kana: n.kana, en: n.meaning.replace(/^an? /, ''), a: n.meaning, person: true }));
const PLACES_SEEN: readonly Where[] = ['near', 'you', 'far'];
/** What the one answering says for what the one asking pointed at: これ and それ turn round, あれ stays. */
export const ANSWER_FROM: Record<Where, Where> = { near: 'you', you: 'near', far: 'far' };

/** The pointing word for a place, alone (これ) or before a noun (この). */
export const pointingWord = (at: Where, noun: boolean): string => CONCEPT_INFO[noun ? POINTING[at].noun : POINTING[at].alone].particle;

/** "this umbrella" and " over there": what is pointed at, in English. */
function pointedEnglish(t: ThingSentence): string {
  const head = `${t.at === 'near' ? 'this' : 'that'}${t.noun ? ` ${t.noun.en}` : ''}`;
  return t.at === 'far' ? `${head} over there` : head;
}

/** "That over there isn’t a car.", "Whose umbrella is this?", "This umbrella is ¥800." */
function thingEnglish(t: ThingSentence): string {
  const subject = pointedEnglish(t);
  if (t.asks === 'what') return `What is ${subject}?`;
  if (t.asks === 'who') return `Who is ${subject}?`;
  if (t.asks === 'whose') return `Whose ${t.is!.en} is ${subject}?`;
  if (t.howMuch) return `How much is ${subject}?`;
  const owner = t.is?.owner;
  const pred =
    t.price !== undefined ? formatPrice(t.price) : t.whose ? t.whose.mine! : owner ? (owner.mine ? `${owner.of} ${t.is!.en}` : thing('', `${owner.of} ${t.is!.en}`).a.trim()) : t.is!.a;
  if (t.ending === 'ask') return `Is ${subject} ${pred}?`;
  return `${cap(subject)} ${t.ending === 'not' ? 'isn’t' : 'is'} ${pred}.`;
}

/** The words of a sentence about something pointed at; the pointing word and question words are gaps of their own. */
function thingWords(t: ThingSentence): FrameWord[] {
  const point = POINTING[t.at];
  const words: FrameWord[] = [];
  if (t.noun) {
    words.push(t.pointGap ? { kana: '', answers: [pointingWord(t.at, true)], concept: point.noun } : { kana: pointingWord(t.at, true) });
    words.push({ kana: t.noun.kana, tail: 'は' });
  } else words.push(t.pointGap ? { kana: '', answers: [pointingWord(t.at, false)], concept: point.alone, tail: 'は' } : { kana: pointingWord(t.at, false), tail: 'は' });
  const end = ENDING[t.ending];
  if (t.asks === 'what') words.push({ kana: '', answers: ['なん'], concept: 'nan:what', tail: 'ですか' });
  else if (t.asks === 'who') words.push({ kana: '', answers: ['だれ'], concept: 'dare:who', tail: 'ですか' });
  else if (t.asks === 'whose') words.push({ kana: '', answers: ['だれ'], concept: 'dare:who', tail: 'の' }, { kana: t.is!.kana, tail: 'ですか' });
  else if (t.howMuch) words.push({ kana: 'いくら', tail: 'ですか' });
  else if (t.price !== undefined) words.push({ kana: priceKana(t.price), tail: 'です' });
  else if (t.whose) words.push({ kana: t.whose.kana, answers: ['の'], concept: 'no:of', tail: end.piece });
  else {
    if (t.is!.owner) words.push({ kana: t.is!.owner.kana, answers: ['の'], concept: 'no:of' });
    words.push({ kana: t.is!.kana, answers: [end.piece], concept: end.concept });
  }
  return words;
}

/**
 * The sentence as tiles to build: the pointing word and question word are
 * words, は after the subject and の a tile, the ending last. "Mine"
 * (わたしのです) is one word tile with its ending, since の and です can't
 * both sit on わたし.
 */
export function thingBuildText(t: ThingSentence): Marked {
  const subject = t.noun ? `${pointingWord(t.at, true)} ${t.noun.kana}[は]` : `${pointingWord(t.at, false)}[は]`;
  const end = ENDING[t.ending].piece;
  const rest =
    t.asks === 'what'
      ? 'なん[ですか]'
      : t.asks === 'who'
        ? 'だれ[ですか]'
        : t.asks === 'whose'
          ? `だれ[の] ${t.is!.kana}[ですか]`
          : t.howMuch
            ? 'いくら[ですか]'
            : t.price !== undefined
              ? `${priceKana(t.price)}[です]`
              : t.whose
                ? `${t.whose.kana}の[${end}]`
                : `${t.is!.owner ? `${t.is!.owner.kana}[の] ` : ''}${t.is!.kana}[${end}]`;
  return `${subject} ${rest}`;
}

/** Two word tiles that don't belong in a built sentence about something pointed at: the pointing word for another place, and its other form (この for これ) or another place. */
function thingExtraWords(t: ThingSentence, scope: Scope, rng: Rng): string[] {
  const noun = t.noun !== undefined;
  const [other, third] = shuffle(rng, PLACES_SEEN.filter((w) => w !== t.at));
  const otherForm = noun || scope.concepts.has('kono:near') ? pointingWord(t.at, !noun) : pointingWord(third!, noun);
  const question = t.asks === 'what' ? ['だれ'] : t.asks ? ['なん'] : [];
  return [pointingWord(other!, noun), ...question, otherForm].slice(0, 2);
}

/** The frame's English: "On Sunday I go to the park by bus with a friend." */
export function frameEnglish(frame: Frame): string {
  if (frame.thing) return thingEnglish(frame.thing);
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
  /** What follows it as is: after a gap of its own (`[これ]は`), or after a word (`かさは`). */
  tail?: string;
  /** The particles that are right after it (a です sentence's last word: its ending); none for the verb. */
  answers?: readonly Piece[];
  concept?: Concept;
}

/** The frame's Japanese, word by word in the order Japanese puts them. */
export function frameWords(frame: Frame): FrameWord[] {
  if (frame.thing) return thingWords(frame.thing);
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
    .map((w) => (w.answers ? `${w.kana}[${w.answers.map((p) => p || '-').join('|')}]` : w.kana) + (w.tail ?? ''))
    .join(' ');

/** The marked text with へ as the first answer where it is one: a sentence to build then has a へ tile there, not に. */
export const heFirst = (text: Marked): Marked => text.replace(/\[に\|へ\]/g, '[へ|に]');

/** The frame as it reads: がっこうに いきます. */
export const frameText = (frame: Frame): string =>
  frameWords(frame)
    .map((w) => w.kana + (w.answers?.[0] ?? '') + (w.tail ?? ''))
    .join(' ');

/** What a frame practises: its gaps' concepts, and saying an age where it has one. */
export const frameConcepts = (frame: Frame): Concept[] => [...gapConcepts(frame), ...(aboutAge(frame) ? (['age:say'] as const) : []), ...(frame.thing?.price !== undefined ? (['price:say'] as const) : [])];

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

const THING_PATTERNS: ReadonlySet<PatternId> = new Set(['this', 'whose', 'mine', 'thisOne', 'thatPerson', 'what', 'whoIs', 'whoseIs', 'price', 'howMuch']);

/** An ending for a sentence that says something: mostly です, else what the scope has (じゃないです, a question). */
function sayEnding(scope: Scope, rng: Rng): Ending {
  const r = rng();
  if (scope.concepts.has('desu:not') && r < 0.25) return 'not';
  if (scope.concepts.has('ka:question') && r > 0.8) return 'ask';
  return 'is';
}

/** A sentence about something pointed at, of one of chapter 2's patterns. */
function thingSentence(pattern: PatternId, scope: Scope, rng: Rng, pick: Pick): ThingSentence {
  const at = PLACES_SEEN[Math.floor(rng() * PLACES_SEEN.length)]!;
  const anyThing = () => pick(THINGS, (x) => x.kana);
  const owner = () => pick(OWNERS, (x) => x.kana);
  switch (pattern) {
    case 'this':
      return { at, pointGap: true, is: anyThing(), ending: sayEnding(scope, rng) };
    case 'whose': {
      const t = anyThing();
      const kinds = KINDS.filter((k) => k.things.includes(t.kana));
      const of = kinds.length > 0 && rng() < 0.35 ? kinds[Math.floor(rng() * kinds.length)]! : owner();
      return { at, pointGap: true, is: { ...t, owner: of }, ending: sayEnding(scope, rng) };
    }
    case 'mine':
      return { at, pointGap: true, whose: owner(), ending: sayEnding(scope, rng) };
    case 'thisOne':
      return { at, pointGap: true, noun: anyThing(), whose: owner(), ending: sayEnding(scope, rng) };
    case 'thatPerson':
      return { at, pointGap: true, noun: PERSON_NOUN, is: pick(PERSON_IS, (x) => x.kana), ending: sayEnding(scope, rng) };
    case 'what':
      return { at, pointGap: true, asks: 'what', known: anyThing(), ending: 'ask' };
    case 'whoIs':
      return { at, pointGap: true, noun: PERSON_NOUN, asks: 'who', known: pick(NAMES, (x) => x.kana), ending: 'ask' };
    case 'whoseIs':
      return { at, pointGap: true, asks: 'whose', is: anyThing(), known: owner(), ending: 'ask' };
    case 'price':
      return { at, pointGap: false, noun: anyThing(), price: drawPrice(rng), ending: 'is' };
    default:
      return { at, pointGap: false, noun: anyThing(), howMuch: true, price: drawPrice(rng), ending: 'ask' };
  }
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
  if (THING_PATTERNS.has(pattern)) return { negative: false, thing: thingSentence(pattern, scope, rng, pick) };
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
    default: {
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
/** The same for a sentence about something pointed at: where it is, whose, its ending, the question word, the price. */
const THING_CHANGES: Record<string, Change> = {
  otherPlace: (f) => otherPlace(f, 0),
  otherPlace2: (f) => otherPlace(f, 1),
  negate: (f, s) => {
    const t = f.thing;
    if (!t || t.asks || t.price !== undefined || t.ending === 'ask' || !s.concepts.has('desu:not')) return null;
    return t.ending === 'is'
      ? { frame: { ...f, thing: { ...t, ending: 'not' } }, concept: 'desu:is', reason: 'This one ends in です: it says it is. “Isn’t” would be じゃないです.' }
      : { frame: { ...f, thing: { ...t, ending: 'is' } }, concept: 'desu:not', reason: 'じゃないです is “isn’t”.' };
  },
  ask: (f, s) => {
    const t = f.thing;
    if (!t || t.asks || t.price !== undefined || t.ending !== 'is' || !s.concepts.has('ka:question')) return null;
    return { frame: { ...f, thing: { ...t, ending: 'ask' } }, concept: 'ka:question', reason: 'A question would end in か. This one says it.' };
  },
  tell: (f) => {
    const t = f.thing;
    if (!t || t.asks || t.howMuch || t.ending !== 'ask') return null;
    return { frame: { ...f, thing: { ...t, ending: 'is' } }, concept: 'ka:question', reason: 'This one ends in か: it asks.' };
  },
  otherOwner: (f, _s, pick) => {
    const t = f.thing;
    const of = t?.whose ?? t?.is?.owner;
    if (!t || !of || t.asks) return null;
    const other = pick(
      (of.mine ? OWNERS : KINDS.filter((k) => k.things.includes(t.is!.kana))).filter((o) => o.kana !== of.kana),
      (x) => x.kana,
    );
    if (!other) return null;
    return { frame: { ...f, thing: t.whose ? { ...t, whose: other } : { ...t, is: { ...t.is!, owner: other } } }, reason: `${of.kana}の is “${of.mine ?? of.of}”.` };
  },
  whatToWho: (f) => {
    const t = f.thing;
    if (t?.asks !== 'what' || t.noun) return null;
    return { frame: { ...f, thing: { ...t, asks: 'who' } }, concept: 'nan:what', reason: 'だれ would ask who. なん asks what it is.' };
  },
  whoseToWhat: (f) => {
    const t = f.thing;
    if (t?.asks !== 'whose') return null;
    return { frame: { ...f, thing: { ...t, asks: 'what', is: undefined } }, concept: 'dare:who', reason: 'なん would ask what it is. だれの asks whose.' };
  },
  otherPrice: (f, _s, pick) => otherPrice(f, pick, 0),
  otherPrice2: (f, _s, pick) => otherPrice(f, pick, 1),
  otherThing: (f, _s, pick) => {
    const t = f.thing;
    const what = t?.is && !t.is.person ? t.is : t?.noun && !t.noun.person ? t.noun : undefined;
    if (!t || !what) return null;
    const kinds = t.is?.owner && !t.is.owner.mine ? KINDS.find((k) => k.kana === t.is!.owner!.kana)!.things : null;
    const other = pick(
      THINGS.filter((x) => x.kana !== what.kana && (!kinds || what !== t.is || kinds.includes(x.kana))),
      (x) => x.kana,
    );
    return { frame: { ...f, thing: what === t.is ? { ...t, is: { ...t.is, ...other } } : { ...t, noun: other } }, reason: `${what.kana} is “${what.en}”.` };
  },
};

/** The same sentence pointing at another place: the first change takes the next place round, the second the one after, so they differ. */
function otherPlace(f: Frame, which: 0 | 1): Variant | null {
  const t = f.thing;
  if (!t) return null;
  const at = PLACES_SEEN.filter((w) => w !== t.at)[which]!;
  const noun = t.noun !== undefined;
  const concept = noun ? POINTING[t.at].noun : POINTING[t.at].alone;
  return { frame: { ...f, thing: { ...t, at } }, concept, reason: `${pointingWord(t.at, noun)} is for something ${WHERE_LABEL[t.at]}.` };
}

/** A price easily taken for the frame's, as for ages. */
function otherPrice(f: Frame, pick: Pick, which: 0 | 1): Variant | null {
  const price = f.thing?.price;
  if (price === undefined || f.thing!.howMuch) return null;
  const all = confusablePrices(price);
  if (all.length <= which) return null;
  const among = all.length <= 2 ? [all[which]!] : which === 0 ? all.slice(0, 2) : all.slice(2);
  const other = pick(among, (m) => priceKana(m));
  return { frame: { ...f, thing: { ...f.thing!, price: other } }, concept: 'price:say', reason: `${priceKana(price)} is ${formatPrice(price)}.` };
}

/** Changes of who or what, which are about words rather than grammar: tried last. */
const LAST = new Set(['negate', 'otherNoun', 'otherWho', 'otherThing']);

/** The changes that are about the point's own grammar come first. */
const RELEVANT: Record<CoursePointId, readonly string[]> = {
  'intro-wa-desu': ['otherWho', 'otherNoun'],
  'intro-ja-nai': ['negate'],
  'intro-ka': ['tell', 'ask'],
  'intro-mo': ['also'],
  'intro-numbers': ['otherAge', 'otherAge2', 'tellAge', 'askAge'],
  'things-kore': ['otherPlace', 'otherPlace2'],
  'things-no': ['otherOwner'],
  'things-kono': ['otherPlace', 'otherPlace2'],
  'things-nan-dare': ['whatToWho', 'whoseToWhat', 'otherPlace'],
  'things-ikura': ['otherPrice', 'otherPrice2'],
  'go-ni-he': ['toToAt'],
  'go-ni-de': ['toToAt', 'rideToBy'],
  'go-de-means': ['byToRide'],
  'go-to-with': ['withToWho', 'withToAlso'],
};

/** Up to two wrong meanings for a frame, each with one thing changed; fewer when the frame allows fewer. */
export function variantsOf(frame: Frame, point: CoursePointId, rng: Rng, familiar: ReadonlySet<string> = new Set()): Variant[] {
  const scope = scopeOf(point);
  const pick = picker(rng, familiar);
  const table = frame.thing ? THING_CHANGES : frame.be ? BE_CHANGES : CHANGES;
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
  'ko:near': ['それ', 'あれ', 'この'],
  'so:yours': ['これ', 'あれ', 'その'],
  'a:far': ['それ', 'これ', 'あの'],
  'kono:near': ['その', 'あの', 'これ'],
  'sono:yours': ['この', 'あの', 'それ'],
  'ano:far': ['その', 'この', 'あれ'],
  'nan:what': ['だれ'],
  'dare:who': ['なん'],
  'price:say': [],
};

/** Two particle tiles that don't belong: ones easily confused with the sentence's own, else others in scope. */
export function extraParticles(frame: Frame, scope: Scope, rng: Rng): Piece[] {
  if (frame.thing) {
    // The build's own pieces (は, の, the ending); extras are the endings and particles easily put in their place.
    const ownPieces = new Set(gapsOf(thingBuildText(frame.thing)).flatMap((g) => g.answers ?? []));
    const used = new Set<Piece>([...scope.concepts].map((c) => CONCEPT_INFO[c].particle));
    const likely = shuffle(rng, ['も', 'の', 'は', ...ENDINGS]).filter((p) => used.has(p) && !ownPieces.has(p));
    // One at most: the other extra is a word (another pointing word), which is what these sentences are about.
    return likely.slice(0, 1);
  }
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
function extraWordsFor(frame: Frame, extras: number, scope: Scope, rng: Rng): string[] {
  if (frame.thing) return thingExtraWords(frame.thing, scope, rng).slice(0, 2 - extras);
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

/** What is known in a question to answer, in English: "it’s a dictionary", "it’s Yamada-san", "it’s yours". */
function knownEnglish(t: ThingSentence): string {
  if (t.howMuch) return `it’s ${formatPrice(t.price!)}`;
  const k = t.known!;
  if (t.asks === 'whose') {
    const o = k as Owner;
    return o.kana === 'わたし' ? 'it’s yours' : `it’s ${o.mine}`;
  }
  return t.asks === 'who' ? `it’s ${(k as Thing).en}` : `it’s ${(k as Thing).a}`;
}

/**
 * Asked about something, and knowing the answer: the answer in the question
 * word's place, pointing from where you are (これ and それ turn round), among
 * the pointing word left as the one asking said it, a question asked back,
 * and for whose, the owner without の. For a price, the price among its
 * regular form and a price easily taken for it.
 */
function thingAnswerQuestion(frame: Frame & { thing: ThingSentence }, rng: Rng): Extract<CourseQuestion, { kind: 'answer' }> {
  const t = frame.thing;
  const context = `You know ${knownEnglish(t)}.`;
  if (t.howMuch) {
    const n = t.price!;
    const regular = regularPriceWhy(n);
    const wrong = [
      ...(regular ? [{ text: `${regularPrice(n)}[です]`, right: false, why: regular }] : []),
      ...shuffle(rng, confusablePrices(n)).map((m) => ({ text: `${priceKana(m)}[です]`, right: false, why: `${priceKana(m)} is ${formatPrice(m)}.` })),
    ].slice(0, 2);
    return { kind: 'answer', frame, context, ja: frameMarked(frame), options: shuffle(rng, [{ text: `${priceKana(n)}[です]`, right: true }, ...wrong]) };
  }
  const noun = t.noun !== undefined;
  const to = ANSWER_FROM[t.at];
  const subject = (at: Where) => (noun ? `${pointingWord(at, true)} ${t.noun!.kana}[は]` : `${pointingWord(at, false)}[は]`);
  const k = t.known!;
  const rest = t.asks === 'whose' ? `${k.kana}[の] ${t.is!.kana}` : k.kana;
  const asked = pointingWord(t.at, noun);
  const said = pointingWord(to, noun);
  const unturned =
    t.at === 'far'
      ? { text: `${subject('near')} ${rest}[です]`, why: `${pointingWord('near', noun)} is for something near you. It is over there, away from you both: ${said}.` }
      : { text: `${subject(t.at)} ${rest}[です]`, why: `They said ${asked}: it is ${WHERE_LABEL[t.at]}, the one asking. From where you are, it is ${said}.` };
  const third =
    t.asks === 'whose'
      ? { text: `${subject(to)} ${k.kana}[です]`, why: `${k.kana} alone is the person. Whose it is takes の: ${k.kana}の.` }
      : { text: `${subject(to)} ${rest}[ですか]`, why: 'ですか would ask back. The answer says it: です.' };
  return {
    kind: 'answer',
    frame,
    context,
    ja: frameMarked(frame),
    options: shuffle(rng, [{ text: `${subject(to)} ${rest}[です]`, right: true }, { ...unturned, right: false }, { ...third, right: false }]),
  };
}

/** A sentence with the word pointing at something to type (or, for a price, the price). */
function thingTypeQuestion(frame: Frame & { thing: ThingSentence }, en: string): Extract<CourseQuestion, { kind: 'type' }> {
  const t = frame.thing;
  if (t.price !== undefined && !t.howMuch) {
    const n = t.price;
    const why: Record<string, string> = Object.fromEntries([
      ...confusablePrices(n).map((m) => [priceKana(m), `${priceKana(m)} is ${formatPrice(m)}.`]),
      ...unchangedPrices(n).map((u) => [u.kana, u.why]),
    ]);
    return { kind: 'type', frame, shown: `${pointingWord(t.at, true)} ${t.noun!.kana}[は] ＿[です]`, en, answer: priceKana(n), why };
  }
  const words = frameWords(frame);
  const noun = t.noun !== undefined;
  const answer = pointingWord(t.at, noun);
  const shown = words.map((w, i) => (i === 0 ? `＿${w.tail ?? ''}` : `${w.kana}${w.answers ? `[${w.answers[0]}]` : ''}${w.tail ?? ''}`)).join(' ');
  const others = ['これ', 'それ', 'あれ', 'この', 'その', 'あの'].filter((p) => p !== answer);
  const why = Object.fromEntries(others.map((p) => [p, demonstrativeWhy(p, answer) ?? '']));
  return { kind: 'type', frame, shown, en, answer, why };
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

/** What a point's sentences ask that counts towards its weight: what it adds, and what chapters 3 and 4 teach where its patterns ask it. */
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
  if (kind === 'answer') return ['ask', 'howOld', 'what', 'whoIs', 'whoseIs', 'howMuch'].includes(pattern);
  // Typed: a です sentence's ending, the word pointing at something, a price.
  if (kind === 'type') return be || ['this', 'thisOne', 'thatPerson', 'price'].includes(pattern);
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
    if (frame.thing && kind === 'answer') return thingAnswerQuestion({ ...frame, thing: frame.thing }, rng);
    if (frame.thing && kind === 'type') return thingTypeQuestion({ ...frame, thing: frame.thing }, en);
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
      const built = frame.thing ? thingBuildText(frame.thing) : rng() < COURSE_PRACTICE.heTileChance ? heFirst(ja) : ja;
      return { kind, frame, ja: built, en, extras, extraWords: extraWordsFor(frame, extras.length, scope, rng) };
    }
    if (kind === 'meaning') {
      const variants = variantsOf(frame, point, rng, familiar);
      return { kind, frame, text: frameText(frame), options: shuffle(rng, [{ en, variant: null }, ...variants.map((v) => ({ en: frameEnglish(v.frame), variant: v }))]) };
    }
    return { kind: 'fill', frame, ja, en, choices: scopeParticles(scope, frame) };
  });
}

/**
 * What a typed or answered question is about, for weak spots: a price, the
 * pointing word typed or turned round in the answer, else the sentence's
 * ending or age (its last concept).
 */
export function askedConcept(q: CourseQuestion): Concept {
  const t = q.frame.thing;
  if (t && (q.kind === 'type' || q.kind === 'answer')) {
    if (t.price !== undefined) return 'price:say';
    const at = q.kind === 'answer' ? ANSWER_FROM[t.at] : t.at;
    return t.noun ? POINTING[at].noun : POINTING[at].alone;
  }
  return frameConcepts(q.frame).at(-1)!;
}

/**
 * Where the thing a question points at is, as the learner sees it, for the
 * drawing: where the sentence says, or for a question to answer, where it is
 * for the one answering (the one asking said これ: it is near them, so near
 * "you"). None for what it means, where the drawing would give the answer away.
 */
export function shownWhere(q: CourseQuestion): { at: Where; person: boolean } | null {
  const t = q.frame.thing;
  if (!t || q.kind === 'meaning' || t.howMuch) return null;
  return { at: q.kind === 'answer' ? ANSWER_FROM[t.at] : t.at, person: t.noun?.person ?? false };
}

/** What tells two questions apart: the sentence, and for one asking an age, the age known. */
export const frameKey = (frame: Frame): string => `${frameText(frame)}${frame.be?.known ?? ''}${frame.thing?.known?.kana ?? ''}${frame.thing?.howMuch ? frame.thing.price : ''}`;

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
  'no:of': {
    は: 'は would make it what the sentence is about. Whose it is, or what kind, takes の.',
    '': 'Two nouns are joined by の: whose, or what kind.',
  },
  'wa:topic': { も: 'も would mean “too”. Here it just names who it is about: は.' },
  'desu:is': {
    じゃないです: 'じゃないです would be “isn’t”. The English says it is: です.',
    ですか: 'ですか would ask. The English says it: です.',
  },
  'desu:not': {
    です: 'です would say it is. “Isn’t” is じゃないです.',
    ですか: 'ですか would ask. “Isn’t” is じゃないです.',
  },
  'ka:question': {
    です: 'です says it. The English asks: ですか.',
    じゃないです: 'じゃないです says it isn’t. The English asks: ですか.',
  },
};

/** Why a particle is wrong where a concept's goes: a line written for the pair, else what the particle does and what this gap needs. */
export function whyNot(concept: Concept, picked: Piece): string {
  const written = WHY_NOT[concept]?.[picked] ?? demonstrativeWhy(picked, CONCEPT_INFO[concept].particle);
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

// An interactive lesson: a grammar point taught step by step, like a textbook
// page with a tutor beside it. Short explanations, examples and comparisons
// alternate with questions that ask more of the learner as the lesson goes on
// (guided, then with hints on request, then on their own). Lessons are written
// by hand (data/chapter1.ts, data/chapter5.ts); this file is their shape and
// how answers are judged. Nothing here is scheduled or logged: the practice round after the
// lesson is (engine/coursePractice.ts).
import { normalizeRomajiAnswer, squash } from './pieces.ts';
import { CONTRAST, type Particle } from './particles.ts';
import { toRomaji } from './romaji.ts';

/**
 * Japanese text with its particles marked, as lessons write it: words apart
 * by spaces, a particle in `[ ]` after its word. In an example the brackets
 * only colour the particle; in a question they are gaps, with every particle
 * that is right (`[に|へ]`) and `[-]` for a word that takes none.
 * A sentence's ending is marked the same way (`せんせい[じゃないです]`), so
 * です, じゃないです and ですか are gaps and tiles like particles.
 */
export type Marked = string;

/**
 * What goes in a gap or on a small tile: a particle ('' for none), an ending
 * such as です, or a word that stands in a gap of its own (これ, この, なん):
 * `[これ|それ]は`, a gap with nothing before it, whatever follows it shown as is.
 */
export type Piece = string;

/** Where something pointed at is, as the learner sees it: near me, near you (the one I'm talking to), or over there. */
export type Where = 'near' | 'you' | 'far';

/** How much help a question gives: a hint shown from the start, hints on request, or none offered. */
export type Support = 'guided' | 'hint' | 'own';

interface Asked {
  /** Where the thing (or person) the sentence points at is, drawn above the question; `person` draws a person. */
  where?: { at: Where; person?: boolean };
  support: Support;
  /** What to do, above the question. */
  ask: string;
  /** Shown one at a time, on request (the first at once when guided). */
  hints: readonly string[];
  /** Shown once it is answered right (or shown): why this is the answer. */
  explain: string;
}

/** One option of a choice, with why it is wrong (or, for a second right one, a note). */
export interface ChoiceOption {
  text: string;
  why?: string;
}

export type LessonQuestion =
  | (Asked & {
      kind: 'choose';
      /** A sentence to look at, Japanese (marked) or English. */
      shown?: Marked;
      /** Its English, under it. */
      en?: string;
      options: readonly ChoiceOption[];
      answer: number;
    })
  | (Asked & {
      kind: 'gaps';
      ja: Marked;
      en: string;
      /** The particles (and endings) offered, in the order shown; '' is "no particle". */
      choices: readonly Piece[];
      /** Why a particle is wrong in a gap, by gap and particle; a general line is used where none is written. */
      why?: readonly Partial<Record<Piece, string>>[];
    })
  | (Asked & {
      kind: 'build';
      en: string;
      /** The sentence to build: its words become tiles, and its particles. */
      ja: Marked;
      /** Particle tiles that don't belong. */
      extras: readonly Piece[];
      /** Word tiles that don't belong. */
      extraWords?: readonly string[];
      /** Why a particle is wrong after a word, by word and particle. */
      why?: Readonly<Record<string, Partial<Record<Piece, string>>>>;
    })
  | (Asked & {
      kind: 'type';
      /** What is shown: Japanese (marked) with ＿ where the typed part goes, or a number or English to say. */
      shown: Marked;
      en?: string;
      /** The answer in kana; romaji and the forms that mean the same are taken too (`typedForms`). */
      answer: string;
      /** Why a typed answer is wrong, by its kana. */
      why?: Readonly<Record<string, string>>;
    });

export type LessonBeat =
  | { kind: 'say'; text: string }
  | { kind: 'example'; ja: Marked; en: string; note?: string; where?: { at: Where; person?: boolean } }
  | { kind: 'compare'; intro?: string; rows: readonly { ja: Marked; en: string; note?: string }[] }
  | { kind: 'words'; intro?: string; items: readonly { ja: string; en: string }[] }
  | LessonQuestion;

export interface Lesson {
  beats: readonly LessonBeat[];
  /** What to take away, on the lesson's last page. */
  recap: readonly string[];
}

export const isQuestion = (beat: LessonBeat): beat is LessonQuestion => beat.kind === 'choose' || beat.kind === 'gaps' || beat.kind === 'build' || beat.kind === 'type';

/**
 * The lesson's screens, as the indices of their beats: one teaching moment a
 * screen, which replaces the one before. A question has a screen of its own;
 * an explanation (or a list of words) starts a screen, and the examples and
 * comparisons after it join it, so an explanation and its example are read
 * together.
 */
export function lessonScreens(beats: readonly LessonBeat[]): number[][] {
  const screens: number[][] = [];
  beats.forEach((beat, i) => {
    const current = screens.at(-1);
    const joins = (beat.kind === 'example' || beat.kind === 'compare') && current !== undefined && !isQuestion(beats[current[0]!]!);
    if (joins) current.push(i);
    else screens.push([i]);
  });
  return screens;
}

// ---- Marked text ----

export interface MarkedWord {
  kana: string;
  /** The particles that are right after it; undefined where the text marks none. */
  answers?: readonly Piece[];
  /** What follows its gap as is: punctuation (`たなか[です]。`), or after a word's own gap, the rest (`[これ]は`, `[なん]ですか`). */
  tail?: string;
}

/** A marked text as words, each with its particles. */
export function parseMarked(text: Marked): MarkedWord[] {
  return text
    .trim()
    .split(/\s+/)
    .map((part) => {
      const m = /^([^[\]]*)\[([^\]]*)\]([^[\]]*)$/.exec(part);
      if (!m) return { kana: part };
      const answers = m[2]!.split('|').map((p) => (p === '-' ? '' : p));
      return m[3] ? { kana: m[1]!, answers, tail: m[3] } : { kana: m[1]!, answers };
    });
}

/** The text as it reads when solved: each word with its first particle. */
export const solvedText = (text: Marked): string =>
  parseMarked(text)
    .map((w) => w.kana + (w.answers?.[0] ?? '') + (w.tail ?? ''))
    .join(' ');

/** The gaps of a marked text, in order. */
export const gapsOf = (text: Marked): MarkedWord[] => parseMarked(text).filter((w) => w.answers !== undefined);

// ---- Answers ----

/** Which gaps are right. */
export function gradeGaps(text: Marked, picks: readonly Piece[]): boolean[] {
  return gapsOf(text).map((gap, i) => picks[i] !== undefined && gap.answers!.includes(picks[i]!));
}

export interface BuildTile {
  id: number;
  text: string;
  kind: 'word' | 'particle';
}

/** The tiles of a sentence to build: its words and particles, and the extra particles and words, in the order given (the screen shuffles them). */
export function buildTiles(text: Marked, extras: readonly Piece[], extraWords: readonly string[] = []): BuildTile[] {
  const tiles: Omit<BuildTile, 'id'>[] = [];
  for (const word of parseMarked(text)) {
    tiles.push({ text: word.kana, kind: 'word' });
    const particle = word.answers?.[0];
    if (particle) tiles.push({ text: particle, kind: 'particle' });
  }
  for (const p of extras) tiles.push({ text: p, kind: 'particle' });
  for (const w of extraWords) tiles.push({ text: w, kind: 'word' });
  return tiles.map((t, id) => ({ ...t, id }));
}

/**
 * Whether a sentence put together from tiles can be checked: as many words
 * placed as the sentence has. Extra word tiles stay out of a right answer, so
 * they are never required; and counting, rather than naming the words
 * missing, doesn't give away which tiles are the extras.
 */
export function buildReady(text: Marked, built: readonly Pick<BuildTile, 'kind'>[]): boolean {
  return built.filter((t) => t.kind === 'word').length >= parseMarked(text).length;
}

export interface BuiltPhrase {
  word: string;
  /** The particle put after it ('' for none; more than one are joined). */
  got: string;
  expected: readonly Piece[];
  correct: boolean;
  /** A word that isn't in the sentence at all (an extra tile). */
  extra?: boolean;
}

export interface BuildGrade {
  correct: boolean;
  /** Every word of the sentence, in the order built, with its particle. */
  phrases: BuiltPhrase[];
  /** The last word isn't the verb (or a particle follows it); in a sentence that ends in です, what comes before it. */
  verbNotLast: boolean;
  /** A particle was put before any word. */
  leadingParticle: boolean;
  /** Words that belong right before the next one (わたしの ほん, この かさ) but were put elsewhere. */
  loose: { word: string; next: string }[];
}

/**
 * A built sentence, as the tiles' texts in order. Word order before the verb
 * is free in Japanese, so only this counts: each word has its particle, and
 * the verb (the text's last word) comes last. A sentence that ends in です
 * (its last word marked with an ending) ends with that word and its ending.
 */
export function gradeBuild(text: Marked, built: readonly { text: string; kind: 'word' | 'particle' }[]): BuildGrade {
  const words = parseMarked(text);
  const verb = words.at(-1)!.kana;
  const phrases: { word: string; particles: string[] }[] = [];
  let leadingParticle = false;
  for (const tile of built) {
    if (tile.kind === 'word') phrases.push({ word: tile.text, particles: [] });
    else if (phrases.length === 0) leadingParticle = true;
    else phrases.at(-1)!.particles.push(tile.text);
  }
  const graded = phrases.map(({ word, particles }): BuiltPhrase => {
    const own = words.find((w) => w.kana === word);
    const expected = own?.answers ?? [''];
    const got = particles.join('');
    if (!own) return { word, got, expected, correct: false, extra: true };
    return { word, got, expected, correct: expected.includes(got) };
  });
  const last = phrases.at(-1);
  const verbNotLast = !last || last.word !== verb || (words.at(-1)!.answers === undefined && last.particles.length > 0);
  const allWords = words.every((w) => phrases.some((p) => p.word === w.kana));
  // A word with の, and この, その, あの, belongs right before the word after it in the text: わたしの ほん, この かさ.
  const loose = words.flatMap((w, i) => {
    const next = words[i + 1];
    if (!next || !(w.answers?.includes('の') || NOUN_DEMONSTRATIVES.has(w.kana))) return [];
    const at = phrases.findIndex((p) => p.word === w.kana);
    return at >= 0 && phrases[at + 1]?.word !== next.kana ? [{ word: w.kana, next: next.kana }] : [];
  });
  return { correct: allWords && !leadingParticle && !verbNotLast && loose.length === 0 && graded.every((p) => p.correct), phrases: graded, verbNotLast, leadingParticle, loose };
}

/**
 * A note for an answer that is right but not the usual one: no particle where
 * one may be left out (after a day of the week). へ for に needs none: the
 * lessons teach both.
 */
export function alsoRight(word: string, picked: Piece, answers: readonly Piece[]): string | null {
  if (picked !== '' || answers[0] === '' || !answers.includes('')) return null;
  return `${word} without ${answers[0]} is right too; with it is the usual way.`;
}

// ---- Why it is wrong, where a lesson doesn't say ----

/** これ, それ, あれ (on their own) and この, その, あの (before a noun), by where the thing is. */
const DEMONSTRATIVES: Readonly<Record<string, { at: Where; noun: boolean }>> = {
  これ: { at: 'near', noun: false },
  それ: { at: 'you', noun: false },
  あれ: { at: 'far', noun: false },
  この: { at: 'near', noun: true },
  その: { at: 'you', noun: true },
  あの: { at: 'far', noun: true },
};
export const NOUN_DEMONSTRATIVES: ReadonlySet<string> = new Set(['この', 'その', 'あの', 'どの']);
export const WHERE_LABEL: Record<Where, string> = { near: 'near me', you: 'near you', far: 'over there, away from us both' };
const QUESTION_WORDS: Readonly<Record<string, string>> = { なん: 'なん asks what a thing is', だれ: 'だれ asks who someone is' };

/**
 * Why one pointing word (or question word) is wrong where another goes: これ
 * for この (or the other way round), a place mixed up, なん for だれ. Null for
 * words that aren't such pairs.
 */
export function demonstrativeWhy(picked: string, right: string): string | null {
  const p = DEMONSTRATIVES[picked];
  const r = DEMONSTRATIVES[right];
  if (p && r) {
    if (p.at === r.at) return r.noun ? `${picked} stands on its own. Before a noun it is ${right}: ${right} ほん.` : `${picked} needs a noun after it (${picked} ほん). On its own it is ${right}.`;
    return `${picked} is for something ${WHERE_LABEL[p.at]}. This one is ${WHERE_LABEL[r.at]}: ${right}.`;
  }
  if (QUESTION_WORDS[picked] && QUESTION_WORDS[right]) return `${QUESTION_WORDS[picked]}. Here it is ${right}: ${QUESTION_WORDS[right]}.`;
  return null;
}

/** Why a word tile that isn't in the sentence is wrong: the pointing word or question word it was taken for, else that it doesn't belong. */
export function extraWordWhy(text: Marked, word: string): string {
  for (const w of parseMarked(text)) {
    const why = demonstrativeWhy(word, w.kana) ?? (w.kana === '' ? demonstrativeWhy(word, w.answers?.[0] ?? '') : null);
    if (why) return why;
  }
  return `${word} isn’t in this sentence.`;
}

/** A line for a wrong particle in a gap whose right ones are `answers`: what the particle does, and what goes here. */
export function generalWhy(picked: string, answers: readonly Piece[]): string {
  const right = answers[0] === '' ? 'no particle' : answers[0]!;
  const pointing = demonstrativeWhy(picked, right);
  if (pointing) return pointing;
  if (DEMONSTRATIVES[right] || QUESTION_WORDS[right]) return `Here it is ${right}.`;
  const ending = ENDING_WHY[answers[0]!];
  if (ending) return ENDING_WHY[picked] ? `${ENDING_WHY[picked]} ${ending}` : ending;
  if (picked === '') return `This word needs a particle here: ${right}.`;
  if (ENDING_WHY[picked]) return `${ENDING_WHY[picked]} Here it is ${right}.`;
  if (picked.length > 1) return `One particle after a word, here ${right}.`;
  const job = CONTRAST[picked as Particle]?.job;
  if (answers[0] === '') return `This word takes no particle.`;
  return job ? `${picked} ${job}. Here it is ${right}.` : `Here it is ${right}.`;
}

/** What the endings say, for a wrong ending in a gap or after a word. */
const ENDING_WHY: Readonly<Record<string, string>> = {
  です: 'です says what someone is.',
  じゃないです: 'じゃないです says what someone isn’t.',
  ですか: 'ですか asks.',
};

// ---- Typed answers ----

/**
 * The other polite negatives, which mean the same as the forms the lessons
 * teach: じゃありません for じゃないです, では for じゃ, くありません for
 * くないです, and their pasts. Each with its romaji, since the は of では is
 * the particle (dewa).
 */
const ALSO_RIGHT: readonly [string, readonly (readonly [string, string])[]][] = [
  ['じゃなかったです', [['じゃありませんでした', 'ja arimasen deshita'], ['ではなかったです', 'dewa nakatta desu'], ['ではありませんでした', 'dewa arimasen deshita']]],
  ['じゃないです', [['じゃありません', 'ja arimasen'], ['ではないです', 'dewa nai desu'], ['ではありません', 'dewa arimasen']]],
  ['くなかったです', [['くありませんでした', 'ku arimasen deshita']]],
  ['くないです', [['くありません', 'ku arimasen']]],
  // Twenty years old: はたち, or more formally the number and さい.
  ['はたち', [['にじゅっさい', 'nijussai']]],
];

/** Every form a typed answer takes, in kana and romaji: its own first, then the forms that mean the same. */
export function typedForms(answer: string): { kana: string; romaji: string }[] {
  const own = { kana: answer, romaji: toRomaji(answer) };
  const rule = ALSO_RIGHT.find(([ending]) => answer.endsWith(ending));
  if (!rule) return [own];
  const stem = answer.slice(0, -rule[0].length);
  return [own, ...rule[1].map(([kana, romaji]) => ({ kana: stem + kana, romaji: toRomaji(stem) + romaji }))];
}

/** Whether what was typed (romaji or kana; case, spacing and punctuation free) is `kana`. */
export function typedIs(typed: string, kana: string, romaji = toRomaji(kana)): boolean {
  const given = squash(normalizeRomajiAnswer(typed));
  return given === squash(romaji) || given === squash(kana);
}

/** Which of an answer's forms was typed, or null. */
export const matchTypedForm = (answer: string, typed: string): string | null => typedForms(answer).find((f) => typedIs(typed, f.kana, f.romaji))?.kana ?? null;

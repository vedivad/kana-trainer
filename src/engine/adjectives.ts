// Adjective forms: now and past, yes and no, in the polite style. There are
// two kinds. い-adjectives change their own ending (たかい, たかくない,
// たかかった, たかくなかった) and です is only added; な-adjectives never change
// and です does (ひまです, ひまじゃないです, ひまでした, ひまじゃなかったです).
// いい is built on よ. As with verbs, two things are practised: making the
// form, and knowing which one a sentence needs from its cue words.
import { type TimeAttemptLike, weakSpots } from './clock.ts';
import { ADJECTIVES } from './config.ts';
import { normalizeRomajiAnswer, pickWeightedRound, squash } from './pieces.ts';
import type { Rng } from './rng.ts';
import { toRomaji } from './romaji.ts';
import { type Adjective, ADJECTIVE_LIST } from '../data/adjectives.ts';

export type { Adjective };
export type AdjectiveKind = Adjective['kind'];

export type AdjectiveForm = 'now' | 'negative' | 'past' | 'pastNegative';
export const ADJECTIVE_FORMS: readonly AdjectiveForm[] = ['now', 'negative', 'past', 'pastNegative'];

export const FORM_INFO: Record<AdjectiveForm, { past: boolean; negative: boolean; label: string }> = {
  now: { past: false, negative: false, label: 'now' },
  negative: { past: false, negative: true, label: 'now, negative' },
  past: { past: true, negative: false, label: 'past' },
  pastNegative: { past: true, negative: true, label: 'past, negative' },
};

/** What replaces an い-adjective's い; です follows unchanged. */
export const I_ENDINGS: Record<AdjectiveForm, string> = { now: 'い', negative: 'くない', past: 'かった', pastNegative: 'くなかった' };
/** What follows a な-adjective, which itself stays as it is. */
export const NA_ENDINGS: Record<AdjectiveForm, string> = { now: 'です', negative: 'じゃないです', past: 'でした', pastNegative: 'じゃなかったです' };
const NA_ROMAJI: Record<AdjectiveForm, string> = { now: 'desu', negative: 'janai desu', past: 'deshita', pastNegative: 'janakatta desu' };

export const ADJECTIVES_ALL: readonly Adjective[] = ADJECTIVE_LIST.map((a) => ({ ...a, id: toRomaji(a.kana) }));
const BY_ID = new Map(ADJECTIVES_ALL.map((a) => [a.id, a]));
export const adjectiveById = (id: string) => BY_ID.get(id);

export interface AdjectivePiece {
  form: AdjectiveForm;
  /** The whole form: たかくないです. */
  kana: string;
  /** With a space before です, as the course writes it: takakunai desu. */
  romaji: string;
  /** The form in three parts: what stays, what the form changes, and です where it only follows. */
  head: string;
  change: string;
  tail: string;
  /** As it is written: 高くないです. */
  written: string;
  /** English: "wasn't expensive". */
  meaning: string;
}

/** An adjective in one of its forms. */
export function conjugate(adjective: Adjective, form: AdjectiveForm): AdjectivePiece {
  const { past, negative } = FORM_INFO[form];
  const meaning = `${past ? (negative ? 'wasn’t' : 'was') : negative ? 'isn’t' : 'is'} ${adjective.meaning}`;
  const { kana, written } = adjective;
  if (adjective.kind === 'na') {
    const romaji = `${toRomaji(kana)} ${NA_ROMAJI[form]}`;
    return { form, kana: `${kana}${NA_ENDINGS[form]}`, romaji, head: kana, change: NA_ENDINGS[form], tail: '', written: `${written}${NA_ENDINGS[form]}`, meaning };
  }
  // いい keeps its い only in the plain form; elsewhere it is よ + the ending.
  const yo = adjective.irregular && form !== 'now';
  const head = kana.slice(0, yo ? -2 : -1);
  const change = `${yo ? 'よ' : ''}${I_ENDINGS[form]}`;
  const romaji = `${toRomaji(`${head}${change}`)} desu`;
  return {
    form,
    kana: `${head}${change}です`,
    romaji,
    head,
    change,
    tail: 'です',
    written: `${written.slice(0, yo ? -2 : -1)}${change}です`,
    meaning,
  };
}

// ---- Levels ----

export type AdjectiveLevel = 'iNow' | 'iPast' | 'na' | 'mixed';
export const ADJECTIVE_LEVELS: readonly AdjectiveLevel[] = ['iNow', 'iPast', 'na', 'mixed'];
export const LEVEL_SCOPE: Record<AdjectiveLevel, { kinds: readonly AdjectiveKind[]; forms: readonly AdjectiveForm[] }> = {
  iNow: { kinds: ['i'], forms: ['now', 'negative'] },
  iPast: { kinds: ['i'], forms: ['past', 'pastNegative'] },
  na: { kinds: ['na'], forms: ADJECTIVE_FORMS },
  mixed: { kinds: ['i', 'na'], forms: ADJECTIVE_FORMS },
};

// ---- Cue words ----

export interface Cue {
  /** What weak spots are counted by: "cue:kinou". */
  key: string;
  kana: string;
  meaning: string;
}

const cue = (kana: string, meaning: string): Cue => ({ key: `cue:${toRomaji(kana)}`, kana, meaning });

/** Time words that leave the adjective as it is now, and those that need the past. */
export const TIME_CUES: Record<'now' | 'past', readonly Cue[]> = {
  now: [cue('きょう', 'today'), cue('いま', 'now')],
  past: [cue('きのう', 'yesterday'), cue('せんしゅう', 'last week'), cue('きょねん', 'last year'), cue('むかし', 'long ago')],
};
/** Words that only go with a negative, and words that only go with a positive. */
export const DEGREE_CUES: Record<'negative' | 'positive', readonly Cue[]> = {
  negative: [cue('あまり', 'not very'), cue('ぜんぜん', 'not at all')],
  positive: [cue('とても', 'very'), cue('すごく', 'really')],
};

export type AdjectiveMode = 'change' | 'sentence';

export interface AdjectiveQuestion {
  mode: AdjectiveMode;
  adjective: Adjective;
  /** The form asked for. */
  target: AdjectiveForm;
  /** 'change': the form shown, to be changed into the target. */
  from: AdjectiveForm | null;
  /** 'sentence': the cue words; the time word comes first, the degree word right before the adjective. */
  time: Cue | null;
  degree: Cue | null;
}

const formKey = (adjective: Adjective, form: AdjectiveForm) => `form:${adjective.kind}:${form}`;
/** Counts against いい and かっこいい in the forms built on よ. */
export const IRREGULAR_KEY = 'irregular';
const irregularIn = (adjective: Adjective, form: AdjectiveForm) => adjective.irregular && form !== 'now';

/** The keys an attempt is counted by: the kind's form, よ where it applies, and in a sentence its cue words. */
export function questionKeys(q: AdjectiveQuestion): string[] {
  return [formKey(q.adjective, q.target), ...(irregularIn(q.adjective, q.target) ? [IRREGULAR_KEY] : []), ...(q.time ? [q.time.key] : []), ...(q.degree ? [q.degree.key] : [])];
}

// ---- Rounds ----

export interface AdjectiveRoundInput {
  level: AdjectiveLevel;
  attempts: readonly TimeAttemptLike[];
  rng: Rng;
  size?: number;
}

function pickWeighted<T extends { key: string }>(items: readonly T[], weak: Map<string, number>, rng: Rng): T {
  const weights = items.map((x) => 1 + ADJECTIVES.missBonus * (weak.get(x.key) ?? 0));
  let r = rng() * weights.reduce((a, b) => a + b, 0);
  let i = 0;
  while (i < items.length - 1 && (r -= weights[i]!) >= 0) i++;
  return items[i]!;
}

/**
 * A round for a level: adjectives and target forms without repeats, weighted
 * towards forms missed lately; about half as sentences, whose cue words are
 * weighted the same way.
 */
export function pickAdjectiveRound({ level, attempts, rng, size = ADJECTIVES.roundSize }: AdjectiveRoundInput): AdjectiveQuestion[] {
  const weak = weakSpots(attempts);
  const { kinds, forms } = LEVEL_SCOPE[level];
  const all = ADJECTIVES_ALL.filter((a) => kinds.includes(a.kind)).flatMap((adjective) =>
    forms.map((target) => ({
      item: { adjective, target },
      weight: 1 + ADJECTIVES.missBonus * ((weak.get(formKey(adjective, target)) ?? 0) + (irregularIn(adjective, target) ? (weak.get(IRREGULAR_KEY) ?? 0) : 0)),
    })),
  );
  return pickWeightedRound(all, size, rng, (x) => `${x.adjective.id}:${x.target}`).map(({ adjective, target }): AdjectiveQuestion => {
    if (rng() >= ADJECTIVES.sentenceShare) {
      // The plain form is the one shown, unless it is the one asked for.
      const others = forms.filter((f) => f !== target);
      const from = target === 'now' ? others[Math.floor(rng() * others.length)]! : 'now';
      return { mode: 'change', adjective, target, from, time: null, degree: null };
    }
    const { past, negative } = FORM_INFO[target];
    // The past needs its time word and the negative its degree word; the others are optional.
    const time = past ? pickWeighted(TIME_CUES.past, weak, rng) : rng() < ADJECTIVES.timeWithNow ? pickWeighted(TIME_CUES.now, weak, rng) : null;
    const degree = negative ? pickWeighted(DEGREE_CUES.negative, weak, rng) : rng() < ADJECTIVES.degreeWithPositive ? pickWeighted(DEGREE_CUES.positive, weak, rng) : null;
    return { mode: 'sentence', adjective, target, from: null, time, degree };
  });
}

// ---- Answers ----

/** The other polite negative (くありません, じゃありません, ではないです …), squashed romaji. */
function otherNegatives(adjective: Adjective, form: AdjectiveForm): string[] {
  if (!FORM_INFO[form].negative) return [];
  const past = form === 'pastNegative';
  if (adjective.kind === 'i') {
    const base = toRomaji(conjugate(adjective, form).head + (irregularIn(adjective, form) ? 'よ' : ''));
    return [`${base}kuarimasen${past ? 'deshita' : ''}`];
  }
  const base = toRomaji(adjective.kana);
  return [`${base}jaarimasen`, `${base}dewaarimasen`].map((x) => `${x}${past ? 'deshita' : ''}`).concat(`${base}dewa${past ? 'nakatta' : 'nai'}desu`);
}

/** The form without です, where that is a word by itself (not a な-adjective's positive forms). */
function plainForm(adjective: Adjective, form: AdjectiveForm): string | null {
  if (adjective.kind === 'na' && !FORM_INFO[form].negative) return null;
  return squash(conjugate(adjective, form).romaji).replace(/desu$/, '');
}

/** What comes out when the adjective is treated as the other kind, or いい as regular. */
function typicalMistakes(adjective: Adjective): { kind: string[]; irregular: string[] } {
  const base = toRomaji(adjective.kana);
  const withPlain = (forms: string[]) => forms.flatMap((f) => [f, `${f}desu`]);
  if (adjective.kind === 'i') {
    const regular = toRomaji(adjective.kana.slice(0, -1));
    return {
      // たかいじゃないです, たかいでした
      kind: [...withPlain([`${base}janai`, `${base}janakatta`]), `${base}deshita`, `${base}jaarimasen`, `${base}jaarimasendeshita`],
      // いくない, いかった
      irregular: adjective.irregular ? withPlain([`${regular}kunai`, `${regular}katta`, `${regular}kunakatta`]) : [],
    };
  }
  // きれくない (the い of きれい taken for an ending), ひまくない
  const stems = [...new Set([base, adjective.kana.endsWith('い') ? toRomaji(adjective.kana.slice(0, -1)) : base])];
  return { kind: stems.flatMap((s) => withPlain([`${s}kunai`, `${s}katta`, `${s}kunakatta`])), irregular: [] };
}

export interface AdjectiveGrade {
  correct: boolean;
  /** Right, but not the form shown: the other polite negative, or the plain form without です. */
  note: 'other' | 'plain' | null;
  /** The form typed, if it was another of the adjective's four. */
  typed: AdjectiveForm | null;
  /** What a wrong form got wrong. */
  tense: boolean;
  polarity: boolean;
  /** Treated as the other kind of adjective, or いい as a regular one. */
  mistake: 'kind' | 'irregular' | null;
  /** Keys of what was missed, for weak spots. */
  missed: string[];
}

/** Grades an adjective form typed in romaji. Only an exact match counts; spacing is free. */
export function gradeAdjective(answer: string, q: AdjectiveQuestion): AdjectiveGrade {
  const typed = squash(normalizeRomajiAnswer(answer));
  const { adjective, target } = q;
  const right = (note: AdjectiveGrade['note']): AdjectiveGrade => ({ correct: true, note, typed: target, tense: false, polarity: false, mistake: null, missed: [] });
  if (typed === squash(conjugate(adjective, target).romaji)) return right(null);
  if (otherNegatives(adjective, target).includes(typed)) return right('other');
  if (typed !== '' && typed === plainForm(adjective, target)) return right('plain');

  const key = formKey(adjective, target);
  const form = ADJECTIVE_FORMS.find((f) => [squash(conjugate(adjective, f).romaji), plainForm(adjective, f), ...otherNegatives(adjective, f)].includes(typed)) ?? null;
  if (form !== null) {
    const want = FORM_INFO[target];
    const tense = FORM_INFO[form].past !== want.past;
    const polarity = FORM_INFO[form].negative !== want.negative;
    // In a sentence a wrong tense is the time word's miss and a wrong yes or no the degree word's.
    const missed = q.mode === 'change' ? [key] : [...(tense ? [q.time?.key ?? key] : []), ...(polarity ? [q.degree?.key ?? key] : [])];
    return { correct: false, note: null, typed: form, tense, polarity, mistake: null, missed: [...new Set(missed)] };
  }
  const mistakes = typicalMistakes(adjective);
  const mistake = mistakes.irregular.includes(typed) ? 'irregular' : mistakes.kind.includes(typed) ? 'kind' : null;
  const missed = mistake === 'irregular' ? [IRREGULAR_KEY] : [key, ...(irregularIn(adjective, target) ? [IRREGULAR_KEY] : [])];
  return { correct: false, note: null, typed: null, tense: false, polarity: false, mistake, missed };
}

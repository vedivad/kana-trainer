// Verb forms: the four polite forms (ます, ません, ました, ませんでした), which
// are the same endings on every verb. Two things are practised: putting the
// ending on (change it) and knowing which form a sentence needs from its cue
// words (きのう, あまり). Verbs don't change for person or number.
import { type TimeAttemptLike, weakSpots } from './clock.ts';
import { VERBS } from './config.ts';
import { normalizeRomajiAnswer, pickWeightedRound, squash } from './pieces.ts';
import type { Rng } from './rng.ts';
import { toRomaji } from './romaji.ts';
import { type Verb, VERB_LIST } from '../data/verbs.ts';

export type { Verb };

export type VerbForm = 'masu' | 'masen' | 'mashita' | 'masendeshita';
export const VERB_FORMS: readonly VerbForm[] = ['masu', 'masen', 'mashita', 'masendeshita'];

export interface FormInfo {
  id: VerbForm;
  ending: string;
  past: boolean;
  negative: boolean;
  /** "past, negative" */
  label: string;
}

export const FORM_INFO: Record<VerbForm, FormInfo> = {
  masu: { id: 'masu', ending: 'ます', past: false, negative: false, label: 'now or future' },
  masen: { id: 'masen', ending: 'ません', past: false, negative: true, label: 'now or future, negative' },
  mashita: { id: 'mashita', ending: 'ました', past: true, negative: false, label: 'past' },
  masendeshita: { id: 'masendeshita', ending: 'ませんでした', past: true, negative: true, label: 'past, negative' },
};

export const VERBS_ALL: readonly Verb[] = VERB_LIST.map((v) => ({ ...v, id: toRomaji(v.masu) }));
const BY_ID = new Map(VERBS_ALL.map((v) => [v.id, v]));
export const verbById = (id: string) => BY_ID.get(id);

/** What is left of a verb without its ending: たべ. */
export const stem = (verb: Verb) => verb.masu.slice(0, -2);

export interface VerbPiece {
  form: VerbForm;
  /** Names the form's audio clip. */
  id: string;
  kana: string;
  romaji: string;
  stem: string;
  ending: string;
  /** As it is written: 食べませんでした. */
  written: string;
  /** English: "didn't eat". */
  meaning: string;
}

/** A verb in one of its forms. */
export function conjugate(verb: Verb, form: VerbForm): VerbPiece {
  const { ending, past, negative } = FORM_INFO[form];
  const kana = `${stem(verb)}${ending}`;
  const [now, then] = verb.meaning;
  const meaning = negative ? `${past ? 'didn’t' : 'don’t'} ${now}` : past ? then : now;
  return { form, id: `vf-${toRomaji(kana)}`, kana, romaji: toRomaji(kana), stem: stem(verb), ending, written: `${verb.written.slice(0, -2)}${ending}`, meaning };
}

/** Every form that has a clip. */
export function verbClipPieces(): { id: string; kana: string; romaji: string; written: string }[] {
  return VERBS_ALL.flatMap((v) => VERB_FORMS.map((f) => conjugate(v, f))).map(({ id, kana, romaji, written }) => ({ id, kana, romaji, written }));
}

// ---- Levels ----

export type VerbLevel = 'now' | 'past' | 'all';
export const VERB_LEVELS: readonly VerbLevel[] = ['now', 'past', 'all'];
export const LEVEL_FORMS: Record<VerbLevel, readonly VerbForm[]> = {
  now: ['masu', 'masen'],
  past: ['mashita', 'masendeshita'],
  all: VERB_FORMS,
};

// ---- Cue words ----

export interface Cue {
  /** What weak spots are counted by: "cue:kinou". */
  key: string;
  kana: string;
  meaning: string;
}

const cue = (kana: string, meaning: string): Cue => ({ key: `cue:${toRomaji(kana)}`, kana, meaning });

/** Time words that keep the verb in its now-or-future form, and those that need the past. */
export const TIME_CUES: Record<'now' | 'past', readonly Cue[]> = {
  now: [cue('まいにち', 'every day'), cue('あした', 'tomorrow'), cue('らいしゅう', 'next week'), cue('よく', 'often'), cue('ときどき', 'sometimes')],
  past: [cue('きのう', 'yesterday'), cue('せんしゅう', 'last week'), cue('おととい', 'the day before yesterday'), cue('けさ', 'this morning')],
};
/** Words that only go with a negative verb. */
export const NEGATIVE_CUES: readonly Cue[] = [cue('あまり', 'not much'), cue('ぜんぜん', 'not at all')];

export type VerbMode = 'change' | 'sentence';

export interface VerbQuestion {
  mode: VerbMode;
  verb: Verb;
  /** The form asked for. */
  target: VerbForm;
  /** 'change': the form shown, to be changed into the target. */
  from: VerbForm | null;
  /** 'sentence': the words in front of the verb's place, in order. */
  time: Cue | null;
  frequency: Cue | null;
}

/** The keys an attempt is counted by: the form, and in a sentence its cue words. */
export function questionKeys(q: VerbQuestion): string[] {
  return [`form:${q.target}`, ...(q.time ? [q.time.key] : []), ...(q.frequency ? [q.frequency.key] : [])];
}

// ---- Rounds ----

export interface VerbRoundInput {
  level: VerbLevel;
  attempts: readonly TimeAttemptLike[];
  rng: Rng;
  size?: number;
}

function pickWeighted<T extends { key: string }>(items: readonly T[], weak: Map<string, number>, rng: Rng): T {
  const weights = items.map((x) => 1 + VERBS.missBonus * (weak.get(x.key) ?? 0));
  let r = rng() * weights.reduce((a, b) => a + b, 0);
  let i = 0;
  while (i < items.length - 1 && (r -= weights[i]!) >= 0) i++;
  return items[i]!;
}

/**
 * A round for a level: verbs and target forms without repeats, weighted
 * towards forms missed lately; about half as sentences, whose cue words are
 * weighted the same way.
 */
export function pickVerbRound({ level, attempts, rng, size = VERBS.roundSize }: VerbRoundInput): VerbQuestion[] {
  const weak = weakSpots(attempts);
  const forms = LEVEL_FORMS[level];
  const all = VERBS_ALL.flatMap((verb) => forms.map((target) => ({ item: { verb, target }, weight: 1 + VERBS.missBonus * (weak.get(`form:${target}`) ?? 0) })));
  return pickWeightedRound(all, size, rng, (x) => `${x.verb.id}:${x.target}`).map(({ verb, target }): VerbQuestion => {
    if (rng() >= VERBS.sentenceShare) {
      // The ます form is the one shown, unless it is the one asked for.
      const others = forms.filter((f) => f !== target);
      const from = target === 'masu' ? others[Math.floor(rng() * others.length)]! : 'masu';
      return { mode: 'change', verb, target, from, time: null, frequency: null };
    }
    const { past, negative } = FORM_INFO[target];
    const frequency = negative ? pickWeighted(NEGATIVE_CUES, weak, rng) : null;
    // A negative sentence is a habit by itself (あまり たべません) or gets a time word; the past always needs one.
    const timed = !negative || past || rng() < VERBS.timeWithFrequency;
    const times = past ? TIME_CUES.past : TIME_CUES.now.filter((c) => !negative || !['cue:yoku', 'cue:tokidoki'].includes(c.key));
    return { mode: 'sentence', verb, target, from: null, time: timed ? pickWeighted(times, weak, rng) : null, frequency };
  });
}

// ---- Answers ----

export interface VerbGrade {
  correct: boolean;
  /** The form typed, if it was another of the verb's four. */
  typed: VerbForm | null;
  /** What a wrong form got wrong. */
  tense: boolean;
  polarity: boolean;
  /** Keys of what was missed, for weak spots. */
  missed: string[];
}

/** Grades a verb form typed in romaji. Only an exact match counts; spacing is free. */
export function gradeVerb(answer: string, q: VerbQuestion): VerbGrade {
  const typed = squash(normalizeRomajiAnswer(answer));
  const form = VERB_FORMS.find((f) => conjugate(q.verb, f).romaji === typed) ?? null;
  if (form === q.target) return { correct: true, typed: form, tense: false, polarity: false, missed: [] };
  const want = FORM_INFO[q.target];
  const tense = form !== null && FORM_INFO[form].past !== want.past;
  const polarity = form !== null && FORM_INFO[form].negative !== want.negative;
  // A wrong tense is the time word's miss, a wrong yes or no the frequency word's; anything else is the form's.
  const missed = [
    ...(form === null || q.mode === 'change' ? [`form:${q.target}`] : []),
    ...(q.mode === 'sentence' && tense ? [q.time?.key ?? `form:${q.target}`] : []),
    ...(q.mode === 'sentence' && polarity ? [q.frequency?.key ?? `form:${q.target}`] : []),
  ];
  return { correct: false, typed: form, tense, polarity, missed: [...new Set(missed)] };
}

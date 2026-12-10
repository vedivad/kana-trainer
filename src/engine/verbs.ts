// Verbs, from the dictionary form (the order of textbooks that teach it
// first): the verb's group and its ます form, then the four polite forms (ます,
// ません, ました, ませんでした), which are the same endings on every verb, and
// knowing which of them a sentence needs from its cue words (きのう, あまり).
// Verbs don't change for person or number.
import { type TimeAttemptLike, weakSpots } from './clock.ts';
import { VERBS } from './config.ts';
import { normalizeRomajiAnswer, pickWeightedRound, squash } from './pieces.ts';
import { type Rng, shuffle } from './rng.ts';
import { toRomaji } from './romaji.ts';
import { type VerbGroup, dictionaryPiece, groupKeys, isCompound, isTrap, sharedLength, stemAs } from './verbGroups.ts';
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

export const VERBS_ALL: readonly Verb[] = VERB_LIST.map((v) => ({ ...v, id: v.id ?? toRomaji(v.masu) }));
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
  /** What it shares with the dictionary form; the rest is what was changed: かえ of かえります. */
  head: string;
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
  const meaning = negative ? (verb.not?.[past ? 1 : 0] ?? `${past ? 'didn’t' : 'don’t'} ${now}`) : past ? then : now;
  const head = kana.slice(0, sharedLength(kana, dictionaryPiece(verb).kana));
  return { form, id: `vf-${toRomaji(kana)}`, kana, romaji: toRomaji(kana), stem: stem(verb), ending, head, written: `${verb.written.slice(0, -2)}${ending}`, meaning };
}

/** Every form that has a clip; forms that sound the same share one (きます is 来ます and 着ます). */
export function verbClipPieces(): { id: string; kana: string; romaji: string; written: string }[] {
  const pieces = VERBS_ALL.flatMap((v) => VERB_FORMS.map((f) => conjugate(v, f))).map(({ id, kana, romaji, written }) => ({ id, kana, romaji, written }));
  return [...new Map(pieces.map((p) => [p.id, p])).values()];
}

// ---- Levels ----

/** The group levels (the ます form from the dictionary form), then the polite forms. */
export type VerbLevel = 'ru' | 'u' | 'group' | 'now' | 'past' | 'all';
export const VERB_LEVELS: readonly VerbLevel[] = ['ru', 'u', 'group', 'now', 'past', 'all'];
export const LEVEL_FORMS: Record<VerbLevel, readonly VerbForm[]> = {
  ru: ['masu'],
  u: ['masu'],
  group: ['masu'],
  now: ['masu', 'masen'],
  past: ['mashita', 'masendeshita'],
  all: VERB_FORMS,
};
/** Whether a level is about the group: its questions only ask for the ます form, or the group itself. */
export const isGroupLevel = (level: VerbLevel) => level === 'ru' || level === 'u' || level === 'group';

/** The verbs a level asks: る-verbs with する and くる, then う-verbs, then all of them. */
export function levelVerbs(level: VerbLevel): readonly Verb[] {
  if (level === 'ru') return VERBS_ALL.filter((v) => v.group !== 'u');
  if (level === 'u') return VERBS_ALL.filter((v) => v.group === 'u');
  return VERBS_ALL;
}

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

/**
 * 'change': the dictionary form is shown and the form asked for is typed.
 * 'sentence': the words in front of the verb decide its form.
 * 'group': the dictionary form is shown and its group is picked.
 */
export type VerbMode = 'change' | 'sentence' | 'group';

export interface VerbQuestion {
  mode: VerbMode;
  verb: Verb;
  /** The form asked for ('group': the ます form, shown with the answer). */
  target: VerbForm;
  /** 'sentence': the words in front of the verb's place, in order. */
  time: Cue | null;
  frequency: Cue | null;
}

/**
 * The keys an attempt is counted by: the form, in a sentence its cue words,
 * and the verb's group, since every answer is built on the stem the group gives.
 */
export function questionKeys(q: VerbQuestion): string[] {
  return [...(q.mode === 'group' ? [] : [`form:${q.target}`]), ...(q.time ? [q.time.key] : []), ...(q.frequency ? [q.frequency.key] : []), ...groupKeys(q.verb)];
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
 * A round for a level, without repeats. The group levels ask each verb for
 * its ます form, weighted towards a group missed lately; "which group?" asks
 * the look-alikes more often and, for a share, only the group. The form levels
 * ask verbs and target forms, weighted towards forms missed lately; about half
 * as sentences, whose cue words are weighted the same way.
 */
export function pickVerbRound({ level, attempts, rng, size = VERBS.roundSize }: VerbRoundInput): VerbQuestion[] {
  const weak = weakSpots(attempts);
  const missed = (keys: readonly string[]) => 1 + VERBS.missBonus * keys.reduce((sum, key) => sum + (weak.get(key) ?? 0), 0);
  if (isGroupLevel(level)) {
    const verbs = levelVerbs(level).map((verb) => ({
      item: verb,
      weight: missed(groupKeys(verb)) * (isCompound(verb) ? VERBS.compoundWeight : 1) * (level === 'group' && isTrap(verb) ? VERBS.trapWeight : 1),
    }));
    const round = pickWeightedRound(verbs, size, rng, (v) => v.id);
    // The same number of group picks in every round, at random places.
    const picks = new Set(level === 'group' ? shuffle(rng, round.map((_, i) => i)).slice(0, Math.round(round.length * VERBS.groupPickShare)) : []);
    return round.map((verb, i): VerbQuestion => ({ mode: picks.has(i) ? 'group' : 'change', verb, target: 'masu', time: null, frequency: null }));
  }
  const forms = LEVEL_FORMS[level];
  const all = VERBS_ALL.flatMap((verb) => forms.map((target) => ({ item: { verb, target }, weight: missed([`form:${target}`]) })));
  return pickWeightedRound(all, size, rng, (x) => `${x.verb.id}:${x.target}`).map(({ verb, target }): VerbQuestion => {
    if (!verb.phrase || rng() >= VERBS.sentenceShare) return { mode: 'change', verb, target, time: null, frequency: null };
    const { past, negative } = FORM_INFO[target];
    const frequency = negative ? pickWeighted(NEGATIVE_CUES, weak, rng) : null;
    // The past always needs its time word. あまり and ぜんぜん describe a habit, so a negative that isn't
    // past stands alone (あまり たべません): a time word in front reads wrong (らいしゅう あまり …, まいにち ぜんぜん …).
    const time = past ? pickWeighted(TIME_CUES.past, weak, rng) : negative ? null : pickWeighted(TIME_CUES.now, weak, rng);
    return { mode: 'sentence', verb, target, time, frequency };
  });
}

// ---- Answers ----

/** What a wrong answer did to the stem: took the verb for the other group, or put する / くる through a rule. */
export type GroupMistake = 'asRu' | 'asU' | 'irregular';

export interface VerbGrade {
  correct: boolean;
  /** The form typed, if it was one of the four (on the right stem or on another group's). */
  typed: VerbForm | null;
  /** What a wrong form got wrong. */
  tense: boolean;
  polarity: boolean;
  /** The stem was another group's (かえます for かえります), or the group picked was wrong. */
  mistake: GroupMistake | null;
  /** Keys of what was missed, for weak spots. */
  missed: string[];
}

const mistakeOf = (verb: Verb, taken: VerbGroup): GroupMistake | null => (verb.group === 'irregular' ? 'irregular' : taken === 'ru' ? 'asRu' : taken === 'u' ? 'asU' : null);

/** Grades a verb form typed in romaji. Only an exact match counts; spacing is free. */
export function gradeVerb(answer: string, q: VerbQuestion): VerbGrade {
  const typed = squash(normalizeRomajiAnswer(answer));
  let form = VERB_FORMS.find((f) => conjugate(q.verb, f).romaji === typed) ?? null;
  if (form === q.target) return { correct: true, typed: form, tense: false, polarity: false, mistake: null, missed: [] };

  // Not one of the verb's forms: one of them on the stem another group would give?
  let mistake: GroupMistake | null = null;
  if (form === null) {
    const dictionary = dictionaryPiece(q.verb).kana;
    for (const group of (['ru', 'u'] as const).filter((g) => g !== q.verb.group)) {
      const wrongStem = stemAs(dictionary, group);
      const onIt = wrongStem === null ? undefined : VERB_FORMS.find((f) => toRomaji(`${wrongStem}${FORM_INFO[f].ending}`) === typed);
      if (onIt) {
        form = onIt;
        mistake = mistakeOf(q.verb, group);
        break;
      }
    }
  }

  const want = FORM_INFO[q.target];
  const tense = form !== null && FORM_INFO[form].past !== want.past;
  const polarity = form !== null && FORM_INFO[form].negative !== want.negative;
  const formKey = `form:${q.target}`;
  const missed = [
    // The stem is the group's miss.
    ...(mistake ? groupKeys(q.verb) : []),
    // A wrong tense is the time word's miss, a wrong yes or no the frequency word's; anything else is the form's.
    ...(form === null || (q.mode === 'change' && form !== q.target) ? [formKey] : []),
    ...(q.mode === 'sentence' && tense ? [q.time?.key ?? formKey] : []),
    ...(q.mode === 'sentence' && polarity ? [q.frequency?.key ?? formKey] : []),
    // Nothing recognisable where only the ます form was asked: the stem was the question.
    ...(form === null && q.mode === 'change' && q.target === 'masu' ? groupKeys(q.verb) : []),
  ];
  return { correct: false, typed: form, tense, polarity, mistake, missed: [...new Set(missed)] };
}

/** Grades a group picked for a verb (null: "I don't know"). */
export function gradeGroupPick(picked: VerbGroup | null, q: VerbQuestion): VerbGrade {
  const correct = picked === q.verb.group;
  return { correct, typed: null, tense: false, polarity: false, mistake: correct || picked === null ? null : mistakeOf(q.verb, picked), missed: correct ? [] : groupKeys(q.verb) };
}

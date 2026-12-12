// The て-form, from the dictionary form. る-verbs swap their る for て, する and
// くる are して and きて, and an う-verb's last kana decides: う つ る become
// って, む ぶ ぬ become んで, く becomes いて, ぐ becomes いで, す becomes して.
// いく is the one exception (いって). A part of the Verbs drill, with its own
// levels; the polite forms are in verbs.ts.
import { type TimeAttemptLike, weakSpots } from './clock.ts';
import { VERB_TE } from './config.ts';
import { normalizeRomajiAnswer, pickWeightedRound, squash } from './pieces.ts';
import { type Rng, shuffle } from './rng.ts';
import { toRomaji } from './romaji.ts';
import { dictionaryPiece, isCompound, isTrap, sharedLength } from './verbGroups.ts';
import { type Verb, VERBS_ALL, stem } from './verbs.ts';

// ---- Rules ----

/**
 * How a verb gets its て-form. 'ru' and 'irregular' are the groups; the others
 * are the う-verbs by their last kana, named after what it becomes. 'iku' is
 * いく alone, which ends in く and still takes って.
 */
export type TeRule = 'ru' | 'irregular' | 'tte' | 'nde' | 'ite' | 'ide' | 'shite' | 'iku';
export const TE_RULES: readonly TeRule[] = ['ru', 'irregular', 'tte', 'nde', 'ite', 'ide', 'shite', 'iku'];

export interface TeRuleInfo {
  id: TeRule;
  /** The last kana of the dictionary forms it applies to: う つ る. Empty for する and くる. */
  from: readonly string[];
  /** What that kana becomes: って. Empty for する and くる, which change as a whole. */
  to: string;
}

export const TE_RULE_INFO: Record<TeRule, TeRuleInfo> = {
  ru: { id: 'ru', from: ['る'], to: 'て' },
  irregular: { id: 'irregular', from: [], to: '' },
  tte: { id: 'tte', from: ['う', 'つ', 'る'], to: 'って' },
  nde: { id: 'nde', from: ['む', 'ぶ', 'ぬ'], to: 'んで' },
  ite: { id: 'ite', from: ['く'], to: 'いて' },
  ide: { id: 'ide', from: ['ぐ'], to: 'いで' },
  shite: { id: 'shite', from: ['す'], to: 'して' },
  iku: { id: 'iku', from: ['く'], to: 'って' },
};

/** The rules an う-verb's last kana can fall under. */
const U_RULES: readonly TeRule[] = ['tte', 'nde', 'ite', 'ide', 'shite'];

/** The rule a verb's て-form follows. */
export function teRule(verb: Verb): TeRule {
  if (verb.group !== 'u') return verb.group;
  const dictionary = dictionaryPiece(verb).kana;
  if (dictionary === 'いく') return 'iku';
  const last = dictionary.slice(-1);
  return U_RULES.find((rule) => TE_RULE_INFO[rule].from.includes(last))!;
}

/** The endings a て-form can have, for picking one: て, って, んで, いて, いで, して. */
export const TE_ENDINGS: readonly string[] = [...new Set(TE_RULES.map((rule) => TE_RULE_INFO[rule].to).filter((to) => to !== ''))];

export interface TePiece {
  rule: TeRule;
  kana: string;
  romaji: string;
  /** What it shares with the dictionary form; the rest is what was changed: か of かいて. */
  head: string;
  /** As it is written: 書いて. */
  written: string;
}

/** A verb's て-form. */
export function tePiece(verb: Verb): TePiece {
  const rule = teRule(verb);
  const dictionary = dictionaryPiece(verb);
  // る-verbs, する and くる: て goes where ます goes (たべ, し, き).
  const viaStem = rule === 'ru' || rule === 'irregular';
  const kana = viaStem ? `${stem(verb)}て` : `${dictionary.kana.slice(0, -1)}${TE_RULE_INFO[rule].to}`;
  const written = viaStem ? `${verb.written.slice(0, -2)}て` : `${dictionary.written.slice(0, -1)}${TE_RULE_INFO[rule].to}`;
  return { rule, kana, romaji: toRomaji(kana), head: kana.slice(0, sharedLength(kana, dictionary.kana)), written };
}

/**
 * What a rule would make of a dictionary form, whether or not it is the
 * verb's own: かく is かいて by 'ite' and かって by 'tte'. Null where the
 * rule can't be applied ('ru' needs a る to drop; する and くる have no rule).
 */
export function teAs(dictionary: string, rule: TeRule): string | null {
  if (rule === 'irregular') return null;
  if (rule === 'ru' && !dictionary.endsWith('る')) return null;
  return `${dictionary.slice(0, -1)}${TE_RULE_INFO[rule].to}`;
}

/** What a verb's attempts are counted by, for weak spots: its rule, and being a look-alike of a る-verb. */
export function teKeys(verb: Verb): string[] {
  return [`te:${teRule(verb)}`, ...(isTrap(verb) ? ['te:trap'] : [])];
}

// ---- Levels ----

export type TeLevel = 'te-ru' | 'te-tte' | 'te-nde' | 'te-ite' | 'te-all';
export const TE_LEVELS: readonly TeLevel[] = ['te-ru', 'te-tte', 'te-nde', 'te-ite', 'te-all'];
/** The rules a level adds; the last level asks them all. */
export const TE_LEVEL_RULES: Record<TeLevel, readonly TeRule[]> = {
  'te-ru': ['ru', 'irregular'],
  'te-tte': ['tte'],
  'te-nde': ['nde'],
  'te-ite': ['ite', 'ide', 'shite', 'iku'],
  'te-all': TE_RULES,
};
export const isTeLevel = (level: string): level is TeLevel => TE_LEVELS.some((l) => l === level);

/** The level that adds a rule, whose lesson explains it. */
export const teLevelOfRule = (rule: TeRule): TeLevel => TE_LEVELS.find((level) => level !== 'te-all' && TE_LEVEL_RULES[level].includes(rule))!;

/** The verbs that follow a level's own rules. */
export function teLevelVerbs(level: TeLevel): readonly Verb[] {
  const rules = TE_LEVEL_RULES[level];
  return VERBS_ALL.filter((v) => rules.includes(teRule(v)));
}

// ---- Rounds ----

/**
 * 'change': the dictionary form is shown and its て-form is typed.
 * 'ending': the dictionary form is shown and the ending it takes is picked.
 */
export type TeMode = 'change' | 'ending';

export interface TeQuestion {
  mode: TeMode;
  verb: Verb;
}

export interface TeRoundInput {
  level: TeLevel;
  attempts: readonly TimeAttemptLike[];
  rng: Rng;
  size?: number;
}

/**
 * A round for a level, without repeats. Levels 2 to 4 ask mostly their own
 * rule and, for the rest, verbs of the levels before, so that the rule has to
 * be chosen and not just applied. Rules missed lately come up more often. The
 * last level asks every verb, the look-alikes more often, and for a share of
 * the round only the ending (not for する and くる, which have none to pick).
 */
export function pickTeRound({ level, attempts, rng, size = VERB_TE.roundSize }: TeRoundInput): TeQuestion[] {
  const weak = weakSpots(attempts);
  const weightOf = (verb: Verb) =>
    (1 + VERB_TE.missBonus * teKeys(verb).reduce((sum, key) => sum + (weak.get(key) ?? 0), 0)) *
    (isCompound(verb) ? VERB_TE.compoundWeight : 1) *
    (level === 'te-all' && isTrap(verb) ? VERB_TE.trapWeight : 1);
  /** A pool whose weights add up to `share`, so the two pools split the round by their shares whatever their sizes. */
  const pool = (verbs: readonly Verb[], share: number) => {
    const total = verbs.reduce((sum, v) => sum + weightOf(v), 0);
    return verbs.map((item) => ({ item, weight: (share * weightOf(item)) / total }));
  };

  const own = teLevelVerbs(level);
  const earlier = TE_LEVELS.slice(0, TE_LEVELS.indexOf(level)).flatMap((l) => teLevelVerbs(l));
  const mixed = level === 'te-all' || earlier.length === 0;
  const verbs = pickWeightedRound(mixed ? pool(own, 1) : [...pool(own, VERB_TE.ownShare), ...pool(earlier, 1 - VERB_TE.ownShare)], size, rng, (v) => v.id);

  // The same number of ending picks in every round of the last level, at random places.
  const pickable = verbs.map((v, i) => (v.group === 'irregular' ? -1 : i)).filter((i) => i >= 0);
  const picks = new Set(level === 'te-all' ? shuffle(rng, pickable).slice(0, Math.round(verbs.length * VERB_TE.endingPickShare)) : []);
  return verbs.map((verb, i): TeQuestion => ({ mode: picks.has(i) ? 'ending' : 'change', verb }));
}

// ---- Answers ----

/**
 * What a wrong answer did:
 * 'rule': it followed another rule (`as`): かって for かく, かえて for かえる.
 * 'stem': て where ます goes on an う-verb (かきて), which only る-verbs do.
 * 'ta': the た-form, which changes the same way.
 */
export type TeMistake = { kind: 'rule'; as: TeRule } | { kind: 'stem' } | { kind: 'ta' };

export interface TeGrade {
  correct: boolean;
  mistake: TeMistake | null;
  /** Keys of what was missed, for weak spots. */
  missed: string[];
}

const RIGHT: TeGrade = { correct: true, mistake: null, missed: [] };

/** Grades a て-form typed in romaji. Only an exact match counts; spacing is free. */
export function gradeTe(answer: string, q: TeQuestion): TeGrade {
  const typed = squash(normalizeRomajiAnswer(answer));
  const piece = tePiece(q.verb);
  if (typed === piece.romaji) return RIGHT;

  const dictionary = dictionaryPiece(q.verb).kana;
  const is = (kana: string | null) => kana !== null && toRomaji(kana) === typed;
  let mistake: TeMistake | null = null;
  if (is(`${piece.kana.slice(0, -1)}${piece.kana.endsWith('で') ? 'だ' : 'た'}`)) mistake = { kind: 'ta' };
  else if (q.verb.group === 'u' && is(`${stem(q.verb)}て`)) mistake = { kind: 'stem' };
  else {
    const as = TE_RULES.find((rule) => rule !== piece.rule && rule !== 'iku' && is(teAs(dictionary, rule)));
    if (as) mistake = { kind: 'rule', as };
  }
  return { correct: false, mistake, missed: teKeys(q.verb) };
}

/** Grades an ending picked for a verb (null: "I don't know"). */
export function gradeEndingPick(picked: string | null, q: TeQuestion): TeGrade {
  const rule = teRule(q.verb);
  if (picked === TE_RULE_INFO[rule].to) return RIGHT;
  // The rule whose ending was picked, where the verb's last kana doesn't say which (って is 'tte', not いく's).
  const as = picked === null ? undefined : TE_RULES.find((r) => r !== rule && r !== 'iku' && TE_RULE_INFO[r].to === picked);
  return { correct: false, mistake: as ? { kind: 'rule', as } : null, missed: teKeys(q.verb) };
}

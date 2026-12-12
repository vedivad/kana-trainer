// The plain forms of a verb: the casual twins of the four polite forms.
// The dictionary form is the plain "now" (たべる for たべます); ない is the
// plain negative (たべない), た the plain past (たべた), なかった the plain
// past negative (たべなかった).
// - ない: る-verbs swap る for ない; う-verbs change their last vowel from u to
//   a (かく → かかない), and う becomes わ, not あ (かう → かわない); する is
//   しない, くる is こない, and ある is just ない.
// - た: the て-form with て becoming た and で becoming だ (かいて → かいた).
// - なかった: ない becomes なかった, as an い-adjective's ない does.
// A part of the Verbs drill, with its own levels; the polite forms are in
// verbs.ts, the て-form in verbTe.ts.
import { type TimeAttemptLike, weakSpots } from './clock.ts';
import { VERB_PLAIN } from './config.ts';
import { normalizeRomajiAnswer, pickWeightedRound, squash } from './pieces.ts';
import { type Rng, shuffle } from './rng.ts';
import { toRomaji } from './romaji.ts';
import { dictionaryPiece, isCompound, isTrap, sharedLength } from './verbGroups.ts';
import { type TeRule, TE_RULES, teAs, tePiece, teRule } from './verbTe.ts';
import { type Verb, type VerbForm, VERBS_ALL, conjugate, stem } from './verbs.ts';

// ---- Forms ----

export type PlainForm = 'dict' | 'nai' | 'ta' | 'nakatta';
export const PLAIN_FORMS: readonly PlainForm[] = ['dict', 'nai', 'ta', 'nakatta'];

export interface PlainFormInfo {
  /** Its polite twin. */
  polite: VerbForm;
  past: boolean;
  negative: boolean;
  /** "plain past" */
  label: string;
  /** "ない form" */
  name: string;
}

export const PLAIN_FORM_INFO: Record<PlainForm, PlainFormInfo> = {
  dict: { polite: 'masu', past: false, negative: false, label: 'plain', name: 'dictionary form' },
  nai: { polite: 'masen', past: false, negative: true, label: 'plain, negative', name: 'ない form' },
  ta: { polite: 'mashita', past: true, negative: false, label: 'plain past', name: 'た form' },
  nakatta: { polite: 'masendeshita', past: true, negative: true, label: 'plain past, negative', name: 'なかった form' },
};

/**
 * How a verb gets its ない form. 'ru' and 'irregular' are the groups; an
 * う-verb is 'u', or 'wa' when it ends in う (which becomes わ); 'aru' is
 * ある alone, whose negative is just ない.
 */
export type NaiRule = 'ru' | 'u' | 'wa' | 'irregular' | 'aru';
export const NAI_RULES: readonly NaiRule[] = ['ru', 'u', 'wa', 'irregular', 'aru'];

/** The u-sound kana and their a-sound: く → か. う becomes わ, not あ. */
const U_TO_A: Record<string, string> = { う: 'わ', く: 'か', ぐ: 'が', す: 'さ', つ: 'た', ぬ: 'な', ぶ: 'ば', む: 'ま', る: 'ら' };

export function naiRule(verb: Verb): NaiRule {
  const dictionary = dictionaryPiece(verb).kana;
  if (dictionary === 'ある') return 'aru';
  if (verb.group !== 'u') return verb.group;
  return dictionary.endsWith('う') ? 'wa' : 'u';
}

/** What goes in front of ない for a verb: たべ, かか, かわ, し, こ; empty for ある. */
function naiStem(verb: Verb): string {
  const dictionary = dictionaryPiece(verb).kana;
  switch (naiRule(verb)) {
    case 'aru':
      return '';
    case 'ru':
      return dictionary.slice(0, -1);
    case 'irregular':
      return dictionary === 'くる' ? 'こ' : stem(verb);
    default:
      return `${dictionary.slice(0, -1)}${U_TO_A[dictionary.slice(-1)]}`;
  }
}

/** Its written counterpart: 食べ, 書か, 来; empty for ある. */
function naiWrittenStem(verb: Verb): string {
  const written = dictionaryPiece(verb).written;
  switch (naiRule(verb)) {
    case 'aru':
      return '';
    case 'ru':
      return written.slice(0, -1);
    case 'irregular':
      return verb.written.slice(0, -2);
    default:
      return `${written.slice(0, -1)}${U_TO_A[written.slice(-1)] ?? ''}`;
  }
}

export interface PlainPiece {
  form: PlainForm;
  kana: string;
  romaji: string;
  /** What it shares with the dictionary form; the rest is what was changed: か of かかない. */
  head: string;
  /** As it is written: 書かない. */
  written: string;
  /** English: "didn't write". */
  meaning: string;
}

const pastOf = (te: string) => `${te.slice(0, -1)}${te.endsWith('で') ? 'だ' : 'た'}`;

/** A verb in one of its plain forms. */
export function plainPiece(verb: Verb, form: PlainForm): PlainPiece {
  const dictionary = dictionaryPiece(verb);
  const meaning = conjugate(verb, PLAIN_FORM_INFO[form].polite).meaning;
  const piece = (kana: string, written: string): PlainPiece => ({
    form,
    kana,
    romaji: toRomaji(kana),
    head: kana.slice(0, sharedLength(kana, dictionary.kana)),
    written,
    meaning,
  });
  switch (form) {
    case 'dict':
      return piece(dictionary.kana, dictionary.written);
    case 'nai':
      return piece(`${naiStem(verb)}ない`, `${naiWrittenStem(verb)}ない`);
    case 'nakatta':
      return piece(`${naiStem(verb)}なかった`, `${naiWrittenStem(verb)}なかった`);
    case 'ta': {
      const te = tePiece(verb);
      return piece(pastOf(te.kana), pastOf(te.written));
    }
  }
}

/**
 * What a ない-form rule would make of a dictionary form, whether or not it is
 * the verb's own: かえる is かえらない by 'u' and かえない by 'ru'. Null where
 * it can't be applied.
 */
export function naiAs(dictionary: string, rule: NaiRule): string | null {
  const last = dictionary.slice(-1);
  switch (rule) {
    case 'ru':
      return last === 'る' ? `${dictionary.slice(0, -1)}ない` : null;
    case 'u':
    case 'wa':
      return U_TO_A[last] ? `${dictionary.slice(0, -1)}${U_TO_A[last]}ない` : null;
    case 'aru':
      return 'ない';
    case 'irregular':
      return null;
  }
}

/** The rule a form follows: the ない rule for ない and なかった, the て-form's for た. */
export function plainRuleKey(verb: Verb, form: PlainForm): string {
  return form === 'ta' ? `plain:ta:${teRule(verb)}` : `plain:nai:${naiRule(verb)}`;
}

/** What an attempt is counted by, for weak spots: the form, its rule, and being a look-alike of a る-verb. */
export function plainKeys(verb: Verb, form: PlainForm): string[] {
  return [`plain:${form}`, plainRuleKey(verb, form), ...(isTrap(verb) ? ['plain:trap'] : [])];
}

// ---- Levels ----

export type PlainLevel = 'plain-ru' | 'plain-u' | 'plain-ta' | 'plain-nakatta' | 'plain-all';
export const PLAIN_LEVELS: readonly PlainLevel[] = ['plain-ru', 'plain-u', 'plain-ta', 'plain-nakatta', 'plain-all'];
export const isPlainLevel = (level: string): level is PlainLevel => PLAIN_LEVELS.some((l) => l === level);

/** The forms a level asks for. */
export const PLAIN_LEVEL_FORMS: Record<PlainLevel, readonly PlainForm[]> = {
  'plain-ru': ['nai'],
  'plain-u': ['nai'],
  'plain-ta': ['ta'],
  'plain-nakatta': ['nakatta'],
  'plain-all': ['nai', 'ta', 'nakatta'],
};

/** The verbs a level asks: ない for る-verbs, する and くる first, then for う-verbs (with ある); every verb after that. */
export function plainLevelVerbs(level: PlainLevel): readonly Verb[] {
  if (level === 'plain-ru') return VERBS_ALL.filter((v) => v.group !== 'u');
  if (level === 'plain-u') return VERBS_ALL.filter((v) => v.group === 'u');
  return VERBS_ALL;
}

/** Verbs whose form is easy to get wrong: look-alikes of る-verbs, verbs in う (わ), and ある. */
export const isTricky = (verb: Verb) => isTrap(verb) || naiRule(verb) === 'wa' || naiRule(verb) === 'aru';

// ---- Rounds ----

/**
 * 'change': the dictionary form is shown and the plain form asked for is typed.
 * 'casual': the polite twin is shown (and the dictionary form named) and the plain form is typed.
 * 'pick': the dictionary form is shown and the right form is picked among three.
 */
export type PlainMode = 'change' | 'casual' | 'pick';

export interface PlainQuestion {
  mode: PlainMode;
  verb: Verb;
  form: PlainForm;
}

export interface PlainRoundInput {
  level: PlainLevel;
  attempts: readonly TimeAttemptLike[];
  rng: Rng;
  size?: number;
}

/**
 * A round for a level, without repeats. The う-verb level asks mostly its own
 * verbs and, for the rest, る-verbs, so the group has to be told. Rules
 * missed lately come up more often, and the tricky verbs (look-alikes, verbs
 * in う, ある) more often from the う-verb level on. A share of each round
 * goes from the polite form instead of the dictionary form; at the last level
 * the forms are mixed and a share is only picked.
 */
export function pickPlainRound({ level, attempts, rng, size = VERB_PLAIN.roundSize }: PlainRoundInput): PlainQuestion[] {
  const weak = weakSpots(attempts);
  const forms = PLAIN_LEVEL_FORMS[level];
  const weightOf = (verb: Verb) =>
    (1 + VERB_PLAIN.missBonus * forms.flatMap((f) => plainKeys(verb, f)).reduce((sum, key) => sum + (weak.get(key) ?? 0), 0)) *
    (isCompound(verb) ? VERB_PLAIN.compoundWeight : 1) *
    (level !== 'plain-ru' && isTricky(verb) ? VERB_PLAIN.trickyWeight : 1);
  const pool = (verbs: readonly Verb[], share: number) => {
    const total = verbs.reduce((sum, v) => sum + weightOf(v), 0);
    return verbs.map((item) => ({ item, weight: (share * weightOf(item)) / total }));
  };
  const own = plainLevelVerbs(level);
  const weighted = level === 'plain-u' ? [...pool(own, VERB_PLAIN.ownShare), ...pool(plainLevelVerbs('plain-ru'), 1 - VERB_PLAIN.ownShare)] : pool(own, 1);
  const verbs = pickWeightedRound(weighted, size, rng, (v) => v.id);

  // The forms of the last level in turn, shuffled, so each comes up about as often.
  const formOf = shuffle(
    rng,
    verbs.map((_, i) => forms[i % forms.length]!),
  );
  const order = shuffle(
    rng,
    verbs.map((_, i) => i),
  );
  const casual = new Set(order.slice(0, Math.round(verbs.length * VERB_PLAIN.casualShare)));
  const picks = new Set(level === 'plain-all' ? order.slice(casual.size, casual.size + Math.round(verbs.length * VERB_PLAIN.pickShare)) : []);
  return verbs.map((verb, i): PlainQuestion => ({ verb, form: formOf[i]!, mode: casual.has(i) ? 'casual' : picks.has(i) ? 'pick' : 'change' }));
}

// ---- Answers ----

/**
 * What a wrong answer did:
 * 'group': the ない stem by the other group's rule (`as`): かえない for かえる, たべらない for たべる.
 * 'a': う turned into あ instead of わ (かあない).
 * 'stem': ない where ます goes on an う-verb (かきない).
 * 'dict': ない added to the dictionary form (たべるない).
 * 'aru': あらない, for ある's plain ない.
 * 'rule': the た form by another て-form rule (`as`): かった for かく.
 * 'te': the て-form instead of the た form.
 * 'form': another plain form of the verb (`as`).
 * 'polite': the polite twin.
 */
export type PlainMistake =
  | { kind: 'group'; as: 'ru' | 'u' }
  | { kind: 'a' }
  | { kind: 'stem' }
  | { kind: 'dict' }
  | { kind: 'aru' }
  | { kind: 'rule'; as: TeRule }
  | { kind: 'te' }
  | { kind: 'form'; as: PlainForm }
  | { kind: 'polite' };

/** Wrong forms a verb's plain form is easily mistaken for, each with what it did. In order of how telling the mistake is. */
export function wrongForms(verb: Verb, form: PlainForm): { kana: string; mistake: PlainMistake }[] {
  const right = plainPiece(verb, form).kana;
  const dictionary = dictionaryPiece(verb).kana;
  const out: { kana: string; mistake: PlainMistake }[] = [];
  const add = (kana: string | null, mistake: PlainMistake) => {
    if (kana && kana !== right && !out.some((o) => o.kana === kana)) out.push({ kana, mistake });
  };
  if (form === 'nai' || form === 'nakatta') {
    const end = form === 'nai' ? 'ない' : 'なかった';
    const swap = (nai: string | null) => (nai === null ? null : `${nai.slice(0, -2)}${end}`);
    const rule = naiRule(verb);
    if (rule === 'aru') add(swap(naiAs(dictionary, 'u')), { kind: 'aru' });
    if (rule === 'wa') add(`${dictionary.slice(0, -1)}あ${end}`, { kind: 'a' });
    if (rule === 'u' || rule === 'wa' || rule === 'aru') {
      add(swap(naiAs(dictionary, 'ru')), { kind: 'group', as: 'ru' });
      add(`${stem(verb)}${end}`, { kind: 'stem' });
    } else {
      add(swap(naiAs(dictionary, 'u')), { kind: 'group', as: 'u' });
      if (rule === 'irregular') add(swap(naiAs(dictionary, 'ru')), { kind: 'group', as: 'ru' });
    }
    add(`${dictionary}${end}`, { kind: 'dict' });
  } else if (form === 'ta') {
    const te = tePiece(verb);
    for (const rule of TE_RULES) if (rule !== te.rule && rule !== 'iku') add(teAs(dictionary, rule) && pastOf(teAs(dictionary, rule)!), { kind: 'rule', as: rule });
    if (verb.group === 'u') add(`${stem(verb)}た`, { kind: 'stem' });
    add(te.kana, { kind: 'te' });
  }
  for (const other of PLAIN_FORMS) if (other !== form) add(plainPiece(verb, other).kana, { kind: 'form', as: other });
  add(conjugate(verb, PLAIN_FORM_INFO[form].polite).kana, { kind: 'polite' });
  return out;
}

export interface PlainGrade {
  correct: boolean;
  mistake: PlainMistake | null;
  /** Keys of what was missed, for weak spots. */
  missed: string[];
}

const RIGHT: PlainGrade = { correct: true, mistake: null, missed: [] };

/** What a mistake counts against: the form, when another form was given; otherwise its rule (and being a look-alike). */
function missedBy(q: PlainQuestion, mistake: PlainMistake | null): string[] {
  const keys = plainKeys(q.verb, q.form);
  if (mistake?.kind === 'form' || mistake?.kind === 'polite' || mistake?.kind === 'te') return [`plain:${q.form}`];
  return keys.filter((key) => key !== `plain:${q.form}`);
}

/** Grades a plain form typed in romaji. Only an exact match counts; spacing is free. */
export function gradePlain(answer: string, q: PlainQuestion): PlainGrade {
  const typed = squash(normalizeRomajiAnswer(answer));
  if (typed === plainPiece(q.verb, q.form).romaji) return RIGHT;
  const mistake = typed === '' ? null : (wrongForms(q.verb, q.form).find((w) => toRomaji(w.kana) === typed)?.mistake ?? null);
  return { correct: false, mistake, missed: missedBy(q, mistake) };
}

/** The three forms a pick question offers: the right one and the two most telling wrong ones, shuffled. */
export function plainPickOptions(q: PlainQuestion, rng: Rng): string[] {
  const wrong = wrongForms(q.verb, q.form).filter((w) => w.mistake.kind !== 'polite' && w.mistake.kind !== 'form');
  const others = wrong.length >= 2 ? wrong.slice(0, 2) : [...wrong, ...wrongForms(q.verb, q.form).filter((w) => !wrong.includes(w))].slice(0, 2);
  return shuffle(rng, [plainPiece(q.verb, q.form).kana, ...others.map((w) => w.kana)]);
}

/** Grades a form picked (null: "I don't know"). */
export function gradePlainPick(picked: string | null, q: PlainQuestion): PlainGrade {
  if (picked === plainPiece(q.verb, q.form).kana) return RIGHT;
  const mistake = picked === null ? null : (wrongForms(q.verb, q.form).find((w) => w.kana === picked)?.mistake ?? null);
  return { correct: false, mistake, missed: missedBy(q, mistake) };
}

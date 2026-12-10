// The verb groups and the dictionary form. Every other form of a verb is made
// from its dictionary form, and how depends on the group: る-verbs only lose
// their る (たべる, たべます), う-verbs move their last sound along its row
// (かく, かきます), する and くる follow no rule.
import type { Verb, VerbGroup } from '../data/verbs.ts';
import { toRomaji } from './romaji.ts';

export type { VerbGroup };

export interface GroupInfo {
  id: VerbGroup;
  /** "る-verb" */
  name: string;
  /** The number many courses use instead: "Group 2". */
  number: string;
}

export const VERB_GROUPS: readonly VerbGroup[] = ['u', 'ru', 'irregular'];
export const GROUP_INFO: Record<VerbGroup, GroupInfo> = {
  u: { id: 'u', name: 'う-verb', number: 'Group 1' },
  ru: { id: 'ru', name: 'る-verb', number: 'Group 2' },
  irregular: { id: 'irregular', name: 'irregular', number: 'Group 3' },
};

/** The last kana of an う-verb's ます stem and of its dictionary form: かき, かく. */
const I_TO_U: Readonly<Record<string, string>> = { い: 'う', き: 'く', ぎ: 'ぐ', し: 'す', ち: 'つ', に: 'ぬ', び: 'ぶ', み: 'む', り: 'る' };

/** A ます form's dictionary form, taking the verb as the group given (kana or written: the last kana before ます is the same). */
function dictionaryAs(masu: string, group: VerbGroup): string | null {
  const stem = masu.slice(0, -2);
  if (group === 'ru') return `${stem}る`;
  if (group === 'irregular') return stem.endsWith('し') ? `${stem.slice(0, -1)}する` : stem === 'き' ? 'くる' : stem === '来' ? '来る' : null;
  const last = I_TO_U[stem.slice(-1)];
  return last ? `${stem.slice(0, -1)}${last}` : null;
}

/**
 * What a dictionary form would have in front of ます, taking the verb as the
 * group given: かえる is かえり as an う-verb and かえ as a る-verb. Null where
 * the group's rule can't be applied (かく has no る to drop).
 */
export function stemAs(dictionary: string, group: VerbGroup): string | null {
  if (group === 'ru') return dictionary.endsWith('る') ? dictionary.slice(0, -1) : null;
  if (group === 'irregular') return dictionary.endsWith('する') ? `${dictionary.slice(0, -2)}し` : dictionary === 'くる' ? 'き' : null;
  const last = Object.entries(I_TO_U).find(([, u]) => u === dictionary.slice(-1))?.[0];
  return last ? `${dictionary.slice(0, -1)}${last}` : null;
}

export interface DictionaryPiece {
  kana: string;
  romaji: string;
  /** As it is written: 帰る. */
  written: string;
  /** What it shares with the ます form, and the rest, which is what changes: かえ + る. */
  head: string;
  tail: string;
}

export function sharedLength(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

/** A verb's dictionary form. */
export function dictionaryPiece(verb: Verb): DictionaryPiece {
  const kana = dictionaryAs(verb.masu, verb.group)!;
  const head = kana.slice(0, sharedLength(kana, verb.masu));
  return { kana, romaji: toRomaji(kana), written: dictionaryAs(verb.written, verb.group)!, head, tail: kana.slice(head.length) };
}

const isERow = (kana: string) => 'えけげせぜてでねへべぺめれ'.includes(kana);
const isIRow = (kana: string) => 'いきぎしじちぢにひびぴみり'.includes(kana);
const endsLikeRu = (dictionary: string) => dictionary.endsWith('る') && (isIRow(dictionary.slice(-2, -1)) || isERow(dictionary.slice(-2, -1)));

/** Whether a verb looks like the other group: an う-verb ending in る after an i- or e-sound, as る-verbs do (かえる). */
export function isTrap(verb: Verb): boolean {
  return verb.group === 'u' && endsLikeRu(dictionaryPiece(verb).kana);
}

/** A ～する verb (べんきょうする): it goes like する. */
export const isCompound = (verb: Verb) => verb.group === 'irregular' && verb.masu.endsWith('します') && verb.masu !== 'します';

/** What a verb's keys are counted by, for weak spots: its group's rule, and being a look-alike. */
export function groupKeys(verb: Verb): string[] {
  return [`stem:${verb.group}`, ...(isTrap(verb) ? ['trap'] : [])];
}

/**
 * う-verbs that end like る-verbs, by how they are written (きる is 切る "cut",
 * an う-verb, and 着る "wear", a る-verb). Beyond the drill's own verbs, for
 * telling the group of a verb in the word list.
 */
const U_VERBS_ENDING_LIKE_RU: ReadonlySet<string> = new Set(['帰る', '走る', '入る', '知る', '切る', '要る', '減る', '喋る', '滑る', '蹴る', '握る', '参る', '限る', '混じる', '焦る', '散る']);

/** The group of a verb given in its dictionary form: by its ending, apart from the few う-verbs that end like る-verbs. */
export function groupOfDictionary(kana: string, written: string = kana): VerbGroup {
  if (kana.endsWith('する') || kana === 'くる') return 'irregular';
  return endsLikeRu(kana) && !U_VERBS_ENDING_LIKE_RU.has(written) ? 'ru' : 'u';
}

/** A verb's group as a learner is told it: "う-verb (Group 1)", with a warning for an う-verb that ends like a る-verb. */
export function groupLabel(group: VerbGroup, dictionary: string): string {
  const { name, number } = GROUP_INFO[group];
  const label = group === 'irregular' ? `Irregular verb (${number})` : `${name} (${number})`;
  return group === 'u' && endsLikeRu(dictionary) ? `${label}, although it ends like a る-verb` : label;
}

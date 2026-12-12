// Verbs: the parts of the drill and their levels' names, and what was last chosen on this device.
import { type PlainLevel, PLAIN_LEVELS } from '../engine/verbPlain.ts';
import { type TeLevel, TE_LEVELS } from '../engine/verbTe.ts';
import { type VerbLevel, VERB_LEVELS } from '../engine/verbs.ts';

export const VERB_LEVEL_INFO: Record<VerbLevel, { name: string; example: string }> = {
  ru: { name: 'る-verbs, する and くる', example: 'たべる → たべます' },
  u: { name: 'う-verbs', example: 'かく → かきます' },
  group: { name: 'Which group?', example: 'かえる → かえります · みる → みます' },
  now: { name: 'Now and future', example: 'たべる → たべません' },
  past: { name: 'Past', example: 'たべる → たべました' },
  all: { name: 'All four', example: 'きのう … たべる → たべました' },
};

export const TE_LEVEL_INFO: Record<TeLevel, { name: string; example: string }> = {
  'te-ru': { name: 'る-verbs, する and くる', example: 'たべる → たべて' },
  'te-tte': { name: 'う つ る become って', example: 'かう → かって' },
  'te-nde': { name: 'む ぶ ぬ become んで', example: 'のむ → のんで' },
  'te-ite': { name: 'く, ぐ and す', example: 'かく → かいて · およぐ → およいで' },
  'te-all': { name: 'All verbs', example: 'かえる → かえって · かえす → かえして' },
};

export const PLAIN_LEVEL_INFO: Record<PlainLevel, { name: string; example: string }> = {
  'plain-ru': { name: 'ない: る-verbs, する and くる', example: 'たべる → たべない' },
  'plain-u': { name: 'ない: う-verbs', example: 'かく → かかない · かう → かわない' },
  'plain-ta': { name: 'た, from the て-form', example: 'かいて → かいた' },
  'plain-nakatta': { name: 'なかった', example: 'たべない → たべなかった' },
  'plain-all': { name: 'All four', example: 'たべません → たべない' },
};

/** The drill's parts, each with levels and scores of its own. */
export type VerbPart = 'polite' | 'te' | 'plain';
export const VERB_PARTS: readonly { value: VerbPart; label: string }[] = [
  { value: 'polite', label: 'Polite' },
  { value: 'te', label: 'て-form' },
  { value: 'plain', label: 'Plain' },
];

const KEY = 'kana-trainer:verb-level';
const TE_KEY = 'kana-trainer:verb-te-level';
const PLAIN_KEY = 'kana-trainer:verb-plain-level';
const PART_KEY = 'kana-trainer:verb-part';

function load<T extends string>(key: string, all: readonly T[], fallback: T): T {
  try {
    const stored = localStorage.getItem(key);
    return all.find((x) => x === stored) ?? fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable (private mode); remembering is a convenience.
  }
}

/** The level last chosen; the first one for a new learner. Levels of the drill before it started from the dictionary form (now, past, all) are still levels. */
export const loadVerbLevel = (): VerbLevel => load(KEY, VERB_LEVELS, 'ru');
export const saveVerbLevel = (level: VerbLevel): void => save(KEY, level);

export const loadTeLevel = (): TeLevel => load(TE_KEY, TE_LEVELS, 'te-ru');
export const saveTeLevel = (level: TeLevel): void => save(TE_KEY, level);

export const loadPlainLevel = (): PlainLevel => load(PLAIN_KEY, PLAIN_LEVELS, 'plain-ru');
export const savePlainLevel = (level: PlainLevel): void => save(PLAIN_KEY, level);

/** The part last open. */
export const loadVerbPart = (): VerbPart =>
  load(
    PART_KEY,
    VERB_PARTS.map((p) => p.value),
    'polite',
  );
export const saveVerbPart = (part: VerbPart): void => save(PART_KEY, part);

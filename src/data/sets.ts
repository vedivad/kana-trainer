import type { KanaKind, KanaSet, Script } from '../types.ts';

/**
 * Source table for all kana content (CLAUDE.md §3.1). Characters are written
 * in hiragana and converted for katakana, except katakana-only sets.
 *
 * `keys` become kana ids (`h-${key}` / `k-${key}`) and therefore card ids, so
 * they must never change. Keys normally match the romaji; the homophones
 * ぢ づ を use dji, dzu, wo so every id is unique.
 */
export interface SetDef {
  slug: string;
  name: string;
  kind: KanaKind;
  katakanaOnly?: boolean;
  chars: string;
  keys: string;
}

export const SET_DEFS: readonly SetDef[] = [
  { slug: 'a-row', name: 'a-row', kind: 'base', chars: 'あ い う え お', keys: 'a i u e o' },
  { slug: 'ka-row', name: 'ka-row', kind: 'base', chars: 'か き く け こ', keys: 'ka ki ku ke ko' },
  { slug: 'sa-row', name: 'sa-row', kind: 'base', chars: 'さ し す せ そ', keys: 'sa shi su se so' },
  { slug: 'ta-row', name: 'ta-row', kind: 'base', chars: 'た ち つ て と', keys: 'ta chi tsu te to' },
  { slug: 'na-row', name: 'na-row', kind: 'base', chars: 'な に ぬ ね の', keys: 'na ni nu ne no' },
  { slug: 'ha-row', name: 'ha-row', kind: 'base', chars: 'は ひ ふ へ ほ', keys: 'ha hi fu he ho' },
  { slug: 'ma-row', name: 'ma-row', kind: 'base', chars: 'ま み む め も', keys: 'ma mi mu me mo' },
  { slug: 'ya-row', name: 'ya-row', kind: 'base', chars: 'や ゆ よ', keys: 'ya yu yo' },
  { slug: 'ra-row', name: 'ra-row', kind: 'base', chars: 'ら り る れ ろ', keys: 'ra ri ru re ro' },
  { slug: 'wa-row', name: 'wa-row', kind: 'base', chars: 'わ を ん', keys: 'wa wo n' },
  { slug: 'ga-row', name: 'ga-row', kind: 'voiced', chars: 'が ぎ ぐ げ ご', keys: 'ga gi gu ge go' },
  { slug: 'za-row', name: 'za-row', kind: 'voiced', chars: 'ざ じ ず ぜ ぞ', keys: 'za ji zu ze zo' },
  { slug: 'da-row', name: 'da-row', kind: 'voiced', chars: 'だ ぢ づ で ど', keys: 'da dji dzu de do' },
  { slug: 'ba-row', name: 'ba-row', kind: 'voiced', chars: 'ば び ぶ べ ぼ', keys: 'ba bi bu be bo' },
  { slug: 'pa-row', name: 'pa-row', kind: 'voiced', chars: 'ぱ ぴ ぷ ぺ ぽ', keys: 'pa pi pu pe po' },
  {
    slug: 'combos-1',
    name: 'combos I',
    kind: 'combo',
    chars: 'きゃ きゅ きょ しゃ しゅ しょ ちゃ ちゅ ちょ にゃ にゅ にょ',
    keys: 'kya kyu kyo sha shu sho cha chu cho nya nyu nyo',
  },
  {
    slug: 'combos-2',
    name: 'combos II',
    kind: 'combo',
    chars: 'ひゃ ひゅ ひょ みゃ みゅ みょ りゃ りゅ りょ',
    keys: 'hya hyu hyo mya myu myo rya ryu ryo',
  },
  {
    slug: 'combos-3',
    name: 'combos III',
    kind: 'combo',
    chars: 'ぎゃ ぎゅ ぎょ じゃ じゅ じょ びゃ びゅ びょ ぴゃ ぴゅ ぴょ',
    keys: 'gya gyu gyo ja ju jo bya byu byo pya pyu pyo',
  },
  {
    slug: 'extended',
    name: 'extended',
    kind: 'extended',
    katakanaOnly: true,
    chars: 'ファ フィ フェ フォ ティ ディ ウィ ウェ ヴ',
    keys: 'fa fi fe fo ti di wi we vu',
  },
];

export const SCRIPT_PREFIX: Record<Script, string> = { hiragana: 'h', katakana: 'k' };

export function setId(script: Script, slug: string): string {
  return `${SCRIPT_PREFIX[script]}-${slug}`;
}

export function kanaId(script: Script, key: string): string {
  return `${SCRIPT_PREFIX[script]}-${key}`;
}

export function defsForScript(script: Script): readonly SetDef[] {
  return SET_DEFS.filter((d) => script === 'katakana' || !d.katakanaOnly);
}

export function splitWords(s: string): string[] {
  return s.split(/\s+/).filter(Boolean);
}

function buildSets(script: Script): KanaSet[] {
  return defsForScript(script).map((def, i) => ({
    id: setId(script, def.slug),
    script,
    order: i + 1,
    name: def.name,
    kind: def.kind,
    kanaIds: splitWords(def.keys).map((key) => kanaId(script, key)),
  }));
}

export const SETS: readonly KanaSet[] = [...buildSets('hiragana'), ...buildSets('katakana')];

export const SETS_BY_ID: ReadonlyMap<string, KanaSet> = new Map(SETS.map((s) => [s.id, s]));

export function setsForScript(script: Script): KanaSet[] {
  return SETS.filter((s) => s.script === script);
}

import { toRomaji } from '../engine/romaji.ts';
import { hiraganaToKatakana } from '../engine/script.ts';
import type { Kana, Script } from '../types.ts';
import { defsForScript, kanaId, setId, splitWords } from './sets.ts';

function buildKana(script: Script): Kana[] {
  return defsForScript(script).flatMap((def) => {
    const chars = splitWords(def.chars);
    const keys = splitWords(def.keys);
    if (chars.length !== keys.length) {
      throw new Error(`Set ${def.slug}: ${chars.length} chars but ${keys.length} keys`);
    }
    return chars.map((c, i): Kana => {
      const char = script === 'katakana' ? hiraganaToKatakana(c) : c;
      return {
        id: kanaId(script, keys[i]!),
        char,
        romaji: toRomaji(char),
        script,
        setId: setId(script, def.slug),
        kind: def.kind,
      };
    });
  });
}

export const KANA: readonly Kana[] = [...buildKana('hiragana'), ...buildKana('katakana')];

export const KANA_BY_ID: ReadonlyMap<string, Kana> = new Map(KANA.map((k) => [k.id, k]));

export function getKana(id: string): Kana {
  const kana = KANA_BY_ID.get(id);
  if (!kana) throw new Error(`Unknown kana id "${id}"`);
  return kana;
}

export function kanaForScript(script: Script): Kana[] {
  return KANA.filter((k) => k.script === script);
}

/** Chars are unique across both scripts, so one map covers all content. */
export const KANA_BY_CHAR: ReadonlyMap<string, Kana> = new Map(KANA.map((k) => [k.char, k]));

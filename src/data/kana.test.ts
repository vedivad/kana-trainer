import { describe, expect, it } from 'vitest';
import { toRomaji } from '../engine/romaji.ts';
import { hiraganaToKatakana } from '../engine/script.ts';
import { KANA, KANA_BY_CHAR, KANA_BY_ID, getKana, kanaForScript } from './kana.ts';
import { SETS, SETS_BY_ID, setsForScript } from './sets.ts';

describe('kana content', () => {
  it("every kana's romaji === toRomaji(char)", () => {
    for (const k of KANA) expect(k.romaji, k.id).toBe(toRomaji(k.char));
  });

  it('has the expected number of sets and kana per script', () => {
    expect(setsForScript('hiragana')).toHaveLength(18);
    expect(setsForScript('katakana')).toHaveLength(19);
    // 46 base + 25 voiced + 33 combos; katakana adds 9 extended.
    expect(kanaForScript('hiragana')).toHaveLength(104);
    expect(kanaForScript('katakana')).toHaveLength(113);
  });

  it('has unique ids, and unique chars within each script', () => {
    expect(KANA_BY_ID.size).toBe(KANA.length);
    expect(KANA_BY_CHAR.size).toBe(KANA.length);
    for (const script of ['hiragana', 'katakana'] as const) {
      const chars = kanaForScript(script).map((k) => k.char);
      expect(new Set(chars).size).toBe(chars.length);
    }
  });

  it('uses the documented id formats', () => {
    expect(getKana('h-ka').char).toBe('か');
    expect(getKana('k-kya').char).toBe('キャ');
    expect(getKana('h-wo').char).toBe('を');
    expect(getKana('h-dji').char).toBe('ぢ');
    expect(getKana('k-dzu').char).toBe('ヅ');
    expect(getKana('k-di').char).toBe('ディ');
    expect(getKana('h-ka').setId).toBe('h-ka-row');
    for (const k of KANA) expect(k.id).toMatch(k.script === 'hiragana' ? /^h-[a-z]+$/ : /^k-[a-z]+$/);
    expect(() => getKana('h-nope')).toThrow();
  });

  it('keeps sets and kana consistent in both directions', () => {
    for (const k of KANA) {
      const set = SETS_BY_ID.get(k.setId);
      expect(set, k.id).toBeDefined();
      expect(set!.script).toBe(k.script);
      expect(set!.kind).toBe(k.kind);
      expect(set!.kanaIds).toContain(k.id);
    }
    const listed = SETS.flatMap((s) => s.kanaIds);
    expect(new Set(listed).size).toBe(KANA.length);
    expect(listed.every((id) => KANA_BY_ID.has(id))).toBe(true);
  });

  it('orders sets and assigns kinds as in the spec', () => {
    const kindFor = (order: number) =>
      order <= 10 ? 'base' : order <= 15 ? 'voiced' : order <= 18 ? 'combo' : 'extended';
    for (const script of ['hiragana', 'katakana'] as const) {
      setsForScript(script).forEach((s, i) => {
        expect(s.order).toBe(i + 1);
        expect(s.kind).toBe(kindFor(s.order));
      });
    }
    expect(setsForScript('hiragana').map((s) => s.name)).toEqual([
      'a-row', 'ka-row', 'sa-row', 'ta-row', 'na-row', 'ha-row', 'ma-row', 'ya-row', 'ra-row',
      'wa-row', 'ga-row', 'za-row', 'da-row', 'ba-row', 'pa-row', 'combos I', 'combos II',
      'combos III',
    ]);
    expect(setsForScript('katakana').at(-1)!.name).toBe('extended');
  });

  it('mirrors hiragana sets 1–18 in katakana', () => {
    const hira = kanaForScript('hiragana');
    const kata = kanaForScript('katakana').filter((k) => k.kind !== 'extended');
    expect(kata.map((k) => k.char)).toEqual(hira.map((k) => hiraganaToKatakana(k.char)));
    expect(kata.map((k) => k.id.slice(2))).toEqual(hira.map((k) => k.id.slice(2)));
    expect(kata.map((k) => k.romaji)).toEqual(hira.map((k) => k.romaji));
  });

  it('has no standalone cards for small っ/ッ or ー', () => {
    const chars = new Set(KANA.map((k) => k.char));
    for (const c of ['っ', 'ッ', 'ー']) expect(chars.has(c)).toBe(false);
  });
});

describe('printFormNote', () => {
  it('covers the kana print joins, with their voiced forms and combos, and nothing else', async () => {
    const { printFormNote } = await import('./printForms.ts');
    const noted = KANA.filter((k) => printFormNote(k)).map((k) => k.char).join(' ');
    expect(noted).toBe('き さ ふ り ぎ ざ ぶ ぷ きゃ きゅ きょ りゃ りゅ りょ ぎゃ ぎゅ ぎょ');
  });
});

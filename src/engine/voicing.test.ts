import { describe, expect, it } from 'vitest';
import { SETS, SETS_BY_ID } from '../data/sets.ts';
import { voicingRule } from './voicing.ts';

const rule = (setId: string) => voicingRule(SETS_BY_ID.get(setId)!)!;
const chars = (setId: string) => rule(setId).pairs.map((p) => `${p.base.char}${p.voiced.char}`);

describe('voicingRule', () => {
  it('exists for the voiced rows only', () => {
    for (const s of SETS) expect(voicingRule(s) !== null, s.id).toBe(s.kind === 'voiced');
  });

  it.each([
    ['h-ga-row', 'dakuten', 'k', 'g', ['かが', 'きぎ', 'くぐ', 'けげ', 'こご']],
    ['h-za-row', 'dakuten', 's', 'z', ['さざ', 'しじ', 'すず', 'せぜ', 'そぞ']],
    ['h-da-row', 'dakuten', 't', 'd', ['ただ', 'ちぢ', 'つづ', 'てで', 'とど']],
    ['h-ba-row', 'dakuten', 'h', 'b', ['はば', 'ひび', 'ふぶ', 'へべ', 'ほぼ']],
    ['h-pa-row', 'handakuten', 'h', 'p', ['はぱ', 'ひぴ', 'ふぷ', 'へぺ', 'ほぽ']],
    ['k-ga-row', 'dakuten', 'k', 'g', ['カガ', 'キギ', 'クグ', 'ケゲ', 'コゴ']],
    ['k-pa-row', 'handakuten', 'h', 'p', ['ハパ', 'ヒピ', 'フプ', 'ヘペ', 'ホポ']],
  ])('%s: %s turns %s into %s', (setId, mark, from, to, pairs) => {
    expect(rule(setId)).toMatchObject({ mark, from, to });
    expect(chars(setId)).toEqual(pairs);
  });

  it('marks the characters that break the rule, and those that sound like an earlier one', () => {
    const notes = (setId: string) =>
      Object.fromEntries(
        rule(setId)
          .pairs.filter((p) => p.irregular || p.sameSoundAs)
          .map((p) => [p.voiced.char, `${p.irregular ? 'irregular' : 'regular'}${p.sameSoundAs ? ` like ${p.sameSoundAs.char}` : ''}`]),
      );
    expect(notes('h-ga-row')).toEqual({});
    expect(notes('h-za-row')).toEqual({ じ: 'irregular' });
    expect(notes('h-da-row')).toEqual({ ぢ: 'irregular like じ', づ: 'irregular like ず' });
    // ふ is irregular itself, but ぶ and ぷ follow the rule (b/p + u).
    expect(notes('h-ba-row')).toEqual({});
    expect(notes('h-pa-row')).toEqual({});
    expect(notes('k-da-row')).toEqual({ ヂ: 'irregular like ジ', ヅ: 'irregular like ズ' });
  });
});

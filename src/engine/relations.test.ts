import { describe, expect, it } from 'vitest';
import {
  CROSS_SCRIPT,
  VISUAL_TIER1_HIRAGANA,
  VISUAL_TIER1_KATAKANA,
  VISUAL_TIER2_HIRAGANA,
  VISUAL_TIER2_KATAKANA,
} from '../data/confusables.ts';
import { KANA_BY_CHAR, getKana } from '../data/kana.ts';
import { type Relation, relatedKanaIds, relationsBetween } from './relations.ts';

const id = (char: string) => KANA_BY_CHAR.get(char)!.id;
const rel = (a: string, b: string) => relationsBetween(id(a), id(b));
const related = (char: string, r: Relation) => relatedKanaIds(id(char), r).map((x) => getKana(x).char).sort();

describe('confusables data', () => {
  it('uses only content kana, in groups of 2+, each within one script', () => {
    const visual = [...VISUAL_TIER1_HIRAGANA, ...VISUAL_TIER2_HIRAGANA, ...VISUAL_TIER1_KATAKANA, ...VISUAL_TIER2_KATAKANA];
    for (const group of visual) {
      const chars = group.split(' ');
      expect(chars.length, group).toBeGreaterThanOrEqual(2);
      const scripts = new Set(chars.map((c) => KANA_BY_CHAR.get(c)?.script));
      expect(scripts.has(undefined), group).toBe(false);
      expect(scripts.size, group).toBe(1);
    }
  });

  it('pairs exactly one hiragana with one katakana in cross-script groups', () => {
    for (const pair of CROSS_SCRIPT) {
      const [h, k] = pair.split(' ');
      expect(KANA_BY_CHAR.get(h!)?.script, pair).toBe('hiragana');
      expect(KANA_BY_CHAR.get(k!)?.script, pair).toBe('katakana');
    }
  });
});

describe('relations', () => {
  it('links visual groups symmetrically, every member with every other', () => {
    expect(rel('ね', 'れ').has('visual1')).toBe(true);
    expect(rel('わ', 'ね').has('visual1')).toBe(true);
    expect(rel('れ', 'わ').has('visual1')).toBe(true);
    expect(rel('む', 'お').has('visual2')).toBe(true);
    expect(rel('ク', 'タ').has('visual1')).toBe(true);
    expect(rel('あ', 'あ').size).toBe(0);
    expect(rel('あ', 'か').size).toBe(0);
  });

  it('generates dakuten/handakuten siblings from the content', () => {
    expect(related('か', 'dakuten')).toEqual(['が']);
    expect(related('は', 'dakuten')).toEqual(['ぱ', 'ば'].sort());
    expect(related('ば', 'dakuten')).toEqual(['ぱ', 'は'].sort());
    expect(related('しゃ', 'dakuten')).toEqual(['じゃ']);
    expect(related('ウ', 'dakuten')).toEqual(['ヴ']);
    expect(related('あ', 'dakuten')).toEqual([]);
  });

  it('applies sound groups by romaji within each script', () => {
    expect(rel('し', 'つ').has('sound')).toBe(true);
    expect(rel('シ', 'チ').has('sound')).toBe(true);
    expect(rel('ら', 'だ').has('sound')).toBe(true);
    expect(rel('し', 'シ').has('sound')).toBe(false);
  });

  it('pairs every combo with its plain counterpart', () => {
    expect(rel('きゃ', 'か').has('sound')).toBe(true);
    expect(rel('きょ', 'こ').has('sound')).toBe(true);
    expect(rel('しゅ', 'す').has('sound')).toBe(true);
    expect(rel('りゅ', 'る').has('sound')).toBe(true);
    expect(rel('ジャ', 'ザ').has('sound')).toBe(true);
    expect(rel('ちゅ', 'つ').has('sound')).toBe(true);
    expect(rel('ぴょ', 'ぽ').has('sound')).toBe(true);
    expect(rel('きゃ', 'く').has('sound')).toBe(false);
  });

  it('derives voiced cross-script look-alikes', () => {
    expect(rel('へ', 'ヘ').has('cross')).toBe(true);
    expect(rel('べ', 'ベ').has('cross')).toBe(true);
    expect(rel('ぺ', 'ペ').has('cross')).toBe(true);
    expect(rel('が', 'ガ').has('cross')).toBe(true);
    expect(rel('あ', 'ア').has('cross')).toBe(false);
  });
});

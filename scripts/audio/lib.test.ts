import { describe, expect, it } from 'vitest';
import { getKana } from '../../src/data/kana.ts';
import {
  type ClipEntry,
  buildChecklist,
  clipHash,
  clipTextForKana,
  readingMatches,
  readingOf,
  wordReadingMatches,
} from './lib.ts';

const query = (...moras: [string | null, string][]) => ({
  accent_phrases: [{ moras: moras.map(([consonant, vowel]) => ({ consonant, vowel })) }],
});

describe('audio script helpers', () => {
  it('synthesizes every kana from its katakana spelling (lone は/へ are read as particles)', () => {
    expect(clipTextForKana(getKana('h-ha'))).toBe('ハ');
    expect(clipTextForKana(getKana('h-he'))).toBe('ヘ');
    expect(clipTextForKana(getKana('h-kya'))).toBe('キャ');
    expect(clipTextForKana(getKana('k-fa'))).toBe('ファ');
  });

  it('turns an engine query into a reading', () => {
    expect(readingOf(query(['h', 'a']))).toBe('ha');
    expect(readingOf(query([null, 'N']))).toBe('n');
    expect(readingOf(query(['ts', 'U']))).toBe('tsu');
    expect(readingOf(query(['sh', 'a']))).toBe('sha');
  });

  it('turns っ ("cl" moras) into a doubled consonant', () => {
    expect(readingOf(query(['k', 'i'], [null, 'cl'], ['t', 'e']))).toBe('kitte');
    expect(readingOf(query(['m', 'a'], [null, 'cl'], ['ch', 'a']))).toBe('matcha');
  });

  it('accepts lengthened vowels in word readings', () => {
    expect(wordReadingMatches('gakkoo', 'gakkou')).toBe(true);
    expect(wordReadingMatches('tokee', 'tokei')).toBe(true);
    expect(wordReadingMatches('otoosan', 'otousan')).toBe(true);
    expect(wordReadingMatches('kanni', 'kani')).toBe(false);
    expect(wordReadingMatches('juu', 'nana')).toBe(false);
  });

  it('flags readings that differ from the romaji', () => {
    expect(readingMatches('ha', 'ha')).toBe(true);
    expect(readingMatches('wa', 'ha')).toBe(false);
    expect(readingMatches('kani', "kan'i")).toBe(true); // か ん い
  });

  it('changes the cache key when the text changes', () => {
    expect(clipHash('ハ')).toBe(clipHash('ハ'));
    expect(clipHash('ハ')).not.toBe(clipHash('ヘ'));
  });

  it('lists flagged clips first in the checklist', () => {
    const entry = (id: string, reading: string | null, override = false): ClipEntry => ({
      id, display: 'は', romaji: 'ha', text: 'ハ', reading, readingOk: override ? null : reading === 'ha', file: `audio/${id}.mp3`, override, group: 'Hiragana',
    });
    const md = buildChecklist([entry('h-ha', 'wa'), entry('h-a', 'ha'), entry('h-x', null, true)], { engine: '0.25.2', date: '2026-10-08' });
    expect(md).toContain('expected `ha`, engine read `wa`');
    expect(md).toContain('| [ ] | `h-ha` | は | ha | wa ⚠ |');
    expect(md).toContain('(override)');
  });
});

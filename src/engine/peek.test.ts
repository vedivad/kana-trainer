import { describe, expect, it } from 'vitest';
import { ADJECTIVE_LIST } from '../data/adjectives.ts';
import { VERB_LIST } from '../data/verbs.ts';
import wordsJson from '../data/words.json';
import type { Word } from '../types.ts';
import { WHOLE_WORDS, peekRomaji } from './peek.ts';

describe('peekRomaji', () => {
  it('reads a word in strict Hepburn', () => {
    expect(peekRomaji('がっこう')).toBe('gakkou');
    expect(peekRomaji('コーヒー')).toBe('koohii');
    expect(peekRomaji('きんようび')).toBe("kin'youbi");
  });

  it('reads a lone は, へ or を as the particle', () => {
    expect(['は', 'へ', 'を', 'に', 'も'].map((p) => peekRomaji(p))).toEqual(['wa', 'e', 'o', 'ni', 'mo']);
  });

  it('ignores punctuation around a word', () => {
    expect(peekRomaji('は,')).toBe('wa');
    expect(peekRomaji('あした、')).toBe('ashita');
    expect(peekRomaji('(きのう)')).toBe('kinou');
  });

  it('has nothing for what is not a kana word', () => {
    expect(peekRomaji('and')).toBeNull();
    expect(peekRomaji('食べます')).toBeNull();
    expect(peekRomaji('–')).toBeNull();
    expect(peekRomaji('')).toBeNull();
    // Pieces that can't be read alone.
    expect(peekRomaji('っ')).toBeNull();
  });

  it('sets an attached particle apart and reads it as spoken', () => {
    expect(peekRomaji('すしを', true)).toBe('sushi o');
    expect(peekRomaji('がっこうへ', true)).toBe('gakkou e');
    expect(peekRomaji('とけいは', true)).toBe('tokei wa');
    expect(peekRomaji('えきまで', true)).toBe('eki made');
    expect(peekRomaji('ともだちと', true)).toBe('tomodachi to');
    // No particle to set apart, and a particle alone stays itself.
    expect(peekRomaji('はやく', true)).toBe('hayaku');
    expect(peekRomaji('は', true)).toBe('wa');
  });

  it('reads は, へ and を at the end of a word as particles, told or not', () => {
    expect(peekRomaji('わたしは')).toBe('watashi wa');
    expect(peekRomaji('すしを')).toBe('sushi o');
    expect(peekRomaji('えきへ')).toBe('eki e');
    // Only the reading matters here: で can't be told from the end of a word (うで, arm).
    expect(peekRomaji('がくせいでは')).toBe('gakuseide wa');
  });

  it('reads words of the list that end in は, へ or を as words', () => {
    expect(peekRomaji('はは')).toBe('haha');
    expect(peekRomaji('こんにちは')).toBe('konnichiwa');
    expect(peekRomaji('こんばんは')).toBe('konbanwa');
    for (const w of wordsJson as Word[]) {
      if (/[はへを]$/.test(w.kana)) expect(WHOLE_WORDS.has(w.kana), w.kana).toBe(true);
    }
  });

  it('leaves a word whole unless told it carries a particle', () => {
    expect(peekRomaji('とても')).toBe('totemo');
    expect(peekRomaji('この')).toBe('kono');
  });

  it('reads the last word of every phrase and topic of the drills', () => {
    const last = (kana: string) => kana.split(' ').at(-1)!;
    for (const v of VERB_LIST) {
      if (v.phrase) expect(peekRomaji(last(v.phrase.kana), true), v.phrase.kana).toMatch(/^[a-z']+( (o|e|wa|ga|ni|de|to|made))?$/);
    }
    for (const a of ADJECTIVE_LIST) expect(peekRomaji(last(a.topic.kana), true), a.topic.kana).toMatch(/^[a-z']+ wa$/);
  });
});

import { describe, expect, it } from 'vitest';
import { setsForScript } from '../data/sets.ts';
import type { Sentence } from '../types.ts';
import { mulberry32 } from './rng.ts';
import {
  buildSentenceOptions,
  eligibleSentences,
  firstSentenceSet,
  gradeSentence,
  normalizeSentenceAnswer,
  sentenceKanaIds,
  sentenceRomaji,
  validateSentences,
} from './sentences.ts';

const sentence = (id: string, kana: string, script: Sentence['script'] = 'hiragana'): Sentence => ({
  id,
  kana,
  romaji: sentenceRomaji(kana),
  meaning: 'meaning',
  kanji: 'kanji',
  script,
});

describe('sentenceRomaji', () => {
  it('romanizes word by word, with standalone は/へ/を as the particles wa/e/o', () => {
    expect(sentenceRomaji('はは は せんせい です')).toBe('haha wa sensei desu');
    expect(sentenceRomaji('にほん へ いきます')).toBe('nihon e ikimasu');
    expect(sentenceRomaji('ほん を よみます')).toBe('hon o yomimasu');
  });

  it('applies the word rules inside each word (っ, ん before a vowel, long vowels)', () => {
    expect(sentenceRomaji('きのう は さむかった です')).toBe('kinou wa samukatta desu');
    expect(sentenceRomaji('きょう は げつようび です')).toBe('kyou wa getsuyoubi desu');
  });
});

describe('sentenceKanaIds and eligibility', () => {
  it('needs every kana of every word, particles included', () => {
    expect(sentenceKanaIds('ねこ を みます')).toEqual(['h-ne', 'h-ko', 'h-wo', 'h-mi', 'h-ma', 'h-su']);
  });

  it('only returns sentences of the mode made of introduced kana', () => {
    const list = [sentence('sh-001', 'そら は あおい'), sentence('sh-002', 'これ は ほん です')];
    const known = new Set(sentenceKanaIds('そら は あおい'));
    expect(eligibleSentences(list, known, 'hiragana').map((s) => s.id)).toEqual(['sh-001']);
    expect(eligibleSentences(list, known, 'katakana')).toEqual([]);
  });
});

describe('firstSentenceSet', () => {
  const list = [sentence('sh-001', 'そら は あおい'), sentence('sh-002', 'これ は ほん です')];
  const sets = setsForScript('hiragana');

  it('names the set after which the first sentence becomes readable', () => {
    // そら は あおい needs a-row, sa-row, ra-row (そ ら), ha-row (は): readable after ra-row.
    expect(firstSentenceSet(list, new Set(), 'hiragana', sets)?.name).toBe('ra-row');
  });

  it('is null once one is readable, or when the mode has none', () => {
    expect(firstSentenceSet(list, new Set(sentenceKanaIds('そら は あおい')), 'hiragana', sets)).toBeNull();
    expect(firstSentenceSet(list, new Set(), 'katakana', setsForScript('katakana'))).toBeNull();
  });
});

describe('validateSentences', () => {
  it('accepts a well-formed sentence', () => {
    expect(validateSentences([sentence('sh-001', 'そら は あおい')])).toEqual([]);
  });

  it('flags romaji, spacing, length, script, ids, duplicates and を inside a word', () => {
    const errors = (s: Sentence) => validateSentences([s]).join('\n');
    expect(errors({ ...sentence('sh-001', 'そら は あおい'), romaji: 'sora ha aoi' })).toMatch(/should be "sora wa aoi"/);
    expect(errors(sentence('sh-001', 'そら  は あおい'))).toMatch(/single spaces/);
    expect(errors(sentence('sh-001', 'そら あおい'))).toMatch(/2 words/);
    expect(errors(sentence('sh-001', 'それ は ペン です'))).toMatch(/contains katakana/);
    expect(errors(sentence('sk-001', 'それ は ほん です', 'katakana'))).toMatch(/needs a katakana word/);
    expect(errors(sentence('s-1', 'そら は あおい'))).toMatch(/id should look like sh-001/);
    expect(errors(sentence('sh-001', 'ほんを よみます よ'))).toMatch(/を must stand alone/);
    expect(validateSentences([sentence('sh-001', 'そら は あおい'), sentence('sh-001', 'そら は あおい')]).join('\n')).toMatch(
      /duplicate id[\s\S]*duplicate sentence/,
    );
  });

  it('accepts a katakana-mode sentence mixing in hiragana', () => {
    expect(validateSentences([sentence('sk-001', 'これ は ペン です', 'katakana')])).toEqual([]);
  });
});

describe('gradeSentence (type it)', () => {
  const s = sentence('sh-001', 'わたし は ねこ が すき です');

  it('accepts the romaji with any spacing, case and final punctuation', () => {
    for (const answer of ['watashi wa neko ga suki desu', 'Watashi wa neko ga suki desu.', 'watashiwa nekoga sukidesu', '  watashi  wa neko ga suki desu ']) {
      expect(gradeSentence(answer, s), answer).toMatchObject({ correct: true, exact: true });
    }
  });

  it('gives each word the typed answers’ typo leniency (4+ letters), and shows the split', () => {
    const grade = gradeSentence('watashi wa neko ga suki desi', s);
    expect(grade).toMatchObject({ correct: true, exact: false });
    expect(grade.words!.filter((w) => w.typo)).toEqual([{ expected: 'desu', typed: 'desi', typo: true }]);
    expect(gradeSentence('watasi wa neko ga suki desi', s)).toMatchObject({ correct: true, exact: false });
    // Short words get none: "ga" → "ka" is a different kana, not a typo.
    expect(gradeSentence('watashi wa neko ka suki desu', s).correct).toBe(false);
  });

  it('rejects particles typed as spelled, but flags it so the UI can explain', () => {
    expect(gradeSentence('watashi ha neko ga suki desu', s)).toMatchObject({ correct: false, particleSlip: true });
    expect(gradeSentence('hon wo yomimasu', sentence('sh-002', 'ほん を よみます'))).toMatchObject({ correct: false, particleSlip: true });
    expect(gradeSentence('watashi wa inu ga suki desu', s)).toMatchObject({ correct: false, particleSlip: false });
    // Not hidden as a typo of the word before it ("namaew o").
    const name = sentence('sh-003', 'なまえ を かきます');
    expect(gradeSentence('namae wo kakimasu', name)).toMatchObject({ correct: false, particleSlip: true });
    expect(gradeSentence('namaewokakimasu', name)).toMatchObject({ correct: false, particleSlip: true });
    // A real typo next to a particle is still just a typo.
    expect(gradeSentence('namae o kakimasy', name)).toMatchObject({ correct: true, exact: false, particleSlip: false });
  });

  it('treats an empty answer and missing words as wrong', () => {
    expect(gradeSentence('', s).correct).toBe(false);
    expect(gradeSentence('watashi wa neko ga suki', s).correct).toBe(false);
  });

  it('normalizes phone keyboards’ curly apostrophes', () => {
    expect(normalizeSentenceAnswer('Kan’i desu.')).toBe("kan'idesu");
  });
});

describe('buildSentenceOptions (listen and pick)', () => {
  const pool = [
    sentence('sh-001', 'わたし は ねこ が すき です'),
    sentence('sh-002', 'わたし は いぬ が すき です'),
    sentence('sh-003', 'わたし は がくせい です'),
    sentence('sh-004', 'なに が すき です か'),
    sentence('sh-005', 'そら は あおい'),
    sentence('sh-006', 'うみ に いきます'),
    sentence('sh-007', 'かぎ を なくしました'),
    sentence('sh-008', 'よる はやく ねます'),
    sentence('sh-009', 'あした やすみます'),
  ];

  it('returns the target and distinct, similar distractors', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const options = buildSentenceOptions(pool[0]!, pool, mulberry32(seed));
      expect(options).toHaveLength(4);
      expect(options.map((o) => o.id)).toContain('sh-001');
      expect(new Set(options.map((o) => o.kana)).size).toBe(4);
    }
    // The closest sentence (one word differs) is always among the 6 most similar, so it shows up often.
    const withDog = Array.from({ length: 50 }, (_, i) => buildSentenceOptions(pool[0]!, pool, mulberry32(i))).filter((o) =>
      o.some((s) => s.id === 'sh-002'),
    );
    expect(withDog.length).toBeGreaterThan(20);
  });

  it('never picks from outside the most similar sentences', () => {
    const allowed = new Set(['sh-001', 'sh-002', 'sh-003', 'sh-004', 'sh-005', 'sh-006', 'sh-007']);
    for (let seed = 1; seed <= 30; seed++) {
      for (const o of buildSentenceOptions(pool[0]!, pool, mulberry32(seed))) expect(allowed.has(o.id), o.id).toBe(true);
    }
  });

  it('offers fewer options when few sentences are readable', () => {
    expect(buildSentenceOptions(pool[0]!, pool.slice(0, 2), mulberry32(1))).toHaveLength(2);
    expect(buildSentenceOptions(pool[0]!, [pool[0]!], mulberry32(1))).toHaveLength(1);
  });
});

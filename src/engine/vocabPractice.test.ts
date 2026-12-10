import { describe, expect, it } from 'vitest';
import { KANA, KANA_BY_CHAR } from '../data/kana.ts';
import sentencesJson from '../data/sentences.json';
import { VOCABULARY } from '../data/vocabulary.ts';
import { VOCAB, VOCAB_PRACTICE } from './config.ts';
import { mulberry32 } from './rng.ts';
import { RATING } from './scheduler.ts';
import { NOW, daysFrom } from './testing.ts';
import type { Sentence } from '../types.ts';
import { EMPTY_VOCAB, type VocabState, type VocabWord, learnWord, reviewVocab } from './vocab.ts';
import {
  type PracticeStep,
  PRACTICE_FORMS,
  type PracticeForm,
  buildGapOptions,
  buildPracticeRound,
  buildTiles,
  fitsSentence,
  gapParts,
  gapSentences,
  gradeBuild,
  pairBoard,
  pairBoards,
  practicePool,
  practiceWeight,
  withPracticeComeback,
  wordUnits,
} from './vocabPractice.ts';

const WORDS: readonly VocabWord[] = VOCABULARY;
const word = (kana: string) => WORDS.find((w) => w.kana === kana)!;
const learn = (words: readonly VocabWord[], at = NOW): VocabState => words.reduce((state, w) => learnWord(state, w.id, at), EMPTY_VOCAB);
const NONE: ReadonlySet<string> = new Set();
const SENTENCES = sentencesJson as Sentence[];
const ALL_KANA = new Set(KANA.map((k) => k.id));
const GAPS = gapSentences(WORDS, SENTENCES, ALL_KANA);
const round = (forms: readonly PracticeForm[], pool: readonly VocabWord[], seed = 1, gaps: ReadonlyMap<string, readonly string[]> = GAPS) =>
  buildPracticeRound({ pool, state: learn(pool), missed: NONE, forms, gaps, now: NOW, rng: mulberry32(seed) });
const wordIds = (steps: readonly PracticeStep[]) => steps.flatMap((s) => (s.kind === 'pairs' ? s.wordIds : [s.wordId]));

describe('what is practised', () => {
  it('is the learned words, of some lessons only when asked', () => {
    const state = learn(WORDS.slice(0, 40));
    expect(practicePool(WORDS, state)).toEqual(WORDS.slice(0, 40));
    const lessons = new Set([WORDS[0]!.lesson]);
    const scoped = practicePool(WORDS, state, lessons);
    expect(scoped.length).toBeGreaterThan(0);
    expect(scoped.every((w) => w.lesson === WORDS[0]!.lesson && state.learned[w.id])).toBe(true);
    expect(practicePool(WORDS, EMPTY_VOCAB)).toEqual([]);
  });

  it('weighs a word higher when it is nearly forgotten or was missed last time', () => {
    const [a, b] = WORDS;
    let state = learn([a!, b!], daysFrom(NOW, -30));
    for (const side of ['understand', 'produce'] as const) {
      state = reviewVocab(state, a!.id, side, RATING.Good, daysFrom(NOW, -30));
      state = reviewVocab(state, b!.id, side, RATING.Good, NOW);
    }
    expect(practiceWeight(a!, state, NONE, NOW)).toBeGreaterThan(practiceWeight(b!, state, NONE, NOW));
    expect(practiceWeight(b!, state, new Set([b!.id]), NOW)).toBeCloseTo(practiceWeight(b!, state, NONE, NOW) + VOCAB_PRACTICE.missedBonus);
  });

  it('asks weak words more often', () => {
    const pool = WORDS.slice(0, 30);
    const missed = new Set(pool.slice(0, 5).map((w) => w.id));
    let weak = 0;
    let other = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const steps = buildPracticeRound({ pool, state: learn(pool), missed, forms: ['build'], now: NOW, rng: mulberry32(seed) });
      for (const id of wordIds(steps)) {
        if (missed.has(id)) weak += 1;
        else other += 1;
      }
    }
    // Five of thirty words would be a sixth (0.167) of the picks without the bonus.
    expect(weak / (weak + other)).toBeGreaterThan(0.19);
  });
});

describe('a round of practice', () => {
  const pool = WORDS.slice(0, 40);

  it('with every form on: ten steps, the forms in turn, one board in the middle', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const steps = round(PRACTICE_FORMS, pool, seed);
      expect(steps).toHaveLength(VOCAB_PRACTICE.roundSize);
      expect(steps.filter((s) => s.kind === 'pairs')).toHaveLength(1);
      // Six other forms over nine steps: each once or twice.
      for (const kind of ['build', 'gap'] as const) {
        const n = steps.filter((s) => s.kind === kind).length;
        expect(n).toBeGreaterThanOrEqual(1);
        expect(n).toBeLessThanOrEqual(2);
      }
      const forms = steps.flatMap((s) => (s.kind === 'question' ? [s.form] : []));
      expect(new Set(forms)).toEqual(new Set(['meaning', 'word', 'listen', 'type']));
      // The board is neither the first nor the last step.
      const at = steps.findIndex((s) => s.kind === 'pairs');
      expect(at).toBeGreaterThan(0);
      expect(at).toBeLessThan(steps.length - 1);
    }
  });

  it('with no form named, asks all of them', () => {
    const steps = round([], pool);
    expect(steps.some((s) => s.kind === 'pairs')).toBe(true);
    expect(steps.some((s) => s.kind === 'build')).toBe(true);
    expect(steps.some((s) => s.kind === 'question')).toBe(true);
  });

  it('asks only the forms switched on', () => {
    const steps = round(['meaning', 'type'], pool, 3);
    expect(steps).toHaveLength(VOCAB_PRACTICE.roundSize);
    expect(steps.every((s) => s.kind === 'question' && (s.form === 'meaning' || s.form === 'type'))).toBe(true);
    const withBoard = round(['build', 'pairs'], pool, 3);
    expect(withBoard.filter((s) => s.kind === 'pairs')).toHaveLength(1);
    expect(withBoard.filter((s) => s.kind === 'build')).toHaveLength(VOCAB_PRACTICE.roundSize - 1);
  });

  it('never asks a word twice in a row, even from a few words', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const steps = round(PRACTICE_FORMS, WORDS.slice(0, 4), seed).filter((s) => s.kind !== 'pairs');
      const ids = wordIds(steps);
      expect(ids).toHaveLength(VOCAB_PRACTICE.roundSize - 1);
      for (let i = 1; i < ids.length; i++) expect(ids[i]).not.toBe(ids[i - 1]);
    }
  });

  it('pairs alone: boards of five different words, none on two boards', () => {
    const steps = round(['pairs'], pool);
    expect(steps).toHaveLength(VOCAB_PRACTICE.pairBoards);
    for (const s of steps) expect(s.kind === 'pairs' && s.wordIds).toHaveLength(VOCAB_PRACTICE.pairSize);
    expect(new Set(wordIds(steps)).size).toBe(VOCAB_PRACTICE.pairSize * VOCAB_PRACTICE.pairBoards);
  });

  it('pairs alone: fewer boards from fewer words, and none from too few', () => {
    expect(round(['pairs'], WORDS.slice(0, 7))).toHaveLength(1);
    expect(wordIds(round(['pairs'], WORDS.slice(0, 4)))).toHaveLength(4);
    expect(round(['pairs'], WORDS.slice(0, 2))).toEqual([]);
  });

  it('one form alone: ten different words, or all there are', () => {
    for (const form of ['build', 'meaning', 'type'] as const) {
      const steps = round([form], pool);
      expect(steps).toHaveLength(VOCAB_PRACTICE.roundSize);
      expect(new Set(wordIds(steps)).size).toBe(VOCAB_PRACTICE.roundSize);
      expect(round([form], WORDS.slice(0, 6))).toHaveLength(6);
    }
    expect(round(['build'], pool).every((s) => s.kind === 'build')).toBe(true);
  });

  it('is empty without words', () => {
    for (const forms of [PRACTICE_FORMS, ['pairs'], ['build'], ['gap']] as const) expect(round(forms, [])).toEqual([]);
  });

  it('gaps go to words that have a sentence, each in one of its sentences', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const steps = round(['meaning', 'gap'], pool, seed);
      expect(steps).toHaveLength(VOCAB_PRACTICE.roundSize);
      const gaps = steps.flatMap((s) => (s.kind === 'gap' ? [s] : []));
      expect(gaps).toHaveLength(VOCAB_PRACTICE.roundSize / 2);
      for (const g of gaps) expect(GAPS.get(g.wordId)).toContain(g.sentenceId);
      // No word is asked as a gap twice, and none comes twice in a row.
      expect(new Set(gaps.map((g) => g.wordId)).size).toBe(gaps.length);
      const ids = wordIds(steps);
      for (let i = 1; i < ids.length; i++) expect(ids[i]).not.toBe(ids[i - 1]);
    }
  });

  it('gaps alone: only words with a sentence, as many as there are up to ten', () => {
    const steps = round(['gap'], pool);
    expect(steps.length).toBe(Math.min(VOCAB_PRACTICE.roundSize, pool.filter((w) => GAPS.has(w.id)).length));
    expect(steps.length).toBeGreaterThan(3);
    expect(steps.every((s) => s.kind === 'gap')).toBe(true);
    expect(new Set(wordIds(steps)).size).toBe(steps.length);
  });

  it('where few words have a sentence, their turns go to the other forms', () => {
    const one = new Map([[pool.find((w) => GAPS.has(w.id))!.id, ['sh-001']]]);
    for (let seed = 1; seed <= 20; seed++) {
      const steps = round(['meaning', 'gap'], pool, seed, one);
      expect(steps).toHaveLength(VOCAB_PRACTICE.roundSize);
      expect(steps.filter((s) => s.kind === 'gap')).toHaveLength(1);
    }
    // Without any, the form is as good as off.
    expect(round(['meaning', 'gap'], pool, 1, new Map()).every((s) => s.kind === 'question')).toBe(true);
    expect(round(['gap'], pool, 1, new Map())).toEqual([]);
    expect(buildPracticeRound({ pool, state: learn(pool), missed: NONE, forms: ['gap'], now: NOW, rng: mulberry32(1) })).toEqual([]);
  });

  it('brings a missed step back a few steps later, at most twice, and never a board', () => {
    const steps = round(['build'], pool);
    const once = withPracticeComeback(steps, 0);
    expect(once).toHaveLength(steps.length + 1);
    expect(once[1 + VOCAB.comebackGap]).toEqual({ ...steps[0], comebacks: 1 });
    const twice = withPracticeComeback(once, 1 + VOCAB.comebackGap);
    const again = twice.findIndex((s) => s.kind === 'build' && s.comebacks === 2);
    expect(again).toBeGreaterThan(1 + VOCAB.comebackGap);
    expect(withPracticeComeback(twice, again)).toEqual(twice);
    // Near the end it comes last.
    expect(withPracticeComeback(steps, steps.length - 1).at(-1)).toEqual({ ...steps.at(-1), comebacks: 1 });
    const boards = round(['pairs'], pool);
    expect(withPracticeComeback(boards, 0)).toEqual(boards);
  });
});

describe('pairs', () => {
  it('never puts two words with the same meaning on a board', () => {
    const a = WORDS[0]!;
    const twin: VocabWord = { ...WORDS[1]!, meaning: a.meaning };
    const [first, second] = pairBoards([a, twin, WORDS[2]!, WORDS[3]!, WORDS[4]!, WORDS[5]!, WORDS[6]!], 5, 2);
    expect(first).toContain(a);
    expect(first).not.toContain(twin);
    // The twin alone is no board.
    expect(second).toBeUndefined();
  });

  it('shows the meanings in another order than the words', () => {
    const ids = WORDS.slice(0, 5).map((w) => w.id);
    for (let seed = 1; seed <= 100; seed++) {
      const board = pairBoard(ids, mulberry32(seed));
      expect([...board.words].sort()).toEqual([...ids].sort());
      expect([...board.meanings].sort()).toEqual([...ids].sort());
      expect(board.meanings).not.toEqual(board.words);
    }
  });
});

describe('building a word', () => {
  it('splits a word into the units it is read by', () => {
    expect(wordUnits('がっこう')).toEqual(['が', 'っ', 'こ', 'う']);
    expect(wordUnits('きょう')).toEqual(['きょ', 'う']);
    expect(wordUnits('コーヒー')).toEqual(['コ', 'ー', 'ヒ', 'ー']);
  });

  it('offers the word’s own units and a few wrong ones, for every word', () => {
    for (const [i, w] of WORDS.entries()) {
      const tiles = buildTiles(w, mulberry32(i + 1));
      const units = wordUnits(w.kana);
      expect(tiles, w.kana).toHaveLength(units.length + VOCAB_PRACTICE.extraTiles);
      const left = tiles.map((t) => t.text);
      for (const unit of units) {
        expect(left, w.kana).toContain(unit);
        left.splice(left.indexOf(unit), 1);
      }
      // What is left over is wrong: none of them is a unit of the word, and no two are the same.
      expect(left.some((t) => units.includes(t)), w.kana).toBe(false);
      expect(new Set(left).size, w.kana).toBe(left.length);
      expect(new Set(tiles.map((t) => t.id)).size).toBe(tiles.length);
    }
  });

  it('takes the wrong tiles from kana easily mixed up with the word’s', () => {
    // えき: え has no look-alike, き has さ, ま (shape), ぎ (voiced), きゃ … (sound).
    const close = new Set(['さ', 'ま', 'ぎ', 'きゃ', 'きゅ', 'きょ', 'け', 'キ']);
    let hits = 0;
    for (let seed = 1; seed <= 50; seed++) {
      const wrong = buildTiles(word('えき'), mulberry32(seed)).map((t) => t.text).filter((t) => t !== 'え' && t !== 'き');
      if (wrong.some((t) => close.has(t))) hits += 1;
    }
    expect(hits).toBe(50);
  });

  it('keeps to the word’s script and to kana already met', () => {
    const hiragana = /^[ぁ-ゖ]+$/;
    const katakana = /^[ァ-ヺー]+$/;
    for (let seed = 1; seed <= 20; seed++) {
      for (const t of buildTiles(word('えき'), mulberry32(seed))) expect(t.text).toMatch(hiragana);
      for (const t of buildTiles(word('コーヒー'), mulberry32(seed))) expect(t.text).toMatch(katakana);
    }
    // Only the first three rows have been learned: the wrong tiles come from them.
    const known = new Set(KANA.filter((k) => ['h-a-row', 'h-ka-row', 'h-sa-row'].includes(k.setId)).map((k) => k.id));
    for (let seed = 1; seed <= 20; seed++) {
      for (const t of buildTiles(word('えき'), mulberry32(seed), known)) expect(known.has(KANA_BY_CHAR.get(t.text)!.id), t.text).toBe(true);
    }
  });

  it('grades the tiles in order', () => {
    const w = word('がっこう');
    expect(gradeBuild(w, ['が', 'っ', 'こ', 'う'])).toEqual({ correct: true, slots: [true, true, true, true] });
    expect(gradeBuild(w, ['か', 'っ', 'こ', 'う'])).toEqual({ correct: false, slots: [false, true, true, true] });
    expect(gradeBuild(w, ['が', 'こ', 'っ', 'う'])).toEqual({ correct: false, slots: [true, false, false, true] });
    expect(gradeBuild(w, ['が', 'っ']).correct).toBe(false);
    expect(gradeBuild(w, []).slots).toEqual([false, false, false, false]);
  });
});

describe('a sentence with the word missing', () => {
  const sentence = (id: string) => SENTENCES.find((s) => s.id === id)!;

  it('asks for a word only where it stands as a word of its own, in the sense meant', () => {
    // おちゃ in わたし は まいにち おちゃ を のみます.
    expect(fitsSentence(word('おちゃ'), sentence('sh-144'))).toBe(true);
    expect(fitsSentence(word('わたし'), sentence('sh-144'))).toBe(true);
    expect(fitsSentence(word('みず'), sentence('sh-144'))).toBe(false);
    // あめ is candy in the list; in あめ が ふって います it is rain.
    expect(word('あめ').meaning).toBe('candy');
    expect(fitsSentence(word('あめ'), sentence('sh-038'))).toBe(false);
    // A word listed in kana only is taken as it stands, however the sentence is written.
    const dare = SENTENCES.find((s) => s.kana.split(' ').includes('だれ'))!;
    expect(word('だれ').written).toBeUndefined();
    expect(fitsSentence(word('だれ'), dare)).toBe(true);
  });

  it('finds sentences for a good part of the list, each one readable', () => {
    // Every word that stands in a sentence, but for あめ.
    expect(GAPS.size).toBe(WORDS.filter((w) => SENTENCES.some((s) => s.kana.split(' ').includes(w.kana))).length - 1);
    expect(GAPS.size).toBeGreaterThan(130);
    for (const [id, sentences] of GAPS) {
      const w = WORDS.find((x) => x.id === id)!;
      for (const s of sentences) expect(gapParts(sentence(s), w).some((p) => p.gap), `${w.kana} in ${s}`).toBe(true);
    }
    // With only hiragana learned, no sentence with a loanword is offered.
    const hiragana = new Set(KANA.filter((k) => k.script === 'hiragana').map((k) => k.id));
    const some = gapSentences(WORDS, SENTENCES, hiragana);
    expect(some.size).toBeGreaterThan(0);
    expect(some.size).toBeLessThan(GAPS.size);
    expect([...some.values()].flat().every((id) => id.startsWith('sh-'))).toBe(true);
    expect(gapSentences(WORDS, SENTENCES, new Set()).size).toBe(0);
  });

  it('marks the word in the sentence', () => {
    expect(gapParts(sentence('sh-144'), word('おちゃ'))).toEqual([
      { text: 'わたし', gap: false },
      { text: 'は', gap: false },
      { text: 'まいにち', gap: false },
      { text: 'おちゃ', gap: true },
      { text: 'を', gap: false },
      { text: 'のみます', gap: false },
    ]);
  });

  it('offers four words, the right one among them and none from the sentence itself', () => {
    const s = sentence('sh-144');
    for (let seed = 1; seed <= 100; seed++) {
      const options = buildGapOptions(word('おちゃ'), s, WORDS, mulberry32(seed));
      expect(options).toHaveLength(4);
      expect(options.filter((o) => o.correct).map((o) => o.label)).toEqual(['おちゃ']);
      for (const o of options) if (!o.correct) expect(['わたし', 'まいにち']).not.toContain(o.label);
    }
  });
});

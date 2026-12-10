import { describe, expect, it } from 'vitest';
import { KANA } from '../data/kana.ts';
import { VOCABULARY } from '../data/vocabulary.ts';
import { VOCAB } from './config.ts';
import { mulberry32 } from './rng.ts';
import { toRomaji } from './romaji.ts';
import { RATING } from './scheduler.ts';
import { NOW, daysFrom } from './testing.ts';
import {
  EMPTY_VOCAB,
  type VocabWord,
  buildVocabOptions,
  buildVocabTest,
  cardId,
  changedCards,
  gradeTypedWord,
  isTyped,
  rateBuild,
  testForm,
  learnedWords,
  missedLast,
  missedWords,
  searchWords,
  vocabStateFrom,
  wordDue,
  wordStatus,
  vocabStats,
  dueCount,
  isReadable,
  isWordKnown,
  learnWord,
  learnedToday,
  nextWords,
  rateVocab,
  reviewVocab,
  spreadWords,
  vocabProgress,
} from './vocab.ts';
import { type VocabStep, checkSteps, teachSteps, testSteps, withComeback } from './vocabSession.ts';
import { requiredKanaIds } from './words.ts';

const WORDS: readonly VocabWord[] = VOCABULARY;
const ALL_KANA = new Set(KANA.map((k) => k.id));
const HIRAGANA = new Set(KANA.filter((k) => k.script === 'hiragana').map((k) => k.id));
const word = (id: string) => WORDS.find((w) => w.id === id)!;

describe('the vocabulary list', () => {
  it('has unique ids, strict romaji and lessons 1 to 18 in order', () => {
    expect(new Set(WORDS.map((w) => w.id)).size).toBe(WORDS.length);
    for (const w of WORDS) {
      expect(w.romaji, w.kana).toBe(toRomaji(w.kana));
      expect(() => requiredKanaIds(w.kana)).not.toThrow();
      expect(w.meaning).not.toBe('');
    }
    const lessons = WORDS.map((w) => w.lesson);
    expect([...lessons].sort((a, b) => a - b)).toEqual(lessons);
    expect(new Set(lessons).size).toBe(18);
  });

  it('never has two words with the same spelling', () => {
    expect(new Set(WORDS.map((w) => w.kana)).size).toBe(WORDS.length);
  });
});

describe('learning', () => {
  it('offers the next readable words in course order', () => {
    const first = nextWords(WORDS, EMPTY_VOCAB, ALL_KANA);
    expect(first).toEqual(WORDS.slice(0, VOCAB.batchSize));
    // With hiragana only, katakana words are passed over.
    const hira = nextWords(WORDS, EMPTY_VOCAB, HIRAGANA, 12);
    expect(hira.every((w) => isReadable(w, HIRAGANA))).toBe(true);
    expect(hira.some((w) => w.kana === 'プレゼント')).toBe(false);
    expect(nextWords(WORDS, EMPTY_VOCAB, new Set())).toEqual([]);
  });

  it('makes both cards, due at once, and skips learned words', () => {
    const state = learnWord(EMPTY_VOCAB, WORDS[0]!.id, NOW);
    expect(Object.keys(state.cards)).toEqual([cardId(WORDS[0]!.id, 'understand'), cardId(WORDS[0]!.id, 'produce')]);
    expect(dueCount(state, NOW)).toBe(2);
    expect(learnWord(state, WORDS[0]!.id, daysFrom(NOW, 1))).toBe(state);
    expect(nextWords(WORDS, state, ALL_KANA)[0]).toBe(WORDS[1]);
    expect(learnedToday(state, NOW)).toBe(1);
    expect(learnedToday(state, daysFrom(NOW, 1))).toBe(0);
  });
});

describe('reviewing', () => {
  it('rates like the kana cards: never Easy, slow is Hard', () => {
    expect(rateVocab('understand', false, 500)).toBe(RATING.Again);
    expect(rateVocab('understand', true, VOCAB.slowMs.understand)).toBe(RATING.Good);
    expect(rateVocab('understand', true, VOCAB.slowMs.understand + 1)).toBe(RATING.Hard);
    expect(rateVocab('produce', true, VOCAB.slowMs.understand + 1)).toBe(RATING.Good);
  });

  it('moves a reviewed card into the future and leaves the other side alone', () => {
    const id = WORDS[0]!.id;
    const learned = learnWord(EMPTY_VOCAB, id, NOW);
    const state = reviewVocab(learned, id, 'understand', RATING.Good, NOW);
    expect(dueCount(state, NOW)).toBe(1);
    expect(state.cards[cardId(id, 'produce')]).toBe(learned.cards[cardId(id, 'produce')]);
    expect(buildVocabTest(state, NOW).map((c) => c.side)).toEqual(['produce']);
    expect(dueCount(state, daysFrom(NOW, 30))).toBe(2);
  });

  it('counts a word as known once both cards are solid', () => {
    const id = WORDS[0]!.id;
    let state = learnWord(EMPTY_VOCAB, id, NOW);
    expect(isWordKnown(state, id)).toBe(false);
    let now = NOW;
    for (let i = 0; i < 6; i++) {
      for (const side of ['understand', 'produce'] as const) state = reviewVocab(state, id, side, RATING.Good, now);
      now = new Date(Math.max(...Object.values(state.cards).map((c) => new Date(c.fsrs.due).getTime())));
    }
    expect(isWordKnown(state, id)).toBe(true);
    expect(vocabProgress(WORDS, state)).toEqual({ total: WORDS.length, learned: 1, known: 1 });
  });

  it('caps a test and keeps a word’s two cards apart', () => {
    let state = EMPTY_VOCAB;
    for (const w of WORDS.slice(0, 40)) state = learnWord(state, w.id, NOW);
    const test = buildVocabTest(state, NOW);
    expect(test).toHaveLength(VOCAB.testSize);
    for (let i = 1; i < test.length; i++) expect(test[i]!.wordId).not.toBe(test[i - 1]!.wordId);
    expect(spreadWords([{ wordId: 'a' }, { wordId: 'a' }, { wordId: 'b' }]).map((c) => c.wordId)).toEqual(['a', 'b', 'a']);
    expect(spreadWords([{ wordId: 'a' }, { wordId: 'a' }])).toHaveLength(2);
  });
});

describe('answer choices', () => {
  it('gives four different choices with one right answer', () => {
    for (const side of ['understand', 'produce'] as const) {
      for (let seed = 1; seed <= 40; seed++) {
        const target = WORDS[(seed * 13) % WORDS.length]!;
        const options = buildVocabOptions(target, side, WORDS, mulberry32(seed));
        expect(options).toHaveLength(4);
        expect(new Set(options.map((o) => o.label)).size).toBe(4);
        expect(options.filter((o) => o.correct).map((o) => o.wordId)).toEqual([target.id]);
      }
    }
  });

  it('never offers another word that would also be right', () => {
    // キッチン and だいどころ are both "kitchen".
    const kitchen = word('wk-kitchin');
    for (let seed = 1; seed <= 60; seed++) {
      const produce = buildVocabOptions(kitchen, 'produce', WORDS, mulberry32(seed));
      expect(produce.map((o) => o.label)).not.toContain('だいどころ');
      const understand = buildVocabOptions(kitchen, 'understand', WORDS, mulberry32(seed));
      expect(understand.filter((o) => o.label === 'kitchen')).toHaveLength(1);
    }
  });

  it('draws wrong words only from the pool, and makes do with a small one', () => {
    const pool = WORDS.slice(0, 3);
    const options = buildVocabOptions(pool[0]!, 'produce', pool, mulberry32(3));
    expect(options).toHaveLength(3);
    expect(options.every((o) => pool.some((w) => w.id === o.wordId))).toBe(true);
    expect(buildVocabOptions(pool[0]!, 'produce', [pool[0]!], mulberry32(3))).toHaveLength(1);
  });

  it('prefers the word’s own lesson and kind for some of the wrong ones', () => {
    const target = word('wh-kasu'); // to lend, lesson 10
    let close = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const options = buildVocabOptions(target, 'understand', WORDS, mulberry32(seed));
      if (options.some((o) => !o.correct && o.label.startsWith('to '))) close++;
    }
    expect(close).toBeGreaterThan(80);
  });
});

describe('sessions', () => {
  const batch = WORDS.slice(0, 5);
  const ids = (steps: VocabStep[], kind: string, side?: string) =>
    steps.filter((s) => s.kind === kind && (side === undefined || (s.kind === 'question' && s.side === side))).map((s) => s.wordId);

  it('checks every word of the batch first', () => {
    expect(checkSteps(batch)).toEqual(batch.map((w) => ({ kind: 'check', wordId: w.id })));
  });

  it('shows the unknown words in small groups, then asks every word the other way', () => {
    const steps = teachSteps(batch, new Set(), mulberry32(1));
    expect(steps.slice(0, 3).map((s) => s.kind)).toEqual(['intro', 'intro', 'intro']);
    expect(steps.slice(3, 6).every((s) => s.kind === 'question' && s.side === 'understand')).toBe(true);
    expect(steps.slice(6, 8).map((s) => s.kind)).toEqual(['intro', 'intro']);
    expect(ids(steps, 'question', 'understand').sort()).toEqual(batch.map((w) => w.id).sort());
    expect(ids(steps, 'question', 'produce').sort()).toEqual(batch.map((w) => w.id).sort());
    expect(steps.slice(-5).every((s) => s.kind === 'question' && s.side === 'produce')).toBe(true);
    // A word is never shown and asked in the very next step.
    for (let i = 1; i < steps.length; i++) if (steps[i - 1]!.kind === 'intro' && steps[i]!.kind === 'question') expect(steps[i]!.wordId).not.toBe(steps[i - 1]!.wordId);
  });

  it('skips showing and the meaning question for words known in the check', () => {
    const known = new Set([batch[0]!.id, batch[3]!.id]);
    const steps = teachSteps(batch, known, mulberry32(2));
    expect(ids(steps, 'intro')).toEqual([batch[1]!.id, batch[2]!.id, batch[4]!.id]);
    expect(ids(steps, 'question', 'understand').some((id) => known.has(id))).toBe(false);
    expect(ids(steps, 'question', 'produce')).toHaveLength(5);
    // Everything known: only the other direction is left.
    expect(teachSteps(batch, new Set(batch.map((w) => w.id)), mulberry32(2)).every((s) => s.kind === 'question' && s.side === 'produce')).toBe(true);
  });

  it('brings a missed question back a few steps later, ungraded, at most twice', () => {
    const steps = testSteps(buildVocabTest(batch.reduce((s, w) => learnWord(s, w.id, NOW), EMPTY_VOCAB), NOW));
    expect(steps).toHaveLength(10);
    const once = withComeback(steps, 0);
    expect(once).toHaveLength(11);
    expect(once[1 + VOCAB.comebackGap]).toEqual({ ...steps[0], graded: false, comebacks: 1 });
    const twice = withComeback(once, 1 + VOCAB.comebackGap);
    expect(twice).toHaveLength(12);
    const third = twice.findIndex((s) => s.kind === 'question' && s.comebacks === 2);
    expect(withComeback(twice, third)).toHaveLength(12);
    // Near the end it goes last.
    expect(withComeback(steps, 9).at(-1)).toMatchObject({ wordId: steps[9]!.wordId, graded: false });
  });
});

describe('stored cards', () => {
  it('round-trips through records, and stores only what changed', () => {
    const id = WORDS[0]!.id;
    const learned = learnWord(EMPTY_VOCAB, id, NOW);
    const records = changedCards(EMPTY_VOCAB, learned);
    expect(records.map((r) => r.id)).toEqual([cardId(id, 'understand'), cardId(id, 'produce')]);
    expect(records.every((r) => r.createdAt === NOW.toISOString())).toBe(true);
    expect(vocabStateFrom(records.map((r) => ({ ...r, updatedAt: r.createdAt })))).toEqual(learned);
    const reviewed = reviewVocab(learned, id, 'produce', RATING.Good, daysFrom(NOW, 1));
    expect(changedCards(learned, reviewed).map((r) => r.id)).toEqual([cardId(id, 'produce')]);
    expect(changedCards(reviewed, reviewed)).toEqual([]);
  });
});

describe('typing the word', () => {
  it('starts once the card is in review with a few days of stability', () => {
    const id = WORDS[0]!.id;
    let state = learnWord(EMPTY_VOCAB, id, NOW);
    expect(isTyped(state.cards[cardId(id, 'produce')])).toBe(false);
    let now = NOW;
    const forms: string[] = [];
    for (let i = 0; i < 6; i++) {
      forms.push(testForm(state.cards[cardId(id, 'produce')]));
      state = reviewVocab(state, id, 'produce', RATING.Good, now);
      now = new Date(state.cards[cardId(id, 'produce')]!.fsrs.due);
    }
    // Harder as the card gets stronger: picked while it is new, built once it is in review, then typed.
    expect(forms.slice(0, 2)).toEqual(['pick', 'pick']);
    expect(forms).toContain('build');
    expect(forms.at(-1)).toBe('type');
    expect(forms.join()).toMatch(/^(pick,)+(build,)+(type,?)+$/);
    expect(state.cards[cardId(id, 'produce')]!.fsrs.stability).toBeGreaterThanOrEqual(VOCAB.typeFromDays);
    expect(isTyped(state.cards[cardId(id, 'produce')])).toBe(true);
    // Meanings are always picked.
    expect(isTyped({ ...state.cards[cardId(id, 'produce')]!, side: 'understand' })).toBe(false);
    expect(testForm({ ...state.cards[cardId(id, 'produce')]!, side: 'understand' })).toBe('pick');
    expect(testForm(undefined)).toBe('pick');
  });

  it('builds a word missed in review again, and picks it while it is relearned', () => {
    const id = WORDS[0]!.id;
    let state = learnWord(EMPTY_VOCAB, id, NOW);
    let now = NOW;
    for (let i = 0; i < 6; i++) {
      state = reviewVocab(state, id, 'produce', RATING.Good, now);
      now = new Date(state.cards[cardId(id, 'produce')]!.fsrs.due);
    }
    state = reviewVocab(state, id, 'produce', RATING.Again, now);
    expect(state.cards[cardId(id, 'produce')]!.fsrs.state).toBe('Relearning');
    expect(testForm(state.cards[cardId(id, 'produce')])).toBe('pick');
  });

  it('rates a built word by its length', () => {
    const short = { kana: 'ねこ' };
    const long = { kana: 'としょかん' };
    expect(rateBuild(short, false, 500)).toBe(RATING.Again);
    const limit = (units: number) => VOCAB.buildSlowMs.base + VOCAB.buildSlowMs.perTile * units;
    expect(rateBuild(short, true, limit(2))).toBe(RATING.Good);
    expect(rateBuild(short, true, limit(2) + 1)).toBe(RATING.Hard);
    // としょかん is four tiles (しょ is one): the same time is fine for it.
    expect(rateBuild(long, true, limit(2) + 1)).toBe(RATING.Good);
    expect(rateBuild(long, true, limit(4) + 1)).toBe(RATING.Hard);
  });

  it('grades like typed words, and accepts another word with the same meaning', () => {
    const kitchen = word('wk-kitchin');
    expect(gradeTypedWord(kitchen, ' Kitchin ', WORDS)).toMatchObject({ correct: true, exact: true, rating: RATING.Good });
    expect(gradeTypedWord(kitchen, 'kitchim', WORDS)).toMatchObject({ correct: true, exact: false, rating: RATING.Hard });
    expect(gradeTypedWord(kitchen, 'daidokoro', WORDS)).toMatchObject({ correct: true, rating: RATING.Good, other: { kana: 'だいどころ' } });
    expect(gradeTypedWord(kitchen, 'heya', WORDS)).toMatchObject({ correct: false, rating: RATING.Again });
    expect(gradeTypedWord(kitchen, '', WORDS).correct).toBe(false);
  });
});

describe('stats', () => {
  it('counts learned and solid words, and the recent answers', () => {
    const state = learnWord(learnWord(EMPTY_VOCAB, WORDS[0]!.id, NOW), WORDS[1]!.id, NOW);
    const reviews = [
      { correct: true, reviewedAt: NOW.toISOString() },
      { correct: false, reviewedAt: daysFrom(NOW, -2).toISOString() },
      { correct: true, reviewedAt: daysFrom(NOW, -40).toISOString() },
    ];
    expect(vocabStats(WORDS, state, reviews, NOW, 30)).toEqual({ total: WORDS.length, learned: 2, solid: 0, reviews: 2, accuracy: 0.5 });
    expect(vocabStats(WORDS, EMPTY_VOCAB, [], NOW, 30).accuracy).toBeNull();
  });
});

describe('typed questions in a test', () => {
  it('marks the cards that are typed when the test is built', () => {
    const [a, b] = [WORDS[0]!.id, WORDS[1]!.id];
    let state = learnWord(learnWord(EMPTY_VOCAB, a, NOW), b, NOW);
    let now = NOW;
    for (let i = 0; i < 6; i++) {
      state = reviewVocab(reviewVocab(state, a, 'produce', RATING.Good, now), a, 'understand', RATING.Good, now);
      now = new Date(state.cards[cardId(a, 'produce')]!.fsrs.due);
    }
    const steps = testSteps(buildVocabTest(state, daysFrom(now, 60)));
    const typed = steps.filter((s) => s.kind === 'question' && s.form === 'type');
    expect(typed).toEqual([{ kind: 'question', wordId: a, side: 'produce', graded: true, comebacks: 0, form: 'type' }]);
    // A typed question that is missed comes back typed.
    const at = steps.indexOf(typed[0]!);
    expect(withComeback(steps, at).filter((s) => s.kind === 'question' && s.form === 'type')).toHaveLength(2);
  });

  it('marks the cards that are built: in review, not yet typed', () => {
    const [a, b] = [WORDS[0]!.id, WORDS[1]!.id];
    let state = learnWord(learnWord(EMPTY_VOCAB, a, NOW), b, NOW);
    // a: through its learning steps and due for the first time in review. b: still new.
    let now = NOW;
    while (state.cards[cardId(a, 'produce')]!.fsrs.state !== 'Review') {
      state = reviewVocab(reviewVocab(state, a, 'produce', RATING.Good, now), a, 'understand', RATING.Good, now);
      now = new Date(state.cards[cardId(a, 'produce')]!.fsrs.due);
    }
    expect(state.cards[cardId(a, 'produce')]!.fsrs.stability).toBeLessThan(VOCAB.typeFromDays);
    const steps = testSteps(buildVocabTest(state, now));
    const forms = Object.fromEntries(steps.map((s) => [`${s.wordId}:${s.kind === 'question' ? s.side : ''}`, s.kind === 'question' ? (s.form ?? 'pick') : '']));
    expect(forms).toEqual({ [`${a}:produce`]: 'build', [`${a}:understand`]: 'pick', [`${b}:produce`]: 'pick', [`${b}:understand`]: 'pick' });
    // A built question that is missed comes back built, ungraded.
    const at = steps.findIndex((s) => s.kind === 'question' && s.form === 'build');
    expect(withComeback(steps, at).filter((s) => s.kind === 'question' && s.form === 'build')).toMatchObject([{ graded: true }, { graded: false }]);
  });
});

describe('the word list', () => {
  const [a, b, c] = [WORDS[0]!, WORDS[1]!, WORDS[2]!];

  it('gives every word a status', () => {
    const everyKana = new Set(WORDS.flatMap((w) => requiredKanaIds(w.kana)));
    let state = learnWord(EMPTY_VOCAB, a.id, NOW);
    expect(wordStatus(a, state, everyKana)).toBe('learning');
    expect(wordStatus(b, state, everyKana)).toBe('new');
    expect(wordStatus(b, state, new Set())).toBe('locked');
    let now = NOW;
    for (let i = 0; i < 6; i++) {
      state = reviewVocab(reviewVocab(state, a.id, 'produce', RATING.Good, now), a.id, 'understand', RATING.Good, now);
      now = new Date(state.cards[cardId(a.id, 'produce')]!.fsrs.due);
    }
    expect(wordStatus(a, state, everyKana)).toBe('solid');
  });

  it('knows when a word is asked next: the earlier of its cards', () => {
    const state = reviewVocab(learnWord(EMPTY_VOCAB, a.id, NOW), a.id, 'understand', RATING.Good, NOW);
    expect(wordDue(state, a.id)).toEqual(NOW);
    expect(wordDue(state, b.id)).toBeNull();
  });

  it('lists the learned words, those missed last time first, then the newest', () => {
    let state = learnWord(EMPTY_VOCAB, a.id, NOW);
    state = learnWord(state, b.id, daysFrom(NOW, 1));
    state = learnWord(state, c.id, daysFrom(NOW, 2));
    const review = (word: VocabWord, side: 'understand' | 'produce', correct: boolean, day: number) => ({
      cardId: cardId(word.id, side),
      wordId: word.id,
      correct,
      reviewedAt: daysFrom(NOW, day).toISOString(),
    });
    // a: missed, then right again. b: its latest answer on one card is wrong.
    const missed = missedLast([review(a, 'produce', false, 1), review(a, 'produce', true, 2), review(b, 'understand', true, 2), review(b, 'produce', false, 2)]);
    expect([...missed]).toEqual([b.id]);
    expect(learnedWords(WORDS, state, missed).map((w) => w.id)).toEqual([b.id, c.id, a.id]);
    expect(learnedWords(WORDS, state, new Set()).map((w) => w.id)).toEqual([c.id, b.id, a.id]);

    // Practice: a miss marks the word until a test answers it right; a later miss marks it again.
    const reviews = [review(a, 'produce', true, 2), review(c, 'understand', true, 1)];
    const miss = (word: VocabWord, day: number) => ({ wordId: word.id, at: daysFrom(NOW, day).toISOString() });
    expect([...missedWords(reviews, [miss(a, 1)])]).toEqual([]);
    expect([...missedWords(reviews, [miss(a, 3), miss(c, 3), miss(c, 4)])].sort()).toEqual([a.id, c.id].sort());
    expect([...missedWords([], [miss(b, 0)])]).toEqual([b.id]);
    // Together with the words missed in the last test.
    expect([...missedWords([review(b, 'produce', false, 2)], [miss(a, 1)])].sort()).toEqual([a.id, b.id].sort());
  });

  it('finds words by meaning, romaji, kana or written form, best matches first', () => {
    expect(searchWords(WORDS, '  ')).toEqual([]);
    expect(searchWords(WORDS, 'kitchen').map((w) => w.kana).sort()).toEqual(['だいどころ', 'キッチン'].sort());
    expect(searchWords(WORDS, 'daidokoro')[0]!.kana).toBe('だいどころ');
    expect(searchWords(WORDS, 'だいど')[0]!.kana).toBe('だいどころ');
    expect(searchWords(WORDS, '台所')[0]!.kana).toBe('だいどころ');
    // "eat" finds "to eat" before words that only contain the letters.
    expect(searchWords(WORDS, 'eat')[0]!.meaning).toBe('to eat');
    expect(searchWords(WORDS, 'eat').map((w) => w.meaning)).not.toContain('weather');
    expect(searchWords(WORDS, 'good mo')[0]!.meaning).toBe('good morning');
    expect(searchWords(WORDS, 'zzzz')).toEqual([]);
  });
});

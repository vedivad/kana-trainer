import { describe, expect, it } from 'vitest';
import { ANSWER_FROM, THINGS, askedConcept, buildCourseRound, frameEnglish, frameText, gapConcepts, gapsLineUp, makeFrame, pointingWord, scopeOf, shownWhere } from './coursePractice.ts';
import { buildTiles, demonstrativeWhy, gapsOf, gradeBuild, parseMarked } from './lesson.ts';
import { PRICE_RANGE, confusablePrices, drawPrice, formatPrice, priceKana, regularPrice, regularPriceWhy, unchangedPrices } from './price.ts';
import { mulberry32 } from './rng.ts';

describe('word gaps', () => {
  it('stand for a word, with what follows it as its tail', () => {
    expect(parseMarked('[これ]は ほんです')[0]).toEqual({ kana: '', answers: ['これ'], tail: 'は' });
    expect(parseMarked('これは [なん]ですか')[1]).toEqual({ kana: '', answers: ['なん'], tail: 'ですか' });
    expect(parseMarked('わたし[の] ほんです')[0]).toEqual({ kana: 'わたし', answers: ['の'] });
  });

  it('explain the wrong pointing word, by place and by whether a noun follows', () => {
    expect(demonstrativeWhy('それ', 'これ')).toContain('near you');
    expect(demonstrativeWhy('これ', 'この')).toContain('この');
    expect(demonstrativeWhy('この', 'これ')).toContain('needs a noun');
    expect(demonstrativeWhy('なん', 'だれ')).toContain('だれ');
    expect(demonstrativeWhy('は', 'の')).toBeNull();
  });

  it('keep この and の right before their noun in a build', () => {
    const text = 'この かさ[は] わたし[の] ほん[です]';
    const tiles = buildTiles(text, []);
    const at = (t: string) => tiles.find((x) => x.text === t)!;
    expect(gradeBuild(text, tiles).correct).toBe(true);
    // かさは この わたしの ほんです: この stands apart from かさ.
    const loose = [at('かさ'), at('は'), at('この'), at('わたし'), at('の'), at('ほん'), at('です')];
    expect(gradeBuild(text, loose).correct).toBe(false);
    expect(gradeBuild(text, loose).loose).toEqual([{ word: 'この', next: 'かさ' }]);
  });
});

describe('prices', () => {
  it('are said with the sound changes of hundreds and thousands', () => {
    expect(priceKana(100)).toBe('ひゃくえん');
    expect(priceKana(300)).toBe('さんびゃくえん');
    expect(priceKana(800)).toBe('はっぴゃくえん');
    expect(priceKana(1500)).toBe('せんごひゃくえん');
    expect(priceKana(3000)).toBe('さんぜんえん');
    expect(priceKana(8600)).toBe('はっせんろっぴゃくえん');
    expect(formatPrice(3800)).toBe('¥3,800');
  });

  it('know the form a sound change isn’t', () => {
    expect(regularPrice(300)).toBe('さんひゃくえん');
    expect(regularPrice(8000)).toBe('はちせんえん');
    expect(regularPrice(500)).toBeNull();
    expect(regularPriceWhy(600)).toBe('600 is ろっぴゃく, not ろくひゃく.');
    expect(unchangedPrices(3600)).toEqual([
      { kana: 'さんせんろっぴゃくえん', why: '3,000 is さんぜん, not さんせん.' },
      { kana: 'さんぜんろくひゃくえん', why: '600 is ろっぴゃく, not ろくひゃく.' },
      { kana: 'さんせんろくひゃくえん', why: '3,000 is さんぜん, not さんせん. 600 is ろっぴゃく, not ろくひゃく.' },
    ]);
    expect(unchangedPrices(500)).toEqual([]);
  });

  it('are taken for hundreds and thousands, and swapped digits', () => {
    expect(confusablePrices(300)).toContain(3000);
    expect(confusablePrices(3000)).toContain(300);
    expect(confusablePrices(1500)).toContain(5100);
    for (let n = PRICE_RANGE.min; n <= PRICE_RANGE.max; n += PRICE_RANGE.step) {
      for (const m of confusablePrices(n)) {
        expect(m).not.toBe(n);
        expect(m).toBeGreaterThanOrEqual(PRICE_RANGE.min);
        expect(m).toBeLessThanOrEqual(PRICE_RANGE.max);
      }
      expect(confusablePrices(n).length, `${n}`).toBeGreaterThan(0);
    }
  });

  it('are drawn in range, about half with a sound change', () => {
    const rng = mulberry32(3);
    const drawn = Array.from({ length: 2000 }, () => drawPrice(rng));
    for (const n of drawn) expect(n % 100 === 0 && n >= 100 && n <= 9900).toBe(true);
    const changed = drawn.filter((n) => regularPrice(n) !== null).length / drawn.length;
    expect(changed).toBeGreaterThan(0.55);
    expect(changed).toBeLessThan(0.85);
  });
});

describe('sentences about things', () => {
  const PATTERNS = ['this', 'whose', 'mine', 'thisOne', 'thatPerson', 'what', 'whoIs', 'whoseIs', 'price', 'howMuch'] as const;

  it('agree in Japanese and English, and their gaps line up', () => {
    const scope = scopeOf('things-ikura');
    for (const pattern of PATTERNS) {
      for (let seed = 0; seed < 40; seed++) {
        const f = makeFrame(pattern, scope, mulberry32(seed));
        const t = f.thing!;
        const text = frameText(f);
        const en = frameEnglish(f);
        expect(gapsLineUp(f), text).toBe(true);
        expect(en, text).toMatch(/^[A-Z].*[.?]$/);
        expect(text.startsWith(pointingWord(t.at, t.noun !== undefined)), text).toBe(true);
        expect(en.toLowerCase(), text).toContain(t.at === 'near' ? 'this' : 'that');
        expect(en.includes('over there'), text).toBe(t.at === 'far');
        if (t.asks || t.howMuch) expect(text.endsWith('ですか'), text).toBe(true);
        if (t.price !== undefined && !t.howMuch) expect(en, text).toContain(formatPrice(t.price));
        expect(en, text).not.toMatch(/\ba [aeiouAEIOU]/);
      }
    }
  });

  it('point with a word of their own for a person (あの ひと) and a thing', () => {
    const f = makeFrame('thatPerson', scopeOf('things-kono'), mulberry32(1));
    expect(gapConcepts(f)[0]).toMatch(/^(kono|sono|ano):/);
    expect(THINGS.every((t) => !t.person)).toBe(true);
  });

  it('are answered from where you are: これ and それ turn round, あれ stays', () => {
    let answers = 0;
    for (let seed = 0; seed < 80; seed++) {
      for (const q of buildCourseRound({ point: 'things-nan-dare', rng: mulberry32(seed) })) {
        if (q.kind !== 'answer' || !q.frame.thing) continue;
        answers++;
        const t = q.frame.thing;
        const right = q.options.find((o) => o.right)!;
        expect(right.text.startsWith(pointingWord(ANSWER_FROM[t.at], t.noun !== undefined)), right.text).toBe(true);
        expect(q.options).toHaveLength(3);
        for (const o of q.options) if (!o.right) expect(o.why, o.text).toBeTruthy();
        expect(shownWhere(q)!.at).toBe(ANSWER_FROM[t.at]);
        expect(askedConcept(q)).toMatch(/^(ko|so|a|kono|sono|ano):/);
      }
    }
    expect(answers).toBeGreaterThan(100);
  });

  it('ask the pointing word or the price when typed, and only prices in the price round', () => {
    for (let seed = 0; seed < 40; seed++) {
      for (const q of buildCourseRound({ point: 'things-kono', rng: mulberry32(seed) })) {
        if (q.kind !== 'type' || !q.frame.thing) continue;
        const t = q.frame.thing;
        expect(q.answer).toBe(pointingWord(t.at, t.noun !== undefined));
        expect(q.shown.startsWith('＿')).toBe(true);
        expect(Object.keys(q.why ?? {})).toHaveLength(5);
      }
      const prices = buildCourseRound({ point: 'things-ikura', rng: mulberry32(seed) });
      for (const q of prices) {
        expect(q.frame.thing?.price, frameText(q.frame)).toBeDefined();
        expect(askedConcept(q)).toBe('price:say');
        if (q.kind === 'type') {
          expect(q.answer).toBe(priceKana(q.frame.thing!.price!));
          expect(Object.keys(q.why ?? {})).not.toContain(q.answer);
        }
        if (q.kind === 'answer') expect(q.options.find((o) => o.right)!.text).toBe(`${priceKana(q.frame.thing!.price!)}[です]`);
      }
    }
  });

  it('build with one pointing word among others, and no drawing that gives a meaning away', () => {
    for (let seed = 0; seed < 40; seed++) {
      for (const q of buildCourseRound({ point: 'things-kore', rng: mulberry32(seed) })) {
        if (!q.frame.thing) continue;
        if (q.kind === 'meaning') expect(shownWhere(q)).toBeNull();
        if (q.kind === 'build') {
          expect(q.extraWords.length).toBeGreaterThan(0);
          expect(q.extraWords).not.toContain(pointingWord(q.frame.thing.at, false));
          expect(gradeBuild(q.ja, buildTiles(q.ja, [])).correct, q.ja).toBe(true);
        }
        if (q.kind === 'fill') expect(gapsOf(q.ja).length).toBeGreaterThan(0);
      }
    }
  });
});

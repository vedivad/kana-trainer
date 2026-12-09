import { describe, expect, it } from 'vitest';
import {
  type AdjectiveForm,
  type AdjectiveQuestion,
  ADJECTIVES_ALL,
  ADJECTIVE_FORMS,
  ADJECTIVE_LEVELS,
  DEGREE_CUES,
  FORM_INFO,
  IRREGULAR_KEY,
  LEVEL_SCOPE,
  TIME_CUES,
  adjectiveById,
  conjugate,
  gradeAdjective,
  pickAdjectiveRound,
  questionKeys,
} from './adjectives.ts';
import { ADJECTIVES } from './config.ts';
import { mulberry32 } from './rng.ts';

const adj = (id: string) => adjectiveById(id)!;
const forms = (id: string) => ADJECTIVE_FORMS.map((f) => conjugate(adj(id), f).romaji);
const change = (id: string, target: AdjectiveForm): AdjectiveQuestion => ({ mode: 'change', adjective: adj(id), target, from: 'now', time: null, degree: null });
const sentence = (id: string, target: AdjectiveForm, time: string | null, degree: string | null): AdjectiveQuestion => ({
  mode: 'sentence',
  adjective: adj(id),
  target,
  from: null,
  time: [...TIME_CUES.now, ...TIME_CUES.past].find((c) => c.key === time) ?? null,
  degree: [...DEGREE_CUES.negative, ...DEGREE_CUES.positive].find((c) => c.key === degree) ?? null,
});

describe('the adjectives', () => {
  it('are the course’s two lists, in hiragana, with unique ids', () => {
    expect(ADJECTIVES_ALL.filter((a) => a.kind === 'i')).toHaveLength(20);
    expect(ADJECTIVES_ALL.filter((a) => a.kind === 'na')).toHaveLength(7);
    expect(new Set(ADJECTIVES_ALL.map((a) => a.id)).size).toBe(ADJECTIVES_ALL.length);
    for (const a of ADJECTIVES_ALL) {
      expect(`${a.kana}${a.topic.kana}`, a.id).toMatch(/^[ぁ-ゖ ]+$/);
      if (a.kind === 'i') expect(a.kana.endsWith('い'), a.id).toBe(true);
    }
    expect(ADJECTIVES_ALL.filter((a) => a.irregular).map((a) => a.kana)).toEqual(['いい', 'かっこいい']);
  });
});

describe('forms', () => {
  it('い-adjectives change their own ending and keep です', () => {
    expect(forms('samui')).toEqual(['samui desu', 'samukunai desu', 'samukatta desu', 'samukunakatta desu']);
    expect(conjugate(adj('takai'), 'pastNegative')).toMatchObject({ kana: 'たかくなかったです', head: 'たか', change: 'くなかった', tail: 'です', written: '高くなかったです', meaning: 'wasn’t expensive' });
  });

  it('な-adjectives stay as they are and です changes', () => {
    expect(forms('kirei')).toEqual(['kirei desu', 'kirei janai desu', 'kirei deshita', 'kirei janakatta desu']);
    expect(conjugate(adj('hima'), 'past')).toMatchObject({ kana: 'ひまでした', head: 'ひま', change: 'でした', tail: '', written: '暇でした', meaning: 'was free' });
  });

  it('いい and かっこいい are built on よ outside the plain form', () => {
    expect(forms('ii')).toEqual(['ii desu', 'yokunai desu', 'yokatta desu', 'yokunakatta desu']);
    expect(forms('kakkoii')).toEqual(['kakkoii desu', 'kakkoyokunai desu', 'kakkoyokatta desu', 'kakkoyokunakatta desu']);
    expect(conjugate(adj('ii'), 'negative')).toMatchObject({ head: '', change: 'よくない', written: 'よくないです' });
  });
});

describe('rounds', () => {
  it('stay inside the level’s kinds and forms, without repeats', () => {
    for (const level of ADJECTIVE_LEVELS) {
      const { kinds, forms: allowed } = LEVEL_SCOPE[level];
      for (let seed = 1; seed <= 20; seed++) {
        const round = pickAdjectiveRound({ level, attempts: [], rng: mulberry32(seed) });
        expect(round, level).toHaveLength(ADJECTIVES.roundSize);
        expect(new Set(round.map((q) => `${q.adjective.id}:${q.target}`)).size).toBe(round.length);
        for (const q of round) {
          expect(kinds, level).toContain(q.adjective.kind);
          expect(allowed, level).toContain(q.target);
          if (q.mode === 'change') expect(q.from).not.toBe(q.target);
        }
      }
    }
  });

  it('give sentences the cue words their form needs, and none that contradict it', () => {
    const past = new Set(TIME_CUES.past.map((c) => c.key));
    const negative = new Set(DEGREE_CUES.negative.map((c) => c.key));
    let sentences = 0;
    for (let seed = 1; seed <= 60; seed++) {
      for (const q of pickAdjectiveRound({ level: 'mixed', attempts: [], rng: mulberry32(seed) })) {
        if (q.mode !== 'sentence') continue;
        sentences++;
        expect(q.time !== null && past.has(q.time.key)).toBe(FORM_INFO[q.target].past);
        expect(q.degree !== null && negative.has(q.degree.key)).toBe(FORM_INFO[q.target].negative);
      }
    }
    expect(sentences).toBeGreaterThan(200);
  });

  it('ask a form missed lately more often', () => {
    const count = (attempts: { keys: string[]; missed: string[]; at: string }[]) => {
      let n = 0;
      for (let seed = 1; seed <= 80; seed++) n += pickAdjectiveRound({ level: 'mixed', attempts, rng: mulberry32(seed) }).filter((q) => q.adjective.kind === 'na' && q.target === 'past').length;
      return n;
    };
    const missed = [{ keys: ['form:na:past'], missed: ['form:na:past'], at: '2026-01-01T00:00:00.000Z' }];
    expect(count(missed)).toBeGreaterThan(count([]) * 1.5);
  });
});

describe('grading', () => {
  it('takes the exact form, with free spacing', () => {
    expect(gradeAdjective('takakunai desu', change('takai', 'negative'))).toMatchObject({ correct: true, note: null, missed: [] });
    expect(gradeAdjective(' Taka kunai desu ', change('takai', 'negative')).correct).toBe(true);
    expect(gradeAdjective('hima janakatta desu', change('hima', 'pastNegative')).correct).toBe(true);
  });

  it('accepts the other polite negative and the plain form, with a note', () => {
    expect(gradeAdjective('takaku arimasen', change('takai', 'negative'))).toMatchObject({ correct: true, note: 'other' });
    expect(gradeAdjective('yoku arimasen deshita', change('ii', 'pastNegative'))).toMatchObject({ correct: true, note: 'other' });
    expect(gradeAdjective('shizuka ja arimasen', change('shizuka', 'negative'))).toMatchObject({ correct: true, note: 'other' });
    expect(gradeAdjective('shizuka dewa nakatta desu', change('shizuka', 'pastNegative'))).toMatchObject({ correct: true, note: 'other' });
    expect(gradeAdjective('takakatta', change('takai', 'past'))).toMatchObject({ correct: true, note: 'plain' });
    expect(gradeAdjective('hima janai', change('hima', 'negative'))).toMatchObject({ correct: true, note: 'plain' });
    // A な-adjective by itself is no form.
    expect(gradeAdjective('hima', change('hima', 'now')).correct).toBe(false);
  });

  it('names an adjective treated as the other kind', () => {
    expect(gradeAdjective('takai deshita', change('takai', 'past'))).toMatchObject({ correct: false, mistake: 'kind', missed: ['form:i:past'] });
    expect(gradeAdjective('takai janai desu', change('takai', 'negative'))).toMatchObject({ correct: false, mistake: 'kind' });
    expect(gradeAdjective('kireikunai desu', change('kirei', 'negative'))).toMatchObject({ correct: false, mistake: 'kind', missed: ['form:na:negative'] });
    expect(gradeAdjective('kirekatta desu', change('kirei', 'past'))).toMatchObject({ correct: false, mistake: 'kind' });
  });

  it('names いい treated as regular, and counts it against よ', () => {
    expect(gradeAdjective('ikunai desu', change('ii', 'negative'))).toMatchObject({ correct: false, mistake: 'irregular', missed: [IRREGULAR_KEY] });
    expect(gradeAdjective('kakkoikatta', change('kakkoii', 'past'))).toMatchObject({ correct: false, mistake: 'irregular' });
    expect(questionKeys(change('ii', 'negative'))).toEqual(['form:i:negative', IRREGULAR_KEY]);
    expect(questionKeys(change('ii', 'now'))).toEqual(['form:i:now']);
  });

  it('blames a sentence’s cue word for a wrong tense or a wrong yes or no', () => {
    const q = sentence('oishii', 'pastNegative', 'cue:kinou', 'cue:amari');
    expect(questionKeys(q)).toEqual(['form:i:pastNegative', 'cue:kinou', 'cue:amari']);
    expect(gradeAdjective('oishikunai desu', q)).toMatchObject({ correct: false, typed: 'negative', tense: true, polarity: false, missed: ['cue:kinou'] });
    expect(gradeAdjective('oishikatta desu', q)).toMatchObject({ typed: 'past', tense: false, polarity: true, missed: ['cue:amari'] });
    expect(gradeAdjective('oishii desu', q).missed).toEqual(['cue:kinou', 'cue:amari']);
    // Without a cue word for it, the form itself is what was missed.
    expect(gradeAdjective('shizuka deshita', sentence('shizuka', 'now', null, 'cue:totemo')).missed).toEqual(['form:na:now']);
    expect(gradeAdjective('shizuka janai desu', sentence('shizuka', 'now', null, 'cue:totemo')).missed).toEqual(['cue:totemo']);
    expect(gradeAdjective('xyz', q)).toMatchObject({ correct: false, typed: null, mistake: null, missed: ['form:i:pastNegative'] });
  });
});

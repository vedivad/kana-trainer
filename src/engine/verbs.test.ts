import { describe, expect, it } from 'vitest';
import { VERBS } from './config.ts';
import {
  type VerbQuestion,
  FORM_INFO,
  LEVEL_FORMS,
  NEGATIVE_CUES,
  TIME_CUES,
  VERBS_ALL,
  VERB_FORMS,
  VERB_LEVELS,
  conjugate,
  gradeVerb,
  pickVerbRound,
  questionKeys,
  verbById,
  verbClipPieces,
} from './verbs.ts';
import { mulberry32 } from './rng.ts';

const taberu = verbById('tabemasu')!;

describe('the verbs', () => {
  it('are all in their ます form, in hiragana, with unique ids', () => {
    expect(new Set(VERBS_ALL.map((v) => v.id)).size).toBe(VERBS_ALL.length);
    for (const v of VERBS_ALL) {
      expect(v.masu.endsWith('ます'), v.masu).toBe(true);
      expect(v.written.endsWith('ます'), v.written).toBe(true);
      expect(`${v.masu}${v.phrase.kana}`, v.masu).toMatch(/^[ぁ-ゖ]+$/);
    }
  });

  it('take the same four endings', () => {
    expect(VERB_FORMS.map((f) => conjugate(taberu, f).romaji)).toEqual(['tabemasu', 'tabemasen', 'tabemashita', 'tabemasendeshita']);
    expect(VERB_FORMS.map((f) => conjugate(taberu, f).meaning)).toEqual(['eat', 'don’t eat', 'ate', 'didn’t eat']);
    expect(conjugate(verbById('shimasu')!, 'masendeshita')).toMatchObject({ kana: 'しませんでした', stem: 'し', ending: 'ませんでした', written: 'しませんでした' });
    expect(conjugate(verbById('benkyoushimasu')!, 'mashita')).toMatchObject({ romaji: 'benkyoushimashita', written: '勉強しました', id: 'vf-benkyoushimashita' });
  });

  it('has a clip id per form', () => {
    expect(new Set(verbClipPieces().map((p) => p.id)).size).toBe(VERBS_ALL.length * 4);
  });
});

describe('pickVerbRound', () => {
  const round = (level: (typeof VERB_LEVELS)[number], seed: number, attempts: Parameters<typeof pickVerbRound>[0]['attempts'] = []) =>
    pickVerbRound({ level, attempts, rng: mulberry32(seed) });

  it('asks only the level’s forms, in both ways', () => {
    for (const level of VERB_LEVELS) {
      const modes = new Set<string>();
      for (let seed = 1; seed <= 20; seed++) {
        const questions = round(level, seed);
        expect(questions).toHaveLength(VERBS.roundSize);
        for (const q of questions) {
          expect(LEVEL_FORMS[level]).toContain(q.target);
          modes.add(q.mode);
        }
      }
      expect(modes).toEqual(new Set(['change', 'sentence']));
    }
  });

  it('shows another form of the level to change from', () => {
    for (let seed = 1; seed <= 30; seed++) {
      for (const q of round('all', seed).filter((x) => x.mode === 'change')) {
        expect(q.from).not.toBe(q.target);
        expect(q.target === 'masu' || q.from === 'masu').toBe(true);
      }
      for (const q of round('past', seed).filter((x) => x.mode === 'change')) expect(q.from).toBe('masu');
      for (const q of round('now', seed).filter((x) => x.mode === 'change')) expect(LEVEL_FORMS.now).toContain(q.from);
    }
  });

  it('gives sentences cue words that decide the form', () => {
    for (let seed = 1; seed <= 60; seed++) {
      for (const q of round('all', seed).filter((x) => x.mode === 'sentence')) {
        const { past, negative } = FORM_INFO[q.target];
        // The negative needs its word; without one the sentence is positive.
        expect(q.frequency !== null).toBe(negative);
        if (q.frequency) expect(NEGATIVE_CUES).toContain(q.frequency);
        // The past needs a past time word; a time word otherwise is one that isn't past.
        if (past) expect(TIME_CUES.past).toContain(q.time);
        else if (q.time) expect(TIME_CUES.now).toContain(q.time);
        // Something has to be there to go by.
        expect(q.time ?? q.frequency).not.toBeNull();
        // よく and ときどき don't go with あまり and ぜんぜん.
        if (negative && q.time) expect(['cue:yoku', 'cue:tokidoki']).not.toContain(q.time.key);
      }
    }
  });

  it('asks a form missed lately more often', () => {
    const hits = (attempts: Parameters<typeof pickVerbRound>[0]['attempts']) => {
      let sum = 0;
      for (let seed = 1; seed <= 100; seed++) sum += round('all', seed, attempts).filter((q) => q.target === 'masendeshita').length;
      return sum;
    };
    expect(hits([{ keys: ['form:masendeshita'], missed: ['form:masendeshita'], at: '2026-12-09T10:00:00.000Z' }])).toBeGreaterThan(hits([]) * 1.4);
  });
});

describe('gradeVerb', () => {
  const sentence: VerbQuestion = { mode: 'sentence', verb: taberu, target: 'masendeshita', from: null, time: TIME_CUES.past[0]!, frequency: NEGATIVE_CUES[1]! };
  const change: VerbQuestion = { mode: 'change', verb: taberu, target: 'mashita', from: 'masu', time: null, frequency: null };

  it('accepts the exact form only, whatever the spacing and case', () => {
    expect(gradeVerb(' Tabe mashita ', change)).toMatchObject({ correct: true, missed: [] });
    expect(gradeVerb('tabemashta', change)).toMatchObject({ correct: false, typed: null, missed: ['form:mashita'] });
    expect(gradeVerb('', change).correct).toBe(false);
  });

  it('blames the cue word a wrong form ignored', () => {
    expect(questionKeys(sentence)).toEqual(['form:masendeshita', 'cue:kinou', 'cue:zenzen']);
    expect(gradeVerb('tabemasen', sentence)).toMatchObject({ correct: false, typed: 'masen', tense: true, polarity: false, missed: ['cue:kinou'] });
    expect(gradeVerb('tabemashita', sentence)).toMatchObject({ tense: false, polarity: true, missed: ['cue:zenzen'] });
    expect(gradeVerb('tabemasu', sentence).missed).toEqual(['cue:kinou', 'cue:zenzen']);
    expect(gradeVerb('tabemasendeshita', sentence).correct).toBe(true);
  });

  it('blames the form when no word is there to blame, and in “change it”', () => {
    const habit: VerbQuestion = { ...sentence, target: 'masu', time: TIME_CUES.now[0]!, frequency: null };
    expect(gradeVerb('tabemasen', habit).missed).toEqual(['form:masu']);
    expect(gradeVerb('tabemasu', change)).toMatchObject({ typed: 'masu', tense: true, missed: ['form:mashita'] });
  });
});

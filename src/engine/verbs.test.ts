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
  gradeGroupPick,
  gradeVerb,
  isGroupLevel,
  levelVerbs,
  pickVerbRound,
  questionKeys,
  verbById,
  verbClipPieces,
} from './verbs.ts';
import { mulberry32 } from './rng.ts';

const taberu = verbById('tabemasu')!;
const kaeru = verbById('kaerimasu')!;

describe('the verbs', () => {
  it('are all in their ます form, in hiragana, with unique ids', () => {
    expect(new Set(VERBS_ALL.map((v) => v.id)).size).toBe(VERBS_ALL.length);
    for (const v of VERBS_ALL) {
      expect(v.masu.endsWith('ます'), v.masu).toBe(true);
      expect(v.written.endsWith('ます'), v.written).toBe(true);
      expect(`${v.masu}${v.phrase?.kana ?? ''}`, v.masu).toMatch(/^[ぁ-ゖ]+$/);
    }
  });

  it('take the same four endings', () => {
    expect(VERB_FORMS.map((f) => conjugate(taberu, f).romaji)).toEqual(['tabemasu', 'tabemasen', 'tabemashita', 'tabemasendeshita']);
    expect(VERB_FORMS.map((f) => conjugate(taberu, f).meaning)).toEqual(['eat', 'don’t eat', 'ate', 'didn’t eat']);
    expect(conjugate(verbById('shimasu')!, 'masendeshita')).toMatchObject({ kana: 'しませんでした', stem: 'し', ending: 'ませんでした', written: 'しませんでした' });
    expect(conjugate(verbById('benkyoushimasu')!, 'mashita')).toMatchObject({ romaji: 'benkyoushimashita', written: '勉強しました', id: 'vf-benkyoushimashita' });
  });

  it('know what of a form the dictionary form already had', () => {
    expect(conjugate(taberu, 'masu').head).toBe('たべ');
    expect(conjugate(kaeru, 'masendeshita').head).toBe('かえ');
    expect(conjugate(verbById('kakimasu')!, 'masu').head).toBe('か');
    expect(conjugate(verbById('kimasu')!, 'masu').head).toBe('');
  });

  it('has a clip id per form', () => {
    // くる and きる share their four forms' sound.
    expect(verbClipPieces()).toHaveLength((VERBS_ALL.length - 1) * 4);
    expect(new Set(verbClipPieces().map((p) => p.id)).size).toBe(verbClipPieces().length);
  });
});

describe('pickVerbRound', () => {
  const round = (level: (typeof VERB_LEVELS)[number], seed: number, attempts: Parameters<typeof pickVerbRound>[0]['attempts'] = []) =>
    pickVerbRound({ level, attempts, rng: mulberry32(seed) });

  it('asks a full round of the level’s verbs and forms, no question twice', () => {
    for (const level of VERB_LEVELS) {
      const allowed = new Set(levelVerbs(level).map((v) => v.id));
      for (let seed = 1; seed <= 20; seed++) {
        const questions = round(level, seed);
        expect(questions).toHaveLength(VERBS.roundSize);
        expect(new Set(questions.map((q) => `${q.verb.id}:${q.target}`)).size).toBe(questions.length);
        for (const q of questions) {
          expect(LEVEL_FORMS[level]).toContain(q.target);
          expect(allowed.has(q.verb.id)).toBe(true);
        }
      }
    }
  });

  it('asks the group levels for the ます form, by group, and only “which group?” for the group itself', () => {
    const modes = (level: (typeof VERB_LEVELS)[number]) => new Set(Array.from({ length: 30 }, (_, i) => round(level, i + 1)).flatMap((r) => r.map((q) => q.mode)));
    expect(VERB_LEVELS.filter(isGroupLevel)).toEqual(['ru', 'u', 'group']);
    expect(modes('ru')).toEqual(new Set(['change']));
    expect(modes('u')).toEqual(new Set(['change']));
    expect(modes('group')).toEqual(new Set(['change', 'group']));
    for (const level of ['now', 'past', 'all'] as const) expect(modes(level)).toEqual(new Set(['change', 'sentence']));
    expect(levelVerbs('ru').every((v) => v.group !== 'u')).toBe(true);
    expect(levelVerbs('u').every((v) => v.group === 'u')).toBe(true);
    for (const q of round('group', 1)) expect([q.target, q.time, q.frequency]).toEqual(['masu', null, null]);
  });

  it('asks the look-alikes more often at “which group?”, ～する verbs less often, and the group alone for a share', () => {
    const questions = Array.from({ length: 300 }, (_, i) => round('group', i + 1)).flat();
    const share = (test: (q: VerbQuestion) => boolean) => questions.filter(test).length / questions.length;
    // Three of 67 verbs end like る-verbs and are う-verbs (4 % unweighted); ten are ～する verbs (15 %).
    expect(share((q) => ['kaerimasu', 'hashirimasu', 'hairimasu'].includes(q.verb.id))).toBeGreaterThan((3 / 67) * 1.8);
    expect(share((q) => q.verb.id.endsWith('shimasu') && q.verb.id !== 'shimasu' && q.verb.group === 'irregular')).toBeLessThan((10 / 67) * 0.6);
    // The same number of group picks in every round, not always at the same places.
    const rounds = Array.from({ length: 50 }, (_, i) => round('group', i + 1));
    for (const r of rounds) expect(r.filter((q) => q.mode === 'group')).toHaveLength(Math.round(VERBS.roundSize * VERBS.groupPickShare));
    expect(new Set(rounds.map((r) => r.map((q) => (q.mode === 'group' ? 'g' : 'c')).join(''))).size).toBeGreaterThan(20);
  });

  it('asks a group missed lately more often', () => {
    const hits = (attempts: Parameters<typeof pickVerbRound>[0]['attempts']) => {
      let sum = 0;
      for (let seed = 1; seed <= 100; seed++) sum += round('group', seed, attempts).filter((q) => q.verb.group === 'ru').length;
      return sum;
    };
    expect(hits([{ keys: ['form:masu', 'stem:ru'], missed: ['stem:ru'], at: '2026-12-09T10:00:00.000Z' }])).toBeGreaterThan(hits([]) * 1.3);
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
        // あまり and ぜんぜん describe a habit: no time word in front unless it is past.
        if (negative && !past) expect(q.time).toBeNull();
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
  const sentence: VerbQuestion = { mode: 'sentence', verb: taberu, target: 'masendeshita', time: TIME_CUES.past[0]!, frequency: NEGATIVE_CUES[1]! };
  const change: VerbQuestion = { mode: 'change', verb: taberu, target: 'mashita', time: null, frequency: null };
  const toMasu = (id: string): VerbQuestion => ({ mode: 'change', verb: verbById(id)!, target: 'masu', time: null, frequency: null });

  it('accepts the exact form only, whatever the spacing and case', () => {
    expect(gradeVerb(' Tabe mashita ', change)).toMatchObject({ correct: true, missed: [] });
    expect(gradeVerb('tabemashta', change)).toMatchObject({ correct: false, typed: null, mistake: null, missed: ['form:mashita'] });
    expect(gradeVerb('', change).correct).toBe(false);
  });

  it('accepts the right answer for every verb and form', () => {
    for (const verb of VERBS_ALL) for (const target of VERB_FORMS) expect(gradeVerb(conjugate(verb, target).romaji, { ...change, verb, target }).correct, `${verb.masu} ${target}`).toBe(true);
  });

  it('counts a question by its form, its cue words and the verb’s group', () => {
    expect(questionKeys(sentence)).toEqual(['form:masendeshita', 'cue:kinou', 'cue:zenzen', 'stem:ru']);
    expect(questionKeys(toMasu('kaerimasu'))).toEqual(['form:masu', 'stem:u', 'trap']);
    expect(questionKeys({ ...toMasu('kaerimasu'), mode: 'group' })).toEqual(['stem:u', 'trap']);
  });

  it('blames the cue word a wrong form ignored', () => {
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

  it('names a stem made by the other group’s rule, and blames the group', () => {
    // かえる is an う-verb that ends like a る-verb.
    expect(gradeVerb('kaemasu', toMasu('kaerimasu'))).toMatchObject({ correct: false, typed: 'masu', mistake: 'asRu', tense: false, polarity: false, missed: ['stem:u', 'trap'] });
    expect(gradeVerb('taberimasu', toMasu('tabemasu'))).toMatchObject({ mistake: 'asU', missed: ['stem:ru'] });
    expect(gradeVerb('mirimasu', toMasu('mimasu')).mistake).toBe('asU');
    expect(gradeVerb('sumasu', toMasu('shimasu'))).toMatchObject({ mistake: 'irregular', missed: ['stem:irregular'] });
    expect(gradeVerb('kurimasu', toMasu('kimasu')).mistake).toBe('irregular');
    expect(gradeVerb('benkyousurimasu', toMasu('benkyoushimasu')).mistake).toBe('irregular');
  });

  it('tells a wrong stem from a wrong form when both are off', () => {
    const past: VerbQuestion = { mode: 'sentence', verb: kaeru, target: 'mashita', time: TIME_CUES.past[0]!, frequency: null };
    // The right form on the wrong stem: only the group is missed.
    expect(gradeVerb('kaemashita', past)).toMatchObject({ typed: 'mashita', mistake: 'asRu', tense: false, missed: ['stem:u', 'trap'] });
    // The wrong form on the wrong stem: the group and the time word.
    expect(gradeVerb('kaemasu', past)).toMatchObject({ typed: 'masu', mistake: 'asRu', tense: true, missed: ['stem:u', 'trap', 'cue:kinou'] });
  });

  it('counts an unrecognisable ます form against the group, which was the question', () => {
    expect(gradeVerb('zzz', toMasu('kakimasu'))).toMatchObject({ typed: null, mistake: null, missed: ['form:masu', 'stem:u'] });
    expect(gradeVerb('zzz', change).missed).toEqual(['form:mashita']);
  });
});

describe('gradeGroupPick', () => {
  const pick = (id: string): VerbQuestion => ({ mode: 'group', verb: verbById(id)!, target: 'masu', time: null, frequency: null });

  it('takes the verb’s group and names the other one picked', () => {
    expect(gradeGroupPick('u', pick('kaerimasu'))).toMatchObject({ correct: true, mistake: null, missed: [] });
    expect(gradeGroupPick('ru', pick('kaerimasu'))).toMatchObject({ correct: false, mistake: 'asRu', missed: ['stem:u', 'trap'] });
    expect(gradeGroupPick('u', pick('tabemasu'))).toMatchObject({ correct: false, mistake: 'asU', missed: ['stem:ru'] });
    expect(gradeGroupPick('ru', pick('shimasu'))).toMatchObject({ correct: false, mistake: 'irregular' });
    expect(gradeGroupPick('irregular', pick('tabemasu'))).toMatchObject({ correct: false, mistake: null, missed: ['stem:ru'] });
    expect(gradeGroupPick(null, pick('tabemasu'))).toMatchObject({ correct: false, mistake: null, missed: ['stem:ru'] });
  });
});

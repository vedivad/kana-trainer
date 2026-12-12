import { describe, expect, it } from 'vitest';
import { VERB_TE } from './config.ts';
import { mulberry32 } from './rng.ts';
import { dictionaryPiece, isTrap } from './verbGroups.ts';
import { VERBS_ALL, verbById } from './verbs.ts';
import { type TeLevel, type TeQuestion, TE_ENDINGS, TE_LEVELS, TE_LEVEL_RULES, TE_RULES, gradeEndingPick, gradeTe, isTeLevel, pickTeRound, teAs, teKeys, teLevelOfRule, teLevelVerbs, tePiece, teRule } from './verbTe.ts';

/** Every verb's て-form, written out by hand (by the ます form as it is written): the derivation is checked against it. */
const TE: Record<string, [kana: string, written: string]> = {
  食べます: ['たべて', '食べて'],
  飲みます: ['のんで', '飲んで'],
  行きます: ['いって', '行って'],
  来ます: ['きて', '来て'],
  帰ります: ['かえって', '帰って'],
  します: ['して', 'して'],
  見ます: ['みて', '見て'],
  聞きます: ['きいて', '聞いて'],
  読みます: ['よんで', '読んで'],
  書きます: ['かいて', '書いて'],
  話します: ['はなして', '話して'],
  買います: ['かって', '買って'],
  会います: ['あって', '会って'],
  起きます: ['おきて', '起きて'],
  寝ます: ['ねて', '寝て'],
  働きます: ['はたらいて', '働いて'],
  休みます: ['やすんで', '休んで'],
  勉強します: ['べんきょうして', '勉強して'],
  作ります: ['つくって', '作って'],
  洗います: ['あらって', '洗って'],
  遊びます: ['あそんで', '遊んで'],
  泳ぎます: ['およいで', '泳いで'],
  歩きます: ['あるいて', '歩いて'],
  走ります: ['はしって', '走って'],
  乗ります: ['のって', '乗って'],
  待ちます: ['まって', '待って'],
  使います: ['つかって', '使って'],
  撮ります: ['とって', '撮って'],
  歌います: ['うたって', '歌って'],
  料理します: ['りょうりして', '料理して'],
  掃除します: ['そうじして', '掃除して'],
  洗濯します: ['せんたくして', '洗濯して'],
  散歩します: ['さんぽして', '散歩して'],
  買い物します: ['かいものして', '買い物して'],
  出かけます: ['でかけて', '出かけて'],
  教えます: ['おしえて', '教えて'],
  習います: ['ならって', '習って'],
  開けます: ['あけて', '開けて'],
  閉めます: ['しめて', '閉めて'],
  つけます: ['つけて', 'つけて'],
  見せます: ['みせて', '見せて'],
  忘れます: ['わすれて', '忘れて'],
  覚えます: ['おぼえて', '覚えて'],
  出ます: ['でて', '出て'],
  借ります: ['かりて', '借りて'],
  降ります: ['おりて', '降りて'],
  入ります: ['はいって', '入って'],
  紹介します: ['しょうかいして', '紹介して'],
  住みます: ['すんで', '住んで'],
  あります: ['あって', 'あって'],
  脱ぎます: ['ぬいで', '脱いで'],
  入れます: ['いれて', '入れて'],
  着ます: ['きて', '着て'],
  着替えます: ['きがえて', '着替えて'],
  います: ['いて', 'いて'],
  電話します: ['でんわして', '電話して'],
  貸します: ['かして', '貸して'],
  止まります: ['とまって', '止まって'],
  かかります: ['かかって', 'かかって'],
  乗り換えます: ['のりかえて', '乗り換えて'],
  押します: ['おして', '押して'],
  引きます: ['ひいて', '引いて'],
  温めます: ['あたためて', '温めて'],
  運動します: ['うんどうして', '運動して'],
  着きます: ['ついて', '着いて'],
  旅行します: ['りょこうして', '旅行して'],
  登ります: ['のぼって', '登って'],
  送ります: ['おくって', '送って'],
  あげます: ['あげて', 'あげて'],
  浴びます: ['あびて', '浴びて'],
  できます: ['できて', 'できて'],
  分かります: ['わかって', '分かって'],
  呼びます: ['よんで', '呼んで'],
  選びます: ['えらんで', '選んで'],
  飛びます: ['とんで', '飛んで'],
  頼みます: ['たのんで', '頼んで'],
  死にます: ['しんで', '死んで'],
  急ぎます: ['いそいで', '急いで'],
  出します: ['だして', '出して'],
  消します: ['けして', '消して'],
  返します: ['かえして', '返して'],
  持ちます: ['もって', '持って'],
};

const verb = (id: string) => verbById(id)!;
const change = (id: string): TeQuestion => ({ mode: 'change', verb: verb(id) });
const ending = (id: string): TeQuestion => ({ mode: 'ending', verb: verb(id) });
const at = (i: number) => new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString();

describe('the て-form', () => {
  it('is derived for every verb as written out by hand', () => {
    expect(Object.keys(TE).sort()).toEqual(VERBS_ALL.map((v) => v.written).sort());
    for (const v of VERBS_ALL) {
      const piece = tePiece(v);
      expect([piece.kana, piece.written], v.masu).toEqual(TE[v.written]);
      expect(/^[ぁ-ゖ]+$/.test(piece.kana), piece.kana).toBe(true);
    }
  });

  it('follows the rule of the verb’s group, or of an う-verb’s last kana', () => {
    const rules = (ids: string[]) => ids.map((id) => teRule(verb(id)));
    expect(rules(['tabemasu', 'mimasu', 'kimasu-wear'])).toEqual(['ru', 'ru', 'ru']);
    expect(rules(['shimasu', 'kimasu', 'benkyoushimasu'])).toEqual(['irregular', 'irregular', 'irregular']);
    expect(rules(['kaimasu', 'machimasu', 'tsukurimasu', 'kaerimasu'])).toEqual(['tte', 'tte', 'tte', 'tte']);
    expect(rules(['nomimasu', 'asobimasu', 'shinimasu'])).toEqual(['nde', 'nde', 'nde']);
    expect(rules(['kakimasu', 'oyogimasu', 'hanashimasu'])).toEqual(['ite', 'ide', 'shite']);
    // The one exception: いく ends in く and takes って.
    expect(teRule(verb('ikimasu'))).toBe('iku');
    expect(VERBS_ALL.filter((v) => teRule(v) === 'iku')).toHaveLength(1);
    // Every rule has verbs.
    for (const rule of TE_RULES) expect(VERBS_ALL.some((v) => teRule(v) === rule), rule).toBe(true);
  });

  it('marks what the dictionary form didn’t have', () => {
    const head = (id: string) => tePiece(verb(id)).head;
    expect([head('tabemasu'), head('kakimasu'), head('nomimasu'), head('kaerimasu'), head('shimasu'), head('kimasu')]).toEqual(['たべ', 'か', 'の', 'かえ', '', '']);
  });

  it('gives what another rule would make of a verb', () => {
    expect([teAs('かく', 'ite'), teAs('かく', 'tte'), teAs('かく', 'ru')]).toEqual(['かいて', 'かって', null]);
    expect([teAs('かえる', 'ru'), teAs('かえる', 'tte')]).toEqual(['かえて', 'かえって']);
    expect(teAs('する', 'irregular')).toBeNull();
    // The verb's own rule gives its form (する and くる have none).
    for (const v of VERBS_ALL.filter((x) => x.group !== 'irregular')) expect(teAs(dictionaryPiece(v).kana, teRule(v)), v.masu).toBe(tePiece(v).kana);
  });

  it('offers six endings to pick from', () => {
    expect(TE_ENDINGS).toEqual(['て', 'って', 'んで', 'いて', 'いで', 'して']);
  });
});

describe('levels', () => {
  it('split the verbs by rule, and the last asks them all', () => {
    const own = TE_LEVELS.slice(0, -1).flatMap((l) => teLevelVerbs(l).map((v) => v.id));
    expect(own.sort()).toEqual(VERBS_ALL.map((v) => v.id).sort());
    expect(teLevelVerbs('te-all')).toHaveLength(VERBS_ALL.length);
    expect(TE_LEVEL_RULES['te-all']).toEqual(TE_RULES);
    // Enough verbs for a round on a level's own rule.
    for (const level of TE_LEVELS) expect(teLevelVerbs(level).length, level).toBeGreaterThanOrEqual(VERB_TE.roundSize);
  });

  it('have a lesson for every rule', () => {
    expect(TE_RULES.map(teLevelOfRule)).toEqual(['te-ru', 'te-ru', 'te-tte', 'te-nde', 'te-ite', 'te-ite', 'te-ite', 'te-ite']);
  });

  it('are told from the polite levels by their ids', () => {
    expect(TE_LEVELS.every(isTeLevel)).toBe(true);
    expect(['ru', 'u', 'group', 'now', 'past', 'all'].some(isTeLevel)).toBe(false);
  });
});

describe('rounds', () => {
  const rounds = (level: TeLevel, attempts: Parameters<typeof pickTeRound>[0]['attempts'] = [], n = 200) =>
    Array.from({ length: n }, (_, seed) => pickTeRound({ level, attempts, rng: mulberry32(seed + 1) }));

  it('are full and without repeats at every level', () => {
    for (const level of TE_LEVELS) {
      for (const round of rounds(level, [], 50)) {
        expect(round, level).toHaveLength(VERB_TE.roundSize);
        expect(new Set(round.map((q) => q.verb.id)).size, level).toBe(round.length);
      }
    }
  });

  it('ask mostly the level’s own rule, and verbs of the levels before for the rest', () => {
    expect(rounds('te-ru').every((r) => r.every((q) => TE_LEVEL_RULES['te-ru'].includes(teRule(q.verb))))).toBe(true);
    for (const level of ['te-tte', 'te-nde', 'te-ite'] as const) {
      const all = rounds(level).flat();
      const own = all.filter((q) => TE_LEVEL_RULES[level].includes(teRule(q.verb))).length / all.length;
      expect(own, level).toBeGreaterThan(VERB_TE.ownShare - 0.1);
      expect(own, level).toBeLessThan(VERB_TE.ownShare + 0.1);
      // Nothing from a later level.
      const known = TE_LEVELS.slice(0, TE_LEVELS.indexOf(level) + 1).flatMap((l) => TE_LEVEL_RULES[l]);
      expect(all.every((q) => known.includes(teRule(q.verb))), level).toBe(true);
    }
  });

  it('only type the form before the last level, which also asks for the ending alone', () => {
    for (const level of TE_LEVELS.slice(0, -1)) expect(rounds(level, [], 20).flat().every((q) => q.mode === 'change'), level).toBe(true);
    for (const round of rounds('te-all')) {
      const picks = round.filter((q) => q.mode === 'ending');
      expect(picks).toHaveLength(Math.round(VERB_TE.roundSize * VERB_TE.endingPickShare));
      // する and くる have no ending to pick.
      expect(picks.every((q) => q.verb.group !== 'irregular')).toBe(true);
    }
  });

  it('ask the look-alikes more often at the last level', () => {
    const share = (level: TeLevel) => {
      const all = rounds(level).flat();
      return all.filter((q) => isTrap(q.verb)).length / all.length;
    };
    const traps = VERBS_ALL.filter(isTrap).length;
    expect(share('te-all')).toBeGreaterThan((1.8 * traps) / VERBS_ALL.length);
  });

  it('ask a ～する verb less often than another verb', () => {
    const all = rounds('te-ru').flat();
    const count = (id: string) => all.filter((q) => q.verb.id === id).length;
    expect(count('benkyoushimasu')).toBeLessThan(count('tabemasu') / 2);
  });

  it('ask a rule missed lately more often', () => {
    const missed = Array.from({ length: 3 }, (_, i) => ({ keys: ['te:ide'], missed: ['te:ide'], at: at(i) }));
    const share = (attempts: typeof missed) => {
      const all = rounds('te-all', attempts).flat();
      return all.filter((q) => teRule(q.verb) === 'ide').length / all.length;
    };
    expect(share(missed)).toBeGreaterThan(share([]) * 1.5);
  });
});

describe('grading', () => {
  it('takes only the exact form, with free spacing and case', () => {
    expect(gradeTe('kaite', change('kakimasu'))).toEqual({ correct: true, mistake: null, missed: [] });
    expect(gradeTe(' Kai te ', change('kakimasu')).correct).toBe(true);
    expect(gradeTe('nonde', change('nomimasu')).correct).toBe(true);
    expect(gradeTe('itte', change('ikimasu')).correct).toBe(true);
    expect(gradeTe('kaitee', change('kakimasu')).correct).toBe(false);
    expect(gradeTe('', change('kakimasu'))).toEqual({ correct: false, mistake: null, missed: ['te:ite'] });
  });

  it('names the rule a wrong form followed', () => {
    // かく as う つ る do.
    expect(gradeTe('katte', change('kakimasu')).mistake).toEqual({ kind: 'rule', as: 'tte' });
    // かえる as a る-verb: the look-alike.
    expect(gradeTe('kaete', change('kaerimasu'))).toEqual({ correct: false, mistake: { kind: 'rule', as: 'ru' }, missed: ['te:tte', 'te:trap'] });
    // たべる as an う-verb.
    expect(gradeTe('tabette', change('tabemasu')).mistake).toEqual({ kind: 'rule', as: 'tte' });
    // いく by its ending.
    expect(gradeTe('iite', change('ikimasu'))).toEqual({ correct: false, mistake: { kind: 'rule', as: 'ite' }, missed: ['te:iku'] });
    // およぐ without its voicing.
    expect(gradeTe('oyoite', change('oyogimasu')).mistake).toEqual({ kind: 'rule', as: 'ite' });
  });

  it('tells て on the ます stem and the た-form apart from the rest', () => {
    expect(gradeTe('kakite', change('kakimasu')).mistake).toEqual({ kind: 'stem' });
    expect(gradeTe('nomite', change('nomimasu')).mistake).toEqual({ kind: 'stem' });
    expect(gradeTe('kaita', change('kakimasu')).mistake).toEqual({ kind: 'ta' });
    expect(gradeTe('nonda', change('nomimasu')).mistake).toEqual({ kind: 'ta' });
    expect(gradeTe('tabeta', change('tabemasu')).mistake).toEqual({ kind: 'ta' });
    // Nothing recognisable.
    expect(gradeTe('kaku', change('kakimasu')).mistake).toBeNull();
  });

  it('counts a miss against the rule, and against the look-alikes', () => {
    expect(teKeys(verb('kakimasu'))).toEqual(['te:ite']);
    expect(teKeys(verb('kaerimasu'))).toEqual(['te:tte', 'te:trap']);
    expect(teKeys(verb('shimasu'))).toEqual(['te:irregular']);
  });

  it('grades an ending picked', () => {
    expect(gradeEndingPick('いて', ending('kakimasu')).correct).toBe(true);
    expect(gradeEndingPick('て', ending('tabemasu')).correct).toBe(true);
    // いく takes って, as う つ る do.
    expect(gradeEndingPick('って', ending('ikimasu')).correct).toBe(true);
    expect(gradeEndingPick('いて', ending('ikimasu'))).toEqual({ correct: false, mistake: { kind: 'rule', as: 'ite' }, missed: ['te:iku'] });
    expect(gradeEndingPick('て', ending('kaerimasu'))).toEqual({ correct: false, mistake: { kind: 'rule', as: 'ru' }, missed: ['te:tte', 'te:trap'] });
    expect(gradeEndingPick(null, ending('nomimasu'))).toEqual({ correct: false, mistake: null, missed: ['te:nde'] });
  });
});

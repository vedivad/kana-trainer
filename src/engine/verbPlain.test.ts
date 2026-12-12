import { describe, expect, it } from 'vitest';
import { VERB_PLAIN } from './config.ts';
import { mulberry32 } from './rng.ts';
import { isTrap } from './verbGroups.ts';
import {
  type PlainForm,
  type PlainLevel,
  type PlainQuestion,
  PLAIN_FORMS,
  PLAIN_LEVELS,
  PLAIN_LEVEL_FORMS,
  gradePlain,
  gradePlainPick,
  isPlainLevel,
  isTricky,
  naiRule,
  pickPlainRound,
  plainKeys,
  plainLevelVerbs,
  plainPickOptions,
  plainPiece,
} from './verbPlain.ts';
import { tePiece } from './verbTe.ts';
import { VERBS_ALL, verbById } from './verbs.ts';

/** Every verb's ない form, written out by hand (by the ます form as it is written): the derivation is checked against it. */
const NAI: Record<string, [kana: string, written: string]> = {
  食べます: ['たべない', '食べない'],
  飲みます: ['のまない', '飲まない'],
  行きます: ['いかない', '行かない'],
  来ます: ['こない', '来ない'],
  帰ります: ['かえらない', '帰らない'],
  します: ['しない', 'しない'],
  見ます: ['みない', '見ない'],
  聞きます: ['きかない', '聞かない'],
  読みます: ['よまない', '読まない'],
  書きます: ['かかない', '書かない'],
  話します: ['はなさない', '話さない'],
  買います: ['かわない', '買わない'],
  会います: ['あわない', '会わない'],
  起きます: ['おきない', '起きない'],
  寝ます: ['ねない', '寝ない'],
  働きます: ['はたらかない', '働かない'],
  休みます: ['やすまない', '休まない'],
  勉強します: ['べんきょうしない', '勉強しない'],
  作ります: ['つくらない', '作らない'],
  洗います: ['あらわない', '洗わない'],
  遊びます: ['あそばない', '遊ばない'],
  泳ぎます: ['およがない', '泳がない'],
  歩きます: ['あるかない', '歩かない'],
  走ります: ['はしらない', '走らない'],
  乗ります: ['のらない', '乗らない'],
  待ちます: ['またない', '待たない'],
  使います: ['つかわない', '使わない'],
  撮ります: ['とらない', '撮らない'],
  歌います: ['うたわない', '歌わない'],
  料理します: ['りょうりしない', '料理しない'],
  掃除します: ['そうじしない', '掃除しない'],
  洗濯します: ['せんたくしない', '洗濯しない'],
  散歩します: ['さんぽしない', '散歩しない'],
  買い物します: ['かいものしない', '買い物しない'],
  出かけます: ['でかけない', '出かけない'],
  教えます: ['おしえない', '教えない'],
  習います: ['ならわない', '習わない'],
  開けます: ['あけない', '開けない'],
  閉めます: ['しめない', '閉めない'],
  つけます: ['つけない', 'つけない'],
  見せます: ['みせない', '見せない'],
  忘れます: ['わすれない', '忘れない'],
  覚えます: ['おぼえない', '覚えない'],
  出ます: ['でない', '出ない'],
  借ります: ['かりない', '借りない'],
  降ります: ['おりない', '降りない'],
  入ります: ['はいらない', '入らない'],
  紹介します: ['しょうかいしない', '紹介しない'],
  住みます: ['すまない', '住まない'],
  あります: ['ない', 'ない'],
  脱ぎます: ['ぬがない', '脱がない'],
  入れます: ['いれない', '入れない'],
  着ます: ['きない', '着ない'],
  着替えます: ['きがえない', '着替えない'],
  います: ['いない', 'いない'],
  電話します: ['でんわしない', '電話しない'],
  貸します: ['かさない', '貸さない'],
  止まります: ['とまらない', '止まらない'],
  かかります: ['かからない', 'かからない'],
  乗り換えます: ['のりかえない', '乗り換えない'],
  押します: ['おさない', '押さない'],
  引きます: ['ひかない', '引かない'],
  温めます: ['あたためない', '温めない'],
  運動します: ['うんどうしない', '運動しない'],
  着きます: ['つかない', '着かない'],
  旅行します: ['りょこうしない', '旅行しない'],
  登ります: ['のぼらない', '登らない'],
  送ります: ['おくらない', '送らない'],
  あげます: ['あげない', 'あげない'],
  浴びます: ['あびない', '浴びない'],
  できます: ['できない', 'できない'],
  分かります: ['わからない', '分からない'],
  呼びます: ['よばない', '呼ばない'],
  選びます: ['えらばない', '選ばない'],
  飛びます: ['とばない', '飛ばない'],
  頼みます: ['たのまない', '頼まない'],
  死にます: ['しなない', '死なない'],
  急ぎます: ['いそがない', '急がない'],
  出します: ['ださない', '出さない'],
  消します: ['けさない', '消さない'],
  返します: ['かえさない', '返さない'],
  持ちます: ['もたない', '持たない'],
};

const verb = (id: string) => verbById(id)!;
const q = (id: string, form: PlainForm, mode: PlainQuestion['mode'] = 'change'): PlainQuestion => ({ mode, verb: verb(id), form });
const at = (i: number) => new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString();

describe('the plain forms', () => {
  it('make the ない form of every verb as written out by hand', () => {
    expect(Object.keys(NAI)).toHaveLength(VERBS_ALL.length);
    for (const v of VERBS_ALL) {
      const nai = plainPiece(v, 'nai');
      expect([nai.kana, nai.written], v.written).toEqual(NAI[v.written]);
    }
  });

  it('make なかった from ない, and た from the て-form', () => {
    for (const v of VERBS_ALL) {
      const [nai, written] = NAI[v.written]!;
      expect(plainPiece(v, 'nakatta').kana).toBe(`${nai.slice(0, -1)}かった`);
      expect(plainPiece(v, 'nakatta').written).toBe(`${written.slice(0, -1)}かった`);
      const te = tePiece(v).kana;
      expect(plainPiece(v, 'ta').kana, v.written).toBe(te.slice(0, -1) + (te.endsWith('で') ? 'だ' : 'た'));
    }
    const ta = (id: string) => plainPiece(verb(id), 'ta').kana;
    expect([ta('ikimasu'), ta('nomimasu'), ta('oyogimasu'), ta('kimasu'), ta('shimasu'), ta('kaerimasu'), ta('kakimasu')]).toEqual([
      'いった',
      'のんだ',
      'およいだ',
      'きた',
      'した',
      'かえった',
      'かいた',
    ]);
    expect(plainPiece(verb('kimasu'), 'nakatta').kana).toBe('こなかった');
    expect(plainPiece(verb('arimasu'), 'nakatta').kana).toBe('なかった');
  });

  it('take the dictionary form as the plain “now”, and the polite forms’ English', () => {
    const tabe = verb('tabemasu');
    expect(PLAIN_FORMS.map((f) => plainPiece(tabe, f).kana)).toEqual(['たべる', 'たべない', 'たべた', 'たべなかった']);
    expect(PLAIN_FORMS.map((f) => plainPiece(tabe, f).meaning)).toEqual(['eat', 'don’t eat', 'ate', 'didn’t eat']);
    expect(plainPiece(verb('kakimasu'), 'nai').head).toBe('か');
    expect(plainPiece(verb('kakimasu'), 'nai').romaji).toBe('kakanai');
  });

  it('know which ない rule a verb follows', () => {
    expect(['tabemasu', 'kaimasu', 'kakimasu', 'shimasu', 'kimasu', 'arimasu', 'kaerimasu'].map((id) => naiRule(verb(id)))).toEqual(['ru', 'wa', 'u', 'irregular', 'irregular', 'aru', 'u']);
  });
});

describe('levels', () => {
  it('ask ない of る-verbs, then of う-verbs, then every verb', () => {
    expect(plainLevelVerbs('plain-ru').every((v) => v.group !== 'u')).toBe(true);
    expect(plainLevelVerbs('plain-u').every((v) => v.group === 'u')).toBe(true);
    expect(plainLevelVerbs('plain-ta')).toHaveLength(VERBS_ALL.length);
    expect(PLAIN_LEVEL_FORMS['plain-all']).toEqual(['nai', 'ta', 'nakatta']);
  });

  it('are told from the other parts by their ids', () => {
    expect(PLAIN_LEVELS.every(isPlainLevel)).toBe(true);
    expect(isPlainLevel('te-ru')).toBe(false);
    expect(isPlainLevel('ru')).toBe(false);
  });
});

describe('rounds', () => {
  const rounds = (level: PlainLevel, n = 200, attempts: Parameters<typeof pickPlainRound>[0]['attempts'] = []) =>
    Array.from({ length: n }, (_, i) => pickPlainRound({ level, attempts, rng: mulberry32(i + 1) }));

  it('are full and without repeats, asking the level’s forms', () => {
    for (const level of PLAIN_LEVELS) {
      for (const round of rounds(level, 20)) {
        expect(round).toHaveLength(VERB_PLAIN.roundSize);
        expect(new Set(round.map((x) => x.verb.id)).size).toBe(round.length);
        for (const x of round) expect(PLAIN_LEVEL_FORMS[level]).toContain(x.form);
      }
    }
  });

  it('ask 3 of 10 from the polite form, and pick 3 of 10 only at the last level', () => {
    for (const level of PLAIN_LEVELS) {
      for (const round of rounds(level, 10)) {
        expect(round.filter((x) => x.mode === 'casual')).toHaveLength(3);
        expect(round.filter((x) => x.mode === 'pick')).toHaveLength(level === 'plain-all' ? 3 : 0);
      }
    }
  });

  it('mix the three forms at the last level', () => {
    for (const round of rounds('plain-all', 10)) for (const form of PLAIN_LEVEL_FORMS['plain-all']) expect(round.filter((x) => x.form === form).length).toBeGreaterThanOrEqual(3);
  });

  it('ask mostly う-verbs at the う-verb level, and る-verbs for the rest', () => {
    const all = rounds('plain-u').flat();
    const share = all.filter((x) => x.verb.group === 'u').length / all.length;
    expect(share).toBeGreaterThan(0.62);
    expect(share).toBeLessThan(0.78);
  });

  it('ask the tricky verbs more often from the う-verb level on', () => {
    const all = rounds('plain-u').flat().filter((x) => x.verb.group === 'u');
    const tricky = plainLevelVerbs('plain-u').filter(isTricky);
    const evenly = tricky.length / plainLevelVerbs('plain-u').length;
    expect(all.filter((x) => isTricky(x.verb)).length / all.length).toBeGreaterThan(evenly * 1.4);
  });

  it('ask a rule missed lately more often', () => {
    const missed = Array.from({ length: 5 }, (_, i) => ({ keys: ['plain:nai:wa'], missed: ['plain:nai:wa'], at: at(i) }));
    const share = (r: PlainQuestion[][]) => r.flat().filter((x) => naiRule(x.verb) === 'wa').length / r.flat().length;
    expect(share(rounds('plain-u', 200, missed))).toBeGreaterThan(share(rounds('plain-u')) * 1.5);
  });
});

describe('grading', () => {
  it('takes only the exact form, with free spacing and case', () => {
    expect(gradePlain('kawanai', q('kaimasu', 'nai')).correct).toBe(true);
    expect(gradePlain(' Kawa nai ', q('kaimasu', 'nai')).correct).toBe(true);
    expect(gradePlain('kawanakatta', q('kaimasu', 'nakatta')).correct).toBe(true);
    expect(gradePlain('itta', q('ikimasu', 'ta')).correct).toBe(true);
    expect(gradePlain('', q('kaimasu', 'nai'))).toEqual({ correct: false, mistake: null, missed: ['plain:nai:wa'] });
  });

  it('names what a wrong ない form did', () => {
    const mistake = (typed: string, id: string, form: PlainForm = 'nai') => gradePlain(typed, q(id, form)).mistake;
    expect(mistake('kaanai', 'kaimasu')).toEqual({ kind: 'a' });
    expect(mistake('kaanakatta', 'kaimasu', 'nakatta')).toEqual({ kind: 'a' });
    expect(mistake('kakinai', 'kakimasu')).toEqual({ kind: 'stem' });
    expect(mistake('kaenai', 'kaerimasu')).toEqual({ kind: 'group', as: 'ru' });
    expect(mistake('taberanai', 'tabemasu')).toEqual({ kind: 'group', as: 'u' });
    expect(mistake('aranai', 'arimasu')).toEqual({ kind: 'aru' });
    expect(mistake('taberunai', 'tabemasu')).toEqual({ kind: 'dict' });
    expect(mistake('suranai', 'shimasu')).toEqual({ kind: 'group', as: 'u' });
    expect(mistake('sunai', 'shimasu')).toEqual({ kind: 'group', as: 'ru' });
    expect(mistake('kunai', 'kimasu')).toEqual({ kind: 'group', as: 'ru' });
    expect(mistake('nomuzo', 'nomimasu')).toBeNull();
  });

  it('names what a wrong た form did', () => {
    const mistake = (typed: string, id: string) => gradePlain(typed, q(id, 'ta')).mistake;
    expect(mistake('katta', 'kakimasu')).toEqual({ kind: 'rule', as: 'tte' });
    expect(mistake('kaite', 'kakimasu')).toEqual({ kind: 'te' });
    expect(mistake('kakita', 'kakimasu')).toEqual({ kind: 'stem' });
    expect(mistake('ikita', 'ikimasu')).toEqual({ kind: 'stem' });
  });

  it('tells another plain form and the polite twin apart, and counts them against the form', () => {
    expect(gradePlain('tabenai', q('tabemasu', 'nakatta'))).toEqual({ correct: false, mistake: { kind: 'form', as: 'nai' }, missed: ['plain:nakatta'] });
    expect(gradePlain('tabemasen', q('tabemasu', 'nai', 'casual'))).toEqual({ correct: false, mistake: { kind: 'polite' }, missed: ['plain:nai'] });
  });

  it('counts a wrong rule against the rule, and against the look-alikes', () => {
    expect(isTrap(verb('kaerimasu'))).toBe(true);
    expect(gradePlain('kaenai', q('kaerimasu', 'nai')).missed).toEqual(['plain:nai:u', 'plain:trap']);
    expect(plainKeys(verb('kaerimasu'), 'ta')).toEqual(['plain:ta', 'plain:ta:tte', 'plain:trap']);
  });

  it('offers three different forms to pick, the right one among them, and grades the pick', () => {
    const rng = mulberry32(5);
    for (const v of VERBS_ALL) {
      for (const form of ['nai', 'ta', 'nakatta'] as const) {
        const question = { mode: 'pick' as const, verb: v, form };
        const options = plainPickOptions(question, rng);
        expect(options, v.written).toHaveLength(3);
        expect(new Set(options).size).toBe(3);
        expect(options).toContain(plainPiece(v, form).kana);
      }
    }
    expect(gradePlainPick('かわない', q('kaimasu', 'nai', 'pick')).correct).toBe(true);
    expect(gradePlainPick('かあない', q('kaimasu', 'nai', 'pick')).mistake).toEqual({ kind: 'a' });
    expect(gradePlainPick(null, q('kaimasu', 'nai', 'pick')).correct).toBe(false);
  });
});

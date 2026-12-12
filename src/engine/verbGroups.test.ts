import { describe, expect, it } from 'vitest';
import type { Word } from '../types.ts';
import wordsJson from '../data/words.json';
import { VOCABULARY } from '../data/vocabulary.ts';
import { type VerbGroup, dictionaryPiece, groupKeys, groupLabel, groupOfDictionary, isCompound, isTrap, stemAs } from './verbGroups.ts';
import { VERBS_ALL, verbById } from './verbs.ts';

/** Every verb's dictionary form, written out by hand (by the ます form as it is written: きます is 来ます and 着ます): the derivation is checked against it. */
const DICTIONARY: Record<string, [kana: string, written: string]> = {
  食べます: ['たべる', '食べる'],
  飲みます: ['のむ', '飲む'],
  行きます: ['いく', '行く'],
  来ます: ['くる', '来る'],
  帰ります: ['かえる', '帰る'],
  します: ['する', 'する'],
  見ます: ['みる', '見る'],
  聞きます: ['きく', '聞く'],
  読みます: ['よむ', '読む'],
  書きます: ['かく', '書く'],
  話します: ['はなす', '話す'],
  買います: ['かう', '買う'],
  会います: ['あう', '会う'],
  起きます: ['おきる', '起きる'],
  寝ます: ['ねる', '寝る'],
  働きます: ['はたらく', '働く'],
  休みます: ['やすむ', '休む'],
  勉強します: ['べんきょうする', '勉強する'],
  作ります: ['つくる', '作る'],
  洗います: ['あらう', '洗う'],
  遊びます: ['あそぶ', '遊ぶ'],
  泳ぎます: ['およぐ', '泳ぐ'],
  歩きます: ['あるく', '歩く'],
  走ります: ['はしる', '走る'],
  乗ります: ['のる', '乗る'],
  待ちます: ['まつ', '待つ'],
  使います: ['つかう', '使う'],
  撮ります: ['とる', '撮る'],
  歌います: ['うたう', '歌う'],
  料理します: ['りょうりする', '料理する'],
  掃除します: ['そうじする', '掃除する'],
  洗濯します: ['せんたくする', '洗濯する'],
  散歩します: ['さんぽする', '散歩する'],
  買い物します: ['かいものする', '買い物する'],
  出かけます: ['でかける', '出かける'],
  教えます: ['おしえる', '教える'],
  習います: ['ならう', '習う'],
  開けます: ['あける', '開ける'],
  閉めます: ['しめる', '閉める'],
  つけます: ['つける', 'つける'],
  見せます: ['みせる', '見せる'],
  忘れます: ['わすれる', '忘れる'],
  覚えます: ['おぼえる', '覚える'],
  出ます: ['でる', '出る'],
  借ります: ['かりる', '借りる'],
  降ります: ['おりる', '降りる'],
  入ります: ['はいる', '入る'],
  紹介します: ['しょうかいする', '紹介する'],
  住みます: ['すむ', '住む'],
  あります: ['ある', 'ある'],
  脱ぎます: ['ぬぐ', '脱ぐ'],
  入れます: ['いれる', '入れる'],
  着ます: ['きる', '着る'],
  着替えます: ['きがえる', '着替える'],
  います: ['いる', 'いる'],
  電話します: ['でんわする', '電話する'],
  貸します: ['かす', '貸す'],
  止まります: ['とまる', '止まる'],
  かかります: ['かかる', 'かかる'],
  乗り換えます: ['のりかえる', '乗り換える'],
  押します: ['おす', '押す'],
  引きます: ['ひく', '引く'],
  温めます: ['あたためる', '温める'],
  運動します: ['うんどうする', '運動する'],
  着きます: ['つく', '着く'],
  旅行します: ['りょこうする', '旅行する'],
  登ります: ['のぼる', '登る'],
  送ります: ['おくる', '送る'],
  あげます: ['あげる', 'あげる'],
  浴びます: ['あびる', '浴びる'],
  できます: ['できる', 'できる'],
  分かります: ['わかる', '分かる'],
  呼びます: ['よぶ', '呼ぶ'],
  選びます: ['えらぶ', '選ぶ'],
  飛びます: ['とぶ', '飛ぶ'],
  頼みます: ['たのむ', '頼む'],
  死にます: ['しぬ', '死ぬ'],
  急ぎます: ['いそぐ', '急ぐ'],
  出します: ['だす', '出す'],
  消します: ['けす', '消す'],
  返します: ['かえす', '返す'],
  持ちます: ['もつ', '持つ'],
};

const verb = (id: string) => verbById(id)!;

describe('dictionary forms', () => {
  it('derives every verb’s dictionary form, in kana and as written', () => {
    expect(Object.keys(DICTIONARY).sort()).toEqual(VERBS_ALL.map((v) => v.written).sort());
    for (const v of VERBS_ALL) {
      const piece = dictionaryPiece(v);
      expect([piece.kana, piece.written], v.written).toEqual(DICTIONARY[v.written]);
    }
  });

  it('splits it into what it shares with the ます form and what changes', () => {
    const parts = (id: string) => [dictionaryPiece(verb(id)).head, dictionaryPiece(verb(id)).tail];
    expect(parts('tabemasu')).toEqual(['たべ', 'る']);
    expect(parts('kakimasu')).toEqual(['か', 'く']);
    expect(parts('kaerimasu')).toEqual(['かえ', 'る']);
    expect(parts('kimasu')).toEqual(['', 'くる']);
    expect(parts('benkyoushimasu')).toEqual(['べんきょう', 'する']);
    for (const v of VERBS_ALL) expect(dictionaryPiece(v).head + dictionaryPiece(v).tail).toBe(dictionaryPiece(v).kana);
  });

  it('gives the stem a group’s rule would make of a dictionary form', () => {
    expect([stemAs('かえる', 'u'), stemAs('かえる', 'ru')]).toEqual(['かえり', 'かえ']);
    expect([stemAs('たべる', 'ru'), stemAs('たべる', 'u')]).toEqual(['たべ', 'たべり']);
    expect([stemAs('かく', 'u'), stemAs('かく', 'ru')]).toEqual(['かき', null]);
    expect([stemAs('する', 'irregular'), stemAs('くる', 'irregular'), stemAs('べんきょうする', 'irregular')]).toEqual(['し', 'き', 'べんきょうし']);
    // The right group's stem is the one in front of ます.
    for (const v of VERBS_ALL) expect(stemAs(dictionaryPiece(v).kana, v.group), v.masu).toBe(v.masu.slice(0, -2));
  });
});

describe('groups', () => {
  it('has verbs of every group', () => {
    const count = (group: VerbGroup) => VERBS_ALL.filter((v) => v.group === group).length;
    expect([count('ru'), count('u'), count('irregular')]).toEqual([24, 46, 12]);
  });

  it('finds the う-verbs that end like る-verbs', () => {
    expect(
      VERBS_ALL.filter(isTrap)
        .map((v) => dictionaryPiece(v).kana)
        .sort(),
    ).toEqual(['かえる', 'はいる', 'はしる'].sort());
    expect(groupKeys(verb('kaerimasu'))).toEqual(['stem:u', 'trap']);
    expect(groupKeys(verb('tabemasu'))).toEqual(['stem:ru']);
    expect(groupKeys(verb('shimasu'))).toEqual(['stem:irregular']);
  });

  it('knows the ～する verbs from する itself', () => {
    expect(VERBS_ALL.filter(isCompound)).toHaveLength(10);
    expect(isCompound(verb('shimasu'))).toBe(false);
    expect(isCompound(verb('kimasu'))).toBe(false);
  });
});

/** Every verb of the word list with its group, written out by hand. */
const WORD_GROUPS: Record<VerbGroup, string> = {
  ru: 'たべる みる ねる おきる おしえる あける しめる わすれる おぼえる はじめる きる いれる きがえる いる かりる おりる のりかえる あたためる あびる あげる できる',
  u:
    'いく かえる のむ きく はなす よむ かく かう うる あるく はしる およぐ あそぶ まつ あう わかる ならう つくる すわる たつ もつ あらう うたう わらう なく すむ はたらく やすむ つかう おもう なる のる おわる ' +
    'ある はいる ぬぐ かす とまる かかる おす ひく つく のぼる おくる とる',
  irregular: 'くる する しょうかいする でんわする べんきょうする うんどうする そうじする りょこうする',
};

describe('the group of a word', () => {
  const verbs = (wordsJson as Word[]).filter((w) => w.category === 'verbs');

  it('is told from the dictionary form for every verb of the word list', () => {
    const expected = new Map(Object.entries(WORD_GROUPS).flatMap(([group, list]) => list.split(' ').map((kana) => [kana, group] as const)));
    expect(verbs.map((w) => w.kana).sort()).toEqual([...expected.keys()].sort());
    for (const w of verbs) expect(groupOfDictionary(w.kana, w.kanji), w.kana).toBe(expected.get(w.kana));
  });

  it('has every verb of the vocabulary in the drill, in the same group', () => {
    const drill = new Map(VERBS_ALL.map((v) => [dictionaryPiece(v).written, v.group]));
    for (const w of VOCABULARY.filter((x) => x.group)) expect(drill.get(w.written ?? w.kana), w.kana).toBe(w.group);
  });

  it('agrees with the groups of the drill’s own verbs', () => {
    for (const v of VERBS_ALL) expect(groupOfDictionary(dictionaryPiece(v).kana, dictionaryPiece(v).written), v.masu).toBe(v.group);
  });

  it('goes by how a verb is written where two sound the same', () => {
    expect(groupOfDictionary('きる', '着る')).toBe('ru');
    expect(groupOfDictionary('きる', '切る')).toBe('u');
  });

  it('is on every verb of the vocabulary, and on nothing else', () => {
    const ids = new Set(verbs.map((w) => w.id));
    const withGroup = VOCABULARY.filter((w) => w.group !== undefined);
    expect(withGroup).toHaveLength(53);
    for (const w of VOCABULARY) expect(w.group !== undefined, w.kana).toBe(ids.has(w.id));
    const group = (kana: string) => VOCABULARY.find((w) => w.kana === kana)?.group;
    expect([group('たべる'), group('はいる'), group('きる'), group('いる'), group('ある'), group('くる'), group('でんわする')]).toEqual(['ru', 'u', 'ru', 'ru', 'u', 'irregular', 'irregular']);
  });

  it('is said with a warning where the ending misleads', () => {
    expect(groupLabel('ru', 'たべる')).toBe('る-verb (Group 2)');
    expect(groupLabel('u', 'のむ')).toBe('う-verb (Group 1)');
    expect(groupLabel('u', 'はいる')).toBe('う-verb (Group 1), although it ends like a る-verb');
    expect(groupLabel('irregular', 'する')).toBe('Irregular verb (Group 3)');
  });
});

import { describe, expect, it } from 'vitest';
import { toRomaji } from './romaji.ts';
import { hiraganaToKatakana, katakanaToHiragana } from './script.ts';

describe('toRomaji: single kana', () => {
  // Hand-written expected values, independent of the implementation's tables.
  const EXPECTED: Record<string, string> = {
    あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
    か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
    さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so',
    た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
    な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
    は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
    ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
    や: 'ya', ゆ: 'yu', よ: 'yo',
    ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
    わ: 'wa', を: 'o', ん: 'n',
    が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
    ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
    だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
    ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
    ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
    きゃ: 'kya', きゅ: 'kyu', きょ: 'kyo',
    しゃ: 'sha', しゅ: 'shu', しょ: 'sho',
    ちゃ: 'cha', ちゅ: 'chu', ちょ: 'cho',
    にゃ: 'nya', にゅ: 'nyu', にょ: 'nyo',
    ひゃ: 'hya', ひゅ: 'hyu', ひょ: 'hyo',
    みゃ: 'mya', みゅ: 'myu', みょ: 'myo',
    りゃ: 'rya', りゅ: 'ryu', りょ: 'ryo',
    ぎゃ: 'gya', ぎゅ: 'gyu', ぎょ: 'gyo',
    じゃ: 'ja', じゅ: 'ju', じょ: 'jo',
    びゃ: 'bya', びゅ: 'byu', びょ: 'byo',
    ぴゃ: 'pya', ぴゅ: 'pyu', ぴょ: 'pyo',
  };

  it.each(Object.entries(EXPECTED))('%s → %s', (kana, romaji) => {
    expect(toRomaji(kana)).toBe(romaji);
  });

  it.each(Object.entries(EXPECTED))('katakana of %s → %s', (kana, romaji) => {
    expect(toRomaji(hiraganaToKatakana(kana))).toBe(romaji);
  });

  it.each([
    ['ファ', 'fa'], ['フィ', 'fi'], ['フェ', 'fe'], ['フォ', 'fo'],
    ['ティ', 'ti'], ['ディ', 'di'], ['ウィ', 'wi'], ['ウェ', 'we'], ['ヴ', 'vu'],
  ])('extended %s → %s', (kana, romaji) => {
    expect(toRomaji(kana)).toBe(romaji);
  });

  it.each([
    ['シェフ', 'shefu'],
    ['チェック', 'chekku'],
    ['ジェット', 'jetto'],
  ])('loanword digraphs シェ チェ ジェ: %s → %s', (kana, romaji) => {
    expect(toRomaji(kana)).toBe(romaji);
  });
});

describe('toRomaji: ん', () => {
  it.each([
    ['かんい', "kan'i"],
    ['ほんや', "hon'ya"],
    ['きんようび', "kin'youbi"],
    ['れんあい', "ren'ai"],
    ['せんえん', "sen'en"],
    ['しんぶん', 'shinbun'],
    ['かんぱい', 'kanpai'],
    ['みんな', 'minna'],
    ['ほん', 'hon'],
    ['かに', 'kani'],
  ])('%s → %s', (kana, romaji) => {
    expect(toRomaji(kana)).toBe(romaji);
  });

  it('does not add an apostrophe before a combo starting with a consonant', () => {
    expect(toRomaji('こんにゃく')).toBe('konnyaku');
    expect(toRomaji('べんきょう')).toBe('benkyou');
  });
});

describe('toRomaji: っ', () => {
  it.each([
    ['まっちゃ', 'matcha'],
    ['きって', 'kitte'],
    ['がっこう', 'gakkou'],
    ['ざっし', 'zasshi'],
    ['ちょっと', 'chotto'],
    ['いっぱい', 'ippai'],
    ['みっつ', 'mittsu'],
    ['こっち', 'kotchi'],
    ['ベッド', 'beddo'],
    ['ファッション', 'fasshon'],
    ['カップ', 'kappu'],
  ])('%s → %s', (kana, romaji) => {
    expect(toRomaji(kana)).toBe(romaji);
  });
});

describe('toRomaji: long vowels', () => {
  it.each([
    ['おう', 'ou'],
    ['ええ', 'ee'],
    ['おかあさん', 'okaasan'],
    ['とうきょう', 'toukyou'],
    ['ぎゅうにゅう', 'gyuunyuu'],
  ])('hiragana long vowels are literal: %s → %s', (kana, romaji) => {
    expect(toRomaji(kana)).toBe(romaji);
  });

  it.each([
    ['コーヒー', 'koohii'],
    ['ラーメン', 'raamen'],
    ['パーティー', 'paatii'],
    ['ケーキ', 'keeki'],
    ['スーパー', 'suupaa'],
    ['ジュース', 'juusu'],
    ['フォーク', 'fooku'],
  ])('ー repeats the previous vowel: %s → %s', (kana, romaji) => {
    expect(toRomaji(kana)).toBe(romaji);
  });
});

describe('toRomaji: invalid input', () => {
  it('maps the empty string to the empty string', () => {
    expect(toRomaji('')).toBe('');
  });

  it.each(['ka', '山', 'か ', 'ゃ', 'ヴァ'])('throws on unsupported characters: %j', (input) => {
    expect(() => toRomaji(input)).toThrow(/unsupported character/);
  });

  it.each(['あっ', 'っ', 'かっあ', 'かっん', 'かっー', 'かっっか'])('throws on misplaced っ: %j', (input) => {
    expect(() => toRomaji(input)).toThrow(/っ must be followed/);
  });

  it.each(['ー', 'ンー', 'ーカ'])('throws on misplaced ー: %j', (input) => {
    expect(() => toRomaji(input)).toThrow(/ー must follow/);
  });
});

describe('script conversion', () => {
  it('round-trips hiragana ↔ katakana and leaves ー and ASCII alone', () => {
    expect(hiraganaToKatakana('きゃっ')).toBe('キャッ');
    expect(katakanaToHiragana('コーヒー')).toBe('こーひー');
    expect(katakanaToHiragana('ヴ')).toBe('ゔ');
    expect(hiraganaToKatakana('abc')).toBe('abc');
  });
});

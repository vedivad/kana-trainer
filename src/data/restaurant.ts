// The restaurant scene (the course's lesson 6, dialogues A to C): what is on the menu, what can be ordered,
// and every line that can be said. The learner is the guest; the waiter is the other speaker.
// `written` is the line as it is normally written; the clips are made from it (engine/story.ts).

export interface MenuItem {
  kana: string;
  written: string;
  meaning: string;
  /** How several of them are called in an instruction ("3 draft beers"). */
  plural: string;
  yen: number;
}

export const MENU = {
  beer: { kana: 'なまビール', written: '生ビール', meaning: 'draft beer', plural: 'draft beers', yen: 500 },
  oolong: { kana: 'ウーロンちゃ', written: 'ウーロン茶', meaning: 'oolong tea', plural: 'oolong teas', yen: 300 },
  cola: { kana: 'コーラ', written: 'コーラ', meaning: 'cola', plural: 'colas', yen: 300 },
  juice: { kana: 'ジュース', written: 'ジュース', meaning: 'juice', plural: 'juices', yen: 350 },
  coffee: { kana: 'ホットコーヒー', written: 'ホットコーヒー', meaning: 'hot coffee', plural: 'hot coffees', yen: 400 },
  karaage: { kana: 'からあげ', written: '唐揚げ', meaning: 'fried chicken', plural: 'fried chicken', yen: 600 },
} satisfies Record<string, MenuItem>;

export type MenuId = keyof typeof MENU;

/** The orders a visit can have: two drinks with a count each (karaage is always added after). */
export const ORDERS: readonly { id: string; items: readonly [[MenuId, number], [MenuId, number]] }[] = [
  { id: 'a', items: [['beer', 3], ['oolong', 1]] },
  { id: 'b', items: [['cola', 2], ['coffee', 1]] },
  { id: 'c', items: [['beer', 1], ['juice', 2]] },
];

/** Counting things with つ, as far as an order goes, and the two that sound like others. */
export const TSU: readonly { n: number; kana: string; written: string; meaning: string }[] = [
  { n: 1, kana: 'ひとつ', written: '一つ', meaning: 'one' },
  { n: 2, kana: 'ふたつ', written: '二つ', meaning: 'two' },
  { n: 3, kana: 'みっつ', written: '三つ', meaning: 'three' },
  { n: 4, kana: 'よっつ', written: '四つ', meaning: 'four' },
  { n: 6, kana: 'むっつ', written: '六つ', meaning: 'six' },
  { n: 8, kana: 'やっつ', written: '八つ', meaning: 'eight' },
];

export const PARTIES: readonly { n: number; kana: string; written: string; meaning: string }[] = [
  { n: 1, kana: 'ひとりです。', written: '一人です。', meaning: 'One person.' },
  { n: 2, kana: 'ふたりです。', written: '二人です。', meaning: 'Two people.' },
  { n: 3, kana: 'さんにんです。', written: '三人です。', meaning: 'Three people.' },
  { n: 4, kana: 'よにんです。', written: '四人です。', meaning: 'Four people.' },
];

export const SEATS = [
  { id: 'table', kana: 'テーブルで おねがいします。', written: 'テーブルでお願いします。', meaning: 'A table, please.', want: 'You’d like a table.' },
  { id: 'zashiki', kana: 'ざしきで おねがいします。', written: '座敷でお願いします。', meaning: 'The tatami room, please.', want: 'You’d like the tatami room.' },
] as const;

/** The waiter's fixed lines. */
export const WAITER = {
  welcome: { kana: 'いらっしゃいませ。おきゃくさま、なんめいさまですか。', written: 'いらっしゃいませ。お客様、何名様ですか。', meaning: 'Welcome. How many are you?' },
  seats: { kana: 'テーブルと ざしきが ございますが。', written: 'テーブルと座敷がございますが。', meaning: 'We have tables and a tatami room.' },
  thisWay: { kana: 'こちらへ どうぞ。', written: 'こちらへどうぞ。', meaning: 'This way, please.' },
  yes: { kana: 'はい。', written: 'はい。', meaning: 'Yes?' },
  certainly: { kana: 'はい、かしこまりました。', written: 'はい、かしこまりました。', meaning: 'Certainly.' },
  together: { kana: 'ごいっしょで よろしいですか。', written: 'ご一緒でよろしいですか。', meaning: 'Are you paying together?' },
  thanks: { kana: 'ありがとうございました。', written: 'ありがとうございました。', meaning: 'Thank you very much.' },
  again: { kana: 'すみません、もういちど おねがいします。', written: 'すみません、もう一度お願いします。', meaning: 'Sorry, once more, please.' },
} as const;

/** The guest's fixed lines, each with the things one might say instead (and what those mean). */
export const GUEST = {
  excuse: {
    kana: 'すみません。',
    written: 'すみません。',
    meaning: 'Excuse me.',
    instead: [
      { kana: 'いただきます。', meaning: 'said before eating' },
      { kana: 'ありがとう。', meaning: 'Thanks.' },
    ],
  },
  karaage: {
    kana: 'あと、からあげ、おねがいします。',
    written: 'あと、唐揚げ、お願いします。',
    meaning: 'And fried chicken, please.',
    instead: [
      { kana: 'からあげは おいしいです。', meaning: 'Fried chicken is delicious.' },
      { kana: 'からあげは いくらですか。', meaning: 'How much is the fried chicken?' },
    ],
  },
  bill: {
    kana: 'おかいけい、おねがいします。',
    written: 'お会計、お願いします。',
    meaning: 'The bill, please.',
    instead: [
      { kana: 'おみず、おねがいします。', meaning: 'Water, please.' },
      { kana: 'メニュー、おねがいします。', meaning: 'The menu, please.' },
    ],
  },
  yes: { kana: 'はい。', written: 'はい。', meaning: 'Yes.' },
  separate: { kana: 'べつべつで おねがいします。', written: '別々でお願いします。', meaning: 'Separately, please.' },
  feast: {
    kana: 'ごちそうさまでした。',
    written: 'ごちそうさまでした。',
    meaning: 'Thank you for the meal.',
    instead: [
      { kana: 'いただきます。', meaning: 'said before eating' },
      { kana: 'いらっしゃいませ。', meaning: 'Welcome (said by staff).' },
    ],
  },
} as const;

// The verbs of the verb drill: everyday ones from a beginner's course, among
// them every verb of the vocabulary, in their ます form. Each has something
// natural to go with it, for sentences, and its group, which decides how its
// other forms are made.

/**
 * 'ru': る-verbs (Group 2), whose stem never changes (たべます, たべる).
 * 'u': う-verbs (Group 1), whose last kana changes its vowel (かきます, かく).
 * 'irregular': する, くる and the ～する verbs (Group 3).
 */
export type VerbGroup = 'ru' | 'u' | 'irregular';

export interface Verb {
  /** 'tabemasu': the romaji of the ます form (with a suffix where two verbs share one: きます is くる and きる). */
  id: string;
  /** The ます form in kana. */
  masu: string;
  /** As it is written, for the answer page and the voice: 食べます. */
  written: string;
  /** English, bare and past: ['eat', 'ate']. */
  meaning: [string, string];
  /** The negatives, where "don't" and "didn't" can't make them: ['not be', 'wasn’t']. */
  not?: [string, string];
  /** What goes with it in a sentence: すしを, "sushi". Null: it is never asked as a sentence (すむ is about a state: すんでいます). */
  phrase: { kana: string; meaning: string } | null;
  group: VerbGroup;
}

/** A verb as listed: its id follows from its ます form unless given. */
export type ListedVerb = Omit<Verb, 'id'> & { id?: string };

const verb = (
  masu: string,
  written: string,
  now: string,
  past: string,
  kana: string | null,
  meaning: string,
  group: VerbGroup = 'u',
  extra: Pick<ListedVerb, 'id' | 'not'> = {},
): ListedVerb => ({
  masu,
  written,
  meaning: [now, past],
  phrase: kana === null ? null : { kana, meaning },
  group,
  ...extra,
});

export const VERB_LIST: readonly ListedVerb[] = [
  verb('たべます', '食べます', 'eat', 'ate', 'すしを', 'sushi', 'ru'),
  verb('のみます', '飲みます', 'drink', 'drank', 'みずを', 'water'),
  verb('いきます', '行きます', 'go', 'went', 'がっこうへ', 'to school'),
  verb('きます', '来ます', 'come', 'came', 'うちへ', 'to my place', 'irregular'),
  verb('かえります', '帰ります', 'go home', 'went home', 'はやく', 'early'),
  verb('します', 'します', 'do', 'did', 'しゅくだいを', 'homework', 'irregular'),
  verb('みます', '見ます', 'watch', 'watched', 'えいがを', 'a film', 'ru'),
  verb('ききます', '聞きます', 'listen to', 'listened to', 'おんがくを', 'music'),
  verb('よみます', '読みます', 'read', 'read', 'ほんを', 'a book'),
  verb('かきます', '書きます', 'write', 'wrote', 'てがみを', 'a letter'),
  verb('はなします', '話します', 'speak', 'spoke', 'にほんごを', 'Japanese'),
  verb('かいます', '買います', 'buy', 'bought', 'やさいを', 'vegetables'),
  verb('あいます', '会います', 'meet', 'met', 'ともだちに', 'a friend'),
  verb('おきます', '起きます', 'get up', 'got up', 'はやく', 'early', 'ru'),
  verb('ねます', '寝ます', 'go to bed', 'went to bed', 'はやく', 'early', 'ru'),
  verb('はたらきます', '働きます', 'work', 'worked', 'かいしゃで', 'at the office'),
  verb('やすみます', '休みます', 'rest', 'rested', 'うちで', 'at home'),
  verb('べんきょうします', '勉強します', 'study', 'studied', 'にほんごを', 'Japanese', 'irregular'),
  verb('つくります', '作ります', 'make', 'made', 'ばんごはんを', 'dinner'),
  verb('あらいます', '洗います', 'wash', 'washed', 'さらを', 'the dishes'),
  verb('あそびます', '遊びます', 'play', 'played', 'こうえんで', 'in the park'),
  verb('およぎます', '泳ぎます', 'swim', 'swam', 'うみで', 'in the sea'),
  verb('あるきます', '歩きます', 'walk', 'walked', 'えきまで', 'to the station'),
  verb('はしります', '走ります', 'run', 'ran', 'こうえんで', 'in the park'),
  verb('のります', '乗ります', 'ride', 'rode', 'でんしゃに', 'the train'),
  verb('まちます', '待ちます', 'wait', 'waited', 'えきで', 'at the station'),
  verb('つかいます', '使います', 'use', 'used', 'はしを', 'chopsticks'),
  verb('とります', '撮ります', 'take', 'took', 'しゃしんを', 'photos'),
  verb('うたいます', '歌います', 'sing', 'sang', 'うたを', 'a song'),
  verb('りょうりします', '料理します', 'cook', 'cooked', 'うちで', 'at home', 'irregular'),
  verb('そうじします', '掃除します', 'clean', 'cleaned', 'へやを', 'the room', 'irregular'),
  verb('せんたくします', '洗濯します', 'do the laundry', 'did the laundry', 'うちで', 'at home', 'irregular'),
  verb('さんぽします', '散歩します', 'take a walk', 'took a walk', 'こうえんを', 'in the park', 'irregular'),
  verb('かいものします', '買い物します', 'go shopping', 'went shopping', 'まちで', 'in town', 'irregular'),
  verb('でかけます', '出かけます', 'go out', 'went out', 'ともだちと', 'with a friend', 'ru'),
  verb('おしえます', '教えます', 'teach', 'taught', 'えいごを', 'English', 'ru'),
  verb('ならいます', '習います', 'learn', 'learned', 'にほんごを', 'Japanese'),
  // Added with the verb groups: more る-verbs (there were six), among them
  // the ones that look like う-verbs (かります, おります), and はいります, which looks like a る-verb.
  verb('あけます', '開けます', 'open', 'opened', 'はこを', 'the box', 'ru'),
  verb('しめます', '閉めます', 'close', 'closed', 'まどを', 'the window', 'ru'),
  verb('つけます', 'つけます', 'turn on', 'turned on', 'でんきを', 'the light', 'ru'),
  verb('みせます', '見せます', 'show', 'showed', 'しゃしんを', 'a photo', 'ru'),
  verb('わすれます', '忘れます', 'forget', 'forgot', 'しゅくだいを', 'the homework', 'ru'),
  verb('おぼえます', '覚えます', 'memorise', 'memorised', 'かんじを', 'kanji', 'ru'),
  verb('でます', '出ます', 'leave', 'left', 'うちを', 'the house', 'ru'),
  verb('かります', '借ります', 'borrow', 'borrowed', 'ほんを', 'a book', 'ru'),
  verb('おります', '降ります', 'get off', 'got off', 'でんしゃを', 'the train', 'ru'),
  verb('はいります', '入ります', 'enter', 'entered', 'へやに', 'the room'),
  // The vocabulary's other verbs, so that every verb learned there can be practised here.
  verb('しょうかいします', '紹介します', 'introduce', 'introduced', 'ともだちを', 'a friend', 'irregular'),
  verb('すみます', '住みます', 'live', 'lived', null, ''),
  verb('あります', 'あります', 'have', 'had', 'じかんが', 'time'),
  verb('ぬぎます', '脱ぎます', 'take off', 'took off', 'くつを', 'my shoes'),
  verb('いれます', '入れます', 'put in', 'put in', 'さとうを', 'sugar', 'ru'),
  // The same ます form as くる's.
  verb('きます', '着ます', 'wear', 'wore', 'きものを', 'a kimono', 'ru', { id: 'kimasu-wear' }),
  verb('きがえます', '着替えます', 'change clothes', 'changed clothes', 'うちで', 'at home', 'ru'),
  verb('います', 'います', 'be', 'was', 'うちに', 'at home', 'ru', { not: ['not be', 'wasn’t'] }),
  verb('でんわします', '電話します', 'phone', 'phoned', 'ははに', 'my mother', 'irregular'),
  verb('かします', '貸します', 'lend', 'lent', 'かさを', 'an umbrella'),
  verb('とまります', '止まります', 'stop', 'stopped', 'でんしゃが', 'the train'),
  verb('かかります', 'かかります', 'take (time)', 'took (time)', 'じかんが', 'time'),
  verb('のりかえます', '乗り換えます', 'change trains', 'changed trains', 'えきで', 'at the station', 'ru'),
  verb('おします', '押します', 'push', 'pushed', 'じてんしゃを', 'the bicycle'),
  verb('ひきます', '引きます', 'pull', 'pulled', 'いすを', 'the chair'),
  verb('あたためます', '温めます', 'warm up', 'warmed up', 'べんとうを', 'the lunch box', 'ru'),
  verb('うんどうします', '運動します', 'exercise', 'exercised', 'そとで', 'outside', 'irregular'),
  verb('つきます', '着きます', 'arrive', 'arrived', 'はやく', 'early'),
  verb('りょこうします', '旅行します', 'travel', 'travelled', 'かぞくと', 'with my family', 'irregular'),
  verb('のぼります', '登ります', 'climb', 'climbed', 'やまに', 'a mountain'),
  // Added with the words of the user's course (its verb sheet and group overview).
  verb('おくります', '送ります', 'send', 'sent', 'てがみを', 'a letter'),
  verb('あげます', 'あげます', 'give', 'gave', 'はなを', 'flowers', 'ru'),
  // シャワーを あびます: the drill's sentences are in hiragana, so it is only asked as "change it".
  verb('あびます', '浴びます', 'take a shower', 'took a shower', null, '', 'ru'),
  verb('できます', 'できます', 'can do', 'could do', 'にほんごが', 'Japanese', 'ru', { not: ['can’t do', 'couldn’t do'] }),
  verb('わかります', '分かります', 'understand', 'understood', 'にほんごが', 'Japanese'),
  // Added with the て-form, whose rule follows from a verb's last kana: only a few verbs ended in ぶ, ぐ, す or つ, and none in ぬ.
  verb('よびます', '呼びます', 'call', 'called', 'ともだちを', 'a friend'),
  verb('えらびます', '選びます', 'choose', 'chose', 'ふくを', 'clothes'),
  verb('とびます', '飛びます', 'fly', 'flew', 'そらを', 'through the sky'),
  verb('たのみます', '頼みます', 'order', 'ordered', 'おちゃを', 'tea'),
  // The only verb that ends in ぬ.
  verb('しにます', '死にます', 'die', 'died', null, ''),
  verb('いそぎます', '急ぎます', 'hurry', 'hurried', 'えきへ', 'to the station'),
  verb('だします', '出します', 'take out', 'took out', 'ごみを', 'the rubbish'),
  verb('けします', '消します', 'turn off', 'turned off', 'でんきを', 'the light'),
  verb('かえします', '返します', 'give back', 'gave back', 'ほんを', 'a book'),
  verb('もちます', '持ちます', 'carry', 'carried', 'かばんを', 'a bag'),
];

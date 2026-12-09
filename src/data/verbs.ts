// The verbs of the verb-forms drill: everyday ones from a beginner's course,
// in their ます form. Each has something natural to go with it, for sentences.

export interface Verb {
  /** 'tabemasu': the romaji of the ます form. */
  id: string;
  /** The ます form in kana. */
  masu: string;
  /** As it is written, for the answer page and the voice: 食べます. */
  written: string;
  /** English, bare and past: ['eat', 'ate']. */
  meaning: [string, string];
  /** What goes with it in a sentence: すしを, "sushi". */
  phrase: { kana: string; meaning: string };
}

const verb = (masu: string, written: string, now: string, past: string, kana: string, meaning: string): Omit<Verb, 'id'> => ({
  masu,
  written,
  meaning: [now, past],
  phrase: { kana, meaning },
});

export const VERB_LIST: readonly Omit<Verb, 'id'>[] = [
  verb('たべます', '食べます', 'eat', 'ate', 'すしを', 'sushi'),
  verb('のみます', '飲みます', 'drink', 'drank', 'みずを', 'water'),
  verb('いきます', '行きます', 'go', 'went', 'がっこうへ', 'to school'),
  verb('きます', '来ます', 'come', 'came', 'うちへ', 'to my place'),
  verb('かえります', '帰ります', 'go home', 'went home', 'はやく', 'early'),
  verb('します', 'します', 'do', 'did', 'しゅくだいを', 'homework'),
  verb('みます', '見ます', 'watch', 'watched', 'えいがを', 'a film'),
  verb('ききます', '聞きます', 'listen to', 'listened to', 'おんがくを', 'music'),
  verb('よみます', '読みます', 'read', 'read', 'ほんを', 'a book'),
  verb('かきます', '書きます', 'write', 'wrote', 'てがみを', 'a letter'),
  verb('はなします', '話します', 'speak', 'spoke', 'にほんごを', 'Japanese'),
  verb('かいます', '買います', 'buy', 'bought', 'やさいを', 'vegetables'),
  verb('あいます', '会います', 'meet', 'met', 'ともだちに', 'a friend'),
  verb('おきます', '起きます', 'get up', 'got up', 'はやく', 'early'),
  verb('ねます', '寝ます', 'go to bed', 'went to bed', 'はやく', 'early'),
  verb('はたらきます', '働きます', 'work', 'worked', 'かいしゃで', 'at the office'),
  verb('やすみます', '休みます', 'rest', 'rested', 'うちで', 'at home'),
  verb('べんきょうします', '勉強します', 'study', 'studied', 'にほんごを', 'Japanese'),
  verb('つくります', '作ります', 'make', 'made', 'ばんごはんを', 'dinner'),
  verb('あらいます', '洗います', 'wash', 'washed', 'さらを', 'the dishes'),
  verb('あそびます', '遊びます', 'play', 'played', 'こうえんで', 'in the park'),
  verb('およぎます', '泳ぎます', 'swim', 'swam', 'うみで', 'in the sea'),
  verb('あるきます', '歩きます', 'walk', 'walked', 'えきまで', 'to the station'),
  verb('はしります', '走ります', 'run', 'ran', 'こうえんで', 'in the park'),
  verb('のります', '乗ります', 'take', 'took', 'でんしゃに', 'the train'),
  verb('まちます', '待ちます', 'wait', 'waited', 'えきで', 'at the station'),
  verb('つかいます', '使います', 'use', 'used', 'はしを', 'chopsticks'),
  verb('とります', '撮ります', 'take', 'took', 'しゃしんを', 'photos'),
  verb('うたいます', '歌います', 'sing', 'sang', 'うたを', 'a song'),
  verb('りょうりします', '料理します', 'cook', 'cooked', 'うちで', 'at home'),
  verb('そうじします', '掃除します', 'clean', 'cleaned', 'へやを', 'the room'),
  verb('せんたくします', '洗濯します', 'do the laundry', 'did the laundry', 'うちで', 'at home'),
  verb('さんぽします', '散歩します', 'take a walk', 'took a walk', 'こうえんを', 'in the park'),
  verb('かいものします', '買い物します', 'go shopping', 'went shopping', 'まちで', 'in town'),
  verb('でかけます', '出かけます', 'go out', 'went out', 'ともだちと', 'with a friend'),
  verb('おしえます', '教えます', 'teach', 'taught', 'えいごを', 'English'),
  verb('ならいます', '習います', 'learn', 'learned', 'にほんごを', 'Japanese'),
];

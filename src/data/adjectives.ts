// The adjectives of the adjective-forms drill: the two lists of the course's
// lesson 9, in their dictionary form. Each has something to describe, for sentences.

export interface Adjective {
  /** 'takai': the romaji of the dictionary form. */
  id: string;
  /** い-adjectives change their own ending; な-adjectives leave it to です. */
  kind: 'i' | 'na';
  kana: string;
  /** As it is written: 高い. */
  written: string;
  meaning: string;
  /** いい and かっこいい: every form but the plain one is built on よ. */
  irregular: boolean;
  /** What it describes in a sentence: この とけいは, "this watch". */
  topic: { kana: string; meaning: string };
}

type Entry = Omit<Adjective, 'id'>;
const entry = (kind: Adjective['kind'], irregular: boolean) => (kana: string, written: string, meaning: string, topic: string, topicMeaning: string): Entry => ({
  kind,
  kana,
  written,
  meaning,
  irregular,
  topic: { kana: topic, meaning: topicMeaning },
});
const i = entry('i', false);
const yo = entry('i', true);
const na = entry('na', false);

export const ADJECTIVE_LIST: readonly Entry[] = [
  i('たかい', '高い', 'expensive', 'この とけいは', 'this watch'),
  i('やすい', '安い', 'cheap', 'この かばんは', 'this bag'),
  i('あたらしい', '新しい', 'new', 'この くるまは', 'this car'),
  i('ふるい', '古い', 'old', 'この うちは', 'this house'),
  i('あつい', '暑い', 'hot', 'へやは', 'the room'),
  i('さむい', '寒い', 'cold', 'そとは', 'outside'),
  i('つめたい', '冷たい', 'cold to the touch', 'みずは', 'the water'),
  i('おおきい', '大きい', 'big', 'この いぬは', 'this dog'),
  i('ちいさい', '小さい', 'small', 'この まちは', 'this town'),
  i('たのしい', '楽しい', 'fun', 'りょこうは', 'the trip'),
  i('おもしろい', '面白い', 'interesting', 'この えいがは', 'this film'),
  i('つまらない', 'つまらない', 'boring', 'この ほんは', 'this book'),
  i('むずかしい', '難しい', 'difficult', 'にほんごは', 'Japanese'),
  i('おいしい', 'おいしい', 'tasty', 'この すしは', 'this sushi'),
  i('やさしい', 'やさしい', 'easy', 'しゅくだいは', 'the homework'),
  i('こわい', '怖い', 'scary', 'この えいがは', 'this film'),
  i('かわいい', 'かわいい', 'cute', 'この ねこは', 'this cat'),
  i('いそがしい', '忙しい', 'busy', 'しごとは', 'work'),
  yo('いい', 'いい', 'good', 'てんきは', 'the weather'),
  yo('かっこいい', 'かっこいい', 'cool', 'この くつは', 'these shoes'),
  na('ひま', '暇', 'free', 'にちようびは', 'Sunday'),
  na('きれい', 'きれい', 'pretty', 'この へやは', 'this room'),
  na('しずか', '静か', 'quiet', 'この まちは', 'this town'),
  na('にぎやか', 'にぎやか', 'lively', 'この みせは', 'this shop'),
  na('げんき', '元気', 'well', 'ともだちは', 'my friend'),
  na('すき', '好き', 'liked', 'やさいは', 'vegetables'),
  na('きらい', '嫌い', 'disliked', 'さかなは', 'fish'),
];

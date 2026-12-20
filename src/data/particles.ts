// The words the particle drill builds its sentences from: everyday places,
// things and verbs, mostly those of the other drills, with the English each
// needs in a sentence ("at home", "to school").

export interface Place {
  kana: string;
  /** Where something is done: "at home". */
  at: string;
  /** Where one goes: "to school"; null where going there isn't asked. */
  to: string | null;
}

const place = (kana: string, at: string, to: string | null): Place => ({ kana, at, to });

export const PLACES = {
  uchi: place('うち', 'at home', 'home'),
  gakkou: place('がっこう', 'at school', 'to school'),
  toshokan: place('としょかん', 'at the library', 'to the library'),
  kouen: place('こうえん', 'in the park', 'to the park'),
  mise: place('みせ', 'at the shop', 'to the shop'),
  machi: place('まち', 'in town', 'to town'),
  heya: place('へや', 'in my room', null),
  daigaku: place('だいがく', 'at university', 'to university'),
  shokudou: place('しょくどう', 'in the cafeteria', 'to the cafeteria'),
  eki: place('えき', 'at the station', 'to the station'),
  umi: place('うみ', 'by the sea', 'to the sea'),
  ginkou: place('ぎんこう', 'at the bank', 'to the bank'),
  kaisha: place('かいしゃ', 'at the office', 'to the office'),
} as const;
export type PlaceId = keyof typeof PLACES;

export interface Action {
  object: string;
  objectMeaning: string;
  verb: string;
  verbMeaning: string;
  /** Where it is naturally done; the first is the usual one. */
  places: readonly PlaceId[];
}

const action = (object: string, objectMeaning: string, verb: string, verbMeaning: string, ...places: PlaceId[]): Action => ({ object, objectMeaning, verb, verbMeaning, places });

export const ACTIONS: readonly Action[] = [
  action('すし', 'sushi', 'たべます', 'eat', 'uchi', 'shokudou'),
  action('さかな', 'fish', 'たべます', 'eat', 'shokudou', 'uchi'),
  action('みず', 'water', 'のみます', 'drink', 'kouen', 'uchi'),
  action('おちゃ', 'tea', 'のみます', 'drink', 'uchi', 'mise'),
  action('おんがく', 'music', 'ききます', 'listen to', 'heya', 'uchi'),
  action('ほん', 'a book', 'よみます', 'read', 'toshokan', 'uchi', 'heya'),
  action('てがみ', 'a letter', 'かきます', 'write', 'heya', 'uchi'),
  action('えいが', 'a film', 'みます', 'watch', 'uchi', 'machi'),
  action('にほんご', 'Japanese', 'べんきょうします', 'study', 'gakkou', 'toshokan', 'daigaku', 'uchi'),
  action('やさい', 'vegetables', 'かいます', 'buy', 'mise', 'machi'),
  action('しゃしん', 'photos', 'とります', 'take', 'kouen', 'machi', 'umi'),
  action('しゅくだい', 'homework', 'します', 'do', 'uchi', 'toshokan', 'gakkou'),
];

/** Who a です sentence is about, with the English verb forms that go with them. */
export const PEOPLE = [
  { kana: 'わたし', subject: 'I', be: 'am', like: 'like', of: 'my' },
  { kana: 'ともだち', subject: 'My friend', be: 'is', like: 'likes', of: 'my friend’s' },
  { kana: 'たなかさん', subject: 'Tanaka-san', be: 'is', like: 'likes', of: 'Tanaka-san’s' },
] as const;

export const ROLES = [
  { kana: 'がくせい', meaning: 'a student' },
  { kana: 'せんせい', meaning: 'a teacher' },
  { kana: 'いしゃ', meaning: 'a doctor' },
  { kana: 'かいしゃいん', meaning: 'an office worker' },
] as const;

/** Where someone is from, for the grammar course's です sentences. */
export const NATIONALITIES = [
  { kana: 'にほんじん', meaning: 'Japanese' },
  { kana: 'アメリカじん', meaning: 'American' },
  { kana: 'ちゅうごくじん', meaning: 'Chinese' },
  { kana: 'イギリスじん', meaning: 'British' },
] as const;

export const BELONGINGS = [
  { kana: 'ほん', meaning: 'book' },
  { kana: 'かばん', meaning: 'bag' },
  { kana: 'くるま', meaning: 'car' },
  { kana: 'とけい', meaning: 'watch' },
  { kana: 'かさ', meaning: 'umbrella' },
] as const;

/** Points in time, which take に. */
export const CLOCK_TIMES = [
  { kana: 'ろくじ', meaning: 'at six', verb: 'おきます', verbMeaning: 'get up' },
  { kana: 'しちじ', meaning: 'at seven', verb: 'おきます', verbMeaning: 'get up' },
  { kana: 'じゅうじ', meaning: 'at ten', verb: 'ねます', verbMeaning: 'go to bed' },
  { kana: 'じゅういちじ', meaning: 'at eleven', verb: 'ねます', verbMeaning: 'go to bed' },
] as const;
export const DAYS = [
  { kana: 'にちようび', meaning: 'On Sunday' },
  { kana: 'げつようび', meaning: 'On Monday' },
  { kana: 'どようび', meaning: 'On Saturday' },
] as const;
/** Times counted from now, which take no particle. */
export const RELATIVE_TIMES = [
  { kana: 'あした', meaning: 'Tomorrow' },
  { kana: 'きょう', meaning: 'Today' },
  { kana: 'まいにち', meaning: 'Every day' },
  { kana: 'まいあさ', meaning: 'Every morning' },
] as const;

/** Verbs whose target takes に, where English has a plain object. */
export const NI_VERBS = [
  { noun: 'ともだち', verb: 'あいます', meaning: 'meet a friend', places: ['eki', 'machi'] },
  { noun: 'せんせい', verb: 'あいます', meaning: 'meet the teacher', places: ['gakkou'] },
  { noun: 'でんしゃ', verb: 'のります', meaning: 'get on the train', places: ['eki'] },
  { noun: 'じてんしゃ', verb: 'のります', meaning: 'ride a bike', places: ['kouen'] },
] as const satisfies readonly { noun: string; verb: string; meaning: string; places: readonly PlaceId[] }[];

/** What there is where: あります for things, います for people and animals. */
export const EXISTENCE = [
  { place: 'へや', where: 'in the room', thing: 'つくえ', meaning: 'a desk', verb: 'あります' },
  { place: 'へや', where: 'in the room', thing: 'とけい', meaning: 'a clock', verb: 'あります' },
  { place: 'つくえの うえ', where: 'on the desk', thing: 'ほん', meaning: 'a book', verb: 'あります' },
  { place: 'つくえの うえ', where: 'on the desk', thing: 'てがみ', meaning: 'a letter', verb: 'あります' },
  { place: 'まち', where: 'in the town', thing: 'としょかん', meaning: 'a library', verb: 'あります' },
  { place: 'まち', where: 'in the town', thing: 'ぎんこう', meaning: 'a bank', verb: 'あります' },
  { place: 'えきの まえ', where: 'in front of the station', thing: 'みせ', meaning: 'a shop', verb: 'あります' },
  { place: 'がっこう', where: 'at the school', thing: 'しょくどう', meaning: 'a cafeteria', verb: 'あります' },
  { place: 'こうえん', where: 'in the park', thing: 'いぬ', meaning: 'a dog', verb: 'います' },
  { place: 'うち', where: 'at home', thing: 'ねこ', meaning: 'a cat', verb: 'います' },
  { place: 'えきの まえ', where: 'in front of the station', thing: 'ともだち', meaning: 'my friend', verb: 'います' },
  { place: 'へや', where: 'in the room', thing: 'せんせい', meaning: 'the teacher', verb: 'います' },
] as const;

export const LIKES = [
  { kana: 'すし', meaning: 'sushi' },
  { kana: 'さかな', meaning: 'fish' },
  { kana: 'やさい', meaning: 'vegetables' },
  { kana: 'おんがく', meaning: 'music' },
  { kana: 'えいが', meaning: 'films' },
  { kana: 'にほんご', meaning: 'Japanese' },
  { kana: 'おちゃ', meaning: 'tea' },
  { kana: 'いぬ', meaning: 'dogs' },
  { kana: 'ねこ', meaning: 'cats' },
] as const;

export const COMPANIONS = [
  { kana: 'ともだち', meaning: 'with a friend' },
  { kana: 'かぞく', meaning: 'with my family' },
  { kana: 'たなかさん', meaning: 'with Tanaka-san' },
] as const;

/** Two things joined by と, with the verb they share. */
export const PAIRS = [
  { first: 'やさい', second: 'さかな', verb: 'かいます', meaning: 'buy vegetables and fish' },
  { first: 'すし', second: 'さかな', verb: 'たべます', meaning: 'eat sushi and fish' },
  { first: 'おちゃ', second: 'みず', verb: 'のみます', meaning: 'drink tea and water' },
  { first: 'ほん', second: 'てがみ', verb: 'よみます', meaning: 'read a book and a letter' },
  { first: 'いぬ', second: 'ねこ', verb: 'すきです', meaning: 'like dogs and cats' },
] as const;

/** How one gets somewhere, for で as "by" (the grammar course's chapter 5); `on` is getting on it, with のります. */
export const VEHICLES = [
  { kana: 'でんしゃ', by: 'by train', on: 'get on the train' },
  { kana: 'バス', by: 'by bus', on: 'get on the bus' },
  { kana: 'くるま', by: 'by car', on: 'get in the car' },
  { kana: 'じてんしゃ', by: 'by bike', on: 'get on the bike' },
  { kana: 'ちかてつ', by: 'by subway', on: 'get on the subway' },
  { kana: 'タクシー', by: 'by taxi', on: 'get in the taxi' },
] as const;

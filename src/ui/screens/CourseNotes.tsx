// The new course's notes (chapters 1, 2 and 5): each point's lesson as one page
// to look things up in later, apart from the interactive lesson that teaches it.
import type { ReactNode } from 'react';
import { MarkedText, Rich } from '../components/CourseQuestions.tsx';
import { LESSON_TEXT } from '../drill.ts';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h4 className="font-semibold">
        <Rich text={title} />
      </h4>
      {children}
    </section>
  );
}

function P({ text }: { text: string }) {
  return (
    <p className={LESSON_TEXT}>
      <Rich text={text} />
    </p>
  );
}

/** Examples, each with its meaning and an optional note. */
function Examples({ rows }: { rows: readonly [string, string, string?][] }) {
  return (
    <ul className="divide-y divide-stone-200 rounded-2xl bg-white ring-1 ring-stone-200 dark:divide-stone-700 dark:bg-stone-800/60 dark:ring-stone-700">
      {rows.map(([ja, en, note]) => (
        <li key={ja} className="px-3 py-2">
          <MarkedText text={ja} className="text-lg" />
          <p className="text-sm text-stone-600 dark:text-stone-300">
            {en}
            {note && (
              <span className="text-stone-500 dark:text-stone-400">
                {' · '}
                <Rich text={note} />
              </span>
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}

const NOTES: Record<string, () => ReactNode> = {
  'intro-wa-desu': () => (
    <>
      <Section title="A は B です: A is B">
        <P text="は (read “wa” as a particle) names who or what the sentence is about; です ends it, for “am”, “is” and “are”. What someone is comes before です, at the end." />
        <Examples rows={[['わたし[は] がくせい[です]', 'I am a student.'], ['たなかさん[は] いしゃ[です]', 'Tanaka-san is a doctor.'], ['ともだち[は] にほんじん[です]', 'My friend is Japanese.']]} />
      </Section>
      <Section title="No “a” or “the”">
        <P text="がくせい is “student”, “a student” and “the student” alike." />
      </Section>
      <Section title="さん">
        <P text="After someone else’s name (Mr, Ms), never after your own: たなかさん, but わたしは たなかです." />
      </Section>
      <Section title="Meeting someone">
        <Examples rows={[['はじめまして。 たなか[です]。 よろしく おねがいします。', 'Nice to meet you. I’m Tanaka. Glad to know you.', 'わたしは left out: it is clear who']]} />
      </Section>
      <Section title="Words">
        <P text="がくせい student · せんせい teacher · いしゃ doctor · かいしゃいん office worker · にほんじん Japanese · アメリカじん American · ちゅうごくじん Chinese · イギリスじん British · ともだち friend" />
      </Section>
    </>
  ),
  'intro-ja-nai': () => (
    <>
      <Section title="じゃないです: is not">
        <P text="Only the end changes: です becomes じゃないです." />
        <Examples rows={[['わたし[は] がくせい[です]', 'I am a student.'], ['わたし[は] がくせい[じゃないです]', 'I’m not a student.']]} />
      </Section>
      <Section title="The same, more formally">
        <Examples rows={[['がくせい[じゃありません]', 'not a student', 'a little more formal'], ['がくせい[ではありません]', 'not a student', 'formal, mostly written; では is read “dewa”']]} />
      </Section>
      <Section title="Isn’t, then is">
        <Examples rows={[['わたし[は] がくせい[じゃないです]。 かいしゃいん[です]。', 'I’m not a student. I’m an office worker.']]} />
      </Section>
    </>
  ),
  'intro-ka': () => (
    <>
      <Section title="か: a question">
        <P text="か at the end makes a question. Nothing else changes, not even the order." />
        <Examples rows={[['たなかさん[は] せんせい[です]', 'Tanaka-san is a teacher.'], ['たなかさん[は] せんせい[ですか]', 'Is Tanaka-san a teacher?']]} />
      </Section>
      <Section title="はい and いいえ">
        <P text="はい (yes) goes with です, いいえ (no) with じゃないです; who it is about is usually left out. いいえ with what someone is instead is right too." />
        <Examples rows={[['はい、 せんせい[です]', 'Yes, (Tanaka-san) is a teacher.'], ['いいえ、 せんせい[じゃないです]', 'No, (Tanaka-san) isn’t a teacher.'], ['いいえ、 いしゃ[です]', 'No, (Tanaka-san) is a doctor.']]} />
      </Section>
      <Section title="“You”">
        <P text="Japanese usually says the person’s name with さん where English says “you”. あなた exists, but can sound distant." />
        <Examples rows={[['たなかさん[は] がくせい[ですか]', 'Are you a student, Tanaka-san?']]} />
      </Section>
    </>
  ),
  'intro-mo': () => (
    <>
      <Section title="も: too">
        <P text="も takes the place of は (never after it: はも is wrong)." />
        <Examples rows={[['たなかさん[は] がくせい[です]', 'Tanaka-san is a student.'], ['わたし[も] がくせい[です]', 'I am a student too.']]} />
      </Section>
      <Section title="Not … either">
        <Examples rows={[['わたし[も] にほんじん[じゃないです]', 'I’m not Japanese either.']]} />
      </Section>
      <Section title="Asking and answering">
        <Examples rows={[['たなかさん[も] がくせい[ですか]', 'Are you a student too, Tanaka-san?'], ['はい、 わたし[も] がくせい[です]', 'Yes, I am a student too.']]} />
      </Section>
    </>
  ),
  'intro-numbers': () => (
    <>
      <Section title="1 to 10">
        <P text="いち 1 · に 2 · さん 3 · よん 4 · ご 5 · ろく 6 · なな 7 · はち 8 · きゅう 9 · じゅう 10" />
        <P text="4, 7 and 9 also have the readings し, しち and く, heard in some words; count with よん, なな and きゅう." />
      </Section>
      <Section title="To 99">
        <P text="Tens in front, then the ones: じゅういち 11 · にじゅう 20 · にじゅうさん 23 · よんじゅうなな 47 · きゅうじゅうきゅう 99." />
      </Section>
      <Section title="Age">
        <P text="The number and さい. 1 いっさい, 8 はっさい, 10 じゅっさい (and so 21 にじゅういっさい, 30 さんじゅっさい); 20 is はたち. Asking: なんさいですか, or politely おいくつですか." />
        <Examples rows={[['わたし[は] にじゅうごさい[です]', 'I am 25.']]} />
      </Section>
      <Section title="Phone numbers">
        <P text="One digit at a time, の for a dash, ゼロ or れい for 0: ゼロ きゅう ゼロ の いち に さん よん …" />
      </Section>
    </>
  ),
  'things-kore': () => (
    <>
      <Section title="これ, それ, あれ: by where it is">
        <P text="これ for something near me, それ for something near you (the one I’m talking to), あれ for something over there, away from us both. どれ asks which one." />
        <Examples rows={[['[これ]は ほんです', 'This is a book.'], ['[それ]は かさです', 'That is an umbrella.'], ['[あれ]は くるまです', 'That over there is a car.'], ['[どれ]ですか', 'Which one?']]} />
        <P text="They stand on their own, with は after them, and take everything from chapter 1: これは ほんじゃないです, それは かさですか, あれも くるまです." />
      </Section>
      <Section title="Answering">
        <P text="What is near the one asking is near them: asked about これ, answer with それ, and the other way round. あれ stays あれ." />
        <Examples rows={[['[これ]は じしょですか', 'Is this a dictionary?', 'Tanaka-san asks, holding it'], ['はい、 [それ]は じしょです', 'Yes, that is a dictionary.', 'you answer']]} />
      </Section>
    </>
  ),
  'things-no': () => (
    <>
      <Section title="A の B">
        <P text="の joins two nouns, the first saying whose the second is, or what kind." />
        <Examples rows={[['わたし[の] ほん', 'my book'], ['たなかさん[の] かさ', 'Tanaka-san’s umbrella'], ['にほん[の] くるま', 'a Japanese car'], ['にほんご[の] じしょ', 'a Japanese dictionary']]} />
      </Section>
      <Section title="Mine">
        <P text="Where it is clear what you mean, the thing is left out: わたしの, “mine”." />
        <Examples rows={[['それは わたし[の]です', 'That is mine.'], ['あれは たなかさん[の]じゃないです', 'That over there isn’t Tanaka-san’s.']]} />
      </Section>
    </>
  ),
  'things-kono': () => (
    <>
      <Section title="この, その, あの: with a noun">
        <P text="The same places as これ, それ, あれ, but always with the noun right after. どの asks which." />
        <Examples rows={[['[この] かさは わたしのです', 'This umbrella is mine.'], ['[その] かばんは たなかさんのです', 'That bag is Tanaka-san’s.'], ['[あの] ひとは せんせいです', 'That person over there is a teacher.'], ['[どの] かさですか', 'Which umbrella?']]} />
      </Section>
      <Section title="The pair">
        <P text="これ never takes a noun (これ かさ is wrong), この never stands alone (このは is wrong)." />
      </Section>
    </>
  ),
  'things-nan-dare': () => (
    <>
      <Section title="なん, だれ, だれの">
        <P text="The question word goes where the answer would, and the sentence ends in ですか." />
        <Examples rows={[['これは [なん]ですか', 'What is this?'], ['あの ひとは [だれ]ですか', 'Who is that person over there?'], ['それは [だれ]の かばんですか', 'Whose bag is that?'], ['これは [だれ]のですか', 'Whose is this?']]} />
      </Section>
      <Section title="Answering">
        <P text="The answer takes the question word’s place; これ and それ turn round." />
        <Examples rows={[['それは なんですか', 'What is that?', 'you ask'], ['これは とけいです', 'This is a watch.', 'they answer']]} />
        <P text="Before ですか it is なん; with verbs you will meet なに (なにを たべますか)." />
      </Section>
    </>
  ),
  'things-ikura': () => (
    <>
      <Section title="いくらですか">
        <Examples rows={[['この かさは [いくら]ですか', 'How much is this umbrella?'], ['はっぴゃくえん[です]', 'It’s ¥800.']]} />
      </Section>
      <Section title="Hundreds and thousands">
        <P text="ひゃく 100 · にひゃく 200 · さんびゃく 300 · よんひゃく 400 · ごひゃく 500 · ろっぴゃく 600 · ななひゃく 700 · はっぴゃく 800 · きゅうひゃく 900" />
        <P text="せん 1,000 · にせん 2,000 · さんぜん 3,000 · よんせん 4,000 · ごせん 5,000 · ろくせん 6,000 · ななせん 7,000 · はっせん 8,000 · きゅうせん 9,000" />
        <P text="ひゃく and せん alone, without いち. The larger part first: せんごひゃくえん, ¥1,500; さんぜんはっぴゃくえん, ¥3,800." />
      </Section>
    </>
  ),
  'go-ni-he': () => (
    <>
      <Section title="に: where you go">
        <P text="The place you go to takes に: where you end up. It goes with the verbs of going: いきます (go), きます (come), かえります (go back: home, to your own country)." />
        <Examples rows={[['がっこう[に] いきます', 'I go to school.'], ['うち[に] かえります', 'I go back home.'], ['としょかん[に] きます', 'I come to the library.']]} />
      </Section>
      <Section title="へ means the same">
        <P text="With verbs of going, へ (read “e”) can take the place of に: towards. Both are right." />
        <Examples rows={[['がっこう[へ] いきます', 'I go to school.']]} />
      </Section>
      <Section title="With a time">
        <P text="A time comes first. A fixed time, the same whenever you say it (a clock time, a day, a date), takes に. A time counted from today takes none (あした, きょう: a different day depending on when you say them), and neither do every-… words (まいにち, まいあさ). After a day of the week, に is sometimes left out too." />
        <Examples
          rows={[
            ['にちようび[に] こうえん[に] いきます', 'On Sunday I go to the park.', 'two に: when, and where to'],
            ['ろくじ[に] うち[に] かえります', 'I go back home at six.'],
            ['あした えき[に] いきます', 'Tomorrow I go to the station.'],
          ]}
        />
      </Section>
      <Section title="The trap">
        <P text="で marks where something happens, not where you go: がっこうで いきます is wrong." />
      </Section>
    </>
  ),
  'go-ni-de': () => (
    <>
      <Section title="The verb decides">
        <P text="The same place takes に when the verb takes you there, で when something happens there." />
        <Examples
          rows={[
            ['としょかん[に] いきます', 'I go to the library.', 'going: に'],
            ['としょかん[で] べんきょうします', 'I study at the library.', 'something happens there: で'],
            ['こうえん[に] いきます', 'I go to the park.'],
            ['こうえん[で] しゃしん[を] とります', 'I take photos in the park.'],
          ]}
        />
      </Section>
      <Section title="あいます and のります take に">
        <P text="Who you meet and what you get on take に, where English has no word at all." />
        <Examples rows={[['ともだち[に] あいます', 'I meet a friend.'], ['でんしゃ[に] のります', 'I get on the train.'], ['えき[で] ともだち[に] あいます', 'I meet a friend at the station.', 'where: で · who: に']]} />
      </Section>
    </>
  ),
  'go-de-means': () => (
    <>
      <Section title="で: how">
        <P text="After a vehicle, で is “by”: how you get there." />
        <Examples rows={[['バス[で] がっこう[に] いきます', 'I go to school by bus.'], ['ちかてつ[で] うち[に] かえります', 'I go home by subway.']]} />
        <P text="でんしゃ train · バス bus · くるま car · じてんしゃ bicycle · ちかてつ subway · タクシー taxi · ひこうき plane" />
        <P text="On foot is あるいて, without で: あるいて いきます." />
      </Section>
      <Section title="Two jobs of で">
        <P text="After a place, で is where something happens; after a vehicle, how. The word tells which." />
        <Examples
          rows={[
            ['えき[で] でんしゃ[に] のります', 'I get on the train at the station.', 'where: で · what you get on: に'],
            ['でんしゃ[で] えき[に] いきます', 'I go to the station by train.', 'how: で · where to: に'],
          ]}
        />
      </Section>
    </>
  ),
  'go-to-with': () => (
    <>
      <Section title="と: with">
        <P text="と after a person: who you do something with." />
        <Examples rows={[['ともだち[と] えいが[を] みます', 'I watch a film with a friend.'], ['かぞく[と] うみ[に] いきます', 'I go to the sea with my family.']]} />
      </Section>
      <Section title="と, は or も">
        <Examples
          rows={[
            ['ともだち[と] いきます', 'I go with a friend.'],
            ['ともだち[は] いきます', 'My friend goes.', 'they are the one who goes'],
            ['ともだち[も] いきます', 'My friend goes too.'],
          ]}
        />
      </Section>
      <Section title="Alone">
        <P text="Alone is ひとりで, with で: ひとりで いきます." />
      </Section>
      <Section title="The chapter in one sentence">
        <Examples rows={[['どようび[に] かぞく[と] くるま[で] うみ[に] いきます', 'On Saturday I go to the sea by car with my family.', 'when に · with と · how で · where to に']]} />
      </Section>
    </>
  ),
};

export function CourseNotes({ pointId }: { pointId: string }) {
  const Notes = NOTES[pointId];
  return <div className="flex flex-col gap-5">{Notes ? <Notes /> : null}</div>;
}

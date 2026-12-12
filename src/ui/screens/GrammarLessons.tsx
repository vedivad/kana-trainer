// The grammar course's lessons, one per point: what it is for, how it is
// made, its trap, and what practice will ask. Read from top to bottom, apart
// from practice.
import type { ReactNode } from 'react';
import type { PointId } from '../../data/grammarCourse.ts';
import {
  GROUP_INFO,
  dictionaryPiece,
  isTrap,
} from '../../engine/verbGroups.ts';
import {
  type Verb,
  type VerbForm,
  NEGATIVE_CUES,
  TIME_CUES,
  VERBS_ALL,
  conjugate,
  verbById,
} from '../../engine/verbs.ts';
import { Ja } from '../components/Drill.tsx';
import { Example, PracticeRound, Section } from '../components/Lesson.tsx';
import { DictionaryKana, MarkedKana } from '../components/VerbDrill.tsx';
import { CARD, LESSON_TEXT } from '../drill.ts';

function verb(id: string): Verb {
  const found = verbById(id);
  if (!found) throw new Error(`No verb ${id}`);
  return found;
}

/** う-verbs that end like る-verbs. */
const TRAPS = VERBS_ALL.filter(isTrap);

const SMALL = 'text-xs text-stone-500 dark:text-stone-400';

/** A verb's dictionary form and its ます form side by side, what changed in the accent colour. */
function MasuPair({ verb: v, note }: { verb: Verb; note?: string }) {
  const masu = conjugate(v, 'masu');
  return (
    <li className="flex flex-wrap items-baseline gap-x-2 px-1 py-1">
      <DictionaryKana
        piece={dictionaryPiece(v)}
        className="text-lg whitespace-nowrap"
      />
      <span className="text-stone-400" aria-label="becomes">
        →
      </span>
      <MarkedKana
        kana={masu.kana}
        plain={masu.head}
        romaji={masu.romaji}
        className="text-lg whitespace-nowrap"
      />
      <span className={`ml-auto text-right ${SMALL}`}>
        {note ? `${v.meaning[0]} · ${note}` : v.meaning[0]}
      </span>
    </li>
  );
}

/** Verbs in their dictionary form next to one form, its ending in the accent colour, with what that form means. */
function FormPairs({ ids, form }: { ids: string[]; form: VerbForm }) {
  return (
    <ul className={CARD}>
      {ids.map((id) => {
        const v = verb(id);
        const done = conjugate(v, form);
        return (
          <li key={id} className="flex flex-wrap items-baseline gap-x-2 px-1 py-1">
            <span className="font-kana text-lg whitespace-nowrap" lang="ja">
              <Ja>{dictionaryPiece(v).kana}</Ja>
            </span>
            <span className="text-stone-400" aria-label="becomes">
              →
            </span>
            <MarkedKana
              kana={done.kana}
              plain={done.stem}
              romaji={done.romaji}
              className="text-lg whitespace-nowrap"
            />
            <span className={`ml-auto text-right ${SMALL}`}>{done.meaning}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** A verb's four polite forms: now or past by yes or no, the endings in the accent colour. */
function FormTable({ id, only }: { id: string; only?: readonly VerbForm[] }) {
  const v = verb(id);
  const cell = (form: VerbForm) => {
    const done = conjugate(v, form);
    const dim = only && !only.includes(form) ? 'opacity-40' : '';
    return (
      <td className={`px-2 py-2 ${dim}`}>
        <MarkedKana
          kana={done.kana}
          plain={done.stem}
          romaji={done.romaji}
          className="text-lg whitespace-nowrap"
        />
        <span className={`block ${SMALL}`}>{done.meaning}</span>
      </td>
    );
  };
  const head = `px-2 pb-1 text-left text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400`;
  return (
    <div className={`${CARD} overflow-x-auto`}>
      <table className="w-full">
        <thead>
          <tr>
            <th className={head} />
            <th className={head}>Yes</th>
            <th className={head}>No</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th className={`${head} align-top pt-3`}>Now</th>
            {cell('masu')}
            {cell('masen')}
          </tr>
          <tr>
            <th className={`${head} align-top pt-3`}>Past</th>
            {cell('mashita')}
            {cell('masendeshita')}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** Cue words with their meaning, in a row of chips. */
function Cues({ cues }: { cues: readonly { kana: string; meaning: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {cues.map((c) => (
        <li key={c.kana} className="rounded-lg bg-white px-2.5 py-1 ring-1 ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700">
          <span className="font-kana" lang="ja">
            <Ja>{c.kana}</Ja>
          </span>{' '}
          <span className={SMALL}>{c.meaning}</span>
        </li>
      ))}
    </ul>
  );
}

function MasuPairs({
  ids,
  notes = {},
}: {
  ids: string[];
  notes?: Record<string, string>;
}) {
  return (
    <ul className={CARD}>
      {ids.map((id) => (
        <MasuPair key={id} verb={verb(id)} note={notes[id]} />
      ))}
    </ul>
  );
}

/** Example lines with their meaning; particles written in `[ ]` are in the accent colour. */
function Lines({
  lines,
}: {
  lines: readonly (readonly [text: string, meaning: string])[];
}) {
  return (
    <ul className={`${CARD} divide-y divide-stone-200 dark:divide-stone-700`}>
      {lines.map(([text, meaning]) => (
        <li
          key={text}
          className="flex items-baseline justify-between gap-3 px-1 py-2"
        >
          <Example text={text} className="text-lg" />
          <span className="text-right text-sm text-stone-500 dark:text-stone-400">
            {meaning}
          </span>
        </li>
      ))}
    </ul>
  );
}

const P = ({ children }: { children: ReactNode }) => (
  <p className={LESSON_TEXT}>{children}</p>
);

// ---- Chapter 1: Saying what something is ----

function WaDesu() {
  return (
    <>
      <Section title="A is B">
        <P>
          The simplest Japanese sentence says what something is. First comes who
          or what the sentence is about, marked with <Ja>は</Ja>. Then what that
          is, and <Ja>です</Ja> at the end.
        </P>
        <Lines
          lines={[
            ['わたし[は] がくせいです', 'I am a student'],
            ['たなかさん[は] せんせいです', 'Tanaka-san is a teacher'],
            ['これ[は] ほんです', 'this is a book'],
          ]}
        />
        <P>
          <Ja>は</Ja> is a particle: a small word after a noun that says what
          the noun does in the sentence. This one says “this is what I’m talking
          about”. <Ja>です</Ja> is “is”, “am” and “are” at once, and it makes
          the sentence polite.
        </P>
      </Section>
      <Section title="Read “wa”">
        <P>
          As a particle, <Ja>は</Ja> is read “wa”, not “ha”. Inside a word it
          keeps its own sound: <Ja>はな</Ja> (flower) is “hana”. It is an old
          spelling that stayed.
        </P>
      </Section>
      <Section title="What Japanese leaves out">
        <P>
          There is no “a” or “the”, and no plural: <Ja>ほん</Ja> is a book, the
          book, or books. <Ja>です</Ja> is the same for I, you and they. And
          once it is clear who a sentence is about, that part is left out: asked
          what you do, you just say <Ja>がくせいです</Ja>.
        </P>
      </Section>
      <Section title="The trap">
        <P>
          <Ja>さん</Ja> goes after other people’s names, never after your own.
          Your name is <Ja>たなか</Ja>, someone else is <Ja>たなかさん</Ja>.
        </P>
      </Section>
      <PracticeRound>
        nothing to choose with only one particle, so <Ja>は</Ja> comes back
        after the lesson on <Ja>も</Ja>, in one round with <Ja>の</Ja> and{' '}
        <Ja>も</Ja>.
      </PracticeRound>
    </>
  );
}

function No() {
  return (
    <>
      <Section title="Whose">
        <P>
          <Ja>の</Ja> goes between two nouns: the first one says whose the
          second is. The owner comes first, as with “’s” in English.
        </P>
        <Lines
          lines={[
            ['わたし[の] ほん', 'my book'],
            ['たなかさん[の] くるま', 'Tanaka-san’s car'],
            ['せんせい[の] かさ', 'the teacher’s umbrella'],
          ]}
        />
      </Section>
      <Section title="What kind">
        <P>
          The first noun can also say what kind the second one is. English would
          use “of” or put the two nouns together.
        </P>
        <Lines
          lines={[
            ['にほんご[の] せんせい', 'a teacher of Japanese'],
            ['だいがく[の] がくせい', 'a university student'],
          ]}
        />
      </Section>
      <Section title="In a sentence">
        <Lines
          lines={[
            ['これ[は] わたし[の] かさです', 'this is my umbrella'],
            ['わたし[の] ともだち[の] くるま', 'my friend’s car'],
          ]}
        />
        <P>
          The second line chains them: my friend, and that friend’s car. Each{' '}
          <Ja>の</Ja> describes the noun right after it.
        </P>
      </Section>
      <PracticeRound>
        together with <Ja>は</Ja> and <Ja>も</Ja>, after the next lesson. The
        English says which: “my” or “of” means <Ja>の</Ja>.
      </PracticeRound>
    </>
  );
}

function Mo() {
  return (
    <>
      <Section title="Too">
        <P>
          <Ja>も</Ja> means “too”, “also”, about the word in front of it.
        </P>
        <Lines
          lines={[
            ['たなかさん[は] がくせいです', 'Tanaka-san is a student'],
            ['わたし[も] がくせいです', 'I am a student too'],
          ]}
        />
      </Section>
      <Section title="In place of は">
        <P>
          <Ja>も</Ja> takes the place of <Ja>は</Ja>: the two never stand
          together. It works for anything a sentence is about.
        </P>
        <Lines
          lines={[
            ['これ[も] ほんです', 'this is a book too'],
            ['これ[も] わたし[の] かさです', 'this is my umbrella too'],
          ]}
        />
      </Section>
      <Section title="The trap">
        <P>
          <Ja>わたしはも</Ja> is wrong. Where English adds “too” at the end of
          the sentence, Japanese changes the particle.
        </P>
      </Section>
      <PracticeRound>
        sentences with <Ja>は</Ja>, <Ja>の</Ja> and <Ja>も</Ja> left out, and
        their meaning. You fill each gap from the left: “too” means <Ja>も</Ja>,
        “my” or “of” means <Ja>の</Ja>, and what the sentence is about takes{' '}
        <Ja>は</Ja>.
      </PracticeRound>
    </>
  );
}

function JaNaiKa() {
  return (
    <>
      <Section title="Isn’t">
        <P>
          To say what something isn’t, <Ja>です</Ja> becomes{' '}
          <Ja>じゃないです</Ja>.
        </P>
        <Lines
          lines={[
            ['がくせい[です]', 'am a student'],
            ['がくせい[じゃないです]', 'am not a student'],
            ['これ[は] ほん[じゃないです]', 'this isn’t a book'],
          ]}
        />
      </Section>
      <Section title="Other ways to say it">
        <P>
          <Ja>じゃありません</Ja> means the same and is a little more formal.{' '}
          <Ja>ではありません</Ja> is more formal still, mostly written. All
          three are polite, and you will hear them all.
        </P>
      </Section>
      <Section title="Questions with か">
        <P>
          <Ja>か</Ja> at the end makes a sentence a question. Nothing else
          changes: no new word order, and in Japanese writing no question mark
          is needed. Spoken, the voice goes up at the end.
        </P>
        <Lines
          lines={[
            ['たなかさん[は] いしゃです[か]', 'is Tanaka-san a doctor?'],
            ['これ[は] あなた[の] かさです[か]', 'is this your umbrella?'],
          ]}
        />
      </Section>
      <Section title="Answering">
        <Lines
          lines={[
            ['はい、いしゃです', 'yes, a doctor'],
            ['いいえ、いしゃじゃないです', 'no, not a doctor'],
          ]}
        />
        <P>
          <Ja>はい</Ja> is “yes”, <Ja>いいえ</Ja> “no”. The answer repeats the
          noun, without <Ja>たなかさんは</Ja>: it is clear who it is about.
        </P>
      </Section>
      <PracticeRound>
        none yet for this point: it needs questions on what a sentence means,
        which the app doesn’t have so far. The questions after this lesson are
        its practice for now.
      </PracticeRound>
    </>
  );
}

// ---- Chapter 2: Doing things ----

function MasuRu() {
  return (
    <>
      <Section title="What it’s for">
        <P>
          A Japanese verb comes at the end of its sentence, and it has a casual
          and a polite way of being said.
        </P>
        <Lines
          lines={[
            ['たべる', 'eat · casual, and how the dictionary lists it'],
            ['たべます', 'eat · polite'],
          ]}
        />
        <P>
          The <Ja>ます</Ja> form is what you use with anyone you don’t know
          well. It says what someone does as a habit, or will do:{' '}
          <Ja>たべます</Ja> is “I eat” and “I will eat”. The verb doesn’t change
          with the person: “I eat”, “she eats” and “they eat” are all{' '}
          <Ja>たべます</Ja>.
        </P>
      </Section>
      <Section title="る-verbs: swap る for ます">
        <P>
          Verbs come in groups, and the group decides how the <Ja>ます</Ja> form
          is made. The easy group are the {GROUP_INFO.ru.name}s (
          {GROUP_INFO.ru.number}): they end in <Ja>る</Ja> after an i- or
          e-sound. Take the <Ja>る</Ja> away and put <Ja>ます</Ja> there.
        </P>
        <MasuPairs ids={['tabemasu', 'mimasu', 'okimasu', 'nemasu']} />
      </Section>
      <Section title="する and くる">
        <P>
          Two verbs follow no rule at all ({GROUP_INFO.irregular.number}). Every{' '}
          <Ja>～する</Ja> verb goes like <Ja>する</Ja>.
        </P>
        <MasuPairs ids={['shimasu', 'kimasu', 'benkyoushimasu']} />
      </Section>
      <PracticeRound>
        a verb in its dictionary form, and you type its <Ja>ます</Ja> form. Only{' '}
        {GROUP_INFO.ru.name}s, <Ja>する</Ja> and <Ja>くる</Ja>.
      </PracticeRound>
    </>
  );
}

function MasuU() {
  return (
    <>
      <Section title="The last kana changes its vowel">
        <P>
          {GROUP_INFO.u.name}s ({GROUP_INFO.u.number}) are most verbs. Their
          last kana always has a u-sound. For the <Ja>ます</Ja> form it stays in
          its row of the kana chart and moves to the i-sound: <Ja>く</Ja>{' '}
          becomes <Ja>き</Ja>. Then comes <Ja>ます</Ja>.
        </P>
        <MasuPairs
          ids={['kakimasu', 'nomimasu', 'kaimasu', 'asobimasu', 'oyogimasu']}
        />
      </Section>
      <Section title="Two to watch">
        <P>
          The kana chart has two rows that don’t sound as regular as they look,
          and it shows here: <Ja>つ</Ja> becomes <Ja>ち</Ja> (chi), and{' '}
          <Ja>す</Ja> becomes <Ja>し</Ja> (shi).
        </P>
        <MasuPairs ids={['machimasu', 'hanashimasu']} />
      </Section>
      <Section title="う-verbs that end in る">
        <P>
          Some {GROUP_INFO.u.name}s end in <Ja>る</Ja>. They change like the
          others: <Ja>る</Ja> becomes <Ja>り</Ja>. How to tell them from{' '}
          {GROUP_INFO.ru.name}s is the next point.
        </P>
        <MasuPairs ids={['tsukurimasu', 'norimasu']} />
      </Section>
      <PracticeRound>
        a verb in its dictionary form, and you type its <Ja>ます</Ja> form. Only{' '}
        {GROUP_INFO.u.name}s.
      </PracticeRound>
    </>
  );
}

function VerbGroup() {
  const line = 'flex items-baseline gap-2 px-1 py-1';
  const arrow = <span className="text-stone-400">→</span>;
  return (
    <>
      <Section title="Why it matters">
        <P>
          Two verbs can end the same way and still make their <Ja>ます</Ja> form
          differently, because they belong to different groups.
        </P>
        <MasuPairs
          ids={['tabemasu', 'tsukurimasu']}
          notes={{
            tabemasu: GROUP_INFO.ru.name,
            tsukurimasu: GROUP_INFO.u.name,
          }}
        />
      </Section>
      <Section title="The ending tells you">
        <ul className={`${CARD} ${LESSON_TEXT}`}>
          <li className={line}>
            <span className="flex-1">
              Not <Ja>る</Ja>: <Ja>かく</Ja>, <Ja>のむ</Ja>
            </span>
            {arrow} {GROUP_INFO.u.name}
          </li>
          <li className={line}>
            <span className="flex-1">
              <Ja>る</Ja> after a, u or o: <Ja>つくる</Ja>, <Ja>のる</Ja>
            </span>
            {arrow} {GROUP_INFO.u.name}
          </li>
          <li className={line}>
            <span className="flex-1">
              <Ja>る</Ja> after i or e: <Ja>みる</Ja>, <Ja>たべる</Ja>
            </span>
            {arrow} {GROUP_INFO.ru.name}
          </li>
        </ul>
      </Section>
      <Section title="Three exceptions">
        <P>
          These end like {GROUP_INFO.ru.name}s and are {GROUP_INFO.u.name}s.
          There are more in the language, but these are the common ones, and
          worth knowing by heart.
        </P>
        <ul className={CARD}>
          {TRAPS.map((v) => (
            <MasuPair key={v.id} verb={v} />
          ))}
        </ul>
      </Section>
      <Section title="する and くる">
        <P>
          They are the only irregular verbs. Anything else is one of the two
          groups.
        </P>
      </Section>
      <PracticeRound>
        the <Ja>ます</Ja> form of any verb, the three exceptions more often.
        Four questions in ten only ask for the group, picked from three buttons.
      </PracticeRound>
    </>
  );
}

function ODe() {
  return (
    <>
      <Section title="What a particle is">
        <P>
          A particle is a small word that comes after a noun and says what that
          noun does in the sentence. English does this with word order and with
          words like “at” and “to”. Japanese does it with particles, and the
          verb always comes last.
        </P>
      </Section>
      <Section title="を: what it is done to">
        <Lines
          lines={[
            ['すし[を] たべます', 'eat sushi'],
            ['ほん[を] よみます', 'read a book'],
          ]}
        />
        <P>
          <Ja>を</Ja> is read “o”, the same as <Ja>お</Ja>. It is only ever this
          particle.
        </P>
      </Section>
      <Section title="で: where it is done">
        <Lines
          lines={[
            ['うち[で] たべます', 'eat at home'],
            ['がっこう[で] べんきょうします', 'study at school'],
          ]}
        />
      </Section>
      <Section title="Both in one sentence">
        <Lines lines={[['うち[で] すし[を] たべます', 'eat sushi at home']]} />
        <P>
          The place usually comes first. Each noun keeps its own particle, so
          the order of the two can change without changing the meaning. The verb
          stays last.
        </P>
      </Section>
      <Section title="The trap">
        <P>
          <Ja>で</Ja> is only for where something is done. Where someone goes,
          and where something is, take another particle. That is a later
          chapter.
        </P>
      </Section>
      <PracticeRound>
        a sentence with every particle left out, and its meaning. You fill the
        gaps from the left. <Ja>は</Ja>, <Ja>の</Ja> and <Ja>も</Ja> from the
        chapter before are among the choices, and some sentences are theirs.
      </PracticeRound>
    </>
  );
}

// ---- Chapter 3: No, and the past ----

function Masen() {
  return (
    <>
      <Section title="Don’t, and won’t">
        <P>
          To say a verb doesn’t happen, put <Ja>ません</Ja> where <Ja>ます</Ja>{' '}
          was. Whatever a verb puts in front of <Ja>ます</Ja>, it puts in front
          of <Ja>ません</Ja>: what you learned about the groups carries over.
        </P>
        <FormPairs
          ids={['tabemasu', 'nomimasu', 'kaerimasu', 'shimasu', 'kimasu']}
          form="masen"
        />
        <P>
          Like <Ja>ます</Ja>, it is now and the future at once:{' '}
          <Ja>たべません</Ja> is “I don’t eat” and “I won’t eat”.
        </P>
      </Section>
      <Section title="Saying no">
        <P>
          A question ends in <Ja>か</Ja> (chapter 1). To answer no, say{' '}
          <Ja>いいえ</Ja> and the verb with <Ja>ません</Ja>.
        </P>
        <Lines
          lines={[
            ['おちゃを のみますか', 'do you drink tea?'],
            ['いいえ、のみません', 'no, I don’t'],
          ]}
        />
      </Section>
      <Section title="The trap">
        <P>
          The group still decides what comes before the ending. <Ja>かえる</Ja>{' '}
          is an う-verb, so it is <Ja>かえりません</Ja>, not{' '}
          <Ja>かえません</Ja>.
        </P>
      </Section>
      <PracticeRound>
        a verb in its dictionary form and what to say in English (“don’t eat”
        or “eat”), and you type it with <Ja>ます</Ja> or <Ja>ません</Ja>.
      </PracticeRound>
    </>
  );
}

function Mashita() {
  return (
    <>
      <Section title="The past">
        <P>
          <Ja>ます</Ja> becomes <Ja>ました</Ja>. For “didn’t”,{' '}
          <Ja>ません</Ja> gets <Ja>でした</Ja>, “was”, after it:{' '}
          <Ja>ませんでした</Ja>. That makes four forms, the same four endings
          on every verb.
        </P>
        <FormTable id="tabemasu" />
      </Section>
      <Section title="On any verb">
        <P>
          The part in front of the ending never changes, so once you know a
          verb’s <Ja>ます</Ja> form you know all four.
        </P>
        <FormPairs
          ids={['nomimasu', 'kaerimasu', 'shimasu', 'kimasu']}
          form="mashita"
        />
      </Section>
      <Section title="No future of its own">
        <P>
          Japanese has a past and a non-past. What will happen takes the same
          form as what happens as a habit: only the past needs an ending of its
          own.
        </P>
      </Section>
      <PracticeRound>
        a verb in its dictionary form and a past in English (“ate” or “didn’t
        eat”), and you type it with <Ja>ました</Ja> or <Ja>ませんでした</Ja>.
      </PracticeRound>
    </>
  );
}

function TimeWords() {
  return (
    <>
      <Section title="The time word says which">
        <P>
          A sentence usually says when: a time word near the start, then what,
          then the verb at the end. The time word decides between now and past.
        </P>
        <Lines
          lines={[
            ['きのう すしを たべました', 'I ate sushi yesterday'],
            ['あした すしを たべます', 'I’ll eat sushi tomorrow'],
            ['まいにち すしを たべます', 'I eat sushi every day'],
          ]}
        />
        <P>These need the past:</P>
        <Cues cues={TIME_CUES.past} />
        <P>These keep it now or future:</P>
        <Cues cues={TIME_CUES.now} />
      </Section>
      <Section title="あまり and ぜんぜん">
        <P>
          Two words only go with a negative verb. The “not” is in the verb, the
          word says how much.
        </P>
        <Cues cues={NEGATIVE_CUES} />
        <Lines
          lines={[
            ['さかなは あまり たべません', 'I don’t eat fish much'],
            ['きのう ぜんぜん ねませんでした', 'I didn’t sleep at all yesterday'],
          ]}
        />
      </Section>
      <Section title="The trap">
        <P>
          <Ja>あまり</Ja> sounds like “a little”, but{' '}
          <Ja>あまり たべます</Ja> is wrong: it needs <Ja>たべません</Ja>. And
          with <Ja>きのう</Ja> and a negative, both have to show:{' '}
          <Ja>ませんでした</Ja>.
        </P>
      </Section>
      <PracticeRound>
        all four forms. Half the questions are sentences with the verb left
        out: the time word and <Ja>あまり</Ja> or <Ja>ぜんぜん</Ja> decide the
        form, and you type it whole.
      </PracticeRound>
    </>
  );
}

/** One lesson per point: a point without one doesn't compile. */
const LESSONS: Record<PointId, () => ReactNode> = {
  'wa-desu': WaDesu,
  no: No,
  mo: Mo,
  'ja-nai-ka': JaNaiKa,
  'masu-ru': MasuRu,
  'masu-u': MasuU,
  'verb-group': VerbGroup,
  'o-de': ODe,
  masen: Masen,
  mashita: Mashita,
  'time-words': TimeWords,
};

export function GrammarLesson({ pointId }: { pointId: string }) {
  const Body = (LESSONS as Record<string, (() => ReactNode) | undefined>)[
    pointId
  ];
  return <div className="flex flex-col gap-6">{Body && <Body />}</div>;
}

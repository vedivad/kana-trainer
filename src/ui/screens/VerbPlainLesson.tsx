// The plain forms explained: a lesson per level, and the reference of every
// verb. Reading is kept apart from practice (VerbPlainPart.tsx), as for the
// て-form.
import { type ReactNode, useEffect } from 'react';
import { dictionaryPiece, isTrap } from '../../engine/verbGroups.ts';
import { type NaiRule, type PlainForm, type PlainLevel, type PlainPiece, PLAIN_LEVELS, naiRule, plainPiece } from '../../engine/verbPlain.ts';
import { tePiece } from '../../engine/verbTe.ts';
import { type Verb, type VerbForm, VERBS_ALL, conjugate, verbById } from '../../engine/verbs.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { Ja } from '../components/Drill.tsx';
import { PracticeRound, Section } from '../components/Lesson.tsx';
import { DictionaryKana, MarkedKana } from '../components/VerbDrill.tsx';
import { CARD, LESSON_TEXT, NOTE } from '../drill.ts';
import { PLAIN_LEVEL_INFO } from '../verbLevels.ts';

function verbs(...ids: string[]): Verb[] {
  return ids.map((id) => {
    const verb = verbById(id);
    if (!verb) throw new Error(`No verb ${id}`);
    return verb;
  });
}

/** A plain form with what the dictionary form didn't have in the accent colour. */
export function PlainKana({ piece, className = '' }: { piece: PlainPiece; className?: string }) {
  return <MarkedKana kana={piece.kana} plain={piece.head} romaji={piece.romaji} className={className} />;
}

const SMALL = 'text-xs text-stone-500 dark:text-stone-400';
const arrow = (
  <span className="text-stone-400" aria-label="becomes">
    →
  </span>
);

/** One verb from a form to another, with a note (its meaning by default). */
function Row({ from, to, note }: { from: ReactNode; to: ReactNode; note: string }) {
  return (
    <li className="flex flex-wrap items-baseline gap-x-2 px-1 py-1">
      <span className="text-lg whitespace-nowrap">{from}</span>
      {arrow}
      <span className="text-lg whitespace-nowrap">{to}</span>
      <span className={`ml-auto text-right ${SMALL}`}>{note}</span>
    </li>
  );
}

/** Verbs from the dictionary form to a plain form. */
function Pairs({ ids, form, notes = {} }: { ids: string[]; form: PlainForm; notes?: Record<string, string> }) {
  return (
    <ul className={CARD}>
      {verbs(...ids).map((v) => {
        const piece = plainPiece(v, form);
        return <Row key={v.id} from={<DictionaryKana piece={dictionaryPiece(v)} />} to={<PlainKana piece={piece} />} note={notes[v.id] ? `${piece.meaning} · ${notes[v.id]}` : piece.meaning} />;
      })}
    </ul>
  );
}

/** Verbs from one plain or て form to another, with what the second adds in the accent colour: かいて → かいた. */
function Steps({ ids, from, to }: { ids: string[]; from: 'te' | PlainForm; to: PlainForm }) {
  return (
    <ul className={CARD}>
      {verbs(...ids).map((v) => {
        const first = from === 'te' ? tePiece(v).kana : plainPiece(v, from).kana;
        const second = plainPiece(v, to);
        // Both changes replace the last kana: て by た, い by かった.
        const shared = first.slice(0, -1);
        return <Row key={v.id} from={<Ja>{first}</Ja>} to={<MarkedKana kana={second.kana} plain={shared} romaji={second.romaji} />} note={second.meaning} />;
      })}
    </ul>
  );
}

/** A verb's four forms, polite and plain side by side: the polite twin, and the plain form under it. */
function Twins({ id }: { id: string }) {
  const v = verbs(id)[0]!;
  const rows: readonly [PlainForm, VerbForm][] = [
    ['dict', 'masu'],
    ['nai', 'masen'],
    ['ta', 'mashita'],
    ['nakatta', 'masendeshita'],
  ];
  return (
    <ul className={`${CARD} divide-y divide-stone-200 dark:divide-stone-700`}>
      {rows.map(([plain, polite]) => {
        const piece = plainPiece(v, plain);
        return (
          <li key={plain} className="flex flex-wrap items-baseline gap-x-2 px-1 py-1.5">
            <Ja className="text-lg whitespace-nowrap text-stone-500 dark:text-stone-400">{conjugate(v, polite).kana}</Ja>
            {arrow}
            <PlainKana piece={piece} className="text-lg whitespace-nowrap" />
            <span className={`ml-auto text-right ${SMALL}`}>{piece.meaning}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** The u-sound kana and the a-sound they become before ない. */
const VOWEL_ROWS: readonly [string, string][] = [
  ['く', 'か'],
  ['ぐ', 'が'],
  ['す', 'さ'],
  ['つ', 'た'],
  ['ぬ', 'な'],
  ['ぶ', 'ば'],
  ['む', 'ま'],
  ['る', 'ら'],
  ['う', 'わ'],
];

function VowelTable() {
  return (
    <ul className={`${CARD} grid grid-cols-3 gap-x-3 gap-y-1 sm:grid-cols-5`}>
      {VOWEL_ROWS.map(([u, a]) => (
        <li key={u} className="flex items-baseline gap-1.5 px-1">
          <Ja className="text-lg">{u}</Ja>
          {arrow}
          <Ja className={`text-lg font-semibold ${a === 'わ' ? 'text-accent-700 dark:text-accent-300' : ''}`}>{a}</Ja>
        </li>
      ))}
    </ul>
  );
}

const P = ({ children }: { children: ReactNode }) => <p className={LESSON_TEXT}>{children}</p>;

/** A level's lesson: what is new, shown on verbs, with its trap and what practice will ask. */
export function PlainLessonContent({ level }: { level: PlainLevel }) {
  switch (level) {
    case 'plain-ru':
      return (
        <div className="flex flex-col gap-6">
          <Section title="What the plain forms are">
            <P>
              Every polite form has a plain twin. The plain forms are what friends and family say to each other, and what goes inside longer sentences, polite or not. The dictionary form is already one of them: the plain “now”.
            </P>
            <Twins id="tabemasu" />
          </Section>
          <Section title="る-verbs: swap る for ない">
            <P>
              The plain negative ends in <Ja>ない</Ja>. A る-verb drops its <Ja>る</Ja> and takes <Ja>ない</Ja>, the same way it took <Ja>ます</Ja>.
            </P>
            <Pairs ids={['tabemasu', 'mimasu', 'okimasu', 'nemasu']} form="nai" />
          </Section>
          <Section title="する and くる">
            <P>The two irregular verbs follow no rule. Every ～する verb goes like する.</P>
            <Pairs ids={['shimasu', 'kimasu', 'benkyoushimasu']} form="nai" />
          </Section>
          <Section title="The trap">
            <P>
              <Ja>くる</Ja> is <Ja>こない</Ja>, with こ: not <Ja>きない</Ja> (that would be <Ja>きる</Ja>, “wear”) and not <Ja>くない</Ja>.
            </P>
          </Section>
          <PracticeRound>
            a る-verb, する or くる, and you type its <Ja>ない</Ja> form. Three of ten start from the polite form instead (<Ja>たべません</Ja> → <Ja>たべない</Ja>).
          </PracticeRound>
        </div>
      );
    case 'plain-u':
      return (
        <div className="flex flex-col gap-6">
          <Section title="う-verbs: u becomes a">
            <P>
              An う-verb changes the vowel of its last kana from u to a, then takes <Ja>ない</Ja>. Where <Ja>ます</Ja> needed the i-sound (<Ja>かきます</Ja>), <Ja>ない</Ja> needs the a-sound.
            </P>
            <Pairs ids={['kakimasu', 'nomimasu', 'hanashimasu', 'machimasu', 'asobimasu']} form="nai" />
            <VowelTable />
          </Section>
          <Section title="う becomes わ">
            <P>
              A verb in <Ja>う</Ja> doesn’t take <Ja>あ</Ja> but <Ja>わ</Ja>: <Ja>かわない</Ja>, never <Ja>かあない</Ja>.
            </P>
            <Pairs ids={['kaimasu', 'aimasu', 'tsukaimasu']} form="nai" />
          </Section>
          <Section title="The traps">
            <P>
              The look-alikes end like る-verbs and are う-verbs, so their <Ja>る</Ja> becomes <Ja>ら</Ja>:
            </P>
            <Pairs ids={['kaerimasu', 'hashirimasu', 'hairimasu']} form="nai" />
            <P>
              And <Ja>ある</Ja> has no <Ja>あらない</Ja>: its plain negative is just <Ja>ない</Ja>.
            </P>
            <Pairs ids={['arimasu']} form="nai" notes={{ arimasu: 'the one exception' }} />
          </Section>
          <PracticeRound>
            mostly う-verbs, and る-verbs for the rest, so the group has to be told. The tricky ones (look-alikes, verbs in <Ja>う</Ja>, <Ja>ある</Ja>) come up more often.
          </PracticeRound>
        </div>
      );
    case 'plain-ta':
      return (
        <div className="flex flex-col gap-6">
          <Section title="The て-form, with た">
            <P>
              The plain past is the <Ja>て</Ja>-form with <Ja>て</Ja> turned into <Ja>た</Ja>, and <Ja>で</Ja> into <Ja>だ</Ja>. Every rule of the <Ja>て</Ja>-form holds, いく’s exception included.
            </P>
            <Steps ids={['tabemasu', 'kakimasu', 'nomimasu', 'oyogimasu', 'kaimasu', 'ikimasu']} from="te" to="ta" />
          </Section>
          <Section title="する and くる">
            <Steps ids={['shimasu', 'kimasu']} from="te" to="ta" />
          </Section>
          <Section title="The trap">
            <P>
              <Ja>た</Ja> doesn’t go where <Ja>ます</Ja> goes on an う-verb: <Ja>かきた</Ja> is wrong, <Ja>かいた</Ja> is right. If the <Ja>て</Ja>-form is known, the <Ja>た</Ja> form is too.
            </P>
          </Section>
          <PracticeRound>every verb, and you type its plain past. Three of ten start from the polite form (<Ja>のみました</Ja> → <Ja>のんだ</Ja>).</PracticeRound>
        </div>
      );
    case 'plain-nakatta':
      return (
        <div className="flex flex-col gap-6">
          <Section title="ない becomes なかった">
            <P>
              The plain past negative is the <Ja>ない</Ja> form made past: <Ja>ない</Ja> becomes <Ja>なかった</Ja>. Whatever came before <Ja>ない</Ja> stays.
            </P>
            <Steps ids={['tabemasu', 'kakimasu', 'kaimasu', 'shimasu', 'kimasu', 'arimasu']} from="nai" to="nakatta" />
          </Section>
          <Section title="Like an い-adjective">
            <P>
              <Ja>ない</Ja> changes the way an い-adjective does (chapter 5): <Ja>たかくない</Ja> → <Ja>たかくなかった</Ja>, <Ja>たべない</Ja> → <Ja>たべなかった</Ja>.
            </P>
          </Section>
          <PracticeRound>every verb, and you type its plain past negative. The hard part is still the <Ja>ない</Ja> form in front.</PracticeRound>
        </div>
      );
    case 'plain-all':
      return (
        <div className="flex flex-col gap-6">
          <Section title="Polite and plain">
            <P>Each polite form has its plain twin, the same on every verb:</P>
            <ul className={`${CARD} flex flex-col gap-1`}>
              {(
                [
                  ['ます', 'the dictionary form'],
                  ['ません', 'ない'],
                  ['ました', 'た'],
                  ['ませんでした', 'なかった'],
                ] as const
              ).map(([polite, plain]) => (
                <li key={polite} className="flex items-baseline gap-2 px-1">
                  <Ja className="w-32 shrink-0 text-lg text-stone-500 dark:text-stone-400">{polite}</Ja>
                  {arrow}
                  <Ja className="text-lg font-semibold text-accent-700 dark:text-accent-300">{plain}</Ja>
                </li>
              ))}
            </ul>
          </Section>
          <Section title="On two verbs">
            <Twins id="kakimasu" />
            <Twins id="kimasu" />
          </Section>
          <Section title="The order to work it out in">
            <P>
              For <Ja>ない</Ja> and <Ja>なかった</Ja>: the group first (look-alikes are う-verbs), then the a-sound, with わ for う. For <Ja>た</Ja>: the <Ja>て</Ja>-form, then た or だ.
            </P>
          </Section>
          <PracticeRound>the three forms mixed. Three of ten start from the polite form, and three are only picked among three forms.</PracticeRound>
        </div>
      );
  }
}

/** A level's lesson as a page of its own: read from top to bottom, then "Practise this". The lessons can be read in a row (← →). */
export function PlainLessonPage({ level, onLevel, onBack, onPractise }: { level: PlainLevel; onLevel: (level: PlainLevel) => void; onBack: () => void; onPractise: () => void }) {
  const index = PLAIN_LEVELS.indexOf(level);
  const previous = PLAIN_LEVELS[index - 1];
  const next = PLAIN_LEVELS[index + 1];

  // A lesson starts at its top. (In braces: newer browsers return a promise from scrollTo, which an effect must not.)
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [level]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') onBack();
      else if (e.key === 'ArrowLeft' && previous) onLevel(previous);
      else if (e.key === 'ArrowRight' && next) onLevel(next);
      else if (e.key === 'Enter' && !(e.target as HTMLElement | null)?.closest('button, a')) onPractise();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previous, next, onLevel, onBack, onPractise]);

  const link = 'text-sm text-accent-700 underline-offset-4 hover:underline dark:text-accent-400';
  return (
    <article className="flex flex-1 flex-col">
      <header className="mb-2 flex min-h-11 items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to practice"
          className="-ml-2 flex size-11 items-center justify-center rounded-full text-2xl text-stone-500 hover:bg-stone-200/60 dark:text-stone-400 dark:hover:bg-stone-800"
        >
          ‹
        </button>
        <p className="flex-1 text-xs font-semibold tracking-wider text-stone-500 uppercase dark:text-stone-400">Verbs · plain forms</p>
        <span className="text-sm text-stone-500 dark:text-stone-400">
          Lesson {index + 1} of {PLAIN_LEVELS.length}
        </span>
      </header>
      <h2 className="mt-2 mb-5 text-2xl font-semibold">
        <Ja wrap>{PLAIN_LEVEL_INFO[level].name}</Ja>
      </h2>
      <PlainLessonContent level={level} />
      <div className="mt-8 flex flex-col gap-3">
        <Button onClick={onPractise}>
          Practise this <KeyHint>Enter</KeyHint>
        </Button>
        <div className="flex justify-between">
          {previous ? (
            <button type="button" onClick={() => onLevel(previous)} className={link}>
              ← Lesson {index}
            </button>
          ) : (
            <span />
          )}
          {next && (
            <button type="button" onClick={() => onLevel(next)} className={link}>
              Lesson {index + 2} →
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

// ---- The reference ----

const REFERENCE: readonly { rule: NaiRule; title: string }[] = [
  { rule: 'ru', title: 'る-verbs · る becomes ない' },
  { rule: 'irregular', title: 'する and くる · no rule' },
  { rule: 'u', title: 'う-verbs · u becomes a' },
  { rule: 'wa', title: 'Verbs in う · う becomes わ' },
  { rule: 'aru', title: 'ある · just ない' },
];

/** The whole reference, for looking a verb up: the twins, then every verb under its ない rule, with its ない and た forms. */
export function PlainAllForms() {
  return (
    <div className="flex flex-col gap-3">
      <div className={CARD}>
        <h3 className="px-1 text-sm font-semibold">Polite and plain</h3>
        <div className="mt-1">
          <Twins id="tabemasu" />
        </div>
        <p className={NOTE}>
          <Ja wrap>ない: る-verbs drop る; う-verbs change u to a (う to わ). た: the て-form with た or だ.</Ja>
        </p>
      </div>
      {REFERENCE.map(({ rule, title }) => (
        <div className={CARD} key={rule}>
          <h3 className="px-1 text-sm font-semibold">
            <Ja wrap>{title}</Ja>
          </h3>
          <ul className="mt-1">
            {VERBS_ALL.filter((v) => naiRule(v) === rule).map((v) => (
              <li key={v.id} className="flex flex-wrap items-baseline gap-x-2 px-1 py-1">
                <Ja className="text-lg whitespace-nowrap">{dictionaryPiece(v).kana}</Ja>
                {arrow}
                <PlainKana piece={plainPiece(v, 'nai')} className="text-lg whitespace-nowrap" />
                <span className="text-stone-400">·</span>
                <PlainKana piece={plainPiece(v, 'ta')} className="text-lg whitespace-nowrap" />
                <span className={`ml-auto text-right ${SMALL}`}>
                  {v.meaning[0]}
                  {isTrap(v) ? ' · ends like a る-verb' : ''}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

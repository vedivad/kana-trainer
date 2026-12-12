// The て-form explained: a lesson per level, and the reference of every verb.
// Reading is kept apart from practice (VerbTePart.tsx): a lesson is read once
// and come back to, a round is played many times.
import { useEffect } from 'react';
import { GROUP_INFO, dictionaryPiece, isTrap } from '../../engine/verbGroups.ts';
import { type TeLevel, type TePiece, type TeRule, TE_LEVELS, TE_RULE_INFO, tePiece, teRule } from '../../engine/verbTe.ts';
import { type Verb, VERBS_ALL, verbById } from '../../engine/verbs.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { Ja } from '../components/Drill.tsx';
import { PracticeRound, Section } from '../components/Lesson.tsx';
import { DictionaryKana, MarkedKana } from '../components/VerbDrill.tsx';
import { CARD, LESSON_TEXT, NOTE } from '../drill.ts';
import { TE_LEVEL_INFO } from '../verbLevels.ts';

function verbs(...ids: string[]): Verb[] {
  return ids.map((id) => {
    const verb = verbById(id);
    if (!verb) throw new Error(`No verb ${id}`);
    return verb;
  });
}

/** The whole table: what a verb ends in, what that becomes, and a verb to show it on. */
const RULE_ROWS: readonly { rule: TeRule; from: string; example: Verb }[] = [
  { rule: 'ru', from: 'る of a る-verb', example: verbs('tabemasu')[0]! },
  { rule: 'tte', from: 'う つ る', example: verbs('kaimasu')[0]! },
  { rule: 'nde', from: 'む ぶ ぬ', example: verbs('nomimasu')[0]! },
  { rule: 'ite', from: 'く', example: verbs('kakimasu')[0]! },
  { rule: 'ide', from: 'ぐ', example: verbs('oyogimasu')[0]! },
  { rule: 'shite', from: 'す', example: verbs('hanashimasu')[0]! },
];
/** Outside the table: the one exception, and the two verbs without a rule. */
const EXCEPTIONS = verbs('ikimasu', 'shimasu', 'kimasu');

/**
 * What the て-form is for, on one verb: it links the verb to what follows,
 * and what follows gives the meaning (and the politeness).
 */
const USES: readonly { after: string; meaning: string; use: string }[] = [
  { after: ' ください', meaning: 'please eat', use: 'asking someone' },
  { after: ' います', meaning: 'am eating', use: 'going on right now' },
  { after: '、ねます', meaning: 'eat, then sleep', use: 'one thing after another' },
  { after: 'も いいです', meaning: 'may eat', use: 'allowing' },
];
const USES_VERB = tePiece(verbs('tabemasu')[0]!).kana;

/** う-verbs that end like る-verbs. */
const TRAPS = VERBS_ALL.filter(isTrap);

/** A て-form with what the dictionary form didn't have in the accent colour. */
export function TeKana({ piece, className = '' }: { piece: TePiece; className?: string }) {
  return <MarkedKana kana={piece.kana} plain={piece.head} romaji={piece.romaji} className={className} />;
}

/** A verb's dictionary form and its て-form side by side, with its meaning. */
function Pair({ verb, note }: { verb: Verb; note?: string }) {
  return (
    <li className="flex items-baseline gap-2 px-1 py-1">
      <DictionaryKana piece={dictionaryPiece(verb)} className="text-lg whitespace-nowrap" />
      <span className="text-stone-400" aria-label="becomes">
        →
      </span>
      <TeKana piece={tePiece(verb)} className="text-lg whitespace-nowrap" />
      <span className="ml-auto text-right text-xs text-stone-500 dark:text-stone-400">{note ?? verb.meaning[0]}</span>
    </li>
  );
}

/** A few verbs a rule is shown on. */
function Pairs({ ids, notes = {} }: { ids: string[]; notes?: Record<string, string> }) {
  return (
    <ul className={CARD}>
      {verbs(...ids).map((v) => (
        <Pair key={v.id} verb={v} note={notes[v.id] && `${v.meaning[0]} · ${notes[v.id]}`} />
      ))}
    </ul>
  );
}

/** Every rule on one line each: what the verb ends in, what that becomes, and an example. */
function RuleTable() {
  const small = 'text-sm text-stone-500 dark:text-stone-400';
  const arrow = <span className="text-stone-400">→</span>;
  return (
    <ul className="mt-1">
      {RULE_ROWS.map(({ rule, from, example }) => (
        <li key={rule} className="flex items-baseline gap-2 px-1 py-1">
          <Ja className="w-28 shrink-0">{from}</Ja>
          {arrow}
          <span className="font-kana text-lg font-semibold text-accent-700 dark:text-accent-300" lang="ja">
            {TE_RULE_INFO[rule].to}
          </span>
          <span className={`ml-auto whitespace-nowrap ${small}`}>
            <Ja>{dictionaryPiece(example).kana}</Ja> → <Ja>{tePiece(example).kana}</Ja>
          </span>
        </li>
      ))}
      <li className={`flex flex-wrap items-baseline gap-x-3 px-1 pt-2 ${small}`}>
        <span className="w-full sm:w-auto">Outside the rules:</span>
        {EXCEPTIONS.map((v) => (
          <span key={v.id} className="whitespace-nowrap">
            <Ja>{dictionaryPiece(v).kana}</Ja> → <Ja>{tePiece(v).kana}</Ja>
          </span>
        ))}
      </li>
    </ul>
  );
}

// ---- Lessons ----

/** What the form is for: the same て-form with four things after it, which are what is in the accent colour. */
function Uses() {
  return (
    <ul className={`${CARD} divide-y divide-stone-200 dark:divide-stone-700`}>
      {USES.map(({ after, meaning, use }) => (
        <li key={after} className="flex items-center justify-between gap-3 px-1 py-2">
          <span className="text-lg whitespace-nowrap">
            <Ja>{USES_VERB}</Ja>
            <Ja className="font-semibold text-accent-700 dark:text-accent-300">{after}</Ja>
          </span>
          <span className="flex flex-col text-right">
            <span className="text-sm">{meaning}</span>
            <span className="text-xs text-stone-500 dark:text-stone-400">{use}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** A level's lesson: what is new, shown on verbs, with its trap and what practice will ask. */
export function TeLessonContent({ level }: { level: TeLevel }) {
  switch (level) {
    case 'te-ru':
      return (
        <div className="flex flex-col gap-6">
          <Section title="What it’s for">
            <p className={LESSON_TEXT}>
              The <Ja>て</Ja>-form links a verb to what comes next. On its own it doesn’t finish a sentence: the words after it give the meaning.
            </p>
            <Uses />
            <p className={LESSON_TEXT}>
              It is not the casual form. All four sentences above are polite, because the politeness sits in the ending (<Ja>ください</Ja>, <Ja>います</Ja>). The casual side of{' '}
              <Ja>たべます</Ja> is the dictionary form itself, <Ja>たべる</Ja>. Friends do say a bare <Ja>たべて</Ja> for “eat!”, which is <Ja>ください</Ja> left out.
            </p>
          </Section>
          <Section title="る-verbs: swap る for て">
            <p className={LESSON_TEXT}>
              A {GROUP_INFO.ru.name} ({GROUP_INFO.ru.number}) has an i- or e-sound before its <Ja>る</Ja>. Take the <Ja>る</Ja> away and put <Ja>て</Ja> there. Nothing else changes.
            </p>
            <Pairs ids={['tabemasu', 'mimasu', 'okimasu', 'nemasu']} />
          </Section>
          <Section title="する and くる">
            <p className={LESSON_TEXT}>
              The two irregular verbs follow no rule, here as everywhere. Every <Ja>～する</Ja> verb goes like <Ja>する</Ja>.
            </p>
            <Pairs ids={['shimasu', 'kimasu', 'benkyoushimasu']} />
          </Section>
          <PracticeRound>
            a verb in its dictionary form, and you type its <Ja>て</Ja>-form. Only {GROUP_INFO.ru.name}s, <Ja>する</Ja> and <Ja>くる</Ja>.
          </PracticeRound>
        </div>
      );
    case 'te-tte':
      return (
        <div className="flex flex-col gap-6">
          <Section title="う-verbs change by their last kana">
            <p className={LESSON_TEXT}>
              An {GROUP_INFO.u.name} ({GROUP_INFO.u.number}) doesn’t simply get <Ja>て</Ja>. Its last kana is replaced, and which kana it is decides by what. There are five cases over
              three lessons. This is the first and the most common.
            </p>
          </Section>
          <Section title="う, つ and る become って">
            <Pairs ids={['kaimasu', 'aimasu', 'machimasu', 'mochimasu', 'tsukurimasu', 'norimasu']} />
            <p className={LESSON_TEXT}>
              The small <Ja>っ</Ja> is a short stop before the t. In romaji the t is doubled: katte, matte, tsukutte.
            </p>
          </Section>
          <Section title="Look at the group first">
            <p className={LESSON_TEXT}>
              Verbs in <Ja>る</Ja> come in both groups, so the ending alone isn’t enough. A {GROUP_INFO.ru.name} only loses its <Ja>る</Ja>; an {GROUP_INFO.u.name} in <Ja>る</Ja> takes{' '}
              <Ja>って</Ja>.
            </p>
            <Pairs ids={['tabemasu', 'tsukurimasu']} notes={{ tabemasu: 'る-verb', tsukurimasu: 'う-verb' }} />
            <p className={LESSON_TEXT}>These three end like {GROUP_INFO.ru.name}s and are {GROUP_INFO.u.name}s. They are worth knowing by heart:</p>
            <ul className={CARD}>
              {TRAPS.map((v) => (
                <Pair key={v.id} verb={v} />
              ))}
            </ul>
          </Section>
          <PracticeRound>
            mostly verbs in <Ja>う</Ja>, <Ja>つ</Ja> and <Ja>る</Ja>, with verbs from lesson 1 mixed in, so you have to tell the group.
          </PracticeRound>
        </div>
      );
    case 'te-nde':
      return (
        <div className="flex flex-col gap-6">
          <Section title="む, ぶ and ぬ become んで">
            <p className={LESSON_TEXT}>
              The last kana turns into <Ja>ん</Ja>, and after <Ja>ん</Ja> the ending is voiced: <Ja>で</Ja>, not <Ja>て</Ja>.
            </p>
            <Pairs ids={['nomimasu', 'yomimasu', 'yasumimasu', 'asobimasu', 'yobimasu', 'shinimasu']} notes={{ shinimasu: 'the only verb in ぬ' }} />
            <p className={LESSON_TEXT}>In romaji: nonde, yonde, asonde.</p>
          </Section>
          <Section title="The trap">
            <p className={LESSON_TEXT}>
              Two verbs can share a <Ja>て</Ja>-form. <Ja>よむ</Ja> (read) and <Ja>よぶ</Ja> (call) are both <Ja>よんで</Ja>. The sentence says which is meant.
            </p>
          </Section>
          <PracticeRound>
            mostly verbs in <Ja>む</Ja>, <Ja>ぶ</Ja> and <Ja>ぬ</Ja>, with verbs from lessons 1 and 2 mixed in.
          </PracticeRound>
        </div>
      );
    case 'te-ite':
      return (
        <div className="flex flex-col gap-6">
          <Section title="く becomes いて">
            <Pairs ids={['kakimasu', 'kikimasu', 'arukimasu']} />
          </Section>
          <Section title="ぐ becomes いで">
            <p className={LESSON_TEXT}>
              The same change, and <Ja>ぐ</Ja> keeps its voicing: it moves into the ending, <Ja>で</Ja>.
            </p>
            <Pairs ids={['oyogimasu', 'isogimasu', 'nugimasu']} />
          </Section>
          <Section title="す becomes して">
            <p className={LESSON_TEXT}>
              The one case that looks like the <Ja>ます</Ja> form: <Ja>はなします</Ja>, <Ja>はなして</Ja>.
            </p>
            <Pairs ids={['hanashimasu', 'kashimasu', 'dashimasu']} />
          </Section>
          <Section title="The one exception: いく">
            <p className={LESSON_TEXT}>
              <Ja>いく</Ja> ends in <Ja>く</Ja> and still takes <Ja>って</Ja>. It is the only う-verb that breaks its rule.
            </p>
            <Pairs ids={['ikimasu']} notes={{ ikimasu: 'not いいて' }} />
          </Section>
          <PracticeRound>
            mostly verbs in <Ja>く</Ja>, <Ja>ぐ</Ja> and <Ja>す</Ja>, with verbs from the lessons before mixed in.
          </PracticeRound>
        </div>
      );
    case 'te-all':
      return (
        <div className="flex flex-col gap-6">
          <Section title="All the rules on one page">
            <div className={CARD}>
              <RuleTable />
            </div>
          </Section>
          <Section title="How to work it out">
            <ol className={`ml-5 flex list-decimal flex-col gap-1.5 ${LESSON_TEXT}`}>
              <li>
                <Ja>する</Ja> or <Ja>くる</Ja> (or a <Ja>～する</Ja> verb)? <Ja>して</Ja>, <Ja>きて</Ja>.
              </li>
              <li>
                A {GROUP_INFO.ru.name}? Swap <Ja>る</Ja> for <Ja>て</Ja>.
              </li>
              <li>
                Otherwise it is an {GROUP_INFO.u.name}: its last kana picks the ending. Remember <Ja>いく</Ja>.
              </li>
            </ol>
          </Section>
          <Section title="Where it goes wrong">
            <p className={LESSON_TEXT}>
              Step 2 is the hard one. These end like {GROUP_INFO.ru.name}s and are {GROUP_INFO.u.name}s, so they take <Ja>って</Ja>:
            </p>
            <ul className={CARD}>
              {TRAPS.map((v) => (
                <Pair key={v.id} verb={v} />
              ))}
            </ul>
            <p className={LESSON_TEXT}>And pairs that differ only in their last kana end differently:</p>
            <Pairs ids={['kaerimasu', 'kaeshimasu', 'kaimasu', 'kakimasu']} />
          </Section>
          <PracticeRound>every verb, the look-alikes more often. Four questions in ten only ask which ending a verb takes, without typing.</PracticeRound>
        </div>
      );
  }
}

/**
 * A lesson as a page of its own: read from top to bottom, then "Practise
 * this". The lessons can be read in a row (← →) without practising between.
 */
export function TeLessonPage({ level, onLevel, onBack, onPractise }: { level: TeLevel; onLevel: (level: TeLevel) => void; onBack: () => void; onPractise: () => void }) {
  const index = TE_LEVELS.indexOf(level);
  const previous = TE_LEVELS[index - 1];
  const next = TE_LEVELS[index + 1];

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
        <p className="flex-1 text-xs font-semibold tracking-wider text-stone-500 uppercase dark:text-stone-400">
          Verbs · <Ja>て</Ja>-form
        </p>
        <span className="text-sm text-stone-500 dark:text-stone-400">
          Lesson {index + 1} of {TE_LEVELS.length}
        </span>
      </header>
      <h2 className="mt-2 mb-5 text-2xl font-semibold">
        <Ja wrap>{TE_LEVEL_INFO[level].name}</Ja>
      </h2>
      <TeLessonContent level={level} />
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

/** The verbs of the reference, by rule; いく stands with the verbs in く, which it ends like. */
const REFERENCE: readonly { rule: TeRule; title: string }[] = [
  { rule: 'ru', title: `${GROUP_INFO.ru.name}s · る becomes て` },
  { rule: 'irregular', title: 'する and くる · no rule' },
  { rule: 'tte', title: 'う つ る become って' },
  { rule: 'nde', title: 'む ぶ ぬ become んで' },
  { rule: 'ite', title: 'く becomes いて' },
  { rule: 'ide', title: 'ぐ becomes いで' },
  { rule: 'shite', title: 'す becomes して' },
];

/** The whole reference, for looking a verb up: the table, then every verb under its rule. */
export function TeAllForms() {
  const under = (rule: TeRule) => VERBS_ALL.filter((v) => teRule(v) === rule || (rule === 'ite' && teRule(v) === 'iku'));
  return (
    <div className="flex flex-col gap-3">
      <div className={CARD}>
        <h3 className="px-1 text-sm font-semibold">The last kana tells you the ending</h3>
        <RuleTable />
        <p className={NOTE}>
          <Ja wrap>る-verbs only swap their る for て. う-verbs change by their last kana.</Ja>
        </p>
      </div>
      {REFERENCE.map(({ rule, title }) => (
        <div className={CARD} key={rule}>
          <h3 className="px-1 text-sm font-semibold">
            <Ja wrap>{title}</Ja>
          </h3>
          <ul className="mt-1">
            {under(rule).map((v) => (
              <Pair key={v.id} verb={v} note={teRule(v) === 'iku' ? `${v.meaning[0]} · the one exception` : isTrap(v) ? `${v.meaning[0]} · ends like a る-verb` : undefined} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

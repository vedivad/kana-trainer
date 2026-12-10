import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { db } from '../../db/instance.ts';
import { getVerbAttempts } from '../../db/repo.ts';
import { VERBS } from '../../engine/config.ts';
import { type DictionaryPiece, type VerbGroup, GROUP_INFO, VERB_GROUPS, dictionaryPiece, isCompound, isTrap } from '../../engine/verbGroups.ts';
import {
  type Cue,
  type Verb,
  type VerbForm,
  type VerbLevel,
  type VerbPiece,
  type VerbQuestion,
  FORM_INFO,
  LEVEL_FORMS,
  NEGATIVE_CUES,
  TIME_CUES,
  VERBS_ALL,
  VERB_FORMS,
  VERB_LEVELS,
  conjugate,
  isGroupLevel,
  verbById,
} from '../../engine/verbs.ts';
import type { VerbAttemptRecord } from '../../types.ts';
import { hasClips, playClips } from '../audio.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { DrillHeader, Ja, LevelChips } from '../components/Drill.tsx';
import { Peek } from '../components/Peek.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { SpeakerButton } from '../components/SpeakerButton.tsx';
import { CARD, NOTE, PROMPT, recentScore, useAnsweredKeys } from '../drill.ts';
import { navigate } from '../router.ts';
import { type VerbFeedback, type VerbItem, type VerbView, VerbPracticeController } from '../state/VerbPracticeController.ts';
import { useAudioEnabled } from '../state/useAudioEnabled.ts';
import { VERB_LEVEL_INFO, loadVerbLevel, saveVerbLevel } from '../verbLevels.ts';
import { useRoundSounds } from '../useRoundSounds.ts';

type Active = Extract<VerbView, { status: 'active' }>;

const verbs = (...ids: string[]) => ids.map((id) => verbById(id)!);

/** The verb the four forms are shown on, and the verbs each group's rule is shown on. */
const EXAMPLE = verbById('tabemasu')!;
const EXAMPLES: Record<'ru' | 'u', readonly Verb[]> = {
  ru: verbs('tabemasu', 'mimasu', 'shimasu', 'kimasu'),
  u: verbs('kakimasu', 'nomimasu', 'kaimasu', 'machimasu', 'hanashimasu', 'tsukurimasu'),
};
/** う-verbs that end like る-verbs. */
const TRAPS = VERBS_ALL.filter(isTrap);

/** "る-verb (Group 2)" */
const groupName = (group: VerbGroup) => `${GROUP_INFO[group].name} (${GROUP_INFO[group].number})`;
/** How a group gets from the dictionary form to what the ending goes on. */
function stemRule(verb: Verb): string {
  if (verb.group === 'ru') return 'drop る';
  const masu = conjugate(verb, 'masu');
  const change = `${dictionaryPiece(verb).tail} becomes ${masu.kana.slice(masu.head.length, -2)}`;
  return verb.group === 'u' ? change : `${isCompound(verb) ? 'like する' : 'no rule'}: ${change}`;
}

/**
 * Verbs, from the dictionary form: pick a level, then rounds. The first three
 * levels ask for the ます form (and the group), the last three for one of the
 * four polite forms, alone or as a sentence's cue words decide it.
 */
export function VerbPracticeScreen() {
  const [level, setLevel] = useState<VerbLevel>(loadVerbLevel);
  /** Null on the start page; counts rounds, so each gets a fresh controller. */
  const [round, setRound] = useState<number | null>(null);
  const [controller, setController] = useState<VerbPracticeController | null>(null);
  const [forms, setForms] = useState(false);
  const audioEnabled = useAudioEnabled();

  useEffect(() => {
    if (round === null) return;
    let cancelled = false;
    VerbPracticeController.start(db, level).then((c) => !cancelled && setController(c), console.error);
    return () => {
      cancelled = true;
    };
  }, [round, level]);

  const flush = () => controller?.flush() ?? Promise.resolve();
  const exit = () => void flush().then(() => navigate('#/language'));
  const choose = useCallback((next: VerbLevel) => {
    saveVerbLevel(next);
    setLevel(next);
  }, []);
  const start = useCallback(
    (next: VerbLevel) => {
      choose(next);
      setController(null);
      setRound((r) => (r ?? 0) + 1);
    },
    [choose],
  );
  const toLevels = () =>
    void flush().then(() => {
      setController(null);
      setRound(null);
    });
  const showForms = useCallback(() => setForms(true), []);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 pt-3 pb-6">
      {round === null ? (
        <>
          <DrillHeader title="Verbs" onExit={exit} onForms={showForms} />
          <Start level={level} onLevel={choose} onStart={start} audioEnabled={audioEnabled} paused={forms} />
        </>
      ) : controller ? (
        <Round key={round} controller={controller} onExit={exit} onLevels={toLevels} onStart={start} onForms={showForms} />
      ) : (
        <>
          <DrillHeader title="Verbs" onExit={exit} />
          <p className="m-auto text-stone-500 dark:text-stone-400">Loading…</p>
        </>
      )}
      {forms && (
        <Sheet title="All forms" onClose={() => setForms(false)}>
          <AllForms audioEnabled={audioEnabled} />
        </Sheet>
      )}
    </main>
  );
}

// ---- Start: the level, and its rule ----

function Start({
  level,
  onLevel,
  onStart,
  audioEnabled,
  paused,
}: {
  level: VerbLevel;
  onLevel: (level: VerbLevel) => void;
  onStart: (level: VerbLevel) => void;
  audioEnabled: boolean;
  /** A sheet is open over the page: keys go to it. */
  paused: boolean;
}) {
  const [attempts, setAttempts] = useState<VerbAttemptRecord[]>([]);
  useEffect(() => {
    let cancelled = false;
    getVerbAttempts(db).then((a) => !cancelled && setAttempts(a), console.error);
    return () => {
      cancelled = true;
    };
  }, []);

  // Enter starts; 1–6 and the arrow keys choose the level.
  useEffect(() => {
    if (paused) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const index = VERB_LEVELS.indexOf(level);
      const picked = e.key === 'ArrowLeft' ? VERB_LEVELS[index - 1] : e.key === 'ArrowRight' ? VERB_LEVELS[index + 1] : VERB_LEVELS[Number(e.key) - 1];
      if (picked) onLevel(picked);
      else if (e.key === 'Enter' && !(e.target as HTMLElement | null)?.closest('button, a')) onStart(level);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paused, level, onLevel, onStart]);

  const { name, example } = VERB_LEVEL_INFO[level];
  const score = recentScore(attempts, level, VERBS);
  return (
    <div className="flex flex-1 flex-col gap-4 pt-1">
      <div className="text-center">
        <p className="text-2xl font-semibold">From the dictionary form</p>
        <p className="text-stone-500 dark:text-stone-400">
          <Ja wrap>じしょけい</Ja>
        </p>
      </div>
      <div className="flex flex-col items-center gap-3">
        <LevelChips
          levels={VERB_LEVELS.map((id) => ({ id, name: VERB_LEVEL_INFO[id].name, passed: recentScore(attempts, id, VERBS)?.passed ?? false }))}
          selected={level}
          onSelect={onLevel}
        />
        <div className="mt-1 text-center">
          <p className="font-medium">{name}</p>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            <Ja>{example}</Ja>
            {score && ` · last ${score.total}: ${score.right} right`}
          </p>
        </div>
      </div>
      {level === 'group' ? (
        <GroupingRule />
      ) : level === 'ru' || level === 'u' ? (
        <GroupRule level={level} />
      ) : (
        <section className={CARD} aria-label="The rule at this level">
          <h2 className="px-1 text-sm text-stone-500 dark:text-stone-400">
            {level === 'all' ? 'All four endings, chosen by the words around the verb' : 'New at this level: two endings'}
          </h2>
          <FormTable shown={LEVEL_FORMS[level]} audioEnabled={audioEnabled} />
          <p className={NOTE}>
            {level === 'all' ? (
              <>
                <Ja>きのう</Ja> and <Ja>せんしゅう</Ja> need the past; <Ja>あまり</Ja> and <Ja>ぜんぜん</Ja> need the negative.
              </>
            ) : (
              <>
                The ending goes where <Ja>ます</Ja> goes, so the group’s rule is all there is to work out: <Ja>たべる</Ja> → <Ja>たべ</Ja> →{' '}
                <Ja>{conjugate(EXAMPLE, LEVEL_FORMS[level][1]!).kana}</Ja>. It is the same for every person: “I”, “you” and “they”.
              </>
            )}
          </p>
        </section>
      )}
      <Button onClick={() => onStart(level)} className="mt-auto">
        Start <KeyHint>Enter</KeyHint>
      </Button>
    </div>
  );
}

/** The four forms of the example verb, now and past by yes and no; forms outside `shown` are dimmed. Tap to hear. */
function FormTable({ shown, audioEnabled }: { shown: readonly VerbForm[]; audioEnabled: boolean }) {
  const cell = (form: VerbForm) => {
    const piece = conjugate(EXAMPLE, form);
    const playable = audioEnabled && hasClips([piece.id]);
    return (
      <button
        key={form}
        type="button"
        disabled={!playable}
        onClick={() => playClips([piece.id])}
        className={`flex flex-col items-center rounded-xl px-1 py-2 text-center ${shown.includes(form) ? '' : 'opacity-40'} ${playable ? 'hover:bg-stone-100 dark:hover:bg-stone-700/60' : ''}`}
      >
        <FormKana piece={piece} className="whitespace-nowrap sm:text-lg" />
        <span className="text-xs text-stone-500 dark:text-stone-400">{piece.romaji}</span>
        <span className="text-xs text-stone-500 dark:text-stone-400">{piece.meaning}</span>
      </button>
    );
  };
  const label = 'text-xs text-stone-500 dark:text-stone-400';
  return (
    <div className="mt-2 grid grid-cols-[auto_1fr_1fr] items-center gap-x-2 gap-y-1">
      <span />
      <span className={`${label} text-center`}>yes</span>
      <span className={`${label} text-center`}>no</span>
      <span className={label}>now</span>
      {cell('masu')}
      {cell('masen')}
      <span className={label}>past</span>
      {cell('mashita')}
      {cell('masendeshita')}
    </div>
  );
}

/**
 * A verb form with a part in the accent colour: its ending (the four polite
 * forms), or everything the dictionary form didn't have (the group levels).
 */
function FormKana({ piece, mark = 'ending', className = '' }: { piece: VerbPiece; mark?: 'ending' | 'change'; className?: string }) {
  const plain = mark === 'ending' ? piece.stem : piece.head;
  return (
    <span className={`font-kana ${className}`} lang="ja">
      <Peek romaji={piece.romaji}>
        {plain}
        <span className="font-semibold text-accent-700 dark:text-accent-300">{piece.kana.slice(plain.length)}</span>
      </Peek>
    </span>
  );
}

/** A dictionary form with the part that changes in the accent colour. */
function DictionaryKana({ piece, className = '' }: { piece: DictionaryPiece; className?: string }) {
  return (
    <span className={`font-kana ${className}`} lang="ja">
      <Peek romaji={piece.romaji}>
        {piece.head}
        <span className="font-semibold text-accent-700 dark:text-accent-300">{piece.tail}</span>
      </Peek>
    </span>
  );
}

/** A verb's dictionary form and its ます form side by side, with its meaning. */
function Pair({ verb, note }: { verb: Verb; note?: string }) {
  return (
    <li className="flex items-baseline gap-2 px-1 py-1">
      <DictionaryKana piece={dictionaryPiece(verb)} className="text-lg whitespace-nowrap" />
      <span className="text-stone-400" aria-label="becomes">
        →
      </span>
      <FormKana piece={conjugate(verb, 'masu')} mark="change" className="text-lg whitespace-nowrap" />
      <span className="ml-auto text-right text-xs text-stone-500 dark:text-stone-400">{note ?? verb.meaning[0]}</span>
    </li>
  );
}

/** Levels 1 and 2: one group's rule, on a few verbs. */
function GroupRule({ level }: { level: 'ru' | 'u' }) {
  return (
    <section className={CARD} aria-label="The rule at this level">
      <h2 className="px-1 text-sm text-stone-500 dark:text-stone-400">
        New at this level: {level === 'ru' ? `${GROUP_INFO.ru.name}s (${GROUP_INFO.ru.number}), and する and くる` : `${GROUP_INFO.u.name}s (${GROUP_INFO.u.number})`}
      </h2>
      <ul className="mt-1">
        {EXAMPLES[level].map((v) => (
          <Pair key={v.id} verb={v} />
        ))}
      </ul>
      <p className={NOTE}>
        {level === 'ru' ? (
          <>
            Drop <Ja>る</Ja>, add <Ja>ます</Ja>: the rest of the verb never changes. <Ja>する</Ja> and <Ja>くる</Ja> follow no rule ({GROUP_INFO.irregular.number}), and every{' '}
            <Ja>～する</Ja> verb goes like <Ja>する</Ja>: <Ja>べんきょうします</Ja>.
          </>
        ) : (
          <>
            The last kana keeps its consonant and changes its vowel from u to i, then <Ja>ます</Ja>: <Ja>く</Ja> → <Ja>き</Ja>, <Ja>む</Ja> → <Ja>み</Ja>, <Ja>う</Ja> →{' '}
            <Ja>い</Ja>, <Ja>つ</Ja> → <Ja>ち</Ja>, <Ja>す</Ja> → <Ja>し</Ja>, <Ja>る</Ja> → <Ja>り</Ja>.
          </>
        )}
      </p>
    </section>
  );
}

/** Level 3: telling the group from the dictionary form's ending, and the few verbs that end like the other group. */
function GroupingRule() {
  const line = 'flex items-baseline gap-2 px-1 py-0.5 text-sm';
  const arrow = <span className="text-stone-400">→</span>;
  return (
    <section className={CARD} aria-label="The rule at this level">
      <h2 className="px-1 text-sm font-semibold">The ending tells you the group</h2>
      <ul className="mt-1 text-stone-600 dark:text-stone-300">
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
      <p className={NOTE}>
        Except these, which end like {GROUP_INFO.ru.name}s and are {GROUP_INFO.u.name}s. <Ja>する</Ja> and <Ja>くる</Ja> are the only irregular verbs.
      </p>
      <ul className="mt-1">
        {TRAPS.map((v) => (
          <Pair key={v.id} verb={v} />
        ))}
      </ul>
    </section>
  );
}

function CueList({ title, cues }: { title: string; cues: readonly Cue[] }) {
  return (
    <div className={CARD}>
      <h3 className="px-1 text-sm font-semibold">{title}</h3>
      <ul className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 px-1">
        {cues.map((c) => (
          <li key={c.key} className="flex items-baseline justify-between gap-2">
            <Ja>{c.kana}</Ja>
            <span className="text-xs text-stone-500 dark:text-stone-400">{c.meaning}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The whole reference, in a sheet: the four forms, the cue words and the verbs by group. */
function AllForms({ audioEnabled }: { audioEnabled: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      <div className={CARD}>
        <h3 className="px-1 text-sm font-semibold">The four polite forms</h3>
        <FormTable shown={VERB_FORMS} audioEnabled={audioEnabled} />
        <p className={NOTE}>The same endings on every verb, whoever does it. “Now” is also the future.</p>
      </div>
      <CueList title="Words that keep it now or future" cues={TIME_CUES.now} />
      <CueList title="Words that need the past" cues={TIME_CUES.past} />
      <CueList title="Words that need the negative" cues={NEGATIVE_CUES} />
      {VERB_GROUPS.map((group) => (
        <div className={CARD} key={group}>
          <h3 className="px-1 text-sm font-semibold">
            {group === 'irregular' ? 'する and くる' : `${GROUP_INFO[group].name}s`} · {GROUP_INFO[group].number}
          </h3>
          <p className={NOTE}>
            <Ja wrap>{GROUP_RULE[group]}</Ja>
          </p>
          <ul className="mt-1">
            {VERBS_ALL.filter((v) => v.group === group).map((v) => (
              <Pair key={v.id} verb={v} note={isTrap(v) ? `${v.meaning[0]} · ends like a る-verb` : undefined} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

const GROUP_RULE: Record<VerbGroup, string> = {
  u: 'The last kana changes its vowel from u to i (く → き), then ます.',
  ru: 'Drop る, add ます.',
  irregular: 'No rule. Every ～する verb goes like する.',
};

// ---- A round ----

function Round({
  controller,
  onExit,
  onLevels,
  onStart,
  onForms,
}: {
  controller: VerbPracticeController;
  onExit: () => void;
  onLevels: () => void;
  onStart: (level: VerbLevel) => void;
  onForms: () => void;
}) {
  const view = useSyncExternalStore(controller.subscribe, controller.getView);
  useRoundSounds(view.status === 'active' ? (view.feedback?.grade ?? null) : null, view.status === 'done', view.audio.effects);
  return (
    <>
      <DrillHeader
        title="Verbs"
        onExit={onExit}
        levelName={VERB_LEVEL_INFO[view.level].name}
        progress={view.status === 'active' ? { value: view.position, max: view.total } : undefined}
      />
      {view.status === 'active' &&
        (view.item.question.mode === 'group' ? (
          <GroupStep key={view.position} view={view} controller={controller} onForms={onForms} />
        ) : (
          <Step key={view.position} view={view} controller={controller} onForms={onForms} />
        ))}
      {view.status === 'done' && <Summary view={view} onLevels={onLevels} onStart={onStart} />}
    </>
  );
}

const ANSWER_BOX = {
  idle: 'bg-white ring-1 ring-stone-300 dark:bg-stone-800 dark:ring-stone-600',
  correct: 'bg-emerald-100 text-emerald-900 ring-2 ring-emerald-600 dark:bg-emerald-900/50 dark:text-emerald-100',
  wrong: 'bg-red-100 text-red-900 ring-2 ring-red-600 dark:bg-red-900/50 dark:text-red-100',
} as const;

const QUESTION_CARD = 'flex min-h-32 w-full flex-col items-center justify-center gap-2 rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700';

/** The words in front of the verb; `attached`: it ends in a particle (すしを), which a peek reads apart. */
function sentenceWords(q: VerbQuestion): { kana: string; meaning: string; attached?: boolean }[] {
  return [...(q.time ? [q.time] : []), ...(q.frequency ? [q.frequency] : []), ...(q.verb.phrase ? [{ ...q.verb.phrase, attached: true }] : [])];
}

/** A form to type: the verb in its dictionary form and the form asked for, or a sentence with the verb left out. */
function Step({ view, controller, onForms }: { view: Active; controller: VerbPracticeController; onForms: () => void }) {
  const { item, feedback } = view;
  const { question, piece, dictionary } = item;
  const [typed, setTyped] = useState('');
  const speak = useCallback(() => {
    if (view.spoken) playClips([piece.id]);
  }, [view.spoken, piece.id]);
  const next = useCallback(() => controller.next(), [controller]);

  // After answering, the form is spoken.
  useEffect(() => {
    if (feedback) speak();
  }, [feedback, speak]);
  useAnsweredKeys(feedback !== null, speak, next);

  return (
    <div className="flex flex-1 flex-col">
      <form
        className="flex flex-col items-center gap-3 pt-4 text-center"
        onSubmit={(e) => {
          e.preventDefault();
          if (!feedback && typed.trim()) controller.submit(typed);
        }}
      >
        <p className={PROMPT}>{question.mode === 'change' ? 'Change it' : 'Finish the sentence'}</p>
        <div className={QUESTION_CARD}>
          {question.mode === 'change' ? (
            <>
              {/* Plain: marking what changes would give the group away. */}
              <Ja className="text-3xl">{dictionary.kana}</Ja>
              <p className="text-sm text-stone-500 dark:text-stone-400">{question.verb.meaning[0]} · dictionary form</p>
              <p className="rounded-full bg-accent-100 px-3 py-1 text-sm text-accent-800 dark:bg-accent-900/40 dark:text-accent-100">
                → {isGroupLevel(view.level) ? 'ます form' : `${piece.meaning} · ${FORM_INFO[question.target].label}`}
              </p>
            </>
          ) : (
            <>
              <p className="flex flex-wrap items-baseline justify-center gap-x-[0.5em] gap-y-1 font-kana text-2xl" lang="ja">
                {sentenceWords(question).map((w, i) => (
                  <Ja key={i} attached={w.attached}>
                    {w.kana}
                  </Ja>
                ))}
                <span className="text-accent-700 dark:text-accent-300">＿＿＿</span>
              </p>
              <p className="text-sm text-stone-500 dark:text-stone-400">
                <Ja>{dictionary.kana}</Ja> · {question.verb.meaning[0]}. Type the verb in the form the sentence needs.
              </p>
            </>
          )}
        </div>
        <label className="w-full">
          <span className="sr-only">The verb in romaji</span>
          <input
            value={feedback ? feedback.answer : typed}
            onChange={(e) => setTyped(e.target.value)}
            readOnly={feedback !== null}
            autoFocus
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="done"
            lang="en"
            placeholder="romaji"
            className={`min-h-14 w-full rounded-2xl px-4 text-center text-2xl placeholder:text-stone-300 focus:outline-none dark:placeholder:text-stone-600 ${
              !feedback ? `${ANSWER_BOX.idle} focus:ring-2 focus:ring-accent-600` : feedback.grade.correct ? ANSWER_BOX.correct : ANSWER_BOX.wrong
            }`}
          />
        </label>
        {!feedback && (
          <div className="grid w-full grid-cols-2 gap-3">
            <Button type="button" variant="secondary" onClick={() => controller.dontKnow()}>
              I don’t know
            </Button>
            <Button type="submit" disabled={!typed.trim()}>
              Check <KeyHint>Enter</KeyHint>
            </Button>
          </div>
        )}
      </form>
      {feedback && <Answer item={item} feedback={feedback} level={view.level} speak={view.spoken ? speak : null} onForms={onForms} onNext={next} />}
    </div>
  );
}

const GROUP_CHOICE: Record<VerbGroup, string> = { u: 'う-verb', ru: 'る-verb', irregular: 'する / くる' };
const noSound = () => {};

/** The group to pick for a verb in its dictionary form (keys 1–3). */
function GroupStep({ view, controller, onForms }: { view: Active; controller: VerbPracticeController; onForms: () => void }) {
  const { item, feedback } = view;
  const { question, dictionary } = item;
  const next = useCallback(() => controller.next(), [controller]);
  useAnsweredKeys(feedback !== null, noSound, next);

  useEffect(() => {
    if (feedback) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement | null)?.closest('[role=dialog]')) return;
      const group = VERB_GROUPS[Number(e.key) - 1];
      if (group) controller.pick(group);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [feedback, controller]);

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-col items-center gap-3 pt-4 text-center">
        <p className={PROMPT}>Which group?</p>
        <div className={QUESTION_CARD}>
          <Ja className="text-3xl">{dictionary.kana}</Ja>
          <p className="text-sm text-stone-500 dark:text-stone-400">{question.verb.meaning[0]} · dictionary form</p>
        </div>
        <div className="grid w-full grid-cols-3 gap-2" role="group" aria-label="The verb’s group">
          {VERB_GROUPS.map((group, i) => {
            const state = !feedback ? 'idle' : group === question.verb.group ? 'correct' : feedback.answer === group ? 'wrong' : 'dim';
            return (
              <button
                key={group}
                type="button"
                disabled={feedback !== null}
                onClick={() => controller.pick(group)}
                className={`flex min-h-16 flex-col items-center justify-center rounded-2xl px-1 py-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 ${
                  state === 'idle' ? `${ANSWER_BOX.idle} hover:ring-accent-400` : state === 'dim' ? `${ANSWER_BOX.idle} opacity-40` : ANSWER_BOX[state]
                }`}
              >
                <span className="font-medium whitespace-nowrap" lang="ja">
                  {GROUP_CHOICE[group]}
                </span>
                <span className="text-xs text-stone-500 dark:text-stone-400">
                  {GROUP_INFO[group].number} <KeyHint>{String(i + 1)}</KeyHint>
                </span>
              </button>
            );
          })}
        </div>
        {!feedback && (
          <Button variant="secondary" onClick={() => controller.dontKnow()} className="w-full">
            I don’t know
          </Button>
        )}
      </div>
      {feedback && <Answer item={item} feedback={feedback} level={view.level} speak={null} onForms={onForms} onNext={next} />}
    </div>
  );
}

/** Why a wrong answer was wrong: the group it took the verb for, the cue word it ignored, or the form it was instead. */
function reasons(item: VerbItem, feedback: VerbFeedback): string[] {
  const { question } = item;
  const { grade } = feedback;
  const shown = item.dictionary.kana;
  const out: string[] = [];
  if (grade.mistake === 'asRu') {
    out.push(
      isTrap(question.verb)
        ? `${shown} is an う-verb, although it ends like a る-verb.`
        : shown.endsWith('る')
          ? `${shown} is an う-verb: a る-verb has an i- or e-sound before its る.`
          : `${shown} is an う-verb: it doesn’t end in る.`,
    );
  } else if (grade.mistake === 'asU') out.push(question.mode === 'group' ? `${shown} is a る-verb: る after an i- or e-sound.` : `${shown} is a る-verb: only its る goes.`);
  else if (grade.mistake === 'irregular') out.push(isCompound(question.verb) ? `${shown} goes like する, which follows no rule.` : `${shown} follows no rule.`);
  else if (question.mode === 'group' && feedback.answer === 'irregular') out.push('Only する, くる and the ～する verbs are irregular.');
  if (grade.typed === null || grade.typed === question.target) return out;
  if (question.mode === 'change') return [...out, `You typed the form for “${conjugate(question.verb, grade.typed).meaning}”.`];
  const want = FORM_INFO[question.target];
  if (grade.tense) out.push(question.time ? `${question.time.kana} (${question.time.meaning}) ${want.past ? 'needs the past' : 'isn’t past'}.` : 'Nothing here is past.');
  if (grade.polarity) out.push(question.frequency ? `${question.frequency.kana} (${question.frequency.meaning}) needs the negative.` : 'Nothing here makes it negative.');
  return out;
}

/**
 * After answering: the verdict, the form with what was changed, why a wrong
 * one was wrong, the verb's group and its rule, a sentence's words, and Next.
 */
function Answer({
  item,
  feedback,
  level,
  speak,
  onForms,
  onNext,
}: {
  item: VerbItem;
  feedback: VerbFeedback;
  level: VerbLevel;
  speak: (() => void) | null;
  onForms: () => void;
  onNext: () => void;
}) {
  const { question, piece, dictionary } = item;
  const { correct } = feedback.grade;
  const { verb } = question;
  return (
    <div className="mt-4 flex flex-col items-center gap-2.5 text-center" aria-live="polite">
      <p className={`font-medium ${correct ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
        {correct ? 'Correct' : feedback.answer === '' ? 'It’s' : 'Not quite, it’s'}
      </p>
      {question.mode === 'group' ? (
        <div>
          <p className="text-2xl font-semibold" lang="ja">
            {GROUP_INFO[verb.group].name}
          </p>
          <p className="text-lg">
            <DictionaryKana piece={dictionary} />
            <span className="mx-2 text-stone-400">→</span>
            <FormKana piece={piece} mark="change" />
          </p>
        </div>
      ) : (
        <div>
          <FormKana piece={piece} mark={isGroupLevel(level) ? 'change' : 'ending'} className="text-3xl" />
          <p className="text-lg text-stone-600 dark:text-stone-300">{piece.romaji}</p>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            {piece.meaning} · <Ja>{piece.written}</Ja>
          </p>
        </div>
      )}
      {reasons(item, feedback).map((reason) => (
        <p key={reason} className="text-sm text-red-700 dark:text-red-400">
          <Ja wrap>{reason}</Ja>
        </p>
      ))}
      <p className="w-full rounded-2xl bg-white px-4 py-2 text-sm ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700">
        <Ja>{dictionary.kana}</Ja>
        <span className="font-medium"> · {groupName(verb.group)}</span>
        <span className="text-stone-600 dark:text-stone-300">
          {' · '}
          <Ja wrap>{stemRule(verb)}</Ja>
        </span>
      </p>
      {question.mode === 'sentence' && (
        <ul className="w-full divide-y divide-stone-200 rounded-2xl bg-white text-left ring-1 ring-stone-200 dark:divide-stone-700 dark:bg-stone-800 dark:ring-stone-700">
          {[...sentenceWords(question), { kana: piece.kana, meaning: piece.meaning }].map((w, i) => (
            <li key={i} className="flex items-baseline justify-between gap-3 px-4 py-1.5">
              <Ja className="text-lg">{w.kana}</Ja>
              <span className="text-sm text-stone-500 dark:text-stone-400">{w.meaning}</span>
            </li>
          ))}
        </ul>
      )}
      {!correct && (
        <button type="button" onClick={onForms} className="text-sm text-accent-700 underline-offset-4 hover:underline dark:text-accent-400">
          See all forms
        </button>
      )}
      <div className="mt-1 flex w-full items-center gap-3">
        {speak && <SpeakerButton onPlay={speak} label="Play the verb" />}
        <Button onClick={onNext} className="flex-1" autoFocus>
          Next <KeyHint>Enter</KeyHint>
        </Button>
      </div>
    </div>
  );
}

function Summary({ view, onLevels, onStart }: { view: Extract<VerbView, { status: 'done' }>; onLevels: () => void; onStart: (level: VerbLevel) => void }) {
  const correct = view.results.filter((r) => r.correct).length;
  const next = VERB_LEVELS[VERB_LEVELS.indexOf(view.level) + 1];
  const levelUp = next !== undefined && correct >= VERBS.levelUpScore;
  const byGroup = isGroupLevel(view.level);
  const play = (piece: VerbPiece) => view.audio.enabled && hasClips([piece.id]) && playClips([piece.id]);
  return (
    <div className="flex flex-1 flex-col gap-5 pt-6">
      <div className="text-center">
        <p className="text-3xl font-semibold">
          {correct} of {view.results.length} right
        </p>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          {VERB_LEVEL_INFO[view.level].name}
          {levelUp && `. Ready for the next level: ${VERB_LEVEL_INFO[next].name}.`}
        </p>
      </div>
      <ul className="flex flex-col divide-y divide-stone-200 rounded-2xl bg-white ring-1 ring-stone-200 dark:divide-stone-700 dark:bg-stone-800 dark:ring-stone-700">
        {view.results.map(({ item, correct: ok }, i) => (
          <li key={i} className="flex items-baseline gap-3 px-4 py-2">
            <span className={ok ? 'text-emerald-600' : 'text-red-600'} aria-label={ok ? 'right' : 'wrong'}>
              {ok ? '✓' : '✗'}
            </span>
            <button type="button" onClick={() => play(item.piece)} className="min-w-0 flex-1 text-left" aria-label={`${item.piece.kana}, play`}>
              <Ja className="text-lg text-stone-500 dark:text-stone-400">{item.dictionary.kana}</Ja>
              <span className="mx-2 text-stone-400">→</span>
              <FormKana piece={item.piece} mark={byGroup ? 'change' : 'ending'} className="text-lg" />
            </button>
            <span className="shrink-0 text-sm text-stone-500 dark:text-stone-400">{byGroup ? GROUP_INFO[item.question.verb.group].name : item.piece.meaning}</span>
          </li>
        ))}
      </ul>
      <div className="mt-auto flex flex-col gap-3">
        {levelUp && (
          <Button onClick={() => onStart(next)} autoFocus>
            Next level: {VERB_LEVEL_INFO[next].name}
          </Button>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" onClick={onLevels}>
            Levels
          </Button>
          <Button variant={levelUp ? 'secondary' : 'primary'} onClick={() => onStart(view.level)} autoFocus={!levelUp}>
            Another round
          </Button>
        </div>
      </div>
    </div>
  );
}

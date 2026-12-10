import { useEffect, useMemo, useState } from 'react';
import sentencesJson from '../../data/sentences.json';
import { VOCABULARY as WORDS } from '../../data/vocabulary.ts';
import { VOCAB_TOPICS, type VocabTopic } from '../../data/vocabularyLessons.ts';
import { db } from '../../db/instance.ts';
import { getVocabMisses, getVocabReviews } from '../../db/repo.ts';
import { VOCAB, VOCAB_PRACTICE } from '../../engine/config.ts';
import { GROUP_INFO } from '../../engine/verbGroups.ts';
import {
  type VocabState,
  type VocabWord,
  dueCount,
  isReadable,
  learnedToday,
  learnedWords,
  missedWords,
  nextDue,
  nextWords,
  searchWords,
  vocabProgress,
  wordDue,
  wordStatus,
} from '../../engine/vocab.ts';
import { PRACTICE_FORMS, type PracticeForm, gapSentences, practicePool } from '../../engine/vocabPractice.ts';
import type { Sentence } from '../../types.ts';
import { clipUrl, playClip } from '../audio.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { Ja } from '../components/Peek.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { TabShell } from '../components/TabShell.tsx';
import { VOCAB_LIST } from '../config.ts';
import { formatNextTest } from '../format.ts';
import { navigate } from '../router.ts';
import { loadVocab } from '../state/vocab.ts';
import { FORM_INFO, PRACTICE_HASH, type PracticeOptions, loadPracticeOptions, practiceTopicsLabel, savePracticeOptions, topicLessons, usableForms } from '../vocabPractice.ts';

/** The Vocabulary tab: what the words mean, learned a few at a time and tested on a schedule. */
export function VocabularyScreen() {
  return (
    <TabShell tab="vocabulary">
      <Vocabulary />
    </TabShell>
  );
}

interface Loaded {
  state: VocabState;
  known: ReadonlySet<string>;
  missed: ReadonlySet<string>;
  voice: boolean;
  pace: number;
}

const SENTENCES = sentencesJson as Sentence[];
const CARD = 'rounded-3xl bg-white ring-1 ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700';
const LABEL = 'text-sm font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400';
const NOTE = 'border-l-2 border-accent-400 pl-3 text-sm text-stone-600 dark:border-accent-500 dark:text-stone-300';
const WORDS_BY_LESSON = new Map<number, VocabWord[]>();
for (const w of WORDS) WORDS_BY_LESSON.set(w.lesson, [...(WORDS_BY_LESSON.get(w.lesson) ?? []), w]);
const topicWords = (topic: VocabTopic) => topic.lessons.flatMap((l) => WORDS_BY_LESSON.get(l.lesson) ?? []);
const lessonName = (lesson: number) => VOCAB_TOPICS.flatMap((t) => t.lessons).find((l) => l.lesson === lesson)?.name;

function Vocabulary() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [open, setOpen] = useState<VocabTopic | null>(null);
  const [now] = useState(() => new Date());

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadVocab(db, new Date()), getVocabReviews(db), getVocabMisses(db)]).then(([{ state, known, settings }, reviews, misses]) => {
      // Missed in the last test, or in practice and not answered right since.
      if (!cancelled) setLoaded({ state, known, missed: missedWords(reviews, misses), voice: settings.audioEnabled, pace: settings.newWordsPerDay });
    }, console.error);
    return () => {
      cancelled = true;
    };
  }, []);

  const due = loaded ? dueCount(loaded.state, now) : 0;
  const upcoming = useMemo(() => (loaded ? nextWords(WORDS, loaded.state, loaded.known) : []), [loaded]);
  const today = !loaded ? 'idle' : due > 0 ? 'test' : upcoming.length > 0 ? 'learn' : 'idle';
  const startTest = () => navigate('#/vocabulary/test');
  const startLearn = () => navigate('#/vocabulary/learn');
  const canPractise = loaded !== null && practicePool(WORDS, loaded.state).length >= VOCAB_PRACTICE.minWords;
  // With nothing to test or learn, practice is what there is to do.
  const main = today === 'test' ? '#/vocabulary/test' : today === 'learn' ? '#/vocabulary/learn' : canPractise ? PRACTICE_HASH : null;

  // Enter starts today's main action, unless something else has the focus (the search field, a button) or a sheet is open.
  useEffect(() => {
    if (main === null || open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.repeat || (e.target as HTMLElement | null)?.closest('button, input, select, textarea, a, [role=dialog]')) return;
      navigate(main);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [main, open]);

  if (!loaded) return <p className="m-auto text-stone-500 dark:text-stone-400">Loading…</p>;
  const { state, known } = loaded;
  const progress = vocabProgress(WORDS, state);
  const learnedNow = learnedToday(state, now);
  const next = nextDue(state);
  const readable = WORDS.filter((w) => isReadable(w, known)).length;
  const nextLesson = upcoming[0]?.lesson;
  const nextTopic = VOCAB_TOPICS.find((t) => t.lessons.some((l) => l.lesson === nextLesson));

  return (
    <>
      <div className="flex flex-col gap-3 sm:gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start lg:gap-10">
        <div className="flex flex-col gap-3 sm:gap-4 lg:gap-5">
          <section className={`flex flex-col gap-3 p-4 sm:gap-4 sm:p-5 ${CARD}`}>
            <p className="text-xs font-semibold uppercase tracking-wider text-accent-700 dark:text-accent-400">Today</p>
            {today === 'test' && (
              <>
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <h2 className="text-2xl font-semibold">Words test</h2>
                    <p className="text-sm text-stone-500 dark:text-stone-400">
                      {due > VOCAB.testSize ? `${VOCAB.testSize} at a time: what the words mean, and how to say them.` : 'What the words mean, and how to say them.'}
                    </p>
                  </div>
                  <p className="text-4xl font-semibold tabular-nums" aria-label={`${due} due`}>
                    {due}
                  </p>
                </div>
                <Button onClick={startTest} className="w-full">
                  Start test <KeyHint>Enter</KeyHint>
                </Button>
              </>
            )}
            {today === 'learn' && (
              <>
                <div className="flex flex-col gap-2">
                  <div>
                    <h2 className="text-2xl font-semibold">
                      Learn {upcoming.length} new {upcoming.length === 1 ? 'word' : 'words'}
                    </h2>
                    {nextLesson !== undefined && (
                      <p className="text-sm text-stone-500 dark:text-stone-400">
                        {nextTopic?.name} · {lessonName(nextLesson)}
                      </p>
                    )}
                  </div>
                  <ul className="flex flex-wrap gap-2">
                    {upcoming.map((w) => (
                      <li key={w.id} className="rounded-xl bg-stone-100 px-3 py-1.5 text-xl dark:bg-stone-700/60">
                        <Ja>{w.kana}</Ja>
                      </li>
                    ))}
                  </ul>
                </div>
                <Button onClick={startLearn} className="w-full">
                  Learn <KeyHint>Enter</KeyHint>
                </Button>
                {learnedNow >= loaded.pace && (
                  <p className={NOTE}>
                    You learned {learnedNow} words today. More is fine if they feel easy; your tests will then run a little longer for a few days.
                  </p>
                )}
              </>
            )}
            {today === 'idle' && (
              <div>
                <h2 className="text-2xl font-semibold">{progress.learned > 0 ? 'All caught up' : 'No words yet'}</h2>
                <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
                  {readable === 0
                    ? 'Words unlock with the kana you learn: a word is offered once you can read all of it.'
                    : progress.learned >= readable && readable < WORDS.length
                      ? 'You’ve learned every word you can read so far. More unlock with the next kana.'
                      : 'Nothing to learn or test right now.'}
                </p>
              </div>
            )}
            {due === 0 && next && <p className="text-sm text-stone-500 dark:text-stone-400">Next words test: {formatNextTest(next, now)}.</p>}
          </section>

          {today === 'test' && upcoming.length > 0 && (
            <section className={`flex items-center justify-between gap-4 p-4 sm:px-5 ${CARD}`}>
              <div>
                <h2 className="font-semibold">
                  {upcoming.length} new {upcoming.length === 1 ? 'word' : 'words'}
                </h2>
                <p className={`mt-1 ${NOTE}`}>Best after the test, so reviews don’t pile up.</p>
              </div>
              <Button variant="secondary" onClick={startLearn} className="shrink-0 whitespace-nowrap">
                Learn
              </Button>
            </section>
          )}

          <Practice loaded={loaded} testDue={today === 'test'} main={today === 'idle'} />

          <YourWords loaded={loaded} now={now} />
        </div>

        <section className={`flex flex-col gap-3 p-4 sm:p-5 ${CARD}`}>
          <h2 className={LABEL}>Course</h2>
          <div className="flex flex-col gap-1.5">
            <p className="flex items-baseline gap-1.5">
              <span className="text-3xl font-semibold tabular-nums">{progress.learned}</span>
              <span className="text-sm text-stone-500 dark:text-stone-400">of {progress.total} words</span>
            </p>
            <Bar total={progress.total} learned={progress.learned} solid={progress.known} />
            <p className="flex gap-4 text-xs text-stone-500 dark:text-stone-400">
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-emerald-500" aria-hidden />
                {progress.known} solid
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-amber-400 dark:bg-amber-600" aria-hidden />
                {progress.learned - progress.known} learning
              </span>
            </p>
          </div>
          <ol className="-mx-1 flex flex-col gap-0.5 sm:grid sm:grid-cols-2 sm:gap-x-4 lg:flex">
            {VOCAB_TOPICS.map((topic, i) => {
              const p = vocabProgress(topicWords(topic), state);
              const isNext = topic === nextTopic;
              return (
                <li key={topic.name}>
                  <button
                    type="button"
                    onClick={() => setOpen(topic)}
                    aria-label={`${topic.name}, ${p.learned} of ${p.total} learned${isNext ? ', next to learn' : ''}`}
                    className="grid w-full grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-1 py-1.5 text-left transition-colors hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-accent-600 dark:hover:bg-stone-700/50"
                  >
                    <span
                      className={`flex size-9 items-center justify-center rounded-lg text-sm font-semibold tabular-nums ring-1 ${
                        p.known === p.total
                          ? 'bg-emerald-100 text-emerald-900 ring-emerald-300 dark:bg-emerald-900/40 dark:text-emerald-100 dark:ring-emerald-800'
                          : p.learned > 0
                            ? 'bg-amber-50 text-amber-900 ring-amber-300 dark:bg-amber-900/30 dark:text-amber-100 dark:ring-amber-800'
                            : 'bg-stone-100 text-stone-500 ring-stone-200 dark:bg-stone-800 dark:text-stone-400 dark:ring-stone-700'
                      } ${isNext ? 'ring-2 ring-accent-600! dark:ring-accent-500!' : ''}`}
                    >
                      {i + 1}
                    </span>
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="flex items-baseline gap-2 text-sm">
                        <span className="truncate font-medium">{topic.name}</span>
                        {isNext && <span className="text-xs font-semibold text-accent-700 dark:text-accent-400">Next</span>}
                      </span>
                      <Bar total={p.total} learned={p.learned} solid={p.known} />
                    </span>
                    <span className="text-xs tabular-nums text-stone-500 dark:text-stone-400">
                      {p.learned}/{p.total}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          {readable < WORDS.length && (
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {readable === 0 ? 'Words unlock with the kana you learn.' : `You can read ${readable} of the words so far; the rest unlock with the kana you learn.`}
            </p>
          )}
        </section>
      </div>

      {open && (
        <Sheet title={open.name} onClose={() => setOpen(null)}>
          {open.lessons.map((lesson) => {
            const words = WORDS_BY_LESSON.get(lesson.lesson) ?? [];
            const p = vocabProgress(words, state);
            return (
              <section key={lesson.lesson} className="flex flex-col">
                <h3 className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold">{lesson.name}</span>
                  <span className="text-sm text-stone-500 tabular-nums dark:text-stone-400">
                    {p.learned}/{p.total}
                  </span>
                </h3>
                <WordList words={words} loaded={loaded} now={now} />
              </section>
            );
          })}
        </Sheet>
      )}
    </>
  );
}

/** Solid, then learned but not solid yet, of a number of words: the colours of Study's set list. */
function Bar({ total, learned, solid }: { total: number; learned: number; solid: number }) {
  return (
    <span className="flex h-1.5 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-700" aria-hidden>
      <span className="bg-emerald-500" style={{ width: `${(solid / total) * 100}%` }} />
      <span className="bg-amber-400 dark:bg-amber-600" style={{ width: `${((learned - solid) / total) * 100}%` }} />
    </span>
  );
}

const CHIP = 'min-h-10 rounded-xl px-1 text-sm ring-1 transition-colors disabled:cursor-not-allowed';
const CHIP_ON = 'bg-accent-700 text-white ring-accent-700';
const CHIP_OFF = 'bg-white text-stone-700 ring-stone-300 hover:ring-stone-400 disabled:opacity-50 dark:bg-stone-800 dark:text-stone-200 dark:ring-stone-600';

/**
 * Practice: free rounds on the learned words that never touch
 * the schedule. On the card: what a round is put together from (single
 * questions, pairs, words to build). Behind the link: which words.
 */
function Practice({ loaded, testDue, main }: { loaded: Loaded; testDue: boolean; main: boolean }) {
  const [options, setOptions] = useState<PracticeOptions>(loadPracticeOptions);
  const [sheet, setSheet] = useState(false);
  const update = (next: PracticeOptions) => {
    savePracticeOptions(next);
    setOptions(next);
  };
  const learned = practicePool(WORDS, loaded.state).length;
  const topics = VOCAB_TOPICS.map((topic, index) => ({ topic, index, count: practicePool(WORDS, loaded.state, topicLessons([index])).length })).filter((t) => t.count >= VOCAB_PRACTICE.minWords);
  // Topics chosen earlier count only while they have enough learned words; none chosen means every learned word.
  const chosen = topics.map((t) => t.index).filter((index) => options.topics.includes(index));
  const pool = practicePool(WORDS, loaded.state, topicLessons(chosen));
  const count = pool.length;
  // How many of the words stand in a sentence that can be read: those can be asked as gaps.
  const gapWords = gapSentences(pool, SENTENCES, loaded.known).size;
  // Why a form can't be asked right now, if it can't.
  const blocked = (form: PracticeForm) => (form === 'listen' && !loaded.voice ? 'The voice is off' : form === 'gap' && gapWords === 0 ? 'None of these words is in a sentence you can read yet' : null);
  // What a round will really hold.
  const usable = usableForms(options.forms, loaded.voice, gapWords > 0);
  const toggle = (form: PracticeForm) => {
    const next = usable.includes(form) ? usable.filter((f) => f !== form) : [...usable, form];
    // A form that can't be asked right now stays chosen, for when it can.
    update({ ...options, forms: PRACTICE_FORMS.filter((f) => next.includes(f) || (blocked(f) !== null && options.forms.includes(f))) });
  };
  /** The choice stays until it is changed, as the kana sets do. */
  const toggleTopic = (index: number) => update({ ...options, topics: topics.map((t) => t.index).filter((i) => (i === index ? !chosen.includes(i) : chosen.includes(i))) });

  if (learned < VOCAB_PRACTICE.minWords) {
    return (
      <section className={`flex flex-col gap-1 p-4 sm:p-5 ${CARD}`}>
        <h2 className={LABEL}>Practice</h2>
        <p className="text-sm text-stone-500 dark:text-stone-400">
          Free rounds on the words you’ve learned: questions, pairs to match, words to build from kana, sentences to complete. Opens once you’ve learned {VOCAB_PRACTICE.minWords} words.
        </p>
      </section>
    );
  }

  return (
    <section className={`flex flex-col gap-3 p-4 sm:p-5 ${CARD}`}>
      <div className="flex items-center justify-between gap-3">
        <h2 className={LABEL}>Practice</h2>
        <Button variant="ghost" onClick={() => setSheet(true)} aria-label={`Words to practise: ${practiceTopicsLabel(chosen).toLowerCase()}. Change`} className="-my-2 -mr-3 min-h-10! gap-1! px-3 text-sm text-accent-700! dark:text-accent-400!">
          {practiceTopicsLabel(chosen)}
          <svg viewBox="0 0 24 24" aria-hidden className="size-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </Button>
      </div>
      <p className="text-sm text-stone-500 dark:text-stone-400">
        {count} {count === 1 ? 'word' : 'words'}, weakest first. Doesn’t change your schedule.
      </p>
      {testDue && <p className={NOTE}>Best after the test: practising right before it makes the test easier than it should be.</p>}
      <div className="flex flex-col gap-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">In a round</p>
        {/* Two rows, each filled to the edge: three longer labels, then four short ones. */}
        <div className="flex flex-col gap-2" role="group" aria-label="In a round">
          {[PRACTICE_FORMS.slice(0, 3), PRACTICE_FORMS.slice(3)].map((row) => (
            <div key={row[0]} className="flex gap-2">
              {row.map((form) => {
                const why = blocked(form);
                const on = usable.includes(form) && why === null;
                return (
                  <button
                    key={form}
                    type="button"
                    aria-pressed={on}
                    title={why ?? (form === 'gap' ? `${FORM_INFO.gap.description} · ${gapWords} of these words have one` : FORM_INFO[form].description)}
                    disabled={why !== null || (on && usable.length === 1)}
                    onClick={() => toggle(form)}
                    className={`flex-1 basis-0 ${CHIP} ${on ? CHIP_ON : CHIP_OFF}`}
                  >
                    {FORM_INFO[form].label}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <Button variant={main ? 'primary' : 'secondary'} onClick={() => navigate(PRACTICE_HASH)} className="w-full">
        Start practice {main && <KeyHint>Enter</KeyHint>}
      </Button>

      {sheet && (
        <Sheet title="Which words" onClose={() => setSheet(false)}>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Words to practise">
            <button type="button" aria-pressed={chosen.length === 0} onClick={() => update({ ...options, topics: [] })} className={`col-span-full ${CHIP} ${chosen.length === 0 ? CHIP_ON : CHIP_OFF}`}>
              All my words · {learned}
            </button>
            {topics.map(({ topic, index, count: n }) => {
              const on = chosen.includes(index);
              return (
                <button key={topic.name} type="button" aria-pressed={on} onClick={() => toggleTopic(index)} className={`${CHIP} ${on ? CHIP_ON : CHIP_OFF}`}>
                  {topic.name} · {n}
                </button>
              );
            })}
          </div>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            Or any topics; the choice stays until you change it. A topic appears here once you’ve learned {VOCAB_PRACTICE.minWords} of its words.
          </p>
          <Button onClick={() => setSheet(false)} className="w-full">
            Done
          </Button>
        </Sheet>
      )}
    </section>
  );
}

/**
 * The learner's own words, and a way to look any word up. Without a search:
 * the learned words, those missed last time first, then the newest. With one:
 * every word of the course that fits, learned or not.
 */
function YourWords({ loaded, now }: { loaded: Loaded; now: Date }) {
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  const mine = useMemo(() => learnedWords(WORDS, loaded.state, loaded.missed), [loaded]);
  const found = useMemo(() => searchWords(WORDS, query), [query]);
  const searching = query.trim() !== '';
  const list = searching ? found.slice(0, VOCAB_LIST.searchResults) : all ? mine : mine.slice(0, VOCAB_LIST.preview);

  return (
    <section className={`flex flex-col gap-3 p-4 sm:p-5 ${CARD}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={LABEL}>Your words</h2>
        {mine.length > 0 && <span className="text-sm text-stone-500 tabular-nums dark:text-stone-400">{mine.length}</span>}
      </div>
      <label className="relative block">
        <span className="sr-only">Search the words</span>
        <svg viewBox="0 0 24 24" aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-stone-400" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
          <circle cx="11" cy="11" r="6.5" />
          <path d="m16 16 4 4" />
        </svg>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={`Search all ${WORDS.length} words`}
          className="min-h-11 w-full rounded-xl bg-stone-100 pr-3 pl-11 text-base placeholder:text-stone-400 focus:outline-2 focus:outline-accent-600 dark:bg-stone-900/60 dark:placeholder:text-stone-500"
        />
      </label>

      {list.length > 0 && <WordList words={list} loaded={loaded} now={now} search={searching} />}
      {searching && found.length === 0 && <p className="text-sm text-stone-500 dark:text-stone-400">No word fits “{query.trim()}”. Try its English meaning, its romaji or its kana.</p>}
      {searching && found.length > list.length && (
        <p className="text-sm text-stone-500 dark:text-stone-400">
          The first {list.length} of {found.length}. Type more to narrow it down.
        </p>
      )}
      {!searching && mine.length === 0 && (
        <p className="text-sm text-stone-500 dark:text-stone-400">The words you learn collect here, with when each is checked next. Any word of the course can be looked up above.</p>
      )}
      {!searching && mine.length > VOCAB_LIST.preview && (
        <Button variant="ghost" onClick={() => setAll(!all)} className="self-start">
          {all ? 'Show fewer' : `Show all ${mine.length}`}
        </Button>
      )}
    </section>
  );
}

function WordList({ words, loaded, now, search = false }: { words: readonly VocabWord[]; loaded: Loaded; now: Date; search?: boolean }) {
  return (
    <ul className="divide-y divide-stone-200 dark:divide-stone-700/70">
      {words.map((w) => {
        const status = wordStatus(w, loaded.state, loaded.known);
        const learned = status === 'solid' || status === 'learning';
        const missed = learned && loaded.missed.has(w.id);
        const due = learned ? wordDue(loaded.state, w.id) : null;
        const when = due ? (due <= now ? 'due now' : `next check ${formatNextTest(due, now)}`) : null;
        const detail = missed
          ? 'missed last time'
          : status === 'locked'
            ? 'kana not learned yet'
            : status === 'new'
              ? search
                ? 'not learned yet'
                : null
              : status === 'solid'
                ? `solid · ${when}`
                : when;
        const clip = loaded.voice && clipUrl(w.id) !== null;
        return (
          <li key={w.id} className="flex items-center gap-3 py-2">
            <span
              className={`size-2 shrink-0 rounded-full ${status === 'solid' ? 'bg-emerald-500' : status === 'learning' ? 'bg-amber-400 dark:bg-amber-600' : 'bg-stone-200 dark:bg-stone-700'}`}
              aria-hidden
            />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="flex flex-wrap items-baseline gap-x-2">
                <Ja className={`text-xl ${status === 'locked' ? 'text-stone-400 dark:text-stone-500' : ''}`}>{w.kana}</Ja>
                {w.written && (
                  <span className="font-kana text-sm text-stone-400 dark:text-stone-500" lang="ja">
                    {w.written}
                  </span>
                )}
                {w.group && (
                  <span className="rounded-full bg-stone-100 px-2 text-xs text-stone-500 dark:bg-stone-700/60 dark:text-stone-400" lang={w.group === 'irregular' ? undefined : 'ja'}>
                    {w.group === 'irregular' ? 'irregular' : GROUP_INFO[w.group].name}
                  </span>
                )}
              </span>
              <span className="text-sm text-stone-600 dark:text-stone-300">
                {w.meaning}
                {detail && <span className={missed ? 'text-accent-700 dark:text-accent-400' : 'text-stone-400 dark:text-stone-500'}> · {detail}</span>}
              </span>
            </span>
            {clip && (
              <button
                type="button"
                onClick={() => playClip(w.id)}
                aria-label={`Play ${w.kana}`}
                className="flex size-10 shrink-0 items-center justify-center rounded-full text-accent-700 hover:bg-accent-100 dark:text-accent-400 dark:hover:bg-accent-900/40"
              >
                <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M11 5 6 9H3v6h3l5 4V5Z" />
                  <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                </svg>
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

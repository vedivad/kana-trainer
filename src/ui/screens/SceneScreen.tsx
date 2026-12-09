import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { db } from '../../db/instance.ts';
import { getSettings } from '../../db/repo.ts';
import { type Beat, type Choice, type Line, type SceneId, type SceneInfo, SCENES, gapsOf, isGap } from '../../engine/story.ts';
import { clipUrl, playClip, playClips, whenFinished } from '../audio.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { DrillHeader } from '../components/Drill.tsx';
import { CARD, PROMPT } from '../drill.ts';
import { isEditing } from '../keys.ts';
import { navigate } from '../router.ts';
import { sfx } from '../sfx.ts';
import { SceneController, type SceneView } from '../state/SceneController.ts';

/** The pause between two lines of a conversation, after the first one's clip has ended. */
const LINE_PAUSE_MS = 450;
/** The same without sound, where a line has to be read. */
const READ_PAUSE_MS = 900;

interface Sound {
  voice: boolean;
  effects: boolean;
}

/**
 * A scene: a conversation the learner takes one side of. A start page says
 * who they are and what the scene asks for; then the other person's lines are
 * heard one by one and the learner's are chosen or put together.
 */
export function SceneScreen({ id }: { id: SceneId }) {
  const info = SCENES.find((s) => s.id === id)!;
  /** Null on the start page; counts runs, so each gets a fresh controller. */
  const [run, setRun] = useState<number | null>(null);
  const [controller, setController] = useState<SceneController | null>(null);
  const [sound, setSound] = useState<Sound>({ voice: false, effects: false });

  useEffect(() => {
    let cancelled = false;
    getSettings(db).then((s) => !cancelled && setSound({ voice: s.audioEnabled, effects: s.soundEffects }), console.error);
    return () => {
      cancelled = true;
    };
  }, []);

  const exit = () => navigate('#/language');
  const start = useCallback(() => {
    // Browsers allow sound only after a tap.
    sfx.unlock();
    setController(new SceneController(id));
    setRun((r) => (r ?? 0) + 1);
  }, [id]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 pt-3 pb-6">
      {run === null || !controller ? (
        <>
          <DrillHeader title="Scene" onExit={exit} />
          <Start info={info} onStart={start} />
        </>
      ) : (
        <Run key={run} info={info} controller={controller} sound={sound} onExit={exit} onAgain={start} />
      )}
    </main>
  );
}

function Start({ info, onStart }: { info: SceneInfo; onStart: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.repeat && !(e.target as HTMLElement | null)?.closest('button, a')) onStart();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onStart]);

  return (
    <div className="flex flex-1 flex-col gap-4 pt-2">
      <div>
        <h2 className="text-2xl font-semibold">{info.title}</h2>
        <p className="mt-1 text-stone-600 dark:text-stone-300">{info.description}</p>
      </div>
      <div className={CARD}>
        <p className={PROMPT}>How it works</p>
        <p className="mt-2 text-sm text-stone-600 dark:text-stone-300">
          You are the {info.you.toLowerCase()}. The {info.other.toLowerCase()} speaks; when it is your turn you are told what you want, and you choose what to
          say. Tap any line to see what it means. Every visit is different.
        </p>
      </div>
      <div className={CARD}>
        <p className={PROMPT}>What you’ll use</p>
        <ul className="mt-2 flex flex-col gap-1 text-sm text-stone-600 dark:text-stone-300">
          {info.uses.map((use) => (
            <li key={use}>{use}</li>
          ))}
        </ul>
      </div>
      <Button onClick={onStart} className="mt-auto w-full">
        Start <KeyHint>Enter</KeyHint>
      </Button>
    </div>
  );
}

function Run({
  info,
  controller,
  sound,
  onExit,
  onAgain,
}: {
  info: SceneInfo;
  controller: SceneController;
  sound: Sound;
  onExit: () => void;
  onAgain: () => void;
}) {
  const view = useSyncExternalStore(controller.subscribe, controller.getView);
  const { status, beat, position } = view;
  const spoken = useCallback((id: string) => sound.voice && clipUrl(id) !== null, [sound.voice]);
  const speak = useCallback((id: string) => void (spoken(id) && playClip(id)), [spoken]);
  const effect = useCallback((name: 'right' | 'wrong' | 'complete') => void (sound.effects && sfx.play(name)), [sound.effects]);

  // The other person's lines come one at a time, each after the clip before it has ended.
  useEffect(() => {
    let cancelled = false;
    const settled = () => whenFinished().then(() => new Promise<void>((resolve) => setTimeout(resolve, sound.voice ? LINE_PAUSE_MS : READ_PAUSE_MS)));
    if (status === 'speaking' && beat) {
      void settled().then(() => {
        if (cancelled) return;
        speak(beat.line.id);
        controller.advance();
      });
    } else if (status === 'asking' && beat?.kind === 'hear') {
      void settled().then(() => !cancelled && speak(beat.line.id));
    } else if (status === 'done') {
      void settled().then(() => !cancelled && effect('complete'));
    }
    return () => {
      cancelled = true;
    };
    // One run per beat: the sound settings are read when it starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position, status]);

  const pick = useCallback(
    (option: Choice) => {
      if (beat?.kind !== 'reply') return;
      const outcome = controller.pick(option);
      if (outcome === 'wrong') {
        effect('wrong');
        speak(view.again.id);
      } else if (outcome === 'right') effect('right');
      else if (outcome === 'complete') {
        if (spoken(beat.line.id)) playClip(beat.line.id);
        else effect('right');
      }
    },
    [beat, controller, effect, speak, spoken, view.again.id],
  );
  const choose = useCallback(
    (option: string) => {
      if (beat?.kind !== 'hear') return;
      const outcome = controller.choose(option);
      if (outcome === 'complete') effect('right');
      else if (outcome === 'wrong') {
        effect('wrong');
        // The price once more.
        if (spoken(beat.line.id)) playClips([beat.line.id]);
      }
    },
    [beat, controller, effect, spoken],
  );
  /** R: the line heard last. */
  const replay = useCallback(() => {
    const last = beat?.kind === 'hear' ? beat.line : view.transcript.findLast((l) => l.speaker === 'other');
    if (last) speak(last.id);
  }, [beat, view.transcript, speak]);

  // 1–9 pick an option, R replays, Enter starts another visit at the end.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || isEditing(e.target as HTMLElement | null)) return;
      if (e.key === 'r' || e.key === 'R') replay();
      else if (status === 'done' && e.key === 'Enter' && !(e.target as HTMLElement | null)?.closest('button, a')) onAgain();
      else if (status === 'asking' && /^[1-9]$/.test(e.key)) {
        const i = Number(e.key) - 1;
        if (beat?.kind === 'hear' && beat.options[i] !== undefined) choose(beat.options[i]);
        else if (beat?.kind === 'reply') {
          const option = gapsOf(beat)[view.filled.length]?.options[i];
          if (option) pick(option);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [status, beat, view.filled.length, replay, choose, pick, onAgain]);

  // Keep the newest line and the question in view.
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [view.transcript.length, view.wrong.length, view.filled.length, status]);

  return (
    <>
      <DrillHeader title={info.title} onExit={onExit} progress={{ value: position, max: view.total }} />
      <ol className="flex flex-1 flex-col justify-end gap-2 pt-2" aria-label="Conversation">
        {view.transcript.map((line, i) => (
          <Bubble key={i} line={line} info={info} onPlay={spoken(line.id) ? () => speak(line.id) : undefined} />
        ))}
        {status === 'asking' && beat?.kind === 'hear' && <Heard beat={beat} info={info} spoken={spoken(beat.line.id)} onPlay={() => speak(beat.line.id)} />}
      </ol>
      <div className="mt-4">
        {status === 'asking' && beat?.kind === 'reply' && <Reply beat={beat} view={view} onPick={pick} />}
        {status === 'asking' && beat?.kind === 'hear' && <Amounts beat={beat} wrong={view.wrong} onChoose={choose} />}
        {status === 'speaking' && <p className="py-6 text-center text-stone-400">…</p>}
        {status === 'done' && <Summary view={view} onAgain={onAgain} onExit={onExit} />}
      </div>
      <div ref={end} />
    </>
  );
}

/** A line in kana that only breaks between words and after 、 or 。. */
function Kana({ children, className = '' }: { children: string; className?: string }) {
  return (
    <span className={`font-kana ${className}`} lang="ja">
      {children.split(/(?<=[ 、。])/).map((chunk, i) => (
        <span key={i} className="inline-block whitespace-pre">
          {chunk}
        </span>
      ))}
    </span>
  );
}

const SPEAKER_ICON = (
  <svg viewBox="0 0 24 24" aria-hidden className="size-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <path d="M11 5 6 9H3v6h3l5 4V5Z" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7" />
  </svg>
);

const SIDES = {
  other: { row: 'self-start', bubble: 'rounded-bl-md bg-white ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700' },
  you: { row: 'self-end', bubble: 'rounded-br-md bg-accent-100 ring-1 ring-accent-200 dark:bg-accent-900/40 dark:ring-accent-800' },
};

/** A line that has been said: tap it for its meaning; the speaker plays it again. */
function Bubble({ line, info, onPlay }: { line: Line; info: SceneInfo; onPlay?: () => void }) {
  const [open, setOpen] = useState(false);
  const side = SIDES[line.speaker];
  return (
    <li className={`flex max-w-[88%] flex-col ${side.row}`}>
      <span className={`px-1 text-xs text-stone-400 ${line.speaker === 'you' ? 'text-right' : ''}`}>{line.speaker === 'you' ? 'You' : info.other}</span>
      <div className={`flex items-start gap-1 rounded-2xl ${side.bubble}`}>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex-1 rounded-2xl px-3.5 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600"
        >
          <Kana className="text-lg">{line.kana}</Kana>
          {open && <span className="mt-0.5 block text-sm text-stone-600 dark:text-stone-300">{line.meaning}</span>}
        </button>
        {onPlay && (
          <button
            type="button"
            onClick={onPlay}
            aria-label="Play again"
            className="mt-1.5 mr-1.5 flex size-8 shrink-0 items-center justify-center rounded-full text-stone-500 hover:bg-stone-200/70 focus-visible:outline-2 focus-visible:outline-accent-600 dark:text-stone-400 dark:hover:bg-stone-700"
          >
            {SPEAKER_ICON}
          </button>
        )}
      </div>
    </li>
  );
}

/** A line the learner has to catch by ear: its text stays hidden until it is answered (shown where there is no sound). */
function Heard({ beat, info, spoken, onPlay }: { beat: Extract<Beat, { kind: 'hear' }>; info: SceneInfo; spoken: boolean; onPlay: () => void }) {
  return (
    <li className="flex max-w-[88%] flex-col self-start">
      <span className="px-1 text-xs text-stone-400">{info.other}</span>
      {spoken ? (
        <button
          type="button"
          onClick={onPlay}
          className={`flex items-center gap-2 rounded-2xl px-3.5 py-2 text-accent-700 dark:text-accent-400 ${SIDES.other.bubble}`}
        >
          {SPEAKER_ICON}
          <span className="text-sm">
            Listen again <KeyHint>R</KeyHint>
          </span>
        </button>
      ) : (
        <div className={`rounded-2xl px-3.5 py-2 ${SIDES.other.bubble}`}>
          <Kana className="text-lg">{beat.line.kana}</Kana>
        </div>
      )}
    </li>
  );
}

const OPTION =
  'relative flex min-h-13 flex-col items-start justify-center rounded-xl bg-white px-4 py-2 text-left ring-1 ring-stone-300 transition-colors hover:ring-accent-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:ring-stone-300 dark:bg-stone-800 dark:ring-stone-600';
const KEY = 'absolute top-1 right-2 hidden font-sans text-[0.65rem] text-stone-400 lg:block';

/** The learner's turn: what they want, the line with its gaps, and the options for the open gap. */
function Reply({ beat, view, onPick }: { beat: Extract<Beat, { kind: 'reply' }>; view: SceneView; onPick: (option: Choice) => void }) {
  const gaps = gapsOf(beat);
  const open = gaps[view.filled.length]!;
  /** A line put together from parts is shown with its gaps; a line chosen whole is not. */
  const built = beat.parts.length > 1;
  let gap = 0;
  return (
    <div className="flex flex-col gap-3">
      <div className={`${CARD} text-center`}>
        <p className={PROMPT}>Your turn</p>
        <p className="mt-1 text-lg">{beat.want}</p>
        {built && (
          <p className="mt-3 flex flex-wrap items-baseline justify-center gap-y-2 font-kana text-xl" lang="ja">
            {beat.parts.map((part, i) => {
              // What follows a gap (と, a comma) stays on its line.
              if (!isGap(part)) return isGap(beat.parts[i - 1] ?? '') ? null : <span key={i} className="whitespace-pre">{part}</span>;
              const n = gap++;
              const text = view.filled[n];
              const after = beat.parts[i + 1];
              return (
                <span key={i} className="whitespace-pre">
                  <span
                    className={`mx-[0.12em] inline-block min-w-[3em] rounded-t-md border-b-2 text-center font-semibold ${
                      text !== undefined
                        ? 'border-accent-600 text-accent-700 dark:border-accent-400 dark:text-accent-300'
                        : n === view.filled.length
                          ? 'border-accent-600 bg-accent-100 dark:border-accent-400 dark:bg-accent-900/40'
                          : 'border-stone-300 dark:border-stone-600'
                    }`}
                  >
                    {text ?? ' '}
                  </span>
                  {typeof after === 'string' && after}
                </span>
              );
            })}
          </p>
        )}
      </div>
      <div className={`grid gap-2 ${built ? 'grid-cols-3' : 'grid-cols-1'}`} role="group" aria-label="What to say">
        {open.options.map((option, i) => {
          const wrong = view.wrong.includes(option);
          return (
            <button key={option.kana} type="button" disabled={wrong} onClick={() => onPick(option)} className={`${OPTION} ${built ? 'items-center! px-2!' : ''}`}>
              <Kana className="text-lg">{option.kana}</Kana>
              {wrong && <span className="text-sm text-stone-600 dark:text-stone-300">{option.meaning}</span>}
              <span className={KEY}>{i + 1}</span>
            </button>
          );
        })}
      </div>
      {view.wrong.length > 0 && <Again line={view.again} />}
    </div>
  );
}

/** What the other person says after a wrong reply. */
function Again({ line }: { line: Line }) {
  return (
    <p className="px-1 text-center text-sm text-stone-600 dark:text-stone-300" role="status">
      <Kana>{line.kana}</Kana>{' '}
      <span className="text-stone-500 dark:text-stone-400">({line.meaning})</span>
    </p>
  );
}

/** What was heard: the amounts to choose from. */
function Amounts({ beat, wrong, onChoose }: { beat: Extract<Beat, { kind: 'hear' }>; wrong: SceneView['wrong']; onChoose: (option: string) => void }) {
  return (
    <div className="flex flex-col gap-3">
      <div className={`${CARD} text-center`}>
        <p className={PROMPT}>Listen</p>
        <p className="mt-1 text-lg">{beat.question}</p>
      </div>
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Amounts">
        {beat.options.map((option, i) => (
          <button key={option} type="button" disabled={wrong.includes(option)} onClick={() => onChoose(option)} className={`${OPTION} items-center! text-lg tabular-nums`}>
            {option}
            <span className={KEY}>{i + 1}</span>
          </button>
        ))}
      </div>
      {wrong.length > 0 && <p className="text-center text-sm text-stone-600 dark:text-stone-300">Not that one. Listen once more.</p>}
    </div>
  );
}

function Summary({ view, onAgain, onExit }: { view: SceneView; onAgain: () => void; onExit: () => void }) {
  const all = view.clean === view.turns;
  return (
    <div className="flex flex-col gap-3">
      <div className={`${CARD} text-center`}>
        <p className={PROMPT}>Scene complete</p>
        <p className="mt-1 text-lg">
          {all ? 'Every turn right the first time.' : `${view.clean} of ${view.turns} turns right the first time.`}
        </p>
        <p className="mt-1 text-sm text-stone-600 dark:text-stone-300">The next visit has a different party, order and bill.</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={onExit}>
          Done
        </Button>
        <Button onClick={onAgain}>
          Another visit <KeyHint>Enter</KeyHint>
        </Button>
      </div>
    </div>
  );
}

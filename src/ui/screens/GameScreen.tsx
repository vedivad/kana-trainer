import { type ChangeEvent, type ReactNode, type RefObject, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { db } from '../../db/instance.ts';
import { GAME } from '../../engine/config.ts';
import { type Faller, matchingIds } from '../../engine/game.ts';
import { playClip } from '../audio.ts';
import { Button, KeyHint } from '../components/Button.tsx';
import { navigate } from '../router.ts';
import { sfx } from '../sfx.ts';
import { GameController, type GameView } from '../state/GameController.ts';

/** Falling kana (stretch goal): full screen, sized to the part of the screen the keyboard leaves free. */
export function GameScreen() {
  const [controller, setController] = useState<GameController | null>(null);
  const viewport = useVisualViewport();

  useEffect(() => {
    let cancelled = false;
    GameController.start(db).then((c) => !cancelled && setController(c), console.error);
    return () => {
      cancelled = true;
    };
  }, []);

  const exit = () => void (controller?.flush() ?? Promise.resolve()).then(() => navigate('#/'));
  return (
    <main
      className="fixed inset-x-0 top-0 mx-auto flex w-full max-w-2xl flex-col px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3"
      style={{ height: viewport.height, transform: `translateY(${viewport.top}px)` }}
    >
      {controller ? <Game controller={controller} onExit={exit} /> : <p className="m-auto text-stone-500 dark:text-stone-400">Loading…</p>}
    </main>
  );
}

/** The visual viewport: on phones, the screen above the on-screen keyboard. */
function useVisualViewport() {
  const read = () => ({ height: window.visualViewport?.height ?? window.innerHeight, top: window.visualViewport?.offsetTop ?? 0 });
  const [viewport, setViewport] = useState(read);
  useEffect(() => {
    const vv = window.visualViewport;
    const update = () => setViewport(read());
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);
  return viewport;
}

function Game({ controller, onExit }: { controller: GameController; onExit: () => void }) {
  const view = useSyncExternalStore(controller.subscribe, controller.getView);
  const input = useRef<HTMLInputElement>(null);
  const status = view.status;

  // The frame loop, while playing. Long gaps (a stalled tab) count as a tenth of a second.
  useEffect(() => {
    if (status !== 'playing') return;
    let last = performance.now();
    let frame = requestAnimationFrame(function loop(t) {
      controller.frame(Math.min(0.1, (t - last) / 1000));
      last = t;
      frame = requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(frame);
  }, [status, controller]);

  // Leaving the tab pauses; Esc pauses and resumes.
  useEffect(() => {
    const onHidden = () => document.hidden && controller.pause();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (controller.getView().status === 'playing') controller.pause();
      else if (controller.getView().status === 'paused') {
        input.current?.focus();
        sfx.unlock();
        controller.resume();
      }
    };
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('keydown', onKey);
    };
  }, [controller]);

  // Focus first, in the tap's own handler, so phones open the keyboard.
  // Sound needs a tap too: wake the effects here as well.
  const begin = () => {
    input.current?.focus();
    sfx.unlock();
    controller.begin();
  };
  const resume = () => {
    input.current?.focus();
    sfx.unlock();
    controller.resume();
  };

  if (view.status === 'empty') {
    return (
      <div className="m-auto flex flex-col items-center gap-4 text-center">
        <p className="text-xl font-semibold">Nothing to play with yet</p>
        <p className="text-stone-500 dark:text-stone-400">The game uses the characters you’ve learned. Learn your first set to start.</p>
        <Button onClick={onExit}>Back to home</Button>
      </div>
    );
  }

  const { game } = view;
  return (
    <>
      <header className="mb-2 flex items-center gap-3">
        <button
          type="button"
          onClick={onExit}
          aria-label="End game"
          className="-ml-2 flex size-11 items-center justify-center rounded-full text-2xl text-stone-500 hover:bg-stone-200/60 dark:text-stone-400 dark:hover:bg-stone-800"
        >
          ×
        </button>
        <Lives lives={game.lives} />
        <p className="ml-auto text-sm text-stone-500 dark:text-stone-400">Level {game.level}</p>
        <p className="min-w-16 text-right text-xl font-semibold tabular-nums" aria-label={`Score ${game.score}`}>
          {game.score}
        </p>
        {view.audio.enabled && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => controller.setEffects(!view.audio.effects)}
            aria-label="Sound effects"
            aria-pressed={view.audio.effects}
            title={view.audio.effects ? 'Sound effects on' : 'Sound effects off'}
            className="flex size-11 items-center justify-center rounded-full text-stone-500 hover:bg-stone-200/60 dark:text-stone-400 dark:hover:bg-stone-800"
          >
            <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <path d="M11 5 6 9H3v6h3l5 4V5Z" />
              {view.audio.effects ? <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /> : <path d="m16 9 6 6m0-6-6 6" />}
            </svg>
          </button>
        )}
        {/* Hidden rather than removed when not playing, so the score doesn't move. */}
        {status !== 'over' && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => controller.pause()}
            aria-label="Pause"
            disabled={status !== 'playing'}
            className="-mr-2 flex size-11 disabled:invisible items-center justify-center rounded-full text-stone-500 hover:bg-stone-200/60 dark:text-stone-400 dark:hover:bg-stone-800"
          >
            <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="currentColor">
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          </button>
        )}
      </header>

      {view.status === 'over' ? (
        <GameOver view={view} onExit={onExit} onAgain={begin} />
      ) : (
        <div className="relative flex min-h-0 flex-1 flex-col">
          <Field view={view} input={input} />
          {view.status === 'ready' && (
            <Overlay>
              <p className="text-2xl font-semibold">Falling kana</p>
              <p className="max-w-xs text-stone-600 dark:text-stone-300">
                Type each kana’s romaji before it lands. Words join from level {GAME.wordsFromLevel}.
              </p>
              {view.best !== null && <p className="text-sm text-stone-500 dark:text-stone-400">Your best: {view.best}</p>}
              <Button onClick={begin} autoFocus className="w-full max-w-xs">
                Start <KeyHint>Enter</KeyHint>
              </Button>
            </Overlay>
          )}
          {view.status === 'paused' && (
            <Overlay>
              <p className="text-2xl font-semibold">Paused</p>
              <Button onClick={resume} autoFocus className="w-full max-w-xs">
                Resume <KeyHint>Enter</KeyHint>
              </Button>
              <Button variant="secondary" onClick={onExit} className="w-full max-w-xs">
                Quit
              </Button>
            </Overlay>
          )}
        </div>
      )}

      <TypingField controller={controller} view={view} input={input} />
    </>
  );
}

function Lives({ lives }: { lives: number }) {
  return (
    <p className="flex gap-1" aria-label={`${lives} of ${GAME.lives} lives left`}>
      {Array.from({ length: GAME.lives }, (_, i) => (
        <svg key={i} viewBox="0 0 24 24" aria-hidden className={`size-5 ${i < lives ? 'text-accent-600 dark:text-accent-400' : 'text-stone-300 dark:text-stone-700'}`} fill="currentColor">
          <path d="M12 20.5s-7.5-4.6-7.5-10.1A4.4 4.4 0 0 1 12 7.6a4.4 4.4 0 0 1 7.5 2.8c0 5.5-7.5 10.1-7.5 10.1Z" />
        </svg>
      ))}
    </p>
  );
}

const laneLeft = (lane: number) => `${((lane + 0.5) / GAME.lanes) * 100}%`;

/** The play field: falling items, a ground line, and what just cleared or landed. */
function Field({ view, input }: { view: Extract<GameView, { status: 'ready' | 'playing' | 'paused' }>; input: RefObject<HTMLInputElement | null> }) {
  const { game } = view;
  const matching = matchingIds(game);
  return (
    <div
      // Tapping the field keeps (or brings back) the keyboard.
      onPointerDown={(e) => {
        e.preventDefault();
        input.current?.focus();
      }}
      className="relative flex-1 overflow-hidden rounded-3xl border-b-4 border-stone-300 bg-white ring-1 ring-stone-200 dark:border-stone-600 dark:bg-stone-800/60 dark:ring-stone-700"
      aria-hidden={view.status !== 'playing'}
    >
      {game.fallers.map((f) => (
        <FallingItem key={f.id} faller={f} matched={matching.has(f.id)} typed={game.buffer} paused={view.status !== 'playing'} />
      ))}
      {view.effects.map((e) =>
        e.kind === 'clear' ? (
          <div key={e.key} className="absolute -translate-x-1/2 -translate-y-full" style={{ left: laneLeft(e.faller.lane), top: `${e.faller.y * 100}%` }}>
            <span className={`block animate-[game-pop_0.35s_ease-out_forwards] font-kana leading-none text-accent-600 dark:text-accent-400 ${sizeOf(e.faller)}`} lang="ja">
              {e.faller.text}
            </span>
          </div>
        ) : e.kind === 'land' ? (
          <div key={e.key} className="absolute bottom-1 flex -translate-x-1/2 animate-[game-fade_1.6s_ease-in_forwards] flex-col items-center" style={{ left: laneLeft(e.faller.lane) }}>
            <span className={`font-kana leading-none text-red-600 dark:text-red-400 ${sizeOf(e.faller)}`} lang="ja">
              {e.faller.text}
            </span>
            <span className="text-sm font-medium text-red-700 dark:text-red-300">{e.faller.romaji}</span>
          </div>
        ) : null,
      )}
    </div>
  );
}

const sizeOf = (f: Faller) => (f.kind === 'word' ? 'text-3xl sm:text-4xl' : 'text-4xl sm:text-5xl');

function FallingItem({ faller, matched, typed, paused }: { faller: Faller; matched: boolean; typed: string; paused: boolean }) {
  return (
    <div className="absolute flex -translate-x-1/2 -translate-y-full flex-col items-center" style={{ left: laneLeft(faller.lane), top: `${faller.y * 100}%` }}>
      <span
        className={`font-kana leading-none whitespace-nowrap ${sizeOf(faller)} ${
          matched ? 'text-accent-700 dark:text-accent-400' : 'text-stone-800 dark:text-stone-100'
        } ${paused ? 'opacity-30' : ''}`}
        lang="ja"
      >
        {faller.text}
      </span>
      {/* What's been typed towards it, so long words can be followed. */}
      <span className={`h-5 text-sm font-medium text-accent-700 dark:text-accent-400 ${matched ? '' : 'invisible'}`}>{matched ? typed : '·'}</span>
    </div>
  );
}

function Overlay({ children }: { children: ReactNode }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 rounded-3xl bg-stone-50/85 p-6 text-center backdrop-blur-sm dark:bg-stone-900/85">
      {children}
    </div>
  );
}

/**
 * The always-focused text field. The game reads it key by key: what's added
 * is typed, what's removed is backspaced; Enter sends what's typed.
 */
function TypingField({ controller, view, input }: { controller: GameController; view: Exclude<GameView, { status: 'empty' }>; input: RefObject<HTMLInputElement | null> }) {
  const buffer = view.game.buffer;
  const wrong = view.effects.find((e) => e.kind === 'wrong');
  const playing = view.status === 'playing';

  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    if (value.startsWith(buffer)) {
      for (const ch of value.slice(buffer.length)) controller.type(ch);
    } else if (buffer.startsWith(value)) {
      for (let i = value.length; i < buffer.length; i++) controller.backspace();
    } else {
      for (let i = 0; i < buffer.length; i++) controller.backspace();
      for (const ch of value) controller.type(ch);
    }
  };

  // After a game it stays in the page, invisibly, so "Play again" can focus it (and open a phone's keyboard).
  return (
    <div className={`flex flex-col gap-1.5 ${view.status === 'over' ? 'pointer-events-none h-0 overflow-hidden opacity-0' : 'mt-3'}`}>
      <p className="h-6 text-center text-sm font-medium text-red-700 dark:text-red-400" aria-live="polite">
        {wrong?.kind === 'wrong' && (
          <>
            {wrong.typed} is{' '}
            <span className="font-kana text-base" lang="ja">
              {wrong.kana.char}
            </span>
          </>
        )}
      </p>
      <label className="relative block">
        <span className="sr-only">Romaji</span>
        <input
          ref={input}
          value={buffer}
          onChange={onChange}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              controller.confirm();
            }
          }}
          onBlur={() => controller.pause()}
          tabIndex={playing ? 0 : -1}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="send"
          lang="en"
          placeholder={playing ? 'type the romaji' : ''}
          className="min-h-14 w-full rounded-2xl bg-white px-4 text-center text-3xl ring-1 ring-stone-300 placeholder:text-lg placeholder:text-stone-300 focus:ring-2 focus:ring-accent-600 focus:outline-none dark:bg-stone-800 dark:ring-stone-600 dark:placeholder:text-stone-600"
        />
        {/* A dropped key flashes the field. */}
        {view.rejects > 0 && (
          <span key={view.rejects} aria-hidden className="pointer-events-none absolute inset-0 animate-[game-fade_0.4s_ease-out_forwards] rounded-2xl ring-2 ring-red-500" />
        )}
      </label>
    </div>
  );
}

function GameOver({ view, onExit, onAgain }: { view: Extract<GameView, { status: 'over' }>; onExit: () => void; onAgain: () => void }) {
  const { game } = view;
  const missed = [...new Map(game.missed.map((f) => [f.refId, f])).values()];
  const minutes = Math.floor(game.time / 60);
  const seconds = String(Math.round(game.time % 60)).padStart(2, '0');
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto pt-4">
      <div className="text-center">
        <p className="text-sm font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">Game over</p>
        <p className="text-6xl font-semibold tabular-nums">{game.score}</p>
        <p className={`mt-1 font-medium ${view.newBest ? 'text-accent-700 dark:text-accent-400' : 'text-stone-500 dark:text-stone-400'}`}>
          {view.newBest ? 'New best!' : `Your best: ${view.best}`}
        </p>
        <p className="mt-2 text-sm text-stone-500 dark:text-stone-400">
          Level {game.level} · {game.cleared} cleared · {minutes}:{seconds}
        </p>
      </div>
      {missed.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">Got past you</h2>
          <ul className="flex flex-wrap gap-2">
            {missed.map((f) => (
              <li key={f.refId}>
                <button
                  type="button"
                  onClick={() => view.audio.enabled && playClip(f.refId)}
                  className="flex items-baseline gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-stone-200 hover:ring-accent-400 dark:bg-stone-800 dark:ring-stone-700"
                  aria-label={`${f.text}, ${f.romaji}${view.audio.enabled ? ', play' : ''}`}
                >
                  <span className="font-kana text-2xl" lang="ja">
                    {f.text}
                  </span>
                  <span className="text-stone-500 dark:text-stone-400">{f.romaji}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-center text-sm text-stone-500 dark:text-stone-400">The game doesn’t change your schedule; mix-ups count towards Practice.</p>
      <div className="mt-auto grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={onExit}>
          Back to home
        </Button>
        <Button onClick={onAgain} autoFocus>
          Play again <KeyHint>Enter</KeyHint>
        </Button>
      </div>
    </div>
  );
}

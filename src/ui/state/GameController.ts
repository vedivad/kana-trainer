import wordsJson from '../../data/words.json';
import { getKana, kanaForScript } from '../../data/kana.ts';
import {
  type Faller,
  type GameEvent,
  type GamePool,
  type GameState,
  type GameStep,
  backspace,
  buildGamePool,
  confirm,
  newGame,
  tick,
  typeChar,
} from '../../engine/game.ts';
import { eligibleWords } from '../../engine/words.ts';
import { addGameRun, getGameRuns } from '../../db/repo.ts';
import type { KanaDb } from '../../db/schema.ts';
import type { Kana, Script, Word } from '../../types.ts';
import { playClip } from '../audio.ts';
import { type Sfx, sfx as appSfx } from '../sfx.ts';
import { saveSettings } from '../../db/repo.ts';
import { type CoreOptions, Observable, SessionCore } from './sessionCore.ts';
import type { AudioPrefs } from './sessionTypes.ts';

const WORDS = wordsJson as Word[];

/** How long effects stay up, in game seconds. */
const EFFECT_SECONDS = { clear: 0.35, land: 1.6, wrong: 1.6 } as const;

export type GameEffect =
  | { key: string; kind: 'clear' | 'land'; faller: Faller; until: number }
  /** A whole romaji that matched nothing falling: what it spells. */
  | { key: string; kind: 'wrong'; typed: string; kana: Kana; until: number };

interface Playing {
  game: GameState;
  best: number | null;
  effects: GameEffect[];
  /** Bumped on a dropped key, so the field can flash. */
  rejects: number;
  audio: AudioPrefs;
}

export type GameView =
  /** Nothing introduced in the active script yet. */
  | { status: 'empty'; script: Script }
  | ({ status: 'ready' | 'playing' | 'paused' } & Playing)
  | ({ status: 'over'; newBest: boolean } & Playing);

export interface GameOptions extends CoreOptions {
  /** Plays an item's clip when it lands (default: the app's audio). */
  play?: (id: string) => void;
  /** Sound effects (default: the app's). */
  sfx?: Sfx;
}

/**
 * Falling kana (stretch goal): the engine's game driven by the screen's frame
 * loop and keys. Free training: wrong answers are logged as confusions (typed
 * mode), each finished game is saved for the best score, nothing else changes.
 */
export class GameController extends Observable<GameView> {
  private readonly core: SessionCore;
  private readonly script: Script;
  private readonly pool: GamePool | null;
  private readonly play: (id: string) => void;
  private readonly sfx: Sfx;
  /** Sound effects on (the setting; the game's speaker button changes it). */
  private effectsOn: boolean;
  private status: 'ready' | 'playing' | 'paused' | 'over' = 'ready';
  private game: GameState = newGame();
  private best: number | null;
  private newBest = false;
  private effects: GameEffect[] = [];
  private rejects = 0;
  private effectKey = 0;

  private constructor(core: SessionCore, script: Script, pool: GamePool | null, best: number | null, play: (id: string) => void, sfx: Sfx) {
    super();
    this.core = core;
    this.script = script;
    this.pool = pool;
    this.best = best;
    this.play = play;
    this.sfx = sfx;
    this.effectsOn = core.audio.effects;
    this.render();
  }

  static async start(db: KanaDb, { play = playClip, sfx = appSfx, ...options }: GameOptions = {}): Promise<GameController> {
    const { core, state, confusions } = await SessionCore.load(db, options);
    const known = new Set(state.introduced.map((r) => r.kanaId));
    const kana = kanaForScript(state.script).filter((k) => known.has(k.id));
    const pool =
      kana.length === 0
        ? null
        : buildGamePool({
            kana,
            cards: state.cards,
            confusions,
            words: eligibleWords(WORDS, known, state.script),
            now: core.clock(),
          });
    const scores = (await getGameRuns(db)).filter((r) => r.script === state.script).map((r) => r.score);
    return new GameController(core, state.script, pool, scores.length > 0 ? Math.max(...scores) : null, play, sfx);
  }

  flush(): Promise<void> {
    return this.core.flush();
  }

  /** Starts (or restarts) a game. */
  begin(): void {
    if (!this.pool) return;
    this.game = newGame();
    this.effects = [];
    this.newBest = false;
    this.status = 'playing';
    this.render();
  }

  pause(): void {
    if (this.status !== 'playing') return;
    this.status = 'paused';
    this.render();
  }

  resume(): void {
    if (this.status !== 'paused') return;
    this.status = 'playing';
    this.render();
  }

  /** Switches sound effects on or off, here and everywhere (the setting). */
  setEffects(on: boolean): void {
    if (!this.core.audio.enabled) return;
    this.effectsOn = on;
    const at = this.core.clock();
    this.core.persist(() => saveSettings(this.core.db, { soundEffects: on }, at));
    this.render();
  }

  /** Advances the game by `dt` seconds (the screen's frame loop). */
  frame(dt: number): void {
    if (this.status !== 'playing' || !this.pool) return;
    this.apply(tick(this.game, dt, this.pool, this.core.rng));
  }

  type(char: string): void {
    if (this.status !== 'playing' || !this.pool) return;
    this.apply(typeChar(this.game, char, this.pool));
  }

  confirm(): void {
    if (this.status !== 'playing' || !this.pool) return;
    this.apply(confirm(this.game, this.pool));
  }

  backspace(): void {
    if (this.status !== 'playing') return;
    this.game = backspace(this.game);
    this.render();
  }

  private apply({ state, events }: GameStep): void {
    this.game = state;
    const now = state.time;
    this.effects = this.effects.filter((e) => e.until > now);
    for (const event of events) this.handle(event, now);
    if (state.over && this.status === 'playing') this.finish();
    this.render();
  }

  private handle(event: GameEvent, now: number): void {
    const key = () => String(this.effectKey++);
    switch (event.type) {
      case 'clear':
        this.effects.push({ key: key(), kind: 'clear', faller: event.faller, until: now + EFFECT_SECONDS.clear });
        this.effect('pop');
        break;
      case 'land':
        this.effects.push({ key: key(), kind: 'land', faller: event.faller, until: now + EFFECT_SECONDS.land });
        this.effect('land');
        if (this.core.audio.enabled) this.play(event.faller.refId);
        break;
      case 'wrong': {
        const chosen = getKana(event.chosenKanaId);
        this.effects = this.effects.filter((e) => e.kind !== 'wrong');
        this.effects.push({ key: key(), kind: 'wrong', typed: event.typed, kana: chosen, until: now + EFFECT_SECONDS.wrong });
        if (event.target) this.core.logConfusion(getKana(event.target.refId), chosen.id, 'typed');
        this.effect('miss');
        break;
      }
      case 'reject':
        this.rejects++;
        this.effect('reject');
        break;
      case 'level':
        this.effect('level');
        break;
      case 'over':
        break;
    }
  }

  private finish(): void {
    this.status = 'over';
    const { score, level, cleared, missed, time } = this.game;
    this.newBest = score > 0 && (this.best === null || score > this.best);
    if (this.newBest) this.best = score;
    this.effect(this.newBest ? 'best' : 'over');
    const at = this.core.clock();
    this.core.persist(() =>
      addGameRun(
        this.core.db,
        { script: this.script, score, level, cleared, missed: missed.length, seconds: Math.round(time) },
        at,
      ),
    );
  }

  private effect(effect: Parameters<Sfx['play']>[0]): void {
    if (this.effectsOn) this.sfx.play(effect, { level: this.game.level });
  }

  private render(): void {
    if (!this.pool) {
      this.publish({ status: 'empty', script: this.script });
      return;
    }
    const playing: Playing = {
      game: this.game,
      best: this.best,
      effects: this.effects,
      rejects: this.rejects,
      audio: { ...this.core.audio, effects: this.effectsOn },
    };
    this.publish(this.status === 'over' ? { status: 'over', newBest: this.newBest, ...playing } : { status: this.status, ...playing });
  }
}

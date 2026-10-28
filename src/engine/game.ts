import type { CardRecord, ConfusionRecord, Kana, Word } from '../types.ts';
import { GAME, PRACTICE } from './config.ts';
import { personalConfusionWeights } from './distractors.ts';
import { relationsBetween } from './relations.ts';
import type { Rng } from './rng.ts';
import { splitKana } from './romaji.ts';
import { retrievability } from './scheduler.ts';

// Falling-kana game (stretch goal): kana, and from GAME.wordsFromLevel words,
// fall from the top; typing an item's romaji clears it before it lands. Free
// training: nothing is scheduled. State changes are pure functions returning
// the new state and what happened, so the UI can react (sounds, effects) and
// the controller can log confusions.

export interface GamePool {
  /** Introduced kana of the active script, weighted towards weak and often-confused ones. */
  kana: readonly { kana: Kana; weight: number }[];
  /** Words made only of introduced kana. */
  words: readonly Word[];
  /** Romaji of every introduced kana, for recognising a wrong answer (homophones: the first one). */
  romaji: ReadonlyMap<string, string>;
}

export interface GamePoolInput {
  /** Introduced kana of the active script. */
  kana: readonly Kana[];
  cards: readonly CardRecord[];
  confusions: readonly ConfusionRecord[];
  /** Eligible words of the active script. */
  words: readonly Word[];
  now: Date;
}

/** Weights as in Practice: base + weakness of the recognition card + personal confusions (capped). */
export function buildGamePool({ kana, cards, confusions, words, now }: GamePoolInput): GamePool {
  const recognition = new Map(cards.filter((c) => c.mode === 'recognition' && !c.deletedAt).map((c) => [c.kanaId, c]));
  const confusionByKana = new Map<string, number>();
  for (const [key, w] of personalConfusionWeights(confusions, now)) {
    for (const kanaId of key.split('|')) confusionByKana.set(kanaId, (confusionByKana.get(kanaId) ?? 0) + w);
  }
  const romaji = new Map<string, string>();
  for (const k of kana) if (!romaji.has(k.romaji)) romaji.set(k.romaji, k.id);
  return {
    kana: kana.map((k) => {
      const card = recognition.get(k.id);
      const weakness = card ? 1 - retrievability(card.fsrs, now) : 1;
      return {
        kana: k,
        weight:
          PRACTICE.baseWeight +
          PRACTICE.weaknessFactor * weakness +
          PRACTICE.confusionFactor * Math.min(PRACTICE.confusionCap, confusionByKana.get(k.id) ?? 0),
      };
    }),
    words,
    romaji,
  };
}

export interface Faller {
  id: number;
  kind: 'kana' | 'word';
  /** Kana id or word id (also the audio clip id). */
  refId: string;
  text: string;
  romaji: string;
  /** Kana units (1 for a kana), for points. */
  units: number;
  lane: number;
  /** 0 at the top, 1 on the ground. */
  y: number;
  fallSeconds: number;
}

export interface GameState {
  /** Seconds played. */
  time: number;
  lives: number;
  score: number;
  level: number;
  cleared: number;
  /** What has been typed towards the next item. */
  buffer: string;
  fallers: readonly Faller[];
  /** Items that landed, in order. */
  missed: readonly Faller[];
  spawnIn: number;
  nextId: number;
  lastLane: number;
  over: boolean;
}

export type GameEvent =
  | { type: 'clear'; faller: Faller; points: number }
  | { type: 'land'; faller: Faller }
  /**
   * A whole romaji that matches nothing falling. `chosenKanaId`: the introduced
   * kana it spells; `target`: the falling kana it was meant for, when that's
   * clear (the lowest look- or sound-alike of the chosen one, or the only kana
   * falling), for the confusion log. Otherwise null, so guesses don't log
   * unrelated pairs.
   */
  | { type: 'wrong'; typed: string; chosenKanaId: string; target: Faller | null }
  /** A key that fits nothing; it is dropped. */
  | { type: 'reject'; typed: string }
  | { type: 'level'; level: number }
  | { type: 'over' };

export interface GameStep {
  state: GameState;
  events: GameEvent[];
}

export function newGame(): GameState {
  return {
    time: 0,
    lives: GAME.lives,
    score: 0,
    level: 1,
    cleared: 0,
    buffer: '',
    fallers: [],
    missed: [],
    spawnIn: GAME.emptySpawnSeconds,
    nextId: 1,
    lastLane: -1,
    over: false,
  };
}

/** How fast a level plays: the level itself until words join, then back to GAME.wordsPace, climbing slowly. */
export const paceAt = (level: number) =>
  level < GAME.wordsFromLevel ? level : GAME.wordsPace + (level - GAME.wordsFromLevel) * GAME.wordsPacePerLevel;
const atPace = (base: number, factor: number, min: number, level: number) => Math.max(min, base * factor ** (paceAt(level) - 1));
export const fallSecondsAt = (level: number) => atPace(GAME.fallSeconds, GAME.fallFactor, GAME.minFallSeconds, level);
export const spawnSecondsAt = (level: number) => atPace(GAME.spawnSeconds, GAME.spawnFactor, GAME.minSpawnSeconds, level);
/** Longest word (in kana units) that can fall at a level; 0 before words join. */
export const maxWordUnitsAt = (level: number) =>
  level < GAME.wordsFromLevel ? 0 : GAME.wordStartLength + Math.floor((level - GAME.wordsFromLevel) / GAME.wordLengthEvery);

export const wordUnits = (word: Pick<Word, 'kana'>) => splitKana(word.kana).length;

/** Advances the game by `dt` seconds: items fall, land and appear. */
export function tick(state: GameState, dt: number, pool: GamePool, rng: Rng): GameStep {
  if (state.over) return { state, events: [] };
  const events: GameEvent[] = [];
  let s: GameState = { ...state, time: state.time + dt };

  const moved = s.fallers.map((f) => ({ ...f, y: f.y + dt / f.fallSeconds }));
  const landed = moved.filter((f) => f.y >= 1);
  if (landed.length > 0) {
    for (const f of landed) events.push({ type: 'land', faller: f });
    const lives = Math.max(0, s.lives - landed.length);
    s = { ...s, fallers: moved.filter((f) => f.y < 1), missed: [...s.missed, ...landed], lives };
    if (!s.fallers.some((f) => f.romaji.startsWith(s.buffer))) s = { ...s, buffer: '' };
    if (lives === 0) {
      events.push({ type: 'over' });
      return { state: { ...s, over: true }, events };
    }
  } else {
    s = { ...s, fallers: moved };
  }

  const spawnIn = (s.fallers.length === 0 ? Math.min(s.spawnIn, GAME.emptySpawnSeconds) : s.spawnIn) - dt;
  s = { ...s, spawnIn };
  if (spawnIn <= 0) {
    const spawned = spawn(s, pool, rng);
    // No free lane or nothing to pick: try again shortly.
    // A word takes longer to type, so the next item waits longer.
    const added = spawned?.fallers.at(-1);
    const wait = spawnSecondsAt(s.level) * (added ? 1 + GAME.wordSpawnPerKana * (added.units - 1) : 1);
    s = spawned ? { ...spawned, spawnIn: wait } : { ...s, spawnIn: 0.1 };
  }
  return { state: s, events };
}

function spawn(s: GameState, pool: GamePool, rng: Rng): GameState | null {
  const onScreen = new Set(s.fallers.map((f) => f.refId));
  const maxUnits = maxWordUnitsAt(s.level);
  const words = maxUnits > 0 ? pool.words.filter((w) => !onScreen.has(w.id) && wordUnits(w) <= maxUnits) : [];
  const asWord = words.length > 0 && rng() < GAME.wordShare;

  const free = (lane: number) => s.fallers.every((f) => f.lane !== lane || f.y >= GAME.laneClearance);
  const lanes = Array.from({ length: GAME.lanes }, (_, i) => i).filter((i) => (asWord ? i > 0 && i < GAME.lanes - 1 : true) && free(i));
  const choices = lanes.length > 1 ? lanes.filter((i) => i !== s.lastLane) : lanes;
  if (choices.length === 0) return null;
  const lane = choices[Math.floor(rng() * choices.length)]!;

  let item: Omit<Faller, 'id' | 'lane' | 'y'>;
  if (asWord) {
    const word = words[Math.floor(rng() * words.length)]!;
    const units = wordUnits(word);
    item = {
      kind: 'word',
      refId: word.id,
      text: word.kana,
      romaji: word.romaji,
      units,
      fallSeconds: fallSecondsAt(s.level) * (1 + GAME.wordSlowdownPerKana * (units - 1)),
    };
  } else {
    const candidates = pool.kana.filter((k) => !onScreen.has(k.kana.id));
    if (candidates.length === 0) return null;
    const total = candidates.reduce((sum, k) => sum + k.weight, 0);
    let r = rng() * total;
    let i = 0;
    while (i < candidates.length - 1 && (r -= candidates[i]!.weight) >= 0) i++;
    const { kana } = candidates[i]!;
    item = { kind: 'kana', refId: kana.id, text: kana.char, romaji: kana.romaji, units: 1, fallSeconds: fallSecondsAt(s.level) };
  }
  return { ...s, fallers: [...s.fallers, { ...item, id: s.nextId, lane, y: 0 }], nextId: s.nextId + 1, lastLane: lane };
}

/** The item closest to the ground. */
function lowest(fallers: readonly Faller[]): Faller | null {
  return fallers.reduce<Faller | null>((low, f) => (!low || f.y > low.y ? f : low), null);
}

/** Whether `text` could still become the romaji of an introduced kana. */
function isKanaPrefix(text: string, pool: GamePool): boolean {
  for (const r of pool.romaji.keys()) if (r.startsWith(text)) return true;
  return false;
}

function clear(s: GameState, faller: Faller): GameStep {
  const points = GAME.points * faller.units * s.level;
  const cleared = s.cleared + 1;
  const level = cleared % GAME.clearsPerLevel === 0 ? s.level + 1 : s.level;
  const events: GameEvent[] = [{ type: 'clear', faller, points }];
  if (level !== s.level) events.push({ type: 'level', level });
  return {
    state: { ...s, fallers: s.fallers.filter((f) => f.id !== faller.id), buffer: '', score: s.score + points, cleared, level },
    events,
  };
}

/** A whole romaji matching nothing falling: wrong if it spells an introduced kana. */
function wrong(s: GameState, typed: string, pool: GamePool): GameStep {
  const chosenKanaId = pool.romaji.get(typed);
  if (!chosenKanaId) return { state: { ...s, buffer: '' }, events: [{ type: 'reject', typed }] };
  const kana = s.fallers.filter((f) => f.kind === 'kana');
  const related = kana.filter((f) => relationsBetween(f.refId, chosenKanaId).size > 0);
  const target = related.length > 0 ? lowest(related) : kana.length === 1 ? kana[0]! : null;
  return { state: { ...s, buffer: '' }, events: [{ type: 'wrong', typed, chosenKanaId, target }] };
}

/**
 * One typed character. An item clears as soon as the romaji typed is its
 * whole romaji and no other falling item's romaji goes on from there (n while
 * な is falling waits for the next letter or a space). Letters that fit no
 * falling item may still be spelling another kana; once they do, that's a
 * wrong answer. Anything else is dropped.
 */
export function typeChar(state: GameState, char: string, pool: GamePool): GameStep {
  if (state.over) return { state, events: [] };
  const ch = char.toLowerCase().replace(/[‘’`´]/, "'");
  if (ch === ' ' || ch === '\n') return confirm(state, pool);
  if (!/^[a-z']$/.test(ch)) return { state, events: [] };

  const typed = state.buffer + ch;
  const fits = state.fallers.filter((f) => f.romaji.startsWith(typed));
  if (fits.length > 0) {
    const exact = fits.filter((f) => f.romaji === typed);
    if (exact.length > 0 && exact.length === fits.length) return clear(state, lowest(exact)!);
    return { state: { ...state, buffer: typed }, events: [] };
  }

  // What was typed before is a whole item (ん, waiting because な was falling): clear it, then go on.
  const pending = lowest(state.fallers.filter((f) => f.romaji === state.buffer));
  if (pending) {
    const first = clear(state, pending);
    const next = typeChar(first.state, ch, pool);
    return { state: next.state, events: [...first.events, ...next.events] };
  }

  if (pool.romaji.has(typed) && ![...pool.romaji.keys()].some((r) => r.length > typed.length && r.startsWith(typed))) {
    return wrong(state, typed, pool);
  }
  if (isKanaPrefix(typed, pool)) return { state: { ...state, buffer: typed }, events: [] };

  // A slip: drop the key, keep the progress towards an item if there is any.
  const keeps = state.fallers.some((f) => f.romaji.startsWith(state.buffer));
  return { state: keeps ? state : { ...state, buffer: '' }, events: [{ type: 'reject', typed }] };
}

/** Space or Enter: clears an item matching what was typed, or judges it. */
export function confirm(state: GameState, pool: GamePool): GameStep {
  if (state.over || state.buffer === '') return { state, events: [] };
  const exact = lowest(state.fallers.filter((f) => f.romaji === state.buffer));
  if (exact) return clear(state, exact);
  return wrong(state, state.buffer, pool);
}

export function backspace(state: GameState): GameState {
  return state.buffer === '' ? state : { ...state, buffer: state.buffer.slice(0, -1) };
}

/** Falling items that what has been typed so far could be for (to highlight them). */
export function matchingIds(state: GameState): Set<number> {
  if (state.buffer === '') return new Set();
  return new Set(state.fallers.filter((f) => f.romaji.startsWith(state.buffer)).map((f) => f.id));
}

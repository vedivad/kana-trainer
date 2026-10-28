import { describe, expect, it } from 'vitest';
import wordsJson from '../data/words.json';
import { getKana, kanaForScript } from '../data/kana.ts';
import type { Word } from '../types.ts';
import { GAME } from './config.ts';
import {
  type Faller,
  type GamePool,
  type GameState,
  backspace,
  buildGamePool,
  confirm,
  fallSecondsAt,
  matchingIds,
  maxWordUnitsAt,
  spawnSecondsAt,
  newGame,
  tick,
  typeChar,
  wordUnits,
} from './game.ts';
import { mulberry32 } from './rng.ts';
import { NOW, fakeCard } from './testing.ts';
import { eligibleWords } from './words.ts';

const WORDS = wordsJson as Word[];
const hira = (...keys: string[]) => keys.map((k) => getKana(`h-${k}`));

function poolOf(keys: string[], words: Word[] = []): GamePool {
  return buildGamePool({ kana: hira(...keys), cards: [], confusions: [], words, now: NOW });
}

let nextId = 100;
function faller(key: string, y: number, lane = 0): Faller {
  const k = getKana(`h-${key}`);
  return { id: nextId++, kind: 'kana', refId: k.id, text: k.char, romaji: k.romaji, units: 1, lane, y, fallSeconds: 9 };
}
function wordFaller(id: string, y: number, lane = 2): Faller {
  const w = WORDS.find((x) => x.id === id)!;
  return { id: nextId++, kind: 'word', refId: w.id, text: w.kana, romaji: w.romaji, units: wordUnits(w), lane, y, fallSeconds: 12 };
}
const withFallers = (fallers: Faller[], extra: Partial<GameState> = {}): GameState => ({ ...newGame(), fallers, spawnIn: 99, ...extra });

/** Types a string, collecting events. */
function typeAll(state: GameState, text: string, pool: GamePool) {
  const events = [];
  let s = state;
  for (const ch of text) {
    const step = typeChar(s, ch, pool);
    s = step.state;
    events.push(...step.events);
  }
  return { state: s, events };
}

describe('typing', () => {
  const pool = poolOf(['a', 'i', 'u', 'shi', 'tsu', 'su', 'na', 'n', 'ka']);

  it('clears an item as soon as its romaji is typed, scoring by level', () => {
    const tsu = faller('tsu', 0.5);
    const { state, events } = typeAll(withFallers([faller('a', 0.2), tsu], { level: 2 }), 'tsu', pool);
    expect(events).toEqual([{ type: 'clear', faller: tsu, points: GAME.points * 2 }]);
    expect(state.fallers.map((f) => f.refId)).toEqual(['h-a']);
    expect(state).toMatchObject({ buffer: '', score: GAME.points * 2, cleared: 1 });
  });

  it('clears the lowest of identical items', () => {
    const high = faller('a', 0.2);
    const low = faller('a', 0.7, 3);
    const { events } = typeAll(withFallers([high, low]), 'a', pool);
    expect(events).toEqual([{ type: 'clear', faller: low, points: GAME.points }]);
  });

  it('waits while a longer romaji could still follow (n with な falling), then clears with the next letter or a space', () => {
    const n = faller('n', 0.3);
    const na = faller('na', 0.4, 1);
    const ka = faller('ka', 0.5, 2);
    const start = withFallers([n, na, ka]);
    const waiting = typeAll(start, 'n', pool);
    expect(waiting.events).toEqual([]);
    expect(waiting.state.buffer).toBe('n');

    expect(typeAll(start, 'na', pool).events.map((e) => e.type === 'clear' && e.faller.refId)).toEqual(['h-na']);
    // n, then k: ん is cleared and k starts か.
    const nk = typeAll(start, 'nk', pool);
    expect(nk.events.map((e) => e.type === 'clear' && e.faller.refId)).toEqual(['h-n']);
    expect(nk.state.buffer).toBe('k');
    expect(confirm(waiting.state, pool).events.map((e) => e.type === 'clear' && e.faller.refId)).toEqual(['h-n']);
    expect(typeAll(start, 'n ', pool).events.map((e) => e.type === 'clear' && e.faller.refId)).toEqual(['h-n']);
  });

  it('waits for a word that goes on from a kana', () => {
    const words = WORDS.filter((w) => w.id === 'wh-kasa');
    const p = poolOf(['ka', 'sa'], words);
    const ka = faller('ka', 0.6);
    const kasa = wordFaller('wh-kasa', 0.3);
    const typedKa = typeAll(withFallers([ka, kasa]), 'ka', p);
    expect(typedKa.events).toEqual([]);
    expect(confirm(typedKa.state, p).events).toMatchObject([{ type: 'clear', faller: { refId: 'h-ka' } }]);
    const typedKasa = typeAll(withFallers([ka, kasa]), 'kasa', p);
    expect(typedKasa.events).toEqual([{ type: 'clear', faller: kasa, points: GAME.points * 2 }]);
  });

  it('counts a whole romaji of another introduced kana as wrong, aimed at a falling look- or sound-alike', () => {
    const a = faller('a', 0.9);
    const tsu = faller('tsu', 0.3, 1);
    const { state, events } = typeAll(withFallers([a, tsu]), 'shi', pool);
    expect(events).toEqual([{ type: 'wrong', typed: 'shi', chosenKanaId: 'h-shi', target: tsu }]);
    expect(state.buffer).toBe('');
    expect(state.fallers).toHaveLength(2);
  });

  it('aims a wrong answer at the only kana falling, and at none when several unrelated ones are', () => {
    const ka = faller('ka', 0.3);
    const i = faller('i', 0.6, 1);
    expect(typeAll(withFallers([ka]), 'u', pool).events).toEqual([{ type: 'wrong', typed: 'u', chosenKanaId: 'h-u', target: ka }]);
    expect(typeAll(withFallers([ka, i]), 'u', pool).events).toEqual([{ type: 'wrong', typed: 'u', chosenKanaId: 'h-u', target: null }]);
  });

  it('drops keys that fit nothing and keeps the progress made', () => {
    const tsu = faller('tsu', 0.3);
    const { state, events } = typeAll(withFallers([tsu]), 'tsx', pool);
    expect(events).toEqual([{ type: 'reject', typed: 'tsx' }]);
    expect(state.buffer).toBe('ts');
    expect(typeAll(state, 'u', pool).events).toMatchObject([{ type: 'clear' }]);
  });

  it('ignores romaji of kana not introduced, and other characters', () => {
    const a = faller('a', 0.3);
    expect(typeAll(withFallers([a]), 'mo', pool).events).toEqual([{ type: 'reject', typed: 'm' }, { type: 'reject', typed: 'o' }]);
    expect(typeAll(withFallers([a]), '1?', pool).events).toEqual([]);
  });

  it('accepts capitals and curly apostrophes; backspace edits', () => {
    const words = WORDS.filter((w) => w.romaji.includes("'")).slice(0, 1);
    expect(words).toHaveLength(1);
    const w = words[0]!;
    const p = buildGamePool({ kana: kanaForScript('hiragana'), cards: [], confusions: [], words, now: NOW });
    const f = wordFaller(w.id, 0.3);
    expect(typeAll(withFallers([f]), w.romaji.toUpperCase().replace("'", '’'), p).events).toMatchObject([{ type: 'clear', faller: f }]);
    const typed = typeAll(withFallers([faller('tsu', 0.3)]), 'ts', pool).state;
    expect(backspace(typed).buffer).toBe('t');
  });

  it('highlights the items what has been typed could be for', () => {
    const tsu = faller('tsu', 0.3);
    const su = faller('su', 0.4, 1);
    const typed = typeAll(withFallers([tsu, su, faller('a', 0.1, 2)]), 't', pool).state;
    expect(matchingIds(typed)).toEqual(new Set([tsu.id]));
    expect(matchingIds(withFallers([tsu]))).toEqual(new Set());
  });

  it('levels up every few clears', () => {
    let s = withFallers([], { cleared: GAME.clearsPerLevel - 1 });
    s = { ...s, fallers: [faller('a', 0.5)] };
    const { state, events } = typeAll(s, 'a', pool);
    expect(state.level).toBe(2);
    expect(events.map((e) => e.type)).toEqual(['clear', 'level']);
  });
});

describe('falling', () => {
  const pool = poolOf(['a', 'i', 'u', 'e', 'o']);

  it('moves items down and costs a life when one lands; the game ends with the last life', () => {
    const a = faller('a', 0.95);
    const { state, events } = tick(withFallers([a, faller('i', 0.1, 1)]), 1, pool, mulberry32(1));
    expect(events).toMatchObject([{ type: 'land', faller: { refId: 'h-a' } }]);
    expect(state.lives).toBe(GAME.lives - 1);
    expect(state.missed.map((f) => f.refId)).toEqual(['h-a']);
    expect(state.fallers[0]!.y).toBeCloseTo(0.1 + 1 / 9);

    const last = tick(withFallers([faller('a', 0.99)], { lives: 1 }), 0.5, pool, mulberry32(1));
    expect(last.events.map((e) => e.type)).toEqual(['land', 'over']);
    expect(last.state.over).toBe(true);
    expect(typeChar(last.state, 'a', pool).events).toEqual([]);
  });

  it('drops what was typed when the item it was for lands', () => {
    const p = poolOf(['tsu', 'a']);
    const typed = typeAll(withFallers([faller('tsu', 0.99), faller('a', 0.1, 1)]), 'ts', p).state;
    expect(tick(typed, 0.5, p, mulberry32(1)).state.buffer).toBe('');
  });

  it('spawns into free lanes, never the same kana twice at once, and only kana that were introduced', () => {
    const rng = mulberry32(7);
    let s = newGame();
    for (let i = 0; i < 2000; i++) {
      s = tick(s, 0.05, pool, rng).state;
      if (s.over) s = { ...s, over: false, lives: GAME.lives };
      const refs = s.fallers.map((f) => f.refId);
      expect(new Set(refs).size).toBe(refs.length);
      for (const f of s.fallers) expect(['h-a', 'h-i', 'h-u', 'h-e', 'h-o']).toContain(f.refId);
      for (const f of s.fallers) {
        for (const g of s.fallers) {
          if (f !== g && f.lane === g.lane) expect(Math.abs(f.y - g.y)).toBeGreaterThanOrEqual(GAME.laneClearance - 0.06);
        }
      }
    }
  });

  it('starts quickly when nothing is falling', () => {
    const step = tick({ ...newGame(), spawnIn: 5 }, GAME.emptySpawnSeconds + 0.01, pool, mulberry32(1));
    expect(step.state.fallers).toHaveLength(1);
  });

  it('speeds up with the level, within limits, and eases off when words join', () => {
    expect(fallSecondsAt(1)).toBe(GAME.fallSeconds);
    expect(fallSecondsAt(3)).toBeLessThan(fallSecondsAt(2));
    expect(fallSecondsAt(100)).toBe(GAME.minFallSeconds);
    const words = GAME.wordsFromLevel;
    expect(fallSecondsAt(words)).toBeGreaterThan(fallSecondsAt(words - 1));
    expect(fallSecondsAt(words)).toBe(fallSecondsAt(GAME.wordsPace));
    expect(fallSecondsAt(words + 2)).toBeLessThan(fallSecondsAt(words));
    expect(spawnSecondsAt(words)).toBeGreaterThan(spawnSecondsAt(words - 1));
    expect(maxWordUnitsAt(words + GAME.wordLengthEvery - 1)).toBe(GAME.wordStartLength);
    expect(maxWordUnitsAt(words + GAME.wordLengthEvery)).toBe(GAME.wordStartLength + 1);
  });

  it('waits longer for the next item after a word', () => {
    const word = WORDS.find((w) => w.id === 'wh-kasa')!;
    const p = poolOf(['ka', 'sa'], [word]);
    // Only the word can come (the kana are already falling).
    const busy = [faller('ka', 0.5, 0), faller('sa', 0.5, 4)];
    const rng = () => 0;
    const after = tick({ ...newGame(), level: GAME.wordsFromLevel, fallers: busy, spawnIn: 0.01 }, 0.02, p, rng).state;
    expect(after.fallers.at(-1)!.kind).toBe('word');
    expect(after.spawnIn).toBeCloseTo(spawnSecondsAt(GAME.wordsFromLevel) * (1 + GAME.wordSpawnPerKana));
  });

  it('brings in words only from their level, short ones first, in the inner lanes and slower', () => {
    const known = new Set(kanaForScript('hiragana').slice(0, 30).map((k) => k.id));
    const words = eligibleWords(WORDS, known, 'hiragana');
    const p = buildGamePool({ kana: kanaForScript('hiragana').slice(0, 30), cards: [], confusions: [], words, now: NOW });
    const play = (level: number) => {
      const rng = mulberry32(3);
      let s: GameState = { ...newGame(), level };
      const seen: Faller[] = [];
      for (let i = 0; i < 4000; i++) {
        s = tick(s, 0.05, p, rng).state;
        if (s.over) s = { ...s, over: false, lives: GAME.lives };
        for (const f of s.fallers) if (f.y === 0 || !seen.some((x) => x.id === f.id)) seen.push(f);
      }
      return seen;
    };
    expect(play(GAME.wordsFromLevel - 1).some((f) => f.kind === 'word')).toBe(false);
    const at = play(GAME.wordsFromLevel);
    const words5 = at.filter((f) => f.kind === 'word');
    expect(words5.length).toBeGreaterThan(at.length * 0.2);
    for (const f of words5) {
      expect(f.units).toBeLessThanOrEqual(maxWordUnitsAt(GAME.wordsFromLevel));
      expect(f.lane).toBeGreaterThan(0);
      expect(f.lane).toBeLessThan(GAME.lanes - 1);
      expect(f.fallSeconds).toBeGreaterThan(fallSecondsAt(GAME.wordsFromLevel));
    }
  });
});

describe('pool', () => {
  it('weights weak and often-confused kana up', () => {
    const solid = fakeCard('h-a', 'recognition', { stability: 30, lastReviewDaysAgo: 0 });
    const weak = fakeCard('h-i', 'recognition', { stability: 1, lastReviewDaysAgo: 10 });
    const at = NOW.toISOString();
    const confused = { id: 'c', targetKanaId: 'h-u', chosenKanaId: 'h-o', mode: 'recognition' as const, at, updatedAt: at };
    const pool = buildGamePool({ kana: hira('a', 'i', 'u', 'e'), cards: [solid, weak], confusions: [confused], words: [], now: NOW });
    const w = new Map(pool.kana.map((k) => [k.kana.id, k.weight]));
    expect(w.get('h-i')!).toBeGreaterThan(w.get('h-a')!);
    // No card yet counts as weak; a confusion adds on top.
    expect(w.get('h-u')!).toBeGreaterThan(w.get('h-e')!);
    expect(pool.romaji.get('a')).toBe('h-a');
  });
});

import { describe, expect, it } from 'vitest';
import { KANA, getKana } from '../data/kana.ts';
import { BASE_MNEMONICS, mnemonicFor } from '../data/mnemonics.ts';
import { SETS, SETS_BY_ID } from '../data/sets.ts';
import { LEARN } from './config.ts';
import { type LearnItem, buildCheckOptions, buildLearnPlan, requeueInGroup, splitIntoGroups } from './learn.ts';
import { lookAlikes } from './relations.ts';
import { mulberry32 } from './rng.ts';

const set = (id: string) => SETS_BY_ID.get(id)!;
const questions = (items: LearnItem[]) => items.filter((i) => i.kind === 'question');

describe('splitIntoGroups', () => {
  it.each([
    [1, [1]],
    [2, [2]],
    [3, [3]],
    [4, [2, 2]],
    [5, [3, 2]],
    [7, [3, 2, 2]],
    [9, [3, 3, 3]],
    [12, [3, 3, 3, 3]],
  ])('%i items → %j', (n, sizes) => {
    const items = Array.from({ length: n }, (_, i) => i);
    const groups = splitIntoGroups(items);
    expect(groups.map((g) => g.length)).toEqual(sizes);
    expect(groups.flat()).toEqual(items);
  });
});

describe('buildCheckOptions', () => {
  it('uses only the set itself, with one correct option and unique labels, for every kana and mode', () => {
    const rng = mulberry32(1);
    for (const s of SETS) {
      for (const id of s.kanaIds) {
        for (const mode of ['recognition', 'recall'] as const) {
          const target = getKana(id);
          const options = buildCheckOptions(target, mode, s, rng);
          expect(options.filter((o) => o.correct).map((o) => o.kanaId)).toEqual([id]);
          expect(options.every((o) => s.kanaIds.includes(o.kanaId))).toBe(true);
          expect(new Set(options.map((o) => o.label)).size).toBe(options.length);
          expect(options.length).toBe(Math.min(4, s.kanaIds.length));
        }
      }
    }
  });
});

describe('buildLearnPlan', () => {
  const plan = (setId: string, known: string[] = [], introduced: string[] = [], seed = 1) =>
    buildLearnPlan({ set: set(setId), knownIds: new Set(known), introducedIds: new Set(introduced), rng: mulberry32(seed) });

  it('teaches the a-row in two groups (3 + 2), then a final round', () => {
    const items = plan('h-a-row');
    const groupOf = (g: number) => items.filter((i) => i.group === g);
    // Group 0: 3 intros, 3 graded kana → romaji, 3 ungraded romaji → kana.
    expect(groupOf(0).filter((i) => i.kind === 'intro')).toHaveLength(3);
    expect(questions(groupOf(0)).filter((q) => q.kind === 'question' && q.graded)).toHaveLength(3);
    expect(questions(groupOf(0))).toHaveLength(6);
    // Group 1: 2 intros, 2 graded, 2 reverse, plus LEARN.reviewPerGroup reviews of group 0.
    expect(groupOf(1).filter((i) => i.kind === 'intro')).toHaveLength(2);
    expect(questions(groupOf(1))).toHaveLength(4 + LEARN.reviewPerGroup);
    // Final round: the whole set once, ungraded.
    const final = items.filter((i) => i.kind === 'question' && i.phase === 'final');
    expect(final.map((i) => i.kanaId).sort()).toEqual([...set('h-a-row').kanaIds].sort());
    expect(final.every((i) => i.kind === 'question' && !i.graded)).toBe(true);
  });

  it('grades exactly one kana → romaji question per new character, after its intro', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const items = plan('h-combos-1', [], [], seed);
      const graded = items.filter((i) => i.kind === 'question' && i.graded);
      expect(graded.map((i) => i.kanaId).sort()).toEqual([...set('h-combos-1').kanaIds].sort());
      for (const g of graded) {
        expect(g.kind === 'question' && g.mode).toBe('recognition');
        const intro = items.findIndex((i) => i.kind === 'intro' && i.kanaId === g.kanaId);
        expect(intro).toBeGreaterThanOrEqual(0);
        expect(items.indexOf(g)).toBeGreaterThan(intro);
      }
    }
  });

  it('reviews only characters from earlier groups', () => {
    const items = plan('h-combos-1');
    const groupOfKana = new Map(items.filter((i) => i.kind === 'intro').map((i) => [i.kanaId, i.group]));
    for (const q of questions(items)) {
      if (q.kind !== 'question' || q.phase !== 'group') continue;
      expect(groupOfKana.get(q.kanaId)!).toBeLessThanOrEqual(q.group);
    }
  });

  it('skips teaching known and previously introduced characters but includes them in the final round', () => {
    const items = plan('h-a-row', ['h-a', 'h-i'], ['h-u']);
    expect(items.filter((i) => i.kind === 'intro').map((i) => i.kanaId)).toEqual(['h-e', 'h-o']);
    const final = items.filter((i) => i.kind === 'question' && i.phase === 'final');
    expect(final).toHaveLength(5);
  });

  it('is empty when nothing is new', () => {
    expect(plan('h-a-row', [...set('h-a-row').kanaIds])).toEqual([]);
  });

  it('never asks about the same character twice in a row when it can be avoided', () => {
    for (let seed = 1; seed <= 100; seed++) {
      for (const s of ['h-a-row', 'h-ya-row', 'h-combos-1', 'k-extended']) {
        const items = plan(s, [], [], seed);
        for (let i = 1; i < items.length; i++) {
          const [a, b] = [items[i - 1]!, items[i]!];
          if (a.kind === 'question' && b.kind === 'question') {
            expect(a.kanaId === b.kanaId, `${s} seed ${seed} at ${i}`).toBe(false);
          }
        }
      }
    }
  });

  it('is deterministic for a fixed seed', () => {
    expect(plan('h-a-row', [], [], 3)).toEqual(plan('h-a-row', [], [], 3));
  });
});

describe('requeueInGroup', () => {
  const q = (kanaId: string, group: number): Extract<LearnItem, { kind: 'question' }> => ({
    kind: 'question', kanaId, mode: 'recognition', graded: true, group, phase: 'group',
  });

  it('re-inserts a miss 2–3 items later within its group', () => {
    const items = [q('a', 0), q('i', 0), q('u', 0), q('e', 0), q('o', 0), q('x', 1)];
    for (let seed = 1; seed <= 20; seed++) {
      const next = requeueInGroup(items, 0, items[0] as Extract<LearnItem, { kind: 'question' }>, mulberry32(seed));
      const pos = next.findIndex((it, i) => i > 0 && it.kanaId === 'a');
      expect(pos === 3 || pos === 4).toBe(true);
      expect(next.at(-1)!.kanaId).toBe('x');
    }
  });

  it('appends at the end of the group when it is nearly over, never past it', () => {
    const items = [q('a', 0), q('i', 0), q('x', 1), q('y', 1)];
    const next = requeueInGroup(items, 1, items[1] as Extract<LearnItem, { kind: 'question' }>, mulberry32(1));
    expect(next.map((i) => i.kanaId)).toEqual(['a', 'i', 'i', 'x', 'y']);
  });
});

describe('look-alikes', () => {
  it('lists visible look-alikes, strongest first', () => {
    const id = (c: string) => [...KANA].find((k) => k.char === c)!.id;
    const visible = new Set(['め', 'ね', 'わ', 'あ'].map(id));
    expect(lookAlikes(id('ぬ'), visible).map((x) => getKana(x).char)).toEqual(['め', 'ね']);
    expect(lookAlikes(id('ぬ'), new Set())).toEqual([]);
    expect(lookAlikes(id('へ'), new Set([id('ヘ'), id('く')])).map((x) => getKana(x).char).sort()).toEqual(['く', 'ヘ'].sort());
  });
});

describe('mnemonics', () => {
  it('has a written hint for every base character in both scripts', () => {
    const base = KANA.filter((k) => k.kind === 'base');
    expect(base).toHaveLength(92);
    for (const k of base) expect(BASE_MNEMONICS[k.char], k.id).toBeTruthy();
  });

  it('gives every kana a hint with a bold sound cue', () => {
    for (const k of KANA) expect(mnemonicFor(k), k.id).toMatch(/\*\*[^*]+\*\*/);
    // Composed hints (voiced, combos, extended) name the exact romaji.
    for (const k of KANA.filter((x) => x.kind !== 'base')) expect(mnemonicFor(k), k.id).toContain(`**${k.romaji}**`);
  });

  it('builds voiced, combo and extended hints from their parts', () => {
    expect(mnemonicFor(getKana('h-ga'))).toBe('か with the two marks (dakuten): ka becomes **ga**.');
    expect(mnemonicFor(getKana('h-pa'))).toBe('は with the small circle (handakuten): ha becomes **pa**.');
    expect(mnemonicFor(getKana('h-kya'))).toBe('き (ki) + small ゃ (ya) blend into one sound: **kya**.');
    expect(mnemonicFor(getKana('k-fa'))).toBe('フ (fu) + small ァ (a) blend into one sound: **fa**.');
    expect(mnemonicFor(getKana('k-vu'))).toBe('ウ with the two marks (dakuten): u becomes **vu**.');
  });
});

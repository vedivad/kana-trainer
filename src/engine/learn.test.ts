import { describe, expect, it } from 'vitest';
import { KANA, getKana } from '../data/kana.ts';
import { SETS, SETS_BY_ID } from '../data/sets.ts';
import { LEARN } from './config.ts';
import { type LearnItem, buildCheckOptions, buildLearnPlan, requeueInGroup, splitIntoGroups } from './learn.ts';
import { lookAlikes } from './relations.ts';
import { mulberry32 } from './rng.ts';

const set = (id: string) => SETS_BY_ID.get(id)!;
const questions = (items: LearnItem[]) => items.filter((i) => i.kind === 'question');
/** The character an item is about ('' for a rule screen, which is about several). */
const idOf = (i: LearnItem) => (i.kind === 'rule' ? '' : i.kanaId);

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
    expect(final.map(idOf).sort()).toEqual([...set('h-a-row').kanaIds].sort());
    expect(final.every((i) => i.kind === 'question' && !i.graded)).toBe(true);
  });

  it('grades exactly one kana → romaji question per new character, after its intro', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const items = plan('h-combos-1', [], [], seed);
      const graded = items.filter((i) => i.kind === 'question' && i.graded);
      expect(graded.map(idOf).sort()).toEqual([...set('h-combos-1').kanaIds].sort());
      for (const g of graded) {
        expect(g.kind === 'question' && g.mode).toBe('recognition');
        const intro = items.findIndex((i) => i.kind === 'intro' && i.kanaId === idOf(g));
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

  it('teaches a voiced row as one group opened by a single rule screen', () => {
    for (const s of SETS.filter((x) => x.kind === 'voiced')) {
      const items = plan(s.id);
      expect(items[0], s.id).toEqual({ kind: 'rule', kanaIds: [...s.kanaIds], group: 0 });
      expect(items.filter((i) => i.kind === 'intro' || i.kind === 'rule')).toHaveLength(1);
      const group = items.filter((i) => i.kind === 'question' && i.phase === 'group');
      expect(group.every((i) => i.group === 0)).toBe(true);
      // One graded kana → romaji and one ungraded romaji → kana question per character, then the final round.
      const ids = (xs: LearnItem[]) => xs.map(idOf).sort();
      expect(ids(group.filter((i) => i.kind === 'question' && i.graded))).toEqual([...s.kanaIds].sort());
      expect(ids(group.filter((i) => i.kind === 'question' && !i.graded))).toEqual([...s.kanaIds].sort());
      expect(items.filter((i) => i.kind === 'question' && i.phase === 'final')).toHaveLength(s.kanaIds.length);
    }
  });

  it('puts only the new characters of a voiced row on its rule screen', () => {
    const items = plan('h-ga-row', ['h-ga'], ['h-gi']);
    expect(items[0]).toEqual({ kind: 'rule', kanaIds: ['h-gu', 'h-ge', 'h-go'], group: 0 });
  });

  it('is empty when nothing is new', () => {
    expect(plan('h-a-row', [...set('h-a-row').kanaIds])).toEqual([]);
  });

  it('never asks about the same character twice in a row when it can be avoided', () => {
    for (let seed = 1; seed <= 100; seed++) {
      for (const s of ['h-a-row', 'h-ya-row', 'h-ga-row', 'h-combos-1', 'k-extended']) {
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
      const next = requeueInGroup(items, 0, items[0] as Extract<LearnItem, { kind: 'question' }>, mulberry32(seed))!;
      const pos = next.findIndex((it, i) => i > 0 && idOf(it) === 'a');
      expect(pos === 3 || pos === 4).toBe(true);
      expect(idOf(next.at(-1)!)).toBe('x');
    }
  });

  it('keeps at least one question in between, at the end of the group if needed', () => {
    const items = [q('a', 0), q('i', 0), q('u', 0), q('x', 1)];
    const next = requeueInGroup(items, 1, items[1] as Extract<LearnItem, { kind: 'question' }>, mulberry32(1))!;
    expect(next.map(idOf)).toEqual(['a', 'i', 'u', 'i', 'x']);
  });

  it('does not bring a question back when nothing else is left in its group', () => {
    const items = [q('a', 0), q('i', 0), q('x', 1), q('y', 1)];
    expect(requeueInGroup(items, 1, items[1] as Extract<LearnItem, { kind: 'question' }>, mulberry32(1))).toBeNull();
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

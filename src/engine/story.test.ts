import { describe, expect, it } from 'vitest';
import { MENU, ORDERS } from '../data/restaurant.ts';
import { mulberry32 } from './rng.ts';
import { type Beat, SCENES, buildScene, fills, gapsOf, isGap, kanjiNumber, orderTotal, sceneClipLines, sceneLines } from './story.ts';

const visits = Array.from({ length: 200 }, (_, seed) => buildScene('restaurant', mulberry32(seed)));
const replies = (beats: Beat[]) => beats.filter((b): b is Extract<Beat, { kind: 'reply' }> => b.kind === 'reply');

describe('scene lines', () => {
  const lines = sceneClipLines();

  it('have unique ids and are written in kana', () => {
    expect(new Set(lines.map((l) => l.id)).size).toBe(lines.length);
    for (const line of lines) {
      expect(line.kana, line.id).toMatch(/^[ぁ-ゖァ-ヺー 、。]+$/);
      expect(line.written.length, line.id).toBeGreaterThan(0);
      expect(line.meaning.length, line.id).toBeGreaterThan(0);
    }
  });

  it('cover every line of every visit', () => {
    const ids = new Set(sceneLines('restaurant').map((l) => l.id));
    for (const scene of visits) {
      expect(ids.has(scene.again.id)).toBe(true);
      for (const beat of scene.beats) expect(ids.has(beat.line.id), beat.line.id).toBe(true);
    }
    // And nothing is rendered that no visit uses.
    const used = new Set(visits.flatMap((s) => [s.again.id, ...s.beats.map((b) => b.line.id)]));
    expect([...ids].filter((id) => !used.has(id))).toEqual([]);
  });

  it('give a line the same text wherever it is built', () => {
    const byId = new Map(lines.map((l) => [l.id, l]));
    for (const scene of visits) for (const beat of scene.beats) expect(beat.line).toEqual(byId.get(beat.line.id));
  });
});

describe('a visit to the restaurant', () => {
  it('is the same for the same seed', () => {
    expect(buildScene('restaurant', mulberry32(5))).toEqual(buildScene('restaurant', mulberry32(5)));
  });

  it('starts with the waiter and ends with the guest', () => {
    for (const { beats } of visits) {
      expect(beats[0]!.line.speaker).toBe('other');
      expect(beats.at(-1)!.line.speaker).toBe('you');
    }
  });

  it('has replies whose parts make up the line, each gap with its answer among distinct options', () => {
    for (const { beats } of visits) {
      for (const beat of replies(beats)) {
        expect(beat.parts.map((p) => (isGap(p) ? p.answer : p)).join('')).toBe(beat.line.kana);
        for (const gap of gapsOf(beat)) {
          const kana = gap.options.map((o) => o.kana);
          expect(new Set(kana).size).toBe(kana.length);
          expect(kana.filter((k) => fills(gap, k))).toHaveLength(1);
          expect(kana.length).toBeGreaterThanOrEqual(2);
        }
      }
    }
  });

  it('asks for the total, which is what was ordered', () => {
    for (const { beats } of visits) {
      const hear = beats.find((b) => b.kind === 'hear')!;
      if (hear.kind !== 'hear') throw new Error('unreachable');
      const order = ORDERS.find((o) => hear.line.id.endsWith(`total-${o.id}`))!;
      expect(beats.some((b) => b.line.id.endsWith(`order-${order.id}`))).toBe(true);
      expect(hear.answer).toBe(`${orderTotal(order).toLocaleString('en-US')} yen`);
      expect(hear.options).toContain(hear.answer);
      expect(new Set(hear.options).size).toBe(4);
    }
  });

  it('only asks about paying together when there is company', () => {
    for (const { beats } of visits) {
      const alone = beats.some((b) => b.line.id.endsWith('party-1'));
      expect(beats.some((b) => b.line.id.endsWith('w-together'))).toBe(!alone);
    }
  });

  it('varies: every party size, seat, order and way of paying turns up', () => {
    const ids = new Set(visits.flatMap((s) => s.beats.map((b) => b.line.id)));
    for (const id of sceneLines('restaurant').map((l) => l.id)) expect(ids.has(id) || id.endsWith('w-again'), id).toBe(true);
  });
});

describe('the menu', () => {
  it('adds up', () => {
    expect(orderTotal(ORDERS[0]!)).toBe(3 * MENU.beer.yen + MENU.oolong.yen + MENU.karaage.yen);
    expect(ORDERS.map(orderTotal)).toEqual([2400, 1600, 1800]);
  });

  it('writes totals in kanji numerals and says them with their sound changes', () => {
    expect([2400, 1600, 1800, 3050, 9999].map(kanjiNumber)).toEqual(['二千四百', '千六百', '千八百', '三千五十', '九千九百九十九']);
    const kana = sceneLines('restaurant')
      .filter((l) => l.id.includes('total'))
      .map((l) => l.kana);
    expect(kana).toEqual(['ぜんぶで にせん よんひゃくえんです。', 'ぜんぶで せん ろっぴゃくえんです。', 'ぜんぶで せん はっぴゃくえんです。']);
  });
});

describe('the list of scenes', () => {
  it('names every scene once', () => {
    expect(SCENES.map((s) => s.id)).toEqual(['restaurant']);
  });
});

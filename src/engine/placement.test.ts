import { describe, expect, it } from 'vitest';
import { getKana } from '../data/kana.ts';
import { SETS_BY_ID, setsForScript } from '../data/sets.ts';
import { LEARNED_STABILITY_DAYS, MODE_UNLOCK_STABILITY_DAYS, PLACEMENT } from './config.ts';
import { isCharLearned } from './mastery.ts';
import { placeKana, placementDays, placementKanaIds, setsOf } from './placement.ts';
import { isDue } from './scheduler.ts';
import { learnAdvice, nextLearnSet, partlyIntroducedSets, setsStartedToday } from './session.ts';
import type { IntroducedRecord } from '../types.ts';
import { NOW, introducedAt } from './testing.ts';
import { startOfLocalDay } from './time.ts';

const ids = (setId: string) => SETS_BY_ID.get(setId)!.kanaIds;
const localDay = (iso: string) => Math.round((startOfLocalDay(new Date(iso)).getTime() - startOfLocalDay(NOW).getTime()) / 86_400_000);

describe('placementKanaIds', () => {
  it('lists the chosen sets’ characters in course order, whatever order they were chosen in', () => {
    expect(placementKanaIds(['h-ka-row', 'h-a-row'], new Set())).toEqual([...ids('h-a-row'), ...ids('h-ka-row')]);
  });

  it('leaves out characters already introduced', () => {
    const introduced = new Set(['h-a', 'h-i', ...ids('h-ka-row')]);
    expect(placementKanaIds(['h-a-row', 'h-ka-row'], introduced)).toEqual(['h-u', 'h-e', 'h-o']);
  });

  it('covers a whole script', () => {
    const all = placementKanaIds(
      setsForScript('hiragana').map((s) => s.id),
      new Set(),
    );
    expect(all).toHaveLength(104);
    expect(new Set(all).size).toBe(104);
  });
});

describe('placementDays', () => {
  it('spreads the characters over the next days in course order, in equal shares', () => {
    const basic = setsForScript('hiragana')
      .slice(0, 10)
      .flatMap((s) => s.kanaIds);
    const days = placementDays(basic);
    const perDay = new Map<number, number>();
    for (const day of days.values()) perDay.set(day, (perDay.get(day) ?? 0) + 1);
    expect([...perDay.keys()]).toEqual([1, 2, 3, 4]);
    expect(Math.max(...perDay.values())).toBeLessThanOrEqual(PLACEMENT.charactersPerDay);
    expect(Math.max(...perDay.values()) - Math.min(...perDay.values())).toBeLessThanOrEqual(1);
    // Course order: a character is never due before an earlier one.
    const order = basic.map((id) => days.get(id)!);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('puts a few characters on the first day', () => {
    expect([...placementDays(ids('h-a-row')).values()]).toEqual([1, 1, 1, 1, 1]);
    expect(placementDays([]).size).toBe(0);
  });
});

describe('placeKana', () => {
  it('starts the kana → romaji card in review, well ahead of a freshly learned one', () => {
    const { recognition } = placeKana(getKana('h-a'), NOW, 1);
    expect(recognition.id).toBe('h-a:recognition');
    expect(recognition.fsrs.state).toBe('Review');
    expect(recognition.fsrs.stability).toBeGreaterThanOrEqual(MODE_UNLOCK_STABILITY_DAYS.typed);
    expect(recognition.fsrs.stability).toBeGreaterThanOrEqual(LEARNED_STABILITY_DAYS);
    expect(localDay(recognition.fsrs.due)).toBeGreaterThanOrEqual(3);
  });

  it('opens romaji → kana, typing and listening, first due on the character’s day', () => {
    const { others } = placeKana(getKana('h-a'), NOW, 2);
    expect(others.map((c) => c.mode).sort()).toEqual(['listening', 'recall', 'typed']);
    for (const card of others) {
      expect(card.fsrs.state).toBe('New');
      expect(localDay(card.fsrs.due)).toBe(2);
      expect(new Date(card.fsrs.due).getTime()).toBe(startOfLocalDay(new Date(card.fsrs.due)).getTime());
    }
  });

  it('leaves nothing due right after the check', () => {
    const { recognition, others } = placeKana(getKana('h-ka'), NOW, 1);
    for (const card of [recognition, ...others]) expect(isDue(card.fsrs, NOW)).toBe(false);
  });

  it('gives no listening card to を and no writing card yet', () => {
    expect(placeKana(getKana('h-wo'), NOW, 1).others.map((c) => c.mode).sort()).toEqual(['recall', 'typed']);
    expect(placeKana(getKana('h-kya'), NOW, 1).others.map((c) => c.mode)).not.toContain('writing');
  });

  it('makes only the enabled modes', () => {
    const { others } = placeKana(getKana('h-a'), NOW, 1, { enabledModes: new Set(['recognition', 'recall'] as const) });
    expect(others.map((c) => c.mode)).toEqual(['recall']);
  });

  it('counts the days from when the check ended', () => {
    const lateLastNight = new Date(startOfLocalDay(NOW).getTime() - 60_000);
    const { others } = placeKana(getKana('h-a'), lateLastNight, 1, { countFrom: NOW });
    for (const card of others) expect(localDay(card.fsrs.due)).toBe(1);
  });

  it('doesn’t make a character learned by itself: its romaji → kana card still has to be answered', () => {
    const { recognition, others } = placeKana(getKana('h-a'), NOW, 1);
    expect(isCharLearned({ recognition, recall: others.find((c) => c.mode === 'recall') })).toBe(false);
  });
});

describe('setsOf', () => {
  it('names the characters’ sets in course order', () => {
    expect(setsOf(['h-ka', 'h-a', 'h-ki'])).toEqual(['h-a-row', 'h-ka-row']);
  });
});

describe('placed characters and Learn', () => {
  const placed = (kanaId: string): IntroducedRecord => ({ ...introducedAt(kanaId, NOW), placed: true });
  const settings = { newSetsPerDay: 1 };
  const advice = (introduced: IntroducedRecord[]) =>
    learnAdvice({ learnSet: nextLearnSet(introduced, 'hiragana')!, introduced, settings, cardsByKana: new Map(), reviewLogs: [], confusions: [], now: NOW });

  it('don’t count towards the day’s pace', () => {
    const introduced = [...ids('h-a-row'), ...ids('h-ka-row'), ...ids('h-sa-row')].map(placed);
    expect(setsStartedToday(introduced, NOW, 'hiragana')).toBe(0);
    expect(nextLearnSet(introduced, 'hiragana')!.id).toBe('h-ta-row');
    expect(advice(introduced)).toBeNull();
  });

  it('still count a set taught today', () => {
    const introduced = [...ids('h-a-row').map(placed), ...ids('h-ka-row').map((id) => introducedAt(id, NOW))];
    expect(setsStartedToday(introduced, NOW, 'hiragana')).toBe(1);
    expect(advice(introduced)).toMatchObject({ kind: 'learned-today' });
  });

  it('leave a set with missed characters for Learn to finish, before any new set', () => {
    const introduced = [...ids('h-a-row'), ...ids('h-ka-row').slice(0, 3), ...ids('h-sa-row')].map(placed);
    expect(partlyIntroducedSets(introduced, 'hiragana').map((s) => s.id)).toEqual(['h-ka-row']);
    expect(nextLearnSet(introduced, 'hiragana')!.id).toBe('h-ka-row');
    expect(advice(introduced)).toBeNull();
  });
});

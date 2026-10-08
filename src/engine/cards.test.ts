import { describe, expect, it } from 'vitest';
import { getKana } from '../data/kana.ts';
import { cardId, createCardRecord, createUnlockedCardRecord, eligibleModes, indexCardsByKana, introModes, modesToCreate } from './cards.ts';
import { NOW, fakeCard } from './testing.ts';

describe('card records', () => {
  it('uses deterministic ids and starts as a new card', () => {
    expect(cardId('h-ka', 'recall')).toBe('h-ka:recall');
    const card = createCardRecord('h-ka', 'recognition', NOW);
    expect(card.id).toBe('h-ka:recognition');
    expect(card.fsrs.state).toBe('New');
    expect(card.createdAt).toBe(NOW.toISOString());
    expect(card.updatedAt).toBe(NOW.toISOString());
  });

  it('makes cards from a mode unlock due at the start of the next local day', () => {
    const card = createUnlockedCardRecord('h-ka', 'recall', NOW); // NOW is 12:00 UTC; tests run in UTC
    expect(card.id).toBe('h-ka:recall');
    expect(card.fsrs.state).toBe('New');
    expect(card.fsrs.due).toBe('2026-10-09T00:00:00.000Z');
    expect(card.createdAt).toBe(NOW.toISOString());
    const lateNight = createUnlockedCardRecord('h-ka', 'recall', new Date('2026-10-08T23:59:00Z'));
    expect(lateNight.fsrs.due).toBe('2026-10-09T00:00:00.000Z');
  });

  it('indexes live cards by kana and mode, skipping soft-deleted ones', () => {
    const index = indexCardsByKana([
      fakeCard('h-a', 'recognition'),
      fakeCard('h-a', 'recall', { deleted: true }),
      fakeCard('h-i', 'listening'),
    ]);
    expect(Object.keys(index.get('h-a')!)).toEqual(['recognition']);
    expect(Object.keys(index.get('h-i')!)).toEqual(['listening']);
  });
});

describe('mode unlock conditions', () => {
  const a = getKana('h-a');
  const rec = (stability: number) => fakeCard('h-a', 'recognition', { stability });
  const recall = (stability: number) => fakeCard('h-a', 'recall', { stability });

  it('creates recognition and listening on introduction', () => {
    expect(introModes(a)).toEqual(['recognition', 'listening']);
    expect(modesToCreate(a, {})).toEqual(['recognition', 'listening']);
  });

  it('gives ぢ づ を ヂ ヅ ヲ no listening card', () => {
    for (const id of ['h-dji', 'h-dzu', 'h-wo', 'k-dji', 'k-dzu', 'k-wo']) {
      expect(introModes(getKana(id))).toEqual(['recognition']);
    }
    expect(introModes(getKana('h-ji'))).toEqual(['recognition', 'listening']);
  });

  it('unlocks recall at recognition stability ≥ 1 day', () => {
    expect(eligibleModes(a, { recognition: rec(0.99) })).not.toContain('recall');
    expect(eligibleModes(a, { recognition: rec(1) })).toContain('recall');
  });

  it('unlocks typed at recognition stability ≥ 3 days', () => {
    expect(eligibleModes(a, { recognition: rec(2.99) })).not.toContain('typed');
    expect(eligibleModes(a, { recognition: rec(3) })).toEqual(['recognition', 'listening', 'recall', 'typed']);
  });

  it('unlocks writing at recall stability ≥ 3 days, for single kana only', () => {
    const strong = { recognition: rec(10), recall: recall(3) };
    expect(eligibleModes(a, { recognition: rec(10), recall: recall(2.99) })).not.toContain('writing');
    expect(eligibleModes(a, strong)).toContain('writing');
    expect(eligibleModes(getKana('k-vu'), strong)).toContain('writing'); // ヴ is one character
    expect(eligibleModes(getKana('h-kya'), strong)).not.toContain('writing');
    expect(eligibleModes(getKana('k-fa'), strong)).not.toContain('writing');
  });

  it('only proposes modes that do not have a card yet', () => {
    const cards = { recognition: rec(5), listening: fakeCard('h-a', 'listening') };
    expect(modesToCreate(a, cards)).toEqual(['recall', 'typed']);
  });
});

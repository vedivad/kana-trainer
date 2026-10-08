import { KANA } from '../data/kana.ts';
import type { CardRecord, Kana, Mode } from '../types.ts';
import { MODE_UNLOCK_STABILITY_DAYS } from './config.ts';
import { listeningExcludedIds } from './homophones.ts';
import { newFsrsCard } from './scheduler.ts';
import { startOfLocalDay } from './time.ts';

export type CardsByMode = Partial<Record<Mode, CardRecord>>;

const LISTENING_EXCLUDED = listeningExcludedIds(KANA);

export function cardId(kanaId: string, mode: Mode): string {
  return `${kanaId}:${mode}`;
}

/** A new card, due immediately (cards created when a character is introduced). */
export function createCardRecord(kanaId: string, mode: Mode, now: Date): CardRecord {
  const iso = now.toISOString();
  return { id: cardId(kanaId, mode), kanaId, mode, fsrs: newFsrsCard(now), createdAt: iso, updatedAt: iso };
}

/**
 * A card created by a mode unlock (or by enabling a mode later). It becomes
 * due at the start of the next local day, so finishing a session doesn't
 * immediately produce another one.
 */
export function createUnlockedCardRecord(kanaId: string, mode: Mode, now: Date): CardRecord {
  const card = createCardRecord(kanaId, mode, now);
  const today = startOfLocalDay(now);
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  return { ...card, fsrs: { ...card.fsrs, due: tomorrow.toISOString() } };
}

/** Live (not soft-deleted) cards grouped by kana id, then mode. */
export function indexCardsByKana(cards: readonly CardRecord[]): Map<string, CardsByMode> {
  const index = new Map<string, CardsByMode>();
  for (const card of cards) {
    if (card.deletedAt) continue;
    let byMode = index.get(card.kanaId);
    if (!byMode) index.set(card.kanaId, (byMode = {}));
    byMode[card.mode] = card;
  }
  return index;
}

/** Modes whose cards are created when a character is introduced (§5.2). */
export function introModes(kana: Kana): Mode[] {
  return LISTENING_EXCLUDED.has(kana.id) ? ['recognition'] : ['recognition', 'listening'];
}

function stability(card: CardRecord | undefined): number {
  return card?.fsrs.stability ?? 0;
}

/** Every mode an introduced character should have a card for, given its current cards (§5.2). */
export function eligibleModes(kana: Kana, cards: CardsByMode): Mode[] {
  const modes = introModes(kana);
  const recognition = stability(cards.recognition);
  if (recognition >= MODE_UNLOCK_STABILITY_DAYS.recall) modes.push('recall');
  if (recognition >= MODE_UNLOCK_STABILITY_DAYS.typed) modes.push('typed');
  const isSingleKana = [...kana.char].length === 1;
  if (isSingleKana && stability(cards.recall) >= MODE_UNLOCK_STABILITY_DAYS.writing) modes.push('writing');
  return modes;
}

/** Multiple-choice modes a character can be practised in, whether or not it has cards (custom practice). */
export function practiceModes(kana: Kana): Mode[] {
  return LISTENING_EXCLUDED.has(kana.id) ? ['recognition', 'recall'] : ['recognition', 'recall', 'listening'];
}

/** Modes an introduced character has unlocked but has no card for yet. */
export function modesToCreate(kana: Kana, cards: CardsByMode): Mode[] {
  return eligibleModes(kana, cards).filter((mode) => !cards[mode]);
}

import { KANA_BY_ID } from '../data/kana.ts';
import { SETS } from '../data/sets.ts';
import type { CardRecord, IntroducedRecord, KanaSet, Mode, Rating, SerializedFsrsCard, Settings } from '../types.ts';
import { cardId, introModes } from './cards.ts';
import { SESSION } from './config.ts';
import { type Rng, randInt } from './rng.ts';
import { RATING, isDue, retrievability } from './scheduler.ts';
import { isSameLocalDay } from './time.ts';

export type SessionItem =
  | { kind: 'intro'; kanaId: string }
  /** `isNew`: created by an intro step earlier in this session; no CardRecord exists yet. */
  | { kind: 'card'; cardId: string; kanaId: string; mode: Mode; isNew: boolean };

export interface SessionInput {
  cards: readonly CardRecord[];
  introduced: readonly IntroducedRecord[];
  unlockedSetIds: ReadonlySet<string>;
  settings: Pick<Settings, 'newSetsPerDay' | 'maxReviewsPerDay'>;
  /** The set the learner picked on Home to learn next; defaults to the earliest available. */
  chosenSetId?: string;
  reviewsDoneToday: number;
  /** Modes the app can present; cards of other modes are neither reviewed nor created. Default: all. */
  enabledModes?: ReadonlySet<Mode>;
  now: Date;
  rng: Rng;
}

const isEnabled = (input: SessionInput, mode: Mode) => input.enabledModes?.has(mode) ?? true;

/** Builds an ordered review queue (CLAUDE.md §5.5). */
export function buildSession(input: SessionInput): SessionItem[] {
  const reviews = dueReviews(input);
  const blocks = newCharacterBlocks(input);
  return arrangeQueue(interleave(reviews, blocks));
}

/** 1. Due cards, lowest retrievability first (random tie-break), capped by the daily review limit. */
function dueReviews(input: SessionInput): SessionItem[] {
  const { cards, settings, reviewsDoneToday, now, rng } = input;
  const cap = Math.max(0, settings.maxReviewsPerDay - reviewsDoneToday);
  return cards
    .filter((c) => !c.deletedAt && KANA_BY_ID.has(c.kanaId) && isEnabled(input, c.mode) && isDue(c.fsrs, now))
    .map((card) => ({ card, r: retrievability(card.fsrs, now), tie: rng() }))
    .sort((a, b) => a.r - b.r || a.tie - b.tie)
    .slice(0, cap)
    .map(({ card }) => ({ kind: 'card', cardId: card.id, kanaId: card.kanaId, mode: card.mode, isNew: false }));
}

/** Unlocked sets none of whose kana have been introduced yet, in course order (the Home picker's choices). */
export function availableNewSets(
  introduced: readonly IntroducedRecord[],
  unlockedSetIds: ReadonlySet<string>,
): KanaSet[] {
  const introducedIds = new Set(introduced.map((r) => r.kanaId));
  return SETS.filter((s) => unlockedSetIds.has(s.id) && s.kanaIds.every((id) => !introducedIds.has(id)));
}

function firstIntroBySet(introduced: readonly IntroducedRecord[]): Map<string, number> {
  const firstIntro = new Map<string, number>();
  for (const r of introduced) {
    const setId = KANA_BY_ID.get(r.kanaId)?.setId;
    if (!setId) continue;
    const at = new Date(r.at).getTime();
    firstIntro.set(setId, Math.min(at, firstIntro.get(setId) ?? Infinity));
  }
  return firstIntro;
}

/** New sets that may still be started today (a set is started on the day its first character is introduced). */
export function newSetsRemainingToday(
  introduced: readonly IntroducedRecord[],
  settings: Pick<Settings, 'newSetsPerDay'>,
  now: Date,
): number {
  const startedToday = [...firstIntroBySet(introduced).values()].filter((at) =>
    isSameLocalDay(new Date(at).toISOString(), now),
  ).length;
  return Math.max(0, settings.newSetsPerDay - startedToday);
}

/** Sets with some but not all characters introduced (e.g. after an abandoned session). */
export function partlyIntroducedSets(introduced: readonly IntroducedRecord[]): KanaSet[] {
  const introducedIds = new Set(introduced.map((r) => r.kanaId));
  const started = firstIntroBySet(introduced);
  return SETS.filter((s) => started.has(s.id) && s.kanaIds.some((id) => !introducedIds.has(id)));
}

/**
 * 2. New material, a whole set at a time, as [intro, ...its new cards] per
 * character. Up to `newSetsPerDay` sets are started per day: the learner's
 * chosen set first, then the earliest available. A set left partly introduced
 * (e.g. an abandoned session) is always finished first and costs no quota.
 */
function newCharacterBlocks(input: SessionInput): SessionItem[][] {
  const { introduced, unlockedSetIds, settings, chosenSetId, now } = input;
  const introducedIds = new Set(introduced.map((r) => r.kanaId));
  const quota = newSetsRemainingToday(introduced, settings, now);
  const partial = partlyIntroducedSets(introduced);
  const available = availableNewSets(introduced, unlockedSetIds);
  const chosen = available.find((s) => s.id === chosenSetId);
  const fresh = chosen ? [chosen, ...available.filter((s) => s !== chosen)] : available;

  return [...partial, ...fresh.slice(0, quota)].flatMap((set) =>
    set.kanaIds
      .filter((kanaId) => !introducedIds.has(kanaId))
      .map((kanaId): SessionItem[] => [
        { kind: 'intro', kanaId },
        ...introModes(KANA_BY_ID.get(kanaId)!)
          .filter((mode) => isEnabled(input, mode))
          .map((mode): SessionItem => ({ kind: 'card', cardId: cardId(kanaId, mode), kanaId, mode, isNew: true })),
      ]),
  );
}

/**
 * 3. Spread new-character blocks evenly through the reviews instead of
 * front-loading them, leaving enough reviews after the last block for its
 * cards to be spaced out from its intro.
 */
function interleave(reviews: SessionItem[], blocks: SessionItem[][]): SessionItem[] {
  const out: SessionItem[] = [];
  let b = 0;
  const longestBlock = Math.max(0, ...blocks.map((block) => block.length));
  const tail = Math.min(reviews.length, (longestBlock - 1) * SESSION.softSameCharDistance);
  const span = reviews.length - tail;
  const insertAt = (j: number) => Math.floor(((j + 0.5) * span) / blocks.length);
  for (let i = 0; i <= reviews.length; i++) {
    while (b < blocks.length && insertAt(b) <= i) out.push(...blocks[b++]!);
    if (i < reviews.length) out.push(reviews[i]!);
  }
  return out;
}

function tooClose(item: SessionItem, before: readonly SessionItem[], distance: number): boolean {
  for (let k = 1; k < distance; k++) {
    if (before[before.length - k]?.kanaId === item.kanaId) return true;
  }
  return false;
}

/**
 * Whether items with these per-character counts can still be ordered with no
 * two adjacent items for the same character, given that the next item must
 * not be for `lastKanaId`.
 */
function canAvoidAdjacency(counts: ReadonlyMap<string, number>, total: number, lastKanaId: string): boolean {
  for (const [kanaId, count] of counts) {
    const limit = kanaId === lastKanaId ? Math.floor(total / 2) : Math.ceil(total / 2);
    if (count > limit) return false;
  }
  return true;
}

/**
 * 4. Reorders a queue, keeping the preferred order as far as possible, so that
 * same-character items are never adjacent when avoidable and are at least
 * SESSION.softSameCharDistance apart when that doesn't make adjacency
 * unavoidable later. A new card never comes before its character's intro.
 */
export function arrangeQueue(preferred: readonly SessionItem[]): SessionItem[] {
  const pendingIntros = new Set(preferred.filter((i) => i.kind === 'intro').map((i) => i.kanaId));
  const ready = (item: SessionItem) => item.kind === 'intro' || !pendingIntros.has(item.kanaId);
  const counts = new Map<string, number>();
  for (const item of preferred) counts.set(item.kanaId, (counts.get(item.kanaId) ?? 0) + 1);

  const remaining = [...preferred];
  const out: SessionItem[] = [];
  const feasibleAfter = (item: SessionItem) => {
    counts.set(item.kanaId, counts.get(item.kanaId)! - 1);
    const ok = canAvoidAdjacency(counts, remaining.length - 1, item.kanaId);
    counts.set(item.kanaId, counts.get(item.kanaId)! + 1);
    return ok;
  };
  const passes: ((item: SessionItem) => boolean)[] = [
    (item) => !tooClose(item, out, SESSION.softSameCharDistance) && feasibleAfter(item),
    (item) => !tooClose(item, out, SESSION.hardSameCharDistance) && feasibleAfter(item),
    (item) => !tooClose(item, out, SESSION.hardSameCharDistance),
    () => true,
  ];

  while (remaining.length > 0) {
    let idx = -1;
    for (const pass of passes) {
      idx = remaining.findIndex((item) => ready(item) && pass(item));
      if (idx >= 0) break;
    }
    const [item] = remaining.splice(idx, 1);
    counts.set(item!.kanaId, counts.get(item!.kanaId)! - 1);
    if (item!.kind === 'intro') pendingIntros.delete(item!.kanaId);
    out.push(item!);
  }
  return out;
}

/** 5. Again, or a learning step sooner than 10 minutes, sends the card back into this session. */
export function shouldRequeue(rating: Rating, updated: SerializedFsrsCard, now: Date): boolean {
  if (rating === RATING.Again) return true;
  return new Date(updated.due).getTime() - now.getTime() < SESSION.requeueUnderMinutes * 60_000;
}

/**
 * Re-inserts `item` (just answered at `currentIndex`) roughly 3–5 items
 * later, choosing a spot without the same character nearby when possible.
 * Returns a new queue.
 */
export function requeue(
  queue: readonly SessionItem[],
  currentIndex: number,
  item: Extract<SessionItem, { kind: 'card' }>,
  rng: Rng,
): SessionItem[] {
  const { requeueMinGap: min, requeueMaxGap: max, softSameCharDistance: distance } = SESSION;
  const preferredGap = randInt(rng, min, max);
  const near = [preferredGap];
  for (let g = min; g <= max; g++) if (g !== preferredGap) near.push(g);
  const far: number[] = [];
  for (let g = max + 1; currentIndex + 1 + g <= queue.length; g++) far.push(g);

  const toPositions = (gaps: number[]) => gaps.map((g) => Math.min(currentIndex + 1 + g, queue.length));
  const clear = (d: number) => (pos: number) =>
    !tooClose(item, queue.slice(0, pos), d) && !tooClose(item, queue.slice(pos, pos + d - 1).reverse(), d);
  // Prefer 3–5 items later with good spacing, then 3–5 later without
  // adjacency, then later spots without adjacency, then the random gap.
  const pos =
    toPositions(near).find(clear(distance)) ??
    toPositions(near).find(clear(SESSION.hardSameCharDistance)) ??
    toPositions(far).find(clear(SESSION.hardSameCharDistance)) ??
    toPositions(near)[0]!;

  const requeued: SessionItem = { ...item, isNew: false };
  return [...queue.slice(0, pos), requeued, ...queue.slice(pos)];
}

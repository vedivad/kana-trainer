import { KANA_BY_ID } from '../data/kana.ts';
import { SETS } from '../data/sets.ts';
import type {
  CardRecord,
  ConfusionRecord,
  IntroducedRecord,
  KanaSet,
  Mode,
  Rating,
  SerializedFsrsCard,
  Settings,
} from '../types.ts';
import { cardId, introModes } from './cards.ts';
import { PRACTICE, SESSION } from './config.ts';
import { personalConfusionWeights } from './distractors.ts';
import { type Rng, randInt } from './rng.ts';
import { RATING, isDue, retrievability } from './scheduler.ts';
import { isSameLocalDay } from './time.ts';

export type SessionItem =
  | { kind: 'intro'; kanaId: string }
  /** `isNew`: created by an intro step earlier in this session; no CardRecord exists yet. */
  | { kind: 'card'; cardId: string; kanaId: string; mode: Mode; isNew: boolean };

const MC_MODES: ReadonlySet<Mode> = new Set<Mode>(['recognition', 'recall', 'listening']);

const live = (c: CardRecord, enabledModes: ReadonlySet<Mode> | undefined) =>
  !c.deletedAt && KANA_BY_ID.has(c.kanaId) && (enabledModes?.has(c.mode) ?? true);

const cardItem = (c: CardRecord): SessionItem => ({
  kind: 'card',
  cardId: c.id,
  kanaId: c.kanaId,
  mode: c.mode,
  isNew: false,
});

// ---- Test: the scheduled review ----

export interface TestInput {
  cards: readonly CardRecord[];
  settings: Pick<Settings, 'maxReviewsPerDay'>;
  reviewsDoneToday: number;
  /** Modes the app can present; cards of other modes are left alone. Default: all. */
  enabledModes?: ReadonlySet<Mode>;
  now: Date;
  rng: Rng;
}

/**
 * A test (CLAUDE.md §5.5): every due card across all sets, lowest
 * retrievability first (random tie-break), capped by the daily review limit,
 * spaced so the same character doesn't repeat back to back.
 */
export function buildTestSession({ cards, settings, reviewsDoneToday, enabledModes, now, rng }: TestInput): SessionItem[] {
  const cap = Math.max(0, settings.maxReviewsPerDay - reviewsDoneToday);
  const due = cards
    .filter((c) => live(c, enabledModes) && isDue(c.fsrs, now))
    .map((card) => ({ card, r: retrievability(card.fsrs, now), tie: rng() }))
    .sort((a, b) => a.r - b.r || a.tie - b.tie)
    .slice(0, cap)
    .map(({ card }) => cardItem(card));
  return arrangeQueue(due);
}

/** Due cards a test would contain right now (Home's count), respecting the daily cap. */
export function dueTestCount(input: Omit<TestInput, 'rng'>): number {
  const due = input.cards.filter((c) => live(c, input.enabledModes) && isDue(c.fsrs, input.now)).length;
  return Math.min(due, Math.max(0, input.settings.maxReviewsPerDay - input.reviewsDoneToday));
}

/** When the next card becomes due, or null if there are no cards. */
export function nextDueAt(cards: readonly CardRecord[], enabledModes?: ReadonlySet<Mode>): Date | null {
  let next: number | null = null;
  for (const c of cards) {
    if (!live(c, enabledModes)) continue;
    const t = new Date(c.fsrs.due).getTime();
    if (next === null || t < next) next = t;
  }
  return next === null ? null : new Date(next);
}

// ---- Learn: introduce one set ----

/** Unlocked sets none of whose kana have been introduced yet, in course order. */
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

/** Sets started today (a set is started on the day its first character is introduced). */
export function setsStartedToday(introduced: readonly IntroducedRecord[], now: Date): number {
  return [...firstIntroBySet(introduced).values()].filter((at) => isSameLocalDay(new Date(at).toISOString(), now))
    .length;
}

/** Sets with some but not all characters introduced (e.g. after an abandoned session). */
export function partlyIntroducedSets(introduced: readonly IntroducedRecord[]): KanaSet[] {
  const introducedIds = new Set(introduced.map((r) => r.kanaId));
  const started = firstIntroBySet(introduced);
  return SETS.filter((s) => started.has(s.id) && s.kanaIds.some((id) => !introducedIds.has(id)));
}

/**
 * The set a Learn session teaches: a partly introduced set first (it must be
 * finished), otherwise the learner's chosen set if it is available, otherwise
 * the earliest available set. Null when there is nothing to learn.
 */
export function learnTarget(
  introduced: readonly IntroducedRecord[],
  unlockedSetIds: ReadonlySet<string>,
  chosenSetId?: string,
): KanaSet | null {
  const partial = partlyIntroducedSets(introduced)[0];
  if (partial) return partial;
  const available = availableNewSets(introduced, unlockedSetIds);
  return available.find((s) => s.id === chosenSetId) ?? available[0] ?? null;
}

export interface LearnInput {
  introduced: readonly IntroducedRecord[];
  unlockedSetIds: ReadonlySet<string>;
  chosenSetId?: string;
  enabledModes?: ReadonlySet<Mode>;
}

/**
 * A Learn session: [intro, ...its new cards] for every not-yet-introduced
 * character of the learnTarget() set, spaced so each character's first
 * question comes a few steps after its intro.
 */
export function buildLearnSession({ introduced, unlockedSetIds, chosenSetId, enabledModes }: LearnInput): {
  set: KanaSet | null;
  queue: SessionItem[];
} {
  const set = learnTarget(introduced, unlockedSetIds, chosenSetId);
  if (!set) return { set: null, queue: [] };
  const introducedIds = new Set(introduced.map((r) => r.kanaId));
  const items = set.kanaIds
    .filter((kanaId) => !introducedIds.has(kanaId))
    .flatMap((kanaId): SessionItem[] => [
      { kind: 'intro', kanaId },
      ...introModes(KANA_BY_ID.get(kanaId)!)
        .filter((mode) => enabledModes?.has(mode) ?? true)
        .map((mode): SessionItem => ({ kind: 'card', cardId: cardId(kanaId, mode), kanaId, mode, isNew: true })),
    ]);
  return { set, queue: arrangeQueue(items) };
}

// ---- Practice: free training that doesn't touch the schedule ----

export interface PracticeInput {
  cards: readonly CardRecord[];
  confusions: readonly ConfusionRecord[];
  enabledModes?: ReadonlySet<Mode>;
  now: Date;
  rng: Rng;
  size?: number;
}

/**
 * A practice session: up to PRACTICE.size multiple-choice cards from every
 * introduced character, sampled without replacement with weight
 * base + weaknessFactor × (1 − retrievability) + confusionFactor × (personal
 * confusions of the character, capped), so weak and often-confused characters
 * come up most.
 */
export function buildPracticeSession({
  cards,
  confusions,
  enabledModes,
  now,
  rng,
  size = PRACTICE.size,
}: PracticeInput): SessionItem[] {
  const confusionByKana = new Map<string, number>();
  for (const [key, w] of personalConfusionWeights(confusions, now)) {
    for (const kanaId of key.split('|')) confusionByKana.set(kanaId, (confusionByKana.get(kanaId) ?? 0) + w);
  }
  const pool = cards
    .filter((c) => live(c, enabledModes) && MC_MODES.has(c.mode))
    .map((card) => ({
      card,
      weight:
        PRACTICE.baseWeight +
        PRACTICE.weaknessFactor * (1 - retrievability(card.fsrs, now)) +
        PRACTICE.confusionFactor * Math.min(PRACTICE.confusionCap, confusionByKana.get(card.kanaId) ?? 0),
    }));

  const picked: CardRecord[] = [];
  while (picked.length < size && pool.length > 0) {
    const total = pool.reduce((sum, x) => sum + x.weight, 0);
    let r = rng() * total;
    let i = 0;
    while (i < pool.length - 1 && (r -= pool[i]!.weight) >= 0) i++;
    picked.push(pool.splice(i, 1)[0]!.card);
  }
  return arrangeQueue(picked.map(cardItem));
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
 * Reorders a queue, keeping the preferred order as far as possible, so that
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

/** Again, or a learning step sooner than 10 minutes, sends the card back into this session. */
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

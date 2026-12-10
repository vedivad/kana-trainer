import { KANA_BY_ID } from '../data/kana.ts';
import { SETS, SETS_BY_ID } from '../data/sets.ts';
import type {
  CardRecord,
  ConfusionRecord,
  IntroducedRecord,
  KanaSet,
  Mode,
  ReviewLogRecord,
  Script,
  Settings,
} from '../types.ts';
import type { CardsByMode } from './cards.ts';
import { LEARN, PRACTICE, SESSION } from './config.ts';
import { personalConfusionWeights } from './distractors.ts';
import { isCharLearned } from './mastery.ts';
import { type Rng, randInt } from './rng.ts';
import { isDue, retrievability } from './scheduler.ts';
import { isSameLocalDay } from './time.ts';

export type SessionItem =
  | { kind: 'intro'; kanaId: string }
  /** `isNew`: created by an intro step earlier in this session; no CardRecord exists yet. */
  | { kind: 'card'; cardId: string; kanaId: string; mode: Mode; isNew: boolean };

const MC_MODES: ReadonlySet<Mode> = new Set<Mode>(['recognition', 'recall', 'listening']);

/** Live cards of an enabled mode, optionally only for one script. */
const live = (c: CardRecord, enabledModes: ReadonlySet<Mode> | undefined, script: Script | undefined) => {
  const kana = KANA_BY_ID.get(c.kanaId);
  return !c.deletedAt && !!kana && (enabledModes?.has(c.mode) ?? true) && (!script || kana.script === script);
};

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
  /** Only this script's cards (the active Home mode). Default: both. */
  script?: Script;
  now: Date;
  rng: Rng;
}

/**
 * A test (CLAUDE.md §5.5): every due card across all sets of the script,
 * lowest retrievability first (random tie-break), capped by the daily review
 * limit, spaced so the same character doesn't repeat back to back.
 */
export function buildTestSession({ cards, settings, reviewsDoneToday, enabledModes, script, now, rng }: TestInput): SessionItem[] {
  const cap = Math.max(0, settings.maxReviewsPerDay - reviewsDoneToday);
  const due = cards
    .filter((c) => live(c, enabledModes, script) && isDue(c.fsrs, now))
    .map((card) => ({ card, r: retrievability(card.fsrs, now), tie: rng() }))
    .sort((a, b) => a.r - b.r || a.tie - b.tie)
    .slice(0, cap)
    .map(({ card }) => cardItem(card));
  return arrangeQueue(due);
}

/** Due cards a test would contain right now (Home's count), respecting the daily cap. */
export function dueTestCount(input: Omit<TestInput, 'rng'>): number {
  const due = input.cards.filter((c) => live(c, input.enabledModes, input.script) && isDue(c.fsrs, input.now)).length;
  return Math.min(due, Math.max(0, input.settings.maxReviewsPerDay - input.reviewsDoneToday));
}

/** When the next card becomes due, or null if there are no cards. */
export function nextDueAt(cards: readonly CardRecord[], enabledModes?: ReadonlySet<Mode>, script?: Script): Date | null {
  let next: number | null = null;
  for (const c of cards) {
    if (!live(c, enabledModes, script)) continue;
    const t = new Date(c.fsrs.due).getTime();
    if (next === null || t < next) next = t;
  }
  return next === null ? null : new Date(next);
}

// ---- Learn: introduce one set ----

function firstIntroBySet(introduced: readonly IntroducedRecord[], taughtOnly = false): Map<string, number> {
  const firstIntro = new Map<string, number>();
  for (const r of introduced) {
    if (taughtOnly && r.placed) continue;
    const setId = KANA_BY_ID.get(r.kanaId)?.setId;
    if (!setId) continue;
    const at = new Date(r.at).getTime();
    firstIntro.set(setId, Math.min(at, firstIntro.get(setId) ?? Infinity));
  }
  return firstIntro;
}

const inScript = (setId: string, script: Script | undefined) => !script || SETS_BY_ID.get(setId)?.script === script;

/**
 * Sets started today (a set is started on the day its first character is
 * taught). Characters placed as already known aren't new material, so they
 * don't start a set.
 */
export function setsStartedToday(introduced: readonly IntroducedRecord[], now: Date, script?: Script): number {
  return [...firstIntroBySet(introduced, true)].filter(
    ([setId, at]) => inScript(setId, script) && isSameLocalDay(new Date(at).toISOString(), now),
  ).length;
}

/** Sets with some but not all characters introduced (e.g. after an abandoned session). */
export function partlyIntroducedSets(introduced: readonly IntroducedRecord[], script?: Script): KanaSet[] {
  const introducedIds = new Set(introduced.map((r) => r.kanaId));
  const started = firstIntroBySet(introduced);
  return SETS.filter((s) => started.has(s.id) && inScript(s.id, script) && s.kanaIds.some((id) => !introducedIds.has(id)));
}

/**
 * The set Learn teaches next in a script: a partly introduced set first (it
 * must be finished), otherwise the first set in course order with nothing
 * introduced yet, unlocked or not (locks are advice; see learnAdvice). Null
 * when every set of the script has been started.
 */
export function nextLearnSet(introduced: readonly IntroducedRecord[], script: Script): KanaSet | null {
  const partial = partlyIntroducedSets(introduced, script)[0];
  if (partial) return partial;
  const introducedIds = new Set(introduced.map((r) => r.kanaId));
  return SETS.find((s) => s.script === script && s.kanaIds.every((id) => !introducedIds.has(id))) ?? null;
}

export type LearnAdvice =
  /** Today's suggested pace is reached: these sets were already started today. */
  | { kind: 'learned-today'; setsToday: KanaSet[] }
  /** The previous set had recent misses (`slips` characters). */
  | { kind: 'shaky'; previousSet: KanaSet; slips: number };

export interface LearnAdviceInput {
  learnSet: KanaSet;
  introduced: readonly IntroducedRecord[];
  settings: Pick<Settings, 'newSetsPerDay'>;
  cardsByKana: ReadonlyMap<string, CardsByMode>;
  /** Graded answers; only the last LEARN.slipWindowDays matter. */
  reviewLogs: readonly Pick<ReviewLogRecord, 'cardId' | 'correct' | 'reviewedAt'>[];
  /** Wrong picks, including ungraded ones (practice); only the last LEARN.slipWindowDays matter. */
  confusions: readonly Pick<ConfusionRecord, 'targetKanaId' | 'at'>[];
  now: Date;
}

/**
 * At most one line of advice above the Learn button. Never a barrier.
 * - learned-today: the script's suggested pace (newSetsPerDay) is already
 *   reached today, so more sets make the next days' tests longer. A voiced
 *   row counts as a third of a set (LEARN.ruleSetsPerPaceSet).
 * - shaky: the previous set in course order isn't fully learned and some of
 *   its characters were missed in the last few days.
 * Null when finishing a partly introduced set or when nothing applies.
 */
export function learnAdvice({
  learnSet,
  introduced,
  settings,
  cardsByKana,
  reviewLogs,
  confusions,
  now,
}: LearnAdviceInput): LearnAdvice | null {
  if (firstIntroBySet(introduced).has(learnSet.id)) return null; // finishing a partly introduced set

  // The day's pace counts what was taught, not what a placement check found already known.
  const setsToday = [...firstIntroBySet(introduced, true)]
    .filter(([setId, at]) => inScript(setId, learnSet.script) && isSameLocalDay(new Date(at).toISOString(), now))
    .map(([setId]) => SETS_BY_ID.get(setId)!);
  // Voiced rows weigh less: LEARN.ruleSetsPerPaceSet of them make one set of the pace.
  const load = setsToday.reduce((sum, s) => sum + (s.kind === 'voiced' ? 1 : LEARN.ruleSetsPerPaceSet), 0);
  if (load >= settings.newSetsPerDay * LEARN.ruleSetsPerPaceSet) return { kind: 'learned-today', setsToday };

  const previousSet = SETS.find((s) => s.script === learnSet.script && s.order === learnSet.order - 1);
  if (!previousSet || previousSet.kanaIds.every((id) => isCharLearned(cardsByKana.get(id)))) return null;
  const since = now.getTime() - LEARN.slipWindowDays * 24 * 60 * 60 * 1000;
  const inPrevious = new Set(previousSet.kanaIds);
  const slipped = new Set<string>();
  for (const log of reviewLogs) {
    const kanaId = log.cardId.split(':')[0]!;
    if (!log.correct && inPrevious.has(kanaId) && new Date(log.reviewedAt).getTime() >= since) slipped.add(kanaId);
  }
  for (const c of confusions) {
    if (inPrevious.has(c.targetKanaId) && new Date(c.at).getTime() >= since) slipped.add(c.targetKanaId);
  }
  return slipped.size > 0 ? { kind: 'shaky', previousSet, slips: slipped.size } : null;
}

// ---- Practice: free training that doesn't touch the schedule ----

export interface PracticeInput {
  cards: readonly CardRecord[];
  confusions: readonly ConfusionRecord[];
  enabledModes?: ReadonlySet<Mode>;
  /** Only this script's cards (the active Home mode). Default: both. */
  script?: Script;
  now: Date;
  rng: Rng;
  size?: number;
}

/**
 * A practice session: up to PRACTICE.size cards in the enabled modes
 * (multiple choice if none are given), sampled without replacement with weight
 * base + weaknessFactor × (1 − retrievability) + confusionFactor × (personal
 * confusions of the character, capped), so weak and often-confused characters
 * come up most.
 */
export function buildPracticeSession({
  cards,
  confusions,
  enabledModes,
  script,
  now,
  rng,
  size = PRACTICE.size,
}: PracticeInput): SessionItem[] {
  const confusionByKana = new Map<string, number>();
  for (const [key, w] of personalConfusionWeights(confusions, now)) {
    for (const kanaId of key.split('|')) confusionByKana.set(kanaId, (confusionByKana.get(kanaId) ?? 0) + w);
  }
  const pool = cards
    .filter((c) => live(c, enabledModes, script) && (enabledModes !== undefined || MC_MODES.has(c.mode)))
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

/**
 * Only a wrong answer brings a card back in the same session, at most
 * SESSION.maxRequeuesPerCard times. Correct-but-slow answers (Hard) are left
 * to the schedule.
 */
export function shouldRequeue(correct: boolean, timesRequeued: number): boolean {
  return !correct && timesRequeued < SESSION.maxRequeuesPerCard;
}

/**
 * Re-inserts `item` (just answered at `currentIndex`) roughly 3–5 items
 * later, choosing a spot without the same character nearby when possible.
 * Returns a new queue, or null when no other item is left to put in between
 * (a card never comes twice in a row; it waits for the next session).
 */
export function requeue(
  queue: readonly SessionItem[],
  currentIndex: number,
  item: Extract<SessionItem, { kind: 'card' }>,
  rng: Rng,
): SessionItem[] | null {
  if (currentIndex + 1 >= queue.length) return null;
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

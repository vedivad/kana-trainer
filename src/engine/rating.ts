import { KANA } from '../data/kana.ts';
import type { Kana, Mode, Rating } from '../types.ts';
import { MC_FAST_THRESHOLD_MS, TYPED_TYPO_MIN_LENGTH } from './config.ts';
import { RATING } from './scheduler.ts';

export type McMode = Extract<Mode, 'recognition' | 'recall' | 'listening'>;

/** Multiple choice: wrong → Again; correct and fast → Good; correct and slow → Hard. Never Easy. */
export function rateMultipleChoice(mode: McMode, correct: boolean, responseMs: number): Rating {
  if (!correct) return RATING.Again;
  return responseMs <= MC_FAST_THRESHOLD_MS[mode] ? RATING.Good : RATING.Hard;
}

/** Typed answers are compared after lowercasing and trimming whitespace. */
export function normalizeTypedAnswer(answer: string): string {
  return answer.trim().toLowerCase();
}

export interface TypedResult {
  rating: Rating;
  correct: boolean;
  /** False when accepted with a one-character typo; the UI shows the correct spelling. */
  exact: boolean;
}

const KANA_ROMAJI = new Set(KANA.map((k) => k.romaji));

/**
 * Typed: exact → Good; a typo → Hard (counted correct); otherwise Again.
 * A typo is Levenshtein distance 1 from an expected answer of at least
 * TYPED_TYPO_MIN_LENGTH letters, where the answer is not itself the romaji of
 * a kana (that is a confusion, e.g. "ki" for か, not a typo).
 */
export function rateTyped(answer: string, expected: string): TypedResult {
  const normalized = normalizeTypedAnswer(answer);
  const distance = levenshtein(normalized, expected);
  if (distance === 0) return { rating: RATING.Good, correct: true, exact: true };
  const isTypo = distance === 1 && expected.length >= TYPED_TYPO_MIN_LENGTH && !KANA_ROMAJI.has(normalized);
  if (isTypo) return { rating: RATING.Hard, correct: true, exact: false };
  return { rating: RATING.Again, correct: false, exact: false };
}

export interface WritingOutcome {
  /** Strokes that needed at least one redraw. */
  corrections: number;
  usedShowMe: boolean;
}

/**
 * For a wrong typed answer: the kana (same script, not the target) whose
 * romaji was typed, if any, so it can be logged as a confusion (e.g. "ki" for か).
 */
export function typedConfusion(answer: string, target: Kana): string | undefined {
  const typed = normalizeTypedAnswer(answer);
  return KANA.find((k) => k.script === target.script && k.id !== target.id && k.romaji === typed && k.romaji !== target.romaji)?.id;
}

/** Writing: all strokes right first try → Good; 1–2 corrections → Hard; 3+ or "show me" → Again. */
export function rateWriting({ corrections, usedShowMe }: WritingOutcome): Rating {
  if (usedShowMe || corrections >= 3) return RATING.Again;
  return corrections === 0 ? RATING.Good : RATING.Hard;
}

export function levenshtein(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = prev[j]!;
      prev[j] = Math.min(up + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = up;
    }
  }
  return prev[b.length]!;
}

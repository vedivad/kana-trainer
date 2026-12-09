// Answers built from pieces (a time, a number): working out which piece of a
// typed answer went wrong. Shared by the generated drills.

export function squash(romaji: string): string {
  return romaji.replace(/ /g, '');
}

/** A typed romaji answer lowercased, single-spaced and without punctuation (a phone's curly apostrophe made straight). */
export function normalizeRomajiAnswer(answer: string): string {
  return answer
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[.,!?。、！？]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface PieceResult<P> {
  piece: P;
  ok: boolean;
  /** What was typed in its place ('' when that can't be told, or nothing was). */
  typed: string;
}

/**
 * Which pieces the (normalized, single-spaced) answer got right: word by word
 * when the spacing fits, else from both ends inwards.
 */
export function diagnosePieces<P extends { romaji: string }>(answer: string, pieces: readonly P[]): PieceResult<P>[] {
  const tokens = answer === '' ? [] : answer.split(' ');
  if (tokens.length === pieces.length) {
    return pieces.map((p, i) => ({ piece: p, ok: tokens[i] === p.romaji, typed: tokens[i]! }));
  }
  const typed = squash(answer);
  const results = pieces.map((p): PieceResult<P> => ({ piece: p, ok: false, typed: '' }));
  let start = 0;
  let first = 0;
  while (first < results.length && typed.startsWith(results[first]!.piece.romaji, start)) {
    results[first]!.ok = true;
    start += results[first]!.piece.romaji.length;
    first++;
  }
  let end = typed.length;
  let last = results.length - 1;
  while (last >= first && typed.slice(start, end).endsWith(results[last]!.piece.romaji)) {
    results[last]!.ok = true;
    end -= results[last]!.piece.romaji.length;
    last--;
  }
  const rest = typed.slice(start, end);
  // Everything matched, yet something extra was typed: blame the piece next to it.
  if (first > last) {
    const blamed = results[Math.min(first, results.length - 1)]!;
    blamed.ok = false;
    blamed.typed = rest;
  } else {
    results[first]!.typed = rest;
  }
  return results;
}

/**
 * A round drawn by weight without repeats until everything is used up (some
 * pools are smaller than a round), and never the same item twice in a row.
 */
export function pickWeightedRound<T>(all: readonly { item: T; weight: number }[], size: number, rng: () => number, keyOf: (item: T) => string): T[] {
  const round: T[] = [];
  let pool = [...all];
  while (round.length < size) {
    if (pool.length === 0) {
      const last = round.length > 0 ? keyOf(round[round.length - 1]!) : null;
      pool = all.filter((x) => keyOf(x.item) !== last);
      if (pool.length === 0) break;
    }
    const total = pool.reduce((sum, x) => sum + x.weight, 0);
    let r = rng() * total;
    let i = 0;
    while (i < pool.length - 1 && (r -= pool[i]!.weight) >= 0) i++;
    round.push(pool.splice(i, 1)[0]!.item);
  }
  return round;
}

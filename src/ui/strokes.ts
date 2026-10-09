import { useEffect, useState } from 'react';
import type { KanaStrokes } from '../types.ts';

// Stroke data is built from KanjiVG (scripts/build-strokes.ts) and precached
// for offline use; it's fetched on demand and kept in memory.
const cache = new Map<string, Promise<KanaStrokes>>();

export function loadStrokes(kanaId: string): Promise<KanaStrokes> {
  let pending = cache.get(kanaId);
  if (!pending) {
    pending = fetch(`${import.meta.env.BASE_URL}strokes/${kanaId}.json`).then((res) => {
      if (!res.ok) throw new Error(`No stroke data for ${kanaId}`);
      return res.json() as Promise<KanaStrokes>;
    });
    pending.catch(() => cache.delete(kanaId));
    cache.set(kanaId, pending);
  }
  return pending;
}

/** The kana's stroke data once loaded (null until then, or if it's missing). */
export function useStrokes(kanaId: string): KanaStrokes | null {
  const [data, setData] = useState<{ id: string; strokes: KanaStrokes } | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadStrokes(kanaId).then(
      (strokes) => !cancelled && setData({ id: kanaId, strokes }),
      (e: unknown) => console.error(e),
    );
    return () => {
      cancelled = true;
    };
  }, [kanaId]);
  return data?.id === kanaId ? data.strokes : null;
}

export const STROKE_BOX = 109;

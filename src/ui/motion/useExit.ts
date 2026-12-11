import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';

/** If an exit never reports its end, the element is removed after this long anyway. */
const FAILSAFE_MS = 600;

/** Resolves once every animation running under `root` has finished; at once when there is none. */
async function animationsDone(root: HTMLElement | null): Promise<void> {
  // Asking for the animations applies pending style changes first, so an exit
  // that was just switched on is already among them.
  const animations = root?.getAnimations?.({ subtree: true }) ?? [];
  if (animations.length === 0) return;
  await Promise.race([
    Promise.allSettled(animations.map((a) => a.finished)),
    new Promise((resolve) => setTimeout(resolve, FAILSAFE_MS)),
  ]);
}

/**
 * Lets something play its exit before it is taken away.
 *
 * Put `ref` and `data-closing={closing || undefined}` on the element whose
 * motion classes know how to leave (motion.css, "Overlays"), and call `close`
 * where it used to be removed directly. `onExited` runs once the exit has
 * finished: at once where nothing animates.
 */
export function useExit<T extends HTMLElement = HTMLDivElement>(
  onExited: () => void,
): { ref: RefObject<T | null>; closing: boolean; close: () => void } {
  const ref = useRef<T>(null);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (!closing) return;
    let cancelled = false;
    void animationsDone(ref.current).then(() => {
      if (!cancelled) onExited();
    });
    return () => {
      cancelled = true;
    };
  }, [closing, onExited]);

  const close = useCallback(() => setClosing(true), []);
  return { ref, closing, close };
}

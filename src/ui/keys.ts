import { useEffect, useRef } from 'react';

/** Focus is in a field that is still taking input (an answered, read-only field isn't). */
export function isEditing(target: HTMLElement | null): boolean {
  const field = target?.closest('input, textarea, select');
  return !!field && !(field instanceof HTMLInputElement && field.readOnly);
}

/**
 * Keys of a step: digits, Enter and R, unless a button has the focus for Enter.
 * A handler that acts on Enter can cancel it (`event.preventDefault()`): a
 * button its change brings up then doesn't take the same press as a click, and
 * no other step handler acts on it.
 */
export function useStepKeys(onKey: (key: string, event: KeyboardEvent) => void) {
  const handler = useRef(onKey);
  useEffect(() => {
    handler.current = onKey;
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      // A key another step handler has already acted on (and cancelled) isn't acted on twice.
      if (e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (isEditing(target)) return;
      if (e.key === 'Enter' && target?.closest('button, a')) return;
      handler.current(e.key.length === 1 ? e.key.toLowerCase() : e.key, e);
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);
}

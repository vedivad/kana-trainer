import { useEffect, useRef } from 'react';

/** Focus is in a field that is still taking input (an answered, read-only field isn't). */
export function isEditing(target: HTMLElement | null): boolean {
  const field = target?.closest('input, textarea, select');
  return !!field && !(field instanceof HTMLInputElement && field.readOnly);
}

/** Keys of a step: digits, Enter and R, unless a button has the focus for Enter. */
export function useStepKeys(onKey: (key: string) => void) {
  const handler = useRef(onKey);
  useEffect(() => {
    handler.current = onKey;
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (isEditing(target)) return;
      if (e.key === 'Enter' && target?.closest('button, a')) return;
      handler.current(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);
}

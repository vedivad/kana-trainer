import { type ReactNode, useEffect, useRef } from 'react';
import { useExit } from '../motion/useExit.ts';

/**
 * A panel sliding up from the bottom (centred on wide screens, where it rises
 * in); Escape, the backdrop or × closes it, after it has slid away. A parent
 * that simply stops rendering it removes it at once.
 */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const { ref, closing, close } = useExit(onClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);
  useEffect(() => panel.current?.focus(), []);
  return (
    <div
      ref={ref}
      data-closing={closing || undefined}
      className="fixed inset-0 z-20 flex items-end justify-center sm:items-center"
      role="presentation"
    >
      <button type="button" aria-label="Close" onClick={close} className="motion-fade absolute inset-0 bg-stone-950/60" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="motion-slide-up sm:motion-rise relative flex max-h-[85dvh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-t-3xl bg-stone-50 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl focus:outline-none sm:rounded-3xl dark:bg-stone-900"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="-mr-2 flex size-10 items-center justify-center rounded-full text-xl text-stone-500 hover:bg-stone-200/60 dark:text-stone-400 dark:hover:bg-stone-800"
          >
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

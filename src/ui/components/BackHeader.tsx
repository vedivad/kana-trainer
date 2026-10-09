import { navigate } from '../router.ts';

/** A screen header with a back button (to `to`, Home by default). */
export function BackHeader({ title, to = '#/' }: { title: string; to?: string }) {
  return (
    <header className="flex items-center gap-3">
      <button
        type="button"
        onClick={() => navigate(to)}
        aria-label="Back"
        className="-ml-2 flex size-11 items-center justify-center rounded-full text-2xl text-stone-500 hover:bg-stone-200/60 dark:text-stone-400 dark:hover:bg-stone-800"
      >
        ←
      </button>
      <h1 className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">{title}</h1>
    </header>
  );
}

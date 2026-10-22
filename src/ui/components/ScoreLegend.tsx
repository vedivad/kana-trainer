import type { CSSProperties } from 'react';
import { shade, shadeDark } from '../scoreTint.ts';

/** The tint scale, from not learned via just started to solid. */
export function ScoreLegend() {
  return (
    <div className="flex items-center gap-3 text-xs text-stone-500 dark:text-stone-400">
      <span className="flex items-center gap-1.5">
        <span className="inline-block size-3 rounded bg-stone-100 ring-1 ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700" />
        Not learned
      </span>
      <span className="flex items-center gap-1.5">
        Just started
        <span
          aria-hidden
          className="inline-block h-3 w-24 rounded bg-[linear-gradient(to_right,color-mix(in_oklab,var(--color-emerald-600)_var(--from),transparent),var(--color-emerald-600))] dark:bg-[linear-gradient(to_right,color-mix(in_oklab,var(--color-emerald-500)_var(--from-dark),transparent),var(--color-emerald-500))]"
          style={{ '--from': `${shade(0)}%`, '--from-dark': `${shadeDark(0)}%` } as CSSProperties}
        />
        Solid
      </span>
    </div>
  );
}

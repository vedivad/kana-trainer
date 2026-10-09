import type { ReactNode } from 'react';

/** An on/off switch with a label and an optional description. */
export function Switch({
  label,
  description,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  description?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 py-1 text-left disabled:cursor-not-allowed"
    >
      <span className="flex flex-col">
        <span className={`font-medium ${disabled ? 'text-stone-400 dark:text-stone-500' : ''}`}>{label}</span>
        {description && <span className="text-sm text-stone-500 dark:text-stone-400">{description}</span>}
      </span>
      <span
        aria-hidden
        className={`relative inline-flex h-7 w-12 shrink-0 rounded-full transition-colors ${
          checked ? 'bg-accent-600' : 'bg-stone-300 dark:bg-stone-600'
        } ${disabled ? 'opacity-50' : ''}`}
      >
        <span className={`absolute top-1 size-5 rounded-full bg-white shadow transition-[left] ${checked ? 'left-6' : 'left-1'}`} />
      </span>
    </button>
  );
}

/** One choice out of a few, as a segmented control. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-xl bg-stone-200/70 p-1 dark:bg-stone-800">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={`min-h-10 flex-1 rounded-lg px-3 text-sm font-medium transition-colors ${
            o.value === value
              ? 'bg-white text-stone-900 shadow-sm dark:bg-stone-600 dark:text-white'
              : 'text-stone-600 hover:text-stone-900 dark:text-stone-300 dark:hover:text-white'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A number with − and + buttons. */
export function Stepper({
  label,
  description,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  description?: ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  const button =
    'flex size-10 items-center justify-center rounded-lg text-xl ring-1 ring-stone-300 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40 dark:ring-stone-600 dark:hover:bg-stone-700';
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="flex flex-col">
        <span className="font-medium">{label}</span>
        {description && <span className="text-sm text-stone-500 dark:text-stone-400">{description}</span>}
      </span>
      <span className="flex items-center gap-2" role="group" aria-label={label}>
        <button type="button" aria-label={`Fewer: ${label}`} className={button} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
          −
        </button>
        <span className="w-12 text-center text-lg font-semibold tabular-nums" aria-live="polite">
          {value}
        </span>
        <button type="button" aria-label={`More: ${label}`} className={button} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
          +
        </button>
      </span>
    </div>
  );
}

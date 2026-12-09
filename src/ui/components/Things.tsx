import { type Count, type CounterId, formatCount } from '../../engine/counters.ts';

/** One simple line drawing per counter's thing, on a 24 × 24 grid. */
const PATHS: Record<CounterId, string> = {
  // chair
  tsu: 'M7 3v18 M7 13h10v8 M7 7h0',
  // person
  nin: 'M12 3a3 3 0 1 0 0 6a3 3 0 0 0 0-6z M5 21v-2a7 7 0 0 1 14 0v2',
  // sheet of paper
  mai: 'M7 3h7l4 4v14H7z M14 3v4h4 M10 12h5 M10 16h5',
  // car
  dai: 'M3 16v-3l2.5-5h10l3 5H21v3h-2 M9 16h6 M5 16H3 M7 14a2 2 0 1 0 0 4a2 2 0 0 0 0-4z M17 14a2 2 0 1 0 0 4a2 2 0 0 0 0-4z',
  // egg
  ko: 'M12 3c3.5 0 6.5 6 6.5 10.5a6.5 6.5 0 0 1-13 0C5.5 9 8.5 3 12 3z',
  // book
  satsu: 'M5 5a2 2 0 0 1 2-2h12v18H7a2 2 0 0 1-2-2z M5 19a2 2 0 0 1 2-2h12 M9 8h6',
  // bottle
  hon: 'M10 2h4v4l2 3v11a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V9l2-3z M8 13h8',
  // cup
  hai: 'M5 6h11v8a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z M16 8h2a2.5 2.5 0 0 1 0 5h-2',
  // cat
  hiki: 'M5 4l3 4h8l3-4v9a7 7 0 0 1-14 0z M9.5 12v.5 M14.5 12v.5 M11 15.5l1 1l1-1',
};

export function ThingIcon({ counter, className = 'size-8' }: { counter: CounterId; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[counter]} />
    </svg>
  );
}

/** A count as a picture: that many of the counter's thing, at most five to a row. */
export function Things({ count, size = 'large' }: { count: Count; size?: 'large' | 'small' }) {
  const icon = size === 'large' ? 'size-11' : 'size-6';
  return (
    <div role="img" aria-label={formatCount(count)} className={`grid grid-cols-5 justify-items-center text-accent-700 dark:text-accent-300 ${size === 'large' ? 'gap-2' : 'gap-0.5'}`}>
      {Array.from({ length: count.n }, (_, i) => (
        <ThingIcon key={i} counter={count.counter} className={icon} />
      ))}
    </div>
  );
}

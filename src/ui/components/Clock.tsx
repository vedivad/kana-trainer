import type { ClockTime } from '../../engine/clock.ts';

const NUMERALS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

function point(angleDeg: number, radius: number): { x: number; y: number } {
  const a = ((angleDeg - 90) * Math.PI) / 180;
  return { x: 50 + radius * Math.cos(a), y: 50 + radius * Math.sin(a) };
}

/**
 * An analog clock face showing `time`. Large: all twelve numerals and minute
 * marks, for reading a time off it. Small (answer options): four numerals.
 */
export function Clock({ time, size = 'large', className = '' }: { time: ClockTime; size?: 'large' | 'small'; className?: string }) {
  const large = size === 'large';
  const hour = point((time.hour % 12) * 30 + time.minute * 0.5, 23);
  const minute = point(time.minute * 6, 35);
  return (
    <svg viewBox="0 0 100 100" className={className} role="img" aria-label="A clock">
      <circle cx="50" cy="50" r="47" className="fill-white stroke-stone-300 dark:fill-stone-800 dark:stroke-stone-600" strokeWidth={large ? 1.5 : 2.5} />
      {Array.from({ length: large ? 60 : 12 }, (_, i) => {
        const step = large ? 6 : 30;
        const major = (i * step) % 30 === 0;
        const a = point(i * step, 44);
        const b = point(i * step, major ? 40.5 : 42.5);
        return (
          <line
            key={i}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            className={major ? 'stroke-stone-500 dark:stroke-stone-400' : 'stroke-stone-300 dark:stroke-stone-600'}
            strokeWidth={major ? (large ? 1.2 : 2) : 0.6}
            strokeLinecap="round"
          />
        );
      })}
      {NUMERALS.map((n, i) => {
        if (!large && n % 3 !== 0) return null;
        const p = point(i * 30, large ? 34 : 31);
        return (
          <text
            key={n}
            x={p.x}
            y={p.y}
            textAnchor="middle"
            dominantBaseline="central"
            className="fill-stone-500 font-sans dark:fill-stone-400"
            fontSize={large ? 7 : 11}
          >
            {n}
          </text>
        );
      })}
      <line x1="50" y1="50" x2={minute.x} y2={minute.y} className="stroke-stone-800 dark:stroke-stone-100" strokeWidth={large ? 2 : 3} strokeLinecap="round" />
      <line x1="50" y1="50" x2={hour.x} y2={hour.y} className="stroke-accent-600 dark:stroke-accent-400" strokeWidth={large ? 3.5 : 5} strokeLinecap="round" />
      <circle cx="50" cy="50" r={large ? 2.2 : 3.2} className="fill-stone-800 dark:fill-stone-100" />
    </svg>
  );
}

import { type ReactNode, useState } from 'react';
import { STROKE_BOX, useStrokes } from '../strokes.ts';

/** Animation pace: a short stroke still takes a moment, a long one a bit more. */
const strokeMs = (length: number) => 250 + length * 7;
const GAP_MS = 200;

/** Strokes before `from` are drawn; `from` up to `to` animate in turn; the rest aren't drawn. */
interface Run {
  from: number;
  to: number;
  key: number;
}

/**
 * Stroke order for a kana (§9.2): strokes draw themselves in order over a faint
 * outline of the whole character, with replay and step-by-step controls.
 * Combos show their glyphs side by side (き then small ゃ). Pure CSS timing:
 * each stroke's animation is delayed until the previous one has finished.
 */
export function StrokeOrder({
  kanaId,
  className = 'w-32',
  autoplay = true,
  controls = true,
}: {
  kanaId: string;
  className?: string;
  autoplay?: boolean;
  controls?: boolean;
}) {
  const data = useStrokes(kanaId);
  const strokes = data ? data.glyphs.flatMap((g, gi) => g.strokes.map((s) => ({ ...s, glyph: gi }))) : [];
  const total = strokes.length;
  const [run, setRun] = useState<Run>(() =>
    autoplay ? { from: 0, to: Infinity, key: 0 } : { from: Infinity, to: Infinity, key: 0 },
  );
  const to = Math.min(run.to, total);

  const delays: number[] = [];
  let at = 0;
  for (let i = 0; i < total; i++) {
    delays.push(at);
    if (i >= run.from) at += strokeMs(strokes[i]!.length) + GAP_MS;
  }

  const replay = () => setRun((r) => ({ from: 0, to: Infinity, key: r.key + 1 }));
  const step = () =>
    setRun((r) => {
      const shown = Math.min(r.to, total);
      return shown >= total ? { from: 0, to: 1, key: r.key + 1 } : { from: shown, to: shown + 1, key: r.key + 1 };
    });

  const glyphCount = data?.glyphs.length ?? 1;
  const pathProps = { fill: 'none', strokeWidth: 5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <div className="flex flex-col items-center gap-2">
      <svg
        viewBox={`0 0 ${STROKE_BOX * glyphCount} ${STROKE_BOX}`}
        className={`${className} rounded-2xl bg-white text-stone-900 ring-1 ring-stone-200 dark:bg-stone-800 dark:text-stone-100 dark:ring-stone-700`}
        style={{ aspectRatio: `${glyphCount} / 1` }}
        role="img"
        aria-label={`Stroke order, ${total} strokes`}
      >
        {/* Guide lines like practice paper. */}
        {Array.from({ length: glyphCount }, (_, g) => (
          <g key={g} className="stroke-stone-200 dark:stroke-stone-700" strokeWidth={0.6} strokeDasharray="2 2">
            <line x1={(g + 0.5) * STROKE_BOX} y1={4} x2={(g + 0.5) * STROKE_BOX} y2={STROKE_BOX - 4} />
            <line x1={g * STROKE_BOX + 4} y1={STROKE_BOX / 2} x2={(g + 1) * STROKE_BOX - 4} y2={STROKE_BOX / 2} />
          </g>
        ))}
        {/* The whole character, faint. */}
        {strokes.map((s, i) => (
          <path key={i} d={s.d} transform={`translate(${s.glyph * STROKE_BOX} 0)`} {...pathProps} className="stroke-stone-200 dark:stroke-stone-700" />
        ))}
        {strokes.map((s, i) => {
          if (i >= to) return null;
          const transform = `translate(${s.glyph * STROKE_BOX} 0)`;
          if (i < run.from) return <path key={`d${i}`} d={s.d} transform={transform} {...pathProps} stroke="currentColor" />;
          const ms = strokeMs(s.length);
          return (
            <path
              key={`a${i}-${run.key}`}
              d={s.d}
              transform={transform}
              {...pathProps}
              pathLength={1}
              strokeDasharray="1 1"
              className="stroke-anim stroke-accent-600 dark:stroke-accent-400"
              style={{
                animation: `stroke-draw ${ms}ms ease-in-out ${delays[i]}ms both, stroke-settle 1ms linear ${delays[i]! + ms + GAP_MS / 2}ms both`,
              }}
            />
          );
        })}
      </svg>
      {controls && (
        <div className="flex items-center gap-2 text-sm">
          <ControlButton onClick={replay} disabled={!data}>
            Replay
          </ControlButton>
          <ControlButton onClick={step} disabled={!data}>
            Step
          </ControlButton>
          <span className="whitespace-nowrap text-stone-500 dark:text-stone-400">
            {total} {total === 1 ? 'stroke' : 'strokes'}
          </span>
        </div>
      )}
    </div>
  );
}

function ControlButton({ onClick, disabled, children }: { onClick: () => void; disabled: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      // A click shouldn't take focus, so Enter keeps going to Continue.
      onMouseDown={(e) => e.preventDefault()}
      disabled={disabled}
      className="min-h-9 rounded-lg px-3 text-accent-700 ring-1 ring-accent-400/60 hover:bg-accent-100 disabled:opacity-50 dark:text-accent-400 dark:hover:bg-accent-900/40"
    >
      {children}
    </button>
  );
}

import { type PointerEvent, type ReactNode, useRef, useState } from 'react';
import type { Point } from '../../engine/geometry.ts';
import type { WritingOutcome } from '../../engine/rating.ts';
import {
  type DrawnStroke,
  IDENTITY_FIT,
  type StrokeMistake,
  type WritingFit,
  applyFit,
  containFit,
  gradeStrokeInContext,
  selfFit,
} from '../../engine/strokeGrader.ts';
import type { Glyph } from '../../types.ts';
import { STROKE_BOX } from '../strokes.ts';

const MISTAKE_TEXT: Record<StrokeMistake, string> = {
  reversed: 'Other way round. Follow the hint.',
  start: 'Start at the dot.',
  direction: 'Not quite. Follow the hint.',
  shape: 'Not quite. Follow the hint.',
  size: 'Not quite. Follow the hint.',
  tooShort: 'A little longer. Follow the hint.',
  place: 'That one goes elsewhere. Follow the hint.',
};

/** Pointer moves closer than this (box units) are skipped. */
const MIN_STEP = 0.004;
const strokeMs = (length: number) => 250 + length * 7;

interface Hint {
  stroke: number;
  key: number;
  text: string;
}

/**
 * Draw a character stroke by stroke (§9.3). Each stroke is graded when the
 * pointer lifts; an accepted stroke snaps to its clean form, a mistake flashes
 * the expected stroke and marks its start, and the stroke is drawn again.
 * `trace` shows a faint outline (free practice); `showMe` draws the rest.
 */
export function WritingPad({
  glyph,
  trace = false,
  showMe = false,
  onComplete,
  className = 'w-full max-w-80',
  children,
}: {
  glyph: Glyph;
  trace?: boolean;
  /** Draw the remaining strokes for the learner (and stop accepting input). */
  showMe?: boolean;
  onComplete: (outcome: WritingOutcome) => void;
  className?: string;
  /** Rendered under the pad, e.g. buttons. */
  children?: ReactNode;
}) {
  const total = glyph.strokes.length;
  const [done, setDone] = useState(0);
  // The stroke being drawn lives in a ref: pointer events can arrive faster than
  // React re-renders, and every point must be kept. `drawing` mirrors it for rendering.
  const live = useRef<Point[] | null>(null);
  const [drawing, setDrawing] = useState<Point[] | null>(null);
  const [hint, setHint] = useState<Hint | null>(null);
  const corrected = useRef(new Set<number>());
  /** Accepted strokes as drawn, and where/how big the learner is writing (hints and snapped strokes follow it). */
  const accepted = useRef<DrawnStroke[]>([]);
  const [fit, setFit] = useState<WritingFit>(IDENTITY_FIT);
  /** Where each accepted stroke was drawn: it stays there, in its clean form, and never moves. */
  const [placed, setPlaced] = useState<WritingFit[]>([]);
  const finished = done >= total || showMe;
  const svgRef = useRef<SVGSVGElement>(null);

  const toBox = (e: PointerEvent): Point => {
    const rect = svgRef.current!.getBoundingClientRect();
    return [(e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height];
  };

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (finished || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    live.current = [toBox(e)];
    setDrawing(live.current);
  };

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const points = live.current;
    if (!points) return;
    // Coalesced events carry the points the browser merged into this one.
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    for (const ev of events.length > 0 ? events : [e.nativeEvent]) {
      const rect = svgRef.current!.getBoundingClientRect();
      const p: Point = [(ev.clientX - rect.left) / rect.width, (ev.clientY - rect.top) / rect.height];
      const last = points[points.length - 1]!;
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= MIN_STEP) points.push(p);
    }
    setDrawing([...points]);
  };

  const onPointerUp = (e: PointerEvent<SVGSVGElement>) => {
    const points = live.current;
    if (!points) return;
    points.push(toBox(e));
    live.current = null;
    setDrawing(null);
    const expected = glyph.strokes[done];
    if (!expected) return;
    const graded = gradeStrokeInContext(points, expected.points, accepted.current);
    const result = graded.result;
    setFit(containFit(graded.fit, glyph.strokes.map((s) => s.points)));
    if (result.ok) {
      accepted.current = [...accepted.current, { drawn: points, expected: expected.points }];
      setPlaced((p) => [...p, selfFit(points, expected.points)]);
      setHint(null);
      const next = done + 1;
      setDone(next);
      if (next >= total) onComplete({ corrections: corrected.current.size, usedShowMe: false });
    } else {
      corrected.current.add(done);
      setHint((h) => ({ stroke: done, key: (h?.key ?? 0) + 1, text: MISTAKE_TEXT[result.mistake] }));
    }
  };

  const pathProps = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  // Reference strokes drawn at the learner's size and place (stroke width kept constant).
  const fitTransform = `translate(${fit.offset[0] * STROKE_BOX} ${fit.offset[1] * STROKE_BOX}) scale(${fit.scale})`;
  const fitted = { transform: fitTransform, strokeWidth: 5 / fit.scale };
  const start = (stroke: { points: [number, number][] }) => applyFit(fit, stroke.points[0]!);
  const next = glyph.strokes[done];
  // "Show me": the remaining strokes draw themselves one after another.
  let delay = 0;
  return (
    <div className="flex w-full flex-col items-center gap-3">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${STROKE_BOX} ${STROKE_BOX}`}
        className={`${className} aspect-square touch-none select-none rounded-3xl bg-white text-stone-900 ring-1 ring-stone-300 dark:bg-stone-800 dark:text-stone-100 dark:ring-stone-600 ${finished ? '' : 'cursor-crosshair'}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          live.current = null;
          setDrawing(null);
        }}
        role="img"
        aria-label={`Drawing area, stroke ${Math.min(done + 1, total)} of ${total}`}
      >
        <g className="stroke-stone-200 dark:stroke-stone-700" strokeWidth={0.6} strokeDasharray="2 2">
          <line x1={STROKE_BOX / 2} y1={4} x2={STROKE_BOX / 2} y2={STROKE_BOX - 4} />
          <line x1={4} y1={STROKE_BOX / 2} x2={STROKE_BOX - 4} y2={STROKE_BOX / 2} />
        </g>
        {trace &&
          glyph.strokes.map((s, i) => (
            <path key={`t${i}`} d={s.d} {...pathProps} strokeWidth={5} className="stroke-stone-200 dark:stroke-stone-700" />
          ))}
        {glyph.strokes.slice(0, done).map((s, i) => {
          const own = placed[i] ?? fit;
          return (
            <path
              key={`d${i}`}
              d={s.d}
              {...pathProps}
              transform={`translate(${own.offset[0] * STROKE_BOX} ${own.offset[1] * STROKE_BOX}) scale(${own.scale})`}
              strokeWidth={5 / own.scale}
              stroke="currentColor"
            />
          );
        })}
        {showMe &&
          glyph.strokes.slice(done).map((s, i) => {
            const ms = strokeMs(s.length);
            const at = delay;
            delay += ms + 200;
            return (
              <path
                key={`s${i}`}
                d={s.d}
                {...pathProps}
                {...fitted}
                pathLength={1}
                strokeDasharray="1 1"
                className="stroke-anim stroke-accent-600 dark:stroke-accent-400"
                style={{ animation: `stroke-draw ${ms}ms ease-in-out ${at}ms both, stroke-settle 1ms linear ${at + ms + 100}ms both` }}
              />
            );
          })}
        {!finished && hint?.stroke === done && next && (
          <>
            <path
              key={`h${hint.key}`}
              d={next.d}
              {...pathProps}
              {...fitted}
              pathLength={1}
              strokeDasharray="1 1"
              className="stroke-anim stroke-accent-400/70 dark:stroke-accent-500/70"
              style={{ animation: `stroke-draw ${strokeMs(next.length)}ms ease-in-out both` }}
            />
            <circle
              cx={start(next)[0] * STROKE_BOX}
              cy={start(next)[1] * STROKE_BOX}
              r={3.5}
              className="fill-accent-600 dark:fill-accent-400"
            />
          </>
        )}
        {drawing && drawing.length > 1 && (
          <polyline
            points={drawing.map(([x, y]) => `${x * STROKE_BOX},${y * STROKE_BOX}`).join(' ')}
            {...pathProps}
            strokeWidth={5}
            className="stroke-accent-600 dark:stroke-accent-400"
          />
        )}
      </svg>
      <p className="min-h-6 text-sm text-stone-600 dark:text-stone-300" aria-live="polite">
        {!finished && hint?.stroke === done ? hint.text : !finished ? `Stroke ${done + 1} of ${total}` : ''}
      </p>
      {children}
    </div>
  );
}

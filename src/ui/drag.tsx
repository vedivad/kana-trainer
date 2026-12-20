// Dragging with pointer events, so it works the same with a mouse, a finger
// or a pen (HTML drag and drop doesn't work on touch screens). Press a source,
// move a little, and a copy of it follows the pointer; letting go calls
// `onDrop` with what is under the pointer and where it is. A press that doesn't move stays an
// ordinary click, and the click a drag would end in is swallowed.
import { type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/** How far (px) the pointer moves before a press becomes a drag. */
const THRESHOLD = 6;

export interface DragState<T> {
  payload: T;
  x: number;
  y: number;
  /** The element under the pointer (the copy that follows it doesn't count). */
  over: Element | null;
}

interface Pressed<T> {
  payload: T;
  label: string;
  x: number;
  y: number;
  pointerId: number;
}

/** Swallows the next click (the one a drag ends in), if it comes at once. */
function swallowNextClick() {
  const swallow = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
}

type DragHandler<T> = (payload: T, over: Element | null, point: { x: number; y: number }) => void;

/** `onMove` is told where the pointer is while dragging (to show where a drop would land), `onDrop` where it was let go. */
export function useDrag<T>(onDrop: DragHandler<T>, onMove?: DragHandler<T>) {
  const [drag, setDrag] = useState<(DragState<T> & { label: string }) | null>(null);
  const pressed = useRef<Pressed<T> | null>(null);
  const dragging = useRef(false);
  const dropRef = useRef(onDrop);
  const moveRef = useRef(onMove);
  useEffect(() => {
    dropRef.current = onDrop;
    moveRef.current = onMove;
  });

  useEffect(() => {
    const under = (x: number, y: number) => document.elementFromPoint(x, y);
    const move = (e: PointerEvent) => {
      const p = pressed.current;
      if (!p || e.pointerId !== p.pointerId) return;
      if (!dragging.current && Math.hypot(e.clientX - p.x, e.clientY - p.y) < THRESHOLD) return;
      dragging.current = true;
      const over = under(e.clientX, e.clientY);
      setDrag({ payload: p.payload, label: p.label, x: e.clientX, y: e.clientY, over });
      moveRef.current?.(p.payload, over, { x: e.clientX, y: e.clientY });
    };
    const up = (e: PointerEvent) => {
      const p = pressed.current;
      if (!p || e.pointerId !== p.pointerId) return;
      pressed.current = null;
      if (!dragging.current) return;
      dragging.current = false;
      setDrag(null);
      swallowNextClick();
      dropRef.current(p.payload, under(e.clientX, e.clientY), { x: e.clientX, y: e.clientY });
    };
    const cancel = (e: PointerEvent) => {
      if (pressed.current?.pointerId !== e.pointerId) return;
      pressed.current = null;
      dragging.current = false;
      setDrag(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
  }, []);

  /** Props for an element that can be dragged (`label`: what the copy under the pointer shows, else its text); `touch-action: none` keeps a finger on it from scrolling the page. */
  const source = (payload: T, label?: string) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      pressed.current = { payload, label: label ?? e.currentTarget.textContent ?? '', x: e.clientX, y: e.clientY, pointerId: e.pointerId };
      // A touch is captured by the element it starts on; released, elementFromPoint and the page's own hover see where it is.
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    },
    // Clicked, it doesn't take the focus, so Enter still goes to the step (Check) and not to the last tile tapped.
    onMouseDown: (e: ReactMouseEvent<HTMLElement>) => e.preventDefault(),
    style: { touchAction: 'none' as const },
  });

  /** The copy that follows the pointer while dragging. */
  const ghost: ReactNode = drag
    ? createPortal(
        <div
          aria-hidden
          className="pointer-events-none fixed z-50 flex min-h-12 min-w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-xl bg-white px-3 font-kana text-xl ring-2 ring-accent-500 dark:bg-stone-800"
          style={{ left: drag.x, top: drag.y }}
          lang="ja"
        >
          {drag.label}
        </div>,
        document.body,
      )
    : null;

  return { drag: drag as DragState<T> | null, source, ghost };
}

/** The drop zone under the pointer: the nearest element marked `data-drop`, and its value. */
export const dropZone = (over: Element | null): string | null => (over?.closest('[data-drop]') as HTMLElement | null)?.dataset.drop ?? null;

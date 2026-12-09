import { type ReactNode, useEffect, useRef, useState } from 'react';
import { peekRomaji } from '../../engine/peek.ts';

/** How long a finger rests on a word inside a button before its romaji shows, and how long it stays after. */
const HOLD_MS = 350;
const LINGER_MS = 1200;

/**
 * A Japanese word whose romaji can be peeked at: hover with a mouse, tap on
 * a touch screen (tap elsewhere to hide). Inside a button a tap belongs to
 * the button, so there the romaji shows on hover or on press-and-hold.
 * Without romaji it is the plain word.
 */
export function Peek({ children, romaji, className = '' }: { children: ReactNode; romaji: string | null; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** A press-and-hold showed the romaji: the click that follows isn't for the button. */
  const held = useRef(false);
  /** What the last press was made with: a tap toggles, a mouse click doesn't (it is hovering already). */
  const pointer = useRef('mouse');

  // A tap elsewhere hides it.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);
  useEffect(() => () => void (hold.current && clearTimeout(hold.current)), []);

  if (!romaji) return <span className={className}>{children}</span>;
  const inButton = () => ref.current?.closest('button, a') != null;
  const release = () => {
    if (hold.current) clearTimeout(hold.current);
    hold.current = held.current ? setTimeout(() => setOpen(false), LINGER_MS) : null;
  };

  return (
    <span
      ref={ref}
      className={`relative cursor-help decoration-dotted decoration-1 underline-offset-4 [@media(hover:hover)]:hover:underline ${className}`}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setOpen(true)}
      onPointerLeave={(e) => (e.pointerType === 'mouse' ? setOpen(false) : release())}
      onPointerDown={(e) => {
        pointer.current = e.pointerType;
        if (e.pointerType === 'mouse' || !inButton()) return;
        held.current = false;
        if (hold.current) clearTimeout(hold.current);
        hold.current = setTimeout(() => {
          held.current = true;
          setOpen(true);
        }, HOLD_MS);
      }}
      onPointerUp={(e) => e.pointerType !== 'mouse' && release()}
      onPointerCancel={release}
      onContextMenu={(e) => held.current && e.preventDefault()}
      onClick={(e) => {
        if (inButton()) {
          if (!held.current) return;
          held.current = false;
          e.preventDefault();
          e.stopPropagation();
        } else if (pointer.current !== 'mouse') setOpen((o) => !o);
      }}
    >
      {children}
      {open && (
        <span
          role="tooltip"
          lang="en"
          className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-1 -translate-x-1/2 rounded-md bg-stone-800 px-2 py-0.5 font-sans text-sm font-normal tracking-normal whitespace-nowrap text-white shadow-md dark:bg-stone-100 dark:text-stone-900"
        >
          {romaji}
        </span>
      )}
    </span>
  );
}

/**
 * Japanese text, each word of it peekable. One line unless `wrap`;
 * `attached`: the last word ends in a particle (すしを), read apart from it.
 */
export function Ja({ children, className = '', wrap = false, attached = false }: { children: string; className?: string; wrap?: boolean; attached?: boolean }) {
  const parts = children.split(/(\s+)/);
  const last = parts.findLastIndex((part) => part.trim() !== '');
  return (
    <span className={`font-kana ${wrap ? '' : 'whitespace-nowrap'} ${className}`} lang="ja">
      {parts.map((part, i) =>
        part.trim() === '' ? (
          part
        ) : (
          <Peek key={i} romaji={peekRomaji(part, attached && i === last)} className="whitespace-nowrap">
            {part}
          </Peek>
        ),
      )}
    </span>
  );
}

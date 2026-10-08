import { KeyHint } from './Button.tsx';

/** Replays a clip. Large for listening prompts, small next to intros. */
export function SpeakerButton({ onPlay, size = 'small', label = 'Play sound' }: { onPlay: () => void; size?: 'small' | 'large'; label?: string }) {
  const large = size === 'large';
  return (
    <button
      type="button"
      onClick={onPlay}
      // A click shouldn't take focus, so Enter keeps going to Continue / Next.
      onMouseDown={(e) => e.preventDefault()}
      aria-label={label}
      className={`inline-flex items-center justify-center gap-2 rounded-full text-accent-700 ring-1 ring-accent-400/60 transition-colors hover:bg-accent-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 dark:text-accent-400 dark:hover:bg-accent-900/40 ${
        large ? 'size-36 flex-col' : 'px-4 py-2 text-sm'
      }`}
    >
      <svg viewBox="0 0 24 24" aria-hidden className={large ? 'size-14' : 'size-5'} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M11 5 6 9H3v6h3l5 4V5Z" />
        <path d="M15.5 8.5a5 5 0 0 1 0 7" />
        <path d="M18.5 5.5a9 9 0 0 1 0 13" />
      </svg>
      <span className={large ? 'text-sm' : ''}>
        {large ? 'Play again' : 'Play'} <KeyHint>R</KeyHint>
      </span>
    </button>
  );
}

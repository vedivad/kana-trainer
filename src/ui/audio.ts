import { useCallback, useEffect } from 'react';
import manifest from '../data/audioManifest.json';
import { AUDIO_PACING } from './config.ts';

// Clips are generated at build time (scripts/gen-audio.ts) and resolved
// through the manifest, so files in public/audio/overrides/ take precedence.

const clips: Record<string, { file: string }> = manifest.clips;

/** The voice credit required by the voice's terms (shown on Home, later on About). */
export const VOICE_CREDIT: string = manifest.credit;

export function clipUrl(id: string): string | null {
  const clip = clips[id];
  return clip ? `${import.meta.env.BASE_URL}${clip.file}` : null;
}

let current: HTMLAudioElement | null = null;
/** When the last clip finished playing (performance.now()), if it did. */
let lastEndedAt: number | null = null;
let pending: ReturnType<typeof setTimeout> | null = null;

function cancelPending(): void {
  if (pending !== null) clearTimeout(pending);
  pending = null;
}

/** Plays a kana's or word's clip now, stopping whatever was playing. */
export function playClip(id: string): void {
  const url = clipUrl(id);
  if (!url) return;
  cancelPending();
  current?.pause();
  const audio = new Audio(url);
  audio.addEventListener('ended', () => {
    if (current === audio) lastEndedAt = performance.now();
  });
  current = audio;
  lastEndedAt = null;
  // Browsers may refuse playback before any user interaction; audio is a bonus, not required.
  audio.play().catch(() => {});
}

/**
 * How long to wait before a prompt plays by itself: until the previous clip
 * has finished plus a pause, and never right as the question appears.
 */
export function promptDelay(
  previous: { remainingMs: number | null; sinceEndedMs: number | null },
  pacing: { gapMs: number; minDelayMs: number } = AUDIO_PACING,
): number {
  const afterPrevious =
    previous.remainingMs !== null
      ? previous.remainingMs + pacing.gapMs
      : previous.sinceEndedMs !== null
        ? pacing.gapMs - previous.sinceEndedMs
        : 0;
  return Math.max(pacing.minDelayMs, afterPrevious);
}

function previousClip(): { remainingMs: number | null; sinceEndedMs: number | null } {
  const playing = current && !current.paused && !current.ended;
  if (playing) {
    const remaining = Number.isFinite(current!.duration)
      ? (current!.duration - current!.currentTime) * 1000
      : AUDIO_PACING.unknownRemainingMs;
    return { remainingMs: Math.max(0, remaining), sinceEndedMs: null };
  }
  return { remainingMs: null, sinceEndedMs: lastEndedAt === null ? null : performance.now() - lastEndedAt };
}

/** Plays a clip by itself after `promptDelay`. Returns a cancel function. */
export function playClipSoon(id: string): () => void {
  cancelPending();
  const timer = setTimeout(() => {
    pending = null;
    playClip(id);
  }, promptDelay(previousClip()));
  pending = timer;
  return () => {
    if (pending === timer) cancelPending();
  };
}

/** Plays `id` by itself shortly after the component mounts (if `play`), and returns a replay function. */
export function useClip(id: string, enabled: boolean, play: boolean): () => void {
  useEffect(() => {
    if (enabled && play) return playClipSoon(id);
  }, [id, enabled, play]);
  return useCallback(() => {
    if (enabled) playClip(id);
  }, [id, enabled]);
}

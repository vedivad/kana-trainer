import { useCallback, useEffect } from 'react';
import manifest from '../data/audioManifest.json';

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

/** Plays a kana's or word's clip, stopping whatever was playing. */
export function playClip(id: string): void {
  const url = clipUrl(id);
  if (!url) return;
  current?.pause();
  current = new Audio(url);
  // Browsers may refuse playback before any user interaction; audio is a bonus, not required.
  current.play().catch(() => {});
}

/** Plays `id` when the component mounts (if `play`), and returns a replay function. */
export function useClip(id: string, enabled: boolean, play: boolean): () => void {
  useEffect(() => {
    if (enabled && play) playClip(id);
  }, [id, enabled, play]);
  return useCallback(() => {
    if (enabled) playClip(id);
  }, [id, enabled]);
}

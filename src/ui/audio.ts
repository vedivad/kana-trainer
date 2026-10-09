import { useCallback, useEffect } from 'react';
import manifest from '../data/audioManifest.json';
import { PACING } from './config.ts';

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
/** Resolves when the current clip has finished (ended, stopped or failed). */
let finished: Promise<void> = Promise.resolve();
let playing = false;

/** Plays a kana's or word's clip now, stopping whatever was playing. */
export function playClip(id: string): void {
  const url = clipUrl(id);
  if (!url) return;
  current?.pause();
  const audio = new Audio(url);
  current = audio;
  playing = true;
  finished = new Promise((resolve) => {
    const done = () => {
      if (current === audio) playing = false;
      resolve();
    };
    for (const event of ['ended', 'pause', 'error']) audio.addEventListener(event, done, { once: true });
    // Browsers may refuse playback before any user interaction; audio is a bonus, not required.
    audio.play().catch(done);
  });
}

/** Whether a clip is playing right now. */
export function isPlaying(): boolean {
  return playing;
}

/** Resolves once the current clip (if any) has finished. */
export function whenFinished(): Promise<void> {
  return finished;
}

/** Plays `id` by itself shortly after the component mounts (if `play`), and returns a replay function. */
export function useClip(id: string, enabled: boolean, play: boolean): () => void {
  useEffect(() => {
    if (!enabled || !play) return;
    const timer = setTimeout(() => playClip(id), PACING.promptDelayMs);
    return () => clearTimeout(timer);
  }, [id, enabled, play]);
  return useCallback(() => {
    if (enabled) playClip(id);
  }, [id, enabled]);
}

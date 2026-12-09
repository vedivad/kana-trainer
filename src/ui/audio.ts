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

/** Stops whatever is playing. */
let stopCurrent: (() => void) | null = null;
/** Resolves when the current clip (or run of clips) has finished (ended, stopped or failed). */
let finished: Promise<void> = Promise.resolve();
let playing = false;

/** Plays the files one after another, stopping whatever was playing. */
function start(urls: readonly string[]): void {
  stopCurrent?.();
  // Created up front, so the later ones are loaded by the time they are due.
  const audios = urls.map((url) => {
    const audio = new Audio(url);
    audio.preload = 'auto';
    return audio;
  });
  let index = 0;
  let over = false;
  playing = true;
  finished = new Promise((resolve) => {
    const done = () => {
      if (over) return;
      over = true;
      if (stopCurrent === stop) playing = false;
      resolve();
    };
    const stop = () => {
      audios[index]?.pause();
      done();
    };
    const next = () => {
      const audio = audios[index];
      if (!audio || over) return done();
      audio.addEventListener('ended', () => (index++, next()), { once: true });
      audio.addEventListener('error', done, { once: true });
      // Browsers may refuse playback before any user interaction; audio is a bonus, not required.
      audio.play().catch(done);
    };
    stopCurrent = stop;
    next();
  });
}

/** Plays a kana's or word's clip now, stopping whatever was playing. */
export function playClip(id: string): void {
  const url = clipUrl(id);
  if (url) start([url]);
}

/**
 * Plays several clips as one utterance (a spoken time is put together from
 * its pieces, like a station announcement). Nothing plays if a clip is missing.
 */
export function playClips(ids: readonly string[]): void {
  const urls = ids.map(clipUrl);
  if (urls.length > 0 && urls.every((url) => url !== null)) start(urls as string[]);
}

/** Whether every one of these clips exists. */
export function hasClips(ids: readonly string[]): boolean {
  return ids.every((id) => clipUrl(id) !== null);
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

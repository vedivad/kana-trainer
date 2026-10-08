// I/O for the audio scripts: the VOICEVOX engine (with a local cache of its
// raw output) and the ffmpeg encoder.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Processing, RECORDING, SYNTHESIS, VOICE, readingOf, recordingFilters, synthHash } from './lib.ts';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
/** Raw engine output, keyed by synthHash. Git-ignored; lets processing change without the engine. */
const CACHE_DIR = join(ROOT, '.cache/audio');

export class Engine {
  readonly url: string;
  constructor(url = 'http://127.0.0.1:50021') {
    this.url = url;
  }

  async version(): Promise<string> {
    const res = await fetch(`${this.url}/version`).catch((e: unknown) => {
      throw new Error(`Cannot reach the VOICEVOX engine at ${this.url}. Is the container running?\n${String(e)}`);
    });
    return (await res.json()) as string;
  }

  private async post(path: string, body?: unknown): Promise<Response> {
    const res = await fetch(`${this.url}${path}`, {
      method: 'POST',
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error(`VOICEVOX ${path}: ${res.status} ${await res.text()}`);
    return res;
  }

  /** Raw WAV for `text` in a voice (from the cache when possible) and the engine's reading of it. */
  async wav(text: string, styleId: number = VOICE.styleId): Promise<{ wav: string; reading: string }> {
    mkdirSync(CACHE_DIR, { recursive: true });
    const hash = synthHash(text, styleId);
    const wav = join(CACHE_DIR, `${hash}.wav`);
    const meta = join(CACHE_DIR, `${hash}.json`);
    if (existsSync(wav) && existsSync(meta)) return { wav, reading: JSON.parse(readFileSync(meta, 'utf8')).reading };

    const res = await this.post(`/audio_query?speaker=${styleId}&text=${encodeURIComponent(text)}`);
    const query = (await res.json()) as Record<string, unknown> & Parameters<typeof readingOf>[0];
    const audio = await this.post(`/synthesis?speaker=${styleId}`, { ...query, ...SYNTHESIS });
    writeFileSync(wav, Buffer.from(await audio.arrayBuffer()));
    const reading = readingOf(query);
    writeFileSync(meta, JSON.stringify({ text, reading }));
    return { wav, reading };
  }
}

/** Whether a raw WAV for `text` is already cached (so no engine is needed). */
export function isCached(text: string): boolean {
  const hash = synthHash(text);
  return existsSync(join(CACHE_DIR, `${hash}.wav`)) && existsSync(join(CACHE_DIR, `${hash}.json`));
}

function ffmpeg(args: string[]): string {
  const run = spawnSync('ffmpeg', ['-hide_banner', ...args]);
  if (run.status !== 0) throw new Error(`ffmpeg ${args.join(' ')}: ${run.stderr.toString()}`);
  return run.stderr.toString();
}

/** Applies the processing chain, peak-normalizes the result and encodes a mono MP3. */
export function encode(wav: string, out: string, processing: Processing): void {
  mkdirSync(dirname(out), { recursive: true });
  const filtered = processing.filters ? `${processing.filters},` : '';
  // Measure the peak after filtering, then normalize to the target.
  const probe = ffmpeg(['-i', wav, '-af', `${filtered}volumedetect`, '-f', 'null', '-']);
  const peak = Number(/max_volume: (-?[\d.]+) dB/.exec(probe)?.[1] ?? 0);
  const gain = (processing.peakDb - peak).toFixed(1);
  ffmpeg([
    '-y', '-loglevel', 'error', '-i', wav,
    '-af', `${filtered}volume=${gain}dB`,
    '-ac', '1', '-codec:a', 'libmp3lame', '-b:a', processing.bitrate, out,
  ]);
}

/**
 * Turns a browser recording (WebM/Ogg Opus) into a clip: RECORDING cleanup,
 * then the same PROCESSING as generated clips. Returns the duration in seconds.
 */
export function processRecording(input: string, out: string, processing: Processing): number {
  const probe = ffmpeg(['-i', input, '-af', 'volumedetect', '-f', 'null', '-']);
  const peak = Number(/max_volume: (-?[\d.]+) dB/.exec(probe)?.[1] ?? -20);
  const wav = out.replace(/\.mp3$/, '.wav');
  ffmpeg(['-y', '-loglevel', 'error', '-i', input, '-af', recordingFilters(peak), '-ac', '1', '-ar', '48000', wav]);
  const duration = Number(/Duration: (\d+):(\d+):([\d.]+)/.exec(ffmpeg(['-i', wav, '-f', 'null', '-']))?.slice(1).reduce((t, v) => t * 60 + Number(v), 0) ?? 0);
  if (duration - SYNTHESIS.prePhonemeLength - SYNTHESIS.postPhonemeLength < RECORDING.minSeconds) {
    throw new Error('Nothing heard. Check the microphone and speak a little louder.');
  }
  encode(wav, out, processing);
  return duration;
}

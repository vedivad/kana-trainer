// Generates the app's audio clips with a local VOICEVOX engine (CLAUDE.md §8).
//
//   docker run --rm -d --name kana-voicevox -p 127.0.0.1:50021:50021 voicevox/voicevox_engine:cpu-0.25.2
//   npm run gen:audio                    # generate missing/changed clips, manifest, checklist
//   npm run gen:audio -- --force         # regenerate everything
//   npm run gen:audio -- --manifest-only # just pick up files added to public/audio/overrides/
//   docker stop kana-voicevox
//
// Output: public/audio/<id>.mp3, src/data/audioManifest.json, docs/audio-checklist.md.
// The app has no runtime dependency on VOICEVOX.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KANA } from '../src/data/kana.ts';
import { toRomaji } from '../src/engine/romaji.ts';
import type { Word } from '../src/types.ts';
import { type ClipEntry, ENCODING, SYNTHESIS, VOICE, buildChecklist, clipHash, clipTextForKana, readingOf } from './audio/lib.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const AUDIO_DIR = join(ROOT, 'public/audio');
const OVERRIDES_DIR = join(AUDIO_DIR, 'overrides');
const MANIFEST = join(ROOT, 'src/data/audioManifest.json');
const CHECKLIST = join(ROOT, 'docs/audio-checklist.md');
const WORDS = join(ROOT, 'src/data/words.json');

const args = new Set(process.argv.slice(2));
const engineArg = process.argv.find((a) => a.startsWith('--engine='));
const ENGINE = engineArg ? engineArg.slice('--engine='.length) : 'http://127.0.0.1:50021';
const force = args.has('--force');
const manifestOnly = args.has('--manifest-only');

interface ManifestClip {
  file: string;
  text: string;
  hash: string;
  reading: string | null;
  override: boolean;
}
interface Manifest {
  engine: string;
  voice: string;
  credit: string;
  clips: Record<string, ManifestClip>;
}

interface Job {
  id: string;
  display: string;
  romaji: string;
  text: string;
  group: string;
}

function jobs(): Job[] {
  const kana = KANA.map(
    (k): Job => ({
      id: k.id,
      display: k.char,
      romaji: k.romaji,
      text: clipTextForKana(k),
      group: k.script === 'hiragana' ? 'Hiragana' : 'Katakana',
    }),
  );
  const words: Word[] = existsSync(WORDS) ? JSON.parse(readFileSync(WORDS, 'utf8')) : [];
  return [
    ...kana,
    ...words.map((w): Job => ({ id: w.id, display: w.kana, romaji: toRomaji(w.kana), text: w.kana, group: 'Words' })),
  ];
}

async function engine<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${ENGINE}${path}`, init);
  if (!res.ok) throw new Error(`VOICEVOX ${path}: ${res.status} ${await res.text()}`);
  return (res.headers.get('content-type') ?? '').includes('json') ? ((await res.json()) as T) : (res as T);
}

async function synthesize(text: string, outFile: string, tmp: string): Promise<string> {
  const query = await engine<Record<string, unknown> & Parameters<typeof readingOf>[0]>(
    `/audio_query?speaker=${VOICE.styleId}&text=${encodeURIComponent(text)}`,
    { method: 'POST' },
  );
  const res = await engine<Response>(`/synthesis?speaker=${VOICE.styleId}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...query, ...SYNTHESIS }),
  });
  const wav = join(tmp, 'clip.wav');
  writeFileSync(wav, Buffer.from(await res.arrayBuffer()));
  // Peak-normalize so every clip plays at a similar volume.
  const probe = spawnSync('ffmpeg', ['-hide_banner', '-i', wav, '-af', 'volumedetect', '-f', 'null', '-']);
  const peak = Number(/max_volume: (-?[\d.]+) dB/.exec(probe.stderr.toString())?.[1] ?? 0);
  const gain = (ENCODING.peakDb - peak).toFixed(1);
  const ff = spawnSync('ffmpeg', [
    '-y', '-loglevel', 'error', '-i', wav, '-af', `volume=${gain}dB`,
    '-ac', '1', '-codec:a', 'libmp3lame', '-b:a', ENCODING.bitrate, outFile,
  ]);
  if (ff.status !== 0) throw new Error(`ffmpeg failed for "${text}": ${ff.stderr.toString()}`);
  return readingOf(query);
}

async function main() {
  mkdirSync(OVERRIDES_DIR, { recursive: true });
  mkdirSync(dirname(CHECKLIST), { recursive: true });
  const previous: Manifest | null = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : null;
  const engineVersion = manifestOnly
    ? (previous?.engine ?? 'unknown')
    : await engine<string>('/version').catch((e: unknown) => {
        throw new Error(`Cannot reach the VOICEVOX engine at ${ENGINE}. Is the container running?\n${String(e)}`);
      });

  const tmp = mkdtempSync(join(tmpdir(), 'kana-audio-'));
  const clips: Record<string, ManifestClip> = {};
  const entries: ClipEntry[] = [];
  const byText = new Map<string, { file: string; reading: string }>(); // synthesized this run
  let generated = 0;
  let reused = 0;

  try {
    for (const job of jobs()) {
      const hash = clipHash(job.text);
      const file = `audio/${job.id}.mp3`;
      const out = join(ROOT, 'public', file);
      const override = existsSync(join(OVERRIDES_DIR, `${job.id}.mp3`));
      const old = previous?.clips[job.id];
      let reading: string | null = old?.reading ?? null;

      if (!override && !manifestOnly) {
        const upToDate = !force && old?.hash === hash && existsSync(out);
        const same = byText.get(job.text);
        if (upToDate) {
          reused++;
        } else if (same) {
          copyFileSync(join(ROOT, 'public', same.file), out);
          reading = same.reading;
          generated++;
        } else {
          reading = await synthesize(job.text, out, tmp);
          generated++;
          process.stdout.write(`\r${generated} generated`);
        }
        byText.set(job.text, { file, reading: reading ?? '' });
      }

      clips[job.id] = {
        file: override ? `audio/overrides/${job.id}.mp3` : file,
        text: job.text,
        hash,
        reading: override ? null : reading,
        override,
      };
      entries.push({ ...job, reading: override ? null : reading, file: clips[job.id]!.file, override });
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  const manifest: Manifest = { engine: engineVersion, voice: VOICE.name, credit: VOICE.credit, clips };
  writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(CHECKLIST, buildChecklist(entries, { engine: engineVersion, date: new Date().toISOString().slice(0, 10) }));
  console.log(`\n${generated} generated, ${reused} up to date, ${entries.filter((e) => e.override).length} overrides.`);
  console.log(`Wrote ${MANIFEST.replace(`${ROOT}/`, '')} and ${CHECKLIST.replace(`${ROOT}/`, '')}.`);
}

await main();

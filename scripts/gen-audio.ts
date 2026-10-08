// Generates the app's audio clips with a local VOICEVOX engine (CLAUDE.md §8).
//
//   docker run --rm -d --name kana-voicevox -p 127.0.0.1:50021:50021 voicevox/voicevox_engine:cpu-0.25.2
//   npm run gen:audio                    # generate missing/changed clips, manifest, checklist
//   npm run gen:audio -- --force         # re-encode everything
//   npm run gen:audio -- --manifest-only # just pick up files added to public/audio/overrides/
//   docker stop kana-voicevox
//
// The engine's raw output is cached in .cache/audio, so changing PROCESSING
// (scripts/audio/lib.ts) re-encodes without the engine.
// Output: public/audio/<id>.mp3, src/data/audioManifest.json, docs/audio-checklist.md.
// The app has no runtime dependency on VOICEVOX.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { KANA } from '../src/data/kana.ts';
import { toRomaji } from '../src/engine/romaji.ts';
import type { Word } from '../src/types.ts';
import { type ClipEntry, PROCESSING, VOICE, buildChecklist, clipHash, clipTextForKana } from './audio/lib.ts';
import { Engine, ROOT, encode, isCached } from './audio/render.ts';

const OVERRIDES_DIR = join(ROOT, 'public/audio/overrides');
const MANIFEST = join(ROOT, 'src/data/audioManifest.json');
const CHECKLIST = join(ROOT, 'docs/audio-checklist.md');
const WORDS = join(ROOT, 'src/data/words.json');

const args = new Set(process.argv.slice(2));
const engineArg = process.argv.find((a) => a.startsWith('--engine='));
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

async function main() {
  mkdirSync(OVERRIDES_DIR, { recursive: true });
  mkdirSync(dirname(CHECKLIST), { recursive: true });
  const previous: Manifest | null = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : null;
  const all = jobs();

  // The engine is only needed for raw audio that isn't cached yet.
  const needsEngine = !manifestOnly && all.some((j) => !isCached(j.text));
  const engine = new Engine(engineArg?.slice('--engine='.length));
  const engineVersion = needsEngine ? await engine.version() : (previous?.engine ?? 'unknown');

  const clips: Record<string, ManifestClip> = {};
  const entries: ClipEntry[] = [];
  let encoded = 0;
  let upToDate = 0;

  for (const job of all) {
    const hash = clipHash(job.text);
    const file = `audio/${job.id}.mp3`;
    const out = join(ROOT, 'public', file);
    const override = existsSync(join(OVERRIDES_DIR, `${job.id}.mp3`));
    let reading: string | null = previous?.clips[job.id]?.reading ?? null;

    if (!override && !manifestOnly) {
      if (!force && previous?.clips[job.id]?.hash === hash && existsSync(out)) {
        upToDate++;
      } else {
        const raw = await engine.wav(job.text);
        encode(raw.wav, out, PROCESSING);
        reading = raw.reading;
        encoded++;
        process.stdout.write(`\r${encoded} encoded`);
      }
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

  const manifest: Manifest = { engine: engineVersion, voice: VOICE.name, credit: VOICE.credit, clips };
  writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(CHECKLIST, buildChecklist(entries, { engine: engineVersion, date: new Date().toISOString().slice(0, 10) }));
  console.log(`\n${encoded} encoded, ${upToDate} up to date, ${entries.filter((e) => e.override).length} overrides.`);
  console.log(`Wrote ${MANIFEST.replace(`${ROOT}/`, '')} and ${CHECKLIST.replace(`${ROOT}/`, '')}.`);
}

await main();

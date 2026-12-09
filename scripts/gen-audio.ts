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
// Clips: every kana, word and sentence, the pieces spoken times, numbers and dates are put together from,
// and the scenes' lines.
// Output: public/audio/<id>.mp3, src/data/audioManifest.json, docs/audio-checklist.md.
// The app has no runtime dependency on VOICEVOX.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { KANA } from '../src/data/kana.ts';
import { timeClipPieces } from '../src/engine/clock.ts';
import { counterClipPieces } from '../src/engine/counters.ts';
import { dateClipPieces } from '../src/engine/dates.ts';
import { numberClipPieces } from '../src/engine/numbers.ts';
import { toRomaji } from '../src/engine/romaji.ts';
import { sceneClipLines } from '../src/engine/story.ts';
import type { Sentence, Word } from '../src/types.ts';
import {
  type ClipEntry,
  PROCESSING,
  VOICE,
  buildChecklist,
  clipHash,
  clipTextForKana,
  readingMatches,
  wordReadingMatches,
} from './audio/lib.ts';
import { Engine, ROOT, encode, isCached } from './audio/render.ts';

const OVERRIDES_DIR = join(ROOT, 'public/audio/overrides');
const MANIFEST = join(ROOT, 'src/data/audioManifest.json');
const CHECKLIST = join(ROOT, 'docs/audio-checklist.md');
const WORDS = join(ROOT, 'src/data/words.json');
const SENTENCES = join(ROOT, 'src/data/sentences.json');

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
  /** Texts to try, in order; the first the engine reads as the romaji wins. */
  candidates: string[];
  matches: (reading: string, romaji: string) => boolean;
  group: string;
}

function jobs(): Job[] {
  const kana = KANA.map(
    (k): Job => ({
      id: k.id,
      display: k.char,
      romaji: k.romaji,
      candidates: [clipTextForKana(k)],
      matches: readingMatches,
      group: k.script === 'hiragana' ? 'Hiragana' : 'Katakana',
    }),
  );
  const words: Word[] = existsSync(WORDS) ? JSON.parse(readFileSync(WORDS, 'utf8')) : [];
  const sentences: Sentence[] = existsSync(SENTENCES) ? JSON.parse(readFileSync(SENTENCES, 'utf8')) : [];
  return [
    ...kana,
    // Words are synthesized from their kanji when they have one, so the engine
    // knows which word is meant (橋 vs 箸 have different pitch accents).
    ...words.map(
      (w): Job => ({
        id: w.id,
        display: w.kanji ? `${w.kana} (${w.kanji})` : w.kana,
        romaji: toRomaji(w.kana),
        candidates: w.kanji ? [w.kanji, w.kana] : [w.kana],
        matches: wordReadingMatches,
        group: w.script === 'hiragana' ? 'Hiragana words' : 'Katakana words',
      }),
    ),
    // Sentences likewise, from their written form; the reading check compares
    // the whole sentence (particles read wa/e/o, as in the romaji).
    ...sentences.map(
      (s): Job => ({
        id: s.id,
        display: `${s.kana} (${s.kanji})`,
        romaji: s.romaji.replace(/ /g, ''),
        candidates: [s.kanji, s.kana.replace(/ /g, '')],
        matches: wordReadingMatches,
        group: s.script === 'hiragana' ? 'Hiragana sentences' : 'Katakana sentences',
      }),
    ),
    // The pieces of spoken times (hours, minutes, はん, ごぜん, ごご, まえ, です), played one after another.
    ...timeClipPieces().map(
      (p): Job => ({ id: p.id, display: p.kana, romaji: p.romaji, candidates: [p.kana], matches: wordReadingMatches, group: 'Time' }),
    ),
    // The pieces of spoken numbers (one per digit and place), played one after another.
    ...numberClipPieces().map(
      (p): Job => ({ id: p.id, display: p.kana, romaji: p.romaji, candidates: [p.kana], matches: wordReadingMatches, group: 'Numbers' }),
    ),
    // The pieces of spoken dates (weekdays, months, days), played one after another.
    ...dateClipPieces().map(
      (p): Job => ({ id: p.id, display: p.kana, romaji: p.romaji, candidates: [p.kana], matches: wordReadingMatches, group: 'Dates' }),
    ),
    // Counts with counters (さんぼん, ひとり), one clip each.
    ...counterClipPieces().map(
      (p): Job => ({ id: p.id, display: p.kana, romaji: p.romaji, candidates: [p.kana], matches: wordReadingMatches, group: 'Counters' }),
    ),
    // The scenes' lines. Their clips are overrides in two cloned voices (scripts/qwen3tts/story.py); the
    // romaji is only what the checklist shows (particles are spelled, not read: は as ha).
    ...sceneClipLines().map(
      (l): Job => ({
        id: l.id,
        display: `${l.kana} (${l.written})`,
        romaji: toRomaji(l.kana.replace(/[ 、。]/g, '')),
        candidates: [l.written, l.kana.replace(/ /g, '')],
        matches: wordReadingMatches,
        group: 'Scenes',
      }),
    ),
  ];
}

async function main() {
  mkdirSync(OVERRIDES_DIR, { recursive: true });
  mkdirSync(dirname(CHECKLIST), { recursive: true });
  const previous: Manifest | null = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : null;
  const all = jobs();

  // The engine is only needed for raw audio that isn't cached yet (never for clips that have an override).
  const overridden = (j: Job) => existsSync(join(OVERRIDES_DIR, `${j.id}.mp3`));
  const needsEngine = !manifestOnly && all.some((j) => !overridden(j) && j.candidates.some((t) => !isCached(t)));
  const engine = new Engine(engineArg?.slice('--engine='.length));
  const engineVersion = needsEngine ? await engine.version() : (previous?.engine ?? 'unknown');

  const clips: Record<string, ManifestClip> = {};
  const entries: ClipEntry[] = [];
  let encoded = 0;
  let upToDate = 0;

  for (const job of all) {
    const file = `audio/${job.id}.mp3`;
    const out = join(ROOT, 'public', file);
    const override = existsSync(join(OVERRIDES_DIR, `${job.id}.mp3`));
    const old = previous?.clips[job.id];
    let text = old && job.candidates.includes(old.text) ? old.text : job.candidates[0]!;
    let reading: string | null = old?.reading ?? null;

    if (!override && !manifestOnly) {
      if (!force && old && old.text === text && old.hash === clipHash(text) && existsSync(out)) {
        upToDate++;
      } else {
        // Pick the first candidate the engine reads as the expected romaji (else the last one, flagged).
        let raw = await engine.wav(job.candidates[0]!);
        text = job.candidates[0]!;
        for (const candidate of job.candidates) {
          raw = await engine.wav(candidate);
          text = candidate;
          if (job.matches(raw.reading, job.romaji)) break;
        }
        encode(raw.wav, out, PROCESSING);
        reading = raw.reading;
        encoded++;
        process.stdout.write(`\r${encoded} encoded`);
      }
    }

    const readingOk = override || reading === null ? null : job.matches(reading, job.romaji);
    clips[job.id] = {
      file: override ? `audio/overrides/${job.id}.mp3` : file,
      text,
      hash: clipHash(text),
      // The generated clip's reading, kept under an override so removing it restores the check.
      reading,
      override,
    };
    entries.push({ ...job, text, reading: override ? null : reading, readingOk, file: clips[job.id]!.file, override });
  }

  const manifest: Manifest = { engine: engineVersion, voice: VOICE.name, credit: VOICE.credit, clips };
  writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(CHECKLIST, buildChecklist(entries, { engine: engineVersion, date: new Date().toISOString().slice(0, 10) }));
  console.log(`\n${encoded} encoded, ${upToDate} up to date, ${entries.filter((e) => e.override).length} overrides.`);
  console.log(`Wrote ${MANIFEST.replace(`${ROOT}/`, '')} and ${CHECKLIST.replace(`${ROOT}/`, '')}.`);
}

await main();

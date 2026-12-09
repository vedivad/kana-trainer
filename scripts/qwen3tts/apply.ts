// Puts the chosen Qwen3-TTS clips into the app as overrides, or takes them out again: kana from
// .cache/qwen3tts/chosen/ (written by oneclip.py), sentences from .cache/qwen3tts/chosen-sentences/
// (written by sentences.py), the pieces of spoken times from .cache/qwen3tts/chosen-times/ (written by
// times.py) and those of spoken numbers from .cache/qwen3tts/chosen-numbers/ (written by number_pieces.py), and those of spoken dates
// from .cache/qwen3tts/chosen-dates/ (written by date_pieces.py), and the counts with counters from
// .cache/qwen3tts/chosen-counters/ (written by counter_pieces.py), and the scenes' lines from .cache/qwen3tts/chosen-story/
// (written by story.py, in two cloned voices). Words and sentences are in the scenes' "man30" voice, from
// .cache/qwen3tts/chosen-cast-words/ and chosen-cast-sentences/ (written by cast_clips.py); Ono_Anna's sentences
// (sentences.py, .cache/qwen3tts/chosen-sentences/) were used before. Overrides win over the generated VOICEVOX
// clips, so --remove --only words goes back to VOICEVOX for words.
//
//   node scripts/qwen3tts/apply.ts                      # write public/audio/overrides/<id>.mp3
//   node scripts/qwen3tts/apply.ts --remove             # delete them again
//   node scripts/qwen3tts/apply.ts [--remove] --only kana|words|sentences|times|numbers|dates|counters|story
//   npm run gen:audio -- --manifest-only      # afterwards, either way
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { KANA } from '../../src/data/kana.ts';
import { timeClipPieces } from '../../src/engine/clock.ts';
import { counterClipPieces } from '../../src/engine/counters.ts';
import { dateClipPieces } from '../../src/engine/dates.ts';
import { numberClipPieces } from '../../src/engine/numbers.ts';
import { sceneClipLines } from '../../src/engine/story.ts';
import { PROCESSING, clipTextForKana } from '../audio/lib.ts';
import { ROOT, encode } from '../audio/render.ts';

const CHOSEN = join(ROOT, '.cache/qwen3tts/chosen');
const CHOSEN_WORDS = join(ROOT, '.cache/qwen3tts/chosen-cast-words');
const CHOSEN_SENTENCES = join(ROOT, '.cache/qwen3tts/chosen-cast-sentences');
const CHOSEN_TIMES = join(ROOT, '.cache/qwen3tts/chosen-times');
const CHOSEN_NUMBERS = join(ROOT, '.cache/qwen3tts/chosen-numbers');
const CHOSEN_DATES = join(ROOT, '.cache/qwen3tts/chosen-dates');
const CHOSEN_COUNTERS = join(ROOT, '.cache/qwen3tts/chosen-counters');
const CHOSEN_STORY = join(ROOT, '.cache/qwen3tts/chosen-story');
const OVERRIDES = join(ROOT, 'public/audio/overrides');
const remove = process.argv.includes('--remove');

const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
const WORD_IDS: string[] = (JSON.parse(readFileSync(join(ROOT, 'src/data/words.json'), 'utf8')) as { id: string }[]).map((w) => w.id);
const SENTENCE_IDS: string[] = (JSON.parse(readFileSync(join(ROOT, 'src/data/sentences.json'), 'utf8')) as { id: string }[]).map((s) => s.id);

/** id -> the chosen clip it is made from. */
const jobs: [id: string, label: string, wav: string][] = [
  ...(only && only !== 'kana' ? [] : KANA.map((k): [string, string, string] => [k.id, k.char, join(CHOSEN, `${clipTextForKana(k)}.wav`)])),
  ...(only && only !== 'words' ? [] : WORD_IDS.map((id): [string, string, string] => [id, 'word', join(CHOSEN_WORDS, `${id}.wav`)])),
  ...(only && only !== 'sentences' ? [] : SENTENCE_IDS.map((id): [string, string, string] => [id, 'sentence', join(CHOSEN_SENTENCES, `${id}.wav`)])),
  ...(only && only !== 'times' ? [] : timeClipPieces().map((p): [string, string, string] => [p.id, p.kana, join(CHOSEN_TIMES, `${p.id}.wav`)])),
  ...(only && only !== 'numbers' ? [] : numberClipPieces().map((p): [string, string, string] => [p.id, p.kana, join(CHOSEN_NUMBERS, `${p.id}.wav`)])),
  ...(only && only !== 'dates' ? [] : dateClipPieces().map((p): [string, string, string] => [p.id, p.kana, join(CHOSEN_DATES, `${p.id}.wav`)])),
  ...(only && only !== 'counters' ? [] : counterClipPieces().map((p): [string, string, string] => [p.id, p.kana, join(CHOSEN_COUNTERS, `${p.id}.wav`)])),
  ...(only && only !== 'story' ? [] : sceneClipLines().map((l): [string, string, string] => [l.id, l.kana, join(CHOSEN_STORY, `${l.id}.wav`)])),
];

const missing: string[] = [];
let done = 0;
for (const [id, label, wav] of jobs) {
  const out = join(OVERRIDES, `${id}.mp3`);
  if (remove) {
    rmSync(out, { force: true });
    done++;
    continue;
  }
  if (!existsSync(wav)) {
    // A word or sentence without a chosen take keeps the generated clip underneath.
    if (label === 'word' || label === 'sentence') rmSync(out, { force: true });
    missing.push(`${id} (${label})`);
    continue;
  }
  encode(wav, out, PROCESSING);
  done++;
}
console.log(remove ? `Removed ${done} overrides.` : `Wrote ${done} of ${jobs.length} overrides.`);
if (missing.length) {
  console.log(`No chosen clip for: ${missing.join(', ')}`);
  process.exitCode = 1;
}

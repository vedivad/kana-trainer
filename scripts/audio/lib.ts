// Pure helpers for scripts/gen-audio.ts (unit-tested in lib.test.ts).
import { createHash } from 'node:crypto';
import { hiraganaToKatakana } from '../../src/engine/script.ts';
import type { Kana, Sentence, Word } from '../../src/types.ts';

/**
 * The voice (CLAUDE.md §8), picked by ear in the audition. Free for commercial and
 * non-commercial use with this credit; use involving a company needs prior approval
 * from the voice's provider (ななはぴ).
 */
export const VOICE = { name: '青山龍星', styleId: 13, credit: 'VOICEVOX:青山龍星' } as const;

/** Synthesis parameters applied to every clip (slightly slow and clear for learners). */
export const SYNTHESIS = {
  speedScale: 0.85,
  prePhonemeLength: 0.05,
  postPhonemeLength: 0.15,
  outputSamplingRate: 24000,
  outputStereo: false,
} as const;

/**
 * Post-processing applied to the engine's output before encoding: an ffmpeg
 * filter chain, then peak normalization (so every clip plays at a similar
 * volume) and mono MP3 encoding.
 */
export interface Processing {
  filters: string;
  peakDb: number;
  bitrate: string;
}

/** The processing used for the app's clips. Compare alternatives with `npm run audio:audition`. */
export const PROCESSING: Processing = { filters: '', peakDb: -1, bitrate: '96k' };

/**
 * Text to synthesize for a kana. Always the katakana spelling: the engine
 * reads a lone hiragana は / へ as the particles "wa" / "e", while katakana is
 * read literally (and both scripts sound the same).
 */
export function clipTextForKana(kana: Kana): string {
  return hiraganaToKatakana(kana.char);
}

interface Mora {
  consonant?: string | null;
  vowel: string;
}

/** The engine's reading of an audio query, as romaji-like text ("ha", "sha", "n", "kitte"). */
export function readingOf(query: { accent_phrases: { moras: Mora[]; pause_mora?: Mora | null }[] }): string {
  const moras = query.accent_phrases.flatMap((ap) => ap.moras);
  return moras
    .map((m, i) => {
      // っ is a "cl" mora: double the next consonant (t before ch), as in Hepburn.
      if (m.vowel === 'cl') {
        const next = moras[i + 1]?.consonant ?? '';
        return next.startsWith('ch') ? 't' : next.slice(0, 1);
      }
      return `${m.consonant ?? ''}${m.vowel}`;
    })
    .join('')
    .replace(/N/g, 'n') // ん
    .toLowerCase(); // devoiced vowels are upper-case (e.g. "tsU")
}

/** Whether the engine read the text as the expected romaji (strict; used for kana). */
export function readingMatches(reading: string, romaji: string): boolean {
  return reading === romaji.replace(/'/g, '');
}

/**
 * Word readings: like readingMatches, but a lengthened vowel counts as its
 * literal spelling. The engine reads がっこう as "gakkoo" and may read
 * とけい as "tokee", which is the correct pronunciation of "gakkou"/"tokei".
 */
export function wordReadingMatches(reading: string, romaji: string): boolean {
  const norm = (s: string) => s.replace(/'/g, '').replace(/ou/g, 'oo').replace(/ei/g, 'ee');
  return norm(reading) === norm(romaji);
}

const sha = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

/** Key of the engine's raw output: changes with the text, voice or synthesis settings. */
export function synthHash(text: string, styleId: number = VOICE.styleId): string {
  return sha({ text, voice: styleId, SYNTHESIS });
}

/** Cache key of a finished clip: a clip is regenerated when its raw audio or processing changes. */
export function clipHash(text: string, processing: Processing = PROCESSING): string {
  return sha({ synth: synthHash(text), processing });
}

export interface ClipEntry {
  id: string;
  /** What the learner sees (kana char or word). */
  display: string;
  romaji: string;
  /** Text sent to the engine. */
  text: string;
  /** Engine reading, or null for overrides. */
  reading: string | null;
  /** Whether the reading matched the romaji (null for overrides). */
  readingOk: boolean | null;
  file: string;
  override: boolean;
  group: string;
}

/** A Markdown checklist for listening to every clip (CLAUDE.md §8). */
export function buildChecklist(entries: readonly ClipEntry[], meta: { engine: string; date: string }): string {
  const flagged = entries.filter((e) => e.readingOk === false);
  const lines = [
    '# Audio QA checklist',
    '',
    `Voice: ${VOICE.credit} (style ${VOICE.styleId}), VOICEVOX engine ${meta.engine}. Generated ${meta.date}.`,
    '',
    'Listen to every clip and tick it off. If one sounds wrong, put a replacement at',
    '`public/audio/overrides/<id>.mp3` and run `npm run gen:audio -- --manifest-only`; overrides take precedence.',
    '',
    '## Flagged by the reading check',
    '',
    flagged.length === 0
      ? 'None: the engine read every clip as its expected romaji.'
      : flagged.map((e) => `- [ ] \`${e.id}\` ${e.display}: expected \`${e.romaji}\`, engine read \`${e.reading}\``).join('\n'),
    '',
  ];
  const groups = [...new Set(entries.map((e) => e.group))];
  for (const group of groups) {
    lines.push(`## ${group}`, '', '| ✓ | id | shown | romaji | engine reading | file |', '|---|---|---|---|---|---|');
    for (const e of entries.filter((x) => x.group === group)) {
      const reading = e.override ? '(override)' : (e.reading ?? '');
      const flag = e.readingOk === false ? ' ⚠' : '';
      lines.push(`| [ ] | \`${e.id}\` | ${e.display} | ${e.romaji} | ${reading}${flag} | [${e.file}](../public/${e.file}) |`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

/** Your own recordings (`npm run audio:record`): cleanup before the usual PROCESSING. */
export const RECORDING = {
  /** Rumble below this goes (desk knocks, mic handling). */
  highpassHz: 70,
  /** Silence is anything this far below the take's peak (relative, so mic gain doesn't matter). */
  silenceBelowPeakDb: 35,
  /** Never treat anything louder than this as silence. */
  silenceFloorDb: -60,
  /** Takes shorter than this after trimming are treated as "nothing heard". */
  minSeconds: 0.12,
} as const;

/**
 * ffmpeg filters for a recording whose loudest point is `peakDb`: remove rumble,
 * trim leading and trailing silence, then pad like the generated clips
 * (SYNTHESIS pre/post phoneme lengths), so takes start and end the same way.
 */
export function recordingFilters(peakDb: number): string {
  const threshold = Math.max(peakDb - RECORDING.silenceBelowPeakDb, RECORDING.silenceFloorDb).toFixed(1);
  const trim = `silenceremove=start_periods=1:start_threshold=${threshold}dB:start_silence=0.02`;
  return [
    `highpass=f=${RECORDING.highpassHz}`,
    trim,
    'areverse',
    trim,
    'areverse',
    `adelay=${Math.round(SYNTHESIS.prePhonemeLength * 1000)}:all=1`,
    `apad=pad_dur=${SYNTHESIS.postPhonemeLength}`,
  ].join(',');
}

/** Something to record: a kana pair (one clip for あ and ア), a word or a sentence. */
export interface RecordItem {
  /** Every clip id the take is saved under. */
  ids: string[];
  group: 'Kana' | 'Hiragana words' | 'Katakana words' | 'Hiragana sentences' | 'Katakana sentences';
  display: string;
  romaji: string;
  meaning?: string;
  kanji?: string;
}

export function recordItems(kana: readonly Kana[], words: readonly Word[], sentences: readonly Sentence[] = []): RecordItem[] {
  const byId = new Map(kana.map((k) => [k.id, k]));
  const kanaItems: RecordItem[] = [];
  for (const k of kana) {
    if (k.script === 'hiragana') {
      const pair = byId.get(`k-${k.id.slice(2)}`);
      kanaItems.push({ ids: pair ? [k.id, pair.id] : [k.id], group: 'Kana', display: pair ? `${k.char} ${pair.char}` : k.char, romaji: k.romaji });
    } else if (!byId.has(`h-${k.id.slice(2)}`)) {
      kanaItems.push({ ids: [k.id], group: 'Kana', display: k.char, romaji: k.romaji });
    }
  }
  const wordItems = words.map(
    (w): RecordItem => ({
      ids: [w.id],
      group: w.script === 'hiragana' ? 'Hiragana words' : 'Katakana words',
      display: w.kana,
      romaji: w.romaji,
      meaning: w.meaning,
      ...(w.kanji ? { kanji: w.kanji } : {}),
    }),
  );
  const sentenceItems = sentences.map(
    (s): RecordItem => ({
      ids: [s.id],
      group: s.script === 'hiragana' ? 'Hiragana sentences' : 'Katakana sentences',
      display: s.kana,
      romaji: s.romaji,
      meaning: s.meaning,
      kanji: s.kanji,
    }),
  );
  return [...kanaItems, ...wordItems, ...sentenceItems];
}

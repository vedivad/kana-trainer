// Pure helpers for scripts/gen-audio.ts (unit-tested in lib.test.ts).
import { createHash } from 'node:crypto';
import { hiraganaToKatakana } from '../../src/engine/script.ts';
import type { Kana } from '../../src/types.ts';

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

/** The engine's reading of an audio query, as romaji-like text ("ha", "sha", "n"). */
export function readingOf(query: { accent_phrases: { moras: Mora[]; pause_mora?: Mora | null }[] }): string {
  return query.accent_phrases
    .flatMap((ap) => ap.moras)
    .map((m) => `${m.consonant ?? ''}${m.vowel}`)
    .join('')
    .replace(/N/g, 'n') // ん
    .toLowerCase(); // devoiced vowels are upper-case (e.g. "tsU")
}

/** Whether the engine read the text as the expected romaji. */
export function readingMatches(reading: string, romaji: string): boolean {
  return reading === romaji.replace(/'/g, '');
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
  file: string;
  override: boolean;
  group: string;
}

/** A Markdown checklist for listening to every clip (CLAUDE.md §8). */
export function buildChecklist(entries: readonly ClipEntry[], meta: { engine: string; date: string }): string {
  const flagged = entries.filter((e) => !e.override && e.reading !== null && !readingMatches(e.reading, e.romaji));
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
      const flag = !e.override && e.reading !== null && !readingMatches(e.reading, e.romaji) ? ' ⚠' : '';
      lines.push(`| [ ] | \`${e.id}\` | ${e.display} | ${e.romaji} | ${reading}${flag} | [${e.file}](../public/${e.file}) |`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

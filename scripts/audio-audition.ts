// Builds a local page for comparing voices and processing variants by ear.
//
//   npm run audio:audition      # then open audition/index.html in a browser
//   npm run audio:audition -- --jobs   # print the samples as [{id, text}] for the outside voice scripts
//
// Uses the cached raw engine output (.cache/audio); the VOICEVOX engine is
// only needed for samples that were never generated. To adopt a voice, set
// VOICE in scripts/audio/lib.ts; to adopt a variant, copy its settings into
// PROCESSING. Then run `npm run gen:audio`.
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { KANA, getKana } from '../src/data/kana.ts';
import { PROCESSING, type Processing, VOICE, clipTextForKana } from './audio/lib.ts';
import { Engine, ROOT, encode } from './audio/render.ts';

const OUT = join(ROOT, 'audition');

/** A spread of sounds that tend to reveal problems: vowels, sibilants, ん, combos, extended katakana. */
const SAMPLES = ['h-a', 'h-i', 'h-u', 'h-e', 'h-o', 'h-ka', 'h-shi', 'h-su', 'h-tsu', 'h-chi', 'h-fu', 'h-ha', 'h-ra', 'h-n', 'h-kya', 'h-sho', 'h-pyu', 'k-vu', 'k-fa', 'k-ti'];

/** Voices whose terms allow commercial and non-commercial use with the credit "VOICEVOX:<name>". */
const VOICES = [
  { styleId: 14, name: '冥鳴ひまり', reading: 'Meimei Himari', voice: 'female' },
  { styleId: 8, name: '春日部つむぎ', reading: 'Kasukabe Tsumugi', voice: 'female' },
  { styleId: 16, name: '九州そら', reading: 'Kyūshū Sora', voice: 'female' },
  { styleId: 107, name: '東北ずん子', reading: 'Tōhoku Zunko', voice: 'female' },
  { styleId: 46, name: '小夜/SAYO', reading: 'Sayo', voice: 'female' },
  { styleId: 11, name: '玄野武宏', reading: 'Kurono Takehiro', voice: 'male' },
  { styleId: 13, name: '青山龍星', reading: 'Aoyama Ryūsei', voice: 'male, deep, current' },
  { styleId: 21, name: '剣崎雌雄', reading: 'Kenzaki Mesuo', voice: 'male' },
  { styleId: 52, name: '雀松朱司', reading: 'Wakamatsu Akashi', voice: 'male' },
  { styleId: 53, name: '麒ヶ島宗麟', reading: 'Kigashima Sōrin', voice: 'male, mature' },
];

/**
 * Kokoro (Apache-2.0) Japanese voices, rendered separately into .cache/kokoro/<voice>/<id>.wav
 * (see scripts/kokoro/). Shown when present; grades are from Kokoro's own VOICES.md.
 */
const KOKORO_DIR = join(ROOT, '.cache/kokoro');
const KOKORO = [
  { id: 'jf_alpha', voice: 'female, grade C+' },
  { id: 'jf_gongitsune', voice: 'female, grade C' },
  { id: 'jf_nezumi', voice: 'female, grade C−' },
  { id: 'jf_tebukuro', voice: 'female, grade C' },
  { id: 'jm_kumo', voice: 'male, grade C−' },
].filter((v) => existsSync(join(KOKORO_DIR, v.id)));

/**
 * Qwen3-TTS (Apache-2.0) voices, rendered separately into .cache/qwen3tts/<voice>/<id>.wav
 * (see scripts/qwen3tts/). Shown when present.
 */
const QWEN_DIR = join(ROOT, '.cache/qwen3tts');
const QWEN = [
  { id: 'ono_anna', title: 'Ono_Anna', voice: 'preset, female' },
  { id: 'ono_anna_clear', title: 'Ono_Anna, clear', voice: 'asked to speak slowly and clearly' },
  { id: 'designed_teacher', title: 'Designed', voice: 'described as a calm male teacher' },
].filter((v) => existsSync(join(QWEN_DIR, v.id)));

/** Outside voices: raw clips in <dir>/<voice id>/<sample>.wav, encoded into audition/<prefix>-<voice id>/. */
const OUTSIDE = [
  { prefix: 'kokoro', dir: KOKORO_DIR, voices: KOKORO },
  { prefix: 'qwen', dir: QWEN_DIR, voices: QWEN },
];

/** Neutral processing for comparing voices: no filtering, generous bitrate. */
const CLEAN: Processing = { filters: '', peakDb: -1, bitrate: '96k' };

interface Variant extends Processing {
  id: string;
  name: string;
  description: string;
}

const VARIANTS: Variant[] = [
  { id: 'current', name: 'Current', description: 'What the app uses now.', ...PROCESSING },
  { id: 'clean', name: 'Clean', description: 'Unfiltered, higher bitrate.', ...CLEAN },
  { id: 'soft', name: 'Soft', description: '−3 dB above 5 kHz.', filters: 'highshelf=f=5000:g=-3,lowpass=f=10000', peakDb: -1, bitrate: '96k' },
  { id: 'softer', name: 'Softer', description: '−6 dB above 3.5 kHz.', filters: 'highshelf=f=3500:g=-6,lowpass=f=8000', peakDb: -1, bitrate: '96k' },
  {
    id: 'warm',
    name: 'Warm',
    description: 'Dampened highs, a touch of low end.',
    filters: 'highshelf=f=4500:g=-4,lowshelf=f=200:g=2,lowpass=f=9000',
    peakDb: -1,
    bitrate: '96k',
  },
  {
    id: 'room',
    name: 'Room',
    description: 'Soft plus a subtle sense of space.',
    filters: 'highshelf=f=5000:g=-3,lowpass=f=10000,aecho=0.9:0.6:20|35:0.10|0.05',
    peakDb: -1,
    bitrate: '96k',
  },
];

interface Column {
  dir: string;
  title: string;
  subtitle: string;
}

function table(columns: Column[]): string {
  const head = columns.map((c) => `<th scope="col"><strong>${c.title}</strong><small>${c.subtitle}</small></th>`).join('');
  const rows = SAMPLES.map((id) => {
    const k = getKana(id);
    const cells = columns
      .map((c) => `<td><button data-src="${c.dir}/${id}.mp3" aria-label="${k.romaji}, ${c.title}">▶</button></td>`)
      .join('');
    return `<tr><th scope="row"><span class="kana">${k.char}</span> ${k.romaji} <button class="row">▶ all</button></th>${cells}</tr>`;
  }).join('\n');
  return `<div class="wrap"><table><thead><tr><th></th>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function page(): string {
  const voices = table(VOICES.map((v) => ({ dir: `voice-${v.styleId}`, title: v.name, subtitle: `${v.reading} · ${v.voice}` })));
  const kokoro = KOKORO.length
    ? `<h2>Kokoro voices</h2>
  <p>Kokoro, an open-source (Apache-2.0) voice model, unprocessed and at equal loudness. Its maintainers grade the Japanese
  voices C+ to C−.</p>
  ${table(KOKORO.map((v) => ({ dir: `kokoro-${v.id}`, title: v.id, subtitle: v.voice })))}`
    : '';
  const qwen = QWEN.length
    ? `<h2>Qwen3-TTS voices</h2>
  <p>Qwen3-TTS, an open-source (Apache-2.0) voice model from Alibaba, unprocessed and at equal loudness. It has one
  Japanese preset voice; the designed voice is made from a written description.</p>
  ${table(QWEN.map((v) => ({ dir: `qwen-${v.id}`, title: v.title, subtitle: v.voice })))}`
    : '';
  const variants = table(VARIANTS.map((v) => ({ dir: v.id, title: v.name, subtitle: v.description })));
  const all = (['hiragana', 'katakana'] as const)
    .map(
      (script) =>
        `<h3>${script}</h3><div class="grid">${KANA.filter((k) => k.script === script)
          .map((k) => `<button data-src="../public/audio/${k.id}.mp3" title="${k.romaji}"><span class="kana">${k.char}</span><small>${k.romaji}</small></button>`)
          .join('')}</div>`,
    )
    .join('');

  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kana Trainer · audio audition</title>
<style>
  :root { color-scheme: light dark; --bg: #fafaf9; --fg: #1c1917; --muted: #78716c; --line: #e7e5e4; --accent: #be123c; --hi: #fde68a; }
  @media (prefers-color-scheme: dark) { :root { --bg: #1c1917; --fg: #f5f5f4; --muted: #a8a29e; --line: #44403c; --accent: #fb7185; --hi: #854d0e; } }
  body { margin: 0; padding: 24px 16px 64px; background: var(--bg); color: var(--fg); font: 15px/1.5 system-ui, sans-serif; }
  main { max-width: 1200px; margin: 0 auto; }
  h1 { font-size: 1.4rem; margin: 0 0 4px; }
  h2 { margin-top: 40px; }
  p { color: var(--muted); max-width: 75ch; }
  .wrap { overflow-x: auto; }
  table { border-collapse: collapse; width: 100%; min-width: 900px; }
  th, td { border-bottom: 1px solid var(--line); padding: 8px 6px; text-align: center; vertical-align: middle; }
  thead th { vertical-align: bottom; }
  thead small, .grid small { display: block; font-weight: normal; color: var(--muted); font-size: 12px; }
  tbody th { text-align: left; white-space: nowrap; font-weight: normal; }
  .kana { font-size: 1.6rem; font-family: 'Hiragino Sans', 'Noto Sans JP', sans-serif; margin-right: 6px; }
  button { font: inherit; color: inherit; background: none; border: 1px solid var(--line); border-radius: 8px; padding: 6px 12px; cursor: pointer; }
  button:hover { border-color: var(--accent); }
  button.playing { background: var(--hi); }
  button.row { font-size: 12px; margin-left: 8px; padding: 2px 8px; }
  .grid { display: flex; flex-wrap: wrap; gap: 6px; }
  .grid button { min-width: 64px; padding: 4px 8px; }
  .grid .kana { font-size: 1.4rem; margin: 0; }
</style>
<main>
  <h1>Audio audition</h1>
  <p>Click ▶ to hear one version, or <strong>▶ all</strong> to hear a sound in every column back to back (the playing
  cell is highlighted). Headphones help. Tell me which voice and which processing you prefer.</p>

  <h2>VOICEVOX voices</h2>
  <p>The same sounds in ten VOICEVOX voices, unprocessed, at equal loudness. All allow free commercial and
  non-commercial use with the credit “VOICEVOX:&lt;name&gt;”.</p>
  ${voices}

  ${kokoro}

  ${qwen}

  <h2>Processing</h2>
  <p>Ways to soften the current voice (${VOICE.credit}), at equal loudness. Processing applies to whichever voice is chosen.</p>
  ${variants}

  <h2>All current clips</h2>
  <p>Every clip the app uses right now.</p>
  ${all}
</main>
<script>
  const audio = new Audio();
  let queue = [];
  const mark = (btn) => { document.querySelectorAll('.playing').forEach((b) => b.classList.remove('playing')); btn?.classList.add('playing'); };
  const play = (btn) => { mark(btn); audio.src = btn.dataset.src; audio.play(); };
  audio.addEventListener('ended', () => {
    mark(null);
    const next = queue.shift();
    if (next) setTimeout(() => play(next), 450);
  });
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.classList.contains('row')) {
      queue = [...btn.closest('tr').querySelectorAll('td button')];
      play(queue.shift());
    } else if (btn.dataset.src) {
      queue = [];
      play(btn);
    }
  });
</script>
</html>
`;
}

async function main() {
  rmSync(OUT, { recursive: true, force: true });
  const engine = new Engine();
  let done = 0;
  for (const id of SAMPLES) {
    const text = clipTextForKana(getKana(id));
    for (const v of VOICES) {
      const { wav } = await engine.wav(text, v.styleId);
      encode(wav, join(OUT, `voice-${v.styleId}`, `${id}.mp3`), CLEAN);
    }
    const { wav } = await engine.wav(text);
    for (const v of VARIANTS) encode(wav, join(OUT, v.id, `${id}.mp3`), v);
    for (const group of OUTSIDE) {
      for (const v of group.voices) {
        const raw = join(group.dir, v.id, `${id}.wav`);
        if (existsSync(raw)) encode(raw, join(OUT, `${group.prefix}-${v.id}`, `${id}.mp3`), CLEAN);
      }
    }
    process.stdout.write(`\r${++done}/${SAMPLES.length} samples`);
  }
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'index.html'), page());
  console.log(`\nWrote ${SAMPLES.length} samples × ${VOICES.length} voices and ${VARIANTS.length} variants. Open audition/index.html.`);
}

if (process.argv.includes('--jobs')) {
  console.log(JSON.stringify(SAMPLES.map((id) => ({ id, text: clipTextForKana(getKana(id)) }))));
} else {
  await main();
}

// Builds a local page for comparing audio processing variants by ear.
//
//   npm run audio:audition      # then open audition/index.html in a browser
//
// Uses the cached raw engine output (.cache/audio); the VOICEVOX engine is
// only needed for samples that were never generated. To adopt a variant,
// copy its settings into PROCESSING in scripts/audio/lib.ts and run
// `npm run gen:audio`.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { KANA, getKana } from '../src/data/kana.ts';
import { PROCESSING, type Processing, VOICE, clipTextForKana } from './audio/lib.ts';
import { Engine, ROOT, encode } from './audio/render.ts';

const OUT = join(ROOT, 'audition');

interface Variant extends Processing {
  id: string;
  name: string;
  description: string;
}

const VARIANTS: Variant[] = [
  { id: 'current', name: 'Current', description: 'What the app uses now.', ...PROCESSING },
  { id: 'clean', name: 'Clean', description: 'Unfiltered, higher bitrate: shows whether compression causes the rawness.', filters: '', peakDb: -1, bitrate: '96k' },
  {
    id: 'soft',
    name: 'Soft',
    description: 'Slight high-frequency dampening (−3 dB above 5 kHz).',
    filters: 'highshelf=f=5000:g=-3,lowpass=f=10000',
    peakDb: -1,
    bitrate: '96k',
  },
  {
    id: 'softer',
    name: 'Softer',
    description: 'More dampening (−6 dB above 3.5 kHz).',
    filters: 'highshelf=f=3500:g=-6,lowpass=f=8000',
    peakDb: -1,
    bitrate: '96k',
  },
  {
    id: 'warm',
    name: 'Warm',
    description: 'Dampened highs plus a touch of low end.',
    filters: 'highshelf=f=4500:g=-4,lowshelf=f=200:g=2,lowpass=f=9000',
    peakDb: -1,
    bitrate: '96k',
  },
  {
    id: 'room',
    name: 'Room',
    description: 'Soft plus a very subtle sense of space.',
    filters: 'highshelf=f=5000:g=-3,lowpass=f=10000,aecho=0.9:0.6:20|35:0.10|0.05',
    peakDb: -1,
    bitrate: '96k',
  },
];

/** A spread of sounds that tend to reveal harshness: vowels, sibilants, ん, combos, extended katakana. */
const SAMPLES = ['h-a', 'h-i', 'h-u', 'h-e', 'h-o', 'h-ka', 'h-shi', 'h-su', 'h-tsu', 'h-chi', 'h-fu', 'h-ha', 'h-ra', 'h-n', 'h-kya', 'h-sho', 'h-pyu', 'k-vu', 'k-fa', 'k-ti'];

function page(): string {
  const head = VARIANTS.map((v) => `<th scope="col"><strong>${v.name}</strong><small>${v.description}</small></th>`).join('');
  const rows = SAMPLES.map((id) => {
    const k = getKana(id);
    const cells = VARIANTS.map(
      (v) => `<td><button data-src="${v.id}/${id}.mp3" aria-label="${k.romaji}, ${v.name}">▶</button></td>`,
    ).join('');
    return `<tr><th scope="row"><span class="kana">${k.char}</span> ${k.romaji} <button class="row" data-row="${id}">▶ all</button></th>${cells}</tr>`;
  }).join('\n');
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
  main { max-width: 1100px; margin: 0 auto; }
  h1 { font-size: 1.4rem; margin: 0 0 4px; }
  p { color: var(--muted); max-width: 70ch; }
  .wrap { overflow-x: auto; }
  table { border-collapse: collapse; width: 100%; min-width: 720px; }
  th, td { border-bottom: 1px solid var(--line); padding: 8px; text-align: center; vertical-align: middle; }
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
  <p>Voice ${VOICE.credit}. Click ▶ to hear one version, or <strong>▶ all</strong> to hear a sound in every version back to back
  (the playing cell is highlighted). Headphones help. When you've picked one, say which and I'll apply it to every clip.</p>
  <div class="wrap"><table>
    <thead><tr><th></th>${head}</tr></thead>
    <tbody>${rows}</tbody>
  </table></div>
  <h2>All current clips</h2>
  <p>Every clip the app uses right now, to listen through the whole set.</p>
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
    if (btn.dataset.row) {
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
  for (const id of SAMPLES) {
    const { wav } = await engine.wav(clipTextForKana(getKana(id)));
    for (const v of VARIANTS) {
      mkdirSync(join(OUT, v.id), { recursive: true });
      encode(wav, join(OUT, v.id, `${id}.mp3`), v);
    }
  }
  writeFileSync(join(OUT, 'index.html'), page());
  console.log(`Wrote ${SAMPLES.length} samples × ${VARIANTS.length} variants. Open audition/index.html in a browser.`);
}

await main();

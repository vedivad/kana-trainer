# The pieces spoken times are put together from (12 hours, 59 minutes, はん, ごぜん, ごご, まえ, です) with
# Qwen3-TTS (Ono_Anna): four per clip as a flat word list, cut apart at the longest pauses. Several takes; per
# piece the take named in PICKS is used (all were chosen by ear), else the one of fitting length closest to
# the kana clips' pitch.
# Writes .cache/qwen3tts/times/ (takes, and index.html to hear them, choose among them and copy the choices
# as text) and .cache/qwen3tts/chosen-times/<id>.wav for scripts/qwen3tts/apply.ts.
#
#   node -e "import('./src/engine/clock.ts').then(m => require('fs').writeFileSync('.cache/qwen3tts/times.json', JSON.stringify(m.timeClipPieces())))"
#   .cache/qwen3tts/venv/bin/python scripts/qwen3tts/times.py
import json, os
import numpy as np
import soundfile as sf
import torch
from qwen_tts import Qwen3TTSModel

from cut import clips, pitch, split_into

OUT = '.cache/qwen3tts/times'
CHOSEN_DIR = '.cache/qwen3tts/chosen-times'
JOBS = json.load(open('.cache/qwen3tts/times.json'))  # [{id, kana, romaji}]
PER_CLIP = 4
FIRST_SEED, MIN_TAKES, MAX_TAKES = 7, 4, 10
TARGET_HZ = 250
# Flat on purpose: the pieces are played one after another, like a station announcement.
INSTRUCTION = 'Monotone, without emotion. Say each word once, slowly and clearly. Pause after every word.'
# The take of every piece, by piece id, all settled by ear on the review page (changes there are pasted back
# and recorded here). A piece missing here would be chosen automatically, by pitch.
PICKS = {
    't-h1': 10, 't-h2': 9, 't-h3': 10, 't-h4': 9, 't-h5': 10, 't-h6': 7, 't-h7': 209, 't-h8': 15,
    't-h9': 8, 't-h10': 7, 't-h11': 7, 't-h12': 7, 't-m1': 8, 't-m2': 8, 't-m3': 8, 't-m4': 8,
    't-m5': 10, 't-m6': 10, 't-m7': 10, 't-m8': 7, 't-m9': 10, 't-m10': 7, 't-m11': 7, 't-m12': 9,
    't-m13': 8, 't-m14': 7, 't-m15': 10, 't-m16': 7, 't-m17': 7, 't-m18': 7, 't-m19': 8, 't-m20': 8,
    't-m21': 9, 't-m22': 9, 't-m23': 10, 't-m24': 8, 't-m25': 10, 't-m26': 7, 't-m27': 9, 't-m28': 9,
    't-m29': 10, 't-m30': 9, 't-m31': 10, 't-m32': 8, 't-m33': 7, 't-m34': 8, 't-m35': 10, 't-m36': 10,
    't-m37': 10, 't-m38': 9, 't-m39': 9, 't-m40': 10, 't-m41': 10, 't-m42': 9, 't-m43': 8, 't-m44': 10,
    't-m45': 7, 't-m46': 8, 't-m47': 9, 't-m48': 8, 't-m49': 7, 't-m50': 10, 't-m51': 7, 't-m52': 10,
    't-m53': 10, 't-m54': 10, 't-m55': 10, 't-m56': 9, 't-m57': 7, 't-m58': 7, 't-m59': 7, 't-desu': 10,
    't-han': 8, 't-gozen': 8, 't-gogo': 9, 't-mae': 9,
}
# Pieces that need more to choose from. MORE: render the kana takes of the piece's clip up to this seed.
# VARIANTS: the piece written another way (the rest of its clip unchanged); variant k's takes are numbered
# 100 * (k + 1) + seed. しちじ came out as "shiji" in its first takes; the one chosen is from シチジ.
MORE = {'t-h7': 16}
VARIANTS = {'t-h7': ['七時', 'シチジ']}
VARIANT_SEEDS = range(7, 11)
# Silence around a piece: short, since the app plays them back to back.
LEAD, TAIL = 0.02, 0.06


def moras(kana):
    return sum(1 for c in kana if c not in ' ゃゅょ')


def plausible(seconds, kana):
    m = moras(kana)
    return 0.09 * m + 0.1 <= seconds <= 0.3 * m + 0.9


# Hours, minutes and the rest stay among their own kind; です fills the last minutes clip.
order = sorted(JOBS, key=lambda j: (0 if j['id'].startswith('t-h') and j['id'] != 't-han' else 1 if j['id'].startswith('t-m') and j['id'] != 't-mae' else 2 if j['id'] == 't-desu' else 3))
GROUPS = [order[i : i + PER_CLIP] for i in range(0, len(order), PER_CLIP)]

os.makedirs(OUT, exist_ok=True)
os.makedirs(CHOSEN_DIR, exist_ok=True)
model = None


def take(group, path, seed, texts):
    """One take of a clip, cut into its pieces: [(clip, seconds, fits)], or None if it didn't come apart."""
    global model
    if os.path.exists(path):
        audio, sr = sf.read(path, dtype='float32')
    else:
        if model is None:
            model = Qwen3TTSModel.from_pretrained('Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice', device_map='cuda:0', dtype=torch.bfloat16)
        torch.manual_seed(seed)
        wavs, sr = model.generate_custom_voice(
            text=''.join(f'「{t}」。' for t in texts), language='Japanese', speaker='Ono_Anna', instruct=INSTRUCTION, max_new_tokens=600
        )
        audio = np.asarray(wavs[0], dtype=np.float32)
        sf.write(path, audio, sr)
    spans = split_into(audio, sr, len(group))
    if spans is None:
        return None, sr
    cut = clips(audio, sr, spans)
    return [(c, len(c) / sr, plausible(len(c) / sr, j['kana'])) for c, j in zip(cut, group)], sr


chosen = {}  # id -> (take, seconds, hz) or None
fitting = {}  # id -> [(take, seconds, hz)]
for index, group in enumerate(GROUPS):
    candidates = {j['id']: [] for j in group}
    ids = [j['id'] for j in group]
    # Render at least MIN_TAKES, on until every piece has a fitting take, and as far as MORE and PICKS ask.
    last = max([FIRST_SEED + MIN_TAKES - 1] + [MORE[i] for i in ids if i in MORE] + [PICKS[i] for i in ids if PICKS.get(i, 0) < 100 and i in PICKS])
    for seed in range(FIRST_SEED, FIRST_SEED + MAX_TAKES):
        if seed > last and all(candidates.values()):
            break
        result, sr = take(group, f'{OUT}/group{index:02d}-take{seed}.wav', seed, [j['kana'] for j in group])
        for j, (clip, seconds, fits) in zip(group, result or []):
            if fits:
                candidates[j['id']].append((seed, clip, seconds, pitch(clip, sr)))
    for at, j in enumerate(group):
        for k, text in enumerate(VARIANTS.get(j['id'], [])):
            for seed in VARIANT_SEEDS:
                texts = [text if x is j else x['kana'] for x in group]
                result, sr = take(group, f'{OUT}/group{index:02d}-v{at}{k}-take{seed}.wav', seed, texts)
                if result and result[at][2]:
                    clip, seconds, _ = result[at]
                    candidates[j['id']].append((100 * (k + 1) + seed, clip, seconds, pitch(clip, sr)))
    for j in group:
        options = candidates[j['id']]
        for n, clip, _, _ in options:
            sf.write(f'{OUT}/{j["id"]}-take{n}.wav', clip, sr)
        fitting[j['id']] = [(n, sec, hz) for n, _, sec, hz in options]
        picked = [o for o in options if o[0] == PICKS.get(j['id'])]
        if not options:
            chosen[j['id']] = None
            continue
        n, clip, seconds, hz = picked[0] if picked else min(options, key=lambda o: abs(np.log2(max(o[3], 1) / TARGET_HZ)))
        padded = np.concatenate([np.zeros(int(LEAD * sr), dtype=np.float32), clip, np.zeros(int(TAIL * sr), dtype=np.float32)])
        sf.write(f'{CHOSEN_DIR}/{j["id"]}.wav', padded, sr)
        chosen[j['id']] = (n, seconds, hz)
    print('GRP', f'{index + 1}/{len(GROUPS)}', ' '.join(j['kana'] for j in group), 'missing', [j['id'] for j in group if chosen[j['id']] is None], flush=True)

unmet = [i for i, n in PICKS.items() if not chosen.get(i) or chosen[i][0] != n]
if unmet:
    print('RES picks without such a take:', unmet, flush=True)
missing = [i for i, c in chosen.items() if c is None]
hz = [c[2] for c in chosen.values() if c]
print('RES', len(JOBS) - len(missing), 'of', len(JOBS), 'pieces have a fitting take; missing:', missing, flush=True)
print('RES pitch', f'{np.percentile(hz, 10):.0f}-{np.percentile(hz, 90):.0f} Hz, median {np.median(hz):.0f}', flush=True)

# The review page: every piece with all its fitting takes to play and choose from, whole times played with the
# current choices, and the choices as text to paste back (they then go into PICKS).
EXAMPLES = [
    ('4:00', ['t-h4', 't-desu']),
    ('7:30', ['t-h7', 't-han', 't-desu']),
    ('4:15', ['t-h4', 't-m15', 't-desu']),
    ('9:06', ['t-h9', 't-m6', 't-desu']),
    ('3:00 p.m.', ['t-gogo', 't-h3', 't-desu']),
    ('9:15 a.m.', ['t-gozen', 't-h9', 't-m15', 't-desu']),
    ('6:55', ['t-h7', 't-m5', 't-mae', 't-desu']),
    ('12:48', ['t-h12', 't-m48', 't-desu']),
]


data = {
    'pieces': [
        {
            'id': j['id'],
            'kana': j['kana'],
            'romaji': j['romaji'],
            'chosen': chosen[j['id']][0] if chosen[j['id']] else None,
            'settled': j['id'] in PICKS and bool(chosen[j['id']]) and chosen[j['id']][0] == PICKS[j['id']],
            'takes': [{'n': n, 'hz': round(hz), 's': round(sec, 2)} for n, sec, hz in sorted(fitting[j['id']])],
            'written': {str(100 * (k + 1)): text for k, text in enumerate(VARIANTS.get(j['id'], []))},
        }
        for j in order
    ],
    'examples': [{'label': l, 'ids': ids} for l, ids in EXAMPLES],
}
PAGE = r"""<!doctype html><meta charset="utf-8"><title>Qwen3-TTS time pieces</title>
<style>
body{font:15px system-ui;margin:24px 24px 190px;color-scheme:light dark;max-width:1000px}
h2{margin-top:28px}
.row{display:flex;gap:14px;align-items:center;padding:7px 0;border-top:1px solid #8884}
.name{width:230px;flex:none}.ja{font-size:1.25rem}small{opacity:.7;font-size:12px;display:block}
.takes{display:flex;flex-wrap:wrap;gap:6px}
button{font:inherit;border-radius:8px;border:1px solid #8888;background:none;color:inherit;cursor:pointer;padding:4px 10px}
.take{display:inline-flex;border:1px solid #8888;border-radius:8px;overflow:hidden}
.take button{border:0;border-radius:0;font-size:13px}
.take .use{border-left:1px solid #8886;opacity:.75}
.take.sel{border-color:#16a34a;background:#16a34a22}.take.sel .use{opacity:1;font-weight:600}
.take.playing{outline:2px solid #f59e0b}
.none.sel{border-color:#e11d48;background:#e11d4822}
.tag{font-size:11px;border:1px solid #8888;border-radius:99px;padding:0 7px;margin-left:6px;opacity:.75}
.tag.changed{border-color:#16a34a;color:#16a34a;opacity:1}
#bar{position:fixed;left:0;right:0;bottom:0;padding:12px 24px;background:Canvas;border-top:1px solid #8886;display:flex;gap:12px;align-items:flex-start}
#out{flex:1;height:120px;font:13px ui-monospace,monospace;padding:8px;border-radius:8px;border:1px solid #8888;background:none;color:inherit}
#bar div{display:flex;flex-direction:column;gap:8px;width:170px}
</style>
<h1>Qwen3-TTS, Ono_Anna: the time pieces</h1>
<p>For each piece: ▶ plays a take, <b>use</b> chooses it (green). “none” marks a piece where no take is right.
Rows tagged <span class="tag">settled</span> were already picked or heard as fine; you can still change them.
Your choices are kept in this browser. When you are done, press <b>Copy choices</b> below and paste the text into the chat.</p>
<h2>Put together, with your current choices</h2>
<p id="examples"></p>
<h2>Every piece</h2>
<div id="rows"></div>
<div id="bar"><textarea id="out" readonly></textarea><div><button id="copy">Copy choices</button><button id="reset">Undo my changes</button><small id="count"></small></div></div>
<script>
const DATA = __DATA__;
const KEY = 'kana-trainer:time-takes';
let picks = {};
try { picks = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch {}
const byId = Object.fromEntries(DATA.pieces.map(p => [p.id, p]));
// Choices for takes that no longer exist are dropped.
for (const [id, n] of Object.entries(picks)) if (!byId[id] || (n !== 'none' && !byId[id].takes.some(t => t.n === n))) delete picks[id];
const current = p => picks[p.id] ?? p.chosen;
const file = (p, n) => `${p.id}-take${n}.wav`;
const name = (p, n) => { const w = p.written[String(Math.floor(n / 100) * 100)]; return w ? `take ${n} · ${w}` : `take ${n}`; };

let run = 0;
const play = src => new Promise(done => { const a = new Audio(src); a.onended = done; a.onerror = done; a.play().catch(done); });
async function playAll(list, mark) {
  const mine = ++run;
  document.querySelectorAll('.playing').forEach(x => x.classList.remove('playing'));
  mark?.classList.add('playing');
  for (const src of list) { if (mine !== run) return; await play(src); }
  if (mine === run) mark?.classList.remove('playing');
}

function render() {
  const rows = document.getElementById('rows');
  rows.textContent = '';
  for (const p of DATA.pieces) {
    const row = document.createElement('div');
    row.className = 'row';
    const sel = current(p);
    const changed = picks[p.id] !== undefined && picks[p.id] !== p.chosen;
    row.innerHTML = `<div class="name"><span class="ja">${p.kana}</span>${changed ? '<span class="tag changed">changed</span>' : p.settled ? '<span class="tag">settled</span>' : ''}<small>${p.romaji} · ${p.id}</small></div>`;
    const takes = document.createElement('div');
    takes.className = 'takes';
    for (const t of p.takes) {
      const box = document.createElement('span');
      box.className = 'take' + (sel === t.n ? ' sel' : '');
      const listen = document.createElement('button');
      listen.textContent = `▶ ${name(p, t.n)}`;
      listen.title = `${t.s} s · ${t.hz} Hz`;
      listen.onclick = () => playAll([file(p, t.n)], box);
      const use = document.createElement('button');
      use.className = 'use';
      use.textContent = sel === t.n ? '✓' : 'use';
      use.onclick = () => choose(p, t.n);
      box.append(listen, use);
      takes.append(box);
    }
    const none = document.createElement('button');
    none.className = 'none' + (sel === 'none' ? ' sel' : '');
    none.textContent = 'none';
    none.onclick = () => choose(p, 'none');
    takes.append(none);
    row.append(takes);
    rows.append(row);
  }
  const ex = document.getElementById('examples');
  ex.textContent = '';
  for (const e of DATA.examples) {
    const b = document.createElement('button');
    b.innerHTML = `▶ ${e.label} <span class="ja">${e.ids.map(i => byId[i].kana).join(' ')}</span>`;
    b.style.margin = '3px';
    b.onclick = () => playAll(e.ids.map(i => byId[i]).filter(p => current(p) !== 'none' && current(p) !== null).map(p => file(p, current(p))), null);
    ex.append(b);
  }
  const changes = DATA.pieces.filter(p => picks[p.id] !== undefined && picks[p.id] !== p.chosen);
  const lines = changes.filter(p => picks[p.id] !== 'none').map(p => `${p.id} (${p.romaji}) take ${picks[p.id]}`);
  const none = changes.filter(p => picks[p.id] === 'none').map(p => `${p.id} (${p.romaji})`);
  document.getElementById('out').value =
    (lines.length ? lines.join('\n') : 'No changes: every piece keeps the take shown in green.') + (none.length ? `\nnone is right: ${none.join(', ')}` : '');
  document.getElementById('count').textContent = `${changes.length} changed of ${DATA.pieces.length}`;
}

function choose(p, n) {
  if (n === p.chosen) delete picks[p.id]; else picks[p.id] = n;
  try { localStorage.setItem(KEY, JSON.stringify(picks)); } catch {}
  const y = scrollY;
  render();
  scrollTo(0, y);
}

document.getElementById('copy').onclick = async e => {
  const out = document.getElementById('out');
  try { await navigator.clipboard.writeText(out.value); } catch { out.select(); document.execCommand('copy'); }
  e.target.textContent = 'Copied';
  setTimeout(() => (e.target.textContent = 'Copy choices'), 1500);
};
document.getElementById('reset').onclick = () => { picks = {}; try { localStorage.removeItem(KEY); } catch {} render(); };
render();
</script>
"""
open(f'{OUT}/index.html', 'w').write(PAGE.replace('__DATA__', json.dumps(data, ensure_ascii=False)))

# Experiment: a whole row as one sentence, spelled out sound by sound, then cut at the pauses into
# one clip per kana. The model sometimes adds sounds after the text; those pieces are dropped.
# Writes .cache/qwen3tts/rows/<voice>/<row>-take<n>.wav, the pieces of the chosen take as
# <row>-<i>.wav, and an index.html to listen to them.
#
#   .cache/qwen3tts/venv/bin/python scripts/qwen3tts/rows.py
import gc, os
import numpy as np
import soundfile as sf
import torch
from qwen_tts import Qwen3TTSModel

from cut import PAUSE, pieces, pitch

OUT = '.cache/qwen3tts/rows'
# Each entry: label, the kana expected, and the text given to the model.
# The a-row read as "ア、イ、ウ、エ、オ" comes out as one word (あいうえお is one), so it gets other spellings too.
ROWS = {
    'a-row': ('アイウエオ', 'ア、イ、ウ、エ、オ。'),
    'a-row-stops': ('アイウエオ', 'ア。イ。ウ。エ。オ。'),
    'a-row-quoted': ('アイウエオ', '「ア」、「イ」、「ウ」、「エ」、「オ」。'),
    'ka-row': ('カキクケコ', 'カ、キ、ク、ケ、コ。'),
    'ka-row-quoted': ('カキクケコ', '「カ」、「キ」、「ク」、「ケ」、「コ」。'),
    'sa-row': ('サシスセソ', 'サ、シ、ス、セ、ソ。'),
    'ta-row': ('タチツテト', 'タ、チ、ツ、テ、ト。'),
    'na-row': ('ナニヌネノ', 'ナ、ニ、ヌ、ネ、ノ。'),
    'ha-row': ('ハヒフヘホ', 'ハ、ヒ、フ、ヘ、ホ。'),
    'ha-row-stops': ('ハヒフヘホ', 'ハ。ヒ。フ。ヘ。ホ。'),
    'ha-row-quoted': ('ハヒフヘホ', '「ハ」、「ヒ」、「フ」、「ヘ」、「ホ」。'),
    'ma-row': ('マミムメモ', 'マ、ミ、ム、メ、モ。'),
    'ma-row-quoted': ('マミムメモ', '「マ」、「ミ」、「ム」、「メ」、「モ」。'),
    'ya-row': ('ヤユヨ', 'ヤ、ユ、ヨ。'),
    'ra-row': ('ラリルレロ', 'ラ、リ、ル、レ、ロ。'),
    'ra-row-quoted': ('ラリルレロ', '「ラ」、「リ」、「ル」、「レ」、「ロ」。'),
    'wa-row': ('ワヲン', 'ワ、ヲ、ン。'),
    'wa-row-quoted': ('ワヲン', '「ワ」、「ヲ」、「ン」。'),
}
# Takes picked by ear: row -> take number, or one take number per sound to mix takes.
PICKS = {'a-row-quoted': 1, 'ka-row-quoted': 6, 'sa-row': 3, 'ta-row': 3, 'na-row': 6, 'ha-row-quoted': 3,
         'ma-row-quoted': 5, 'ya-row': 5, 'ra-row-quoted': 1, 'wa-row-quoted': [3, 3, 6]}
TAKES = 6
SPELL = (
    'Read this like a Japanese teacher spelling out the sounds for a beginner: say each sound on its own, '
    'slowly and clearly, with a short pause after each one, in a calm, even tone.'
)
VOICES = {
    'ono_anna': ('Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice', 'Ono_Anna', SPELL),
}

# Takes whose pauses are shorter than PAUSE (row, take) -> seconds.


def picked_takes(row):
    """The take each sound of a picked row comes from."""
    pick = PICKS[row]
    return pick if isinstance(pick, list) else [pick] * len(ROWS[row][0])


SHORT_PAUSES = {('wa-row-quoted', 6): 0.06}

def generate(model, repo, text, instruct, seed):
    torch.manual_seed(seed)
    common = dict(text=text, language='Japanese', instruct=instruct, max_new_tokens=240)
    if 'CustomVoice' in repo:
        wavs, sr = model.generate_custom_voice(speaker='Ono_Anna', **common)
    else:
        wavs, sr = model.generate_voice_design(**common)
    return np.asarray(wavs[0], dtype=np.float32), sr


results = {}
for name, (repo, _, instruct) in VOICES.items():
    model = Qwen3TTSModel.from_pretrained(repo, device_map='cuda:0', dtype=torch.bfloat16)
    os.makedirs(f'{OUT}/{name}', exist_ok=True)
    for row, (kana, text) in ROWS.items():
        takes = []
        for t in range(TAKES):
            path = f'{OUT}/{name}/{row}-take{t + 1}.wav'
            if os.path.exists(path):  # keep takes that were already listened to
                audio, sr = sf.read(path, dtype='float32')
            else:
                audio, sr = generate(model, repo, text, instruct, 7 + t)
                sf.write(path, audio, sr)
            spans = pieces(audio, sr, SHORT_PAUSES.get((row, t + 1), PAUSE))
            if len(spans) >= len(kana):
                for i, (a, b) in enumerate(spans[: len(kana)]):
                    sf.write(f'{OUT}/{name}/{row}-take{t + 1}-{i + 1}.wav', audio[a:b], sr)
            takes.append((len(spans), round(pitch(audio, sr))))
        results[name, row] = takes
        print('RES', name, row, 'pieces/pitch per take', takes, flush=True)
    del model
    gc.collect()
    torch.cuda.empty_cache()


def cell(voice, row):
    kana, _ = ROWS[row]
    out = []
    for t, (n, hz) in enumerate(results[voice, row]):
        base = f'{voice}/{row}-take{t + 1}'
        if n >= len(kana):
            extra = f', {n - len(kana)} extra dropped' if n > len(kana) else ''
            buttons = ''.join(f'<button data-src="{base}-{i + 1}.wav">{k}</button>' for i, k in enumerate(kana))
            picked = ' picked' if row in PICKS and t + 1 in picked_takes(row) else ''
            out.append(f'<div class="take{picked}"><b>Take {t + 1}</b> <small>{hz} Hz{extra}</small><div class="cut">{buttons}'
                       f'<audio controls preload="none" src="{base}.wav"></audio></div></div>')
        else:
            out.append(f'<div class="take dim"><b>Take {t + 1}</b> <small>{hz} Hz, only {n} pieces: not cut</small> '
                       f'<audio controls preload="none" src="{base}.wav"></audio></div>')
    return f'<td>{"".join(out)}</td>'


strip = ''.join(
    f'<span class="group">'
    + ''.join(
        f'<button data-src="ono_anna/{row}-take{take}-{i + 1}.wav">{k}</button>'
        for i, (k, take) in enumerate(zip(ROWS[row][0], picked_takes(row)))
    )
    + '<small>' + ' / '.join(f'{results["ono_anna", row][t - 1][1]} Hz' for t in dict.fromkeys(picked_takes(row))) + '</small></span>'
    for row in PICKS
)
# The app's current clips, to compare a row against (shown under that row's name).
APP = '../../../public/audio'
REFERENCE = {'ワ': f'{APP}/h-wa.mp3', 'ヲ': f'{APP}/h-wo.mp3', 'ン': f'{APP}/h-n.mp3'}


def reference(row):
    if not row.startswith('wa-row'):
        return ''
    buttons = ''.join(f'<button data-src="{src}">{k}</button>' for k, src in REFERENCE.items())
    own_o = f'<button data-src="ono_anna/a-row-quoted-take{PICKS["a-row-quoted"]}-5.wav">オ</button>'
    return (f'<div class="ref"><small>Current app voice, for comparison:</small><div class="cut">{buttons}</div>'
            f'<small>Her オ you picked (ヲ should sound the same):</small><div class="cut">{own_o}</div></div>')


body = ''.join(
    f'<tr><th>{text}<br><small>{row}</small>{reference(row)}</th>' + ''.join(cell(v, row) for v in VOICES) + '</tr>' for row, (_, text) in ROWS.items()
)
open(f'{OUT}/index.html', 'w').write(
    '<!doctype html><meta charset="utf-8"><title>Qwen3-TTS rows</title>'
    '<style>body{font:15px system-ui;margin:24px;color-scheme:light dark}th,td{padding:12px;text-align:left;vertical-align:top;border-top:1px solid #8884}'
    'tbody th{font-size:1.3rem;font-weight:normal}.cut{display:flex;align-items:center;flex-wrap:wrap}.cut button{font-size:1.5rem;padding:4px 12px;margin:4px 6px 4px 0;'
    'border-radius:8px;border:1px solid #8888;background:none;color:inherit;cursor:pointer}small{opacity:.7;font-size:12px}.take{margin-bottom:10px}'
    '.dim{opacity:.6}.ref{margin-top:14px}.ref button{font-size:1.2rem}.picked{border-left:3px solid #be123c;padding-left:8px}.group{margin-right:18px}#all{font-size:1rem}button.on{background:#fde68a55}audio{height:32px;vertical-align:middle}</style>'
    '<h1>Qwen3-TTS, Ono_Anna: rows spelled out, cut into single sounds</h1>'
    f'<p>Each row was spoken as one sentence, {TAKES} times, and cut at the pauses. Click a kana to hear its piece; the player has the whole take. '
    'Tell me the takes you like (e.g. “ka-row take 4”).</p>'
    f'<p><small>Instruction: “{SPELL}”</small></p>'
    f'<h2>Picked so far</h2><p class="cut" id="picked">{strip}<button id="all">▶ all</button></p>'
    f'<h2>All takes</h2><table><tbody>{body}</tbody></table>'
    '<script>const a=new Audio();let q=[];const play=b=>{document.querySelectorAll(".on").forEach(x=>x.classList.remove("on"));'
    'b.classList.add("on");a.src=b.dataset.src;a.play()};a.onended=()=>{const n=q.shift();if(n)setTimeout(()=>play(n),350)};'
    'document.addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;'
    'if(b.id==="all"){q=[...document.querySelectorAll("#picked button[data-src]")];play(q.shift())}'
    'else if(b.dataset.src){q=[];play(b)}})</script>'
)

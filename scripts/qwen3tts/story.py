# The scenes' lines (src/engine/story.ts) in two fixed voices: the other person is "man30", the learner
# "woman35-calm". Both are designed voices (voices.py, where they were chosen by ear) kept the same from
# line to line by cloning: scripts/qwen3tts/cast/<voice>.wav is one designed clip, and the Base model speaks
# every line in that voice. Several takes per line; the model often stops the moment the last sound ends
# and sometimes before, so takes without a moment of quiet at the end are dropped as cut off, as are takes
# far too long or short for their text. Of the rest the one of middle length is chosen, unless PICKS says
# otherwise. Writes .cache/qwen3tts/story/ (takes, index.html to listen and pick) and
# .cache/qwen3tts/chosen-story/<id>.wav for scripts/qwen3tts/apply.ts.
#
#   .cache/qwen3tts/venv/bin/python scripts/qwen3tts/story.py
import json, os, subprocess
import numpy as np
import soundfile as sf
import torch
from qwen_tts import Qwen3TTSModel

from shape import shape

OUT = '.cache/qwen3tts/story'
CHOSEN_DIR = '.cache/qwen3tts/chosen-story'
CAST_DIR = 'scripts/qwen3tts/cast'
# speaker -> (reference clip, what is said in it)
CAST = {
    'other': ('man30', '全部で二千五百円です。ありがとうございました。'),
    'you': ('woman35-calm', '生ビール三つとウーロン茶一つ、お願いします。'),
}
FIRST_SEED, MIN_TAKES, MAX_TAKES = 7, 6, 14
# A line needs this many takes that pass before it stops at MIN_TAKES.
ENOUGH = 2
MIN_TAIL = 0.06
# Takes picked by ear on the review page: id -> seed.
PICKS = {}

LINES = json.loads(subprocess.run(['node', 'scripts/qwen3tts/story-lines.ts'], capture_output=True, text=True, check=True).stdout)


def moras(kana):
    return sum(1 for c in kana if c not in ' 、。ゃゅょャュョァィゥェォ')


def plausible(seconds, kana):
    m = moras(kana)
    return 0.07 * m + 0.1 <= seconds <= 0.3 * m + 0.9


def tail_quiet(audio, sr):
    """Seconds from the last sample above 5 % of the peak to the end of the clip."""
    loud = np.nonzero(np.abs(audio) > 0.05 * np.abs(audio).max())[0]
    return (len(audio) - loud[-1]) / sr


os.makedirs(OUT, exist_ok=True)
os.makedirs(CHOSEN_DIR, exist_ok=True)
model = None
prompts = {}


def take(line, seed):
    global model
    path = f'{OUT}/{line["id"]}-take{seed}.wav'
    if not os.path.exists(path):
        if model is None:
            model = Qwen3TTSModel.from_pretrained('Qwen/Qwen3-TTS-12Hz-1.7B-Base', device_map='cuda:0', dtype=torch.bfloat16)
        voice, ref_text = CAST[line['speaker']]
        if voice not in prompts:
            prompts[voice] = model.create_voice_clone_prompt(ref_audio=f'{CAST_DIR}/{voice}.wav', ref_text=ref_text)
        torch.manual_seed(seed)
        wavs, sr = model.generate_voice_clone(text=line['written'], language='Japanese', voice_clone_prompt=prompts[voice], max_new_tokens=600)
        sf.write(path, np.asarray(wavs[0], dtype=np.float32), sr)
    audio, sr = sf.read(path, dtype='float32')
    seconds = len(audio) / sr
    return audio, sr, seconds, bool(tail_quiet(audio, sr) >= MIN_TAIL and plausible(seconds, line['kana']))


report = {}
for n, line in enumerate(LINES):
    takes = []  # (seed, seconds, fits)
    clips = {}
    for i in range(MAX_TAKES):
        if i >= MIN_TAKES and sum(t[2] for t in takes) >= ENOUGH:
            break
        seed = FIRST_SEED + i
        audio, sr, seconds, fits = take(line, seed)
        takes.append((seed, round(seconds, 2), fits))
        clips[seed] = audio
    fitting = sorted((t for t in takes if t[2]), key=lambda t: t[1])
    pick = PICKS.get(line['id'])
    chosen = pick if pick in clips else (fitting[len(fitting) // 2][0] if fitting else None)
    if chosen is not None:
        sf.write(f'{CHOSEN_DIR}/{line["id"]}.wav', shape(clips[chosen], sr), sr)
    report[line['id']] = {'takes': takes, 'chosen': chosen}
    print('LINE', f'{n + 1}/{len(LINES)}', line['id'], 'fitting', len(fitting), 'of', len(takes), 'chosen', chosen, flush=True)

missing = [i for i, r in report.items() if r['chosen'] is None]
print('RES', len(LINES) - len(missing), 'of', len(LINES), 'lines have a take; missing:', missing, flush=True)

data = json.dumps({'lines': LINES, 'report': report, 'cast': {k: v[0] for k, v in CAST.items()}}, ensure_ascii=False)
open(f'{OUT}/index.html', 'w').write("""<!doctype html><meta charset="utf-8"><title>Scene lines</title>
<style>
:root{color-scheme:light dark}
body{font:15px system-ui;margin:24px auto;max-width:900px;padding:0 16px}
table{border-collapse:collapse;width:100%}td{padding:7px 6px;border-top:1px solid #8883;vertical-align:middle}
td.t{font-size:1.05rem}td.t small{display:block;opacity:.65;font-size:12px}
.who{font-size:12px;opacity:.6;white-space:nowrap}
button{font:inherit;padding:4px 10px;border-radius:8px;border:1px solid #8888;background:none;color:inherit;cursor:pointer;margin:1px}
button.on{background:#f59e0b55}button.cut{opacity:.45;border-style:dashed}
textarea{width:100%;height:7em;font:13px ui-monospace,monospace}
</style>
<h1>Scene lines: the takes</h1>
<p>Every line of the restaurant scene, the waiter as <b>man30</b> and the guest as <b>woman35-calm</b>. The highlighted take is the one
in use. Click a take to hear it and to choose it. Dashed takes were dropped automatically (cut off at the end, or an odd length);
they can still be chosen. Listen for clipped endings, wrong readings (よにん, ざしき, the prices) and a voice that isn't the same person.</p>
<table id="rows"></table>
<h2>Your picks</h2><p>Paste this back; it goes into <code>PICKS</code>.</p><textarea id="out" readonly></textarea>
<script>
const D=""" + data + """;
const KEY='qwen3tts-story';const state=JSON.parse(localStorage.getItem(KEY)||'{}');
const audio=new Audio();
const chosen=id=>state[id]??D.report[id].chosen;
function save(){localStorage.setItem(KEY,JSON.stringify(state));
 const picks=Object.entries(state).filter(([id,s])=>D.report[id]&&s!==D.report[id].chosen);
 document.getElementById('out').value=picks.length?'PICKS = {'+picks.map(([id,s])=>`'${id}': ${s}`).join(', ')+'}':'No changes: the automatic choices stand.'}
document.getElementById('rows').innerHTML=D.lines.map(l=>{const r=D.report[l.id];
 return `<tr><td class="who">${l.speaker==='you'?'guest':'waiter'}</td><td class="t">${l.kana}<small>${l.written} · ${l.meaning} · ${l.id}</small></td><td>`+
  r.takes.map(([s,sec,fits])=>`<button data-id="${l.id}" data-s="${s}" class="${chosen(l.id)===s?'on':''} ${fits?'':'cut'}">${s} · ${sec.toFixed(1)} s</button>`).join('')+'</td></tr>'}).join('');
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const {id,s}=b.dataset;state[id]=+s;
 b.parentNode.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));save();audio.src=`${id}-take${s}.wav`;audio.play()});
save();
</script>""")
print('RES page', f'{OUT}/index.html', flush=True)

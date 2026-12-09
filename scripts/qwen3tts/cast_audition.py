# Would the two cloned voices (voices.py; their reference clips are in cast/) do for words and sentences? A sample of both,
# in both voices, next to the clips in use (words: VOICEVOX, sentences: Ono_Anna). Words are the hard case:
# very short texts, which the preset voice ran on after. Writes .cache/qwen3tts/cast-audition/ (index.html).
#
#   .cache/qwen3tts/venv/bin/python scripts/qwen3tts/cast_audition.py
import json, os
import numpy as np
import soundfile as sf
import torch
from qwen_tts import Qwen3TTSModel

OUT = '.cache/qwen3tts/cast-audition'
CAST_DIR = 'scripts/qwen3tts/cast'
VOICES = {
    'man30': '全部で二千五百円です。ありがとうございました。',
    'woman35-calm': '生ビール三つとウーロン茶一つ、お願いします。',
}
SEEDS = [7, 8, 9]
MIN_TAIL = 0.06

words = json.load(open('src/data/words.json'))
sentences = json.load(open('src/data/sentences.json'))
manifest = json.load(open('src/data/audioManifest.json'))['clips']
# The shortest words (where a voice is most likely to run on or cut off), then every 30th; every 16th sentence.
short = sorted(words, key=lambda w: len(w['kana']))[:10]
spread = [w for w in words[::30] if w not in short]
ITEMS = (
    [{'id': w['id'], 'kind': 'word', 'kana': w['kana'], 'text': w.get('kanji') or w['kana'], 'meaning': w['meaning']} for w in short + spread]
    + [{'id': s['id'], 'kind': 'sentence', 'kana': s['kana'], 'text': s['kanji'], 'meaning': s['meaning']} for s in sentences[::16]]
)


def tail_quiet(audio, sr):
    loud = np.nonzero(np.abs(audio) > 0.05 * np.abs(audio).max())[0]
    return (len(audio) - loud[-1]) / sr


os.makedirs(OUT, exist_ok=True)
model = None
report = {}
for voice, ref_text in VOICES.items():
    prompt = None
    for item in ITEMS:
        takes = []
        for seed in SEEDS:
            path = f'{OUT}/{voice}-{item["id"]}-take{seed}.wav'
            if not os.path.exists(path):
                if model is None:
                    model = Qwen3TTSModel.from_pretrained('Qwen/Qwen3-TTS-12Hz-1.7B-Base', device_map='cuda:0', dtype=torch.bfloat16)
                if prompt is None:
                    prompt = model.create_voice_clone_prompt(ref_audio=f'{CAST_DIR}/{voice}.wav', ref_text=ref_text)
                torch.manual_seed(seed)
                wavs, sr = model.generate_voice_clone(text=item['text'], language='Japanese', voice_clone_prompt=prompt, max_new_tokens=600)
                audio = np.asarray(wavs[0], dtype=np.float32)
                # A short tail of silence, as the app's clips have.
                sf.write(path, np.concatenate([audio, np.zeros(int(0.2 * sr), dtype=np.float32)]), sr)
            audio, sr = sf.read(path, dtype='float32')
            seconds = len(audio) / sr - 0.2
            takes.append([seed, round(seconds, 1), bool(tail_quiet(audio, sr) - 0.2 >= MIN_TAIL)])
        report[f'{voice}:{item["id"]}'] = takes
        print('ITEM', voice, item['id'], takes, flush=True)

for item in ITEMS:
    item['current'] = '../../../public/' + manifest[item['id']]['file']
data = json.dumps({'items': ITEMS, 'voices': list(VOICES), 'report': report}, ensure_ascii=False)
open(f'{OUT}/index.html', 'w').write("""<!doctype html><meta charset="utf-8"><title>Cloned voices for words and sentences</title>
<style>
:root{color-scheme:light dark}
body{font:15px system-ui;margin:24px auto;max-width:980px;padding:0 16px}
table{border-collapse:collapse;width:100%}td,th{padding:6px;border-top:1px solid #8883;vertical-align:middle;text-align:left}
th{font-size:12px;opacity:.7;border:0}td.t{font-size:1.1rem}td.t small{display:block;opacity:.65;font-size:12px}
button{font:inherit;padding:3px 9px;border-radius:8px;border:1px solid #8888;background:none;color:inherit;cursor:pointer;margin:1px}
button.cut{opacity:.5;border-style:dashed}button.on{background:#f59e0b55}
label{margin-right:12px}textarea{width:100%;height:6em;font:13px ui-monospace,monospace}
</style>
<h1>Cloned voices for words and sentences</h1>
<p>A sample: the ten shortest words, a spread of the rest, and every 16th sentence. “Now” is the clip in use (words: VOICEVOX,
sentences: Ono_Anna); next to it three takes in each cloned voice, with their length. Dashed takes end without a moment of quiet
and may be cut off. Listen for: short words said cleanly and completely, nothing added after the word, the right word (はし, あめ
and the like have two), and the same voice throughout.</p>
<h2>Words</h2><table id="word"></table>
<h2>Sentences</h2><table id="sentence"></table>
<h2>Your verdict</h2>
<p id="v"></p><textarea id="out" readonly></textarea>
<script>
const D=""" + data + """;
const KEY='qwen3tts-cast-audition';const state=JSON.parse(localStorage.getItem(KEY)||'{}');
const audio=new Audio();
const Q=[['words','Words'],['sentences','Sentences']];const A=['keep the current voice',...D.voices];
function save(){localStorage.setItem(KEY,JSON.stringify(state));
 document.getElementById('out').value=Q.map(([k,n])=>n+': '+(state[k]||'not decided')).join('\\n')+(state.note?'\\nnote: '+state.note:'')}
for(const kind of ['word','sentence'])document.getElementById(kind).innerHTML='<tr><th></th><th>Now</th>'+D.voices.map(v=>`<th>${v}</th>`).join('')+'</tr>'+
 D.items.filter(i=>i.kind===kind).map(i=>`<tr><td class="t">${i.kana}<small>${i.text!==i.kana?i.text+' · ':''}${i.meaning}</small></td><td><button data-src="${i.current}">▶</button></td>`+
  D.voices.map(v=>'<td>'+D.report[v+':'+i.id].map(([s,sec,ok])=>`<button class="${ok?'':'cut'}" data-src="${v}-${i.id}-take${s}.wav">${sec.toFixed(1)}</button>`).join('')+'</td>').join('')+'</tr>').join('');
document.getElementById('v').innerHTML=Q.map(([k,n])=>`<b>${n}:</b> `+A.map(a=>`<label><input type="radio" name="${k}" value="${a}" ${state[k]===a?'checked':''}> ${a}</label>`).join('')).join('<br>')+
 '<br><input id="note" placeholder="note" style="font:inherit;width:70%;margin-top:6px">';
document.getElementById('note').value=state.note||'';
document.addEventListener('click',e=>{const b=e.target.closest('button[data-src]');if(!b)return;
 document.querySelectorAll('button.on').forEach(x=>x.classList.remove('on'));b.classList.add('on');audio.src=b.dataset.src;audio.play()});
document.addEventListener('change',e=>{if(e.target.type==='radio'){state[e.target.name]=e.target.value;save()}});
document.addEventListener('input',e=>{if(e.target.id==='note'){state.note=e.target.value;save()}});
save();
</script>""")
print('RES', len(ITEMS), 'items;', sum(1 for i in ITEMS if i['kind'] == 'word'), 'words', flush=True)

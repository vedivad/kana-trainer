# Every word and sentence in "man30": a voice designed with the VoiceDesign model (voices.py, where it was
# chosen by ear) and kept the same from clip to clip by cloning it with the Base model from one designed clip,
# scripts/qwen3tts/cast/man30.wav. Chosen by ear over VOICEVOX and Ono_Anna in cast_audition.py. Each item is spoken from the
# text VOICEVOX was found to read right (the manifest's: kanji where it has one, kana where the kanji was
# misread). Several takes; takes that end without a moment of quiet (cut off) or are far too long or short
# for their kana are dropped, and of the rest the one of middle length is chosen, unless PICKS says otherwise.
# Writes .cache/qwen3tts/cast-clips/ (takes, index.html to listen) and
# .cache/qwen3tts/chosen-cast-words/ and chosen-cast-sentences/<id>.wav for scripts/qwen3tts/apply.ts.
#
#   .cache/qwen3tts/venv/bin/python scripts/qwen3tts/cast_clips.py [--only words|sentences]
import json, os, sys
import numpy as np
import soundfile as sf
import torch
from qwen_tts import Qwen3TTSModel

from shape import shape

OUT = '.cache/qwen3tts/cast-clips'
CHOSEN = {'word': '.cache/qwen3tts/chosen-cast-words', 'sentence': '.cache/qwen3tts/chosen-cast-sentences'}
VOICE, REF_TEXT = 'man30', '全部で二千五百円です。ありがとうございました。'
FIRST_SEED, MIN_TAKES, MAX_TAKES = 7, 3, 10
# An item stops at MIN_TAKES once this many takes pass.
ENOUGH = 2
MIN_TAIL = 0.06
# Takes picked by ear on the review page: id -> seed.
PICKS = {
    'wh-ohayou': 110, 'wh-mikan': 109, 'wh-ichigo': 8, 'wh-suika': 9, 'wh-soba': 9, 'wh-nori': 8, 'wh-kitsune': 9,
    'sh-008': 8, 'sh-011': 9, 'sh-012': 7, 'sh-013': 7, 'sh-014': 9,
    'wh-ebi': 209, 'wh-negi': 210, 'wh-usagi': 207, 'wh-nezumi': 209, 'wh-karasu': 107, 'wh-suzume': 108, 'wh-yagi': 210, 'wh-risu': 210,
    # The two words with a single passing take.
    'wh-chuugoku': 15, 'wh-kaidan': 7,
}
# Other spellings to try where every take was misread: id -> texts. Their takes are numbered in hundreds
# (107 is seed 7 of the first spelling, 207 of the second). お早う and 蜜柑 were misread from their kanji.
VARIANTS = {
    'wh-ohayou': ['おはよう', 'おはよう。'], 'wh-mikan': ['みかん', 'ミカン'],
    # No take from the kanji was right (海老, 葱, 兎, 鼠, 烏, 雀, 山羊, 栗鼠).
    'wh-ebi': ['えび', 'エビ'], 'wh-negi': ['ねぎ', 'ネギ'], 'wh-usagi': ['うさぎ', 'ウサギ'], 'wh-nezumi': ['ねずみ', 'ネズミ'],
    'wh-karasu': ['からす', 'カラス'], 'wh-suzume': ['すずめ', 'スズメ'], 'wh-yagi': ['やぎ', 'ヤギ'], 'wh-risu': ['りす', 'リス'],
}
VARIANT_SEEDS = [7, 8, 9, 10]
# Words spoken from a kanji spelling that is rarely used (they are normally written in kana), as お早う and 蜜柑
# were: the review page lists them with the doubtful ones, to be checked first.
RARE = set('頂きます ご馳走様 林檎 苺 西瓜 蕎麦 海苔 海老 蟹 葱 飴 餅 狐 狸 兎 鼠 蛙 蟻 蜂 蝶 烏 雀 山羊 栗鼠 鞄 喉 美味しい 可愛い 綺麗 嬉しい'.split())
# Items no take is good for: they keep the clip they had before (VOICEVOX).
NONE = set()

only = sys.argv[sys.argv.index('--only') + 1] if '--only' in sys.argv else None
manifest = json.load(open('src/data/audioManifest.json'))['clips']
ITEMS = []
if only in (None, 'words'):
    ITEMS += [{'id': w['id'], 'kind': 'word', 'kana': w['kana'], 'meaning': w['meaning']} for w in json.load(open('src/data/words.json'))]
if only in (None, 'sentences'):
    ITEMS += [{'id': s['id'], 'kind': 'sentence', 'kana': s['kana'], 'meaning': s['meaning']} for s in json.load(open('src/data/sentences.json'))]
for item in ITEMS:
    item['text'] = manifest[item['id']]['text']


def moras(kana):
    return sum(1 for c in kana if c not in ' 、。ゃゅょャュョァィゥェォ')


def plausible(seconds, kana):
    m = moras(kana)
    return 0.07 * m + 0.1 <= seconds <= 0.3 * m + 0.9


def tail_quiet(audio, sr):
    loud = np.nonzero(np.abs(audio) > 0.05 * np.abs(audio).max())[0]
    return (len(audio) - loud[-1]) / sr


os.makedirs(OUT, exist_ok=True)
for d in CHOSEN.values():
    os.makedirs(d, exist_ok=True)
model = prompt = None


def take(item, seed):
    global model, prompt
    path = f'{OUT}/{item["id"]}-take{seed}.wav'
    if not os.path.exists(path):
        if model is None:
            model = Qwen3TTSModel.from_pretrained('Qwen/Qwen3-TTS-12Hz-1.7B-Base', device_map='cuda:0', dtype=torch.bfloat16)
            prompt = model.create_voice_clone_prompt(ref_audio=f'scripts/qwen3tts/cast/{VOICE}.wav', ref_text=REF_TEXT)
        torch.manual_seed(seed % 100)
        text = VARIANTS[item['id']][seed // 100 - 1] if seed >= 100 else item['text']
        wavs, sr = model.generate_voice_clone(text=text, language='Japanese', voice_clone_prompt=prompt, max_new_tokens=600)
        sf.write(path, np.asarray(wavs[0], dtype=np.float32), sr)
    audio, sr = sf.read(path, dtype='float32')
    seconds = len(audio) / sr
    return audio, sr, seconds, bool(tail_quiet(audio, sr) >= MIN_TAIL and plausible(seconds, item['kana']))


report = {}
for n, item in enumerate(ITEMS):
    takes, clips = [], {}
    for i in range(MAX_TAKES):
        if i >= MIN_TAKES and sum(t[2] for t in takes) >= ENOUGH:
            break
        seed = FIRST_SEED + i
        audio, sr, seconds, fits = take(item, seed)
        takes.append([seed, round(seconds, 2), fits])
        clips[seed] = audio
    for v in range(len(VARIANTS.get(item['id'], []))):
        for s in VARIANT_SEEDS:
            seed = 100 * (v + 1) + s
            audio, sr, seconds, fits = take(item, seed)
            takes.append([seed, round(seconds, 2), fits])
            clips[seed] = audio
    # A spelling added because the first was misread is the one to choose from.
    pool = [t for t in takes if t[0] >= 100] if item['id'] in VARIANTS else takes
    fitting = sorted((t for t in pool if t[2]), key=lambda t: t[1])
    pick = PICKS.get(item['id'])
    chosen = None if item['id'] in NONE else pick if pick in clips else (fitting[len(fitting) // 2][0] if fitting else None)
    out = f'{CHOSEN[item["kind"]]}/{item["id"]}.wav'
    if chosen is not None:
        sf.write(out, shape(clips[chosen], sr), sr)
    elif os.path.exists(out):
        os.remove(out)
    report[item['id']] = {'takes': takes, 'chosen': chosen, 'fitting': len(fitting), 'spellings': VARIANTS.get(item['id'], []), 'rare': item['text'] in RARE or item['id'] in VARIANTS}
    if (n + 1) % 20 == 0 or n + 1 == len(ITEMS):
        print('ITEM', f'{n + 1}/{len(ITEMS)}', flush=True)

missing = [i for i, r in report.items() if r['chosen'] is None and i not in NONE]
thin = [i for i, r in report.items() if r['fitting'] == 1]
print('RES', len(ITEMS) - len(missing), 'of', len(ITEMS), 'have a take; none:', missing, flush=True)
print('RES only one passing take:', len(thin), flush=True)

data = json.dumps({'items': ITEMS, 'report': report}, ensure_ascii=False)
open(f'{OUT}/index.html', 'w').write("""<!doctype html><meta charset="utf-8"><title>Words and sentences: man30</title>
<style>
:root{color-scheme:light dark}
body{font:15px system-ui;margin:24px auto;max-width:980px;padding:0 16px}
table{border-collapse:collapse;width:100%}td{padding:5px 6px;border-top:1px solid #8883;vertical-align:middle}
td.t{font-size:1.1rem}td.t small{display:block;opacity:.65;font-size:12px}
button{font:inherit;padding:3px 9px;border-radius:8px;border:1px solid #8888;background:none;color:inherit;cursor:pointer;margin:1px}
button.on{background:#f59e0b55}button.cut{opacity:.45;border-style:dashed}
.flag{font-size:12px;color:#e11d48;border:1px solid #e11d48;border-radius:99px;padding:0 8px;margin-left:6px}
label{margin-right:14px}textarea{width:100%;height:7em;font:13px ui-monospace,monospace}
</style>
<h1>Words and sentences in the man30 voice</h1>
<p>The highlighted take is the one in use. Click a take to hear and choose it; dashed takes were dropped automatically (cut off, or an
odd length) but can still be chosen. Takes numbered from 100 are from another spelling (shown in the row). “none” means no take is right. “Only doubtful” shows items with one passing take or none, and words spoken from a kanji spelling that is rarely used (the kind
that was misread for おはよう and みかん): start there.</p>
<p><label><input type="checkbox" id="doubt" checked> only doubtful</label>
<label><input type="radio" name="k" value="word" checked> words</label><label><input type="radio" name="k" value="sentence"> sentences</label>
<button id="auto">▶ Play the shown ones in turn</button> <button id="stop">■ Stop</button> <span id="n"></span></p>
<table id="rows"></table>
<h2>Your picks</h2><p>Paste this back. “none” keeps the clip the item had before (for a word: VOICEVOX) and tells me it needs another spelling or more takes.</p><textarea id="out" readonly></textarea>
<script>
const D=""" + data + """;
const KEY='qwen3tts-cast-clips';// picks are kept in the browser between visits
const state=JSON.parse(localStorage.getItem(KEY)||'{}');
const audio=new Audio();let queue=[];
const chosen=id=>state[id]??D.report[id].chosen??0;
const src=(id,s)=>`${id}-take${s}.wav`;
function save(){localStorage.setItem(KEY,JSON.stringify(state));
 const picks=Object.entries(state).filter(([id,s])=>D.report[id]&&s!==(D.report[id].chosen??0));
 const take=picks.filter(([,s])=>s),none=picks.filter(([,s])=>!s);
 document.getElementById('out').value=picks.length?'PICKS = {'+take.map(([id,s])=>`'${id}': ${s}`).join(', ')+'}\\nNONE = {'+none.map(([id])=>`'${id}'`).join(', ')+'}':'No changes: the automatic choices stand.'}
function shown(){const kind=document.querySelector('input[name=k]:checked').value,doubt=document.getElementById('doubt').checked;
 return D.items.filter(i=>i.kind===kind&&(!doubt||D.report[i.id].fitting<2||D.report[i.id].rare))}
function draw(){const items=shown();document.getElementById('n').textContent=items.length+' shown';
 document.getElementById('rows').innerHTML=items.map(i=>{const r=D.report[i.id];
  return `<tr id="r-${i.id}"><td class="t">${i.kana}${r.fitting<2?'<span class="flag">'+(r.fitting?'one passing take':'no passing take')+'</span>':''}${r.rare?'<span class="flag">rare kanji</span>':''}<small>${i.text!==i.kana?i.text+' · ':''}${i.meaning} · ${i.id}${r.spellings.length?' · 100+: '+r.spellings.map((t,n)=>(n+1)+'00 '+t).join(', '):''}</small></td><td>`+
   r.takes.map(([s,sec,fits])=>`<button data-id="${i.id}" data-s="${s}" class="${chosen(i.id)===s?'on':''} ${fits?'':'cut'}">${s} · ${sec.toFixed(1)}</button>`).join('')+`<button data-id="${i.id}" data-s="0" class="${chosen(i.id)===0?'on':''}">none</button></td></tr>`}).join('')}
audio.onended=()=>{const n=queue.shift();if(n){document.getElementById('r-'+n)?.scrollIntoView({block:'center'});setTimeout(()=>{audio.src=src(n,chosen(n));audio.play()},500)}};
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 if(b.id==='auto'){queue=shown().filter(i=>chosen(i.id)).map(i=>i.id);audio.onended()}
 else if(b.id==='stop'){queue=[];audio.pause()}
 else{const {id,s}=b.dataset;state[id]=+s;b.parentNode.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));save();queue=[];if(+s){audio.src=src(id,s);audio.play()}else audio.pause()}});
document.addEventListener('change',e=>{if(e.target.id==='doubt'||e.target.name==='k')draw()});
draw();save();
</script>""")
print('RES page', f'{OUT}/index.html', flush=True)

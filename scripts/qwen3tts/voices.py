# An audition of designed voices (Qwen3-TTS VoiceDesign) for a second speaker next to Ono_Anna: a short
# restaurant dialogue, the waiter's lines by each designed voice, the guest's by Ono_Anna. Every line is its
# own clip and comes in several takes, because the question is whether a described voice stays the same
# person from clip to clip. Two ways are rendered: every line designed afresh from the description, and
# "design then clone" (the model's documented way to keep a character): one designed clip per voice is the
# reference, and the Base model speaks every line in that voice. Writes .cache/qwen3tts/voices/ (clips, index.html to listen and judge).
#
#   .cache/qwen3tts/venv/bin/python scripts/qwen3tts/voices.py
import gc, json, os
import numpy as np
import soundfile as sf
import torch
from qwen_tts import Qwen3TTSModel

OUT = '.cache/qwen3tts/voices'
SEEDS = [7, 8, 9]
CLONE_SEEDS = [7, 8]
# The designed clip each voice is cloned from: voice -> (line, take). Default: its longest line, first take.
# guest-woman35-calm: take 9 is the slowest of its designed takes of the order line (4.3 s; take 7 is 3.4 s).
REFERENCES = {'guest-woman35-calm': (3, 9)}
# The voices chosen by ear, rendered again in more takes. The model often stops the moment the last sound ends,
# and sometimes before it: takes with less than MIN_TAIL seconds of quiet at the end are dropped as cut off.
CAST = ['man30', 'guest-woman35-calm', 'guest-woman35']
CAST_SEEDS = [7, 8, 9, 10, 11, 12, 13, 14]
MIN_TAIL = 0.06
# Lines that came out too fast get more takes from a spelling with more commas: (voice, line) -> text.
# Their takes are numbered from 100 (take 107 is seed 7 of the slower spelling).
SLOWER = {('guest-woman35', 3): '生ビール三つと、ウーロン茶一つ、お願いします。'}
SLOWER_SEEDS = [107, 108, 109, 110, 111, 112, 113, 114]

# (speaker, written, kana, meaning)
DIALOGUE = [
    ('waiter', 'いらっしゃいませ。何名様ですか。', 'いらっしゃいませ。なんめいさまですか。', 'Welcome. How many people?'),
    ('guest', '二人です。', 'ふたりです。', 'Two.'),
    ('waiter', 'こちらへどうぞ。ご注文は？', 'こちらへ どうぞ。ごちゅうもんは？', 'This way, please. Your order?'),
    ('guest', '生ビール三つとウーロン茶一つ、お願いします。', 'なまビール みっつと ウーロンちゃ ひとつ、おねがいします。', 'Three draft beers and one oolong tea, please.'),
    ('waiter', 'はい、かしこまりました。', 'はい、かしこまりました。', 'Certainly.'),
    ('guest', 'すみません、お会計お願いします。', 'すみません、おかいけい おねがいします。', 'Excuse me, the bill, please.'),
    ('waiter', '全部で二千五百円です。ありがとうございました。', 'ぜんぶで にせんごひゃくえんです。ありがとうございました。', 'That is 2,500 yen in all. Thank you very much.'),
]

VOICES = {
    'man30': 'A Japanese man in his thirties working as a restaurant waiter. A warm, clear, medium-low male voice. Polite and friendly, '
             'natural conversational pace, standard Tokyo Japanese with native pronunciation.',
    'man50': 'A Japanese man in his fifties, the owner of a small restaurant. A deep, calm, kind male voice, unhurried and welcoming. '
             'Standard Tokyo Japanese with native pronunciation.',
    'man20': 'A young Japanese man in his early twenties with a part-time job as a waiter. A bright, light, energetic male voice, cheerful and polite. '
             'Standard Tokyo Japanese with native pronunciation.',
    'woman45': 'A Japanese woman in her forties running a small restaurant. A low, calm, mature female voice, warm and composed. '
               'Standard Tokyo Japanese with native pronunciation.',
    'man30-ja': '30代の日本人男性、レストランの店員。落ち着いた少し低めの声で、丁寧で親しみやすく、自然な会話の速さ。はっきりした標準語。',
}
# Designed voices for the other side of the conversation, next to Ono_Anna.
GUEST_VOICES = {
    'guest-woman25': 'A Japanese woman in her mid twenties, a customer in a restaurant. A natural, clear, friendly female voice, relaxed and '
                     'conversational, at a normal pace. Standard Tokyo Japanese with native pronunciation.',
    'guest-woman35': 'A Japanese woman in her thirties, a customer in a restaurant. A soft, slightly low, calm female voice, polite and relaxed. '
                     'Standard Tokyo Japanese with native pronunciation.',
    # guest-woman35 again with a slower reference: a clone copies the pace of the clip it is modelled on.
    'guest-woman35-calm': 'A Japanese woman in her thirties, a customer in a restaurant. A soft, slightly low, calm female voice, polite and relaxed. '
                          'She speaks slowly and unhurriedly, with a clear short pause at every comma. Standard Tokyo Japanese with native pronunciation.',
    'guest-man25': 'A Japanese man in his mid twenties, a customer in a restaurant. A natural, relaxed, friendly male voice, a little higher and '
                   'lighter than a waiter\'s, conversational pace. Standard Tokyo Japanese with native pronunciation.',
    'guest-man40': 'A Japanese man around forty, a customer in a restaurant. A mellow, easygoing male voice, polite and unhurried. '
                   'Standard Tokyo Japanese with native pronunciation.',
}
GUEST = 'Speak like a customer in a restaurant: natural, relaxed conversational Japanese, friendly, at a normal pace. Say nothing else.'

os.makedirs(OUT, exist_ok=True)


def render(path, make):
    if os.path.exists(path):
        return
    wavs, sr = make()
    sf.write(path, np.asarray(wavs[0], dtype=np.float32), sr)
    print('CLIP', path, flush=True)


waiter = [(i, d) for i, d in enumerate(DIALOGUE) if d[0] == 'waiter']
guest = [(i, d) for i, d in enumerate(DIALOGUE) if d[0] == 'guest']

todo = [f'{OUT}/{v}-line{i}-take{s}.wav' for voices, lines in ((VOICES, waiter), (GUEST_VOICES, guest)) for v in voices for i, _ in lines for s in SEEDS]
if not all(os.path.exists(p) for p in todo):
    model = Qwen3TTSModel.from_pretrained('Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign', device_map='cuda:0', dtype=torch.bfloat16)
    for voices, lines in ((VOICES, waiter), (GUEST_VOICES, guest)):
        for voice, instruct in voices.items():
            for i, (_, written, _, _) in lines:
                for seed in SEEDS:
                    def make():
                        torch.manual_seed(seed)
                        return model.generate_voice_design(text=written, language='Japanese', instruct=instruct, max_new_tokens=600)
                    render(f'{OUT}/{voice}-line{i}-take{seed}.wav', make)
    del model
    gc.collect()
    torch.cuda.empty_cache()

todo = [f'{OUT}/anna-line{i}-take{SEEDS[0]}.wav' for i, _ in guest]
if not all(os.path.exists(p) for p in todo):
    model = Qwen3TTSModel.from_pretrained('Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice', device_map='cuda:0', dtype=torch.bfloat16)
    for i, (_, written, _, _) in guest:
        def make():
            torch.manual_seed(SEEDS[0])
            return model.generate_custom_voice(text=written, language='Japanese', speaker='Ono_Anna', instruct=GUEST, max_new_tokens=600)
        render(f'{OUT}/anna-line{i}-take{SEEDS[0]}.wav', make)

def reference(voice, lines):
    line, take = REFERENCES.get(voice, (max(lines, key=lambda l: len(l[1][1]))[0], SEEDS[0]))
    return line, take


refs = {v: reference(v, lines) for voices, lines in ((VOICES, waiter), (GUEST_VOICES, guest)) for v in voices}
todo = [f'{OUT}/clone-{v}-line{i}-take{s}.wav' for voices, lines in ((VOICES, waiter), (GUEST_VOICES, guest)) for v in voices for i, _ in lines for s in CLONE_SEEDS]
if not all(os.path.exists(p) for p in todo):
    gc.collect()
    torch.cuda.empty_cache()
    model = Qwen3TTSModel.from_pretrained('Qwen/Qwen3-TTS-12Hz-1.7B-Base', device_map='cuda:0', dtype=torch.bfloat16)
    for voices, lines in ((VOICES, waiter), (GUEST_VOICES, guest)):
        for voice in voices:
            line, take = refs[voice]
            prompt = model.create_voice_clone_prompt(ref_audio=f'{OUT}/{voice}-line{line}-take{take}.wav', ref_text=DIALOGUE[line][1])
            for i, (_, written, _, _) in lines:
                for seed in CLONE_SEEDS:
                    def make():
                        torch.manual_seed(seed)
                        return model.generate_voice_clone(text=written, language='Japanese', voice_clone_prompt=prompt, max_new_tokens=600)
                    render(f'{OUT}/clone-{voice}-line{i}-take{seed}.wav', make)

def tail_quiet(audio, sr):
    """Seconds from the last sample above 5 % of the peak to the end of the clip."""
    loud = np.nonzero(np.abs(audio) > 0.05 * np.abs(audio).max())[0]
    return (len(audio) - loud[-1]) / sr


cast_lines = {v: (waiter if v in VOICES else guest) for v in CAST}


def cast_seeds(voice, line):
    return CAST_SEEDS + (SLOWER_SEEDS if (voice, line) in SLOWER else [])


todo = [f'{OUT}/clone-{v}-line{i}-take{s}.wav' for v in CAST for i, _ in cast_lines[v] for s in cast_seeds(v, i)]
if not all(os.path.exists(p) for p in todo):
    gc.collect()
    torch.cuda.empty_cache()
    model = Qwen3TTSModel.from_pretrained('Qwen/Qwen3-TTS-12Hz-1.7B-Base', device_map='cuda:0', dtype=torch.bfloat16)
    for voice in CAST:
        line, take = refs[voice]
        prompt = model.create_voice_clone_prompt(ref_audio=f'{OUT}/{voice}-line{line}-take{take}.wav', ref_text=DIALOGUE[line][1])
        for i, (_, written, _, _) in cast_lines[voice]:
            for seed in cast_seeds(voice, i):
                def make():
                    torch.manual_seed(seed % 100)
                    text = SLOWER[(voice, i)] if seed >= 100 else written
                    return model.generate_voice_clone(text=text, language='Japanese', voice_clone_prompt=prompt, max_new_tokens=600)
                render(f'{OUT}/clone-{voice}-line{i}-take{seed}.wav', make)

cast, seconds = {}, {}
for voice in CAST:
    cast[voice] = {}
    for i, _ in cast_lines[voice]:
        kept = []
        for seed in cast_seeds(voice, i):
            audio, sr = sf.read(f'{OUT}/clone-{voice}-line{i}-take{seed}.wav', dtype='float32')
            if tail_quiet(audio, sr) < MIN_TAIL:
                continue
            kept.append(seed)
            seconds[f'{voice}:{i}:{seed}'] = round(len(audio) / sr, 1)
            silence = lambda seconds: np.zeros(int(seconds * sr), dtype=np.float32)
            sf.write(f'{OUT}/cast-{voice}-line{i}-take{seed}.wav', np.concatenate([silence(0.05), audio, silence(0.2)]), sr)
        cast[voice][i] = kept
        print('CAST', voice, 'line', i, 'kept', [(k, seconds[f'{voice}:{i}:{k}']) for k in kept], 'of', len(cast_seeds(voice, i)), flush=True)

data = json.dumps({'dialogue': DIALOGUE, 'voices': VOICES, 'guests': GUEST_VOICES, 'seeds': SEEDS, 'cloneSeeds': CLONE_SEEDS, 'refs': refs, 'cast': cast, 'seconds': seconds}, ensure_ascii=False)
open(f'{OUT}/index.html', 'w').write("""<!doctype html><meta charset="utf-8"><title>Designed voices</title>
<style>
:root{color-scheme:light dark}
body{font:15px system-ui;margin:24px auto;max-width:860px;padding:0 16px}
section{border:1px solid #8885;border-radius:14px;padding:14px 16px;margin:16px 0}
h2{margin:0 0 4px;font-size:1.1rem}p.d{margin:0 0 10px;opacity:.7;font-size:13px}
table{border-collapse:collapse;width:100%}td{padding:5px 6px;border-top:1px solid #8883;vertical-align:middle}
td.t{font-size:1.05rem}td.t small{display:block;opacity:.65;font-size:12px}
button{font:inherit;padding:4px 11px;border-radius:8px;border:1px solid #8888;background:none;color:inherit;cursor:pointer;margin:1px}
button.on{background:#f59e0b55}button.big{padding:7px 14px;font-weight:600}
.other td.t{opacity:.7}.who{font-size:12px;opacity:.6;white-space:nowrap}
label{margin-right:12px;white-space:nowrap}textarea{width:100%;height:12em;font:13px ui-monospace,monospace}
#pair{position:sticky;top:0;background:Canvas;padding:10px 0;border-bottom:1px solid #8885;z-index:1}
select{font:inherit;padding:3px 6px}
</style>
<h1>Designed voices: both speakers</h1>
<p>Every line is a separate clip, in three takes. Listen for two things: is the Japanese clean, and is it <b>the same person</b>
across lines and takes? Pick a waiter and a guest below and play the scene; in each voice's card, click a take to hear it and to
use it in the scene.</p>
<p><b>Method</b> switches every card between two ways of making the clips. <i>Designed per line</i>: the voice is described anew
for each clip (it can drift). <i>Cloned from one reference</i>: one designed clip per voice is the reference (▶ Reference in its
card), and every line is spoken in that voice. <i>The cast</i>: the two voices chosen (man30, guest-woman35), cloned in six takes;
takes that end without a moment of quiet are dropped as cut off, the rest get a short tail of silence. Ono_Anna is the same in all.</p>
<div id="pair">Method <select id="m"><option value="cast">the cast, cut-off takes dropped</option><option value="clone">cloned from one reference</option><option value="design">designed per line</option></select> &nbsp; Waiter <select id="w"></select> &nbsp; Guest <select id="g"></select> &nbsp; <button class="big" id="scene">▶ Play the scene</button></div>
<h2 style="margin-top:20px">Waiter voices</h2><div id="waiters"></div>
<h2 style="margin-top:20px">Guest voices</h2><div id="guests"></div>
<h2>Your verdicts</h2><textarea id="out" readonly></textarea>
<script>
const D=""" + data + """;
D.guests={anna:'Ono_Anna, the preset voice used so far, with a conversational instruction. One take.',...D.guests};
const KEY='qwen3tts-voices-4';const state=JSON.parse(localStorage.getItem(KEY)||'{}');
const audio=new Audio();let queue=[];
const play=src=>{audio.src=src;audio.play()};
audio.onended=()=>{const n=queue.shift();if(n)play(n)};
const m=document.getElementById('m');m.value=state.m||'cast';const cl=()=>m.value==='clone';const ca=()=>m.value==='cast';
const seedsOf=(v,i)=>v==='anna'?[D.seeds[0]]:ca()?((D.cast[v]||{})[i]||[]):cl()?D.cloneSeeds:D.seeds;
const chosen=(v,i)=>v==='anna'?D.seeds[0]:(state[m.value+':'+v+':'+i]||seedsOf(v,i)[0]);
const src=(v,i,s)=>`${v==='anna'?'':ca()?'cast-':cl()?'clone-':''}${v}-line${i}-take${s}.wav`;
const all={...D.voices,...D.guests};
function save(){localStorage.setItem(KEY,JSON.stringify(state));
 document.getElementById('out').value='method: '+m.value+'\\npair: waiter '+w.value+', guest '+g.value+'\\n'+Object.keys(all).map(v=>v+': '+(state[v+':verdict']||'not judged')
  +(state[v+':note']?' ('+state[v+':note']+')':'')+(v==='anna'?'':' takes '+D.dialogue.map((d,i)=>(v in D.voices)===(d[0]==='waiter')?chosen(v,i):null).filter(x=>x).join(','))).join('\\n')}
function card(v,desc,role,into){
 if(ca()&&v!=='anna'&&!D.cast[v])return;
 const s=document.createElement('section');let rows='';
 D.dialogue.forEach((d,i)=>{if(d[0]!==role)return;
  const takes=seedsOf(v,i).map(x=>`<button data-v="${v}" data-i="${i}" data-s="${x}" class="${chosen(v,i)==x?'on':''}">take ${x}${ca()&&D.seconds[v+':'+i+':'+x]?' · '+D.seconds[v+':'+i+':'+x]+' s':''}</button>`).join('');
  rows+=`<tr><td class="t">${d[2]}<small>${d[3]}</small></td><td>${takes}</td></tr>`});
 s.innerHTML=`<h2>${v}</h2><p class="d">${desc}</p><p><button data-lines="${v}" data-role="${role}">▶ All its lines</button>
  ${v==='anna'?'':`<button data-same="${v}" data-role="${role}">▶ First line, every take</button> <button data-ref="${v}">▶ Reference</button>`}</p><table>${rows}</table>
  <p style="margin:10px 0 0">${['good','usable','no'].map(x=>`<label><input type="radio" name="${v}" value="${x}" ${state[v+':verdict']===x?'checked':''}> ${x}</label>`).join('')}
  <input placeholder="note" data-note="${v}" value="${(state[v+':note']||'').replace(/"/g,'&quot;')}" style="font:inherit;width:50%"></p>`;
 document.getElementById(into).appendChild(s)}
const w=document.getElementById('w'),g=document.getElementById('g');
for(const v of Object.keys(D.voices))w.add(new Option(v,v));
for(const v of Object.keys(D.guests))g.add(new Option(v,v));
function cards(){for(const id of ['waiters','guests'])document.getElementById(id).innerHTML='';
 for(const [v,d] of Object.entries(D.voices))card(v,d,'waiter','waiters');
 for(const [v,d] of Object.entries(D.guests))card(v,d,'guest','guests')}
cards();const pair=()=>{if(ca()){w.value=Object.keys(D.cast).find(v=>v in D.voices);g.value=Object.keys(D.cast).find(v=>v in D.guests)}};
m.onchange=()=>{state.m=m.value;pair();cards();save()};
w.value=state.w||w.value;g.value=state.g||'guest-woman25';pair();
w.onchange=g.onchange=()=>{state.w=w.value;state.g=g.value;save()};
const first=role=>D.dialogue.findIndex(d=>d[0]===role);
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if(d.s){state[m.value+':'+d.v+':'+d.i]=+d.s;b.parentNode.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));save();queue=[];play(src(d.v,d.i,d.s))}
 else if(b.id==='scene'){queue=D.dialogue.map((l,i)=>{const v=l[0]==='waiter'?w.value:g.value;return src(v,i,chosen(v,i))});play(queue.shift())}
 else if(d.lines){queue=D.dialogue.flatMap((l,i)=>l[0]===d.role?[src(d.lines,i,chosen(d.lines,i))]:[]);play(queue.shift())}
 else if(d.same){queue=seedsOf(d.same,first(d.role)).map(x=>src(d.same,first(d.role),x));play(queue.shift())}
 else if(d.ref){queue=[];const [i,s]=D.refs[d.ref];play(`${d.ref}-line${i}-take${s}.wav`)}});
document.addEventListener('change',e=>{if(e.target.type==='radio'){state[e.target.name+':verdict']=e.target.value;save()}});
document.addEventListener('input',e=>{if(e.target.dataset.note){state[e.target.dataset.note+':note']=e.target.value;save()}});
save();
</script>""")
print('RES page', f'{OUT}/index.html', flush=True)

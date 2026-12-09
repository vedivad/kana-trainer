# All sentences with Qwen3-TTS (Ono_Anna): four per clip, read as a list of example sentences, cut apart at
# the longest pauses. Several takes; per sentence the take with a fitting length closest to the kana clips'
# pitch is chosen. Writes .cache/qwen3tts/sentences/ (takes, index.html for review) and
# .cache/qwen3tts/chosen-sentences/<id>.wav for scripts/qwen3tts/apply.ts.
#
#   .cache/qwen3tts/venv/bin/python scripts/qwen3tts/sentences.py
import json, os
import numpy as np
import soundfile as sf
import torch
from qwen_tts import Qwen3TTSModel

from cut import clips, pitch, split_into

OUT = '.cache/qwen3tts/sentences'
CHOSEN_DIR = '.cache/qwen3tts/chosen-sentences'
# [{id, kana, written, text, meaning}]; `text` is what VOICEVOX needed to read the sentence right (kana where it
# misread a kanji). This model gets the written form throughout; those sentences are flagged for the ear.
JOBS = json.load(open('.cache/qwen3tts/sentences.json'))
PER_CLIP = 4
# Every clip gets MIN_TAKES; clips with a sentence still lacking a fitting take get more, up to MAX_TAKES.
FIRST_SEED, MIN_TAKES, MAX_TAKES = 7, 3, 8
# The kana clips' pitch (the chosen basic take), which the sentences should sit near.
TARGET_HZ = 250
# Takes picked by ear where the automatic choice sounded off: id -> seed.
# sh-189: take 8 read あした with a k in it ("akshita").
PICKS = {'sh-189': 7}
INSTRUCTION = (
    'Read these example sentences like a teacher: each one clearly and calmly, at a slightly slow but natural pace '
    'with natural intonation, and leave a clear pause of about two seconds after every sentence. '
    'The same even voice throughout. Say nothing else.'
)


def moras(kana):
    return sum(1 for c in kana if c not in ' ゃゅょャュョァィゥェォ')


def plausible(seconds, kana):
    """Whether a clip is about as long as its text: runaway takes are far longer, cut-off ones far shorter."""
    m = moras(kana)
    return 0.09 * m + 0.1 <= seconds <= 0.3 * m + 0.9


os.makedirs(OUT, exist_ok=True)
os.makedirs(CHOSEN_DIR, exist_ok=True)
model = None


def take(group, start, seed):
    """One take of a clip, cut into its sentences: [(clip, seconds, fits)] or None if it didn't come apart."""
    global model
    path = f'{OUT}/group{start:03d}-take{seed}.wav'
    if os.path.exists(path):
        audio, sr = sf.read(path, dtype='float32')
    else:
        if model is None:
            model = Qwen3TTSModel.from_pretrained('Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice', device_map='cuda:0', dtype=torch.bfloat16)
        torch.manual_seed(seed)
        wavs, sr = model.generate_custom_voice(
            text=''.join(j['written'] for j in group), language='Japanese', speaker='Ono_Anna', instruct=INSTRUCTION, max_new_tokens=900
        )
        audio = np.asarray(wavs[0], dtype=np.float32)
        sf.write(path, audio, sr)
    spans = split_into(audio, sr, len(group))
    if spans is None:
        return None, sr
    cut = clips(audio, sr, spans)
    return [(c, len(c) / sr, plausible(len(c) / sr, j['kana'])) for c, j in zip(cut, group)], sr


chosen = {}  # id -> (seed, seconds, hz, candidates) or None
for start in range(0, len(JOBS), PER_CLIP):
    group = JOBS[start : start + PER_CLIP]
    candidates = {j['id']: [] for j in group}
    for n in range(MAX_TAKES):
        if n >= MIN_TAKES and all(candidates.values()):
            break
        seed = FIRST_SEED + n
        result, sr = take(group, start, seed)
        for j, (clip, seconds, fits) in zip(group, result or []):
            if fits:
                candidates[j['id']].append((seed, clip, seconds, pitch(clip, sr)))
    for j in group:
        options = candidates[j['id']]
        if not options:
            chosen[j['id']] = None
            continue
        picked = [o for o in options if o[0] == PICKS.get(j['id'])]
        seed, clip, seconds, hz = min(picked or options, key=lambda o: abs(np.log2(max(o[3], 1) / TARGET_HZ)))
        padded = np.concatenate([np.zeros(int(0.05 * sr), dtype=np.float32), clip, np.zeros(int(0.15 * sr), dtype=np.float32)])
        sf.write(f'{CHOSEN_DIR}/{j["id"]}.wav', padded, sr)
        chosen[j['id']] = (seed, seconds, hz, len(options))
    done = start + len(group)
    print('GRP', f'{done}/{len(JOBS)}', 'takes', n + (0 if n >= MIN_TAKES and all(candidates.values()) else 1),
          'missing', [j['id'] for j in group if chosen[j['id']] is None], flush=True)

missing = [i for i, c in chosen.items() if c is None]
hz = [c[2] for c in chosen.values() if c]
print('RES', len(JOBS) - len(missing), 'of', len(JOBS), 'sentences have a fitting take; missing:', missing, flush=True)
print('RES pitch', f'{np.percentile(hz, 10):.0f}-{np.percentile(hz, 90):.0f} Hz, median {np.median(hz):.0f}', flush=True)

rows = ''
for j in JOBS:
    c = chosen[j['id']]
    flag = '<span class="flag">check the reading</span>' if j['text'] != j['written'] else ''
    if c:
        seed, seconds, pitch_hz, n = c
        play = f'<button data-src="../chosen-sentences/{j["id"]}.wav">▶</button>'
        info = f'take {seed} of {n} fitting · {seconds:.1f} s · {round(pitch_hz)} Hz'
    else:
        play, info = '<span class="flag">no fitting take</span>', ''
    rows += (f'<tr><td>{play}</td><th>{j["written"]} {flag}<small>{j["kana"]} · {j["meaning"]}</small></th>'
             f'<td><small>{j["id"]}<br>{info}</small></td></tr>')
open(f'{OUT}/index.html', 'w').write(
    '<!doctype html><meta charset="utf-8"><title>Qwen3-TTS sentences</title>'
    '<style>body{font:15px system-ui;margin:24px;color-scheme:light dark;max-width:900px}th,td{padding:8px 10px;text-align:left;vertical-align:top;border-top:1px solid #8884}'
    'tbody th{font-size:1.15rem;font-weight:normal}small{opacity:.7;font-size:12px}th small{display:block}'
    'button{font:inherit;padding:4px 12px;border-radius:8px;border:1px solid #8888;background:none;color:inherit;cursor:pointer}'
    '.flag{font-size:12px;color:#e11d48;border:1px solid #e11d48;border-radius:99px;padding:0 8px}button.on{background:#fde68a55}</style>'
    f'<h1>Qwen3-TTS, Ono_Anna: all {len(JOBS)} sentences</h1>'
    '<p>The take chosen for each sentence. “Check the reading” marks sentences where VOICEVOX misread a kanji '
    '(日本, 何, …), so this model may too.</p>'
    f'<table><tbody>{rows}</tbody></table>'
    '<script>const a=new Audio();document.addEventListener("click",e=>{const b=e.target.closest("button[data-src]");if(!b)return;'
    'document.querySelectorAll(".on").forEach(x=>x.classList.remove("on"));b.classList.add("on");a.src=b.dataset.src;a.play()})</script>'
)

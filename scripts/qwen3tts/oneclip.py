# Experiment: a whole set of sounds in ONE clip, asked for in a flat, evenly paced voice, so every sound
# comes from the same take; then cut into one clip per kana.
# Writes .cache/qwen3tts/oneclip/<set>-seed<n>.wav, its pieces <set>-seed<n>-<i>.wav and an index.html.
#
#   .cache/qwen3tts/venv/bin/python scripts/qwen3tts/oneclip.py
import os
import numpy as np
import soundfile as sf
import torch
from qwen_tts import Qwen3TTSModel

from cut import clips, pieces, pitch

OUT = '.cache/qwen3tts/oneclip'
# Per set: its sounds and the seeds to render (one take each).
SETS = {
    'basic': ('アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン', [7, 8, 9, 10, 11, 12, 13]),
    # Voiced sounds, without ヂ and ヅ: they sound the same as ジ and ズ, whose pieces serve for them.
    # In two clips: as one clip of 23 the model always dropped a sound (12 takes, never complete).
    'voiced-gzd': ('ガギグゲゴザジズゼゾダデド', [7, 8, 9, 10]),
    'voiced-bp': ('バビブベボパピプペポ', list(range(7, 23))),
    # Combinations, one clip per set of the course (a sound is a list entry here: two kana each).
    'combos-1': ('キャ キュ キョ シャ シュ ショ チャ チュ チョ ニャ ニュ ニョ'.split(), list(range(7, 19))),
    'combos-2': ('ヒャ ヒュ ヒョ ミャ ミュ ミョ リャ リュ リョ'.split(), list(range(7, 31))),
    # The same sounds given to the model in hiragana (a set named …-hira is): the katakana takes were all lacking.
    'combos-2-hira': ('ヒャ ヒュ ヒョ ミャ ミュ ミョ リャ リュ リョ'.split(), list(range(7, 19))),
    'combos-2-hira-groups': ('ヒャ ヒュ ヒョ ミャ ミュ ミョ リャ リュ リョ'.split(), list(range(7, 19))),
    # Extended katakana (given in katakana: they have no hiragana spelling in normal text).
    'extended-groups': ('ファ フィ フェ フォ ティ ディ ウィ ウェ ヴ'.split(), list(range(7, 19))),
    'combos-3': ('ギャ ギュ ギョ ジャ ジュ ジョ ビャ ビュ ビョ ピャ ピュ ピョ'.split(), list(range(7, 19))),
    'combos-3-hira': ('ギャ ギュ ギョ ジャ ジュ ジョ ビャ ビュ ビョ ピャ ピュ ピョ'.split(), list(range(7, 19))),
    # …-groups: the three sounds of a consonant as one quoted, comma-separated sentence, as in the rows experiment.
    'combos-3-hira-groups': ('ギャ ギュ ギョ ジャ ジュ ジョ ビャ ビュ ビョ ピャ ピュ ピョ'.split(), list(range(7, 19))),
}
# Sentence lengths for …-groups sets that aren't three sounds per consonant.
GROUPS = {'extended-groups': [4, 2, 2, 1]}
# Takes chosen by ear (set -> seed).
CHOSEN = {'basic': 9, 'voiced-gzd': 9, 'voiced-bp': 10, 'combos-1': 15, 'combos-2-hira-groups': 9, 'extended-groups': 16, 'combos-3-hira-groups': 13}
# Complete takes that were listened to and passed over (set -> seeds); hidden from the page.
REJECTED = {'combos-2': list(range(7, 31)), 'combos-3': list(range(7, 19)), 'combos-3-hira': list(range(7, 19)),
            'combos-2-hira': list(range(7, 19))}
FLAT = (
    'Read this as a flat, monotone list. Say every sound at exactly the same pitch and the same loudness, '
    'one at a time, at a slow, steady pace with the same short pause after each sound. '
    'No emotion and no rising or falling melody, not even at the end of a line.'
)


def hiragana(kana):
    """The label shown on the page; the model is given katakana (a lone hiragana は can be read as wa)."""
    return ''.join(chr(ord(c) - 0x60) if 'ァ' <= c <= 'ヶ' else c for c in kana)


def text(kana, name=''):
    quoted = [f'「{hiragana(k) if "-hira" in name else k}」' for k in kana]
    if '-groups' in name:
        sizes = GROUPS.get(name.split('-seed')[0], [3] * (len(quoted) // 3))
        starts = [sum(sizes[:i]) for i in range(len(sizes))]
        return ''.join('、'.join(quoted[a : a + n]) + '。' for a, n in zip(starts, sizes))
    # Every sound is its own sentence: with commas the model recited the whole table in one breath.
    return ''.join(f'{q}。' for q in quoted)


os.makedirs(OUT, exist_ok=True)
model = None


def take(name, kana, seed):
    """A take cut into pieces: (pieces found, pitch per piece, median pitch). Rendered once, then kept."""
    global model
    path = f'{OUT}/{name}.wav'
    if os.path.exists(path):
        audio, sr = sf.read(path, dtype='float32')
    else:
        if model is None:
            model = Qwen3TTSModel.from_pretrained('Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice', device_map='cuda:0', dtype=torch.bfloat16)
        torch.manual_seed(seed)
        wavs, sr = model.generate_custom_voice(text=text(kana, name), language='Japanese', speaker='Ono_Anna', instruct=FLAT, max_new_tokens=1200)
        audio = np.asarray(wavs[0], dtype=np.float32)
        sf.write(path, audio, sr)
    spans = pieces(audio, sr)
    hz = []
    for i, clip in enumerate(clips(audio, sr, spans)):
        sf.write(f'{OUT}/{name}-{i + 1}.wav', clip, sr)
        hz.append(pitch(clip, sr))
    voiced = [h for h in hz if h > 0]
    median = float(np.median(voiced))
    print('RES', name, f'{len(audio) / sr:.1f}s', len(spans), 'pieces for', len(kana), 'sounds;',
          f'pitch {np.percentile(voiced, 10):.0f}-{np.percentile(voiced, 90):.0f} Hz, median {median:.0f}', flush=True)
    return len(spans), hz, median


def section(name, kana, seed, result, chosen):
    n, hz, median = result
    ok = n == len(kana)
    labels = [hiragana(k) for k in kana] if ok else [str(i + 1) for i in range(n)]
    buttons = ''.join(f'<button data-src="{name}-{i + 1}.wav">{k}<small>{round(hz[i])}</small></button>' for i, k in enumerate(labels))
    note = 'one piece per sound' if ok else f'{n} pieces for {len(kana)} sounds: numbered, not labelled'
    mark = ' · <b>chosen</b>' if chosen else ''
    all_button = '<button class="all">▶ all</button>' if ok else ''
    return (f'<div class="take{" chosen" if chosen else ""}"><h3>Take {seed}{mark} <small>{round(median)} Hz · {note}</small></h3>'
            f'<audio controls preload="none" src="{name}.wav"></audio><p class="cut">{buttons}{all_button}</p></div>')


# The pitch every set should match: the chosen basic take's.
html, target = '', None
for set_name, (kana, seeds) in SETS.items():
    results = {seed: take(f'{set_name}-seed{seed}', kana, seed) for seed in seeds}
    chosen = CHOSEN.get(set_name)
    if set_name == 'basic':
        target = results[chosen][2]
    # Chosen take first, then complete takes, closest in pitch to the basic set first.
    order = sorted(seeds, key=lambda s: (s != chosen, results[s][0] != len(kana), abs(np.log2(results[s][2] / target))))
    # Only what is still in play: the chosen take, or, until one is chosen, the complete takes.
    shown = [chosen] if chosen else [s for s in order if results[s][0] == len(kana) and s not in REJECTED.get(set_name, [])]
    if not shown:
        continue
    status = '' if chosen else f' · {len(shown)} candidates from {len(seeds)} takes, pick one'
    html += f'<h2>{set_name.capitalize()} ({len(kana)} sounds){status}</h2><p><small>{hiragana(' '.join(kana) if isinstance(kana, list) else kana)}</small></p>'
    html += ''.join(section(f'{set_name}-seed{s}', kana, s, results[s], s == chosen) for s in shown)

open(f'{OUT}/index.html', 'w').write(
    '<!doctype html><meta charset="utf-8"><title>Qwen3-TTS one clip</title>'
    '<style>body{font:15px system-ui;margin:24px;color-scheme:light dark;max-width:1100px}.cut button{font-size:1.5rem;padding:4px 10px;margin:4px 6px 4px 0;'
    'border-radius:8px;border:1px solid #8888;background:none;color:inherit;cursor:pointer}small{opacity:.7;font-size:12px;font-weight:normal}'
    '.cut small{display:block}audio{width:100%;height:32px}.take{margin:18px 0;padding-left:10px;border-left:3px solid #8884}'
    '.chosen{border-left-color:#be123c}button.all{font-size:1rem!important}button.on{background:#fde68a55!important}h2{margin-top:40px}</style>'
    '<h1>Qwen3-TTS, Ono_Anna: a whole set of sounds in one clip</h1>'
    f'<p>The small number under a kana is its pitch in Hz. Candidates are listed closest in pitch to the chosen basic take ({round(target)} Hz) first; takes that were incomplete or passed over are hidden.</p>'
    f'<p><small>Instruction: “{FLAT}”</small></p>{html}'
    '<script>const a=new Audio();let q=[];const play=b=>{document.querySelectorAll(".on").forEach(x=>x.classList.remove("on"));'
    'b.classList.add("on");a.src=b.dataset.src;a.play()};a.onended=()=>{const n=q.shift();if(n)setTimeout(()=>play(n),300)};'
    'document.addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;'
    'if(b.classList.contains("all")){q=[...b.parentElement.querySelectorAll("button[data-src]")];play(q.shift())}'
    'else if(b.dataset.src){q=[];play(b)}})</script>'
)

# The chosen takes' pieces under the katakana they are, for scripts/qwen3tts/apply.ts to put into the app.
# Padded with silence like the generated clips (SYNTHESIS in scripts/audio/lib.ts: 0.05 s before, 0.15 s after).
CHOSEN_DIR = '.cache/qwen3tts/chosen'
SAME_SOUND = {'ヂ': 'ジ', 'ヅ': 'ズ'}
os.makedirs(CHOSEN_DIR, exist_ok=True)
for set_name, seed in CHOSEN.items():
    for i, k in enumerate(SETS[set_name][0]):
        clip, sr = sf.read(f'{OUT}/{set_name}-seed{seed}-{i + 1}.wav', dtype='float32')
        padded = np.concatenate([np.zeros(int(0.05 * sr), dtype=np.float32), clip, np.zeros(int(0.15 * sr), dtype=np.float32)])
        for name in [k] + [same for same, source in SAME_SOUND.items() if source == k]:
            sf.write(f'{CHOSEN_DIR}/{name}.wav', padded, sr)
print('RES chosen', len(os.listdir(CHOSEN_DIR)), 'sounds in', CHOSEN_DIR, flush=True)

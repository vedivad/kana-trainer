# Experiment: words and sentences with Qwen3-TTS (Ono_Anna). Single words tend to run on after the
# text, so this compares instructions and layouts on a sample, with several takes each.
# Writes .cache/qwen3tts/words/<variant>/<id>-take<n>.wav and an index.html to listen to them.
#
#   .cache/qwen3tts/venv/bin/python scripts/qwen3tts/words.py
import json, os
import numpy as np
import soundfile as sf
import torch
from qwen_tts import Qwen3TTSModel

from cut import clips, pieces, split_into

OUT = '.cache/qwen3tts/words'
SAMPLES = json.load(open('.cache/qwen3tts/samples.json'))
SEEDS = [7, 8, 9]

WORD = (
    'Say this one word once, clearly and calmly, at a slightly slow pace, with its natural Japanese pitch accent, '
    'like a teacher giving a vocabulary example. Say nothing else.'
)
WORD_LIST = (
    'Read this vocabulary list like a teacher: say each word once, clearly and calmly, at a slightly slow pace, '
    'with its natural Japanese pitch accent, and leave a clear pause of about one second after every word. '
    'The same even voice for every word. Say nothing else.'
)
# Short and plain: the longer instruction above sometimes came out with emotion in the voice.
WORD_LIST_FLAT = 'Monotone, without emotion. Say each word once, slowly and clearly. Pause after every word.'
SENTENCE = (
    'Read this sentence once, clearly and calmly, at a slightly slow but natural pace with natural intonation, '
    'like a teacher reading an example sentence to a beginner. Say nothing else.'
)
SENTENCE_LIST = (
    'Read these example sentences like a teacher: each one clearly and calmly, at a slightly slow but natural pace '
    'with natural intonation, and leave a clear pause of about two seconds after every sentence. '
    'The same even voice throughout. Say nothing else.'
)

# variant -> (label, kind, layout, instruction, text of one item); a variant named …-kana is given the kana spelling.
# variant -> (label, kind, layout, instruction, text of one item). Grouped layouts put several items in one clip.
# Variants no longer shown on the page (passed over by ear); their takes stay on disk.
HIDDEN = {'w-plain', 'w-teacher', 'w-list', 's-plain', 's-teacher'}
VARIANTS = {
    'w-plain': ('No instruction', 'words', 'single', None, lambda w: w),
    'w-teacher': ('Quoted, teacher instruction', 'words', 'single', WORD, lambda w: f'「{w}」。'),
    'w-list': ('List of 6 in one clip, cut apart', 'words', 6, WORD_LIST, lambda w: f'「{w}」。'),
    'w-list-kana': ('List of 6, in kana', 'words', 6, WORD_LIST, lambda w: f'「{w}」。'),
    'w-list-kana-flat': ('List of 6, in kana, short monotone instruction', 'words', 6, WORD_LIST_FLAT, lambda w: f'「{w}」。'),
    's-plain': ('No instruction', 'sentences', 'single', None, lambda s: s),
    's-teacher': ('Teacher instruction', 'sentences', 'single', SENTENCE, lambda s: s),
    's-list': ('4 in one clip, cut apart', 'sentences', 4, SENTENCE_LIST, lambda s: s),
}
def moras(kana):
    return sum(1 for c in kana if c not in ' ゃゅょャュョァィゥェォ')


def plausible(seconds, kana):
    """Whether a clip is about as long as its text: runaway takes are far longer, cut-off ones far shorter."""
    m = moras(kana)
    return 0.09 * m + 0.1 <= seconds <= 0.3 * m + 0.9


model = Qwen3TTSModel.from_pretrained('Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice', device_map='cuda:0', dtype=torch.bfloat16)


def generate(text, instruct, seed):
    torch.manual_seed(seed)
    extra = {'instruct': instruct} if instruct else {}
    wavs, sr = model.generate_custom_voice(text=text, language='Japanese', speaker='Ono_Anna', max_new_tokens=600, **extra)
    return np.asarray(wavs[0], dtype=np.float32), sr


def trimmed(audio, sr):
    """The clip without leading and trailing silence, and its length."""
    spans = pieces(audio, sr, pause=10)
    if not spans:
        return audio, 0.0
    clip = clips(audio, sr, [(spans[0][0], spans[-1][1])])[0]
    return clip, len(clip) / sr


results = {}  # (variant, item id) -> [(seed, seconds or None, ok)]
for name, (_, kind, layout, instruct, wrap) in VARIANTS.items():
    items = SAMPLES[kind]
    os.makedirs(f'{OUT}/{name}', exist_ok=True)
    good = total = 0
    for seed in SEEDS:
        if layout == 'single':
            for item in items:
                path = f'{OUT}/{name}/{item["id"]}-take{seed}.wav'
                if os.path.exists(path):
                    clip, sr = sf.read(path, dtype='float32')
                else:
                    clip, _ = trimmed(*generate(wrap(item['written']), instruct, seed))
                    sr = 24000
                    sf.write(path, clip, sr)
                seconds = len(clip) / sr
                ok = plausible(seconds, item['kana'])
                results.setdefault((name, item['id']), []).append((seed, seconds, ok))
                good, total = good + ok, total + 1
        else:
            for start in range(0, len(items), layout):
                group = items[start : start + layout]
                path = f'{OUT}/{name}/group{start}-take{seed}.wav'
                if os.path.exists(path):
                    audio, sr = sf.read(path, dtype='float32')
                else:
                    audio, sr = generate(''.join(wrap(i['kana' if '-kana' in name else 'written']) for i in group), instruct, seed)
                    sf.write(path, audio, sr)
                spans = split_into(audio, sr, len(group))
                complete = spans is not None
                cut = clips(audio, sr, spans) if complete else []
                for i, item in enumerate(group):
                    seconds = len(cut[i]) / sr if complete else None
                    if complete:
                        sf.write(f'{OUT}/{name}/{item["id"]}-take{seed}.wav', cut[i], sr)
                    ok = complete and plausible(seconds, item['kana'])
                    results.setdefault((name, item['id']), []).append((seed, seconds, ok))
                    good, total = good + ok, total + 1
                print('GRP', name, f'group{start} take{seed}', 'cut' if complete else 'too few pieces', flush=True)
    print('RES', name, f'{good}/{total} takes of plausible length', flush=True)


def cell(name, item):
    out = ''
    for seed, seconds, ok in results[name, item['id']]:
        if seconds is None:
            out += f'<span class="bad">take {seed}: not cut</span>'
        else:
            out += (f'<button class="{"" if ok else "bad"}" data-src="{name}/{item["id"]}-take{seed}.wav">▶ {seed}'
                    f'<small>{seconds:.1f} s</small></button>')
    return f'<td>{out}</td>'


html = ''
for kind in ('words', 'sentences'):
    names = [n for n, v in VARIANTS.items() if v[1] == kind and n not in HIDDEN]
    head = ''.join(f'<th>{VARIANTS[n][0]}</th>' for n in names)
    rows = ''.join(
        f'<tr><th>{item["written"]}<small>{item["kana"]} · {item["meaning"]}</small></th>' + ''.join(cell(n, item) for n in names) + '</tr>'
        for item in SAMPLES[kind]
    )
    notes = ''.join(f'<p><small><b>{VARIANTS[n][0]}:</b> {VARIANTS[n][3] or "none"}</small></p>' for n in names)
    html += f'<h2>{kind.capitalize()}</h2>{notes}<table><thead><tr><th></th>{head}</tr></thead><tbody>{rows}</tbody></table>'

open(f'{OUT}/index.html', 'w').write(
    '<!doctype html><meta charset="utf-8"><title>Qwen3-TTS words and sentences</title>'
    '<style>body{font:15px system-ui;margin:24px;color-scheme:light dark;max-width:1200px}th,td{padding:8px 10px;text-align:left;vertical-align:top;border-top:1px solid #8884}'
    'tbody th{font-size:1.2rem;font-weight:normal}small{opacity:.7;font-size:12px;font-weight:normal}th small,button small{display:block}'
    'button{font:inherit;padding:4px 10px;margin:0 6px 4px 0;border-radius:8px;border:1px solid #8888;background:none;color:inherit;cursor:pointer}'
    '.bad{border-color:#e11d48;color:#e11d48}span.bad{font-size:12px;margin-right:8px}button.on{background:#fde68a55}h2{margin-top:36px}</style>'
    '<h1>Qwen3-TTS, Ono_Anna: words and sentences</h1>'
    '<p>Three takes per cell (the number is the take). Red means the length does not fit the text: the take ran on, was cut short, '
    'or the clip could not be cut apart.</p>' + html +
    '<script>const a=new Audio();document.addEventListener("click",e=>{const b=e.target.closest("button[data-src]");if(!b)return;'
    'document.querySelectorAll(".on").forEach(x=>x.classList.remove("on"));b.classList.add("on");a.src=b.dataset.src;a.play()})</script>'
)

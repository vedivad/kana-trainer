# The pieces spoken times are put together from (12 hours, 59 minutes, はん, ごぜん, ごご, まえ, です) with
# Qwen3-TTS (Ono_Anna): four per clip as a flat word list, cut apart at the longest pauses. Several takes; per
# piece the take named in PICKS is used (all were chosen by ear), else the one of fitting length closest to
# the kana clips' pitch.
# The work is done by pieces.py. Writes .cache/qwen3tts/times/ (takes, and index.html to hear them, choose among them and copy the choices
# as text) and .cache/qwen3tts/chosen-times/<id>.wav for scripts/qwen3tts/apply.ts.
#
#   node -e "import('./src/engine/clock.ts').then(m => require('fs').writeFileSync('.cache/qwen3tts/times.json', JSON.stringify(m.timeClipPieces())))"
#   .cache/qwen3tts/venv/bin/python scripts/qwen3tts/times.py
import json

import pieces

JOBS = json.load(open('.cache/qwen3tts/times.json'))  # [{id, kana, romaji}]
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

# Hours, minutes and the rest stay among their own kind; です fills the last minutes clip.
order = sorted(JOBS, key=lambda j: (0 if j['id'].startswith('t-h') and j['id'] != 't-han' else 1 if j['id'].startswith('t-m') and j['id'] != 't-mae' else 2 if j['id'] == 't-desu' else 3))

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



pieces.run(
    out='.cache/qwen3tts/times',
    chosen_dir='.cache/qwen3tts/chosen-times',
    jobs=JOBS,
    order=order,
    picks=PICKS,
    more=MORE,
    variants=VARIANTS,
    examples=EXAMPLES,
    title='time pieces',
    what='times',
    storage_key='kana-trainer:time-takes',
)

# The pieces spoken dates are put together from (7 weekdays, 12 months, 31 days: 50) with Qwen3-TTS
# (Ono_Anna), made like the time pieces: see pieces.py. Per piece the take named in PICKS is used (chosen by
# ear), else the one of fitting length closest to the kana clips' pitch.
# Writes .cache/qwen3tts/dates/ (takes, and index.html to hear them, choose among them and copy the choices
# as text) and .cache/qwen3tts/chosen-dates/<id>.wav for scripts/qwen3tts/apply.ts.
#
#   node -e "import('./src/engine/dates.ts').then(m => require('fs').writeFileSync('.cache/qwen3tts/dates.json', JSON.stringify(m.dateClipPieces())))"
#   .cache/qwen3tts/venv/bin/python scripts/qwen3tts/date_pieces.py
import json

import pieces

JOBS = json.load(open('.cache/qwen3tts/dates.json'))  # [{id, kana, romaji}]: d-w<1-7>, d-m<1-12>, d-d<1-31>
# The take of a piece, by piece id, as settled by ear on the review page (changes there are pasted back and
# recorded here). A piece missing here is chosen automatically, by pitch.
PICKS = {
    'd-w1': 7, 'd-w2': 7, 'd-w3': 7, 'd-w4': 7, 'd-w5': 7, 'd-w6': 9, 'd-w7': 7, 'd-m1': 7,
    'd-m2': 9, 'd-m3': 9, 'd-m4': 9, 'd-m5': 9, 'd-m6': 9, 'd-m7': 210, 'd-m8': 7, 'd-m9': 7,
    'd-m10': 10, 'd-m11': 7, 'd-m12': 7, 'd-d1': 7, 'd-d2': 7, 'd-d3': 7, 'd-d4': 7, 'd-d5': 7,
    'd-d6': 9, 'd-d7': 8, 'd-d8': 8, 'd-d9': 7, 'd-d10': 13, 'd-d11': 7, 'd-d12': 7, 'd-d13': 7,
    'd-d14': 10, 'd-d15': 10, 'd-d16': 10, 'd-d17': 9, 'd-d18': 9, 'd-d19': 9, 'd-d20': 9, 'd-d21': 7,
    'd-d22': 10, 'd-d23': 9, 'd-d24': 9, 'd-d25': 9, 'd-d26': 10, 'd-d27': 9, 'd-d28': 10, 'd-d29': 10,
    'd-d30': 7, 'd-d31': 8,
}
# Pieces that need more to choose from (see pieces.py): none of the first takes was right for しちがつ and とおか.
MORE = {'d-m7': 14, 'd-d10': 14}
VARIANTS = {'d-m7': ['七月', 'シチガツ'], 'd-d10': ['十日', 'トオカ']}

# As exported: weekdays, months, days, each kind in order, four to a clip.
order = JOBS

EXAMPLES = [
    ('Tuesday', ['d-w2']),
    ('April', ['d-m4']),
    ('the 1st', ['d-d1']),
    ('April 14', ['d-m4', 'd-d14']),
    ('July 20', ['d-m7', 'd-d20']),
    ('September 8', ['d-m9', 'd-d8']),
    ('January 24', ['d-m1', 'd-d24']),
    ('May 3, Tuesday', ['d-m5', 'd-d3', 'd-w2']),
    ('December 31, Friday', ['d-m12', 'd-d31', 'd-w5']),
]

pieces.run(
    out='.cache/qwen3tts/dates',
    chosen_dir='.cache/qwen3tts/chosen-dates',
    jobs=JOBS,
    order=order,
    picks=PICKS,
    more=MORE,
    variants=VARIANTS,
    examples=EXAMPLES,
    title='date pieces',
    what='dates',
    storage_key='kana-trainer:date-takes',
)

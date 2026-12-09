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
PICKS = {}
# Pieces that need more to choose from (see pieces.py).
MORE = {}
VARIANTS = {}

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

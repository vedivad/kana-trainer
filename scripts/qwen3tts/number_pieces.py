# The pieces spoken numbers are put together from (1–9, the tens, hundreds, thousands and ten-thousands: 45)
# with Qwen3-TTS (Ono_Anna), made like the time pieces: see pieces.py. Per piece the take named in PICKS is
# used (chosen by ear), else the one of fitting length closest to the kana clips' pitch.
# Writes .cache/qwen3tts/numbers/ (takes, and index.html to hear them, choose among them and copy the
# choices as text) and .cache/qwen3tts/chosen-numbers/<id>.wav for scripts/qwen3tts/apply.ts.
#
#   node -e "import('./src/engine/numbers.ts').then(m => require('fs').writeFileSync('.cache/qwen3tts/numbers.json', JSON.stringify(m.numberClipPieces())))"
#   .cache/qwen3tts/venv/bin/python scripts/qwen3tts/number_pieces.py
import json

import pieces

JOBS = json.load(open('.cache/qwen3tts/numbers.json'))  # [{id, kana, romaji}], n-<value>
# The take of every piece, by piece id, all settled by ear on the review page (changes there are pasted back
# and recorded here: 21 of the 45 differ from the automatic choice). A piece missing here would be chosen
# automatically, by pitch.
PICKS = {
    'n-1': 9, 'n-2': 9, 'n-3': 7, 'n-4': 7, 'n-5': 7, 'n-6': 8, 'n-7': 7, 'n-8': 8,
    'n-9': 9, 'n-10': 7, 'n-20': 7, 'n-30': 9, 'n-40': 8, 'n-50': 10, 'n-60': 10, 'n-70': 8,
    'n-80': 10, 'n-90': 7, 'n-100': 8, 'n-200': 7, 'n-300': 8, 'n-400': 8, 'n-500': 8, 'n-600': 7,
    'n-700': 8, 'n-800': 8, 'n-900': 8, 'n-1000': 8, 'n-2000': 8, 'n-3000': 7, 'n-4000': 8, 'n-5000': 9,
    'n-6000': 10, 'n-7000': 10, 'n-8000': 10, 'n-9000': 7, 'n-10000': 7, 'n-20000': 7, 'n-30000': 8, 'n-40000': 9,
    'n-50000': 7, 'n-60000': 9, 'n-70000': 9, 'n-80000': 9, 'n-90000': 9,
}
# Pieces that need more to choose from (see pieces.py).
MORE = {}
VARIANTS = {}

# By value: ones, tens, hundreds, thousands, ten-thousands, four to a clip.
order = sorted(JOBS, key=lambda j: int(j['id'][2:]))

EXAMPLES = [
    ('47', ['n-40', 'n-7']),
    ('215', ['n-200', 'n-10', 'n-5']),
    ('305', ['n-300', 'n-5']),
    ('680', ['n-600', 'n-80']),
    ('3,650', ['n-3000', 'n-600', 'n-50']),
    ('8,019', ['n-8000', 'n-10', 'n-9']),
    ('10,000', ['n-10000']),
    ('25,000', ['n-20000', 'n-5000']),
    ('74,832', ['n-70000', 'n-4000', 'n-800', 'n-30', 'n-2']),
]

pieces.run(
    out='.cache/qwen3tts/numbers',
    chosen_dir='.cache/qwen3tts/chosen-numbers',
    jobs=JOBS,
    order=order,
    picks=PICKS,
    more=MORE,
    variants=VARIANTS,
    examples=EXAMPLES,
    title='number pieces',
    what='numbers',
    storage_key='kana-trainer:number-takes',
)

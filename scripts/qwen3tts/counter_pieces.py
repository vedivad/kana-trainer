# The 90 counts with counters (nine counters, one to ten: ひとつ, さんにん, ろっぽん) with Qwen3-TTS (Ono_Anna),
# made like the time pieces: see pieces.py. Per count the take named in PICKS is used (chosen by ear), else the
# one of fitting length closest to the kana clips' pitch.
# Writes .cache/qwen3tts/counters/ (takes, and index.html to hear them, choose among them and copy the choices
# as text) and .cache/qwen3tts/chosen-counters/<id>.wav for scripts/qwen3tts/apply.ts.
#
#   node -e "import('./src/engine/counters.ts').then(m => require('fs').writeFileSync('.cache/qwen3tts/counters.json', JSON.stringify(m.counterClipPieces())))"
#   .cache/qwen3tts/venv/bin/python scripts/qwen3tts/counter_pieces.py
import json

import pieces

JOBS = json.load(open('.cache/qwen3tts/counters.json'))  # [{id, kana, romaji}]: c-<counter>-<1-10>
# The take of a count, by piece id, as settled by ear on the review page (changes there are pasted back and
# recorded here). A piece missing here is chosen automatically, by pitch.
PICKS = {
    'c-tsu-1': 8, 'c-tsu-2': 14, 'c-tsu-3': 8, 'c-tsu-4': 7, 'c-tsu-5': 8, 'c-tsu-6': 108, 'c-tsu-7': 14, 'c-tsu-8': 13, 'c-tsu-9': 11, 'c-tsu-10': 13,
    'c-nin-1': 12, 'c-nin-2': 13, 'c-nin-3': 9, 'c-nin-4': 9, 'c-nin-5': 8, 'c-nin-6': 7, 'c-nin-7': 109, 'c-nin-8': 14, 'c-nin-9': 107, 'c-nin-10': 107,
    'c-mai-1': 10, 'c-mai-2': 7, 'c-mai-3': 8, 'c-mai-4': 7, 'c-mai-5': 9, 'c-mai-6': 7, 'c-mai-7': 7, 'c-mai-8': 7, 'c-mai-9': 10, 'c-mai-10': 10,
    'c-dai-1': 7, 'c-dai-2': 7, 'c-dai-3': 8, 'c-dai-4': 8, 'c-dai-5': 8, 'c-dai-6': 8, 'c-dai-7': 8, 'c-dai-8': 8, 'c-dai-9': 8, 'c-dai-10': 9,
    'c-ko-1': 10, 'c-ko-2': 8, 'c-ko-3': 8, 'c-ko-4': 10, 'c-ko-5': 9, 'c-ko-6': 7, 'c-ko-7': 7, 'c-ko-8': 409, 'c-ko-9': 9, 'c-ko-10': 9,
    'c-satsu-1': 9, 'c-satsu-2': 9, 'c-satsu-3': 7, 'c-satsu-4': 8, 'c-satsu-5': 8, 'c-satsu-6': 8, 'c-satsu-7': 8, 'c-satsu-8': 8, 'c-satsu-9': 8, 'c-satsu-10': 8,
    'c-hon-1': 8, 'c-hon-2': 10, 'c-hon-3': 9, 'c-hon-4': 9, 'c-hon-5': 9, 'c-hon-6': 9, 'c-hon-7': 9, 'c-hon-8': 109, 'c-hon-9': 7, 'c-hon-10': 9,
    'c-hai-1': 8, 'c-hai-2': 10, 'c-hai-3': 9, 'c-hai-4': 8, 'c-hai-5': 7, 'c-hai-6': 8, 'c-hai-7': 7, 'c-hai-8': 9, 'c-hai-9': 9, 'c-hai-10': 8,
    'c-hiki-1': 10, 'c-hiki-2': 10, 'c-hiki-3': 10, 'c-hiki-4': 10, 'c-hiki-5': 9, 'c-hiki-6': 7, 'c-hiki-7': 7, 'c-hiki-8': 9, 'c-hiki-9': 9, 'c-hiki-10': 9,
}
# Pieces that need more to choose from (see pieces.py).
# ひとつ, むっつ, とお and ひとり sounded wrong in their first takes: more takes, and takes from the kanji spelling
# (むっつ is from 六つ, はっこ from はっコ). None of the first takes was right for ななにん to じゅうにん, はっこ and はっぽん;
# はっこ written 八個 or 8個 was read "hachiko".
MORE = {
    'c-tsu-1': 14, 'c-tsu-6': 14, 'c-tsu-10': 14, 'c-nin-1': 14,
    'c-nin-7': 14, 'c-nin-8': 14, 'c-nin-9': 14, 'c-nin-10': 14, 'c-ko-8': 18, 'c-hon-8': 14,
}
VARIANTS = {
    'c-tsu-1': ['一つ'], 'c-tsu-6': ['六つ'], 'c-tsu-10': ['十', 'トオ'], 'c-nin-1': ['一人'],
    'c-nin-7': ['ナナニン'], 'c-nin-8': ['八人'], 'c-nin-9': ['キュウニン'], 'c-nin-10': ['十人'],
    'c-ko-8': ['はっ個', 'ハッコ', 'ハッ個', 'はっコ'], 'c-hon-8': ['八本'],
}

# As exported: counter by counter, one to ten, four to a clip.
order = JOBS

EXAMPLES = [
    ('3 chairs', ['c-tsu-3']),
    ('1 person', ['c-nin-1']),
    ('4 people', ['c-nin-4']),
    ('7 sheets', ['c-mai-7']),
    ('6 eggs', ['c-ko-6']),
    ('8 books', ['c-satsu-8']),
    ('3 bottles', ['c-hon-3']),
    ('1 cup', ['c-hai-1']),
    ('10 cats', ['c-hiki-10']),
]

pieces.run(
    out='.cache/qwen3tts/counters',
    chosen_dir='.cache/qwen3tts/chosen-counters',
    jobs=JOBS,
    order=order,
    picks=PICKS,
    more=MORE,
    variants=VARIANTS,
    examples=EXAMPLES,
    title='counts with counters',
    what='counts',
    storage_key='kana-trainer:counter-takes',
)

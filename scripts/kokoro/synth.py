# Renders [{id, text}] in each Kokoro Japanese voice to <out>/<voice>/<id>.wav (24 kHz).
import json, os, sys
import numpy as np
import soundfile as sf
from kokoro import KPipeline

jobs = json.load(open(sys.argv[1]))
voices = sys.argv[2].split(',')
out = sys.argv[3]
pipe = KPipeline(lang_code='j')
for voice in voices:
    os.makedirs(f'{out}/{voice}', exist_ok=True)
    for job in jobs:
        chunks = [r.audio.numpy() for r in pipe(job['text'], voice=voice) if r.audio is not None]
        audio = np.concatenate(chunks) if chunks else np.zeros(2400, dtype=np.float32)
        sf.write(f"{out}/{voice}/{job['id']}.wav", audio, 24000)
        print(voice, job['id'], job['text'], f'{len(audio)/24000:.2f}s', flush=True)

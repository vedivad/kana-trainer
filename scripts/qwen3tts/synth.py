# Renders [{id, text}] in Qwen3-TTS voices to <out>/<voice>/<id>.wav.
#
#   python synth.py <jobs.json> <out dir> [voice,voice,...]
#
# Voices are defined in VOICES below. Each model is loaded once and freed before the next.
import gc, json, os, sys
import soundfile as sf
import torch
from qwen_tts import Qwen3TTSModel

CUSTOM = 'Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice'
DESIGN = 'Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign'

# The designed voice is described once and re-created for every clip from the same seed.
TEACHER = (
    'A calm adult Japanese man with a warm, low voice, speaking standard Tokyo Japanese '
    'slowly and very clearly, like a language teacher pronouncing a single sound for a beginner.'
)

VOICES = {
    'ono_anna': {'model': CUSTOM, 'speaker': 'Ono_Anna'},
    'ono_anna_clear': {
        'model': CUSTOM,
        'speaker': 'Ono_Anna',
        'instruct': 'Speak calmly, slowly and very clearly, like a teacher pronouncing one sound.',
    },
    'designed_teacher': {'model': DESIGN, 'instruct': TEACHER},
}
SEED = 7


def render(model, voice, text):
    torch.manual_seed(SEED)
    if 'speaker' in voice:
        kwargs = {'instruct': voice['instruct']} if 'instruct' in voice else {}
        wavs, sr = model.generate_custom_voice(text=text, language='Japanese', speaker=voice['speaker'], **kwargs)
    else:
        wavs, sr = model.generate_voice_design(text=text, language='Japanese', instruct=voice['instruct'])
    return wavs[0], sr


def main():
    jobs = json.load(open(sys.argv[1]))
    out = sys.argv[2]
    names = sys.argv[3].split(',') if len(sys.argv) > 3 else list(VOICES)
    for repo in dict.fromkeys(VOICES[n]['model'] for n in names):
        model = Qwen3TTSModel.from_pretrained(repo, device_map='cuda:0', dtype=torch.bfloat16)
        for name in (n for n in names if VOICES[n]['model'] == repo):
            os.makedirs(f'{out}/{name}', exist_ok=True)
            for job in jobs:
                audio, sr = render(model, VOICES[name], job['text'])
                sf.write(f"{out}/{name}/{job['id']}.wav", audio, sr)
                print(name, job['id'], job['text'], f'{len(audio) / sr:.2f}s', flush=True)
        del model
        gc.collect()
        torch.cuda.empty_cache()


main()

# Cuts a clip to its speech. The cloning model starts a clip with up to a second of near silence and ends it
# anywhere from at once to a third of a second after the last sound; the clips cut from longer takes (cut.py)
# start about a tenth of a second in. This brings a whole clip to the same shape.
import numpy as np

# Speech starts where the signal passes ONSET of the clip's peak. Not lower: some takes open with half a
# second of breath at 1–2 % of the peak. Quiet onsets (s, h) lie below that too, so a stretch before it is kept.
# It ends where the signal last passes LEVEL, which keeps trailing vowels.
ONSET, LEVEL = 0.04, 0.01
# Kept before the first and after the last sound, with a short fade, and the silence added around that.
KEEP_BEFORE, KEEP_AFTER, FADE = 0.09, 0.08, 0.01
LEAD, TAIL = 0.02, 0.15


def shape(audio, sr):
    """The clip from just before its first sound to just after its last, with a little silence around it."""
    level = np.abs(audio) / np.abs(audio).max()
    loud = np.nonzero(level > LEVEL)[0]
    start = max(0, np.nonzero(level > ONSET)[0][0] - int(KEEP_BEFORE * sr))
    end = min(len(audio), loud[-1] + int(KEEP_AFTER * sr))
    clip = audio[start:end].astype(np.float32).copy()
    n = min(int(FADE * sr), len(clip) // 2)
    ramp = np.linspace(0, 1, n, dtype=np.float32)
    clip[:n] *= ramp
    clip[-n:] *= ramp[::-1]
    silence = lambda seconds: np.zeros(int(seconds * sr), dtype=np.float32)
    return np.concatenate([silence(LEAD), clip, silence(TAIL)])

# Cutting a spoken row into single sounds, and measuring pitch. Shared by rows.py and oneclip.py.
import librosa
import numpy as np

# Cutting: a pause is at least PAUSE seconds below FLOOR_DB (relative to the take's peak).
FLOOR_DB, PAUSE, MIN_PIECE, PAD = -35, 0.12, 0.06, 0.04


def pieces(audio, sr, pause=PAUSE):
    """Spans (start, end) in samples of the stretches of sound between pauses."""
    hop = sr // 100
    frames = len(audio) // hop
    rms = np.sqrt((audio[: frames * hop].reshape(frames, hop) ** 2).mean(axis=1))
    loud = rms > np.abs(audio).max() * 10 ** (FLOOR_DB / 20)
    spans, start, quiet = [], None, 0
    for i, on in enumerate(list(loud) + [False] * int(pause * 100 + 1)):
        if on:
            start, quiet = (i if start is None else start), 0
        elif start is not None:
            quiet += 1
            if quiet >= pause * 100:
                spans.append((start, i - quiet + 1))
                start = None
    pad = int(PAD * sr)
    return [(max(0, a * hop - pad), min(len(audio), b * hop + pad)) for a, b in spans if (b - a) / 100 >= MIN_PIECE]


def pitch(audio, sr):
    """Median pitch of the voiced parts in Hz: the same voice sounds like someone else an octave apart."""
    f0, voiced, _ = librosa.pyin(audio, fmin=55, fmax=500, sr=sr)
    return float(np.median(f0[voiced])) if voiced.any() else 0.0


# Widening: quiet onsets (the hiss of s, the breath of h) and fading tails lie below FLOOR_DB, so a cut
# at the span's edge clips them. Each edge moves outwards while the level stays above EDGE_DB, at most
# to the middle of the pause next to it; then EDGE_PAD of silence and short fades against clicks.
EDGE_DB, EDGE_PAD, FADE_IN, FADE_OUT = -58, 0.03, 0.008, 0.03


def clips(audio, sr, spans):
    """One array per span, widened to take in the whole sound, with faded edges."""
    hop = sr // 200
    frames = len(audio) // hop
    rms = np.sqrt((audio[: frames * hop].reshape(frames, hop) ** 2).mean(axis=1))
    loud = rms > np.abs(audio).max() * 10 ** (EDGE_DB / 20)
    out = []
    for i, (a, b) in enumerate(spans):
        lo = (spans[i - 1][1] + a) // 2 if i else 0
        hi = (b + spans[i + 1][0]) // 2 if i + 1 < len(spans) else len(audio)
        start, end = a // hop, min(b // hop, frames - 1)
        while start - 1 >= lo // hop and loud[start - 1]:
            start -= 1
        while end + 1 <= min(hi // hop, frames - 1) and loud[end + 1]:
            end += 1
        pad = int(EDGE_PAD * sr)
        clip = audio[max(lo, start * hop - pad) : min(hi, (end + 1) * hop + pad)].copy()
        n_in, n_out = int(FADE_IN * sr), int(FADE_OUT * sr)
        clip[:n_in] *= np.linspace(0, 1, n_in)
        clip[-n_out:] *= np.linspace(1, 0, n_out)
        out.append(clip)
    return out


def split_into(audio, sr, n):
    """
    Spans of the n items of a spoken list: cut at the n - 1 longest pauses, so the pauses between items
    only have to be longer than those inside one (a っ, a comma), not a fixed length. None if there are
    fewer than n stretches of sound.
    """
    fine = pieces(audio, sr, pause=0.08)
    if len(fine) < n:
        return None
    gaps = [(fine[i + 1][0] - fine[i][1], i) for i in range(len(fine) - 1)]
    cuts = sorted(i for _, i in sorted(gaps, reverse=True)[: n - 1])
    starts = [0] + [i + 1 for i in cuts]
    ends = cuts + [len(fine) - 1]
    return [(fine[a][0], fine[b][1]) for a, b in zip(starts, ends)]

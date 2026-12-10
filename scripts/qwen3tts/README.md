# Qwen3-TTS voices

[Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS) is an Apache-2.0 TTS model family from Alibaba. The app's
kana and the pieces of times, numbers, dates and counts are made with its Japanese preset voice `Ono_Anna`;
words and sentences are spoken by a voice designed with it and cloned from one clip (`cast/man30.wav`,
`cast_clips.py`). All are stored as overrides (`public/audio/overrides/`) over the VOICEVOX clips. It needs an NVIDIA GPU (a 1.7B model uses a few GB).

```
uv venv --python 3.12 .cache/qwen3tts/venv
uv pip install --python .cache/qwen3tts/venv/bin/python qwen-tts soundfile
```

The models download from Hugging Face on first use (`~/.cache/huggingface`, about 4 GB each). Everything
rendered lands in `.cache/qwen3tts/` (git-ignored); takes are kept, so re-running a script changes nothing
that was already listened to.

## What works

The model often doesn't stop after a short text and keeps producing sound: a single kana ran on in about
half the takes, a single word in a third. What works is putting several items into one clip and cutting it
apart at the pauses (`cut.py`):

| Script | What | How |
|---|---|---|
| `oneclip.py` | kana | A whole set per clip, each sound in quotes (`「か」、「き」、…`), monotone instruction; takes picked by ear (`CHOSEN`). Writes `.cache/qwen3tts/chosen/`. |
| `sentences.py` | sentences | Four per clip with a teacher instruction, cut at the three longest pauses; per sentence the take of fitting length closest to the kana's pitch. Writes `.cache/qwen3tts/chosen-sentences/` and a review page. |
| `times.py` | time pieces | The 76 pieces spoken times are put together from (hours, minutes, はん, ごぜん, ごご, まえ, です): four per clip as a flat word list; every take was picked by ear (`PICKS`). Writes `.cache/qwen3tts/chosen-times/` and a review page to hear the takes and whole times, choose among them and copy the choices as text. |
| `number_pieces.py` | number pieces | The 45 pieces spoken numbers are put together from (one per digit and place: に, よんじゅう, さんびゃく, はっせん, いちまん …), made exactly like the time pieces; both scripts are thin settings around `pieces.py`. Writes `.cache/qwen3tts/chosen-numbers/` and a review page. |
| `date_pieces.py` | date pieces | The 50 pieces spoken dates are put together from (7 weekdays, 12 months, 31 days), again through `pieces.py`. Writes `.cache/qwen3tts/chosen-dates/` and a review page. |
| `counter_pieces.py` | counts | The 90 counts with counters (nine counters, one to ten), again through `pieces.py`. Writes `.cache/qwen3tts/chosen-counters/` and a review page. |
| `apply.ts` | all six | Encodes the chosen clips into `public/audio/overrides/` (`--remove` takes them out, `--only kana\|sentences\|times\|numbers\|dates\|counters`). Run `npm run gen:audio -- --manifest-only` afterwards. |
| `rows.py`, `words.py`, `synth.py` | experiments | Rows as sentences, words and sentence layouts, and the first single-clip audition (`npm run audio:audition`). |

Words were tried (`words.py`) and left with VOICEVOX: lists in kana with a short monotone instruction were
the best variant, but not convincing by ear. The model reports no reading, so nothing here has the reading
check the VOICEVOX clips have; sentences where VOICEVOX misread a kanji are flagged on the review page.

The time pieces are word-like too, but a flat, even reading is what they need: the app plays them back to
back (よじ + じゅうごふん + です), like a station announcement. They have no VOICEVOX clip underneath until
`npm run gen:audio` runs with the engine, so removing them before that leaves spoken times silent.

# Kokoro voices (audition only)

[Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) is an Apache-2.0 TTS model with five Japanese
voices. These files render audition samples into `.cache/kokoro/<voice>/<id>.wav`, which
`npm run audio:audition` picks up as extra columns.

```
docker build -t kana-kokoro scripts/kokoro
node -e "Promise.all([import('./src/data/kana.ts'), import('./scripts/audio/lib.ts')]).then(([k, lib]) =>
  console.log(JSON.stringify(['h-a','h-i','h-u'].map((id) => ({ id, text: lib.clipTextForKana(k.getKana(id)) })))))" > .cache/kokoro-jobs.json
docker run --rm -v "$PWD/scripts/kokoro:/work" -v "$PWD/.cache:/cache" -v kana-kokoro-hf:/root/.cache/huggingface \
  kana-kokoro python synth.py /cache/kokoro-jobs.json jf_alpha,jf_gongitsune,jf_nezumi,jf_tebukuro,jm_kumo /cache/kokoro
npm run audio:audition
```

The model and its Japanese dictionary download on first use (cached in the `kana-kokoro-hf` volume
and the image).

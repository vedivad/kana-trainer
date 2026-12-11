# Kana Trainer

Learn to read and write Japanese hiragana and katakana, then keep going with words, sentences and first grammar.

**[Open the app](https://vedivad.github.io/kana-trainer/)**

<p align="center">
  <img src="docs/screenshots/home.png" alt="The Kana tab with today's test and progress" width="19%">
  <img src="docs/screenshots/question.png" alt="A test question" width="19%">
  <img src="docs/screenshots/strokes.png" alt="Stroke order for あ" width="19%">
  <img src="docs/screenshots/vocabulary.png" alt="The Vocabulary tab" width="19%">
  <img src="docs/screenshots/time.png" alt="The time drill" width="19%">
</p>

## What you get

- **Kana, one row at a time.** A short lesson teaches a few characters. Tests bring each one back shortly before you would forget it.
- **Five ways to answer.** Pick the romaji, pick the kana, listen, type, or write by hand with stroke order.
- **Skip what you know.** A quick check lets you type the kana you can already read and start from there.
- **Reading practice.** 906 words and 237 sentences, shown only once you know all their kana.
- **Vocabulary.** 607 everyday words with their meanings, in the order of a beginner course.
- **Language drills.** Numbers, clock times, dates, counters, particles, verbs and adjectives.
- **A small game.** Kana fall from the top and you type them away.
- **Audio everywhere.** Every character, word and sentence is spoken.

## Your data stays with you

The app has no account and no server. Everything is saved in your browser, and it works offline after the first visit. You can install it like an app, and export or import your progress in Settings.

## Run it yourself

You need Node.js 24 or newer.

```bash
npm install
npm run dev
```

Other useful commands:

| Command | What it does |
|---|---|
| `npm test` | Runs the tests |
| `npm run build` | Builds the app into `dist` |
| `npm run app` | Builds and serves the finished app on port 4173 |

Every push to `main` publishes the app to GitHub Pages.

## Built with

React, TypeScript, Vite, Tailwind CSS, Dexie for storage and ts-fsrs for the review schedule.

## Credits

- Stroke order is based on [KanjiVG](https://kanjivg.tagaini.net/) by Ulrich Apel, licensed under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
- The voices were made with [Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS) and [VOICEVOX](https://voicevox.hiroshiba.jp/) (VOICEVOX:青山龍星).

# Kana Trainer — Project Spec

A local-first PWA for learning hiragana and katakana with spaced repetition (FSRS), smart multiple-choice distractors, typed recall, word practice, stroke-order animation and handwriting practice.

This file is the source of truth. Build in the phases at the bottom, in order. Each phase ends with its acceptance tests passing (`npm test`) before the next one starts.

---

## 1. Stack

| Concern | Choice |
|---|---|
| App | React + TypeScript (strict) + Vite |
| Styling | Tailwind CSS, light/dark mode via `prefers-color-scheme` + manual toggle |
| PWA | `vite-plugin-pwa` (installable, fully offline after first load) |
| Storage | Dexie (IndexedDB). No backend in v1. |
| Scheduling | `ts-fsrs` — check the installed version's API before writing the wrapper |
| Tests | Vitest (engine), Playwright optional later for UI smoke tests |
| Stroke data | KanjiVG (CC BY-SA 3.0 — attribution required on the About screen) |
| Audio | VOICEVOX, generated once at build time by a script; files committed to the repo |

Do not add dependencies beyond these without a clear reason noted in the commit message.

### Architecture rules
- **`src/engine/` is pure.** No imports from Dexie, React or the DOM. Every function that depends on time takes `now: Date` as a parameter. Every function that uses randomness takes an `rng` parameter. This makes the engine fully unit-testable.
- `src/db/` is the only place that touches IndexedDB.
- UI components call engine functions and the db repository; they contain no scheduling or distractor logic.
- All persisted records carry `id`, `updatedAt` and optional `deletedAt` (soft delete), so sync can be added later without migrations.

### Dev servers
Port 5173 is reserved for the user’s own dev server. When you start a dev or preview server for checks, use `--port 5180 --strictPort`, and always stop it when the check is done; never leave servers running at the end of a turn.

`npm run app` builds and serves the production build on port 4173 (strict), the address the user installs the app from as a web app (Helium: Cast, save and share → Install page as app). Its data belongs to that address, separate from the dev server's, so never use 4173 for checks.

### Suggested layout
```
src/
  data/       kana.ts, sets.ts, confusables.ts, words.json, vocabulary.json (+ vocabulary.ts, vocabularyLessons.ts), verbs.ts, adjectives.ts, particles.ts, chapter1.ts and chapter5.ts (+ newCourse.ts: the grammar course taught the new way)
  engine/     rng.ts, romaji.ts, scheduler.ts, rating.ts, mastery.ts,
              session.ts, placement.ts, distractors.ts, words.ts, strokeGrader.ts,
              sentences.ts, game.ts, vocab.ts, vocabSession.ts and vocabPractice.ts (vocabulary), clock.ts (telling the time),
              numbers.ts (counting), age.ts (ages, for the grammar course), dates.ts (dates), counters.ts (counters), verbs.ts and verbGroups.ts (verbs), adjectives.ts (adjective forms), particles.ts (particles), pieces.ts (shared by the drills), peek.ts (romaji on hover or tap), grammar.ts (the grammar course and the Grammar tab's Today), lesson.ts and coursePractice.ts (lessons and practice taught the new way), …
  db/         schema.ts, repo.ts, exportImport.ts
  ui/         screens/, components/
scripts/      gen-audio.ts, build-strokes.ts, validate-content.ts
sync-worker/  the sync server (Cloudflare Worker + D1, its own project)
public/       audio/, strokes/
```

---

## 2. UI

- English UI, clean and minimal. Kana are displayed very large (they are the content).
- Light and dark themes. **Right from the first paint:** `index.html` declares both (`<meta name="color-scheme">`) and a small inline script in its head sets the `dark` class before anything is drawn. Before, the class came with the bundle, so a dark page started out light. The theme setting is in the database, which can't be read that early, so `ui/theme.ts` keeps a copy in `localStorage` (`THEME_STORAGE_KEY`, the key the inline script reads; a test holds the two together). The database stays the truth. The installed app's splash colour is one fixed value in the manifest (light).
- **Script modes:** hiragana and katakana are separate courses, switched with a ひらがな | カタカナ toggle on the Kana tab (§7). Each has its own accent colour, applied app-wide via `data-script` on `<html>`: warm rose for hiragana, cool indigo for katakana. Components use the `accent-*` colours, never a fixed hue.
- Mobile-first layout; must be usable one-handed on a phone and comfortable on desktop.
- Keyboard support on desktop: number keys 1–4 select multiple-choice options, Enter submits/continues.
- **The installed app** (after the user's use of it on a phone and in Chromium): a new version is installed by the service worker in the background and waits (`registerType: 'prompt'`, registered in `main.tsx`); it is applied, which reloads the page, only while a tab is showing and no text field has the focus (`ui/appUpdate.ts`, `TabShell`), never in a session or lesson. It is looked for at launch, whenever the app comes into view and hourly. Before, a new version showed only after F5, which the installed app has no button for. The page doesn't bounce at its ends in the installed app (`overscroll-behavior-y: none` in standalone mode; on phones the bottom bar moved with it), and screens are as tall as the window inside `#root`'s safe-area padding (`min-h-safe`): with `min-h-dvh` every screen was that padding taller than the window, so even a short page scrolled on a phone with a notch or a gesture bar.
- **Motion** (added after the README): every animation is defined in `src/ui/motion/motion.css` (durations, easings, keyframes, and what is left under reduced motion); components only use its class names (`motion-fade`, `motion-slide-up`, `motion-rise`, `motion-shake`). Sheets slide up and away (`useExit` lets them finish before they are removed). **Questions and answers stay instant:** entrances, a swell for right, a shake for wrong and a press effect on buttons were tried in the kana sessions and taken out, because it felt slower. Motion belongs to moments that happen once, not to what is repeated all session.

---

## 3. Content

### 3.1 Sets (same structure for both scripts)

| # | Set | Hiragana |
|---|---|---|
| 1 | a-row | あ い う え お |
| 2 | ka-row | か き く け こ |
| 3 | sa-row | さ し す せ そ |
| 4 | ta-row | た ち つ て と |
| 5 | na-row | な に ぬ ね の |
| 6 | ha-row | は ひ ふ へ ほ |
| 7 | ma-row | ま み む め も |
| 8 | ya-row | や ゆ よ |
| 9 | ra-row | ら り る れ ろ |
| 10 | wa-row | わ を ん |
| 11 | ga-row | が ぎ ぐ げ ご |
| 12 | za-row | ざ じ ず ぜ ぞ |
| 13 | da-row | だ ぢ づ で ど |
| 14 | ba-row | ば び ぶ べ ぼ |
| 15 | pa-row | ぱ ぴ ぷ ぺ ぽ |
| 16 | combos I | きゃ きゅ きょ しゃ しゅ しょ ちゃ ちゅ ちょ にゃ にゅ にょ |
| 17 | combos II | ひゃ ひゅ ひょ みゃ みゅ みょ りゃ りゅ りょ |
| 18 | combos III | ぎゃ ぎゅ ぎょ じゃ じゅ じょ びゃ びゅ びょ ぴゃ ぴゅ ぴょ |

Katakana uses the same 18 sets plus:

| 19 | extended (katakana only) | ファ フィ フェ フォ ティ ディ ウィ ウェ ヴ |

Small っ/ッ and the long-vowel mark ー have no standalone cards. They are taught through word practice.

Kana `kind`: `base` (sets 1–10), `voiced` (11–15), `combo` (16–18), `extended` (19).

### 3.2 Romaji — strict Hepburn, ASCII only

`src/engine/romaji.ts` exports `toRomaji(kana: string): string`, the single source of truth for every romaji string in the app, including word answers.

Rules:
- shi, chi, tsu, fu, ji, zu, n, o (for を)
- じ and ぢ → `ji`; ず and づ → `zu`; を → `o`
- Combinations: kya, sha, cha, ja, nya, hya, mya, rya, gya, bya, pya (and -u/-o)
- ん → `n`, but `n'` before a vowel or y (かんい → `kan'i`)
- Small っ doubles the next consonant; before ch it becomes `tch` (まっちゃ → `matcha`, きって → `kitte`)
- Long vowels are written literally: おう → `ou`, ええ → `ee`. Katakana ー repeats the previous vowel (コーヒー → `koohii`)
- Extended katakana: fa, fi, fe, fo, ti, di, wi, we, vu
- Loanword digraphs シェ she, チェ che, ジェ je (romanized for words; no cards of their own; see §3.4)

**Homophones** (identical romaji): じ/ぢ, ず/づ, お/を, and their katakana equivalents. They also sound identical, so ぢ, づ, を (and ヂ, ヅ, ヲ) get **no listening cards**.

**Telling them apart where romaji is the question** (added after the vocabulary): a writing card or a "pick the kana" question for を showed only "o", the same as お's. The later kana of each pair now shows its second spelling in smaller, muted type: **o (wo)**, **ji (di)**, **zu (du)** (`otherSpelling` in `engine/homophones.ts`, `components/RomajiPrompt.tsx`; writing cards, romaji → kana questions and the quick check's second pass). These are Nihon-shiki's spellings, printed this way on many kana charts and what a Japanese keyboard takes. They are never an answer: typed romaji stays `o`, `ji`, `zu` (§3.3), and every other screen shows the plain romaji.

### 3.3 Typed answers
Typed answers must match the strict Hepburn string exactly, after lowercasing and trimming whitespace. No alternative spellings are accepted.

### 3.4 Word list (`src/data/words.json`)
Draft this yourself as part of Phase 7. Target ~300 hiragana words and ~150 katakana words.

```ts
interface Word {
  id: string;
  kana: string;        // as it would be typed in kana
  romaji: string;      // MUST equal toRomaji(kana); こんにちは and こんばんは are the two exceptions (wordRomaji)
  meaning: string;     // short English gloss
  kanji?: string;      // shown after answering, if the word is usually written in kanji
  script: 'hiragana' | 'katakana';
  category: string;
}
```

Categories:
- **Hiragana:** greetings and everyday phrases, food and drink, animals, household objects, body, family, nature and weather, colors, numbers, time and days, places, common verbs (dictionary form), common adjectives.
- **Katakana:** loanwords — food, drinks, technology, sports, clothing, countries, everyday objects.

Rules:
- Common, everyday words only.
- Spread across all sets, so early learners (only a few rows learned) still have some eligible words. Include many short 2–3 kana words.
- No particles. Avoid words where は/へ are read as wa/e. Avoid words where common pronunciation differs from the literal kana. **Two exceptions** (added with the course's words): こんにちは and こんばんは, too basic to leave out, are `konnichiwa` and `konbanwa` (`IRREGULAR_READINGS` and `wordRomaji` in `engine/words.ts`, which validation and the audio reading check go through instead of `toRomaji`). The list stays at exactly these two; a test holds that.
- Words are split into units with `splitKana` (`engine/romaji.ts`), the same tokenizer `toRomaji` uses. Every unit must be a content kana, っ/ッ, ー, or one of the loanword digraphs シェ チェ ジェ (しぇ ちぇ じぇ in hiragana).
- Loanword digraphs are single units for romaji but count as their two components for eligibility: a word containing シェ is eligible only when both シ and エ have been introduced.
- `scripts/validate-content.ts` and a Vitest test assert: every `romaji === toRomaji(kana)`, no duplicate ids, every unit is valid as above, and a word's kana all belong to its `script`. Validation and eligibility both go through `requiredKanaIds` (`engine/words.ts`), so they cannot drift apart.

As built (Phase 7): 553 words (376 hiragana, 177 katakana), 836 (612 and 224) since the vocabulary added its 283, 906 (669 and 237) since the words of the user's course were added; `npm run validate:content` prints problems and how many words each set unlocks. Ids are `wh-<romaji>` / `wk-<romaji>` (apostrophes dropped), with a meaning suffix for homographs (`wh-hashi-bridge`, `wh-hashi-chopsticks`); they double as audio file names. Regular long vowels (おう, えい) are allowed: Hepburn writes them literally (`gakkou`, `tokei`), only irregular readings are avoided.

---

## 4. Data model (Dexie)

```ts
type Script = 'hiragana' | 'katakana';
type Mode = 'recognition' | 'recall' | 'listening' | 'typed' | 'writing';

interface Kana {             // static, from src/data, not stored in DB
  id: string;                // 'h-ka', 'k-kya', ...
  char: string;
  romaji: string;
  script: Script;
  setId: string;             // 'h-ka-row'
  kind: 'base' | 'voiced' | 'combo' | 'extended';
}

interface CardRecord {
  id: string;                // `${kanaId}:${mode}` (deterministic)
  kanaId: string;
  mode: Mode;
  fsrs: SerializedFsrsCard;  // ts-fsrs card state, dates as ISO strings
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

interface ReviewLogRecord {
  id: string;
  cardId: string;
  rating: 1 | 2 | 3 | 4;     // Again | Hard | Good | Easy
  correct: boolean;
  responseMs: number;
  answer: string;            // what the user chose/typed
  reviewedAt: string;
  updatedAt: string;
}

interface ConfusionRecord {
  id: string;
  targetKanaId: string;
  chosenKanaId: string;
  mode: Mode;
  at: string;
  updatedAt: string;
}

interface IntroducedRecord { kanaId: string; at: string; placed?: boolean; updatedAt: string }  // placed: by the placement check (§5.5)
interface SetUnlockRecord { setId: string; at: string; manual: boolean; updatedAt: string }
interface WordAttemptRecord { id: string; wordId: string; correct: boolean; answer: string; at: string; updatedAt: string }
// Added later: SentenceAttemptRecord (Phase 10), GameRunRecord (game), TimeAttemptRecord (telling the time), NumberAttemptRecord (counting), DateAttemptRecord (dates), CounterAttemptRecord (counters), VerbAttemptRecord (verbs), AdjectiveAttemptRecord (adjective forms), ParticleAttemptRecord (particles), VocabCardRecord, VocabReviewRecord and VocabMissRecord (vocabulary), GrammarProgressRecord (the grammar course); see src/types.ts.

interface Settings {
  newSetsPerDay: number;         // default 1; a suggested pace, not a limit (see §5.5)
  newWordsPerDay: number;        // default 5; vocabulary's suggested pace
  maxReviewsPerDay: number;      // default 200
  theme: 'system' | 'light' | 'dark';
  audioEnabled: boolean;         // default true
  autoplayAudio: boolean;        // default true (plays after answering)
  activeScript: Script;          // default 'hiragana'; the Home mode (§2)
  practiceModes: Mode[];         // default recognition, recall, listening; Practice's question types (§5.5)
}
```

Export/import: Settings screen exports all tables as one JSON file and can import it (replace-all, with a confirmation).

---

## 5. Scheduling

### 5.1 FSRS config
- `request_retention: 0.9`, fuzz enabled
- Short-term learning steps: 1m, 10m; relearning step: 10m
- Wrap ts-fsrs in `engine/scheduler.ts` so the rest of the app never imports it directly.

### 5.2 Cards per character and mode unlocks
A character is **introduced** when its intro screen is shown (char, romaji, audio, stroke animation). Its cards are then created when their unlock condition is met. Cards created at introduction are due immediately; cards created later by an unlock (or by enabling a mode in a later build) are due from the start of the next local day, so finishing a session never immediately produces another one:

| Mode | Prompt → answer | Unlocks when |
|---|---|---|
| recognition | kana → pick romaji (MC) | on introduction |
| listening | audio → pick kana (MC) | on introduction (not for ぢ づ を ヂ ヅ ヲ) |
| recall | romaji → pick kana (MC) | recognition stability ≥ 1 day |
| typed | kana → type romaji | recognition stability ≥ 3 days |
| writing | romaji → draw kana | recall stability ≥ 3 days; single kana only (no combos) |

### 5.3 Rating rules (`engine/rating.ts`)
- **Multiple choice** (recognition, recall, listening):
  - wrong → Again
  - correct and `responseMs ≤ threshold` → Good
  - correct and slower → Hard
  - Thresholds: recognition 3000 ms, listening 3500 ms, recall 4000 ms (constants in one config file). Never rate MC as Easy. (Easy is used once: for a character typed right in the placement check, §5.5.)
- **Typed:**
  - exact match → Good
  - Levenshtein distance 1 → Hard, treated as correct, with the correct spelling shown — but only if the expected answer has 4+ letters and the typed answer is not itself the romaji of a kana (that is a confusion, not a typo). Single-kana romaji are all ≤ 3 letters, so kana cards get no typo leniency (`ki` for か is Again).
  - otherwise → Again
- **Writing:**
  - all strokes correct first try → Good
  - 1–2 strokes needed correction → Hard
  - 3+ corrections or "show me" used → Again

Every wrong MC answer writes a `ConfusionRecord`.

### 5.4 Mastery (`engine/mastery.ts`)
All values are derived from card state; never stored. Thresholds are constants in one config file.
- **Card learned:** FSRS state is Review and stability ≥ 3 days.
- **Character learned:** its recognition and recall cards are learned.
- **Character mastered:** recognition and recall stability ≥ 14 days.
- **Character score (0–100):** how solid the character is. Per reviewed card, stability on a log scale (full at `SCORE_FULL_STABILITY_DAYS` = 30: about 40 when learned at 3 days, 80 when mastered at 14) times its current retrievability, so it fades when left unreviewed; averaged over the reviewed cards (cards not reviewed yet, e.g. a mode just unlocked, don't count). Retrievability alone was near 100 % right after any review, so every practised character looked the same. Used for the heatmap (a pale-to-full green with a "Just started → Solid" legend); gray if not introduced.
- **Next set unlocks** when every character in the current set is learned. Unlocks are advice, not barriers: Learn may start the next set early (§5.5), which records a manual unlock.
- **Katakana is never locked** (changed with the placement check's script switch): the toggle switches at once, and each script's first set is unlocked from the start (`computeSetUnlocks`). While nothing of katakana is introduced and the basic hiragana (sets 1–10) aren't all mastered, Today shows one line of advice above "Learn a-row" (`katakanaNotice`): "Katakana is easier once the basic hiragana are solid. Start whenever you like; you can switch back and forth any time." It gives no count, since mastery lags what someone placed by the check can already read. Before, katakana unlocked by mastering sets 1–10 or by a manual override (a confirmation on the toggle and an "Unlock katakana early" switch in Settings, stored as `katakanaUnlockedManually`); a stored value of that setting is ignored.

### 5.5 Sessions (`engine/session.ts`)
There are three kinds of session. Each produces an ordered queue.

**Test** (the scheduled review; counts toward progress):
1. Every due card (due ≤ now) across all sets, sorted by lowest retrievability first, capped at `maxReviewsPerDay` minus reviews already done today.
2. Nothing new is taught in a test.

**Learn** (introduce one set; counts toward progress), implemented in `engine/learn.ts`:
1. Which set (`nextLearnSet`): in the active script, a set left partly introduced (e.g. an abandoned session) first; otherwise the first set in course order with nothing introduced, unlocked or not. There is no picker. New material is always introduced a **whole set at a time**.
2. **Quick check** (always on, with an "I'm new to these, skip the check" button), in two passes so the reverse question never directly follows its forward one:
   - **Pass 1, type it:** every not-yet-introduced character of the set in shuffled order; the learner types the romaji. Only an exact match counts (after lowercasing and trimming), so guessing doesn't work.
   - **Pass 2, pick it:** romaji → kana multiple choice (options from the set itself), only for characters typed right, in a different shuffled order.
   - Right in both passes = **known**. "I don't know" is always available. No feedback is shown and nothing is logged for wrong check answers (the characters haven't been taught).
3. **Overview**: the whole set with romaji, each marked known / new (or "started" for characters introduced in an earlier session).
4. Known characters are introduced when the overview is left; their typed quick-check answer is their first graded answer (Good).
5. **Teaching**: new characters in balanced groups of at most 3 (5 → 3 + 2, 12 → 3 × 4). Per group: an intro screen per character (char, romaji, "Don't confuse with" visual look-alikes that are already introduced or in the set; audio and stroke animation from Phases 6 and 8), then one graded kana → romaji question per character, then ungraded romaji → kana questions mixed with up to 2 questions on earlier groups.
   - **Voiced rows (sets 11–15) are taught as a rule, not as characters** (`engine/voicing.ts`): their shapes are known, only the mark is new. The row is one group whatever its size, opened by a single rule screen in place of the intro screens: "Two small strokes turn k into g" (or "A small circle turns h into p"), then each character next to the one it is made from (か → が), tappable for audio. Characters that break the rule or sound like an earlier one are flagged (じ "not zi", ぢ "like じ", づ "like ず"). Leaving the screen introduces the row's new characters; the graded and ungraded questions follow as usual. Stroke order stays available on the character's page.
6. **Final round**: every character of the set once, ungraded, alternating directions.
7. Grading: each character's first graded answer updates its card (as in a test). All other Learn questions are ungraded: they only log confusions. A missed question comes back 2–3 questions later within its own group (graded misses are graded again), following the comeback rules below.
8. There are no hard limits, only **at most one calm line of advice** above the Learn button (`learnAdvice`), phrased as a question rather than a barrier:
   - **Learned today:** once the script's suggested pace (`newSetsPerDay`) is reached today (a set is *started* on the day its first character is introduced; a voiced row counts as a third of a set, `LEARN.ruleSetsPerPaceSet`, so ga, za and da fit in one day): "You learned a-row today. Feeling confident with it? Go ahead. Your tests will then cover the new set too, so they'll run a little longer for a few days."
   - **Still shaky:** otherwise, if the previous set isn't fully learned and some of its characters were missed in the last `LEARN.slipWindowDays` (3) days, in tests, learn or practice: "a-row still has a few slips. A practice round first might help, or go ahead if you feel ready."
   - Nothing when finishing a partly introduced set, after a clean previous set, or once the previous set is learned. A flawless Learn session never triggers advice by itself; "learned" (§5.4) stays a long-term measure confirmed by later tests.
   - Learning a set that isn't unlocked records a manual `SetUnlockRecord`.

**Kana I already know** (placement; agreed after the vocabulary), implemented in `engine/placement.ts`:
- **Why:** someone who can already read hiragana had to sit through 18 Learn sessions before words, sentences and vocabulary opened, with the pace advice telling them to slow down. A bare "mark as known" switch was considered and dropped: everything else assumes introduced characters were taught or shown to be known, and a switch flipped too generously fills the tests with failures.
- **Where:** `#/placement`, full screen (`PlacementScreen`, `PlacementController`), for one script at a time. Opened from Settings → Study ("Kana I already know", "Check", the same whichever script is active; disabled once every character of both scripts is introduced) and, while nothing of the active script is introduced, from one line under Today's Learn button ("Already know some hiragana? Skip ahead").
- **Which script:** a Hiragana | Katakana switch on top of the choosing page, starting on the active script; the title, the sets and the accent colour follow it (`chooseScript`; not once the check has started). At first the check followed the header's toggle, which nobody would guess from a row in Settings, where everything else is the same for both scripts. Someone who knows both does one check after the other. A check that stored something leaves its script as the active one, so Done shows the Kana tab of what was checked; with nothing typed right the active script stays.
- **Choosing:** the script's sets as toggles, three across, with the shortcuts "The basic rows" and "All hiragana"; sets with nothing left are ticked and disabled, a partly introduced set asks only what is left. The page says how many characters and about how long (`PLACEMENT.secondsPerCharacter`).
- **The check:** every chosen character once, shuffled; the romaji is typed (exact match, as in Learn's quick check; only its first pass, no picking), without feedback, with "I don't know" and "Stop here and keep what I typed right". Silent. Closing with × stores nothing.
- **What is typed right** is introduced (`IntroducedRecord.placed`) when the check ends or is stopped, in one write (`recordPlacement`): its kana → romaji card is reviewed by the typed answer as **Easy** (the one place Easy is used: the card goes to review with about 8 days of stability, where the Good of Learn's quick check would ask again in ten minutes), which opens romaji → kana and typing at once; those and the listening card are made on the spot, first due on a later day. Nothing is due right after the check. The characters' sets get a manual unlock.
- **Spread:** those other cards come up `PLACEMENT.charactersPerDay` (15) characters a day from tomorrow, in course order and equal shares (`placementDays`): the 46 basic kana over 4 days, a whole script over 7, instead of 300 cards in one test. So the claim is confirmed over the following days in the harder question types. A character isn't "learned" by placement alone (§5.4 needs its romaji → kana card too).
- **What is missed** (or not reached) stays untaught: its set is partly introduced, so Learn finishes it next (`nextLearnSet`), with its own quick check.
- **Pace:** placed characters don't start a set for the day's pace (`setsStartedToday`, `learnAdvice`), so Learn doesn't advise slowing down after a placement. A set finished by Learn the same day counts as usual.
- **The result:** "43 of 46 already known", every chosen set with its characters (known, left for Learn, started before), when the first tests start and over how many days, how many words and sentences can now be read, and which set Learn takes next. Done leads to the Kana tab. Persistent storage is asked for, as after a Learn session.
- Tests: the characters asked, the spread, the cards made (states, due days, modes), pace and next set with placed characters, the stored placement, the controller (whole flow, stopping early, leaving, nothing right, a whole script, the other script and the active script afterwards, Home afterwards).

**Practice** (free training; never touches scheduling):
0. **Question types** (`settings.practiceModes`, toggled in Home's Practice card; at least one stays on): any of kana → romaji, romaji → kana, listening (needs audio), typing and writing (single kana). The toggles share their row in equal columns, so it is filled to the edge. Practice ignores mode unlocks: every introduced character can be practised in every chosen type; characters without a card for a type get an in-memory stand-in (never saved) that borrows the character's recognition state for weighting.
1. Up to 20 cards in the chosen types from every introduced character, sampled without replacement, weighted towards weak cards (low retrievability) and characters in recent personal confusions (weights in `engine/config.ts`).
2. Answers update no card and write no review log. Wrong answers still write a `ConfusionRecord` and come back later in the session.
3. **Choose sets:** the learner can instead pick any sets of the active script, learned or not (outside the course, for fun or other needs). Like everything on Home, the picker follows the script toggle; sets of the other script are ignored. Every character of the chosen sets is eligible in recognition, recall and listening (as in §5.2). Characters without cards get in-memory cards that are never saved, and count as introduced for that session's distractors only. Nothing is persisted except confusions. The choice is remembered per script in `localStorage`.
   - **As built after the vocabulary's Practice card:** the choice is a lasting one, not a round started from the picker. The Practice card names it in its corner ("All learned kana", "ka-row, sa-row", "3 sets"); the link opens the picker ("Which kana": "All learned kana", then the sets as toggles in equal columns), and "Start practice" asks what the link says until it is changed (`ui/practiceSets.ts`). Before, "Custom practice" was a second button next to "Start practice" and its choice held for one round; the choice couldn't be seen on the card, and phones had it behind the options icon. On phones the tile is too small for a link: its line names the chosen sets, and the options sheet holds the question types and the same picker. Chosen sets can be practised before anything is learned. Sets picked for a round in the old picker are dropped, so nobody starts with a leftover choice.

**Script modes:** every session covers only the active script (`settings.activeScript`). The review cap is shared.

**No gates (Home):** nothing is ever locked behind a test. While a test is due in the active script (anything due within today's review cap), the Learn and Practice cards each show one calm line encouraging the test first (it replaces the Learn advice): reviews before new material keep backlogs from building up, and practising right before a test makes it easier than it should be.

**Ordering and comebacks:**
- No two consecutive items for the same character, and no item for the same character within 3 positions when avoidable.
- **Comebacks (all session kinds):** only a wrong answer brings a card back in the same session, roughly 3–5 items later (2–3 within a Learn group), at most twice per card per session (`SESSION.maxRequeuesPerCard`). A correct but slow answer (Hard) is left to the schedule. A card never comes twice in a row: if no other item is left to put in between, it waits for the next session.
- Learn sessions follow the fixed group structure above instead; they only avoid asking the same character twice in a row.

---

## 6. Distractor engine (`engine/distractors.ts`)

`buildOptions(target, mode, ctx, rng, n = 4): Option[]`, where `ctx` contains introduced characters, active scripts and confusion counts.

### 6.1 Candidate pool
- Only **introduced** characters (never something the learner hasn't seen).
- Same script as the target, plus the other script for cross-script look-alikes when both scripts are active (recall and listening modes only).
- **Except identical twins** (added after use): へ/ヘ, べ/ベ and ぺ/ペ look the same, so "hiragana for 'he'" with ヘ among the options can't be answered by looking. They are never each other's options (`SAME_SHAPE` in `data/confusables.ts`, relation `same`); they stay look-alikes on the intro screen. The other cross-script pairs differ enough to stay.
- When both scripts are active, the prompt of recall and listening questions names the target script ("hiragana for 'he'").
- Exclude the target itself.
- **Homophone guard:** exclude any candidate whose answer string equals the target's answer string (covers じ/ぢ, ず/づ, お/を and kana→romaji duplicates). Option answer strings must be unique.
- If fewer than `n − 1` candidates exist, reduce the option count (minimum 2 options).

### 6.2 Selection
1. **Close slots:** 1 if the target card is new/learning, 2 if it is in Review state. Sample without replacement from the close pool, weighted:
   - visual confusable tier 1: weight 3
   - visual confusable tier 2: weight 2
   - sound confusable: weight 2
   - dakuten/handakuten sibling: weight 2
   - personal confusion: +1 per logged confusion in either direction, capped at +5, halving every 30 days
2. **Same-set slot:** 1 random candidate from the target's set, if one is available and not already picked.
3. **Fill** the remaining slots uniformly from the candidate pool.
4. Shuffle option positions with Fisher–Yates.

Pools by mode:
- **recognition:** visual, dakuten, personal
- **recall:** visual, sound, dakuten, personal, cross-script
- **listening:** sound, dakuten, personal, plus visual tier 1 at half weight

`engine/rng.ts` provides a seedable PRNG (e.g. mulberry32). Production seeds from time; tests use fixed seeds.

### 6.3 Confusables (`src/data/confusables.ts`)
Groups are symmetric: every member confuses with every other member in the group. Extend these if you find well-known pairs missing.

**Hiragana — visual tier 1**
- あ お
- ぬ め
- ね れ わ
- る ろ
- は ほ
- さ ち
- さ き
- い り
- こ に
- ま も
- し つ
- く へ
- け は

**Hiragana — visual tier 2**
- め の
- ぬ ね
- お む す
- ら ち
- う ら
- た な
- き ま
- て そ
- ゆ よ
- ろ ち
- い こ
- ん そ
- は ば ぱ (as shapes; also listed as dakuten siblings)

**Katakana — visual tier 1**
- シ ツ
- ソ ン
- シ ン
- ク ケ タ
- ワ ウ フ
- ス ヌ
- ナ メ
- チ テ
- ア マ
- ユ コ
- コ ロ
- ル レ
- ノ ソ

**Katakana — visual tier 2**
- ヲ ヨ
- ラ ヲ
- セ ヒ
- ヤ セ
- ム ス
- エ ユ
- ホ オ
- ヘ ハ

**Cross-script look-alikes**
- へ ヘ
- り リ
- か カ
- き キ
- せ セ
- も モ
- や ヤ
- べ ベ
- ぺ ペ

**Sound confusables** (both scripts, defined by romaji)
- shi chi su tsu
- hi shi
- fu ho u
- nu mu ru
- ra da
- o u
- za ja
- zu ju
- ka kya; ko kyo; ku kyu (and the same for every combo against its plain counterpart, e.g. su shu, so sho, ru ryu)

**Dakuten/handakuten siblings:** generated automatically from the content (か/が, は/ば/ぱ, しゃ/じゃ, …).

---

## 7. Screens

**Navigation (as built, Phase 9 redesign):** the main screens share a frame (`TabShell`): the title on top and four tabs, Kana · Vocabulary · Grammar · Settings (**Grammar was called Language** until the grammar course became the main part of it, §10 Grammar tab) (a fifth, Stats, was dropped: see §7.5) (**Kana was called Study** until the Vocabulary and Language tabs made that name too wide: it was the only tab named after an activity, and vocabulary is study too; "Study" in the notes below means this tab; Settings keeps a "Study" group for the paces) (Characters was a tab until Vocabulary came; see §7.4): a bottom bar on phones, a row under the header on tablets, and on desktops (`lg`) a sidebar with the title and vertical tabs next to wide content. On a phone, Study fits the screen without scrolling. **The ひらがな | カタカナ toggle is shown only on the tab it changes, Kana** (Stats too while it existed): in the header next to the title on phones and tablets, at the top of the content on desktops. From tablet width on each script also has its English name in parentheses, "ひらがな (Hiragana)"; on phones it would push the title onto two lines. It sat in every tab's header until it was noticed that on Vocabulary, Language and Settings it seemed to do nothing: vocabulary is one course for both scripts and the drills are in hiragana. It is still one setting (`activeScript`); the chart opened from the Kana tab (§7.4) follows it, and the accent colour keeps following it on every tab. The header is as tall as the toggle on every tab, so nothing moves when it comes and goes. Switching script reloads the current tab. `App` renders one frame for all the tabs, so it stays in place while the tab changes; at first each tab built its own, and on every switch the header lost its toggle for a moment, which moved everything below it. Sessions, word practice and a character's page are full-screen with their own back/close button.

**Study (Home) as built:** a **Today** card with one main action (Enter starts it): the test when one is due (count, "Start test", one line: "Best done before learning or practice, so reviews don't pile up."), otherwise the next set to learn (with the advice line; before anything of the script is introduced also a link to the placement check, §5.5, and in katakana the line on the basic hiragana, §5.4), otherwise "All caught up" with Practice. Below, four tiles (phones: two to a row): the other of Test/Learn (Test shows when it's next), Practice (its question types; an options button opens a sheet with the question types and which kana, §5.5), Reading (how many words can be read) and Game (falling kana, since the stretch goal). The drills that aren't about kana (numbers, grammar) had tiles here until there were six; they are on the Language tab (see below). Then a compact progress row: one chip per set, the next one ringed, and a one-line legend of only the statuses that occur, with counts ("4 in progress · 14 locked"). On desktops the progress sits in a column to the right of Today and the tiles, as a list (each set's name, a bar of characters learned / introduced and "3/5"; no legend needed), and the tiles become full-width cards with a description and their own full-width buttons (Learn shows the set's characters and "Learn <set>"; Practice its question types as toggles, which kana in its corner (a link that opens the set picker, §5.5) and "Start practice"; Reading "Practice words" and "Read sentences"). The sidebar and the progress column are equally wide with equal gaps, so the middle column (and the centred overlays) sit in the middle of the window. On phones, Practice's options icon opens one sheet with both the question types and the set picker. Credits moved to Settings → About.

1. **Home:**
   - the ひらがな | カタカナ mode toggle (§2); everything below follows the active mode
   - **Test** card: the due count and "Start test"; when nothing is due, when the next test will be ("next test in 9 min", "tomorrow")
   - **Learn** card: the next set and "Learn <set>"; the advice line when applicable (§5.5)
   - **Practice** card, with a "Choose sets" picker for custom practice (§5.5)
   - nothing is disabled while a test is due; Learn and Practice show a "take the test first" line instead (§5.5)
   - a display-only progress strip of the active script's sets (locked / not started / in progress / learned / mastered), with the next set to learn marked, and a "Browse characters" link (§7.4)
   - a "Word practice" entry button
2. **Session (test / learn / practice):**
   - question cards with a progress bar; Learn adds the quick check, the overview and intro steps (§5.5)
   - instant feedback: a wrong answer highlights the correct option and plays the audio
   - a failed writing card plays the stroke-order animation
   - an end-of-session summary
3. **Word practice:**
   - shows a word built only from characters the learner has been taught (**introduced**), in the active script, so words are available right after a Learn session
   - you type the strict-Hepburn romaji
   - then it shows correct/incorrect, meaning, kanji (if any) and plays audio
   - prefers words containing recently learned characters (`pickWordRound`: weight 1 + 2 × characters introduced in the last 7 days)
   - not FSRS-scheduled; attempts are logged
   - as built: rounds of 10 words with an "I don't know" button and a summary; typo leniency as for typed answers (4+ letters); an explanation instead when no word is eligible yet
4. **Character browser:**
   - grid per script and set, shaded by character score
   - tapping a character shows the large char, romaji, audio, stroke animation and a "Practice writing" button (free practice; doesn't affect FSRS)
   - as built (Phase 8): `#/characters` showed the active script (follows the toggle); tiles tinted green by score (gray if not introduced). **Removed as a tab when Vocabulary was added:** Stats' Characters heatmap showed the same grid. **Since Stats was dropped** it is a sheet over the Kana tab (`ChartSheet`), like Practice's "Which kana": a **Chart** link in the corner of the tab's progress heading (phones and desktops) opens it. It has its own address, `#/characters` (`HomeScreen` with `chart`; the same element as the tab, so the tab stays as it is), so a character page goes back into it; closing it (×, Escape, the backdrop) leads to `#/`. It shows the active script's chart ("Hiragana chart"), tiles tinted by score and opening the character pages, and under it **Mixed up most** (the top 10 confusion pairs, `topConfusionPairs` in `engine/confusions.ts`, `CHART.topPairs`), for now. A full page of its own was tried first. `#/characters/<kanaId>` plays the clip, shows the stroke order and, for single kana, "Practice writing": the writing pad with an optional trace outline (on by default), "Show me", "Write again"; nothing is saved.
5. **Stats** (**dropped** after the grammar course: most of it repeated what the tabs show. The heatmap and the mix-ups live on in the chart, §7.4; the rest went, with `engine/stats.ts`, `STATS` and `vocabStats`. The review logs it read stay in the database. `#/stats` leads to the Kana tab. As it was:)
   - per-character mastery heatmap
   - top 10 confusion pairs
   - reviews per day and accuracy over time
   - per-mode accuracy
   - as built (Phase 9): everything follows the script toggle. Four tiles (learned, mastered, reviews and accuracy over the last 30 days); **Activity**: reviews per day and accuracy as a 7-day rolling average, stacked over the same 30 days (one axis each), hover/tap/focus a day for its numbers; **Question types**: all-time accuracy per mode; **Characters**: a compact score heatmap per set (same tint as the browser, tiles link to the character); **Mixed up most**: the top 10 confusion pairs (both directions, all sources) in course order. Pure functions in `engine/stats.ts`, ranges in `STATS` (`ui/config.ts`); charts are plain HTML/SVG in the accent colour, no chart library.
6. **Settings:**
   - suggested new sets per day and review cap
   - theme, audio toggles
   - manual katakana unlock (removed: katakana is never locked, §5.4)
   - export/import
   - About screen with KanjiVG and VOICEVOX credits
   - as built (Phase 9): cards for Study (suggested new sets per day 1–5, daily review cap 50–500 in steps of 50, and since the placement check "Kana I already know", §5.5; a Katakana card with "Unlock katakana early" stood here until katakana was no longer locked), Appearance (System / Light / Dark, applied at once), Audio (Voice; speak after every answer, else only after wrong ones; Sound effects, separate from the voice), Your data (Export downloads `kana-trainer-<date>.json`; Import replaces everything after a confirmation listing what the file holds; Reset progress deletes all progress but keeps the settings, after a confirmation), Install (only while the browser can install the app: Chromium's install dialog from a button, or Safari's steps on iPhone/iPad and Mac; hidden in the installed app; `ui/install.ts`) and About. Changes save immediately; one column (at most 42rem wide) on desktop.
   - **Keeping the data:** after a Learn session that introduced something, the app asks the browser for persistent storage (`db/persist.ts`), so stored progress isn't deleted when the disk runs low. Chromium and Safari decide silently; Firefox asks once.
   - **Icons:** `icon.svg` plus PNGs rendered from it (192, 512, a full-bleed maskable 512 and a 180 `apple-touch-icon`).

---

## 8. Audio (`scripts/gen-audio.ts`)

- Generated with a locally running VOICEVOX engine (Docker image, HTTP API: `audio_query` then `synthesis`). Output: compressed audio files in `public/audio/` named by kana id or word id.
- Generate for every kana (except っ ッ ー) and every word.
- Pick a VOICEVOX voice whose terms allow free use. Put the required credit (format `VOICEVOX:<voice name>`) on the About screen.
- Single-kana TTS can sound odd. Produce a checklist file of generated clips for manual listening. Files placed in `public/audio/overrides/` take precedence.
- Audio files are committed; the app has no runtime dependency on VOICEVOX.

As built (Phase 6):
- **Engine and voice:** `voicevox/voicevox_engine:cpu-0.25.2`, voice **青山龍星** (style 13, male), picked by ear in the audition over nine other VOICEVOX voices and Kokoro's five. Its terms allow commercial and non-commercial use with the credit `VOICEVOX:青山龍星`, shown in Home's footer until the About screen exists; use involving a company needs prior approval from the voice's provider. Voice, synthesis and processing settings are constants in `scripts/audio/lib.ts`.
- **Kana are synthesized from their katakana spelling:** the engine reads a lone hiragana は / へ as the particles "wa" / "e". Hiragana and katakana share identical clips.
- **Reading check:** the script compares the engine's mora reading with the expected romaji and flags mismatches at the top of `docs/audio-checklist.md`; a test asserts every kana clip passed.
- **Encoding:** `PROCESSING` in `scripts/audio/lib.ts`: an ffmpeg filter chain (none currently), peak normalization to −1 dB (so clips play at a similar volume), mono MP3 at 96 kbps. Clips are cached by a hash of their raw audio and processing; `--force` re-encodes everything.
- **Raw cache:** the engine's unprocessed output is cached in `.cache/audio/` (git-ignored), so changing `PROCESSING` re-encodes without the engine.
- **Audition:** `npm run audio:audition` writes `audition/index.html` (git-ignored): a set of tricky samples rendered in several processing variants side by side, plus every current clip, for comparing by ear. Adopt a variant by copying its settings into `PROCESSING` and running `npm run gen:audio`.
- **Manifest:** `src/data/audioManifest.json` maps ids to files (overrides included) and is what the app resolves clips through. After adding an override, run `npm run gen:audio -- --manifest-only` (no engine needed).
- **Recording your own clips:** `npm run audio:record` serves a local page (`http://127.0.0.1:5190`, no engine needed) to record a replacement for any kana or word: play the VOICEVOX clip, record (stops by itself on a pause), hear the take back, keep or retry. Takes are cleaned up (`RECORDING` in `scripts/audio/lib.ts`: rumble filter, silence trimmed relative to the take's peak, padded like generated clips) and then get the same `PROCESSING`; they're stored in `.cache/recordings/`. Keep writes `public/audio/overrides/<id>.mp3` (a kana take covers both あ and ア) and refreshes the manifest; "Back to VOICEVOX" deletes it. Committing is a manual step. The manifest keeps the generated clip's engine reading under an override, so removing one restores the reading check.
- **Running it:** `docker run --rm -d --name kana-voicevox -p 127.0.0.1:50021:50021 voicevox/voicevox_engine:cpu-0.25.2`, then `npm run gen:audio`, then `docker stop kana-voicevox`. Never leave the container running at the end of a turn.
- **Playback:** intro screens play the character's clip (with a replay button); listening questions play it as the prompt; after answering, a wrong answer always plays the correct clip and a correct one does too when `autoplayAudio` is on (not for listening, which was just heard). `R` replays. Overview cards play their clip when tapped. Nothing plays during the quick check. Audio never overlaps a screen change (`PACING` in `src/ui/config.ts`): a correct answer stays at least `feedbackHoldMs` (900 ms) and at least `afterClipMs` (300 ms) after its clip has finished, so answers with and without a clip (listening) take about the same time; listening prompts and intro clips start `promptDelayMs` (500 ms) after their screen appears.
- **Words:** synthesized from the word's kanji when it has one, so the engine knows which word is meant (橋 and 箸 have different pitch accents); if the engine reads the kanji differently from the word's kana (家 as "ie" for うち), the kana is used instead. The word reading check treats lengthened vowels as their literal spelling (the engine reads がっこう as "gakkoo").
- **Sound effects** (`ui/sfx.ts`, after the falling-kana game): short tones made with Web Audio (no files, no latency, they can overlap), quieter than the clips. Tests, Learn's questions and Practice play a two-note ding for right and a low tone for wrong as the answer shows, alongside the clip, and a chime when the session is done; the quick check stays silent. Word and sentence rounds, the seven language drills, the vocabulary sessions and the grammar course's Try questions do the same (`ui/useRoundSounds.ts`; Try had none until it was noticed in use; they had no answer sounds until it was noticed in use). The game: a pop per clear (a semitone higher per level), a thud when an item lands (before its clip), a low tone for a wrong romaji, a faint tick for a dropped key, a chime per level, and a falling phrase at game over (a brighter one for a new best). Setting `soundEffects` (default on, Settings → Audio), independent of the voice (`audioEnabled`, labelled "Voice"); the game's speaker button switches the same setting. Browsers allow sound only after a tap: Start and Resume wake the audio context.
- **Second voice (after Phase 10):** kana and sentences are spoken by the Japanese preset voice `Ono_Anna` of Qwen3-TTS (Apache 2.0, run locally on a GPU; `scripts/qwen3tts/`, see its README), stored as overrides in `public/audio/overrides/` (715 clips: 217 kana, 237 sentences, 76 time pieces, 45 number pieces, 50 date pieces, 90 counts); words stayed VOICEVOX. (Words and sentences have since moved to a third voice, see below.) The VOICEVOX clips underneath are kept, so `node scripts/qwen3tts/apply.ts --remove [--only kana|sentences]` plus `npm run gen:audio -- --manifest-only` goes back (the time pieces have no VOICEVOX clip underneath yet; see below). How the clips are made:
  - The model often doesn't stop after a short text (a lone kana ran on in half the takes, a single word in a third), so several items go into one clip that is cut apart at its pauses (`scripts/qwen3tts/cut.py`; cuts widen to take in quiet onsets like s and h, with short fades).
  - *Kana* (`oneclip.py`): a set per clip, each sound in quotes; the 46 basic sounds as `「ア」。「イ」。…` with a monotone, even-pace instruction, voiced sounds in two clips, combinations and extended katakana as quoted comma groups per consonant (`「ぎゃ」、「ぎゅ」、「ぎょ」。`). Takes were picked by ear (`CHOSEN`). ぢ and づ reuse じ and ず.
  - *Sentences* (`sentences.py`): four per clip with a teacher instruction, cut at the three longest pauses; three takes, and per sentence the take of fitting length closest to the kana's pitch (250 Hz). It writes a review page of all sentences.
  - *Words* were tried (`words.py`) and left with VOICEVOX.
  - *Time pieces* (`times.py`): the 76 pieces spoken times are put together from, four per clip as a flat word list ("Monotone, without emotion…"), 4–10 takes each, with short padding since they are played back to back. Every piece's take was picked by ear (`PICKS`) on the script's review page, which plays each take and whole times, lets a take be chosen and gives the choices as text to paste back. しちじ came out as "shiji" from kana; its take is from the spelling シチジ (`VARIANTS`). They exist only as overrides: `gen-audio` lists them as jobs (group "Time"), so a run with the engine adds VOICEVOX clips underneath.
  - **No reading check:** the model doesn't report how it read a text, so these clips are only checked by ear; the test skips overrides. The manifest keeps the VOICEVOX reading under each override.
  - **Third voice, words and sentences:** all 906 words and 237 sentences are spoken by "man30": a voice designed with Qwen3-TTS VoiceDesign and kept the same from clip to clip by cloning it with the Base model from one designed clip (`scripts/qwen3tts/cast/man30.wav`). Chosen by ear over VOICEVOX and Ono_Anna (`cast_audition.py`); Ono_Anna was weak on short texts, and this voice needs no clip of several items cut apart. `cast_clips.py` speaks each item from the text VOICEVOX read right (the manifest's), in 3–10 takes, drops takes that end without a moment of quiet (cut off) or are far too long or short, takes the one of middle length, and writes a review page (doubtful items first; `PICKS`). Overrides (`apply.ts --only words|sentences`); `--remove --only words` goes back to VOICEVOX, and Ono_Anna's sentences are still made by `sentences.py`. Kana and the pieces of times, numbers, dates and counts stay Ono_Anna. Words misread from a rarely used kanji spelling (お早う, 蜜柑, 海老 …) are spoken from kana or katakana (`VARIANTS`), and every clip is cut to its speech (`shape.py`: the cloning model opens a clip with up to a second of near silence). A second voice from the same audition, "woman35-calm", has its reference clip in `cast/` but is not used. As with every override there is no reading check: 1,143 clips. Of the first 790 the doubtful ones were checked by ear; the 283 words added with the vocabulary (160 of them spoken from their written form) and the 70 added with the user's course (42 from their written form) have not been listened to yet, apart from かいだん and ちゅうごく, the two with only one passing take, whose takes were picked by ear (`PICKS`).
  - Credits: Settings → About names the voices. The terms for the Ono_Anna voice and generated audio aren't stated in the model's repository; check before sharing the app.
- **Audio off:** with `audioEnabled` off, nothing plays and listening cards are skipped (not reviewed, not counted as due) but still created, so they're ready when audio is switched back on.

---

## 9. Strokes and handwriting

### 9.1 Data (`scripts/build-strokes.ts`)
KanjiVG includes all hiragana and katakana. Files are named by zero-padded Unicode hex (e.g. `03042.svg` for あ), with a 109×109 viewBox. Strokes are **centerline** paths in stroke order. Convert them into compact JSON in `public/strokes/{kanaId}.json`: the list of stroke paths plus each stroke resampled to points.

As built (Phase 8): `npm run build:strokes` downloads KanjiVG `r20260714` once into `.cache/kanjivg/` and writes `public/strokes/<kanaId>.json` for every kana (217 files, ~470 KB): `{ kanaId, glyphs: [{ char, strokes: [{ d, points, length }] }] }`, where `d` is the centerline in the 109×109 box, `points` the same line resampled to `STROKE_POINTS` (32) points in 0..1 and `length` its length in the box. Combos and extended katakana have two glyphs (き + small ゃ). Textbook stroke forms only (KanjiVG's: き 4, さ 3, ふ 4, り 2, そ 1). `public/strokes/README.md` carries the CC BY-SA 3.0 notice; the credit is in Home's footer until the About screen exists.

### 9.2 Animation
Draw the strokes in order with an animated dash offset. There are replay and step-by-step controls.

As built: `StrokeOrder` draws each stroke over a faint outline of the whole character, in the accent colour, settling to the text colour; timing is pure CSS (each stroke's animation is delayed until the previous one ends), and reduced motion shows the finished character. On intro screens and the character page (`CharacterView`), the printed character is shown by default; a "Stroke order · N" button (or S) swaps it in place, at the same size, for the animation without box or grid, with replay and step icon buttons while it's showing (the romaji and buttons don't move). After a failed writing card the boxed animation with Replay / Step is shown.

**Print vs. handwriting:** the printed character comes from the device's font, which joins strokes that are written separately (り as one stroke, the lower strokes of き and さ, the top of ふ), so it can differ from the stroke order. For these kana (and their voiced forms and combos) `CharacterView` shows one line saying so (`data/printForms.ts`).

### 9.3 Writing grader (`engine/strokeGrader.ts`)
Grade **stroke by stroke**, not the whole character.

**Spike first:** check whether `hanzi-writer`'s quiz mode can be fed KanjiVG-derived kana data with acceptable effort. It expects outline strokes plus medians, and KanjiVG provides centerlines, so this may need outline generation. If it can, use it. Otherwise implement the matcher below.

**Spike result (Phase 8):** hanzi-writer works with KanjiVG-derived data (about 30 lines of conversion: scale to its 1024 box, generate outlines by thickening the centerlines) and its quiz accepted wobbly correct strokes and rejected reversed or misplaced ones. Not adopted, by decision: its matcher is internal (only the widget is exported), so the grader couldn't live in the pure engine or be unit-tested in `npm test` without a browser or simulated DOM; its filled-outline look would differ from the centerline stroke-order animation; and theme colours are fixed at creation. The custom matcher below is used instead.

**Custom matcher:**
1. Capture the user's stroke as pointer points on a square canvas.
2. Resample both the user stroke and the expected centerline to 32 points, normalized to the character box.
3. Accept the stroke if all of these hold:
   - mean point distance is under a threshold (looser for short strokes such as dakuten)
   - start-to-end direction is within 45° of the expected direction
   - the stroke starts near the expected start
4. A reversed direction counts as an error.
5. On error, show a hint (flash the expected stroke) and let the user redraw it. Count corrections for the rating (§5.3).

Tune the thresholds with tests against reference strokes plus noise, and against deliberately wrong strokes.

As built: `engine/strokeGrader.ts` (`gradeStroke(drawn, expected)` → ok or a named mistake: reversed, start, direction, shape, size, tooShort), thresholds in `STROKE_GRADER` (`engine/config.ts`). Strokes under 0.2 of the box (dakuten) get looser distance thresholds; strokes that curl back (start and end close) skip the direction check, where point-order comparison still catches reversal; closed loops (handakuten) are judged by position and size only, starting anywhere. Drawn length is measured after resampling, which smooths pointer jitter. Tests run every stroke of every single kana: references with human-like noise (shift, scale, rotation, wobble, uneven sampling) are all accepted, reversed and moved (25% of the box) strokes and other strokes of the same character are rejected; at 1.6× that noise 98% are still accepted.

**In context (as built after testing):** KanjiVG draws kana smaller than people write them, so absolute positions don't work (a correct そ written large and centred failed). `gradeStrokeInContext` judges each stroke relative to the learner's own writing:
- *Shape:* the stroke, aligned to its own size and centre, must match the reference shape and direction (reversal is caught here). The first stroke is judged by shape only (sizes from 0.2× to 5× pass, since a lone tick varies a lot).
- *Placement,* from the second stroke on: the writer's size is total drawn length ÷ reference length (this stroke included, so one odd stroke is averaged out and a misplaced stroke can't fake it); the stroke's centre must sit within `WRITING_FIT.placeBase` + `placePerDistance` × distance of where the earlier strokes put it; its size vs. the earlier strokes must be within `relativeScale`, with bounds that widen while little has been written.
- *Display:* an accepted stroke snaps to its solution, exactly where the stroke-order animation and "Show me" draw it; hints and start dots are at the solution position too. The first stroke may be drawn anywhere reasonable (shape and direction only); once it snaps, the pad passes accepted strokes to the grader in their solution position, so later strokes are judged relative to the strokes the learner actually sees.

*Loosened after use* (correct strokes kept being sent back to the hint): the shape test first stretches the stroke along each axis towards the reference (`WRITING_FIT.proportion`, 0.75–1.35: handwriting changes proportions), and the shape and start tolerances grow with the stroke's length (`maxMeanPerLength`, `maxStartPerLength`: long strokes bend further off the line). Against a sloppier model (proportions ±25 %, bends of ±6 % of the length, ends 10 % late or 15 % short/long, ±10° rotation) first strokes passed 92.5 % → 99.4 % and later ones 96.5 % → 99.9 %; reversed, moved and out-of-order strokes are still all rejected. A test keeps this above 98 % / 99 %.

Tests write every single kana at 65–150 % size anywhere in the box (all accepted; 98 % with heavy noise and distortion), with first strokes at their own size (ticks 0.6–2.2×), and move the last stroke (20 % of the box: 81 % rejected, 25 %: all rejected).

**Writing cards (as built):** "Write the hiragana" with the romaji; the pad (`WritingPad`) grades each stroke when the pointer lifts. An accepted stroke snaps to its clean form; a mistake flashes the expected stroke, marks its start with a dot, says briefly what was off ("Other way round", "Start at the dot") and the stroke is drawn again. Corrections count strokes that needed a redraw (§5.3). "Show me" ends the card as Again and shows the stroke order. A clean card auto-advances like other correct answers; otherwise Continue.

---

## 10. Build phases and acceptance

Each phase is a separate commit (or a few). Do not start the next phase until the current phase's tests pass.

**Phase 0 — Scaffold**
- Set up Vite + React + TS strict + Tailwind + Vitest + ESLint + `vite-plugin-pwa`.
- `npm run dev`, `npm test` and `npm run build` all work.

**Phase 1 — Content and romaji**
- Build the kana and sets data for both scripts, plus `toRomaji`.
- Tests:
  - every kana's `romaji === toRomaji(char)`
  - homophone pairs are detected
  - n' and っ rules (including `matcha`, `kitte`, `kan'i`)
  - ー expansion (`koohii`)

**Phase 2 — Scheduling engine**
- Build the scheduler wrapper, rating, mastery and session builder.
- Tests:
  - rating thresholds
  - mode unlock conditions
  - set unlock logic
  - new-per-day cap respected
  - no back-to-back same character
  - a wrong answer brings the card back within the session
  - all of the above deterministic with a fixed `now` and seed

**Phase 3 — Distractor engine**
- Tests:
  - never includes un-introduced characters
  - never includes the target or a homophone of it
  - option strings are unique
  - close-slot counts depend on card state
  - personal confusions raise selection frequency (statistical test over many seeded runs)
  - graceful handling of small pools
  - cross-script options only in recall/listening

**Phase 4 — Persistence**
- Build the Dexie schema and repository, and export/import.
- Tests (with `fake-indexeddb`):
  - round-trip export/import
  - `updatedAt` set on every write

**Phase 5 — Review UI**
- Build the Home and Review session screens with intro steps and recognition/recall MC, plus keyboard shortcuts.
- Manual check: a full session works on phone width and desktop.

**Phase 6 — Audio and listening mode**
- Write the generation script, generate the audio, add playback and listening cards.
- Manual check: QA checklist produced.

**Phase 7 — Typed mode and word practice**
- Add typed cards, draft the word list (§3.4), and build the word practice screen.
- Tests:
  - the content validation test
  - eligibility only returns words made of introduced characters

**Phase 8 — Strokes and writing**
- Build the stroke data script, the browser animation, the grader spike and decision, writing cards, and free writing practice.
- Tests: grader accepts reference strokes plus noise and rejects reversed or misplaced strokes.

**Phase 9 — Stats, settings, polish**
- Build the Stats screen, Settings, About/credits, PWA offline verification and the dark mode pass.

**Phase 10 — Sentences** (agreed after Phase 9)
- **Placement:** the Words card becomes **Reading** with Words and Sentences (desktop: two buttons; phones: the tile opens the reading screen with a Words | Sentences switch). Sentences unlock once some are readable.
- **Content** (`src/data/sentences.json`, drafted like the word list): ~120 short everyday sentences (3–7 words) from the word list's vocabulary; です/ます forms, particles は が を に へ で と の も, simple adjectives. Written in kana with spaces between words; each has an English meaning and a kanji version shown after answering. Hiragana first; katakana mode later gets sentences with loanwords (needing both scripts).
- **Romaji:** words separated by single spaces; every word's romaji equals `toRomaji(word)`, except a standalone は/へ/を token, which is the particle (wa/e/o). Validated by the content test, like words.
- **Eligibility:** all of a sentence's kana introduced (`requiredKanaIds`), as for words.
- **Two modes:** *type it* (read the sentence, type the romaji; spacing forgiving, the word typo leniency per word; then meaning, kanji and audio) and *listen and pick* (hear it, pick the kana sentence among a few similar ones). Not FSRS-scheduled; attempts logged.
- **Audio:** VOICEVOX, generated by `gen-audio` like words.
- Tests: content validation (romaji rule, particles, ids, units, script); eligibility; both modes' grading.

As built (Phase 10):
- **Content:** `src/data/sentences.json`, drafted around the user's beginner course handouts (Irodori / Marugoto topics: introductions, time and dates, shopping, restaurant, habits and the past with まいにち/よく/ときどき/あまり/ぜんぜん, adjectives in all four forms, likes, の): 165 hiragana sentences (`sh-001`…) and 46 katakana-mode sentences with the course's loanwords (`sk-001`…), ids ordered by when they become readable, except `sh-166`…`sh-191`: 26 plain adjective (ha-row) and ます / に / と / も (ma-row) sentences added after use, because only one sentence was readable after the ha-row; new ids keep logged attempts and audio pointing at the right sentences. Readable now: 14 after the ha-row, 29 after the ma-row. Spacing as in the course, except ます stays on its verb. です needs で (da-row), so a few plain adjective and ます sentences come first. Long vowels stay strict Hepburn (おう → ou), as the course itself teaches, although its handouts write oo. Katakana sentences unlock by their katakana (hiragana is taught first); `npm run validate:content` prints how many each set makes readable.
- **Engine** (`engine/sentences.ts`): `sentenceRomaji`, `sentenceKanaIds` (via `requiredKanaIds`), `validateSentences`, `eligibleSentences`, `firstSentenceSet` (for "readable after …"), `pickSentenceRound` (as word rounds), `gradeSentence` and `buildSentenceOptions`. Type it ignores spacing, case, final punctuation and curly apostrophes; each word gets the typed answers' typo leniency (4+ letters). Particles typed as spelled (ha/he/wo) are wrong and flagged, including when the extra letter could pass as a typo of the next word ("namae wo"). Listen and pick draws distractors from the `SENTENCES.similarPool` (6) readable sentences sharing the most words.
- **Reading screens:** `#/words` and `#/sentences` share a header with a Words | Sentences switch; Study's Reading card (phones: one tile that opens the last-used tab; desktop: "Practice words" and "Read sentences") shows how many of each can be read. A round is 10 sentences; each is typed, or heard and picked when audio is on and it has a clip (half of them). Answers show the romaji (typos underlined), a note on particles when needed, the meaning, the written form and the clip. Attempts go to the `sentenceAttempts` table (Dexie v2; included in export/import, older exports without it still import).
- **Audio:** `gen-audio` synthesizes sentences from their written form, falling back to kana when the engine reads it differently (日本 as nippon, 何 as nani); all 211 pass the reading check. Sentences are on the recording page too. If Docker can't create the container's network ("operation not supported", e.g. after a kernel update before a reboot), run the engine with `--network host` and the command `gosu user /opt/voicevox_engine/run --host 127.0.0.1`.

**Telling the time** (agreed after Phase 10, from the course's lesson 3)
- A generated drill, not content: a time is built from pieces (hour, minutes, はん, ごぜん/ごご, まえ), so nothing is memorised as a sentence and nothing is scheduled. Open from the start, whatever has been learned (the clock side needs no reading); always hiragana.
- **Placement:** on the Language tab (see Counting below), opening `#/time` full screen with its own header (close, "Time"). It had its own Study tile until Counting was added. It was a third Reading tab at first; that felt odd, since Words and Sentences are one activity on different material and Time is a topic with levels and a start page. Later topic drills from the course (dates, prices) would sit next to it in the Numbers group.
- **Engine** (`engine/clock.ts`; `engine/time.ts` is the date helpers): `hourPiece` / `minutePiece` (irregular ones carry the regular form they aren't: よじ not よんじ, ろっぷん not ろくふん), `timeForms(time, level)`, `pickTimeRound`, `gradeTime`, `buildClockOptions`, `missedByPick`, `weakSpots`; constants in `TIME` (`engine/config.ts`).
- **Levels**, in the lesson's order, each with its own pool: full hours → half hours (はん; a few full hours mixed in) → five-minute steps → any minute → morning and afternoon (ごぜん/ごご, five-minute steps, without 12) → before the hour (まえ for :45, :50, :55). The level is chosen on the start page and remembered per device; 8 of 10 right suggests the next one. Nothing is locked.
- **Start page** (slimmed down after use; the full reference on it was cluttered): the six levels as numbered chips (a dot under those passed: 8 of the latest 10 right), one line naming the chosen level with an example and its latest score, one card **New at this level** (the hours; はん; minutes in fives, four examples and the rule; minutes 1–10; ごぜん / ごご; まえ), and Start (Enter; 1–6 or ← → choose). Irregular forms are in the accent colour, pieces are tappable for audio. The whole reference (hours, minutes 1–10, はん / ごぜん / ごご / まえ) is a sheet behind **All forms** in the header, also offered as "See all forms" after a wrong answer. Level names and the remembered level live in `ui/timeLevels.ts`.
- **Two question types** per round of 10 (`TIME.pickShare`):
  - *Type it:* an analog clock with the digits under it; the time is typed in strict Hepburn **without です** (a closing "desu" is allowed, never required). Spacing is free. Only an exact match counts: a near miss is a wrong piece (yonji), not a typo. The answer page marks the wrong piece and lists every piece with its meaning. さんじゅっぷん is accepted for はん, and まえ for :45/:50/:55 outside its level ("Also right. More often: …"); at the まえ level the time without まえ counts as wrong, with its own message.
  - *Pick the clock:* the time in kana (with です), spoken; with the voice on, half of them are only heard. Four clocks: the right one, a sound-alike hour (いちじ / しちじ / はちじ, にじ / じゅうにじ), mixed-up minutes (じゅうご 15 / ごじゅう 50, the mirror around the hour), the other half of the day, or まえ taken the wrong way (7:05 and 7:55 for しちじ ごふん まえ). Clocks that can't show the difference get a caption (digits at "any minute", a.m./p.m.).
- **Weak spots:** every attempt is logged with the keys of its pieces and of those missed (`timeAttempts`, Dexie v4; in export/import, older exports still import; cleared by reset). An hour counts by itself, minutes by their last digit (いっぷん, じゅういっぷん …). Times containing a piece missed in its last 5 attempts are asked more often, until it's answered right again.
- **Audio:** a spoken time is its pieces' clips played one after another, closed by です (`playClips` in `ui/audio.ts`), like a station announcement: 76 clips instead of one per time. Clips: see §8.
- Not built: "いま なんじ ですか" with the real time, and the course's city exercise (ロンドン は いま なんじ ですか).
- Tests: the course's tables and examples, grading (spacing, desu, wrong piece with and without spaces, alternatives, まえ, a.m./p.m.), level pools, weak-spot weighting, clock options, the controller (rounds at every level, logging, audio off), a clip for every piece.

**Counting** (agreed after telling the time)
- A generated drill like Time, and built the same way: a number is one piece per digit (さんぜん ろっぴゃく ごじゅう), nothing is memorised as a list and nothing is scheduled. Open from the start; always hiragana.
- **The Language tab** (`#/language`, `LanguageScreen`; after adjectives; **now the Grammar tab**, see the Grammar course, where the number drills are a group under the course): every drill that isn't about kana, in two groups, **Numbers** (Counting, Time, Dates, Counters) and **Grammar** (Particles, Verbs, Adjectives); since the grammar course covers every level of the grammar drills, the course has taken the Grammar group's place (see Grammar course). Each row has an icon, one line on what is practised, the level and its latest score; two columns on desktops. The drills are the same in hiragana and katakana mode (the tab has no script toggle; the accent colour is the active script's). Closing a drill goes back to the tab. Before this, Study had a Numbers tile opening a list of the four number drills (`#/numbers`, which still leads to the tab) and a Verbs tile; a third value of the script toggle was considered and dropped, since the toggle decides which course Study, Characters and Stats show, and a due test would be out of sight in a third mode. A shop scene (prices) would be a further row, not a level of Counting: with round prices, えん adds one word and no new skill.
- **Engine** (`engine/numbers.ts`): `numberPiece` / `placePieces`, `numberForms`, `pickNumberRound`, `gradeNumber`, `parseDigits`, `missedByDigits`; constants in `NUMBERS` (`engine/config.ts`). `engine/pieces.ts` holds what it shares with the clock (`diagnosePieces`: which piece of a typed answer went wrong); weak spots reuse the clock's `weakSpots`. The screens share `ui/drill.ts` and `components/Drill.tsx` (header, level chips, piece cells).
- **Levels**, each with its own range: one to ten → up to 99 → hundreds (さんびゃく, ろっぴゃく, はっぴゃく) → thousands (さんぜん, はっせん) → ten thousands (まん, to 99,999; いちまん keeps its いち). The level is chosen on the start page and remembered per device; 8 of 10 right suggests the next one. Nothing is locked. From the hundreds on a round is drawn from 150 random numbers of the level in which later digits are zero 30 % of the time (305, 4,020: where the slips are).
- **Start page:** as Time's: level chips, one line with an example and the latest score, **New at this level** (the level's nine pieces and its rule, sound changes in the accent colour), Start; everything behind **All forms**.
- **Two question types** per round of 10 (`NUMBERS.hearShare`):
  - *Say it:* the digits are shown large; the number is typed in strict Hepburn. Spacing is free; only an exact match counts (sanhyaku is a wrong piece, not a typo). The answer page marks the wrong piece and lists every piece with its value.
  - *Write it down:* the number is spoken and its digits are typed on a number pad (or the keyboard: digits, Backspace, Enter; R replays). Without the clips or the voice it is shown in kana instead. The pieces whose digit differs count as missed.
- **Readings:** よん, なな, きゅう are the forms shown. し, しち, く are accepted in the ones place only (じゅうし), and いっせん for せん, each with "Also right. More often: …"; before じゅう, ひゃく, せん and まん they are wrong (しちじゅう). いちひゃく and a bare まん are wrong.
- **Weak spots:** every attempt is logged with the keys of its pieces (place and digit: `h3`, `k8`) and of those missed (`numberAttempts`, Dexie v5; in export/import, older exports still import; cleared by reset), weighted as in Time.
- **Audio:** a spoken number is its pieces' clips back to back (`n-<value>`: `n-300`, `n-40`; 45 in all, `numberClipPieces`), like times. Made like the time pieces (`scripts/qwen3tts/number_pieces.py`, a thin settings file around `pieces.py`, which `times.py` now uses too), 3–4 takes each. Every take was settled by ear on the script's review page (`PICKS`; 21 of 45 differ from the automatic choice by pitch). Overrides only; `gen-audio` lists them (group "Numbers"), so a run with the engine adds VOICEVOX clips underneath. Without the voice, "write it down" shows the number in kana.
- Tests: forms (sound changes, zeros, いちまん, alternatives), grading (spacing, the wrong piece with and without spaces, other readings), heard digits, level ranges, zero and weak-spot weighting, the controller (rounds at every level, logging, no clips, audio off).

**Dates** (agreed after counting)
- A generated drill like Time and Counting: a date is up to three pieces (month, day, weekday: しがつ じゅうよっか かようび), 50 in all (7 weekdays, 12 months, 31 days). No years. Open from the start; always hiragana. The third number drill on the Language tab (`#/dates`).
- **Engine** (`engine/dates.ts`): `monthPiece` / `dayPiece` / `weekdayPiece` (irregular ones carry the regular form they aren't: しがつ not よんがつ, はつか not にじゅうにち), `dateForms`, `writtenDate`, `formatDate`, `dateKey`, `daysInMonth`, `weekdayOf`, `pickDateRound`, `gradeDate`, `missedByPick`; constants in `DATES` (`engine/config.ts`). `normalizeRomajiAnswer` lives in `engine/pieces.ts`.
- **Levels**, each asking its own parts of a date: weekdays → months → days 1–10 (words of their own) → days 11–31 (the first ten mixed in at `DATES.reviewWeight`) → full dates (month + day) → with the weekday (real dates of the current year, so the calendar is right). Chosen on the start page and remembered per device; 8 of 10 right suggests the next one. Nothing is locked. A round doesn't repeat a date until the level's dates are used up (there are only seven weekdays), and never twice in a row.
- **Start page:** as Time's: level chips, one line with an example and the latest score, **New at this level** (the level's pieces and rule, irregular ones in the accent colour), Start; every weekday, month and day behind **All forms**.
- **Two question types** per round of 10 (`DATES.findShare`):
  - *Say it:* a calendar page (month, large day, weekday, in English, as far as the level asks) is typed in strict Hepburn. Spacing is free; only an exact match counts (yongatsu is a wrong piece, not a typo). The answer page marks the wrong piece ("しがつ, not よんがつ"), lists the pieces and shows the written form (4月14日 火曜日).
  - *Find it:* the date is spoken (or shown in kana without the clips or the voice) and tapped on a calendar: one tap for a weekday, month or day alone; for full dates the month row, then the day grid, then Check (Enter). With the weekday, the grid is the real month under weekday headings, and the weekday follows from the day picked. The parts picked wrong count as missed.
- **Readings:** じゅうしちにち, じゅうくにち (and 27, 29) are the forms shown; じゅうななにち and じゅうきゅうにち are accepted with "Also right. More often: …". Months are strict (よんがつ, なながつ, きゅうがつ are wrong).
- **Weak spots:** every attempt is logged with the keys of its pieces (`m4`, `d14`, `w2`) and of those missed (`dateAttempts`, Dexie v6; in export/import, older exports still import; cleared by reset), weighted as in Time.
- **Audio:** a spoken date is its pieces' clips back to back (`d-m4`, `d-d14`, `d-w2`; `dateClipPieces`), made like the number pieces (`scripts/qwen3tts/date_pieces.py`). 3 takes each; every take was settled by ear on the script's review page (`PICKS`). しちがつ and とおか needed more takes; しちがつ is from the spelling シチガツ. Overrides only; `gen-audio` lists them (group "Dates").
- Tests: the pieces (irregular months and days), forms and alternatives, grading (spacing, the wrong piece, other readings), calendar picks, level pools, no early repeats, weak-spot weighting, the controller (rounds at every level, logging, no clips, audio off).

**Counters** (agreed after dates)
- A generated drill like the other three. A count is **one piece**, number and counter fused (さんぼん, ひとり, むっつ), 1 to 10, since the fusing is what has to be learned: 90 in all. Open from the start; always hiragana. The fourth number drill on the Language tab (`#/counters`).
- **Engine** (`engine/counters.ts`): `COUNTER_INFO` (what each counts and the thing shown for it: つ chairs, にん people, まい sheets, だい cars, こ eggs, さつ books, ほん bottles, はい cups, ひき cats), `countPiece` (irregular counts carry the regular form they aren't: さんぼん not さんほん), `counterPieces`, `countForms`, `pickCountRound`, `gradeCount`, `buildCountOptions`; constants in `COUNTERS` (`engine/config.ts`). `pickWeightedRound` (`engine/pieces.ts`, shared with dates) draws a round without repeats.
- **Levels:** things (つ) → people (にん) → flat things and machines (まい, だい) → small things and books (こ, さつ) → long things, cups, animals (ほん, はい, ひき) → mixed (all nine; the picture no longer names the counter). Chosen on the start page and remembered per device; 8 of 10 right suggests the next one. Nothing is locked.
- **Start page:** level chips, an example and the latest score, then a table per counter the level adds (its ten counts, irregular ones in the accent colour, and its rule), so levels with several counters scroll; the mixed level shows the nine counters with their things instead. Every table behind **All forms**.
- **Two question types** per round of 10 (`COUNTERS.pickShare`):
  - *Say it:* a picture of that many things (line drawings in the accent colour, `components/Things.tsx`) with a caption ("3 bottles · long things"; at the mixed level only "3 bottles"); the count is typed in strict Hepburn. Only an exact match counts (sanhon is a wrong form, not a typo); the answer page shows the form it isn't.
  - *Pick it:* the count is spoken (or shown in kana without its clip or the voice) and its picture picked among four (1–4): the right one, sound-alike numbers of the same thing (いっぽん / ろっぽん / はっぽん / じゅっぽん, よっつ / やっつ, みっつ / むっつ) and, where the level has other counters, the same number of something else.
- **Readings:** しちにん, くにん, しちまい, しちだい, はちほん / はちはい / はちひき and じっ for じゅっ are accepted with "Also right. More often: …"; よんにん, さんほん and the like are wrong. At the mixed level つ is also right for small things (たまご ひとつ), noted the same way; other things need their counter.
- **Weak spots:** every attempt is logged with its count's key (`hon3`) (`counterAttempts`, Dexie v7; in export/import, older exports still import; cleared by reset), weighted as in Time.
- **Audio:** one clip per count (`c-hon-3`; `counterClipPieces`), made like the date pieces (`scripts/qwen3tts/counter_pieces.py`); every take was settled by ear on the script's review page (`PICKS`; `index.html#c-ko-8` shows a single count). Ten counts needed more takes or another spelling (`MORE`, `VARIANTS`): はっこ is from はっコ, since 八個 was read "hachiko". Overrides only; `gen-audio` lists them (group "Counters").
- Left out: age (さい, はたち) and floors (かい), which need a number rather than a picture of things.
- Tests: every counter's ten forms, grading (other readings, つ at the mixed level), level pools without repeats, weak-spot weighting, picture options, the controller (rounds at every level, logging, no clips, audio off).

**Verbs** (agreed after counters as "verb forms", the first grammar drill; rebuilt from the dictionary form after the vocabulary)
- One drill, in the order of textbooks that teach the dictionary form first (Genki): a verb is learned in its dictionary form (as the vocabulary lists it), then which **group** it belongs to and so how its ます form is made, then the four polite forms, which are the same endings on every verb and for every person: ます, ません, ました, ませんでした. **Every question starts from the dictionary form.** A generated drill like the number drills: nothing is scheduled; open from the start; always hiragana. On the Language tab under Grammar (`#/verbs`).
- **How it got here:** the first build went from the ます form (the course's order) and had the three form levels only. A prototype of a second drill then taught the groups, first in both directions between ます and the dictionary form, then from the dictionary form only. The two were merged because one base form is easier to follow, and a ます form often doesn't say the group (かきます and おきます look alike) while the dictionary form's ending nearly always does. Questions going back from ます were dropped with it.
- **Groups:** る-verbs (Group 2) only lose their る (たべる, たべます); う-verbs (Group 1) change the vowel of their last kana from u to i (かく, かきます; worded as a vowel change, since "row" in this app means か き く け こ); する, くる and the ～する verbs follow no rule (Group 3). An う-verb that ends in る after an i- or e-sound looks like a る-verb (かえる, はしる, はいる): a *look-alike* (`isTrap`).
- **Content** (`data/verbs.ts`): 72 everyday verbs (24 る-verbs, 36 う-verbs, 12 irregular; 82 since the て-form, see below), stored by their ます form with a `group`, a written form (食べます), English (bare and past: eat, ate) and something natural to go with it in a sentence (すしを, "sushi"). Ids are the ます form's romaji (logged attempts use them); the dictionary form is derived from the ます form and the group, and a test checks all of them, in kana and as written, against a table written by hand.
  - **Every verb of the vocabulary is in the drill** (a test holds this, with the same group on both sides), so a verb learned there can be practised here: the first 47 had only 20 of the vocabulary's 40, and the other 20 were added. With the words of the user's course the vocabulary took in eight more of the drill's verbs (かえる, かく, およぐ, とる, はたらく, まつ, あそぶ, おしえる), and five new ones went into both: おくる, あげる, あびる, できる, わかる. The drill's 19 further verbs are not in the vocabulary.
  - あびる has no sentence either (`phrase: null`): what goes with it is シャワーを, and the drill's sentences are in hiragana. できる carries its own negatives ("can’t do", "couldn’t do").
  - すむ has no sentence (`phrase: null`; it is about a state, すんでいます), so it is only asked as "change it". きる (着る) has the same ます form as くる, so its id is `kimasu-wear` and the two share clip ids. いる carries its own negatives (`not`: "not be", "wasn't"), where "don't" can't make them. Glosses follow the vocabulary's where they differed (のる is "ride").
- **Engine:** `engine/verbGroups.ts` is about one verb: `dictionaryPiece` (the form, split into what it shares with the ます form and what changes), `stemAs(dictionary, group)` (what a group's rule would put in front of ます: かえり as an う-verb, かえ as a る-verb), `isTrap`, `isCompound`, `groupKeys`, and for words outside the drill `groupOfDictionary(kana, written)` and `groupLabel`. `engine/verbs.ts` has the forms and the drill: `conjugate(verb, form)` (stem + ending, `head`: what the dictionary form already had, the written form, English: "didn't eat"), `FORM_INFO`, the cue words (`TIME_CUES`, `NEGATIVE_CUES`), `levelVerbs`, `isGroupLevel`, `pickVerbRound`, `questionKeys`, `gradeVerb`, `gradeGroupPick`; constants in `VERBS` (`engine/config.ts`).
- **Levels** (`VerbLevel`: `ru`, `u`, `group`, `now`, `past`, `all`), chosen on the start page and remembered per device; 8 of 10 right suggests the next one. Nothing is locked.
  1. る-verbs, する and くる: たべる → たべます.
  2. う-verbs: かく → かきます.
  3. Which group? All verbs, the look-alikes three times as often (`VERBS.trapWeight`); 4 of a round's 10 questions (`groupPickShare`), at random places, only ask for the group.
  4. Now and future (ます, ません).
  5. Past (ました, ませんでした).
  6. All four, half of them by a sentence's cue words.
  In levels 1–3 a ～する verb comes up a quarter as often as another verb (`compoundWeight`), since they all go like する. The last three levels kept their ids from the first build, so attempts logged then still count for their scores and weak spots. The て-form, plain forms and sentences where what follows decides the form (～まえに, ～ください, ～います) are later levels.
- **Start page:** six level chips, then the level's rule: a group's rule on a few verbs (levels 1 and 2), how the ending tells the group with the three look-alikes by name (level 3), or the example verb's four forms as a table, now / past by yes / no, endings in the accent colour, the forms outside the level dimmed (levels 4–6). **All forms** has the table, the cue words and every verb by group, dictionary form first.
- **Three question types**, a verb always shown in its dictionary form and unmarked (marking what changes would give the group away):
  - *Change it* (every level): the verb with its meaning, and the form asked for: "→ ます form" in levels 1–3, English plus a label after that ("→ didn't eat · past, negative"). Typed in strict Hepburn, exact match only.
  - *Which group?* (level 3): the verb, and three buttons (う-verb, る-verb, する / くる; keys 1–3).
  - *Finish the sentence* (levels 4–6, `VERBS.sentenceShare`): the words in front of the verb decide its form; the verb's place is a blank and the verb is named below in its dictionary form, so the whole form is typed (きのう すしを ＿＿＿ · たべる). Time words: まいにち, あした, らいしゅう, よく, ときどき keep it now or future; きのう, せんしゅう, おととい, けさ need the past. あまり and ぜんぜん need the negative, and without one of them the sentence is positive. A negative sentence that isn't past stands alone as a habit (あまり すしを たべません); a past one has its time word (きのう あまり たべませんでした). At first half of the non-past negatives had a time word too, which gave sentences nobody says (まいにち ぜんぜん …, らいしゅう あまり いすを ひきません).
- **Answers:** the form (in levels 1–3 with everything the dictionary form didn't have in the accent colour, after that with its ending), romaji, meaning and written form; one line with the verb's group and its rule ("かえる · う-verb (Group 1) · る becomes り"); for a sentence its words with their meanings. A wrong answer says why: a form built on the stem another group's rule would give ("かえる is an う-verb, although it ends like a る-verb.", "たべる is a る-verb: only its る goes.", "する follows no rule."), recognised for all four endings (かえません), and another of the verb's forms says what it ignored ("きのう (yesterday) needs the past.", "ぜんぜん (not at all) needs the negative.").
- **Weak spots are groups, forms and cue words, not verbs:** every attempt is logged with `stem:<group>` (plus `trap` for a look-alike), `form:<form>` (not for a group pick, whose `form` is stored as `group`) and its cue words' keys (`cue:kinou`). A wrong stem or group counts against the group; a wrong tense in a sentence against the time word, a wrong yes or no against あまり / ぜんぜん, anything else against the form (`verbAttempts`, Dexie v8; in export/import, older exports still import; cleared by reset; `VerbMode` gained `group`, no migration). Groups, forms and cue words missed lately are asked more often.
- **In the vocabulary:** the 53 verbs there carry their group (`VocabWord.group`, from `groupOfDictionary`: by the ending, with a list of the う-verbs that end like る-verbs keyed by written form, since きる is 着る "wear", a る-verb, and 切る "cut", an う-verb). It is shown on the word's intro card when it is learned ("う-verb (Group 1), although it ends like a る-verb" for はいる) and as a small tag in the word lists. A test has all 74 verbs of the word list with their groups written out by hand.
- **Audio:** none, by decision: the endings are four fixed strings, and hearing a form just typed adds little once kana can be read. Each form has a clip id (`vf-tabemashita`; `verbClipPieces`) and would be played after answering if clips existed. If sound is wanted here later, whole sentences to listen to would be the useful kind.
- **The て-form** (a prototype, agreed after the theme fix; the first step of "verbs beyond ます"): the drill has **parts**, switched at the top of a part's start page (`VERB_PARTS` in `ui/verbLevels.ts`): "Polite" (the six levels above), "て-form" and, since the plain forms, "Plain" (the labels were shortened from "Polite forms" so three fit), each with its own levels, scores and remembered level; the part last open is remembered too, and the Language tab's row shows it. Still one row on the Language tab and one log (`verbAttempts`, `form: 'te'`, levels `te-…`, so no migration; `VerbMode` gained `ending`).
  - **Rules** (`engine/verbTe.ts`, `TeRule`): る-verbs swap る for て; する and くる have none (して, きて); an う-verb's last kana decides: う つ る → って, む ぶ ぬ → んで, く → いて, ぐ → いで, す → して; いく is the one exception (いって). `tePiece` (the form, with what the dictionary form didn't have), `teAs` (what another rule would make of a verb), `teKeys`, `pickTeRound`, `gradeTe`, `gradeEndingPick`; constants in `VERB_TE`.
  - **Levels** (`TeLevel`): る-verbs, する, くる → って → んで → く, ぐ, す and いく → all verbs. Levels 2 to 4 ask 70 % their own rule and 30 % verbs of the levels before (`ownShare`), so the rule has to be chosen, not just applied. The last level asks the look-alikes three times as often and, for 4 of 10 questions, only **which ending** (six buttons, keys 1–6; not for する and くる).
  - **Ten verbs were added** for it (よぶ, えらぶ, とぶ, たのむ, しぬ, いそぐ, だす, けす, かえす, もつ; 82 verbs: 24 る, 46 う, 12 irregular), since only a few ended in ぶ, ぐ, す or つ and none in ぬ. They are in the polite levels too; しぬ has no sentence. They are not in the vocabulary.
  - **Answers:** the form with what changed in the accent colour, romaji, the written form, and one line with the group and the rule ("かく · う-verb (Group 1) · く becomes いて"). A wrong answer says what it did: another rule's ending ("って is what う つ る become."), the look-alike taken for a る-verb, て put where ます goes (かきて), or the た-form.
  - **Weak spots are rules** (`te:ite`, `te:trap`), not verbs. No audio. **All forms** has the table and every verb under its rule.
  - **Lessons apart from practice** (the user, after a "what it's for" card had been put on the start page: "drill and explanation should be separated"): explaining is read once and come back to, a round is played many times, so they are two pages. `screens/VerbTeLesson.tsx` is the explanation (`TeLessonContent`, `TeLessonPage`, and the reference `TeAllForms`), `screens/VerbTePart.tsx` the practice.
    - **A lesson per level**, a page of its own: sections with a few verbs each, the trap, and a closing line on what the practice round asks ("In the practice round: …"); then "Practise this" (Enter), which starts a round at that level. ← → and the links at the bottom go through the lessons in a row; ‹ or Esc goes back. Lesson 1 opens with what the て-form is for (たべて with ください, います, 、ねます, も いいです; not the casual form, whose counterpart of ます is the dictionary form). Lesson 5 is the whole table, the order to work it out in, and the look-alikes.
    - **The practice page is lean:** the parts switch, the level chips, the level's name with an example and the latest score. A level not practised yet shows "Read lesson N" as the main button (Enter) with "Skip to practice" under it; one that has been practised shows a row to its lesson and Start (Enter). Nothing is shown there until the attempts are read, so the buttons don't swap.
    - **A wrong answer** links to the lesson of the rule its verb follows ("Read the lesson", `teLevelOfRule`), opened in a sheet over the round, next to "See all forms". **All forms** is only for looking a verb up.
    - The polite part and the six other drills still have their rule card on the start page; they would get the same split if this one is kept.
    - `useEffect(() => window.scrollTo(0, 0))` broke the page in the browser used for checks: newer browsers return a promise from `scrollTo`, and an effect must return nothing or a function.
  - Screens: `screens/VerbTeLesson.tsx` and `screens/VerbTePart.tsx`, controller `state/VerbTeController.ts`; what the two parts share (a marked verb form, the typed-answer form) is in `components/VerbDrill.tsx`.
  - Not built yet: sentences where what follows decides the form.
- **The plain forms** (agreed after the grammar course's seven chapters; a third part of the drill, "Plain", built like the て-form's): the casual twins of the four polite forms, the dictionary form (ます), ない (ません), た (ました) and なかった (ませんでした). Same log (`verbAttempts`: `form: 'plain-nai'` and the like, levels `plain-…`; `VerbMode` gained `casual` and `pick`), no audio.
  - **Rules** (`engine/verbPlain.ts`, `NaiRule`): ない: る-verbs swap る for ない; an う-verb's last vowel goes from u to a (かく → かかない) and う becomes わ (かう → かわない: rule `wa`); する and くる are しない and こない; ある is just ない (rule `aru`). た is the て-form with た for て and だ for で, so every て-form rule holds (いった). なかった is ない made past, as an い-adjective's ない is. `plainPiece` (the form, with what the dictionary form didn't have, and the polite twin's English), `naiAs` (what another rule would make of a verb), `wrongForms` (the forms a verb's form is easily mistaken for, each with its mistake: the other group's ない, あ for わ, ない on the ます stem or on the dictionary form, あらない, another て-form rule, the て-form itself, another plain form, the polite twin), `plainKeys`, `pickPlainRound`, `gradePlain`, `plainPickOptions`, `gradePlainPick`; constants in `VERB_PLAIN`.
  - **Levels** (`PlainLevel`): ない for る-verbs, する and くる → ない for う-verbs (70 % う-verbs, the rest る-verbs, so the group has to be told) → た → なかった → all four. From the second level the tricky verbs (look-alikes, verbs in う, ある: `isTricky`) are asked twice as often.
  - **Three question types:** *change it* (the dictionary form and "→ didn't eat · plain past, negative"), *say it casually* (3 of 10: the polite twin, with the dictionary form named under it, since a ます form doesn't always say the group: おきます, かきます), and at the last level *which is right?* (3 of 10: the right form among two of `wrongForms`, keys 1–3).
  - **Answers:** the form with what changed in the accent colour, romaji, written form and polite twin; one line with the group and the rule ("かう · う-verb (Group 1) · う becomes わない"); a wrong answer says what it did ("う becomes わ, not あ", "かえる is an う-verb, although it ends like a る-verb", "That's the て-form", "That's the polite form") and links to the lesson.
  - **Weak spots** are forms and rules (`plain:nakatta`, `plain:nai:wa`, `plain:ta:nde`, `plain:trap`): another form or the polite twin counts against the form, anything else against the rule.
  - **Lessons** per level (`screens/VerbPlainLesson.tsx`: `PlainLessonContent`, `PlainLessonPage`, the reference `PlainAllForms`), apart from the practice page (`screens/VerbPlainPart.tsx`, controller `state/VerbPlainController.ts`), as for the て-form. Lesson 1 opens with what the plain forms are, the four twins side by side.
  - Left out: what the plain forms are for beyond "casual" (～ないでください, ～たことがあります, plain sentences), and the plain forms of です and of adjectives (だ, だった, じゃない).
  - Tests: every verb's ない form against a table written by hand, なかった and た derived from it and from the て-form, a few た forms by hand, rules, level pools and question types, the share of う-verbs and of tricky verbs, weak-spot weighting, grading (every mistake named), pick options, the controller (rounds at every level, logging, the polite twin and the options shown).
- Tests: the verb list (ます forms, hiragana, unique ids), dictionary forms and stems against hand-written tables, the look-alikes, the groups of the word list's and the vocabulary's verbs, the four endings and their English, level pools and question types, the weighting of look-alikes, ～する verbs and missed groups, cue words deciding the form, grading (the wrong group's stem named, the cue word blamed, group picks), the controller (rounds at every level, typing and picking, logging, "I don't know").

**Adjective forms** (agreed after verb forms; from the course's lesson 9)
- The same four slots as verbs (now or past, yes or no), filled differently by the two kinds. い-adjectives change their own ending and です is only added: たかいです, たかくないです, たかかったです, たかくなかったです. な-adjectives never change and です does: しずかです, しずかじゃないです, しずかでした, しずかじゃなかったです. いい and かっこいい are built on よ outside the plain form (よくない, よかった). These are the forms the course teaches. A generated drill: nothing is scheduled; open from the start; always hiragana; no audio, as for verbs. On the Language tab under Grammar (`#/adjectives`).
- **Content** (`data/adjectives.ts`): the course's 20 い-adjectives and 7 な-adjectives (ひま, きれい, しずか, にぎやか, げんき, すき, きらい), each with its written form, English and something to describe in a sentence (この とけいは, "this watch"). Ids are the dictionary form's romaji.
- **Engine** (`engine/adjectives.ts`): `conjugate(adjective, form)` (the form as head, changed part and a following です; romaji with a space before desu, as the course writes it; English: "wasn't expensive"), `LEVEL_SCOPE`, the cue words (`TIME_CUES`, `DEGREE_CUES`), `pickAdjectiveRound`, `questionKeys`, `gradeAdjective`; constants in `ADJECTIVES` (`engine/config.ts`).
- **Levels:** い-adjectives now → い-adjectives past → な-adjectives (all four) → both kinds, where the kind has to be known (きれい and きらい end in い but are な-adjectives). Chosen on the start page and remembered per device; 8 of 10 right suggests the next one. Nothing is locked. Adjectives before a noun (しずかな まち) are left out: the course has no exercise on them.
- **Start page:** level chips, then the rule: the example's four forms as a table (たかい, しずか; both at the last level), the changed part in the accent colour, forms outside the level dimmed, and one line on the trap (いい; never たかいでした; きれい). **All forms** adds いい's table, the cue words and both lists.
- **Two question types** per round of 10 (`ADJECTIVES.sentenceShare`), both typed in strict Hepburn with です, spacing free:
  - *Change it:* an adjective in one form with its meaning, and the form asked for ("→ wasn't expensive · past, negative"). The plain form is the one shown, unless it is the one asked for.
  - *Finish the sentence:* time word, topic, degree word, blank (きのう この えいがは あまり ＿＿＿), with the adjective named below. きのう, せんしゅう, きょねん, むかし need the past; きょう and いま (or no time word) leave it as it is. あまり and ぜんぜん need the negative; とても and すごく go with the positive, and so does no degree word.
- **Answers:** the form with its changed part marked, romaji, meaning and written form; for a sentence its words with their meanings. Also right, with a note: the other polite negative (たかくありません, しずかじゃありません, では for じゃ) and the plain form without です where that is a word (たかくない, ひまじゃない; not a bare ひま). A wrong answer names its mistake: the adjective treated as the other kind ("おもしろい is an い-adjective: its い changes, and です stays です."; きれくない), いい treated as regular, or the cue word ignored, as for verbs.
- **Weak spots are forms per kind, よ and cue words:** every attempt is logged with `form:<kind>:<form>`, `irregular` for いい and かっこいい outside the plain form, and its cue words' keys; a wrong tense in a sentence counts against the time word, a wrong yes or no against the degree word, anything else against the form (`adjectiveAttempts`, Dexie v9; in export/import, older exports still import; cleared by reset).
- Tests: the lists, the forms of both kinds and of いい, level scopes without repeats, cue words fitting the form, weak-spot weighting, grading (spacing, other negatives, the plain form, the kind and よ mistakes, the cue word blamed), the controller (rounds at every level, logging, "I don't know").

**Particles** (agreed after adjective forms; from the course's lessons 1, 5, 6 and 8)
- One thing is practised: which particle goes in each gap of a sentence, given what the sentence means. A generated drill: nothing is scheduled; open from the start; always hiragana; no audio. On the Language tab under Grammar (`#/particles`).
- **Jobs, not particles, are what is learned** (`Job` in `engine/particles.ts`, each with its particle and a short label): は the topic; の whose or what kind; も also; を what it is done to; で where it is done; に where one goes (へ is right too), a point in time, the target of あいます / のります, and where something is; no particle after あした, きょう, まいにち, まいあさ; が what is there (あります / います) and what is liked (すきです); と with, and "and" between two things.
- **Sentences** are generated by patterns, one set per level, from a small vocabulary (`data/particles.ts`: 13 places with their English as "at" and "to", 12 actions with the places they are done at, people, roles, belongings, times, existence and likes): 400 in all. A sentence is its words in order, each noun followed by a gap that knows its job and the particles that are right (`Token`, `Slot`); its id is the solved sentence. Every sentence has an English meaning, which is what decides the particle.
- **Levels accumulate**, unlike the other drills: a particle only means something next to the others, and a level with two particles can be passed on noun types alone ("a place takes で") until に arrives. So the choices are every particle met so far (`levelParticles`), and a round is 80 % the level's own sentences and 20 % from the levels before (`PARTICLES.ownShare`; half and half at the last level). The order is the course's:
  1. は, の, も in です sentences.
  2. を and で: what is done, and where.
  3. に and へ: going somewhere, clock times and days (に), times counted from today (no particle).
  4. に or で: no new particle, one decision. The same places as somewhere to go and somewhere to do something (がっこうに いきます / がっこうで べんきょうします), the verbs that take に, and a time in front.
  5. が: what there is (the place takes に, not で) and what is liked.
  6. と, and everything together, up to four gaps (わたしは げつようびに こうえんで しゃしんを とります).
  Chosen on the start page and remembered per device; 8 of 10 right suggests the next one. Nothing is locked.
- **Every job a level brings in comes up at least 3 times a round** (`newJobs`, `PARTICLES.minPerNewJob`; added after an outside review simulated rounds: half of the も level's rounds had two も questions or fewer, three in four of the last level's had no と as "and", a third of the に or で level's had no あいます / のります). Those questions count towards the level's own share, so the review of earlier levels keeps its place.
- **Left out:** は against が in open sentences (が is asked only where あります, います and すきです require it, は only as the topic), and か, ね, よ.
- **Start page:** level chips, then the level's rule as two or three short examples that differ only in the particle (minimal pairs where the level has them), each with its meaning and job. **All particles** lists every particle with each of its jobs and an example. The level that brings in は, を or へ says how it is read as a particle (wa, o, e; `READ_AS`), and so does the reference: a peek showed "e" for へ with nothing explaining it. The に and へ level has an example with へ (it had none, though へ is in its name).
- **A question** shows the sentence with every particle as a gap and the English underneath. The gaps are filled from the left by tapping a particle (keys 1–9 and 0; "–" is no particle; Backspace or Undo empties the last gap); the last gap grades the sentence. All gaps are open at once because with one gap the particles still showing give the answer away. "I don't know" counts the open gaps as missed.
- **Answers:** the solved sentence, then each word with its particle and job, and "you picked に" where a gap was wrong. For every wrong pick, a short sentence where that particle would have been right (`CONTRAST`: "に marks a destination, a point in time, or where something is: うちに かえります"). へ for に is right, with a note. A sentence counts as right when every gap is.
- **Weak spots are jobs:** every attempt is logged with the jobs of its gaps and of those picked wrong, and the particles picked (`particleAttempts`, Dexie v10; in export/import, older exports still import; cleared by reset). Sentences with a job missed lately are asked more often. Which particle was picked instead is stored but not yet used for weighting.
- Tests: the sentences (hiragana, a gap and a meaning each, only particles the level offers, every job used, the course's examples, the に / で pairs), rounds (no repeats, the share of earlier levels, weak-spot weighting), grading (へ, no particle, a gap given up on), the controller (rounds at every level, undo, grading at the last gap, logging).

**Peeking at romaji** (agreed after the scenes were dropped)
- The language drills are open from the start but written in kana, so a learner who hasn't finished the rows couldn't read them (particle sentences mix every row). One convention everywhere in these drills: **hover over a Japanese word to see its romaji; on a touch screen, tap it** (tap elsewhere to hide). Where the word is itself a button (the particle choices, the pieces that play their sound), a tap belongs to the button: there it is hover, or press and hold (350 ms; the click that follows is swallowed). Chosen over a "show romaji" switch and over romaji shown automatically for kana not yet learned: looking costs a small action, so the kana stay what is read. Nothing is logged and no score changes.
- **What shows:** one word's romaji in a small bubble above it (`components/Peek.tsx`: `Peek`, and `Ja`, which splits a text into peekable words; the drills' Japanese text goes through `Ja`). `peekRomaji` (`engine/peek.ts`): strict Hepburn; a lone は / へ / を is the particle (wa / e / o), and so is one at the end of a word, unasked (わたしは → "watashi wa": the course's sentences showed "watashiha", against lesson 1), except in the few words of the list that end in one (はは, こんにちは, こんばんは: `WHOLE_WORDS`, held to the list by a test); a word marked `attached` ends in a particle, which is set apart as the course writes it (すしを → "sushi o", えきまで → "eki made": the verbs' phrases and the adjectives' topics); nothing for what isn't a kana word (English, kanji, a lone っ). Verb and adjective forms show their own romaji as a whole.
- **Where not:** what is being asked for has no kana on screen before it is answered (a verb sentence shows a blank for the verb, and the verb's dictionary form below it, which can be peeked at). The only hint that peeking exists is a dotted underline while hovering. A line at the top of the Language tab explained it until the user had it removed (after the grammar course).
- Not built: romaji shown without asking for kana that haven't been introduced yet (the case of a learner with few rows, who has to peek at nearly every word); peeking in Reading, where the romaji is the answer.
- Tests: `peekRomaji` (particles alone and attached, punctuation, what has no romaji, every phrase and topic of the drills). The hover, tap and press-and-hold behaviour was checked in the browser, with touch simulated.

**Vocabulary** (agreed after peeking; a prototype first, then built in full)
- What the words **mean**, which nothing else in the app teaches: Reading asks for a word's romaji only. A tab of its own (`#/vocabulary`, `VocabularyScreen`), the same in hiragana and katakana mode, with its own Learn and its own test, separate from the kana test.
- **Content:** 607 words in 18 lessons under nine topics (First words, About myself, Food, Home and work, Daily life, Free time, Around town, Shopping, Holidays), in the order of a beginner's course (Irodori Starter's lessons were the guide for what to include and when; lesson and topic names and all meanings are our own). `data/vocabulary.json` is only `{id, lesson}` per word in learning order; everything else comes from the word list (`data/vocabulary.ts` joins them), so the 283 words that were new went into `words.json` (Reading and the audio pipeline cover them too). `data/vocabularyLessons.ts` names the lessons and topics. Left to the drills: numbers, times, dates, counts. Not in the list yet: words mixing both scripts (けしゴム, はブラシ, ウーロンちゃ …).
- **The words of the user's course** (added after a comparison with its handouts, a Genki list for lessons 1–5 and the course's verb and adjective picture sheets, which showed about 190 of their words in the list): 129 words went into the lessons they belong to, at the end of each (greetings; professions and countries; family; food; time words; hobbies; places in town; shopping): 59 that the word list already had and 70 new ones, こんにちは and こんばんは among them (§3.4). Every adjective of the Adjectives drill and every verb of the course's verb sheet is now a word here. Left out: the course's 35 study subjects (a learner needs one), names and cities, conjugated forms and whole sentences, たりる, もってくる and しぬ, and さん forms beyond the family's. Since Learn takes the first unlearned word in list order, someone further on gets the words added to earlier lessons next.
- **A word has two cards** (`VocabSide`): *understand* (the word → its meaning) and *produce* (the meaning → the word), each scheduled by FSRS like a kana card. A word is offered once all its kana are introduced, in either script (`isReadable`, via `requiredKanaIds`), in the list's order.
- **Learn** (`#/vocabulary/learn`, five words: `VOCAB.batchSize`): a quick check (pick the meaning or "I don't know", no feedback; a word known here has its understand card graded Good), then the words not known in groups of at most 3: an intro per word (word, romaji, written form, meaning, clip, an example sentence from the sentence list if one has the word) followed by graded meaning questions, then a graded "which word is it" for every word of the batch. Both cards are made at once and due at once. A missed question comes back 3 steps later, ungraded, at most twice.
- **Words test** (`#/vocabulary/test`): the due cards, lowest retrievability first, at most 30 (`VOCAB.testSize`), a word's two cards kept apart. Meanings are picked among four (wrong ones prefer the same lesson and verbs with verbs, never a word with the same meaning or spelling); with the voice on, half of them are only heard. **"Which word is it" gets harder as its card gets stronger** (`testForm`, decided when the test is built): *picked* among four while the card is new or being relearned; *built* from kana tiles once it is in review (practice's Build, added to the test after the practice prototype; a word built right but slowly, 4 s plus 1.5 s a tile, is Hard: `rateBuild`, `VOCAB.buildSlowMs`); *typed* in romaji from 3 days of stability, graded like typed words (a typo of a 4+ letter word is Hard); another word of the list with the same meaning is also right, and said so (だいどころ for キッチン). A word always answered right is picked twice on the day it is learned, built once two days later and typed from then on; one that was missed or slow is built two or three times. Before, the first real recall of a word was a pick among four. Pairs and Gaps stay in practice: a board gives no clean grade per card, and only 138 words have a sentence. Otherwise right → Good, right but slow → Hard, wrong → Again (`rateVocab`).
- **Pace:** `settings.newWordsPerDay` (default 5; Settings → Study, 5–30 in fives) is advice, never a limit: past it, Learn shows one calm line. While a test is due it is the main action and new words are a second row ("Best after the test").
- **The main screen** (redesigned after the prototype, whose 18 lesson buttons under nine headings read as a wall): a **Today** card with one main action (the test when words are due, else the next five words shown as chips with their topic and lesson, else "All caught up"; Enter starts it); **Your words**: a search field over all 607 words (meaning, romaji, kana or written form; meanings match from the start of a word) above the learned words, those missed last time first, then the newest, five shown until "Show all", each with its status and when it is checked next; and the **Course**: one bar for all words, then the nine topics as rows like Study's set list (number, name, bar, count, "Next" on the one being learned; solid in green, learning in amber), each opening a sheet with its two lessons' words. Desktops put the course in the right column, as Study's progress. A dot on the Vocabulary tab says words are due, since that test can't be seen from the other tabs.
- **A word is solid** when both its cards are in review with 3 days of stability (`VOCAB.solidDays`), as a kana card is learned. The course bar counts learned and solid words (Stats had a Vocabulary card with them until it was dropped).
- **Storage:** `vocabCards` and `vocabReviews` (Dexie v11), and `vocabMisses` for words missed in practice (v12; see Practice); all in export/import, older exports still import; cleared by reset. When a word was learned is its cards' `createdAt`. Progress made in the prototype (localStorage) is moved into the database once (`ui/state/vocab.ts`).
- **Engine:** `engine/vocab.ts` (cards, rating, test, options, typing, search, statuses, stats) and `engine/vocabSession.ts` (the steps of the two sessions); constants in `VOCAB` (`engine/config.ts`).
- **Audio:** the new words' clips are made like the other words' (§8: VOICEVOX underneath, the cloned voice as overrides); not yet checked by ear.
- **Practice** (built as a prototype first, and kept): a Practice card under Today, as Study has one: free rounds on the learned words, weakest first (cards nearly forgotten, words missed last time), that never touch the schedule (`#/vocabulary/practice`). No review is stored and no card changes; only a miss is kept (below). Opens from 4 learned words (`VOCAB_PRACTICE.minWords`); while a words test is due the card says the test is best done first; with nothing to test or learn, practice is the tab's main action (Enter).
  - **The card says what is in a round:** seven toggles, Meaning, Word, Listening, then Typing, Pairs, Build, Gaps (at least one stays on; Listening needs the voice, Gaps a word that stands in a readable sentence), in two rows that each fill the card (three longer labels, four short ones), and one "Start practice". The first version had "Start a mix" plus tiles for Pairs and Build, with the four question types in a sheet; that split one kind of choice over two places. **Which words** is behind the link in the card's corner, which names the choice ("All my words", a topic's name, "3 topics"): all learned words, or any of the topics that have at least 4 learned words, as toggles, as kana practice takes any sets (at first only one topic could be chosen). The choice stays until it is changed.
  - **A round:** ten steps, the forms that are on in turn (in a shuffled order), with one board of pairs in the middle if Pairs is on. One form alone asks ten different words (or all there are); Pairs alone is three boards. Gaps get as many turns as any other form; they go to words that have a sentence, which are brought into the round where it has too few, and turns left over go to the other forms (Gaps alone: only such words, so the round can be shorter).
  - **The four questions** are the test's (meaning, word, listening, typing), from `components/VocabQuestions.tsx`, which the two sessions now share.
  - **Word options are one column** at every width (in "which word is it" and Gaps), meanings two from tablet width on: in half the width a long word (トイレットペーパー, 9 kana) ran past its button. Pairs' word tiles and the large word of "what does it mean" can still be too narrow for the longest words; fitting the text to its box was proposed for them.
  - **Pairs:** five words and their meanings in two columns; tap one, then its partner, in either order (keys 1–5 and 6–0). A right pair stays, in green; a wrong one shakes and counts against both its words. A word is spoken when tapped. No two words on a board share a meaning.
  - **Build:** the meaning is shown and the word is put together from kana tiles, one per unit of `splitKana` (きゃ, っ and ー are tiles), with three wrong tiles from the kana relations (look-alikes, sound-alikes, voiced siblings of the word's own kana, then other kana of its script; kana already introduced first). A tile fills the next slot, a slot gives its tile back (Backspace), the last tile checks the word; "I don't know" shows it.
  - **Gaps:** a sentence of the sentence list with the word missing and its English underneath, which is what decides the word; it is picked among four (wrong ones as for "which word is it", none that stands elsewhere in the sentence). Afterwards the gap is filled in, the written sentence is shown and the sentence is spoken. A sentence fits a word when the word is one of its words (`sentenceWords`), every kana of the sentence has been introduced, and the sense is the one meant: a word with a written form must be found in the written sentence (あめ is 飴, candy, in the list and 雨 in あめ が ふって います). 174 of the 607 words have such a sentence (138 of the first 478) (verbs don't: the sentences use ます forms, the list dictionary forms); more sentences would be content work.
  - A missed step comes back 3 steps later, at most twice (not a board). The summary lists the words missed and offers "Again".
  - The choices are remembered per device (`ui/vocabPractice.ts`). Engine: `engine/vocabPractice.ts` (`practicePool`, `practiceWeight`, `buildPracticeRound`, `pairBoards`, `pairBoard`, `buildTiles`, `gradeBuild`, `fitsSentence`, `gapSentences`, `gapParts`, `buildGapOptions`, `withPracticeComeback`), constants in `VOCAB_PRACTICE`; screen `VocabPracticeScreen`.
  - **A miss is kept, as kana practice keeps its confusions** (decided after the prototype, for consistency): one `VocabMissRecord` per word and round (the word, the form, what was picked, typed or built; on a board both words of a wrong pair). Such a word is "missed last time" in Your words and is asked more often in practice (`missedWords`: the words missed in the last test, plus those missed in practice and not answered right in a test since). It stays so until it is answered right again: in a test, or at first go in a later practice round, which soft-deletes its misses (a right comeback in the same round doesn't count, and neither does a pair on a board). Nothing else is stored, and the schedule is never touched.
- Tests: the list (every id a word, no duplicate spellings), learning and reviewing, the test's cap and spread, options, session steps and comebacks, built and typed answers, stored cards, statuses, missed words (in tests and in practice), search, stats; practice rounds, pair boards, kana tiles and their grading, gap sentences and their options; the tables in the repository and export/import tests.

**Grammar course** (a prototype of eight chapters; agreed after the て-form's lessons)
- **Why:** in the grammar drills a level meant three things (a new concept, a decision between known ones, a mix of everything), the drills were silos by word class with no order across them, and a level was "passed" once at 8 of 10. The course's unit is a **grammar point**: one small thing with one lesson, in one order across word classes, in chapters.
- **A point has three steps** (`PointStep`): **Read** its lesson, **Try** five or six guided questions straight after (picked or typed, each explained once answered, nothing logged or counted), **Practise** in the drill level that asks for it (`PointTarget`: a level of Verbs, its て-form or plain part, Particles or Adjectives). A new point runs through them in a row; afterwards each opens from the point's page (`#/grammar/<pointId>`), whose main button is the first step not done, then "Next point". Nothing is locked.
- **The chapters built:**
  1. "Saying what something is" (built second, after the flow was tried on chapter 2): は and です · の · も · じゃないです and か. は, の and も are three points (the user's choice) sharing one round, Particles level `desu`; only the last of them, も, has a Practise step, since a round with only は has nothing to choose and a round with の and も before their lessons would ask what wasn't taught. じゃないです and か have no drill at all yet.
  2. "Doing things": the ます form and る-verbs (Verbs level `ru`) · う-verbs (`u`) · which group? (`group`) · を and で (Particles level `doing`, whose round also asks chapter 1's particles).
  3. "No, and the past" (after the Stats tab was dropped): ません (Verbs level `now`) · ました and ませんでした (`past`) · words that decide the form, the time words and あまり / ぜんぜん (`all`, which asks half of its questions as sentences). Its lessons show a verb next to one form (`FormPairs`), the four forms as a table (`FormTable`) and the cue words as chips, from the drill's own `TIME_CUES` and `NEGATIVE_CUES`.
  4. "Going, and when": に and へ (no round of its own: Particles' `going` level also asks times, so it is practised with the next point) · に for times, and no particle after あした, まいにち … (`going`) · に or で (`niDe`, with あいます and のります).
  5. "Describing", practised by the Adjectives drill (which got the same opened-from-a-point mode as Verbs and Particles): い-adjectives, now (`iNow`) · their past (`iPast`) · な-adjectives (`na`) · telling them apart (`mixed`: きれい and きらい). The lessons show an adjective next to one form (`AdjectivePairs`), the four forms as a table (`AdjectiveTable`, with Now and Past above their row instead of in a column, so しずかじゃなかったです fits a phone) and the drill's cue words.
  6. "What there is, what you like": あります and います (no round of its own: Particles' `ga` level also asks likes) · が with すき (`ga`) · と (`all`, every particle of the course).
  7. "Linking verbs": the five て-form levels as five points (`verbTe`: the て-form part got the same opened-from-a-point mode), whose lessons are the part's own (`TeLessonContent`) · てください · ています. The last two have no round: they would need practice that asks what a sentence means, which isn't built.
  8. "Plain forms": one point per level of the Verbs drill's plain part (`verbPlain`), whose lessons are the part's own (`PlainLessonContent`): ない for る-verbs, する and くる · ない for う-verbs · た · なかった · all four.
- **Points without a round** (`target: null`, with `noRound` saying why and where they are practised): Read and Try only (`pointSteps`); Try is their check, so they are solid only once two thirds of its questions were right in one go (`triedWell`, `GRAMMAR.tryPassShare`; a good go is kept). Below that, the end page offers "Try again" first (the next point is still a tap away). At first a point was solid once tried, even with every answer wrong. Their Try page says why there is no round and leads to the next point. Their practice route leads back to the point.
- **Practice is the existing drill**, opened straight into a round at the point's level (`#/grammar/<pointId>/practice`; `FromPoint` in `ui/drill.ts`): no start page, no "next level" in the summary, and Done or × lead back to the point. The drill's own remembered level is left alone. Attempts go to the same logs with the same keys, so a point's score is the level's latest ten (`recentScore`), and someone who practised in the drill before finds the point solid with its lesson still on offer.
- **Try:** a question's text wraps on narrow screens; a sentence with a gap names its verb after " · ", shown on a line of its own ("the verb: ねる"), as in the Verbs drill. Pick options are shown shuffled (`optionOrder`; "Both" stays last), since the right one was mostly written first; number keys pick by the place shown. Typed answers are graded like the drills' (exact romaji, spacing free), in kana too, and take the other polite negatives the lessons teach (じゃありません, では…, くありません and their pasts: `typedAnswers`), shown as "Also right" with the lesson's form; before, `sensei ja arimasen` was wrong right after a question teaching it.
- **Status** (`pointStatus`): new, learning (anything begun), solid (the latest round passed, or for a point without a round, tried). The Language tab showed the course under the number drills (`components/GrammarCourse.tsx`) as **one list in one card**: the chapters as plain headings ("1 · Saying what something is") with their solid points ("3/4"). The chapter being worked on was unfolded (on the Grammar tab, as the "First course" under chapter 5, all start folded and the current one is in bold): its points, each with a dot (green solid, amber begun, an empty ring new), its summary and "next" on the one to go on with; one chapter is unfolded at a time: tapping another heading unfolds it and folds the one that was open, tapping the open one folds it. A point opens its page. There is no button to go on: the point marked next is one tap away. Three layouts came before and were busier or less clear: every chapter open with status words and a button, the open chapter over a row per chapter (number box, bar, count), and one card with only the next point and "All chapters" in a sheet.
- **The grammar drills have no rows of their own any more:** once the seven chapters covered every level of Particles, Verbs (both parts) and Adjectives, their rows on the Language tab were removed (the user's choice), and they are practised from the points. Their routes (`#/particles`, `#/verbs`, `#/adjectives`) still open the full drills with their start pages, but nothing links to them.
- **Where things are:** `engine/grammar.ts` (types, `gradeTry`, `nextStep`, `pointStatus`, `nextPoint`), `data/grammarCourse.ts` (points and their guided questions; `PointId`), `screens/GrammarLessons.tsx` (a lesson per point id, checked by type), `screens/GrammarPointScreen.tsx` (the point's page, Read, Try, and the practice route), `components/Lesson.tsx` (`Section`, `PracticeRound`, `Example`, shared with the て-form's lessons and the particle cards). Read, tried and where a lesson was left are kept in the database, one record per point (`grammarProgress`, Dexie v14: `GrammarProgressRecord`; `updateGrammarProgress` keeps what a change leaves alone, and a good go at Try stays good), so export, import, reset and sync cover them; `ui/grammarProgress.ts` reads them with the drills' scores. They were in `localStorage` at first; what is found there is moved into the database once and removed (`moveOldProgress`).
- **The new lessons: chapter 5 as a prototype** (agreed after the proposal "Grammar as a course of its own", a Claude doc: a Grammar tab, a 15-chapter map, one generated practice round, concepts scheduled by FSRS; the user agreed to all of it and asked for phase 3 first, as a whole chapter, to try as a learner). Chapter 5 of the planned map, "Going places", is built the new way and leads the Grammar tab (below); the eight chapters stay as they are until it has been tried.
  - **Learn takes the place of Read and Try** (the user: "an interactive textbook with a personal tutor"): one lesson that goes a step at a time (`screens/CourseLesson.tsx`): a short explanation, an example, a comparison (the same sentence with one particle changed), a list of words, a question, the next explanation.
    - **One screen at a time** (after the user tried it: the page that grew with every step "seems like a lot"; an outside review said the same): each screen takes the place of the one before. A question has a screen of its own; an explanation or a list of words starts a new one, and examples and comparisons join the screen before them (`lessonScreens`). Continue (Enter) is pinned to the bottom, and waits while a question is open; ← in the header goes back, to screens as they were answered. The header's bar counts screens. Chapter 5's lessons have their first question by the third screen.
    - **Resumed where it was left** (`saveLessonPlace` in `ui/grammarProgress.ts`, the point's `place` in `grammarProgress`: the screen and the questions' outcomes, so it follows to another device); the point's page then says "Left at screen 3 of 12", its button is "Continue the lesson", and a link starts it from the beginning. A question answered before it was left comes back as it ended (the sentence solved, right or the answer, and why: `AnsweredQuestion`), not asked again; at first it could be answered again while Continue was already there (an outside review). A lesson left part of the way makes its point begun, not new, in the course list (`PointProgress.begun`). Finishing clears it. Questions ask more as the lesson goes on, and say so with a chip: **Guided** (the first hint shown from the start), **Your turn** (hints on request), **On your own** (none); the last ones combine what came before (a day, where to and what, in one sentence). A wrong answer is explained (a line written for that particle in that gap, else a general one) and tried again; after two wrong tries, or "Show the answer", the answer shows with its explanation. Hints come one at a time, then "Show the answer". The end page has the lesson's recap and how many questions were right the first time without hints, and leads to practice. Lessons are written by hand (`data/chapter1.ts`, `data/chapter5.ts`, `engine/lesson.ts`); their particles and gaps are written in brackets (`がっこう[に|へ] いきます`, `[-]` for none).
  - **Notes keep the written explanation** as reference: one page per point (`screens/CourseNotes.tsx`), in a sheet from the point's page and from inside the lesson.
  - **Three kinds of question**, shared by the lesson and practice (`components/CourseQuestions.tsx`): *fill the gaps*, *choose one* (lesson only), *build the sentence* from word and particle tiles with two extra particles (any order before the verb is right; the verb last), and in practice *what does it mean*.
    - **Gaps** (reworked after use, with the outside review): a gap is chosen by tapping it (the first open one at first, the next open one after each pick, ← → move), and a particle tapped or typed (keys 1–9) fills it; particles can also be dragged onto a gap. "No particle" replaces "–", which didn't explain itself, and an empty gap chosen on purpose reads "none". The sentence is graded by **Check** (Enter), not when the last gap fills; Check first asks for something in every gap.
    - **Building** (reworked the same way): the tiles keep their places, a used one leaving its outline, so nothing jumps. A tile tapped goes to the end of the sentence; dragged, it goes where it is dropped (a marker shows where). A placed tile can be dragged elsewhere (a word with its particles, so a phrase stays together) or out to give it back. Tapping a placed particle chooses it (filled in the accent colour) and the next particle tapped takes its place; a placed word tapped goes back. A particle sits against its word, with more space between phrases. Check (Enter) is always there and asks for every word first.
    - **Dragging** is `ui/drag.tsx` (`useDrag`, `dropZone`): pointer events, so mouse and touch alike; a press becomes a drag after 6 px, a copy of the tile follows the pointer, and the click a drag ends in is swallowed. Tiles and gaps don't take the focus when clicked, so Enter stays with Check.
    - **Content changed after use:** かえります is "go back (home, to your own country)", with "I go back home" (its "I go home" read like いきます). Times follow one test: a fixed time, the same whenever it is said (six o'clock, Sunday, July), takes に; one counted from today (あした, きょう) and every-… words (まいにち) take none. (It was "could you circle it on a clock or a calendar" at first, until an outside review noted that tomorrow can be circled on a calendar too.) After a day of the week に is the course's answer, and leaving it out is right too, with a note (`alsoRight`; practice frames mark days `[に|-]`). へ is a tile in a lesson build and in about a third of practice builds that go somewhere (`heFirst`, `COURSE_PRACTICE.heTileChance`), so へ is offered and not only accepted.
  - **Practice is generated** (`engine/coursePractice.ts`): a sentence is a frame (when, who, with whom, how, where it happens, where to, what, the verb) that renders its Japanese and its English, so every round has new sentences. Ten questions: four fill, three build, three meaning; at least 7 from the point's own patterns, the rest combining grammar met before it. A round only uses what has been taught by then (`COURSE_STAGES`: chapter 5's points in order, on top of は, も, を, で, times), and words learned in Vocabulary are four times as likely. In a meaning question the two wrong options are the same sentence with one thing changed (と for は or も, a vehicle got on rather than gone by, で for に, ません), and a wrong pick shows its Japanese and why. The first answer counts; "I don't know" shows it. Constants in `COURSE_PRACTICE`.
  - **Progress:** a point has two steps, Learn and Practise (`interactive`, target `{ drill: 'course' }`). Attempts go to the particle log (`particleAttempts`) with the level `course:<point id>`, so they sync and export with the rest without a new table; the latest ten make the score, 8 make the point solid. Learn done is kept with the course's other marks in `grammarProgress`.
  - **Enter, cancelled where it acts:** a handler of `useStepKeys` gets the key's event; one that acts on Enter cancels it, so the button its change focuses (Fix it, Next, Practise now) doesn't take the same press as a click, and the hook skips a key another handler has cancelled. Both skipped steps when tried in the browser. The lesson's Continue only takes Enter while no question waits, so a question's Check gets it.
  - **Accent shades:** the theme defined only `accent-100` and 400–900, so `accent-50`, `-200` and `-300` gave no colour (the Guided chip's text was invisible in dark mode, and so was dark-mode accent text elsewhere in the grammar screens). All three are defined now, for both scripts (`index.css`).
  - **The Grammar tab** (agreed from a mockup the user brought: a Today card with a situation's title, a picture and the lesson's question, Practice and Reference, and the course; built with the changes proposed on it). `#/grammar`, `screens/GrammarScreen.tsx`; `#/language` and `#/numbers` lead to it. Laid out like the Kana and Vocabulary tabs:
    - **Today** (Enter starts it, `grammarToday`): the new course's next point that isn't solid (chapter 1, then 2, then 5), with its summary as title ("Where you go"), its chapter (with "practice to go" once the lesson is done; an estimate of the lesson's minutes was shown too, until the user had it removed: it did nothing for the learner), and in large characters a sentence the learner can say once the lesson is done, with its English (`sample`: わたし**は** がくせい**です**, "I’m a student.", what the point teaches in the accent colour). Until an outside review it showed the lesson's question (`hook`: "は … です", "に or で?") and the grammar title, which with the summary said the same thing three times; "Start the lesson" (or "Continue the lesson" where one was left) opens the lesson itself (`#/grammar/<id>/learn`; closing it leads back to the tab). With the lesson done and the point not solid yet, "Practise". With every point solid, "All caught up" and a mixed round. No picture: the app has no artwork, every lesson would need one, and the sentence says what the lesson is about. No situation titles either: the lessons aren't built around a situation (yet).
    - **Practice** (`#/grammar/practice`): a mixed round over every point learned (its lesson done, or practised: `learnedPoints`), the points drawn by weight (`mixWeights`: 1, plus 1 for each of its concepts missed in the latest 30 attempts of the course, up to 4; `COURSE_PRACTICE.mixed`; what chapters 2–4 teach, を, で and times, belongs to no point yet, so a slip with it counts for the points whose sentences ask it, `CARRIED_BY`: an outside review found that such slips raised nothing), each giving one of its sentence patterns; the grammar in scope is the last point learned's. Logged as `course:mixed`, which is no point's level, so it changes no score. Disabled ("After your first lesson") until a lesson is done.
    - **Reference** (`#/grammar/reference`, `GrammarReferenceScreen`): every point by chapter, the course (chapters 1, 2 and 5) first, then the more lessons; a search field (`searchPoints`: title or summary, or every point of a chapter whose title matches; where no title or summary has it, everything the lessons say, spacing ignored: `searchPointContents`, so なんさい, はたち, ですか or かえります find their lessons, with a line saying so; a first-course point is searched by its guided questions, since its lesson is a page, not data); a point opens its notes in a sheet (chapter 5's notes, or the first course's lesson). Reading there marks nothing.
    - **Course:** the new chapters (1, 2 and 5) in one card, each a heading with its solid points ("0/5"); the one being worked on is unfolded with its points (dot, title, summary, "next"), one at a time; under it **More lessons** ("Verbs, adjectives and particles, until the course gets to them."), the first course's eight chapters, folded as a whole at first and without their numbers, which clashed with the course's (it was "First course", always open, until an outside review found the two courses side by side the tab's most confusing part; a line saying they are to be rebuilt was removed too: it spoke to the developer, not the learner). Reference names its two parts the same way. Then **Number practice**, the four number drills: they are practised again and again rather than finished, so they are a group, not points. Desktops put the course in a right column (17rem, as Vocabulary's).
    - The review of the planned course (a Today card for a review that is due) is designed for but not built: once scheduled review exists, it takes the Today card as a due test does on Kana.
  - Not built yet: scheduled review, chapters 3, 4 and 6 on, chapter challenges (a situation or short conversation using several points), weak spots in generated rounds, audio.
  - **Chapter 1, "Introducing yourself"** (agreed as the first of a rebuild of chapters 1–4: 20 points as the map has them, a short lesson for a point practised by a drill, old chapters dropping out of the list once the new course covers them, chapter 1 alone first to be tried). Its points: は and です · じゃないです · か, with はい / いいえ · も · numbers to 99 and age (its lesson teaches さい and the sound changes before it). The new course is one sequence (`NEW_COURSE` in `data/newCourse.ts`: chapters 1, 2 and 5; `COURSE_LESSONS`, `chapterOf`, `chapterLabel`); chapter 5's stages carry the grammar of chapters not rebuilt yet as `before`. Old chapter 1 kept its place while it still had の, until chapter 2 took it over (below).
    - **Endings are pieces like particles:** a gap can take です, じゃないです or ですか (`せんせい[じゃないです]`; `Piece` in `engine/lesson.ts`), with punctuation allowed after the bracket (`tail`). A です sentence's ending is its last tile in a build, where the verb is otherwise.
    - **Type it**, a new kind of question (lesson beat `type`, and in practice): a sentence with ＿ where the ending goes, typed in romaji or kana, spacing free (`matchTypedForm`); the forms that mean the same (じゃありません, では…) are right too, said so (`typedForms`). A wrong answer names the ending it typed. The numbers lesson types numbers.
    - **Answer the question** (practice, from the か point): "You know Tanaka-san is British", then たなかさんは イギリスじんですか and three answers (はい / いいえ with です / じゃないです), one right; a wrong pick says why.
    - **Age practice** (after an outside review: the point was first practised by the Counting drill, which could be passed without knowing any age, and its hook にじゅうさい broke the lesson's own rule): a round of its own, only ages (`ownOnly`): *say the age* (4: たなかさんは ＿です, "Tanaka-san is 48.", typed; the number and さい unchanged, よんじゅうはちさい, gets its sound change named), *answer the question* (3: "You know Yamada-san is 21." and やまださんは なんさいですか or おいくつですか, three answers: the age, the number and さい unchanged where the age changes, an age easily taken for it), *what does it mean* (3: two ages easily taken for it, 8 and 18, 25 and 52; or, for a question, saying the age or asking whether they are it). Half the ages have a sound change (1, 8 or じゅう last, or 20). はたち is the answer for 20, にじゅっさい right too. Ages are `engine/age.ts` (`ageKana`, `regularAge`, `confusableAges`, `drawAge`); in a frame an age is the noun of a です sentence (`be.noun.age`; asking, `be.known`), and its concept `age:say` is no gap. Later rounds review ages among the earlier patterns, which are now drawn in a shuffled order: they used to be taken from the front of the list, so chapter 5 reviewed only the first three です patterns.
    - **Practice** generates です sentences (`be` frames: who, with は or も, a role or nationality, and the ending), with English ("Is my friend a doctor?", "I’m not a teacher either."); nobody asks about わたし. Each stage has its own mix of question kinds (`kinds`); a です sentence offers は, も and the endings in its gaps, a verb sentence no endings; while there are too few particles to offer as extra tiles, a build gets an extra word. Wrong meanings change the ending, the topic or は for も.
  - **Chapter 2, "Talking about things"** (mapped after chapter 1 and built as mapped, with its points reordered so これは gives の a sentence and この builds on わたしのです): これ, それ, あれ (and どれ) · の, whose and what kind (わたしの ほん, にほんの くるま; わたしのです, "mine") · この, その, あの (and どの) with a noun · なん and だれ (and だれの) · いくらですか, with prices (`data/chapter2.ts`, notes in `CourseNotes.tsx`). Old chapter 1, "Saying what something is", is covered by the new chapters 1 and 2, so it left More lessons and Reference's More lessons (`MORE_LESSONS` in `data/grammarCourse.ts`); its point pages still open by their address. The course is chapters 1, 2, 5; chapter 5's stages now carry only chapters 3 and 4's grammar (を, で, times) as `before`.
    - **Where it is:** English "that" can't tell それ from あれ, so a sentence that points at something has a small drawing (`components/WhereStrip.tsx`: me · you · over there, the thing in the accent colour in its column, a person for あの ひと), on lesson examples and questions (`where`) and in practice (`shownWhere`). In English, それ is "that" and あれ "that … over there". It is left off "what does it mean", where it would give the answer away.
    - **A gap can stand for a word** (これ, この, なん, だれ), not only a particle or ending: `[これ]は ほんです`, `[なん]ですか`, whatever follows the bracket being its `tail`. A wrong word is explained by place or by form (`demonstrativeWhy`: "これ stands on its own. Before a noun it is この."). A build keeps この and の right before their noun (`BuildGrade.loose`).
    - **Answering turns round** (practice's *answer the question* for なん, だれ, だれの): the one asking said これ, so it is near them, and the answer says それ (`ANSWER_FROM`); あれ stays. The drawing shows where it is for the one answering. Wrong options: the pointing word left as asked, a question asked back, the owner without の.
    - **Practice** (`thing` frames in `engine/coursePractice.ts`, patterns `this`, `whose`, `mine`, `thisOne`, `thatPerson`, `what`, `whoIs`, `whoseIs`, `price`, `howMuch`): typing asks the pointing word; a build gets another pointing word as an extra tile ("mine", わたしの, is one tile with its ending); wrong meanings move the thing to another place, change whose it is, なん for だれ, or the price. A typed or answered question counts against the pointing word or the price (`askedConcept`).
    - **Prices** (`engine/price.ts`), a round of their own like ages: ¥100 to ¥9,900 in hundreds, about two thirds with a sound change (さんびゃく, ろっぴゃく, はっぴゃく, さんぜん, はっせん); *say the price* (この かさは ＿です, "This umbrella is ¥800."), *answer いくらですか*, and meanings with prices easily taken for it (hundreds for thousands, swapped digits, a thousand off). A price with a sound change left out, one piece or all, gets that piece named ("8,000 is はっせん, not はちせん.": `unchangedPrices`).
  - Tests: marked text, gaps and building (any order, the verb last), the authored lessons (every gap answerable, every wrong option explained, help that only goes down, the model answer built right), frames (Japanese and English agreeing), the scope of every round, the share of the point's own grammar, meanings with one thing changed, familiar words preferred, extra tiles; screens (grouping, the first question early, at most three steps a screen), weekdays with or without に and the note, へ tiles in lessons and practice. Gaps, building, dragging, screens and resuming were checked in the browser, at phone and desktop width.
- **After the eight chapters** (proposed): points marked as needing a new kind of question (じゃないです and か, てください, ています) would be practised by meaning questions. After that, material the app doesn't have: ～たい, ～ましょう, こそあど, ～から.
- **Left out of the prototype:** scheduled review (a grammar review days later that schedules rule keys and makes a fresh question per rule; the largest piece), a Today card with the due review, meaning questions as a question type of practice, a map of the verb forms, and moving the て-form's lessons and the drills' rule cards into points.
- Tests: the course (unique ids, levels that exist, answerable guided questions), grading them, steps and status, the next point, the routes.

**Sync between devices** (agreed after the vocabulary's one-column options; a prototype, deployed)
- **No accounts:** a device that turns sync on makes a random 128-bit key, shown as a **sync code** (28 characters of Crockford's base32 in groups of four, `4NP3-8HBS-…`, the last two a check: every single typo and swap of neighbours is caught; I, L, O are read as 1, 1, 0). Whoever has the code syncs with it; another device joins by typing it or opening its link (`…/#/sync/<code>`, which asks first and takes the code out of the address bar). Chosen over a login (the user's wish) and over Dexie Cloud, which brings accounts, a host that can read the data, and a paid service.
- **The server can't read anything:** from the code, HKDF derives a token (sent with every request), an AES-GCM key and an HMAC key, which never leave the device. The server keeps only the token's hash (the space) and per record an opaque id (HMAC of table and id), the ciphertext (authenticated with that id) and the record's `updatedAt`. New tables need no server change.
- **The server** (`sync-worker/`, a Cloudflare Worker with D1, its own project for the `cf` CLI, outside the app's build and lint): `POST /push` keeps a record only if it is newer than the stored copy, and numbers each stored change per space; `GET /pull?since=N` returns changes after N in pages of 1000; `DELETE /space` empties a space. Limits per push, per record and per space; CORS for `https://vedivad.github.io` and localhost. It creates its table on first use. The app stays on GitHub Pages; the Worker is only the sync service.
- **Merging:** `db/sync.ts` (`syncOnce`): pull and merge, then push. The later `updatedAt` wins (`incomingWins` in `engine/sync.ts`; on a tie the server's copy, so every device settles on it). Push sends what changed since the last push (with ten minutes of overlap), in batches of 500. Kana and vocabulary cards changed on two devices before a sync keep the later one; the other review stays in the logs. Rebuilding a card from its merged logs would be the refinement.
- **Deletions:** Reset and Import remove records for good, so with sync on they leave tombstones (`syncTombstones`, Dexie v13; not exported, not reset, `db/tombstones.ts`) that are pushed and remove the records on the other devices; an import also stamps its records as changed now, so the file wins everywhere. A record made again after a reset (the same card id) beats its tombstone.
- **When it runs** (`ui/sync.ts`): at once when the tabs appear (at launch, and back from a session, so what was just practised goes up), when the app comes into view or goes out of it, and when the connection comes back (only kept a few seconds apart); on a tab switch and every five minutes on a tab, at most once a minute. A failed run is tried again after 15 seconds, a minute, then five (`RETRY_MS`). At first every trigger but "Sync now" waited a minute after the last run, failed or not, so the installed app opened with old progress until F5. Never in a session (sessions are outside the tab frame), so cards don't change under a test. A run that changed data reloads the tab and reapplies the theme. The code and cursor are kept per device in `localStorage`.
- **Settings → Sync** (`components/SyncCard.tsx`, shown only when the build knows the server, `VITE_SYNC_URL`): off, "Start syncing" (shows the code) and "Enter a code" (or its link); on, when it last synced, "Sync now", "Show code" (copy code, copy link, "New code…": the old space is deleted and this device's progress goes up under a new one), and "Stop syncing on this device" (the progress stays). Reset and Import say the other devices follow.
- **Deployed** at `https://kana-sync.vedivad.workers.dev` (`cd sync-worker && npx cf deploy`, which made the D1 database `kana-sync` on the first deploy). `.env.production` gives production builds its address (GitHub Pages and `npm run app`); the dev server has none, so it shows no Sync card unless started with `VITE_SYNC_URL`.
- Not built yet: a QR code (drawing one needs a library; scanning works with `BarcodeDetector` in Chromium only); rate limiting and deleting spaces unused for months.
- Checked by running the Worker locally (`cf dev` on 5181, the app with `VITE_SYNC_URL`) with two origins as two devices (`localhost` and `127.0.0.1`): starting, joining by link and by a typed code (typo caught), a setting changed on one appearing on the other. Tests: codes (round trips, typos, links), the winning rule, two devices through an in-memory server with the Worker's rules (merging, the later change winning, settings, pushing only changes, pages, reset and import carried over, a record changed after a reset surviving it), and that the server sees only opaque ids and ciphertext.

**Scenes** (tried after particles, and dropped)
- A prototype of a scripted conversation to take part in: the course's restaurant dialogue with the learner as the guest, the waiter's lines heard one at a time, the learner's chosen among options or put together (two つ counts in the order), the total caught by ear, and each visit different. It was meant as the first of about eight scenes in the course's order, with the drills as their preparation.
- Dropped after playing it: it tested what was already known rather than teaching it. Choosing among three options with an English cue is too easy, the other person's lines ask nothing of the learner, and nothing is explained. A version that teaches would need the conversation to be listened to first with every line broken down, its phrases practised by typing, and then played with less help each time. The prototype is commit `8d7f298`; what stayed from it are the cloned voices (§8).

### Later (noted while building, not agreed or scheduled)
Larger things that came up and were set aside; each is described where it came up.
- **Grammar course:** the rest of it (see its section): scheduled review, the other chapters, meaning questions, the verb-forms map.
- **Verbs:** sentences where what follows decides the form (～まえに, ～ください, ～います), and what the plain forms are for (～ないでください, ～たことがあります). The て-form and the plain forms are built.
- **Counters:** age (さい, はたち) and floors (かい), which need a number rather than a picture of things.
- **Telling the time:** "いま なんじ ですか" with the real time, and the course's city exercise (ロンドン は いま なんじ ですか).
- **Peeking at romaji:** romaji shown without asking for kana that haven't been introduced yet, for a learner with few rows who has to peek at nearly every word in the language drills.
- **The stretch goals below:** sync between devices, alternative stroke forms in writing, shadowing.

### Stretch (after v1)
- **Falling kana minigame:**
  - kana fall from the top; you type the romaji to clear them before they land
  - speed ramps up; later levels use words
  - draws only from learned characters
  - wrong answers feed `ConfusionRecord`; it does not affect FSRS
  - as built: draws from **introduced** characters (as Practice and word practice; "learned" left too few early on), weighted like Practice (weak recognition cards, personal confusions). Study has a tile, **Game** (best score), opening `#/game` full screen, sized to the visual viewport so a phone's keyboard leaves the field above it. Typing clears an item as soon as its romaji is complete, the lowest first among identical ones; if another falling item's romaji goes on from there (ん with な, か with かさ), it waits for the next letter, Space or Enter. Letters that fit nothing falling but spell another introduced kana are a wrong answer ("shi is し"): a confusion (mode `typed`) is logged only when it's clear which kana it was for (a falling look- or sound-alike, or the only kana falling). Other keys are dropped with a flash. 3 lives; an item that lands costs one and shows its romaji. No voice clips in the game (a reading after each landing felt odd), only sound effects. Every 10 clears is a level: faster falls and more items (`GAME` in `engine/config.ts`); from level 5 eligible words join (30 %, inner lanes, slower per kana, and the next item waits longer after one). Words and speed together were overwhelming, so when words join the pace drops back to level 2's and climbs half as fast (`paceAt`), and words start at 3 kana, one longer every 2 levels. Points: 10 × kana × level. Esc, the pause button, leaving the tab or closing the keyboard pause. The end screen lists what got past. Pure game logic in `engine/game.ts`; `GameController` drives it from the screen's frame loop; each game is saved to `gameRuns` (Dexie v3; in export/import, older exports still import; cleared by reset) for the best score per script.
- **Sync:** built as a prototype, see Sync between devices.
- **Alternative stroke forms:** accept well-known handwriting variants in writing (そ in two strokes, き/さ with the lower part joined, り in one stroke), e.g. as extra stroke sets per glyph that the grader tries alongside KanjiVG's textbook form.
- **Shadowing:** hear a clip, record yourself (browser `MediaRecorder`), hear both back to compare; nothing stored, no scheduling.

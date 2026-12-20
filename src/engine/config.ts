import type { Mode, Settings } from '../types.ts';

// All tunable thresholds for scheduling, rating, mastery and sessions
// (CLAUDE.md §5) live here.

export const FSRS_PARAMS = {
  request_retention: 0.9,
  enable_fuzz: true,
  enable_short_term: true,
  learning_steps: ['1m', '10m'],
  relearning_steps: ['10m'],
} as const;

/** Multiple-choice answers at or under this many ms rate Good; slower rate Hard. */
export const MC_FAST_THRESHOLD_MS: Record<Extract<Mode, 'recognition' | 'recall' | 'listening'>, number> = {
  recognition: 3000,
  listening: 3500,
  recall: 4000,
};

/**
 * A typed answer one edit away from the expected romaji counts as a typo
 * (Hard, correct) only if the expected answer has at least this many letters.
 * Every single-kana romaji is shorter, so kana cards never get typo leniency.
 */
export const TYPED_TYPO_MIN_LENGTH = 4;

/** Stability (days) a card needs before the next mode's card is created (§5.2). */
export const MODE_UNLOCK_STABILITY_DAYS = {
  recall: 1, // of the recognition card
  typed: 3, // of the recognition card
  writing: 3, // of the recall card
} as const;

/** Distractor selection weights (§6.2). */
export const DISTRACTOR_WEIGHTS = {
  visual1: 3,
  visual2: 2,
  sound: 2,
  dakuten: 2,
  /** Not specified in §6.2; cross-script look-alikes are as close as visual tier 1. */
  cross: 3,
  /** Listening uses visual tier 1 at this fraction of its weight. */
  listeningVisual1Factor: 0.5,
  /** Personal confusions: +1 each (either direction), capped, halving every 30 days. */
  personalPerConfusion: 1,
  personalCap: 5,
  personalHalfLifeDays: 30,
} as const;

/** Close-slot count by target card state (§6.2): Review gets 2, new/learning/relearning get 1. */
export const CLOSE_SLOTS = { review: 2, other: 1 } as const;

/** §5.4 */
export const LEARNED_STABILITY_DAYS = 3;
export const MASTERED_STABILITY_DAYS = 14;
/** Character score (§5.4): the stability (days) at which a card counts as fully solid (100). */
export const SCORE_FULL_STABILITY_DAYS = 30;

/** §5.5 */
export const SESSION = {
  /** Same-character items should be at least this many positions apart when avoidable. */
  softSameCharDistance: 4,
  /** Same-character items must never be adjacent when avoidable. */
  hardSameCharDistance: 2,
  /** A requeued card is re-inserted after this many other items. */
  requeueMinGap: 3,
  requeueMaxGap: 5,
  /** A wrongly answered card comes back in the same session at most this many times. */
  maxRequeuesPerCard: 2,
} as const;

/** Practice sessions (don't affect scheduling). */
export const PRACTICE = {
  size: 20,
  /** Every card keeps some chance of coming up. */
  baseWeight: 0.2,
  /** Weight per unit of forgetting (1 − retrievability). */
  weaknessFactor: 3,
  /** Extra weight per (decayed) personal confusion involving the character, capped. */
  confusionFactor: 0.5,
  confusionCap: 5,
} as const;

/** Learn sessions: new characters are taught in groups, each followed by a short quiz. */
export const LEARN = {
  maxGroupSize: 3,
  /** Ungraded questions on earlier groups mixed into each later group's quiz. */
  reviewPerGroup: 2,
  /** Misses within this many days make the previous set "still shaky" in Learn's advice. */
  slipWindowDays: 3,
  /**
   * How many voiced rows (taught as one rule each) count as one set of the suggested daily pace:
   * their shapes are already known, so three in a day is about one ordinary set.
   */
  ruleSetsPerPaceSet: 3,
} as const;

/** Placement ("Kana I already know", engine/placement.ts). */
export const PLACEMENT = {
  /**
   * A placed character's other cards (romaji → kana, typing, listening) first
   * come up this many characters a day, from tomorrow: about 45 cards.
   */
  charactersPerDay: 15,
  /** For "about 3 minutes" on the start page. */
  secondsPerCharacter: 4,
} as const;

/** Word practice (§7.3): not scheduled; rounds of a few words. */
/** Sentence reading (Phase 10). */
export const SENTENCES = {
  roundSize: 10,
  /** Words per sentence. */
  minWords: 3,
  maxWords: 7,
  /** Options in "listen and pick" (fewer when not enough sentences are readable). */
  options: 4,
  /** Distractors are drawn from this many of the most similar readable sentences. */
  similarPool: 6,
} as const;

/** Telling the time (engine/clock.ts): a generated drill, not scheduled. */
export const TIME = {
  roundSize: 10,
  /** Clocks to pick from. */
  options: 4,
  /** Share of a round's questions that are "pick the clock" instead of "type it". */
  pickShare: 0.4,
  /** With audio on, the share of "pick the clock" questions that are only heard, not shown. */
  heardShare: 0.5,
  /** A piece's weak-spot count looks at this many of its latest attempts … */
  recentAttempts: 5,
  /** … and each miss among them adds this much to the weight of times containing it. */
  missBonus: 1.5,
  /** Weight of the times a level only revisits (full hours among half hours). */
  reviewWeight: 0.3,
  /** The minutes said as "… まえ": a quarter, ten and five to. */
  maeMinutes: [45, 50, 55] as readonly number[],
  /** Right answers in a round from which the next level is suggested. */
  levelUpScore: 8,
} as const;

export const NUMBERS = {
  roundSize: 10,
  /** Share of a round's questions that are "hear it, type the digits" instead of "type it". */
  hearShare: 0.4,
  /** Each recent miss of a piece adds this much to the weight of numbers containing it (as TIME.missBonus). */
  missBonus: 1.5,
  /** From the hundreds on, a round is drawn from this many random numbers of the level … */
  candidates: 150,
  /** … in which every digit after the first is a zero this often (305, 4,020: where the slips are). */
  zeroShare: 0.3,
  /** Right answers in a round from which the next level is suggested. */
  levelUpScore: 8,
} as const;

export const VERBS = {
  roundSize: 10,
  /** Share of a round's questions that are "in a sentence" (the form follows from the cue words) instead of "change it". */
  sentenceShare: 0.5,
  /** Each recent miss of a form or cue word adds this much to its weight (as TIME.missBonus). */
  missBonus: 1.5,
  /** Right answers in a round from which the next level is suggested. */
  levelUpScore: 8,
  /** At "which group?", how much more often a verb that looks like the other group is asked (かえる). */
  trapWeight: 3,
  /** In the group levels, ～する verbs all go like する, so each is asked this much less often than another verb. */
  compoundWeight: 0.25,
  /** At "which group?", the share of a round's questions that only ask for the group (picked), not the ます form (typed): 4 of 10. */
  groupPickShare: 0.4,
} as const;

/** The て-form, a part of the Verbs drill (engine/verbTe.ts). */
export const VERB_TE = {
  roundSize: 10,
  /** Each recent miss of a rule adds this much to its weight (as TIME.missBonus). */
  missBonus: 1.5,
  /** Right answers in a round from which the next level is suggested. */
  levelUpScore: 8,
  /** Levels 2 to 4: the share of a round on the level's own rule; the rest are verbs of the levels before, so the rule has to be chosen. */
  ownShare: 0.7,
  /** At the mixed level, how much more often a verb that looks like a る-verb is asked (かえる: かえって). */
  trapWeight: 3,
  /** ～する verbs all go like する, so each is asked this much less often than another verb. */
  compoundWeight: 0.25,
  /** At the mixed level, the share of a round's questions that only ask for the ending (picked), not the form (typed): 4 of 10. */
  endingPickShare: 0.4,
} as const;

export const VERB_PLAIN = {
  roundSize: 10,
  /** Each recent miss of a form or rule adds this much to its weight (as TIME.missBonus). */
  missBonus: 1.5,
  /** Right answers in a round from which the next level is suggested. */
  levelUpScore: 8,
  /** The う-verb level: the share of a round on う-verbs; the rest are る-verbs, so the group has to be told. */
  ownShare: 0.7,
  /** From the う-verb level on, how much more often a tricky verb is asked: look-alikes of る-verbs (かえらない), verbs in う (かわない), ある (ない). */
  trickyWeight: 2,
  /** ～する verbs all go like する, so each is asked this much less often than another verb. */
  compoundWeight: 0.25,
  /** The share of a round asked from the polite twin (たべません → たべない) instead of the dictionary form: 3 of 10. */
  casualShare: 0.3,
  /** At the last level, the share only picked among three forms: 3 of 10. */
  pickShare: 0.3,
} as const;

export const COUNTERS = {
  roundSize: 10,
  /** Share of a round's questions that are "pick the picture" instead of "say it". */
  pickShare: 0.4,
  /** Each recent miss of a count adds this much to its weight (as TIME.missBonus). */
  missBonus: 1.5,
  /** Right answers in a round from which the next level is suggested. */
  levelUpScore: 8,
} as const;

export const DATES = {
  roundSize: 10,
  /** Share of a round's questions that are "find it on the calendar" instead of "say it". */
  findShare: 0.4,
  /** Each recent miss of a piece adds this much to the weight of dates containing it (as TIME.missBonus). */
  missBonus: 1.5,
  /** Weight of the days a level only revisits (the first ten among 11–31). */
  reviewWeight: 0.3,
  /** Right answers in a round from which the next level is suggested. */
  levelUpScore: 8,
} as const;

export const WORDS = {
  roundSize: 10,
  /** Characters introduced within this many days count as recently learned. */
  recentDays: 7,
  /** Extra weight per recently learned character in a word. */
  recentBonus: 2,
} as const;

/** Falling-kana game (stretch goal): not scheduled; times in seconds, heights as fractions of the field. */
export const GAME = {
  lives: 3,
  /** Columns kana fall in; words use only the inner ones, so they fit on a phone. */
  lanes: 5,
  /** A lane takes a new item once its last one has fallen this far. */
  laneClearance: 0.22,
  clearsPerLevel: 10,
  /** Time from top to ground at level 1, times fallFactor per level, never under minFall. */
  fallSeconds: 9,
  fallFactor: 0.9,
  minFallSeconds: 3.5,
  /** Time between new items, the same way. */
  spawnSeconds: 2.4,
  spawnFactor: 0.9,
  minSpawnSeconds: 0.9,
  /** With nothing falling, the next item comes this soon. */
  emptySpawnSeconds: 0.5,
  /** Words join at this level, as this share of new items. */
  wordsFromLevel: 5,
  wordShare: 0.3,
  /**
   * Words and speed together were too much: when words join, the pace drops
   * back to this level's and then climbs this much per level.
   */
  wordsPace: 2,
  wordsPacePerLevel: 0.5,
  /** Longest word (in kana) at wordsFromLevel; one more every wordLengthEvery levels. */
  wordStartLength: 3,
  wordLengthEvery: 2,
  /** Words take longer to type: fall time × (1 + this per kana after the first)... */
  wordSlowdownPerKana: 0.25,
  /** ...and the next item waits × (1 + this per kana after the first). */
  wordSpawnPerKana: 0.3,
  /** Points per kana cleared, times the level. */
  points: 10,
} as const;

export const DEFAULT_SETTINGS: Settings = {
  newSetsPerDay: 1,
  newWordsPerDay: 5,
  maxReviewsPerDay: 200,
  theme: 'system',
  audioEnabled: true,
  autoplayAudio: true,
  soundEffects: true,
  activeScript: 'hiragana',
  practiceModes: ['recognition', 'recall', 'listening'],
};

/** Points per stroke, for stroke data (scripts/build-strokes.ts) and the writing grader (§9.3). */
export const STROKE_POINTS = 32;

/**
 * Writing grader thresholds (§9.3), in character-box units (the box is 1×1).
 * Tuned by strokeGrader.test.ts against reference strokes with noise and
 * against reversed, misplaced and wrong strokes.
 */
export const STROKE_GRADER = {
  /** Strokes shorter than this (dakuten ticks are ~0.1) get the looser thresholds. */
  shortLength: 0.2,
  /** Mean distance between matching points of the drawn and expected stroke. */
  maxMeanDistance: { normal: 0.06, short: 0.11 },
  /** ...plus this much per unit of the expected stroke's length. */
  maxMeanPerLength: 0.06,
  /** How far the drawn stroke may start from the expected start. */
  maxStartDistance: { normal: 0.12, short: 0.13 },
  /** ...plus this much per unit of the expected stroke's length. */
  maxStartPerLength: 0.12,
  /** Start-to-end direction must be within this many degrees of the expected one. */
  maxAngleDegrees: 45,
  /** Strokes whose start and end are this close (relative to their length) curl back: no direction check. */
  curledChordRatio: 0.35,
  /** Closed loops (handakuten): judged by position and size only, starting anywhere. */
  loopChordRatio: 0.15,
  maxLoopCenterDistance: 0.08,
  /** Drawn length relative to the expected length. */
  lengthRatio: { min: 0.4, max: 2.5 },
} as const;

/**
 * Writing in context (§9.3): the learner's own size and placement, inferred
 * from the strokes accepted so far.
 */
export const WRITING_FIT = {
  /** The shown character vs. the reference: the first stroke's size, within this range. */
  minScale: 0.5,
  maxScale: 2,
  /**
   * Reference stroke length (box units) written before a stroke's size is held
   * against the earlier ones; until then the bounds are wider (a short first
   * stroke, like え's tick, says little about how big the whole character is).
   */
  confidentLength: 1.2,
  /** A stroke's size vs. the rest of the character (short strokes like dakuten vary more). */
  relativeScale: { normal: [0.55, 1.8], short: [0.3, 3] },
  /** Per-axis stretch allowed when judging a stroke's shape (handwriting changes proportions). */
  proportion: [0.75, 1.35],
  /** How far a stroke's centre may sit from where the earlier strokes put it... */
  placeBase: 0.11,
  /** ...plus this much per unit of distance from them (the fitted size extrapolates less precisely). */
  placePerDistance: 0.25,
} as const;

/** Adjective forms (engine/adjectives.ts). */
export const ADJECTIVES = {
  roundSize: 10,
  /** Share of a round's questions that are sentences (the form follows from the cue words) instead of "change it". */
  sentenceShare: 0.5,
  /** Each recent miss of a form or cue word adds this much to its weight (as TIME.missBonus). */
  missBonus: 1.5,
  /** Share of present sentences that open with きょう / いま. */
  timeWithNow: 0.4,
  /** Share of positive sentences that have とても / すごく. */
  degreeWithPositive: 0.5,
  /** Right answers in a round from which the next level is suggested. */
  levelUpScore: 8,
} as const;

/** Particles (engine/particles.ts). */
/** The grammar course's generated practice (engine/coursePractice.ts; chapter 5 is its prototype). */
export const COURSE_PRACTICE = {
  roundSize: 10,
  /** Share of a round from the point's own sentence patterns; the rest combines the grammar met before it. */
  ownShare: 0.7,
  /** How a round's questions are asked: fill the gaps, build the sentence from tiles, pick what it means. */
  kinds: { fill: 4, build: 3, meaning: 3 },
  /** How often a sentence to build has へ as its tile where に or へ goes. */
  heTileChance: 0.35,
  /** How often a sentence starts with a time (にちようびに, あした). */
  timeChance: 0.35,
  /** A word learned in Vocabulary is this many times as likely to be used. */
  familiarWeight: 4,
  /** Right answers in the latest round that make the point solid. */
  levelUpScore: 8,
  /**
   * The Grammar tab's mixed round, over every point learned: a point's share
   * grows by `missWeight` for each of its concepts missed in the latest
   * `recentAttempts` attempts of the course, up to `maxWeight` (1 when none).
   */
  mixed: { recentAttempts: 30, missWeight: 1, maxWeight: 4 },
} as const;

export const PARTICLES = {
  roundSize: 10,
  /** Share of a round that comes from the level's own sentences; the rest reviews the levels before it. */
  ownShare: 0.8,
  /** The same at the last level, which is everything together. */
  ownShareAll: 0.5,
  /** Each recent miss of a particle's job adds this much to the weight of sentences with it (as TIME.missBonus). */
  missBonus: 1.5,
  /** A round asks every job its level brings in (も, と as "and", あいます with に) at least this many times. */
  minPerNewJob: 3,
  /** Right answers in a round from which the next level is suggested. */
  levelUpScore: 8,
} as const;

/** Vocabulary: words with their meaning, learned a few at a time and reviewed on a schedule. */
export const VOCAB = {
  /** New words in one Learn session (the suggested number a day is the setting `newWordsPerDay`). */
  batchSize: 5,
  /** The most cards one words test asks. */
  testSize: 30,
  /** A right answer slower than this is rated Hard. */
  slowMs: { understand: 4000, produce: 5000 },
  /** A missed card comes back after this many others (at most `maxComebacks` times). */
  comebackGap: 3,
  maxComebacks: 2,
  /** Share of "what does it mean" questions that are only heard, when the word has a clip and the voice is on. */
  heardShare: 0.5,
  /**
   * "Which word is it" gets harder as its card gets stronger: picked among four
   * while the card is new, built from kana tiles once it is in review, and typed
   * once it has this many days of stability.
   */
  typeFromDays: 3,
  /** A word built right but slower than this is rated Hard: a base, plus so much for each of its tiles. */
  buildSlowMs: { base: 4000, perTile: 1500 },
  /** A word is solid once both its cards are in review with this much stability (as a kana card is learned). */
  solidDays: 3,
} as const;

/** Vocabulary practice: free rounds on learned words that never touch the schedule. */
export const VOCAB_PRACTICE = {
  /** Steps in a round (pairs alone: `pairBoards` boards). */
  roundSize: 10,
  /** Learned words from which practice is offered. */
  minWords: 4,
  /** Pairs: words on a board, boards in a round of pairs alone (one among other forms), and the fewest words a board is worth showing for. */
  pairSize: 5,
  pairBoards: 3,
  pairMin: 3,
  /** Building a word: wrong tiles among the word's own (look-alikes and sound-alikes first). */
  extraTiles: 3,
  /** A word's weight is 1, plus this much for a card that is all but forgotten, plus `missedBonus` if it was missed last time. */
  weakBonus: 3,
  missedBonus: 2,
} as const;

/** The grammar course (engine/grammar.ts). */
export const GRAMMAR = {
  /** A point without a practice round is solid once at least this share of its guided questions was answered right in one go. */
  tryPassShare: 2 / 3,
} as const;

// Sound effects: short tones made with Web Audio, so they start instantly,
// can overlap and need no files. Quieter than the voice clips, which carry
// the content. Browsers only allow sound after a tap or key press; `unlock`
// in a tap's handler makes sure the context is running (phones suspend it).

export type Effect = 'right' | 'wrong' | 'complete' | 'pop' | 'land' | 'miss' | 'reject' | 'level' | 'over' | 'best';

export interface Sfx {
  play(effect: Effect, opts?: { level?: number }): void;
  unlock(): void;
}

/** Overall effects volume (voice clips are normalized to −1 dB). */
const VOLUME = 0.5;

let context: AudioContext | null = null;
let master: GainNode | null = null;

function ctx(): { ac: AudioContext; out: GainNode } | null {
  if (typeof AudioContext === 'undefined') return null;
  if (!context) {
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = VOLUME;
    master.connect(context.destination);
  }
  if (context.state === 'suspended') void context.resume().catch(() => {});
  return { ac: context, out: master! };
}

interface Tone {
  freq: number;
  /** Glides to this frequency over the tone. */
  to?: number;
  type?: OscillatorType;
  /** Seconds after now. */
  at?: number;
  duration: number;
  gain: number;
}

function tones(list: readonly Tone[]): void {
  const c = ctx();
  if (!c) return;
  const { ac, out } = c;
  const now = ac.currentTime + 0.005;
  for (const { freq, to, type = 'sine', at = 0, duration, gain } of list) {
    const start = now + at;
    const osc = ac.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, start + duration);
    // A quick attack and an exponential decay: no clicks, a plucked feel.
    const env = ac.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(gain, start + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(env).connect(out);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }
}

const notes = (freqs: readonly number[], step: number, tone: Omit<Tone, 'freq' | 'at'>): Tone[] =>
  freqs.map((freq, i) => ({ ...tone, freq, at: i * step }));

const C6 = 1046.5;
const E6 = 1318.5;
const G6 = 1568;
const C7 = 2093;

export const sfx: Sfx = {
  unlock() {
    ctx();
  },
  play(effect, { level = 1 } = {}) {
    switch (effect) {
      // Answers in tests, practice and learn.
      case 'right':
        return tones(notes([880, 1318.5], 0.07, { duration: 0.16, gain: 0.22, type: 'triangle' }));
      case 'wrong':
        return tones([{ freq: 233, to: 175, duration: 0.28, gain: 0.3, type: 'triangle' }]);
      case 'complete':
        return tones(notes([C6, E6, G6, C7], 0.09, { duration: 0.3, gain: 0.18, type: 'triangle' }));
      // The game. Pops climb a semitone per level (up to an octave).
      case 'pop': {
        const f = 520 * 2 ** (Math.min(level - 1, 12) / 12);
        return tones([{ freq: f, to: f * 1.8, duration: 0.09, gain: 0.25 }]);
      }
      // A thud, pitched high enough for phone speakers (they barely play below 200 Hz).
      case 'land':
        return tones([{ freq: 260, to: 90, duration: 0.3, gain: 0.45, type: 'triangle' }]);
      case 'miss':
        return tones([{ freq: 233, to: 175, duration: 0.22, gain: 0.25, type: 'triangle' }]);
      case 'reject':
        return tones([{ freq: 180, duration: 0.04, gain: 0.06, type: 'square' }]);
      case 'level':
        return tones(notes([C6, E6, G6], 0.07, { duration: 0.2, gain: 0.18, type: 'triangle' }));
      case 'over':
        return tones(notes([392, 330, 262], 0.16, { duration: 0.35, gain: 0.25, type: 'triangle' }));
      case 'best':
        return tones(notes([C6, E6, G6, C7, G6, C7], 0.08, { duration: 0.28, gain: 0.18, type: 'triangle' }));
    }
  },
};

/** Effects that play nothing (sound or effects switched off, tests). */
export const silent: Sfx = { play() {}, unlock() {} };

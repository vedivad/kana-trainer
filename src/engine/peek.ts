import { toRomaji } from './romaji.ts';

// The romaji shown when a Japanese word is peeked at in the language drills.
// Particles are written as they are read (は as wa), and one attached to its
// noun is set apart, as the course writes it: すしを is "sushi o".

/** は, へ and を as particles. */
const READ_AS: Record<string, string> = { は: 'wa', へ: 'e', を: 'o' };
/** The particles a phrase can end in, longest first. */
const ATTACHED = ['まで', 'は', 'へ', 'を', 'が', 'に', 'で', 'と', 'も', 'の'];
const PUNCTUATION = /[、。？！,.:;()「」]/g;
const KANA = /^[ぁ-ゖァ-ヺー]+$/;

function read(kana: string): string | null {
  if (READ_AS[kana]) return READ_AS[kana];
  try {
    return toRomaji(kana);
  } catch {
    // A piece that can't stand alone (a lone っ or ー).
    return null;
  }
}

/**
 * The romaji of one word, or null if it isn't a word in kana (English,
 * kanji, a fragment that can't be read alone). `attached`: the word ends in
 * a particle (すしを, がっこうへ, えきまで), which is read and spaced as one.
 */
export function peekRomaji(word: string, attached = false): string | null {
  const kana = word.replace(PUNCTUATION, '').trim();
  if (!KANA.test(kana)) return null;
  if (attached) {
    const particle = ATTACHED.find((p) => kana.length > p.length && kana.endsWith(p));
    if (particle) {
      const stem = read(kana.slice(0, -particle.length));
      const tail = read(particle);
      return stem && tail ? `${stem} ${tail}` : null;
    }
  }
  return read(kana);
}

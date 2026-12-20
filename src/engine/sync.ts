// Sync between devices: the pure parts. The sync code that links devices,
// and the rule that decides which copy of a record wins.
//
// A sync code is 16 random bytes (128 bits) written in Crockford's base32,
// with two check characters so a typo is caught before anything is sent:
// 28 characters, shown in groups of four (K7Q2-MX9F-…). Crockford's alphabet
// leaves out I, L, O and U, and reading accepts them as 1, 1 and 0 (U never
// appears), so a code read aloud or typed from a screen survives.

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const KEY_BYTES = 16;
const BODY_CHARS = 26; // 130 bits for the 128, the last two always 0
const CHECK_CHARS = 2;
export const SYNC_CODE_LENGTH = BODY_CHARS + CHECK_CHARS;

/** Writes 16 random bytes as a sync code, grouped for reading (K7Q2-MX9F-…). */
export function encodeSyncCode(bytes: Uint8Array): string {
  if (bytes.length !== KEY_BYTES) throw new Error(`A sync key is ${KEY_BYTES} bytes.`);
  let bits = 0;
  let value = 0;
  let body = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      body += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  if (bits > 0) body += ALPHABET[(value << (5 - bits)) & 31];
  const code = body + checkChars(body);
  return code.match(/.{1,4}/g)!.join('-');
}

/** Reads a sync code as typed or pasted (any case, spaces or hyphens); null if it isn't one. */
export function decodeSyncCode(input: string): Uint8Array | null {
  const code = normalizeSyncCode(input);
  if (code === null) return null;
  const body = code.slice(0, BODY_CHARS);
  if (checkChars(body) !== code.slice(BODY_CHARS)) return null;
  const bytes = new Uint8Array(KEY_BYTES);
  let bits = 0;
  let value = 0;
  let i = 0;
  for (const char of body) {
    value = (value << 5) | ALPHABET.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      if (i < KEY_BYTES) bytes[i++] = (value >>> (bits - 8)) & 255;
      bits -= 8;
      value &= (1 << bits) - 1;
    }
  }
  return bytes;
}

/** The code's characters alone, upper case, with look-alikes read as Crockford reads them; null if malformed. */
export function normalizeSyncCode(input: string): string | null {
  const code = input
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0');
  if (code.length !== SYNC_CODE_LENGTH) return null;
  return [...code].every((c) => ALPHABET.includes(c)) ? code : null;
}

/** Two check characters: a polynomial hash of the body, mod 32² (catches every single typo and swap of neighbours). */
function checkChars(body: string): string {
  let sum = 0;
  for (const char of body) sum = (sum * 37 + ALPHABET.indexOf(char) + 1) % 1021;
  return ALPHABET[(sum >> 5) & 31]! + ALPHABET[sum & 31]!;
}

/** Where a sync code is found in a link or text the user pasted (`…#/sync/K7Q2-…`), else the text itself. */
export function syncCodeFrom(text: string): string {
  const match = /#\/sync\/([^/?\s]+)/.exec(text);
  return match ? decodeURIComponent(match[1]!) : text.trim();
}

/**
 * Whether a copy arriving from another device replaces the local one: the
 * later `updatedAt` wins. On a tie the server's copy is taken when it
 * differs, since the server keeps the first one it got and every device
 * then settles on it.
 */
export function incomingWins(local: { updatedAt: string; same: boolean } | null, incomingUpdatedAt: string): boolean {
  if (!local) return true;
  const a = Date.parse(incomingUpdatedAt);
  const b = Date.parse(local.updatedAt);
  return a > b || (a === b && !local.same);
}

/** Splits a list into batches of at most `size`. */
export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

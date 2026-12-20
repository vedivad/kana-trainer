import { describe, expect, it } from 'vitest';
import { mulberry32 } from './rng.ts';
import { SYNC_CODE_LENGTH, chunk, decodeSyncCode, encodeSyncCode, incomingWins, normalizeSyncCode, syncCodeFrom } from './sync.ts';

const randomBytes = (rng: () => number) => Uint8Array.from({ length: 16 }, () => Math.floor(rng() * 256));

describe('sync codes', () => {
  it('round-trips random keys, grouped in fours', () => {
    const rng = mulberry32(7);
    for (let i = 0; i < 500; i++) {
      const bytes = randomBytes(rng);
      const code = encodeSyncCode(bytes);
      expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){6}[0-9A-HJKMNP-TV-Z]{4}$/);
      expect(decodeSyncCode(code)).toEqual(bytes);
    }
  });

  it('round-trips the edge values', () => {
    for (const fill of [0, 255]) {
      const bytes = new Uint8Array(16).fill(fill);
      expect(decodeSyncCode(encodeSyncCode(bytes))).toEqual(bytes);
    }
  });

  it('reads codes as people type them', () => {
    const bytes = randomBytes(mulberry32(3));
    const code = encodeSyncCode(bytes);
    expect(decodeSyncCode(code.toLowerCase())).toEqual(bytes);
    expect(decodeSyncCode(code.replace(/-/g, ' '))).toEqual(bytes);
    expect(decodeSyncCode(` ${code.replace(/-/g, '')} `)).toEqual(bytes);
    // Look-alikes: O for 0, I and L for 1.
    const zeros = encodeSyncCode(new Uint8Array(16));
    expect(decodeSyncCode(zeros.replace(/0/g, 'O'))).toEqual(new Uint8Array(16));
  });

  it('catches every single typo and every swap of neighbours', () => {
    const rng = mulberry32(11);
    const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
    for (let n = 0; n < 40; n++) {
      const code = normalizeSyncCode(encodeSyncCode(randomBytes(rng)))!;
      for (let i = 0; i < code.length; i++) {
        for (const c of alphabet) {
          if (c === code[i]) continue;
          expect(decodeSyncCode(code.slice(0, i) + c + code.slice(i + 1))).toBeNull();
        }
        if (i + 1 < code.length && code[i] !== code[i + 1]) {
          expect(decodeSyncCode(code.slice(0, i) + code[i + 1] + code[i] + code.slice(i + 2))).toBeNull();
        }
      }
    }
  });

  it('rejects what is not a code', () => {
    expect(decodeSyncCode('')).toBeNull();
    expect(decodeSyncCode('hello')).toBeNull();
    expect(decodeSyncCode('U'.repeat(SYNC_CODE_LENGTH))).toBeNull();
    expect(normalizeSyncCode('0'.repeat(SYNC_CODE_LENGTH + 1))).toBeNull();
  });

  it('finds the code in a pasted link', () => {
    const code = encodeSyncCode(randomBytes(mulberry32(5)));
    expect(syncCodeFrom(`https://vedivad.github.io/kana-trainer/#/sync/${code}`)).toBe(code);
    expect(syncCodeFrom(`  ${code} `)).toBe(code);
  });
});

describe('which copy wins', () => {
  it('takes the later copy', () => {
    expect(incomingWins(null, '2026-12-20T10:00:00.000Z')).toBe(true);
    expect(incomingWins({ updatedAt: '2026-12-20T09:00:00.000Z', same: false }, '2026-12-20T10:00:00.000Z')).toBe(true);
    expect(incomingWins({ updatedAt: '2026-12-20T11:00:00.000Z', same: false }, '2026-12-20T10:00:00.000Z')).toBe(false);
  });

  it("settles a tie on the server's copy, and skips a copy that is the same", () => {
    expect(incomingWins({ updatedAt: '2026-12-20T10:00:00.000Z', same: false }, '2026-12-20T10:00:00.000Z')).toBe(true);
    expect(incomingWins({ updatedAt: '2026-12-20T10:00:00.000Z', same: true }, '2026-12-20T10:00:00.000Z')).toBe(false);
  });

  it('chunks lists', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([], 3)).toEqual([]);
  });
});

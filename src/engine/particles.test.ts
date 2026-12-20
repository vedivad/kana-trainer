import { describe, expect, it } from 'vitest';
import { PARTICLES } from './config.ts';
import { CONTRAST, JOB_INFO, type Job, PARTICLE_LEVELS, type Particle, gradePick, levelParticles, levelSentences, newJobs, pickParticleRound, sentenceKeys, slotsOf, solved } from './particles.ts';
import { mulberry32 } from './rng.ts';

const all = PARTICLE_LEVELS.flatMap((l) => levelSentences(l));
const find = (id: string) => all.find((s) => s.id === id)!;

describe('the sentences', () => {
  it('are hiragana, have a gap and a meaning, and are unique within a level', () => {
    for (const level of PARTICLE_LEVELS) {
      const sentences = levelSentences(level);
      expect(sentences.length, level).toBeGreaterThan(30);
      expect(new Set(sentences.map((s) => s.id)).size, level).toBe(sentences.length);
      for (const s of sentences) {
        expect(s.id, s.id).toMatch(/^[ぁ-ゖ ]+$/);
        expect(s.id).toBe(solved(s.tokens));
        expect(slotsOf(s).length, s.id).toBeGreaterThan(0);
        expect(s.meaning, s.id).toMatch(/^[A-Z].*\.$/);
        // The last word is the verb or です: never a gap after it.
        expect(s.tokens[s.tokens.length - 1]!.slot, s.id).toBeUndefined();
      }
    }
  });

  it('only ask for particles the level offers', () => {
    for (const level of PARTICLE_LEVELS) {
      const offered = levelParticles(level);
      for (const s of levelSentences(level)) for (const slot of slotsOf(s)) expect(offered, `${level}: ${s.id}`).toContain(slot.answers[0]);
    }
    expect(levelParticles('desu')).toEqual(['は', 'の', 'も']);
    expect(levelParticles('going')).toEqual(['は', 'の', 'も', 'を', 'で', 'に', 'へ', '']);
    expect(levelParticles('all')).toEqual(['は', 'の', 'も', 'を', 'で', 'に', 'へ', 'が', 'と', '']);
  });

  it('show each job’s own particle, and use every job', () => {
    const used = new Set<Job>();
    for (const s of all) {
      for (const slot of slotsOf(s)) {
        used.add(slot.job);
        expect(slot.answers[0], s.id).toBe(JOB_INFO[slot.job].particle);
      }
    }
    expect(used).toEqual(new Set(Object.keys(JOB_INFO)));
    for (const p of levelParticles('all')) expect(CONTRAST[p].example).toBeTruthy();
  });

  it('follow the course’s examples', () => {
    expect(find('うちで おんがくを ききます').meaning).toBe('I listen to music at home.');
    expect(slotsOf(find('うちに かえります'))[0]).toMatchObject({ job: 'ni:destination', answers: ['に', 'へ'] });
    expect(slotsOf(find('しちじに おきます'))[0]!.job).toBe('ni:time');
    expect(slotsOf(find('あした がっこうに いきます')).map((s) => s.answers[0])).toEqual(['', 'に']);
    expect(slotsOf(find('えきで でんしゃに のります')).map((s) => s.job)).toEqual(['de:place', 'ni:verb']);
    expect(slotsOf(find('つくえの うえに ほんが あります')).map((s) => s.job)).toEqual(['ni:exists', 'ga:exists']);
    expect(slotsOf(find('わたしは すしが すきです')).map((s) => s.job)).toEqual(['wa:topic', 'ga:liked']);
    expect(find('こうえんに いぬが います').meaning).toBe('There is a dog in the park.');
    expect(find('えきの まえに ともだちが います').meaning).toBe('My friend is in front of the station.');
  });

  it('pair the same place as somewhere to go and somewhere to do something at the に or で level', () => {
    const ids = new Set(levelSentences('niDe').map((s) => s.id));
    expect(ids.has('がっこうに いきます') && ids.has('がっこうで にほんごを べんきょうします')).toBe(true);
    expect(ids.has('としょかんに いきます') && ids.has('としょかんで ほんを よみます')).toBe(true);
  });
});

describe('rounds', () => {
  it('have no repeats, and mix in the levels before', () => {
    for (const level of PARTICLE_LEVELS) {
      const own = new Set(levelSentences(level).map((s) => s.id));
      let fromOwn = 0;
      let total = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const round = pickParticleRound({ level, attempts: [], rng: mulberry32(seed) });
        expect(round, level).toHaveLength(PARTICLES.roundSize);
        expect(new Set(round.map((s) => s.id)).size).toBe(round.length);
        const offered = levelParticles(level);
        for (const s of round) for (const slot of slotsOf(s)) expect(offered).toContain(slot.answers[0]);
        fromOwn += round.filter((s) => own.has(s.id)).length;
        total += round.length;
      }
      const share = fromOwn / total;
      const [low, high] = level === 'desu' ? [1, 1] : level === 'all' ? [0.35, 0.65] : [0.65, 0.95];
      expect(share, level).toBeGreaterThanOrEqual(low);
      expect(share, level).toBeLessThanOrEqual(high);
    }
  });

  it('ask every job a level brings in a few times, in every round', () => {
    expect(PARTICLE_LEVELS.map((level) => newJobs(level).sort())).toEqual([
      ['mo:also', 'no:of', 'wa:topic'],
      ['de:place', 'o:object'],
      ['ni:destination', 'ni:time', 'none:time'],
      ['ni:verb'],
      ['ga:exists', 'ga:liked', 'ni:exists'],
      ['to:and', 'to:with'],
    ]);
    for (const level of PARTICLE_LEVELS) {
      for (let seed = 1; seed <= 200; seed++) {
        const round = pickParticleRound({ level, attempts: [], rng: mulberry32(seed) });
        for (const job of newJobs(level)) {
          expect(round.filter((s) => sentenceKeys(s).includes(job)).length, `${level} ${job}`).toBeGreaterThanOrEqual(PARTICLES.minPerNewJob);
        }
      }
    }
  });

  it('ask a job missed lately more often', () => {
    const count = (attempts: { keys: string[]; missed: string[]; at: string }[]) => {
      let n = 0;
      for (let seed = 1; seed <= 80; seed++) n += pickParticleRound({ level: 'niDe', attempts, rng: mulberry32(seed) }).filter((s) => sentenceKeys(s).includes('mo:also')).length;
      return n;
    };
    // A job the level doesn't bring in (those are asked a few times anyway).
    const missed = [{ keys: ['mo:also'], missed: ['mo:also'], at: '2026-01-01T00:00:00.000Z' }];
    expect(count(missed)).toBeGreaterThan(count([]) * 1.5);
  });
});

describe('grading', () => {
  const pick = (id: string, index: number, particle: Particle | null) => gradePick(slotsOf(find(id))[index]!, particle);

  it('takes the particle of the gap, and へ for に where one goes', () => {
    expect(pick('うちで おんがくを ききます', 0, 'で')).toEqual({ picked: 'で', correct: true, other: false });
    expect(pick('うちで おんがくを ききます', 0, 'に').correct).toBe(false);
    expect(pick('がっこうに いきます', 0, 'へ')).toEqual({ picked: 'へ', correct: true, other: true });
    // へ is only a direction: not a time, not where something is.
    expect(pick('しちじに おきます', 0, 'へ').correct).toBe(false);
    expect(pick('へやに つくえが あります', 0, 'へ').correct).toBe(false);
    expect(pick('へやに つくえが あります', 0, 'で').correct).toBe(false);
  });

  it('takes “no particle” only where there is none, and nothing for a gap given up on', () => {
    expect(pick('あした がっこうに いきます', 0, '').correct).toBe(true);
    expect(pick('あした がっこうに いきます', 0, 'に').correct).toBe(false);
    expect(pick('にちようびに がっこうに いきます', 0, '').correct).toBe(false);
    expect(pick('すしを たべます', 0, null)).toEqual({ picked: null, correct: false, other: false });
  });
});

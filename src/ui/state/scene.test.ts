import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../engine/rng.ts';
import { gapsOf } from '../../engine/story.ts';
import { SceneController } from './SceneController.ts';

/** Plays a scene to its end; `slip` picks a wrong option first at every turn. */
function play(seed: number, slip: boolean): SceneController {
  const c = new SceneController('restaurant', mulberry32(seed));
  for (let guard = 0; guard < 200; guard++) {
    const { status, beat, filled } = c.getView();
    if (status === 'done' || !beat) break;
    if (beat.kind === 'line') c.advance();
    else if (beat.kind === 'hear') {
      if (slip) expect(c.choose(beat.options.find((o) => o !== beat.answer)!)).toBe('wrong');
      expect(c.choose(beat.answer)).toBe('complete');
    } else {
      const gaps = gapsOf(beat);
      const gap = gaps[filled.length]!;
      if (slip) expect(c.pick(gap.options.find((o) => o.kana !== gap.answer)!)).toBe('wrong');
      expect(c.pick(gap.options.find((o) => o.kana === gap.answer)!)).toBe(filled.length + 1 === gaps.length ? 'complete' : 'right');
    }
  }
  return c;
}

describe('SceneController', () => {
  it('plays every visit to its end, with every line in the transcript', () => {
    for (let seed = 0; seed < 40; seed++) {
      const view = play(seed, false).getView();
      expect(view.status).toBe('done');
      expect(view.transcript).toHaveLength(view.total);
      expect(view.clean).toBe(view.turns);
      expect(view.turns).toBeGreaterThanOrEqual(7);
    }
  });

  it('counts a turn with a wrong pick as not clean, and keeps asking until it is right', () => {
    const view = play(3, true).getView();
    expect(view.status).toBe('done');
    expect(view.clean).toBe(0);
    expect(view.transcript).toHaveLength(view.total);
  });

  it('waits for the other person before the learner can answer, and ignores a wrong pick made twice', () => {
    const c = new SceneController('restaurant', mulberry32(1));
    expect(c.getView().status).toBe('speaking');
    expect(c.pick({ kana: 'ふたりです。', meaning: '' })).toBeNull();
    c.advance();
    const { beat } = c.getView();
    if (beat?.kind !== 'reply') throw new Error('expected a reply');
    const gap = gapsOf(beat)[0]!;
    const wrong = gap.options.find((o) => o.kana !== gap.answer)!;
    expect(c.pick(wrong)).toBe('wrong');
    expect(c.pick(wrong)).toBeNull();
    expect(c.getView().wrong).toEqual([wrong]);
  });
});

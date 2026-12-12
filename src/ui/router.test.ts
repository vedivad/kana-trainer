import { describe, expect, it } from 'vitest';
import { parseHash } from './router.ts';

describe('routes of the grammar course', () => {
  it('lead to a point, and to a round of its drill', () => {
    expect(parseHash('#/grammar/masu-ru')).toEqual({ name: 'grammar', pointId: 'masu-ru', practice: false });
    expect(parseHash('#/grammar/o-de/practice')).toEqual({ name: 'grammar', pointId: 'o-de', practice: true });
  });

  it('fall back to Home for anything else under it', () => {
    expect(parseHash('#/grammar')).toEqual({ name: 'home' });
    expect(parseHash('#/grammar/o-de/else')).toEqual({ name: 'home' });
  });
});

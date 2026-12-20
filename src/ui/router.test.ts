import { describe, expect, it } from 'vitest';
import { parseHash } from './router.ts';

describe('routes of the grammar course', () => {
  it('lead to a point, and to a round of its drill', () => {
    expect(parseHash('#/grammar/masu-ru')).toEqual({ name: 'grammar', pointId: 'masu-ru', practice: false });
    expect(parseHash('#/grammar/o-de/practice')).toEqual({ name: 'grammar', pointId: 'o-de', practice: true });
  });

  it('lead straight into a lesson from the tab', () => {
    expect(parseHash('#/grammar/go-ni-de/learn')).toEqual({ name: 'grammar', pointId: 'go-ni-de', practice: false, learn: true });
  });

  it('have the tab at #/grammar, where the Language tab and the numbers page lead too', () => {
    for (const hash of ['#/grammar', '#/language', '#/numbers']) expect(parseHash(hash)).toEqual({ name: 'grammarTab' });
  });

  it('have the tab’s practice and reference, which are no points', () => {
    expect(parseHash('#/grammar/practice')).toEqual({ name: 'grammarPractice' });
    expect(parseHash('#/grammar/reference')).toEqual({ name: 'grammarReference' });
  });

  it('fall back to Home for anything else under it', () => {
    expect(parseHash('#/grammar/o-de/else')).toEqual({ name: 'home' });
  });
});

describe('the chart', () => {
  it('is at #/characters, with a page per character', () => {
    expect(parseHash('#/characters')).toEqual({ name: 'chart' });
    expect(parseHash('#/characters/h-ka')).toEqual({ name: 'character', kanaId: 'h-ka' });
  });

  it('took over from the Stats tab, whose old link leads Home', () => {
    expect(parseHash('#/stats')).toEqual({ name: 'home' });
  });
});

import { describe, expect, it } from 'vitest';
import { KANA, KANA_BY_CHAR, getKana } from '../data/kana.ts';
import { SETS, SETS_BY_ID } from '../data/sets.ts';
import type { CardState, ConfusionRecord, Script } from '../types.ts';
import {
  type DistractorContext,
  buildOptions,
  candidatePool,
  closeWeight,
  confusionPairKey,
  personalConfusionWeights,
  pickDistractors,
  promptNamesScript,
} from './distractors.ts';
import type { McMode } from './rating.ts';
import { mulberry32 } from './rng.ts';
import { NOW, daysFrom } from './testing.ts';

const MODES: McMode[] = ['recognition', 'recall', 'listening'];
const STATES: CardState[] = ['New', 'Learning', 'Review', 'Relearning'];
const k = (char: string) => KANA_BY_CHAR.get(char)!;
const kanaInSets = (...setIds: string[]) => setIds.flatMap((s) => SETS_BY_ID.get(s)!.kanaIds);

function ctx(
  introduced: readonly string[],
  { scripts = ['hiragana'], confusions = [] }: { scripts?: Script[]; confusions?: ConfusionRecord[] } = {},
): DistractorContext {
  return {
    introducedKanaIds: new Set(introduced),
    activeScripts: new Set(scripts),
    confusionWeights: personalConfusionWeights(confusions, NOW),
  };
}

function confusion(target: string, chosen: string, daysAgo = 0): ConfusionRecord {
  const at = daysFrom(NOW, -daysAgo).toISOString();
  return { id: `${target}-${chosen}-${daysAgo}`, targetKanaId: target, chosenKanaId: chosen, mode: 'recognition', at, updatedAt: at };
}

describe('buildOptions invariants (randomized)', () => {
  it('holds every §6.1 rule over many seeded runs', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const rng = mulberry32(seed);
      const bothScripts = rng() < 0.5;
      const sets = SETS.filter((s) => (bothScripts || s.script === 'hiragana') && rng() < 0.4);
      const introduced = sets.flatMap((s) => s.kanaIds).filter(() => rng() < 0.8);
      if (introduced.length === 0) continue;
      const target = getKana(introduced[Math.floor(rng() * introduced.length)]!);
      const mode = MODES[Math.floor(rng() * 3)]!;
      const state = STATES[Math.floor(rng() * 4)]!;
      const context = ctx(introduced, { scripts: bothScripts ? ['hiragana', 'katakana'] : [target.script] });
      const options = buildOptions({ kana: target, state }, mode, context, rng);
      const msg = `seed ${seed}`;

      expect(options.filter((o) => o.correct).map((o) => o.kanaId), msg).toEqual([target.id]);
      expect(options.length, msg).toBe(Math.min(4, candidatePool(target, mode, context).length + 1));
      expect(new Set(options.map((o) => o.label)).size, msg).toBe(options.length);
      for (const o of options) {
        const kana = getKana(o.kanaId);
        expect(context.introducedKanaIds.has(o.kanaId), msg).toBe(true);
        if (!o.correct) {
          expect(kana.script === target.script && kana.romaji === target.romaji, msg).toBe(false);
        }
        if (mode === 'recognition' || !bothScripts) expect(kana.script, msg).toBe(target.script);
      }
    }
  });

  it('is deterministic for a fixed seed', () => {
    const context = ctx(kanaInSets('h-a-row', 'h-ka-row', 'h-sa-row'));
    const run = () => buildOptions({ kana: k('か'), state: 'Review' }, 'recall', context, mulberry32(5));
    expect(run()).toEqual(run());
  });
});

describe('candidate pool', () => {
  it('never includes un-introduced characters', () => {
    const pool = candidatePool(k('か'), 'recognition', ctx(['h-ka', 'h-ki', 'h-a']));
    expect(pool.map((x) => x.char).sort()).toEqual(['あ', 'き'].sort());
  });

  it('excludes the target and its homophones', () => {
    const introduced = kanaInSets('h-a-row', 'h-sa-row', 'h-wa-row', 'h-za-row', 'h-da-row');
    for (const mode of MODES) {
      const ji = candidatePool(k('じ'), mode, ctx(introduced)).map((x) => x.char);
      expect(ji).not.toContain('じ');
      expect(ji).not.toContain('ぢ');
      const o = candidatePool(k('お'), mode, ctx(introduced)).map((x) => x.char);
      expect(o).not.toContain('を');
      const dzu = candidatePool(k('づ'), mode, ctx(introduced)).map((x) => x.char);
      expect(dzu).not.toContain('ず');
    }
  });

  it('keeps option labels unique (ず and づ both read "zu")', () => {
    const introduced = kanaInSets('h-sa-row', 'h-za-row', 'h-da-row');
    const labels = candidatePool(k('す'), 'recognition', ctx(introduced)).map((x) => x.romaji);
    expect(labels.filter((l) => l === 'zu')).toHaveLength(1);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('adds cross-script look-alikes only in recall/listening with both scripts active', () => {
    const introduced = [...kanaInSets('h-ka-row', 'k-ka-row'), 'h-a', 'h-i'];
    const both = ctx(introduced, { scripts: ['hiragana', 'katakana'] });
    const chars = (mode: McMode, c: DistractorContext) => candidatePool(k('か'), mode, c).map((x) => x.char);

    expect(chars('recognition', both)).not.toContain('カ');
    expect(chars('recall', both)).toContain('カ');
    expect(chars('listening', both)).toContain('カ');
    expect(chars('recall', ctx(introduced))).not.toContain('カ');
    // Only look-alikes cross over; other katakana never do.
    for (const mode of MODES) expect(chars(mode, both)).not.toContain('ク');
  });

  it('never offers the identical twin from the other script (へ ヘ, べ ベ, ぺ ペ)', () => {
    const introduced = kanaInSets('h-ha-row', 'k-ha-row', 'h-ba-row', 'k-ba-row', 'h-pa-row', 'k-pa-row');
    const both = ctx(introduced, { scripts: ['hiragana', 'katakana'] });
    for (const [h, kk] of [['へ', 'ヘ'], ['べ', 'ベ'], ['ぺ', 'ペ']] as const) {
      for (const mode of MODES) {
        expect(candidatePool(k(h), mode, both).map((x) => x.char)).not.toContain(kk);
        expect(candidatePool(k(kk), mode, both).map((x) => x.char)).not.toContain(h);
      }
    }
  });

  it('names the target script in recall/listening prompts only when both scripts are active', () => {
    const one = ctx([]);
    const both = ctx([], { scripts: ['hiragana', 'katakana'] });
    expect(promptNamesScript('recall', both)).toBe(true);
    expect(promptNamesScript('listening', both)).toBe(true);
    expect(promptNamesScript('recognition', both)).toBe(false);
    expect(promptNamesScript('recall', one)).toBe(false);
  });
});

describe('close weights', () => {
  const c = ctx([]);

  it('uses the mode-specific relation pools', () => {
    expect(closeWeight(k('あ'), k('お'), 'recognition', c)).toBe(3); // visual tier 1
    expect(closeWeight(k('あ'), k('お'), 'recall', c)).toBe(3);
    expect(closeWeight(k('あ'), k('お'), 'listening', c)).toBe(1.5); // visual tier 1 at half weight
    expect(closeWeight(k('め'), k('の'), 'recognition', c)).toBe(2); // visual tier 2
    expect(closeWeight(k('め'), k('の'), 'listening', c)).toBe(0); // no visual tier 2 in listening
    expect(closeWeight(k('し'), k('ち'), 'recognition', c)).toBe(0); // no sound in recognition
    expect(closeWeight(k('し'), k('ち'), 'recall', c)).toBe(2);
    expect(closeWeight(k('か'), k('が'), 'listening', c)).toBe(2); // dakuten
    expect(closeWeight(k('へ'), k('ヘ'), 'recall', c)).toBe(3); // cross-script
    expect(closeWeight(k('へ'), k('ヘ'), 'listening', c)).toBe(0);
    expect(closeWeight(k('あ'), k('か'), 'recall', c)).toBe(0);
  });

  it('adds personal confusions on top', () => {
    const withConfusion = ctx([], { confusions: [confusion('h-a', 'h-ka'), confusion('h-ka', 'h-a')] });
    expect(closeWeight(k('あ'), k('か'), 'recall', withConfusion)).toBe(2);
    expect(closeWeight(k('あ'), k('お'), 'recall', withConfusion)).toBe(3);
  });

  it('weights personal confusions +1 each, halving every 30 days, capped at 5', () => {
    const key = confusionPairKey('h-a', 'h-o');
    expect(key).toBe(confusionPairKey('h-o', 'h-a'));
    expect(personalConfusionWeights([confusion('h-a', 'h-o', 30)], NOW).get(key)).toBeCloseTo(0.5);
    expect(personalConfusionWeights([confusion('h-a', 'h-o', 60)], NOW).get(key)).toBeCloseTo(0.25);
    const many = Array.from({ length: 10 }, (_, i) => confusion(i % 2 ? 'h-a' : 'h-o', i % 2 ? 'h-o' : 'h-a'));
    expect(personalConfusionWeights(many, NOW).get(key)).toBe(5);
  });
});

describe('slot selection', () => {
  const introduced = kanaInSets('h-a-row', 'h-ka-row', 'h-na-row', 'h-ra-row', 'h-wa-row');

  it('uses 2 close slots in Review, 1 otherwise', () => {
    // ね has three close candidates here: れ わ (tier 1), ぬ (tier 2).
    for (let seed = 1; seed <= 50; seed++) {
      for (const state of STATES) {
        const picks = pickDistractors({ kana: k('ね'), state }, 'recognition', ctx(introduced), mulberry32(seed));
        expect(picks.close).toHaveLength(state === 'Review' ? 2 : 1);
        for (const p of picks.close) expect(['れ', 'わ', 'ぬ']).toContain(p.char);
      }
    }
  });

  it('fills a close slot only from the close pool', () => {
    // あ has one close candidate (お) in recognition.
    const picks = pickDistractors({ kana: k('あ'), state: 'Review' }, 'recognition', ctx(introduced), mulberry32(1));
    expect(picks.close.map((p) => p.char)).toEqual(['お']);
    expect(picks.close.length + picks.sameSet.length + picks.fill.length).toBe(3);
  });

  it('adds one same-set candidate when available', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const picks = pickDistractors({ kana: k('か'), state: 'New' }, 'recognition', ctx(introduced), mulberry32(seed));
      expect(picks.sameSet).toHaveLength(1);
      expect(picks.sameSet[0]!.setId).toBe('h-ka-row');
    }
  });

  it('personal confusions raise selection frequency (statistical)', () => {
    // て has no static relation to あ; log confusions between them in both directions.
    const pool = kanaInSets('h-a-row', 'h-ka-row', 'h-sa-row', 'h-ta-row');
    const confusions = [confusion('h-a', 'h-te'), confusion('h-te', 'h-a'), confusion('h-a', 'h-te')];
    const frequency = (c: DistractorContext) => {
      let hits = 0;
      for (let seed = 1; seed <= 3000; seed++) {
        const options = buildOptions({ kana: k('あ'), state: 'New' }, 'recognition', c, mulberry32(seed));
        if (options.some((o) => o.kanaId === 'h-te')) hits++;
      }
      return hits / 3000;
    };
    const base = frequency(ctx(pool));
    const boosted = frequency(ctx(pool, { confusions }));
    // Baseline: uniform fill only (~1/18). With weight 3 vs お's 3, て takes the close slot ~half the time.
    expect(base).toBeGreaterThan(0.03);
    expect(base).toBeLessThan(0.15);
    expect(boosted).toBeGreaterThan(0.4);
  });
});

describe('small pools', () => {
  it('reduces the option count when few candidates exist', () => {
    const opts = (introduced: string[], n = 4) =>
      buildOptions({ kana: k('あ'), state: 'Review' }, 'recognition', ctx(introduced), mulberry32(1), n);
    expect(opts(['h-a'])).toEqual([{ kanaId: 'h-a', label: 'a', correct: true }]);
    expect(opts(['h-a', 'h-i'])).toHaveLength(2);
    expect(opts(['h-a', 'h-i', 'h-u'])).toHaveLength(3);
    expect(opts(kanaInSets('h-a-row'))).toHaveLength(4);
    expect(opts(kanaInSets('h-a-row'), 6)).toHaveLength(5);
  });

  it('counts only non-homophone candidates', () => {
    // じ's only other introduced kana is its homophone ぢ.
    const options = buildOptions({ kana: k('じ'), state: 'New' }, 'recall', ctx(['h-ji', 'h-dji']), mulberry32(1));
    expect(options.map((o) => o.label)).toEqual(['じ']);
  });
});

describe('content coverage', () => {
  it('can build options for every kana in every MC mode with all content introduced', () => {
    const all = ctx(
      KANA.map((x) => x.id),
      { scripts: ['hiragana', 'katakana'] },
    );
    for (const kana of KANA) {
      for (const mode of MODES) {
        const options = buildOptions({ kana, state: 'Review' }, mode, all, mulberry32(1));
        expect(options, `${kana.id} ${mode}`).toHaveLength(4);
      }
    }
  });
});

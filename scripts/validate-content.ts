// Validates the word list (CLAUDE.md §3.4) and prints how many words each set unlocks.
//
//   npm run validate:content
//
// The same checks run in Vitest (src/data/words.test.ts); this gives readable
// output while editing src/data/words.json.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setsForScript } from '../src/data/sets.ts';
import { isWordEligible, validateWords } from '../src/engine/words.ts';
import type { Word } from '../src/types.ts';
import { ROOT } from './audio/render.ts';

const words: Word[] = JSON.parse(readFileSync(join(ROOT, 'src/data/words.json'), 'utf8'));
const errors = validateWords(words);

for (const script of ['hiragana', 'katakana'] as const) {
  const total = words.filter((w) => w.script === script).length;
  const sets = setsForScript(script);
  const steps = sets.map((s, i) => {
    const learned = new Set(sets.slice(0, i + 1).flatMap((x) => x.kanaIds));
    return `${s.name} ${words.filter((w) => w.script === script && isWordEligible(w, learned)).length}`;
  });
  console.log(`${script}: ${total} words. Eligible after each set: ${steps.join(', ')}`);
}

if (errors.length > 0) {
  console.error(`\n${errors.length} problem(s):\n${errors.map((e) => `  - ${e}`).join('\n')}`);
  process.exit(1);
}
console.log('\nNo problems found.');

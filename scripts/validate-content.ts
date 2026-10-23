// Validates the word and sentence lists (CLAUDE.md §3.4, Phase 10) and prints
// how many of each every set unlocks.
//
//   npm run validate:content
//
// The same checks run in Vitest (src/data/words.test.ts, sentences.test.ts);
// this gives readable output while editing the JSON files.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setsForScript } from '../src/data/sets.ts';
import { isSentenceEligible, validateSentences } from '../src/engine/sentences.ts';
import { isWordEligible, validateWords } from '../src/engine/words.ts';
import type { Sentence, Word } from '../src/types.ts';
import { ROOT } from './audio/render.ts';

const words: Word[] = JSON.parse(readFileSync(join(ROOT, 'src/data/words.json'), 'utf8'));
const sentences: Sentence[] = JSON.parse(readFileSync(join(ROOT, 'src/data/sentences.json'), 'utf8'));
const errors = [...validateWords(words), ...validateSentences(sentences)];

for (const script of ['hiragana', 'katakana'] as const) {
  const total = words.filter((w) => w.script === script).length;
  const sets = setsForScript(script);
  const steps = sets.map((s, i) => {
    const learned = new Set(sets.slice(0, i + 1).flatMap((x) => x.kanaIds));
    return `${s.name} ${words.filter((w) => w.script === script && isWordEligible(w, learned)).length}`;
  });
  console.log(`${script}: ${total} words. Eligible after each set: ${steps.join(', ')}`);

  const ofScript = sentences.filter((x) => x.script === script);
  if (ofScript.length === 0) continue;
  // Katakana-mode sentences mix in hiragana, which is taught first.
  const hiragana = script === 'katakana' ? setsForScript('hiragana').flatMap((x) => x.kanaIds) : [];
  const sentenceSteps = sets.map((s, i) => {
    const learned = new Set([...hiragana, ...sets.slice(0, i + 1).flatMap((x) => x.kanaIds)]);
    return `${s.name} ${ofScript.filter((x) => isSentenceEligible(x, learned)).length}`;
  });
  console.log(`${script}: ${ofScript.length} sentences. Readable after each set: ${sentenceSteps.join(', ')}`);
}

if (errors.length > 0) {
  console.error(`\n${errors.length} problem(s):\n${errors.map((e) => `  - ${e}`).join('\n')}`);
  process.exit(1);
}
console.log('\nNo problems found.');

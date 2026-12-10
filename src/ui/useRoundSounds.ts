import { useEffect } from 'react';
import { sfx } from './sfx.ts';

/**
 * A round's sound effects, as in tests and practice: right or wrong as the
 * answer shows (alongside the clip, if one plays), and a chime when the round
 * is done. `answer` is the shown answer's feedback, null while a question is open.
 */
export function useRoundSounds(answer: { correct: boolean } | null, done: boolean, effects: boolean): void {
  useEffect(() => {
    if (answer && effects) sfx.play(answer.correct ? 'right' : 'wrong');
  }, [answer, effects]);
  useEffect(() => {
    if (done && effects) sfx.play('complete');
  }, [done, effects]);
}

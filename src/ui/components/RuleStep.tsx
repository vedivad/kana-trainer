import { playClip } from '../audio.ts';
import type { AudioPrefs, Step } from '../state/sessionTypes.ts';
import { Button, KeyHint } from './Button.tsx';

type Rule = Extract<Step, { kind: 'rule' }>;

const MARK = {
  dakuten: 'Two small strokes turn',
  handakuten: 'A small circle turns',
} as const;

/**
 * A voiced row taught as one rule (CLAUDE.md §5.5): the characters are known
 * shapes with a mark, so the row is shown next to the row it is made from,
 * with the exceptions (じ, ぢ, づ) pointed out.
 */
export function RuleStep({ step, audio, onContinue }: { step: Rule; audio: AudioPrefs; onContinue: () => void }) {
  const { rule, setName, script } = step;
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
        <div>
          <p className="text-sm font-medium uppercase tracking-wider text-accent-700 dark:text-accent-400">
            New · {script} · {setName}
          </p>
          <p className="mt-2 text-balance text-xl font-semibold">
            {MARK[rule.mark]} {rule.from} into {rule.to}
          </p>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            You know these shapes already; only the mark is new.{audio.enabled && ' Tap a row to hear it.'}
          </p>
        </div>
        <ul className="flex w-full max-w-sm flex-col gap-2">
          {rule.pairs.map(({ base, voiced, irregular, sameSoundAs }) => (
            <li key={voiced.id}>
              <button
                type="button"
                disabled={!audio.enabled}
                onClick={() => playClip(voiced.id)}
                aria-label={`${base.char} ${base.romaji} becomes ${voiced.char} ${voiced.romaji}${audio.enabled ? ', play sound' : ''}`}
                className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-2xl bg-white px-4 py-2 ring-1 ring-stone-200 enabled:hover:ring-accent-400 disabled:cursor-default dark:bg-stone-800 dark:ring-stone-700"
              >
                <span className="flex items-baseline justify-end gap-2 text-stone-500 dark:text-stone-400">
                  <span className="text-base">{base.romaji}</span>
                  <span className="font-kana text-4xl leading-tight" lang="ja">
                    {base.char}
                  </span>
                </span>
                <span aria-hidden="true" className="text-stone-400">
                  →
                </span>
                <span className="flex items-baseline gap-2 text-left">
                  <span className="font-kana text-4xl leading-tight text-accent-700 dark:text-accent-400" lang="ja">
                    {voiced.char}
                  </span>
                  <span className="text-lg font-semibold">{voiced.romaji}</span>
                  {(irregular || sameSoundAs) && (
                    <span className="whitespace-nowrap rounded-full bg-amber-100 px-2 text-xs text-amber-900 dark:bg-amber-900/40 dark:text-amber-100">
                      {sameSoundAs ? (
                        <>
                          like{' '}
                          <span className="font-kana" lang="ja">
                            {sameSoundAs.char}
                          </span>
                        </>
                      ) : (
                        `not ${rule.to}${base.romaji.at(-1)}`
                      )}
                    </span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <Button onClick={onContinue} className="mt-4 w-full" autoFocus>
        Got it <KeyHint>Enter</KeyHint>
      </Button>
    </div>
  );
}

import type { Kana } from '../../types.ts';
import { Button, KeyHint } from './Button.tsx';

export function IntroStep({ kana, setName, onContinue }: { kana: Kana; setName: string; onContinue: () => void }) {
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <p className="text-sm font-medium uppercase tracking-wider text-rose-700 dark:text-rose-400">
          New · {kana.script} · {setName}
        </p>
        <p className="font-kana text-[9rem] leading-none sm:text-[11rem]" lang="ja">
          {kana.char}
        </p>
        <p className="text-4xl font-semibold tracking-wide">{kana.romaji}</p>
      </div>
      <Button onClick={onContinue} className="w-full" autoFocus>
        Got it <KeyHint>Enter</KeyHint>
      </Button>
    </div>
  );
}

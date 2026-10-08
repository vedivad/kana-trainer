import { getKana } from '../../data/kana.ts';
import type { SessionSummary as Summary } from '../state/ReviewSessionController.ts';
import { Button, KeyHint } from './Button.tsx';

export function SessionSummary({ summary, onDone }: { summary: Summary; onDone: () => void }) {
  const { reviewed, correct, introducedKanaIds } = summary;
  if (reviewed === 0 && introducedKanaIds.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
        <p className="text-2xl font-semibold">Nothing to review right now</p>
        <p className="text-stone-500 dark:text-stone-400">Come back later, or pick a new set on the home screen.</p>
        <Button onClick={onDone} autoFocus>
          Back to home <KeyHint>Enter</KeyHint>
        </Button>
      </div>
    );
  }
  const accuracy = reviewed > 0 ? Math.round((correct / reviewed) * 100) : 0;
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center gap-8 text-center">
        <p className="text-3xl font-semibold">Session complete</p>
        <dl className="grid w-full grid-cols-2 gap-3">
          <Stat label="Reviews" value={String(reviewed)} />
          <Stat label="Accuracy" value={`${accuracy}%`} />
        </dl>
        {introducedKanaIds.length > 0 && (
          <div>
            <p className="mb-2 text-sm text-stone-500 dark:text-stone-400">New characters</p>
            <p className="font-kana text-4xl tracking-wide" lang="ja">
              {introducedKanaIds.map((id) => getKana(id).char).join(' ')}
            </p>
          </div>
        )}
      </div>
      <Button onClick={onDone} className="w-full" autoFocus>
        Back to home <KeyHint>Enter</KeyHint>
      </Button>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700">
      <dt className="text-sm text-stone-500 dark:text-stone-400">{label}</dt>
      <dd className="text-3xl font-semibold">{value}</dd>
    </div>
  );
}

import { getKana } from '../../data/kana.ts';
import type { SessionKind, SessionSummary as Summary } from '../state/sessionTypes.ts';
import { Button, KeyHint } from './Button.tsx';

const EMPTY: Record<SessionKind, string> = {
  test: 'No test due right now',
  learn: 'Nothing new to learn',
  practice: 'Nothing to practice yet',
};

const DONE: Record<SessionKind, string> = {
  test: 'Test complete',
  learn: 'Set learned',
  practice: 'Practice complete',
};

const NOTE: Record<SessionKind, string> = {
  test: 'Your schedule is updated. Characters you missed come back sooner.',
  learn: 'A short test of this set will be due in about 10 minutes.',
  practice: "Practice doesn't change your schedule. Practice again any time.",
};

export function SessionSummary({
  kind,
  title,
  summary,
  onDone,
}: {
  kind: SessionKind;
  title: string;
  summary: Summary;
  onDone: () => void;
}) {
  const { reviewed, correct, introducedKanaIds, knownKanaIds } = summary;
  const known = new Set(knownKanaIds);
  const taught = introducedKanaIds.filter((id) => !known.has(id));
  if (reviewed === 0 && introducedKanaIds.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
        <p className="text-2xl font-semibold">{EMPTY[kind]}</p>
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
        <div className="flex flex-col gap-2">
          <p className="text-3xl font-semibold">{DONE[kind]}</p>
          {kind === 'learn' && <p className="text-stone-500 dark:text-stone-400">{title.replace(/^Learn · /, '')}</p>}
        </div>
        <dl className="grid w-full grid-cols-2 gap-3">
          <Stat label="Questions" value={String(reviewed)} />
          <Stat label="Accuracy" value={`${accuracy}%`} />
        </dl>
        {taught.length > 0 && (
          <div>
            <p className="mb-2 text-sm text-stone-500 dark:text-stone-400">New characters</p>
            <p className="font-kana text-4xl tracking-wide" lang="ja">
              {taught.map((id) => getKana(id).char).join(' ')}
            </p>
          </div>
        )}
        {knownKanaIds.length > 0 && (
          <div>
            <p className="mb-2 text-sm text-stone-500 dark:text-stone-400">Already knew</p>
            <p className="font-kana text-2xl tracking-wide text-emerald-700 dark:text-emerald-400" lang="ja">
              {knownKanaIds.map((id) => getKana(id).char).join(' ')}
            </p>
          </div>
        )}
        <p className="text-sm text-stone-500 dark:text-stone-400">{NOTE[kind]}</p>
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

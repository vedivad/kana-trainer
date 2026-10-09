import type { Kana } from '../../types.ts';
import { useClip } from '../audio.ts';
import type { AudioPrefs } from '../state/sessionTypes.ts';
import { Button, KeyHint } from './Button.tsx';
import { SpeakerButton } from './SpeakerButton.tsx';
import { CharacterView } from './CharacterView.tsx';

export function IntroStep({
  kana,
  setName,
  lookAlikes,
  audio,
  onContinue,
}: {
  kana: Kana;
  setName: string;
  lookAlikes: Kana[];
  audio: AudioPrefs;
  onContinue: () => void;
}) {
  const replay = useClip(kana.id, audio.enabled, true);
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <p className="text-sm font-medium uppercase tracking-wider text-accent-700 dark:text-accent-400">
          New · {kana.script} · {setName}
        </p>
        <CharacterView
          kana={kana}
          caption={<p className="text-4xl font-semibold tracking-wide">{kana.romaji}</p>}
          actions={audio.enabled && <SpeakerButton onPlay={replay} label={`Play ${kana.romaji}`} />}
        />
        {lookAlikes.length > 0 && (
          <div className="flex flex-col items-center gap-2">
            <p className="text-xs font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Don’t confuse with
            </p>
            <ul className="flex gap-2">
              {lookAlikes.map((k) => (
                <li
                  key={k.id}
                  className="flex flex-col items-center rounded-xl bg-white px-3 py-1.5 ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700"
                >
                  <span className="font-kana text-3xl" lang="ja">
                    {k.char}
                  </span>
                  <span className="text-xs text-stone-500 dark:text-stone-400">{k.romaji}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <Button onClick={onContinue} className="mt-4 w-full" autoFocus>
        Got it <KeyHint>Enter</KeyHint>
      </Button>
    </div>
  );
}

import { VOICE_CREDIT } from '../audio.ts';
import { TabShell } from '../components/TabShell.tsx';

export function SettingsScreen() {
  return (
    <TabShell tab="settings">
      <section className="flex flex-col gap-2 rounded-3xl bg-white p-5 ring-1 ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700">
        <h2 className="text-lg font-semibold">Settings</h2>
        <p className="text-sm text-stone-500 dark:text-stone-400">
          Coming next: pace and review cap, theme, audio, practice question types, export and import, and resetting
          your progress.
        </p>
      </section>
      <About />
    </TabShell>
  );
}

/** Credits required by the voice's terms and KanjiVG's licence (§7.6). */
function About() {
  return (
    <section className="flex flex-col gap-3 rounded-3xl bg-white p-5 text-sm ring-1 ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700">
      <h2 className="text-lg font-semibold">About</h2>
      <p>
        <span className="font-medium">Voice:</span> {VOICE_CREDIT}, generated with{' '}
        <a href="https://voicevox.hiroshiba.jp/" target="_blank" rel="noreferrer" className="text-accent-700 underline dark:text-accent-400">
          VOICEVOX
        </a>
        .
      </p>
      <p>
        <span className="font-medium">Stroke order:</span> based on{' '}
        <a href="https://kanjivg.tagaini.net/" target="_blank" rel="noreferrer" className="text-accent-700 underline dark:text-accent-400">
          KanjiVG
        </a>{' '}
        by Ulrich Apel, licensed under{' '}
        <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer" className="text-accent-700 underline dark:text-accent-400">
          CC BY-SA 3.0
        </a>
        . The stroke data was resampled for this app and is shared under the same licence.
      </p>
    </section>
  );
}

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { db } from '../../db/instance.ts';
import { type ExportFile, ImportError, exportAll, exportToJson, importAll, parseExport } from '../../db/exportImport.ts';
import { resetProgress, saveSettings } from '../../db/repo.ts';
import type { Settings, Theme } from '../../types.ts';
import { VOICE_CREDIT } from '../audio.ts';
import { Button } from '../components/Button.tsx';
import { Segmented, Stepper, Switch } from '../components/Controls.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { SyncCard } from '../components/SyncCard.tsx';
import { ENABLED_MODES } from '../config.ts';
import { promptInstall, useInstallState } from '../install.ts';
import { navigate } from '../router.ts';
import { useShell } from '../shell.ts';
import { isSyncOn, syncNow, useSyncStatus } from '../sync.ts';
import { type SettingsState, loadSettingsState } from '../state/appState.ts';
import { applyTheme } from '../theme.ts';


const THEMES: { value: Theme; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

/** Settings (§7.6): pace, practice, katakana, appearance, audio, your data, and About. */
export function SettingsScreen({ join }: { join?: string }) {
  const shell = useShell();
  const [state, setState] = useState<SettingsState | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    loadSettingsState(db, new Date(), ENABLED_MODES).then((s) => !cancelled && setState(s), console.error);
    return () => {
      cancelled = true;
    };
  }, [version]);

  if (!state) return <p className="m-auto text-stone-500 dark:text-stone-400">Loading…</p>;
  const { settings } = state;

  /** Saves a change right away. */
  const save = async (patch: Partial<Settings>) => {
    setState({ ...state, settings: { ...settings, ...patch } });
    await saveSettings(db, patch, new Date());
    if (patch.theme) applyTheme(patch.theme);
  };

  return (
    <div className="flex w-full flex-col gap-3 sm:gap-4 lg:max-w-2xl lg:gap-5">
      <Card title="Study">
        <Stepper
          label="New sets per day"
          description="A suggested pace. Learn shows a note once you’re past it; nothing is locked."
          value={settings.newSetsPerDay}
          min={1}
          max={5}
          onChange={(newSetsPerDay) => void save({ newSetsPerDay })}
        />
        <Stepper
          label="Daily review cap"
          description="The most cards a day’s tests will ask."
          value={settings.maxReviewsPerDay}
          min={50}
          max={500}
          step={50}
          onChange={(maxReviewsPerDay) => void save({ maxReviewsPerDay })}
        />
        <Stepper
          label="New words per day"
          description="Vocabulary’s suggested pace, five words to a lesson. A note, not a limit."
          value={settings.newWordsPerDay}
          min={5}
          max={30}
          step={5}
          onChange={(newWordsPerDay) => void save({ newWordsPerDay })}
        />
        <div className="flex items-center justify-between gap-4 py-1">
          <div className="flex flex-col">
            <span className="font-medium">Kana I already know</span>
            <span className="text-sm text-stone-500 dark:text-stone-400">
              {state.notIntroduced > 0
                ? 'Already read some hiragana or katakana? Type them once, and the ones you know skip Learn.'
                : 'Every character has been started.'}
            </span>
          </div>
          <Button variant="secondary" disabled={state.notIntroduced === 0} onClick={() => navigate('#/placement?from=settings')} className="shrink-0">
            Check
          </Button>
        </div>
      </Card>

      <Card title="Appearance">
        <Segmented label="Theme" value={settings.theme} options={THEMES} onChange={(theme) => void save({ theme })} />
      </Card>

      <Card title="Audio">
        <Switch
          label="Voice"
          description="Characters, words and sentences are spoken. Off also skips listening questions."
          checked={settings.audioEnabled}
          onChange={(audioEnabled) => void save({ audioEnabled })}
        />
        <Switch
          label="Speak after every answer"
          description="Off: only after a wrong answer."
          checked={settings.autoplayAudio}
          disabled={!settings.audioEnabled}
          onChange={(autoplayAudio) => void save({ autoplayAudio })}
        />
        <Switch
          label="Sound effects"
          description="Short sounds for right and wrong answers, and in the game. Separate from the voice."
          checked={settings.soundEffects}
          onChange={(soundEffects) => void save({ soundEffects })}
        />
      </Card>

      <SyncCard key={join ?? ''} join={join} />
      <YourData
        onChanged={() => {
          // New data (import) or none (reset): re-read the settings and the header's script.
          setVersion((v) => v + 1);
          shell.refreshHeader();
        }}
      />
      <Install />
      <About />
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-3xl bg-white p-5 ring-1 ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

type Confirm = { kind: 'import'; file: ExportFile } | { kind: 'reset' } | null;

/** Export, import (replace all) and reset, each confirmed first. */
function YourData({ onChanged }: { onChanged: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const syncing = useSyncStatus().on;

  const exportFile = async () => {
    const now = new Date();
    const json = exportToJson(await exportAll(db, now));
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `kana-trainer-${now.toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setMessage({ text: 'Exported. Keep the file somewhere safe.' });
  };

  const chooseFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      setConfirm({ kind: 'import', file: parseExport(await file.text()) });
      setMessage(null);
    } catch (e) {
      setMessage({ text: e instanceof ImportError ? e.message : 'That file couldn’t be read.', error: true });
    } finally {
      if (input.current) input.current.value = '';
    }
  };

  const confirmed = async () => {
    if (!confirm) return;
    // With sync on, the other devices follow: the change leaves tombstones and goes up at once.
    const syncAt = isSyncOn() ? new Date() : undefined;
    if (confirm.kind === 'import') {
      await importAll(db, confirm.file, syncAt);
      const theme = confirm.file.tables.settings[0]?.theme;
      if (theme) applyTheme(theme);
      setMessage({ text: 'Imported. Your progress now comes from the file.' });
    } else {
      await resetProgress(db, syncAt);
      setMessage({ text: 'Progress reset. Your settings were kept.' });
    }
    setConfirm(null);
    onChanged();
    if (syncAt) void syncNow();
  };

  const counts = confirm?.kind === 'import' ? confirm.file.tables : null;
  return (
    <section className="flex flex-col gap-4 rounded-3xl bg-white p-5 ring-1 ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700">
      <h2 className="text-lg font-semibold">Your data</h2>
      <p className="text-sm text-stone-500 dark:text-stone-400">
        {syncing
          ? 'Your progress is on this device and, encrypted, on the sync server. Export a file to keep a backup of your own.'
          : 'Everything is stored on this device only. Export a file to keep a backup or move to another device.'}
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={() => void exportFile()}>
          Export
        </Button>
        <Button variant="secondary" onClick={() => input.current?.click()}>
          Import…
        </Button>
      </div>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => void chooseFile(e.target.files?.[0])}
      />
      <Button variant="ghost" onClick={() => setConfirm({ kind: 'reset' })} className="text-red-700! dark:text-red-400!">
        Reset progress…
      </Button>
      {message && (
        <p role="status" className={`text-sm ${message.error ? 'text-red-700 dark:text-red-400' : 'text-stone-600 dark:text-stone-300'}`}>
          {message.text}
        </p>
      )}

      {confirm && (
        <Sheet title={confirm.kind === 'import' ? 'Replace your progress?' : 'Reset all progress?'} onClose={() => setConfirm(null)}>
          {confirm.kind === 'import' && counts ? (
            <p className="text-sm text-stone-600 dark:text-stone-300">
              Everything on this device is replaced with the file from {new Date(confirm.file.exportedAt).toLocaleDateString()}:{' '}
              {counts.introduced.length} characters learned, {new Set(counts.vocabCards.map((c) => c.wordId)).size} words, {counts.reviewLogs.length} reviews and your settings.
              {syncing && ' Your other devices are replaced too.'} This can’t be undone; export first if you want a backup.
            </p>
          ) : (
            <p className="text-sm text-stone-600 dark:text-stone-300">
              Every character, word, review and unlock is deleted and you start from the first set again. Your settings stay.
              {syncing && ' Your other devices are reset too.'} This can’t be undone; export first if you want a backup.
            </p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" onClick={() => setConfirm(null)} autoFocus>
              Cancel
            </Button>
            <Button onClick={() => void confirmed()} className="bg-red-700! hover:bg-red-800!">
              {confirm.kind === 'import' ? 'Replace' : 'Reset'}
            </Button>
          </div>
        </Sheet>
      )}
    </section>
  );
}

/**
 * Installing as an app: the browser's dialog where there is one (Chromium),
 * instructions in Safari; nothing when installed or the browser can't.
 */
function Install() {
  const state = useInstallState();
  if (state === 'installed' || state === 'unavailable') return null;
  return (
    <Card title="Install">
      <p className="text-sm text-stone-500 dark:text-stone-400">
        Install Kana Trainer as an app: its own window and icon, and it works offline. Your progress stays on this device.
      </p>
      {state === 'prompt' && (
        <Button variant="secondary" onClick={() => void promptInstall()} className="self-start">
          Install app
        </Button>
      )}
      {state === 'ios' && <p className="text-sm">Tap Share, then Add to Home Screen.</p>}
      {state === 'mac-safari' && <p className="text-sm">In Safari, choose File, then Add to Dock.</p>}
    </Card>
  );
}

/** Credits required by the voice's terms and KanjiVG's licence (§7.6). */
function About() {
  const link = 'text-accent-700 underline dark:text-accent-400';
  return (
    <section className="flex flex-col gap-3 rounded-3xl bg-white p-5 text-sm ring-1 ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700">
      <h2 className="text-lg font-semibold">About</h2>
      <p>
        <span className="font-medium">Voice, words and sentences:</span> a voice designed with{' '}
        <a href="https://github.com/QwenLM/Qwen3-TTS" target="_blank" rel="noreferrer" className={link}>
          Qwen3-TTS
        </a>{' '}
        (Apache 2.0).
      </p>
      <p>
        <span className="font-medium">Voice, kana, numbers, times, dates and counts:</span> the Ono_Anna voice of Qwen3-TTS.
      </p>
      <p>
        <span className="font-medium">Clips kept underneath:</span> {VOICE_CREDIT}, generated with{' '}
        <a href="https://voicevox.hiroshiba.jp/" target="_blank" rel="noreferrer" className={link}>
          VOICEVOX
        </a>
        .
      </p>
      <p>
        <span className="font-medium">Stroke order:</span> based on{' '}
        <a href="https://kanjivg.tagaini.net/" target="_blank" rel="noreferrer" className={link}>
          KanjiVG
        </a>{' '}
        by Ulrich Apel, licensed under{' '}
        <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer" className={link}>
          CC BY-SA 3.0
        </a>
        . The stroke data was resampled for this app and is shared under the same licence.
      </p>
    </section>
  );
}

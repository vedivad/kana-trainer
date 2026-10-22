import { useSyncExternalStore } from 'react';

// Installing the app (Settings). Chromium browsers fire `beforeinstallprompt`
// when the app can be installed; it's kept to open the install dialog from a
// button. Safari has no such event, so it gets instructions instead.

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * installed: running as the installed app; prompt: the browser's install
 * dialog is available; ios / mac-safari: Safari, which installs from its own
 * menu; unavailable: none of these (e.g. Firefox on desktop, or installed
 * already and opened in a tab).
 */
export type InstallState = 'installed' | 'prompt' | 'ios' | 'mac-safari' | 'unavailable';

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** Starts listening; called once at startup, as the event can fire before Settings is open. */
export function initInstall(): void {
  installed =
    window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  window.addEventListener('beforeinstallprompt', (e) => {
    // Keeps the browser's own banner (Android) away; the app offers it in Settings.
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    notify();
  });
}

function safari(): InstallState {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (ios) return 'ios';
  const isSafari = /Safari\//.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|OPR|Firefox/.test(ua);
  return /Macintosh/.test(ua) && isSafari ? 'mac-safari' : 'unavailable';
}

function getState(): InstallState {
  if (installed) return 'installed';
  if (deferred) return 'prompt';
  return safari();
}

export function useInstallState(): InstallState {
  return useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, getState);
}

/** Opens the browser's install dialog. The event can be used once; the browser sends a new one if it's dismissed. */
export async function promptInstall(): Promise<void> {
  const event = deferred;
  if (!event) return;
  deferred = null;
  notify();
  await event.prompt();
  await event.userChoice;
}

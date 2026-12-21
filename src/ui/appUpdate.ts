import { useSyncExternalStore } from 'react';

// A new version of the app. The service worker installs it in the background
// (registered in main.tsx) and waits; it is applied, which reloads the page,
// only while a tab is showing (TabShell), never in a session or a lesson. In
// the installed app there is no reload button to reach for, so before this a
// new version showed only after F5. Checked at launch, whenever the app comes
// back into view, and every hour.

let ready = false;
let apply: (() => void) | null = null;
const listeners = new Set<() => void>();

/** Called by the service worker's registration when a new version has been installed and waits. */
export function updateInstalled(applyIt: () => void): void {
  apply = applyIt;
  ready = true;
  for (const l of listeners) l();
}

/** Whether a new version waits to be applied. */
export function useUpdateReady(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => ready,
  );
}

/** Applies the waiting version: the page reloads into it. */
export function applyUpdate(): void {
  apply?.();
}

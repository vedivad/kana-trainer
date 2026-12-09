// Reading (Phase 10): word practice, sentences and telling the time, switched
// in the screen's header. Study's phone tile opens whichever was used last on this device.

export type ReadingTab = 'words' | 'sentences' | 'time';

const KEY = 'kana-trainer:reading-tab';

export function rememberReadingTab(tab: ReadingTab): void {
  try {
    localStorage.setItem(KEY, tab);
  } catch {
    // Storage can be unavailable (private mode); remembering is a convenience.
  }
}

export function lastReadingHash(): string {
  try {
    const tab = localStorage.getItem(KEY);
    return tab === 'sentences' || tab === 'time' ? `#/${tab}` : '#/words';
  } catch {
    return '#/words';
  }
}

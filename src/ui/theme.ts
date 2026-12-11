import type { Script, Theme } from '../types.ts';
import { THEME_STORAGE_KEY } from './config.ts';

const THEMES: readonly Theme[] = ['system', 'light', 'dark'];
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
let current: Theme = 'system';

function render() {
  const dark = current === 'dark' || (current === 'system' && darkQuery.matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
}

darkQuery.addEventListener('change', render);

/**
 * The theme as it was last applied on this device. The setting lives in the
 * database, which can't be read before the first paint; this copy can, by the
 * inline script in index.html and by the app's start. The database stays the
 * truth: App applies its value as soon as it has loaded.
 */
export function storedTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY) as Theme | null;
    return stored && THEMES.includes(stored) ? stored : 'system';
  } catch {
    return 'system';
  }
}

export function applyTheme(theme: Theme) {
  current = theme;
  render();
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // No storage: the next start follows the system until the settings have loaded.
  }
}

/** Each script has its own accent: rose for hiragana, indigo for katakana (see index.css). */
export function applyScript(script: Script) {
  document.documentElement.dataset.script = script;
}

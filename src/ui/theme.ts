import type { Script, Theme } from '../types.ts';

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
let current: Theme = 'system';

function render() {
  const dark = current === 'dark' || (current === 'system' && darkQuery.matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
}

darkQuery.addEventListener('change', render);

export function applyTheme(theme: Theme) {
  current = theme;
  render();
}

/** Each script has its own look: rounded and rose for hiragana, sharp and indigo for katakana (see index.css). */
export function applyScript(script: Script) {
  document.documentElement.dataset.script = script;
}

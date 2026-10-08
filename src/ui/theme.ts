export type Theme = 'system' | 'light' | 'dark';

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

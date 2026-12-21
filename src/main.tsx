import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { registerSW } from 'virtual:pwa-register';
import { App } from './ui/App.tsx';
import { updateInstalled } from './ui/appUpdate.ts';
import { initInstall } from './ui/install.ts';
import { applyTheme, storedTheme } from './ui/theme.ts';

// What index.html already painted; the stored setting follows once the database has been read (App).
applyTheme(storedTheme());
initInstall();

// The service worker: a new version is installed in the background and applied from the tabs (ui/appUpdate.ts).
const HOUR = 60 * 60_000;
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh: () => updateInstalled(() => void updateSW(true)),
  onRegisteredSW: (_url, registration) => {
    if (!registration) return;
    const check = () => void registration.update().catch(() => undefined);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
    window.setInterval(check, HOUR);
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

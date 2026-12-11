import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './ui/App.tsx';
import { initInstall } from './ui/install.ts';
import { applyTheme, storedTheme } from './ui/theme.ts';

// What index.html already painted; the stored setting follows once the database has been read (App).
applyTheme(storedTheme());
initInstall();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

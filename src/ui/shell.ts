import { createContext, useContext } from 'react';

/**
 * Lets a tab talk to the tab shell: `reload` reloads everything (the tab
 * remounts), `refreshHeader` only the header's script state (e.g. after a
 * settings change that may switch or unlock a script).
 */
export const ShellContext = createContext<{ reload: () => void; refreshHeader: () => void }>({
  reload: () => {},
  refreshHeader: () => {},
});

export const useShell = () => useContext(ShellContext);

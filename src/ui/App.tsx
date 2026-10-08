import { useEffect } from 'react';
import { db } from '../db/instance.ts';
import { getSettings } from '../db/repo.ts';
import { useRoute } from './router.ts';
import { HomeScreen } from './screens/HomeScreen.tsx';
import { SessionScreen } from './screens/SessionScreen.tsx';
import { applyTheme } from './theme.ts';

export function App() {
  const route = useRoute();

  useEffect(() => {
    getSettings(db).then((s) => applyTheme(s.theme), console.error);
  }, []);

  switch (route.name) {
    case 'session':
      // Keyed so starting another session of the same kind remounts cleanly.
      return <SessionScreen key={`${route.kind}:${route.setId ?? ''}`} kind={route.kind} setId={route.setId} />;
    case 'home':
      return <HomeScreen />;
  }
}

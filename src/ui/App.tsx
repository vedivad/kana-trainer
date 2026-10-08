import { useEffect } from 'react';
import { db } from '../db/instance.ts';
import { getSettings } from '../db/repo.ts';
import { useRoute } from './router.ts';
import { HomeScreen } from './screens/HomeScreen.tsx';
import { ReviewScreen } from './screens/ReviewScreen.tsx';
import { applyTheme } from './theme.ts';

export function App() {
  const route = useRoute();

  useEffect(() => {
    getSettings(db).then((s) => applyTheme(s.theme), console.error);
  }, []);

  switch (route.name) {
    case 'review':
      return <ReviewScreen setId={route.setId} />;
    case 'home':
      return <HomeScreen />;
  }
}

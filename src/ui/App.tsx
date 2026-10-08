import { useEffect } from 'react';
import { db } from '../db/instance.ts';
import { getSettings } from '../db/repo.ts';
import { useRoute } from './router.ts';
import { HomeScreen } from './screens/HomeScreen.tsx';
import { SessionScreen } from './screens/SessionScreen.tsx';
import { WordPracticeScreen } from './screens/WordPracticeScreen.tsx';
import { applyScript, applyTheme } from './theme.ts';

export function App() {
  const route = useRoute();

  useEffect(() => {
    getSettings(db).then((s) => {
      applyTheme(s.theme);
      applyScript(s.activeScript);
    }, console.error);
  }, []);

  switch (route.name) {
    case 'session':
      return <SessionScreen key={`${route.kind}:${route.sets?.join(',') ?? ''}`} kind={route.kind} sets={route.sets} />;
    case 'words':
      return <WordPracticeScreen />;
    case 'home':
      return <HomeScreen />;
  }
}

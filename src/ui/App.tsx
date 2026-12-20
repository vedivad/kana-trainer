import { useEffect } from 'react';
import { db } from '../db/instance.ts';
import { getSettings } from '../db/repo.ts';
import { type Tab, TabShell } from './components/TabShell.tsx';
import { type Route, useRoute } from './router.ts';
import { AdjectivePracticeScreen } from './screens/AdjectivePracticeScreen.tsx';
import { CharacterScreen } from './screens/CharacterScreen.tsx';
import { CounterPracticeScreen } from './screens/CounterPracticeScreen.tsx';
import { DatePracticeScreen } from './screens/DatePracticeScreen.tsx';
import { GameScreen } from './screens/GameScreen.tsx';
import { GrammarPointScreen, GrammarPracticeScreen } from './screens/GrammarPointScreen.tsx';
import { GrammarScreen } from './screens/GrammarScreen.tsx';
import { GrammarReferenceScreen } from './screens/GrammarReferenceScreen.tsx';
import { CoursePracticeScreen } from './screens/CoursePracticeScreen.tsx';
import { HomeScreen } from './screens/HomeScreen.tsx';
import { NumberPracticeScreen } from './screens/NumberPracticeScreen.tsx';
import { ParticlePracticeScreen } from './screens/ParticlePracticeScreen.tsx';
import { PlacementScreen } from './screens/PlacementScreen.tsx';
import { SettingsScreen } from './screens/SettingsScreen.tsx';
import { SessionScreen } from './screens/SessionScreen.tsx';
import { SentencePracticeScreen } from './screens/SentencePracticeScreen.tsx';
import { VocabPracticeScreen } from './screens/VocabPracticeScreen.tsx';
import { VocabSessionScreen } from './screens/VocabSessionScreen.tsx';
import { VocabularyScreen } from './screens/VocabularyScreen.tsx';
import { VerbPracticeScreen } from './screens/VerbPracticeScreen.tsx';
import { TimePracticeScreen } from './screens/TimePracticeScreen.tsx';
import { WordPracticeScreen } from './screens/WordPracticeScreen.tsx';
import { applyScript, applyTheme } from './theme.ts';

/** The routes that are tabs, shown inside the shared frame. */
function tabOf(route: Route): Tab | null {
  switch (route.name) {
    case 'home':
    case 'chart':
      return 'study';
    case 'grammarTab':
      return 'grammar';
    case 'vocabulary':
    case 'settings':
      return route.name;
    default:
      return null;
  }
}

export function App() {
  const route = useRoute();

  useEffect(() => {
    getSettings(db).then((s) => {
      applyTheme(s.theme);
      applyScript(s.activeScript);
    }, console.error);
  }, []);

  // One frame for all tabs: it stays in place while its content changes, so
  // the header and the tab bar don't flicker or shift on a tab switch.
  const tab = tabOf(route);
  if (tab) return <TabShell tab={tab}>{screenOf(route)}</TabShell>;
  return screenOf(route);
}

function screenOf(route: Route) {
  switch (route.name) {
    case 'session':
      return <SessionScreen key={`${route.kind}:${route.sets?.join(',') ?? ''}`} kind={route.kind} sets={route.sets} />;
    case 'words':
      return <WordPracticeScreen />;
    case 'sentences':
      return <SentencePracticeScreen />;
    case 'grammarTab':
      return <GrammarScreen />;
    case 'grammarPractice':
      return <CoursePracticeScreen mixed />;
    case 'grammarReference':
      return <GrammarReferenceScreen />;
    case 'vocabulary':
      return <VocabularyScreen />;
    case 'vocabSession':
      return <VocabSessionScreen key={route.kind} kind={route.kind} />;
    case 'vocabPractice':
      return <VocabPracticeScreen />;
    case 'counting':
      return <NumberPracticeScreen />;
    case 'time':
      return <TimePracticeScreen />;
    case 'dates':
      return <DatePracticeScreen />;
    case 'counters':
      return <CounterPracticeScreen />;
    case 'verbs':
      return <VerbPracticeScreen />;
    case 'adjectives':
      return <AdjectivePracticeScreen />;
    case 'particles':
      return <ParticlePracticeScreen />;
    case 'grammar':
      return route.practice ? <GrammarPracticeScreen key={route.pointId} pointId={route.pointId} /> : <GrammarPointScreen key={`${route.pointId}:${route.learn ? 'learn' : ''}`} pointId={route.pointId} learn={route.learn} />;
    case 'game':
      return <GameScreen />;
    case 'placement':
      return <PlacementScreen from={route.from} />;
    case 'chart':
      // The chart is a sheet over the Kana tab; the same element, so the tab stays as it is when it opens or closes.
      return <HomeScreen chart />;
    case 'settings':
      return <SettingsScreen join={route.join} />;
    case 'character':
      return <CharacterScreen key={route.kanaId} kanaId={route.kanaId} />;
    case 'home':
      return <HomeScreen />;
  }
}

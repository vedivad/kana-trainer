import { useEffect } from 'react';
import { db } from '../db/instance.ts';
import { getSettings } from '../db/repo.ts';
import { useRoute } from './router.ts';
import { AdjectivePracticeScreen } from './screens/AdjectivePracticeScreen.tsx';
import { CharacterScreen } from './screens/CharacterScreen.tsx';
import { CounterPracticeScreen } from './screens/CounterPracticeScreen.tsx';
import { DatePracticeScreen } from './screens/DatePracticeScreen.tsx';
import { GameScreen } from './screens/GameScreen.tsx';
import { LanguageScreen } from './screens/LanguageScreen.tsx';
import { HomeScreen } from './screens/HomeScreen.tsx';
import { NumberPracticeScreen } from './screens/NumberPracticeScreen.tsx';
import { ParticlePracticeScreen } from './screens/ParticlePracticeScreen.tsx';
import { PlacementScreen } from './screens/PlacementScreen.tsx';
import { SettingsScreen } from './screens/SettingsScreen.tsx';
import { StatsScreen } from './screens/StatsScreen.tsx';
import { SessionScreen } from './screens/SessionScreen.tsx';
import { SentencePracticeScreen } from './screens/SentencePracticeScreen.tsx';
import { VocabPracticeScreen } from './screens/VocabPracticeScreen.tsx';
import { VocabSessionScreen } from './screens/VocabSessionScreen.tsx';
import { VocabularyScreen } from './screens/VocabularyScreen.tsx';
import { VerbPracticeScreen } from './screens/VerbPracticeScreen.tsx';
import { TimePracticeScreen } from './screens/TimePracticeScreen.tsx';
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
    case 'sentences':
      return <SentencePracticeScreen />;
    case 'language':
      return <LanguageScreen />;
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
    case 'game':
      return <GameScreen />;
    case 'placement':
      return <PlacementScreen from={route.from} />;
    case 'stats':
      return <StatsScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'character':
      return <CharacterScreen key={route.kanaId} kanaId={route.kanaId} />;
    case 'home':
      return <HomeScreen />;
  }
}

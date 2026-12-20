import { useSyncExternalStore } from 'react';
import type { SessionKind } from './state/sessionTypes.ts';

export type Route =
  | { name: 'home' }
  /** `sets`: custom practice of chosen sets. */
  | { name: 'session'; kind: SessionKind; sets?: string[] }
  | { name: 'words' }
  | { name: 'sentences' }
  /** The Grammar tab (the Language tab until the grammar course became its main part), its mixed practice and its reference. */
  | { name: 'grammarTab' }
  | { name: 'grammarPractice' }
  | { name: 'grammarReference' }
  /** The Vocabulary tab, and its two sessions. */
  | { name: 'vocabulary' }
  | { name: 'vocabSession'; kind: 'learn' | 'test' }
  /** Vocabulary practice. */
  | { name: 'vocabPractice' }
  | { name: 'counting' }
  | { name: 'time' }
  | { name: 'dates' }
  | { name: 'counters' }
  | { name: 'verbs' }
  | { name: 'adjectives' }
  | { name: 'particles' }
  /** A point of the grammar course: its page, its lesson (`learn`: opened straight from the tab), or a round of the drill that practises it. */
  | { name: 'grammar'; pointId: string; practice: boolean; learn?: boolean }
  | { name: 'game' }
  /** "Kana I already know"; `from` is where closing it leads back to. */
  | { name: 'placement'; from: 'home' | 'settings' }
  | { name: 'chart' }
  | { name: 'settings'; join?: string }
  | { name: 'character'; kanaId: string };

const KINDS: readonly SessionKind[] = ['test', 'learn', 'practice'];

/** Hash routes keep the phone's back button working without a router dependency. */
export function parseHash(hash: string): Route {
  const [path = '', query = ''] = hash.replace(/^#\/?/, '').split('?');
  const kind = KINDS.find((k) => k === path);
  if (kind) {
    const sets = new URLSearchParams(query).get('sets')?.split(',').filter(Boolean);
    return sets?.length ? { name: 'session', kind, sets } : { name: 'session', kind };
  }
  if (path === 'words') return { name: 'words' };
  if (path === 'sentences') return { name: 'sentences' };
  // 'numbers' was the drills' page before the Language tab, 'language' the tab before it was Grammar.
  if (path === 'grammar' || path === 'language' || path === 'numbers') return { name: 'grammarTab' };
  if (path === 'grammar/practice') return { name: 'grammarPractice' };
  if (path === 'grammar/reference') return { name: 'grammarReference' };
  if (path === 'vocabulary') return { name: 'vocabulary' };
  if (path === 'vocabulary/learn') return { name: 'vocabSession', kind: 'learn' };
  if (path === 'vocabulary/test') return { name: 'vocabSession', kind: 'test' };
  if (path === 'vocabulary/practice') return { name: 'vocabPractice' };
  if (path === 'counting') return { name: 'counting' };
  if (path === 'time') return { name: 'time' };
  if (path === 'dates') return { name: 'dates' };
  if (path === 'counters') return { name: 'counters' };
  if (path === 'verbs') return { name: 'verbs' };
  if (path === 'adjectives') return { name: 'adjectives' };
  if (path === 'particles') return { name: 'particles' };
  const grammar = /^grammar\/([a-z-]+)(\/practice|\/learn)?$/.exec(path);
  if (grammar) return grammar[2] === '/learn' ? { name: 'grammar', pointId: grammar[1]!, practice: false, learn: true } : { name: 'grammar', pointId: grammar[1]!, practice: grammar[2] !== undefined };
  if (path === 'game') return { name: 'game' };
  if (path === 'placement') return { name: 'placement', from: new URLSearchParams(query).get('from') === 'settings' ? 'settings' : 'home' };
  // 'characters' was a tab of its own, then a card on a Stats tab; now a sheet over the Kana tab, opened from its progress.
  if (path === 'characters') return { name: 'chart' };
  if (path === 'settings') return { name: 'settings' };
  // A link from another device's sync code: Settings, asking to join.
  const sync = /^sync\/(.+)$/.exec(path);
  if (sync) return { name: 'settings', join: decodeURIComponent(sync[1]!) };
  const character = /^characters\/([a-z]+-[a-z']+)$/.exec(path);
  if (character) return { name: 'character', kanaId: character[1]! };
  return { name: 'home' };
}

export function sessionHash(kind: SessionKind, sets?: readonly string[]): string {
  return sets?.length ? `#/${kind}?sets=${sets.join(',')}` : `#/${kind}`;
}

export function navigate(hash: string): void {
  window.location.hash = hash;
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return parseHash(hash);
}

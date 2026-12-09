import { useSyncExternalStore } from 'react';
import type { SessionKind } from './state/sessionTypes.ts';

export type Route =
  | { name: 'home' }
  /** `sets`: custom practice of chosen sets. */
  | { name: 'session'; kind: SessionKind; sets?: string[] }
  | { name: 'words' }
  | { name: 'sentences' }
  /** The drills with numbers in them (counting, the time, dates, counters). */
  | { name: 'numbers' }
  /** `hub`: opened from the Numbers page, which closing goes back to. */
  | { name: 'counting'; hub: boolean }
  | { name: 'time'; hub: boolean }
  | { name: 'dates'; hub: boolean }
  | { name: 'counters'; hub: boolean }
  | { name: 'verbs' }
  | { name: 'game' }
  | { name: 'characters' }
  | { name: 'stats' }
  | { name: 'settings' }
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
  const hub = new URLSearchParams(query).get('from') === 'numbers';
  if (path === 'numbers') return { name: 'numbers' };
  if (path === 'counting') return { name: 'counting', hub };
  if (path === 'time') return { name: 'time', hub };
  if (path === 'dates') return { name: 'dates', hub };
  if (path === 'counters') return { name: 'counters', hub };
  if (path === 'verbs') return { name: 'verbs' };
  if (path === 'game') return { name: 'game' };
  if (path === 'characters') return { name: 'characters' };
  if (path === 'stats') return { name: 'stats' };
  if (path === 'settings') return { name: 'settings' };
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

import { useSyncExternalStore } from 'react';
import type { SessionKind } from './state/ReviewSessionController.ts';

export type Route = { name: 'home' } | { name: 'session'; kind: SessionKind; setId?: string };

const KINDS: readonly SessionKind[] = ['test', 'learn', 'practice'];

/** Hash routes keep the phone's back button working without a router dependency. */
export function parseHash(hash: string): Route {
  const [path = '', query = ''] = hash.replace(/^#\/?/, '').split('?');
  const kind = KINDS.find((k) => k === path);
  if (kind) return { name: 'session', kind, setId: new URLSearchParams(query).get('set') ?? undefined };
  return { name: 'home' };
}

export function sessionHash(kind: SessionKind, setId?: string): string {
  return setId ? `#/${kind}?set=${encodeURIComponent(setId)}` : `#/${kind}`;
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

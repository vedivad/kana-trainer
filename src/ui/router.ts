import { useSyncExternalStore } from 'react';

export type Route = { name: 'home' } | { name: 'review'; setId?: string };

/** Hash routes keep the phone's back button working without a router dependency. */
export function parseHash(hash: string): Route {
  const [path = '', query = ''] = hash.replace(/^#/, '').split('?');
  if (path === '/review') {
    const setId = new URLSearchParams(query).get('set') ?? undefined;
    return { name: 'review', setId };
  }
  return { name: 'home' };
}

export function reviewHash(setId?: string): string {
  return setId ? `#/review?set=${encodeURIComponent(setId)}` : '#/review';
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

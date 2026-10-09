import { useEffect, useState } from 'react';
import { db } from '../../db/instance.ts';
import { getSettings } from '../../db/repo.ts';

/** The audio setting, for screens outside sessions (false until loaded, so nothing plays early). */
export function useAudioEnabled(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let cancelled = false;
    getSettings(db).then((s) => !cancelled && setEnabled(s.audioEnabled), console.error);
    return () => {
      cancelled = true;
    };
  }, []);
  return enabled;
}

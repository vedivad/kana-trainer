import { startOfLocalDay } from '../engine/time.ts';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** "now", "in 9 min", "at 18:40", "tomorrow", "in 3 days". */
export function formatNextTest(next: Date, now: Date): string {
  const ms = next.getTime() - now.getTime();
  if (ms <= 0) return 'now';
  if (ms < 60 * 60 * 1000) return `in ${Math.max(1, Math.ceil(ms / 60_000))} min`;
  const days = Math.round((startOfLocalDay(next).getTime() - startOfLocalDay(now).getTime()) / MS_PER_DAY);
  if (days === 0) return `at ${next.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  if (days === 1) return 'tomorrow';
  return `in ${days} days`;
}

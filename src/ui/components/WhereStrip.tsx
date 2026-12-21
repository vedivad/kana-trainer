// Where something pointed at is, drawn for chapter 2's これ, それ and あれ:
// three places in a row, me, you (the one I'm talking to) and over there,
// with the thing (or person) in its place. English "that" can't tell それ
// from あれ, so the drawing is what tells them apart.
import type { Where } from '../../engine/lesson.ts';

const PERSON = 'M12 3a3 3 0 1 0 0 6a3 3 0 0 0 0-6z M5 21v-2a7 7 0 0 1 14 0v2';
const THING = 'M4 8l8-4 8 4v8l-8 4-8-4z M4 8l8 4 8-4 M12 12v8';

function Icon({ d, className }: { d: string; className: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

const PLACES: readonly { at: Where; label: string; who: boolean }[] = [
  { at: 'near', label: 'me', who: true },
  { at: 'you', label: 'you', who: true },
  { at: 'far', label: 'over there', who: false },
];

const SAID: Record<Where, string> = { near: 'near me', you: 'near you', far: 'over there' };

export function WhereStrip({ at, person = false }: { at: Where; person?: boolean }) {
  return (
    <div role="img" aria-label={`The ${person ? 'person' : 'thing'} is ${SAID[at]}.`} className="grid w-full grid-cols-3 rounded-2xl bg-white px-2 py-2 ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700">
      {PLACES.map((place, i) => (
        <div key={place.at} className={`flex flex-col items-center gap-0.5 ${i > 0 ? 'border-l border-dashed border-stone-200 dark:border-stone-700' : ''}`}>
          <div className="flex h-10 items-end gap-1">
            {place.who && <Icon d={PERSON} className="size-9 text-stone-400 dark:text-stone-500" />}
            {place.at === at && <Icon d={person ? PERSON : THING} className={`${place.who ? 'size-7' : 'size-9'} text-accent-700 dark:text-accent-300`} />}
          </div>
          <span className={`text-xs ${place.at === at ? 'font-semibold text-accent-700 dark:text-accent-300' : 'text-stone-500 dark:text-stone-400'}`}>{place.label}</span>
        </div>
      ))}
    </div>
  );
}

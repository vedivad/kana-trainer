import { TabShell } from '../components/TabShell.tsx';

export function StatsScreen() {
  return (
    <TabShell tab="stats">
      <section className="flex flex-col gap-2 rounded-3xl bg-white p-5 ring-1 ring-stone-200 dark:bg-stone-800/60 dark:ring-stone-700">
        <h2 className="text-lg font-semibold">Stats</h2>
        <p className="text-sm text-stone-500 dark:text-stone-400">
          Coming next: how well you know each character, the pairs you mix up most, reviews and accuracy over time, and
          accuracy per question type.
        </p>
      </section>
    </TabShell>
  );
}

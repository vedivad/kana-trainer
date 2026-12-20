// Chapter 5's notes: each point's lesson as one page to look things up in
// later, apart from the interactive lesson that teaches it.
import type { ReactNode } from 'react';
import { MarkedText, Rich } from '../components/CourseQuestions.tsx';
import { LESSON_TEXT } from '../drill.ts';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h4 className="font-semibold">
        <Rich text={title} />
      </h4>
      {children}
    </section>
  );
}

function P({ text }: { text: string }) {
  return (
    <p className={LESSON_TEXT}>
      <Rich text={text} />
    </p>
  );
}

/** Examples, each with its meaning and an optional note. */
function Examples({ rows }: { rows: readonly [string, string, string?][] }) {
  return (
    <ul className="divide-y divide-stone-200 rounded-2xl bg-white ring-1 ring-stone-200 dark:divide-stone-700 dark:bg-stone-800/60 dark:ring-stone-700">
      {rows.map(([ja, en, note]) => (
        <li key={ja} className="px-3 py-2">
          <MarkedText text={ja} className="text-lg" />
          <p className="text-sm text-stone-600 dark:text-stone-300">
            {en}
            {note && (
              <span className="text-stone-500 dark:text-stone-400">
                {' · '}
                <Rich text={note} />
              </span>
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}

const NOTES: Record<string, () => ReactNode> = {
  'go-ni-he': () => (
    <>
      <Section title="に: where you go">
        <P text="The place you go to takes に: where you end up. It goes with the verbs of going: いきます (go), きます (come), かえります (go back: home, to your own country)." />
        <Examples rows={[['がっこう[に] いきます', 'I go to school.'], ['うち[に] かえります', 'I go back home.'], ['としょかん[に] きます', 'I come to the library.']]} />
      </Section>
      <Section title="へ means the same">
        <P text="With verbs of going, へ (read “e”) can take the place of に: towards. Both are right." />
        <Examples rows={[['がっこう[へ] いきます', 'I go to school.']]} />
      </Section>
      <Section title="With a time">
        <P text="A time comes first. A time you could circle on a clock or a calendar (a clock time, a day, a date) takes に. One you can’t takes none: words that depend on today (あした, きょう) and every-… words (まいにち, まいあさ). After a day of the week, に is sometimes left out too." />
        <Examples
          rows={[
            ['にちようび[に] こうえん[に] いきます', 'On Sunday I go to the park.', 'two に: when, and where to'],
            ['ろくじ[に] うち[に] かえります', 'I go back home at six.'],
            ['あした えき[に] いきます', 'Tomorrow I go to the station.'],
          ]}
        />
      </Section>
      <Section title="The trap">
        <P text="で marks where something happens, not where you go: がっこうで いきます is wrong." />
      </Section>
    </>
  ),
  'go-ni-de': () => (
    <>
      <Section title="The verb decides">
        <P text="The same place takes に when the verb takes you there, で when something happens there." />
        <Examples
          rows={[
            ['としょかん[に] いきます', 'I go to the library.', 'going: に'],
            ['としょかん[で] べんきょうします', 'I study at the library.', 'something happens there: で'],
            ['こうえん[に] いきます', 'I go to the park.'],
            ['こうえん[で] しゃしん[を] とります', 'I take photos in the park.'],
          ]}
        />
      </Section>
      <Section title="あいます and のります take に">
        <P text="Who you meet and what you get on take に, where English has no word at all." />
        <Examples rows={[['ともだち[に] あいます', 'I meet a friend.'], ['でんしゃ[に] のります', 'I get on the train.'], ['えき[で] ともだち[に] あいます', 'I meet a friend at the station.', 'where: で · who: に']]} />
      </Section>
    </>
  ),
  'go-de-means': () => (
    <>
      <Section title="で: how">
        <P text="After a vehicle, で is “by”: how you get there." />
        <Examples rows={[['バス[で] がっこう[に] いきます', 'I go to school by bus.'], ['ちかてつ[で] うち[に] かえります', 'I go home by subway.']]} />
        <P text="でんしゃ train · バス bus · くるま car · じてんしゃ bicycle · ちかてつ subway · タクシー taxi · ひこうき plane" />
        <P text="On foot is あるいて, without で: あるいて いきます." />
      </Section>
      <Section title="Two jobs of で">
        <P text="After a place, で is where something happens; after a vehicle, how. The word tells which." />
        <Examples
          rows={[
            ['えき[で] でんしゃ[に] のります', 'I get on the train at the station.', 'where: で · what you get on: に'],
            ['でんしゃ[で] えき[に] いきます', 'I go to the station by train.', 'how: で · where to: に'],
          ]}
        />
      </Section>
    </>
  ),
  'go-to-with': () => (
    <>
      <Section title="と: with">
        <P text="と after a person: who you do something with." />
        <Examples rows={[['ともだち[と] えいが[を] みます', 'I watch a film with a friend.'], ['かぞく[と] うみ[に] いきます', 'I go to the sea with my family.']]} />
      </Section>
      <Section title="と, は or も">
        <Examples
          rows={[
            ['ともだち[と] いきます', 'I go with a friend.'],
            ['ともだち[は] いきます', 'My friend goes.', 'they are the one who goes'],
            ['ともだち[も] いきます', 'My friend goes too.'],
          ]}
        />
      </Section>
      <Section title="Alone">
        <P text="Alone is ひとりで, with で: ひとりで いきます." />
      </Section>
      <Section title="The chapter in one sentence">
        <Examples rows={[['どようび[に] かぞく[と] くるま[で] うみ[に] いきます', 'On Saturday I go to the sea by car with my family.', 'when に · with と · how で · where to に']]} />
      </Section>
    </>
  ),
};

export function Chapter5Notes({ pointId }: { pointId: string }) {
  const Notes = NOTES[pointId];
  return <div className="flex flex-col gap-5">{Notes ? <Notes /> : null}</div>;
}

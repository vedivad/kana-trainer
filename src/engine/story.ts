import { GUEST, MENU, ORDERS, PARTIES, SEATS, TSU, WAITER } from '../data/restaurant.ts';
import { formatNumber, numberForms } from './numbers.ts';
import { type Rng, randInt, shuffle } from './rng.ts';

// Scenes: a scripted conversation the learner takes one side of. The other
// person's lines are heard; the learner's are chosen or put together, and a
// visit differs from the last one (how many people, what is ordered, what it
// costs), so a scene is replayed rather than memorised. Pure: the screen plays
// the clips and keeps the place in the scene.

export type Speaker = 'you' | 'other';

export interface Line {
  /** Also the clip's id. */
  id: string;
  speaker: Speaker;
  /** In kana, with spaces between words. */
  kana: string;
  /** As it is normally written; the clip is made from this. */
  written: string;
  meaning: string;
}

export interface Choice {
  kana: string;
  meaning: string;
}

/** A place in the learner's line where something is chosen. */
export interface Gap {
  answer: string;
  options: Choice[];
}

export type Part = string | Gap;

export type Beat =
  /** The other person speaks. */
  | { kind: 'line'; line: Line }
  /** The learner speaks: what they want is given in English, the line is its parts with every gap filled. */
  | { kind: 'reply'; want: string; parts: Part[]; line: Line }
  /** The other person says something the learner has to catch (a price). */
  | { kind: 'hear'; line: Line; question: string; answer: string; options: string[] };

export interface Scene {
  id: SceneId;
  beats: Beat[];
  /** What the other person says after a wrong reply. */
  again: Line;
}

export type SceneId = 'restaurant';

export interface SceneInfo {
  id: SceneId;
  title: string;
  /** Who the learner is and who they talk to. */
  you: string;
  other: string;
  description: string;
  /** What the scene asks for, as the drills that train it. */
  uses: string[];
}

export const SCENES: readonly SceneInfo[] = [
  {
    id: 'restaurant',
    title: 'At the restaurant',
    you: 'Guest',
    other: 'Waiter',
    description: 'Get a table, order drinks and pay.',
    uses: ['Counters: つ and にん', 'Counting: thousands', 'Particles: と and で'],
  },
];

export const isGap = (part: Part): part is Gap => typeof part !== 'string';
export const gapsOf = (beat: Extract<Beat, { kind: 'reply' }>): Gap[] => beat.parts.filter(isGap);

/** Whether `kana` is what belongs in the gap. */
export const fills = (gap: Gap, kana: string): boolean => gap.answer === kana;

const PREFIX = 'sc-rest';
const other = (key: keyof typeof WAITER): Line => ({ id: `${PREFIX}-w-${key}`, speaker: 'other', ...WAITER[key] });
const you = (id: string, line: { kana: string; written: string; meaning: string }): Line => ({
  id: `${PREFIX}-${id}`,
  speaker: 'you',
  kana: line.kana,
  written: line.written,
  meaning: line.meaning,
});

/** A whole line chosen among things one might say instead. */
function say(id: string, want: string, line: { kana: string; written: string; meaning: string; instead: readonly Choice[] }, rng: Rng): Beat {
  const options = shuffle(rng, [{ kana: line.kana, meaning: line.meaning }, ...line.instead]);
  return { kind: 'reply', want, parts: [{ answer: line.kana, options }], line: you(id, line) };
}

const tsu = (n: number) => TSU.find((t) => t.n === n)!;

function orderLine(order: (typeof ORDERS)[number]): Line {
  const [[a, na], [b, nb]] = order.items;
  return you(`order-${order.id}`, {
    kana: `${MENU[a].kana} ${tsu(na).kana}と ${MENU[b].kana} ${tsu(nb).kana}、おねがいします。`,
    written: `${MENU[a].written}${tsu(na).written}と${MENU[b].written}${tsu(nb).written}、お願いします。`,
    meaning: `${describe(a, na)} and ${describe(b, nb)}, please.`,
  });
}

const WORDS = ['', 'One', 'Two', 'Three', 'Four'];
const describe = (item: keyof typeof MENU, n: number) => `${WORDS[n]} ${n === 1 ? MENU[item].meaning : MENU[item].plural}`;

/** What an order costs, the fried chicken included. */
export function orderTotal(order: (typeof ORDERS)[number]): number {
  return order.items.reduce((sum, [item, n]) => sum + MENU[item].yen * n, MENU.karaage.yen);
}

const KANJI_DIGITS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

/** A number below 10,000 in kanji numerals (二千四百), which is what a clip is made from. */
export function kanjiNumber(n: number): string {
  return [
    [1000, '千'],
    [100, '百'],
    [10, '十'],
    [1, ''],
  ]
    .map(([value, unit]) => {
      const digit = Math.floor(n / (value as number)) % 10;
      return digit === 0 ? '' : `${digit === 1 && unit ? '' : KANJI_DIGITS[digit]}${unit}`;
    })
    .join('');
}

function totalLine(order: (typeof ORDERS)[number]): Line {
  const yen = orderTotal(order);
  const kana = numberForms(yen)
    .primary.pieces.map((p) => p.kana)
    .join(' ');
  return {
    id: `${PREFIX}-w-total-${order.id}`,
    speaker: 'other',
    kana: `ぜんぶで ${kana}えんです。`,
    written: `全部で${kanjiNumber(yen)}円です。`,
    meaning: `That’s ${formatNumber(yen)} yen in all.`,
  };
}

/** Amounts that sound or look like the total: a place moved, the digits swapped, a sound-alike hundred. */
function totalOptions(yen: number): string[] {
  const thousands = Math.floor(yen / 1000);
  const hundreds = (yen % 1000) / 100;
  const near = hundreds === 4 ? 7 : hundreds === 6 ? 8 : hundreds === 8 ? 6 : hundreds + 1;
  const others = [thousands * 1000 + hundreds * 10, hundreds * 1000 + thousands * 100, thousands * 1000 + near * 100];
  return [yen, ...others].sort((a, b) => a - b).map((n) => `${formatNumber(n)} yen`);
}

/** One visit to the restaurant. */
function restaurant(rng: Rng): Scene {
  const party = PARTIES[randInt(rng, 0, PARTIES.length - 1)]!;
  const seat = SEATS[randInt(rng, 0, SEATS.length - 1)]!;
  const order = ORDERS[randInt(rng, 0, ORDERS.length - 1)]!;
  const separate = party.n > 1 && rng() < 0.5;
  const [[a, na], [b, nb]] = order.items;
  const counts: Choice[] = TSU.map((t) => ({ kana: t.kana, meaning: t.meaning }));
  const total = totalLine(order);
  const yen = orderTotal(order);

  const beats: Beat[] = [
    { kind: 'line', line: other('welcome') },
    {
      kind: 'reply',
      want: party.n === 1 ? 'You are alone.' : `There are ${party.n} of you.`,
      parts: [{ answer: party.kana, options: PARTIES.map((p) => ({ kana: p.kana, meaning: p.meaning })) }],
      line: you(`party-${party.n}`, party),
    },
    { kind: 'line', line: other('seats') },
    {
      kind: 'reply',
      want: seat.want,
      parts: [
        {
          answer: seat.kana,
          options: shuffle(rng, [
            ...SEATS.map((s) => ({ kana: s.kana, meaning: s.meaning })),
            { kana: 'カウンターで おねがいします。', meaning: 'The counter, please.' },
          ]),
        },
      ],
      line: you(`seat-${seat.id}`, seat),
    },
    { kind: 'line', line: other('thisWay') },
    say('excuse', 'You’re ready to order. Call the waiter.', GUEST.excuse, rng),
    { kind: 'line', line: other('yes') },
    {
      kind: 'reply',
      want: `Order ${describe(a, na).toLowerCase()} and ${describe(b, nb).toLowerCase()}.`,
      parts: [
        `${MENU[a].kana} `,
        { answer: tsu(na).kana, options: counts },
        'と ',
        `${MENU[b].kana} `,
        { answer: tsu(nb).kana, options: counts },
        '、おねがいします。',
      ],
      line: orderLine(order),
    },
    { kind: 'line', line: other('yes') },
    say('karaage', 'You’d also like fried chicken.', GUEST.karaage, rng),
    { kind: 'line', line: other('certainly') },
    say('bill', 'You have finished. Ask for the bill.', GUEST.bill, rng),
    { kind: 'hear', line: total, question: 'How much is it?', answer: `${formatNumber(yen)} yen`, options: totalOptions(yen) },
  ];
  if (party.n > 1) {
    const reply = separate ? GUEST.separate : GUEST.yes;
    beats.push(
      { kind: 'line', line: other('together') },
      {
        kind: 'reply',
        want: separate ? 'Each of you pays for themselves.' : 'You pay together.',
        parts: [
          {
            answer: reply.kana,
            options: [
              { kana: GUEST.yes.kana, meaning: GUEST.yes.meaning },
              { kana: GUEST.separate.kana, meaning: GUEST.separate.meaning },
            ],
          },
        ],
        line: you(separate ? 'separate' : 'yes', reply),
      },
    );
  }
  beats.push({ kind: 'line', line: other('thanks') }, say('feast', 'Thank them for the meal as you leave.', GUEST.feast, rng));
  return { id: 'restaurant', beats, again: other('again') };
}

export function buildScene(id: SceneId, rng: Rng): Scene {
  switch (id) {
    case 'restaurant':
      return restaurant(rng);
  }
}

/** Every line a scene can contain, for its clips. */
export function sceneLines(id: SceneId): Line[] {
  switch (id) {
    case 'restaurant':
      return [
        ...(Object.keys(WAITER) as (keyof typeof WAITER)[]).map(other),
        ...ORDERS.map(totalLine),
        ...PARTIES.map((p) => you(`party-${p.n}`, p)),
        ...SEATS.map((s) => you(`seat-${s.id}`, s)),
        you('excuse', GUEST.excuse),
        ...ORDERS.map(orderLine),
        you('karaage', GUEST.karaage),
        you('bill', GUEST.bill),
        you('yes', GUEST.yes),
        you('separate', GUEST.separate),
        you('feast', GUEST.feast),
      ];
  }
}

/** The clips of every scene (scripts/gen-audio.ts, scripts/qwen3tts). */
export function sceneClipLines(): Line[] {
  return SCENES.flatMap((s) => sceneLines(s.id));
}

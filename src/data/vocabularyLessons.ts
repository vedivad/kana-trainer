// The vocabulary's lessons, in the order of a beginner's course, grouped by topic.
export interface VocabLesson {
  lesson: number;
  name: string;
}

export interface VocabTopic {
  name: string;
  lessons: readonly VocabLesson[];
}

export const VOCAB_TOPICS: readonly VocabTopic[] = [
  { name: 'First words', lessons: [{ lesson: 1, name: 'Greetings and thanks' }, { lesson: 2, name: 'Asking again, languages' }] },
  { name: 'About myself', lessons: [{ lesson: 3, name: 'Introducing yourself' }, { lesson: 4, name: 'Family and where you live' }] },
  { name: 'Food', lessons: [{ lesson: 5, name: 'Food and drink you like' }, { lesson: 6, name: 'Ordering' }] },
  { name: 'Home and work', lessons: [{ lesson: 7, name: 'Rooms and appliances' }, { lesson: 8, name: 'Where things are' }] },
  { name: 'Daily life', lessons: [{ lesson: 9, name: 'Times and routines' }, { lesson: 10, name: 'Things to borrow' }] },
  { name: 'Free time', lessons: [{ lesson: 11, name: 'Hobbies' }, { lesson: 12, name: 'Events and invitations' }] },
  { name: 'Around town', lessons: [{ lesson: 13, name: 'Getting around' }, { lesson: 14, name: 'In town' }] },
  { name: 'Shopping', lessons: [{ lesson: 15, name: 'Shops and clothes' }, { lesson: 16, name: 'Prices' }] },
  { name: 'Holidays', lessons: [{ lesson: 17, name: 'Days off' }, { lesson: 18, name: 'Trips' }] },
];

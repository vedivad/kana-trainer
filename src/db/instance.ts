import { openDb } from './schema.ts';

/** The app's database. Tests open their own via openDb(). */
export const db = openDb();

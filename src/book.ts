// The collection: every gun, item, combo and enemy you have come across, kept in the browser between runs.
// Nothing here needs Phaser, so it can be tested on its own.

import { COMBOS, ENEMIES, GUNS, ITEMS } from './data.js';
import { inSandbox } from './save.js';

export type BookKind = 'guns' | 'items' | 'combos' | 'enemies';
export type Book = Record<BookKind, string[]>;

export const BOOK_KINDS: BookKind[] = ['guns', 'items', 'combos', 'enemies'];
const TABLES: Record<BookKind, Record<string, unknown>> = {
  guns: GUNS,
  items: ITEMS,
  combos: COMBOS,
  enemies: ENEMIES,
};
const KEY = 'scrapvault.book';

/** Everything that can be in the book, by kind. */
export function bookAll(kind: BookKind): string[] {
  return Object.keys(TABLES[kind]);
}

/** Makes a clean book out of anything read from storage: unknown ids and repeats are dropped. */
export function checkBook(v: unknown): Book {
  const out: Book = { guns: [], items: [], combos: [], enemies: [] };
  if (!v || typeof v !== 'object') return out;
  for (const kind of BOOK_KINDS) {
    const list: unknown = (v as Record<string, unknown>)[kind];
    if (!Array.isArray(list)) continue;
    for (const id of list)
      if (typeof id === 'string' && Object.hasOwn(TABLES[kind], id) && !out[kind].includes(id)) out[kind].push(id);
  }
  return out;
}

let cache: Book | null = null;

/** The book as it stands. Read from storage once, then kept in memory. */
export function book(): Book {
  if (!cache) {
    let raw: unknown = null;
    try {
      raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    } catch (e) {
      /* storage may be off, or the text may be damaged: start with an empty book */
    }
    cache = checkBook(raw);
  }
  return cache;
}

export function found(kind: BookKind, id: string): boolean {
  return book()[kind].includes(id);
}

/** Writes something into the book. Returns true if it is new. */
export function markFound(kind: BookKind, id: string): boolean {
  if (inSandbox()) return false;
  const b = book();
  if (b[kind].includes(id) || !Object.hasOwn(TABLES[kind], id)) return false;
  b[kind].push(id);
  try {
    localStorage.setItem(KEY, JSON.stringify(b));
  } catch (e) {
    /* storage may be off: the book still works until the page closes */
  }
  return true;
}

/** How much of the whole book is filled in, from 0 to 1. */
export function bookShare(): number {
  let have = 0,
    all = 0;
  for (const kind of BOOK_KINDS) {
    have += book()[kind].length;
    all += bookAll(kind).length;
  }
  return all ? have / all : 0;
}

/** For tests: forget what was read from storage. */
export function resetBookCache() {
  cache = null;
}

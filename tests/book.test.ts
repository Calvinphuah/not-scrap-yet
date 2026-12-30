import { beforeEach, describe, expect, it } from 'vitest';
import { BOOK_KINDS, book, bookAll, bookShare, checkBook, found, markFound, resetBookCache } from '../src/book.js';
import { COMBOS, ENEMIES, ENEMY_TIPS, GUNS, ITEMS } from '../src/data.js';

import { inSandbox, setSandbox } from '../src/save.js';

describe('collection book', () => {
  beforeEach(() => resetBookCache());

  it('starts empty and remembers what is marked', () => {
    expect(bookShare()).toBe(0);
    expect(found('guns', 'sparkplug')).toBe(false);
    expect(markFound('guns', 'sparkplug')).toBe(true);
    expect(markFound('guns', 'sparkplug')).toBe(false); // not new the second time
    expect(found('guns', 'sparkplug')).toBe(true);
    expect(book().guns).toEqual(['sparkplug']);
    expect(bookShare()).toBeGreaterThan(0);
  });

  it('will not take something that does not exist, or put it in the wrong page', () => {
    expect(markFound('guns', 'nope')).toBe(false);
    expect(markFound('guns', 'boots')).toBe(false); // an item, not a gun
    expect(markFound('enemies', '__proto__')).toBe(false);
    expect(book().guns).toEqual([]);
  });

  it('covers every gun, item, combo and enemy', () => {
    expect(bookAll('guns')).toHaveLength(Object.keys(GUNS).length);
    expect(bookAll('items')).toHaveLength(Object.keys(ITEMS).length);
    expect(bookAll('combos')).toHaveLength(Object.keys(COMBOS).length);
    expect(bookAll('enemies')).toHaveLength(Object.keys(ENEMIES).length);
  });

  it('cleans up whatever was in storage', () => {
    const b = checkBook({
      guns: ['sparkplug', 'sparkplug', 'nope', 7, null],
      items: 'boots',
      combos: ['livewire'],
      enemies: ['scuttler', 'constructor'],
      extra: ['x'],
    });
    expect(b).toEqual({ guns: ['sparkplug'], items: [], combos: ['livewire'], enemies: ['scuttler'] });
    for (const junk of [null, 5, 'text', [], { guns: {} }]) {
      const clean = checkBook(junk);
      for (const kind of BOOK_KINDS) expect(clean[kind]).toEqual([]);
    }
  });

  it('has a short note for every enemy', () => {
    for (const id of Object.keys(ENEMIES)) {
      expect(ENEMY_TIPS[id], id).toBeDefined();
      expect(ENEMY_TIPS[id].length, id).toBeLessThan(125);
    }
    for (const id of Object.keys(ENEMY_TIPS)) expect(ENEMIES[id], id).toBeDefined();
  });

  it('writes nothing while you are in the test room', () => {
    setSandbox(true);
    expect(inSandbox()).toBe(true);
    expect(markFound('guns', 'sparkplug')).toBe(false);
    expect(book().guns).toEqual([]);
    setSandbox(false);
    expect(markFound('guns', 'sparkplug')).toBe(true);
  });
});

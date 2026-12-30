// The run in progress, kept in the browser so a page refresh does not throw it away.
// What is stored: the level you are on and what you carry. The level itself is rebuilt when you come back.
// Everything read back is checked against the game's own tables, because saved data can be edited by hand.

import { GUNS, ITEMS, COMBOS, ENEMIES, GAMES, STORY, VISITOR_WEIGHT } from './data.js';
import type { GunSlot, RunCarry, RunStats, SpareGadget } from './types.js';

const KEY = 'scrapvault.run';

export interface SavedRun {
  floor: number;
  carry: RunCarry;
}

const num = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null;
const obj = (v: unknown): Record<string, unknown> | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
/** A list of ids that all exist in a table, or null. */
const ids = (v: unknown, table: Record<string, unknown>, max = 200): string[] | null =>
  Array.isArray(v) && v.length <= max && v.every((id) => typeof id === 'string' && Object.hasOwn(table, id))
    ? (v as string[])
    : null;

function gun(v: unknown): GunSlot | null {
  const o = obj(v);
  if (!o || typeof o.id !== 'string' || !Object.hasOwn(GUNS, o.id)) return null;
  const def = GUNS[o.id];
  const clip = num(o.clip, 0, 9999);
  // a gun that never runs dry has "infinite" ammo, which JSON stores as null
  const ammo = def.ammo === Infinity ? Infinity : num(o.ammo, 0, 99999);
  const lvl = o.lvl === undefined ? 0 : num(o.lvl, 0, 20);
  if (clip === null || ammo === null || lvl === null) return null;
  return { id: o.id, clip, ammo, lvl };
}

function spare(v: unknown): SpareGadget | null | undefined {
  if (v === null || v === undefined) return null;
  const o = obj(v);
  if (!o || typeof o.id !== 'string' || !Object.hasOwn(ITEMS, o.id) || !ITEMS[o.id].use) return undefined;
  const cd = num(o.cd, 0, 9999),
    max = num(o.max, 0, 9999);
  return cd === null || max === null ? undefined : { id: o.id, cd, max };
}

function stats(v: unknown): RunStats | null {
  const o = obj(v);
  if (!o) return null;
  const kills = num(o.kills, 0, 1e7),
    time = num(o.time, 0, 1e7),
    spins = num(o.spins, 0, 1e7),
    chests = num(o.chests, 0, 1e7),
    rooms = num(o.rooms, 0, 1e7);
  if (kills === null || time === null || spins === null || chests === null || rooms === null) return null;
  const out: RunStats = { kills, time, spins, chests, rooms };
  const grazes = num(o.grazes, 0, 1e7);
  if (grazes !== null) out.grazes = grazes;
  const freed = num(o.freed, 0, 1000);
  if (freed !== null) out.freed = freed;
  return out;
}

/** Checks a saved run. Returns a clean copy, or null if anything in it is not what the game would have written. */
export function checkRun(v: unknown): SavedRun | null {
  const o = obj(v),
    c = o && obj(o.carry);
  if (!o || !c) return null;
  const floor = num(o.floor, 1, STORY.under);
  if (floor === null || !Number.isInteger(floor)) return null;

  const maxHp = num(c.maxHp, 2, 200),
    hp = num(c.hp, 1, 200),
    keys = num(c.keys, 0, 9999),
    scrap = num(c.scrap, 0, 999999),
    emps = num(c.emps, 0, 9999),
    cur = num(c.cur, 0, 99),
    sevenCount = num(c.sevenCount ?? 0, 0, 1e6),
    graze = num(c.graze ?? 0, 0, 1e6),
    gadgetCd = num(c.gadgetCd ?? 0, 0, 9999);
  if (
    maxHp === null ||
    hp === null ||
    keys === null ||
    scrap === null ||
    emps === null ||
    cur === null ||
    sevenCount === null ||
    graze === null ||
    gadgetCd === null
  )
    return null;

  if (!Array.isArray(c.guns) || c.guns.length < 1 || c.guns.length > 60) return null;
  const guns: GunSlot[] = [];
  for (const g of c.guns) {
    const slot = gun(g);
    if (!slot || guns.some((have) => have.id === slot.id)) return null;
    guns.push(slot);
  }
  if (!Number.isInteger(cur) || cur >= guns.length) return null;

  const items = ids(c.items, ITEMS),
    combos = ids(c.combos, COMBOS),
    claimed = ids(c.claimed ?? c.items, ITEMS),
    bossOrder = ids(c.bossOrder, ENEMIES, 20),
    shopSeen = ids(c.shopSeen ?? [], { ...GUNS, ...ITEMS }, 400),
    met = ids(c.met ?? [], VISITOR_WEIGHT, 20),
    said = ids(c.said ?? [], STORY.react, 40),
    games = ids(c.games ?? [], GAMES, 20),
    st = stats(c.stats),
    gadget2 = spare(c.gadget2);
  if (
    !items ||
    !combos ||
    !claimed ||
    !bossOrder ||
    !shopSeen ||
    !met ||
    !said ||
    !games ||
    !st ||
    gadget2 === undefined
  )
    return null;
  if (items.some((id) => ITEMS[id].use)) return null; // gadgets live in the gadget slots, not the item list

  let gadget: string | null = null;
  if (c.gadget !== null && c.gadget !== undefined) {
    if (typeof c.gadget !== 'string' || !Object.hasOwn(ITEMS, c.gadget) || !ITEMS[c.gadget].use) return null;
    gadget = c.gadget;
  }
  if (!gadget && gadget2) return null;

  return {
    floor,
    carry: {
      maxHp,
      hp: Math.min(hp, maxHp),
      keys,
      scrap,
      emps,
      cur,
      guns,
      items,
      combos,
      stats: st,
      sevenCount,
      graze,
      gadget,
      gadgetCd,
      gadget2,
      claimed,
      bossOrder,
      shopSeen,
      met,
      said,
      games,
    },
  };
}

// The test room gives you anything you like, so nothing that happens there may be kept:
// not the run, not the best level, not the collection book.
let sandbox = false;
export function setSandbox(on: boolean): void {
  sandbox = on;
}
export function inSandbox(): boolean {
  return sandbox;
}

export function saveRun(floor: number, carry: RunCarry): void {
  if (sandbox) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ floor, carry }));
  } catch {
    /* storage may be off or full: the run just is not kept */
  }
}

export function loadRun(): SavedRun | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? checkRun(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function clearRun(): void {
  if (sandbox) return; // the real run waits on the title screen
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

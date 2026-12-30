import { describe, expect, it } from 'vitest';
import { checkRun } from '../src/save.js';
import { GUNS } from '../src/data.js';

/** A run as the game writes it, after a trip through JSON (which turns endless ammo into null). */
function sample(): { floor: number; carry: Record<string, unknown> } {
  return JSON.parse(
    JSON.stringify({
      floor: 3,
      carry: {
        maxHp: 8,
        hp: 5,
        keys: 2,
        scrap: 77,
        emps: 2,
        cur: 1,
        guns: [
          { id: 'sparkplug', clip: 8, ammo: Infinity, lvl: 0 },
          { id: 'scatter', clip: 6, ammo: 96, lvl: 1 },
        ],
        items: ['boosters', 'heartcell'],
        combos: [],
        stats: { kills: 40, time: 300, spins: 2, chests: 3, rooms: 9 },
        sevenCount: 0,
        graze: 4,
        gadget: 'cryo',
        gadgetCd: 0,
        gadget2: { id: 'blink', cd: 3, max: 8 },
        claimed: ['boosters', 'heartcell'],
        bossOrder: ['boss', 'boss2', 'boss4', 'boss5', 'boss6', 'boss7'],
        shopSeen: ['scatter', 'boosters'],
        met: ['clamp'],
        said: ['pit', 'low'],
        games: ['range', 'claw'],
      },
    }),
  );
}

describe('saved runs', () => {
  it('still takes a run saved before there were game rooms, and refuses a game that does not exist', () => {
    const old = sample();
    delete old.carry.games;
    expect(checkRun(old)!.carry.games).toEqual([]);
    const bad = sample();
    bad.carry.games = ['roulette'];
    expect(checkRun(bad)).toBeNull();
  });

  it('accepts a run in the Scrapyard, the level below the pit', () => {
    const s = sample();
    s.floor = 6;
    expect(checkRun(s)!.floor).toBe(6);
    s.floor = 7;
    expect(checkRun(s)).toBeNull();
  });

  it('accepts a run the game wrote, and gives endless guns their ammo back', () => {
    const run = checkRun(sample());
    expect(run).not.toBeNull();
    expect(run!.floor).toBe(3);
    expect(run!.carry.guns[0].ammo).toBe(Infinity);
    expect(run!.carry.guns[1].ammo).toBe(96);
    expect(run!.carry.gadget2).toEqual({ id: 'blink', cd: 3, max: 8 });
    expect(run!.carry.games).toEqual(['range', 'claw']);
    expect(run!.carry.met).toEqual(['clamp']);
    expect(run!.carry.said).toEqual(['pit', 'low']);
  });

  it('never hands endless ammo to a gun that should run dry', () => {
    const s = sample();
    (s.carry.guns as { ammo: unknown }[])[1].ammo = null;
    expect(GUNS.scatter.ammo).not.toBe(Infinity);
    expect(checkRun(s)).toBeNull();
  });

  const bad: [string, (s: ReturnType<typeof sample>) => void][] = [
    ['a level past the last one', (s) => (s.floor = 9)],
    ['a level that is not a whole number', (s) => (s.floor = 2.5)],
    ['a gun that does not exist', (s) => (s.carry.guns as unknown[]).push({ id: 'nope', clip: 1, ammo: 1 })],
    ['the same gun twice', (s) => (s.carry.guns as unknown[]).push({ id: 'scatter', clip: 6, ammo: 96 })],
    ['no guns', (s) => (s.carry.guns = [])],
    ['an item that does not exist', (s) => (s.carry.items = ['__proto__'])],
    ['a gadget in the item list', (s) => (s.carry.items = ['cryo'])],
    ['an item in the gadget slot', (s) => (s.carry.gadget = 'boosters')],
    ['a boss that does not exist', (s) => (s.carry.bossOrder = ['nobody'])],
    ['health that is not a number', (s) => (s.carry.hp = '5')],
    ['negative scrap', (s) => (s.carry.scrap = -1)],
    ['a current gun that is out of range', (s) => (s.carry.cur = 7)],
    ['missing stats', (s) => delete s.carry.stats],
    ['a visitor that does not exist', (s) => (s.carry.met = ['nobody'])],
    ['a Spark line that does not exist', (s) => (s.carry.said = ['nothing'])],
  ];
  for (const [name, edit] of bad)
    it('rejects ' + name, () => {
      const s = sample();
      edit(s);
      expect(checkRun(s)).toBeNull();
    });

  it('rejects things that are not runs at all', () => {
    for (const v of [null, 3, 'x', [], {}, { floor: 1 }, { floor: 1, carry: [] }]) expect(checkRun(v)).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/data.js';
import { generateFloor } from '../src/dungeon.js';
import type { Level, Room } from '../src/types.js';

const FLOOR = 1; // grid value of a walkable tile
const SEEDS = 150;

/** Every level the tests look at: `SEEDS` seeds spread over the five floors and the Scrapyard below them. */
const levels: { seed: number; floor: number; level: Level }[] = [];
for (let seed = 1; seed <= SEEDS; seed++) {
  const floor = 1 + (seed % 6);
  levels.push({ seed, floor, level: generateFloor(mulberry32(seed), floor) });
}

/** Tiles reachable on foot from the start room without crossing a hole. */
function walkable(level: Level): Uint8Array {
  const { W, H, grid, pit } = level;
  const ok = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < W && y < H && grid[y * W + x] === FLOOR && !pit[y * W + x];
  const start = level.rooms[0];
  const seen = new Uint8Array(W * H);
  const queue: [number, number][] = [[start.mx, start.my]];
  seen[start.my * W + start.mx] = 1;
  while (queue.length) {
    const [x, y] = queue.pop()!;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = x + dx;
      const ny = y + dy;
      if (ok(nx, ny) && !seen[ny * W + nx]) {
        seen[ny * W + nx] = 1;
        queue.push([nx, ny]);
      }
    }
  }
  return seen;
}

const tiles = (r: Room): [number, number][] => {
  const out: [number, number][] = [];
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) out.push([x, y]);
  return out;
};

describe('level generator', () => {
  it('is deterministic for a seed', () => {
    const a = generateFloor(mulberry32(7), 2);
    const b = generateFloor(mulberry32(7), 2);
    expect(Array.from(a.grid)).toEqual(Array.from(b.grid));
    expect(Array.from(a.pit)).toEqual(Array.from(b.pit));
    expect(a.rooms.map((r) => [r.type, r.x, r.y, r.w, r.h])).toEqual(b.rooms.map((r) => [r.type, r.x, r.y, r.w, r.h]));
  });

  it('starts in a start room and has exactly one boss room, a shop and a treasure room', () => {
    for (const { seed, level } of levels) {
      const count = (type: string) => level.rooms.filter((r) => r.type === type).length;
      expect(level.rooms[0].type, `seed ${seed}`).toBe('start');
      expect(count('start'), `seed ${seed}`).toBe(1);
      expect(count('boss'), `seed ${seed}`).toBe(1);
      expect(count('shop'), `seed ${seed}`).toBeGreaterThanOrEqual(1);
      expect(count('treasure'), `seed ${seed}`).toBeGreaterThanOrEqual(1);
    }
  });

  it('has at most one hidden room and one laser vault, each with one door', () => {
    let hidden = 0,
      vaults = 0;
    for (const { seed, floor, level } of levels) {
      for (const type of ['secret', 'trap'] as const) {
        const list = level.rooms.filter((r) => r.type === type);
        expect(list.length, `seed ${seed}`).toBeLessThanOrEqual(1);
        for (const r of list) {
          expect(r.doors, `seed ${seed}`).toHaveLength(1);
          expect(r.state, `seed ${seed}`).toBe('cleared');
          expect(['boss', 'game', 'secret', 'trap'], `seed ${seed}`).not.toContain(level.rooms[r.links[0]].type);
          if (type === 'trap') expect(floor, `seed ${seed}`).toBeGreaterThanOrEqual(2);
        }
        if (type === 'secret') hidden += list.length;
        else vaults += list.length;
      }
    }
    expect(hidden).toBeGreaterThan(0);
    expect(vaults).toBeGreaterThan(0);
  });

  it('has at most one game room, empty of crates and holes, and nearly always one on level 1', () => {
    let first = 0,
      firstLevels = 0;
    for (const { seed, floor, level } of levels) {
      const games = level.rooms.filter((r) => r.type === 'game');
      expect(games.length, `seed ${seed}`).toBeLessThanOrEqual(1);
      for (const r of games) {
        expect(r.props, `seed ${seed}`).toEqual([]);
        expect(r.state, `seed ${seed}`).toBe('cleared'); // the doors only shut when you start a game
        expect(r.doors, `seed ${seed}`).toHaveLength(1);
      }
      if (floor === 1) {
        firstLevels++;
        first += games.length;
      }
    }
    expect(first / firstLevels).toBeGreaterThan(0.9);
  });

  it('keeps every room inside the map', () => {
    for (const { seed, level } of levels)
      for (const r of level.rooms) {
        expect(r.x, `seed ${seed}`).toBeGreaterThan(0);
        expect(r.y, `seed ${seed}`).toBeGreaterThan(0);
        expect(r.x + r.w, `seed ${seed}`).toBeLessThan(level.W);
        expect(r.y + r.h, `seed ${seed}`).toBeLessThan(level.H);
      }
  });

  it('lets the player walk to every floor tile of every room', () => {
    for (const { seed, level } of levels) {
      const seen = walkable(level);
      for (const r of level.rooms)
        for (const [x, y] of tiles(r)) {
          const i = y * level.W + x;
          if (level.grid[i] === FLOOR && !level.pit[i])
            expect(seen[i], `seed ${seed} room ${r.id} at ${x},${y}`).toBe(1);
        }
    }
  });

  it('digs holes only into the floor of fighting rooms, never on the lanes through the middle', () => {
    for (const { seed, level } of levels)
      for (const r of level.rooms)
        for (const [x, y] of tiles(r)) {
          const i = y * level.W + x;
          if (!level.pit[i]) continue;
          expect(level.grid[i], `seed ${seed}`).toBe(FLOOR);
          expect(['combat', 'bonus'], `seed ${seed}`).toContain(r.type);
          expect(Math.abs(x - r.mx) <= 1 || Math.abs(y - r.my) <= 1, `seed ${seed} room ${r.id}`).toBe(false);
        }
  });

  it('never stands a crate, a barrel or a conveyor belt on a hole', () => {
    for (const { seed, level } of levels)
      for (const r of level.rooms) {
        for (const p of r.props) expect(level.pit[p.y * level.W + p.x], `seed ${seed}`).toBe(0);
        for (const b of r.belts ?? [])
          for (let x = b.x; x < b.x + b.w; x++) expect(level.pit[b.y * level.W + x], `seed ${seed}`).toBe(0);
      }
  });

  it('keeps holes out of the first rooms of a level', () => {
    for (const { seed, floor, level } of levels) {
      if (floor !== 1) continue;
      for (const r of level.rooms) {
        if (r.depth >= 4) continue;
        const holes = tiles(r).filter(([x, y]) => level.pit[y * level.W + x]).length;
        expect(holes, `seed ${seed} room ${r.id}`).toBe(0);
      }
    }
  });
});

describe('ice sheets', () => {
  it('only Cold Storage (level 4) has ice, and it lies on open floor', () => {
    for (let seed = 1; seed <= 40; seed++) {
      for (const floor of [1, 2, 3, 4, 5]) {
        const L = generateFloor(mulberry32(seed * 977 + floor), floor);
        const n = L.ice.reduce((a, v) => a + v, 0);
        if (floor !== 4) expect(n).toBe(0);
        for (let i = 0; i < L.ice.length; i++)
          if (L.ice[i]) {
            expect(L.grid[i]).toBe(1);
            expect(L.pit[i]).toBe(0);
          }
      }
    }
  });
  it('Cold Storage has ice, but most of the floor is not ice', () => {
    let ice = 0,
      floor = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const L = generateFloor(mulberry32(seed * 31 + 4), 4);
      for (let i = 0; i < L.ice.length; i++) {
        if (L.grid[i] === 1) floor++;
        if (L.ice[i]) ice++;
      }
    }
    expect(ice).toBeGreaterThan(0);
    expect(ice / floor).toBeLessThan(0.5);
  });
});

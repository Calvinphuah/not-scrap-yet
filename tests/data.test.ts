import { describe, expect, it } from 'vitest';
import {
  BOSS_POOL,
  COMBOS,
  ENEMIES,
  GUNS,
  ITEMS,
  RARITY,
  RARITY_ORDER,
  STORY,
  THEMES,
  WILD_POOL,
  bossFor,
  mulberry32,
  rollChestRarity,
} from '../src/data.js';
import { ITEM_ART } from '../src/art.js';
import { ENEMY_ART, GUN_ART, ITEM_MAPS, LEG } from '../src/sprites.js';

describe('data tables', () => {
  it('gives every gun and item a known rarity', () => {
    for (const [id, g] of Object.entries(GUNS)) expect(RARITY[g.rarity], `gun ${id}`).toBeDefined();
    for (const [id, it] of Object.entries(ITEMS)) expect(RARITY[it.rarity], `item ${id}`).toBeDefined();
  });

  it('has no id shared by a gun and an item', () => {
    for (const id of Object.keys(GUNS)) expect(ITEMS[id], id).toBeUndefined();
  });

  it('builds combos only from things that exist', () => {
    for (const [id, c] of Object.entries(COMBOS)) {
      expect(c.req.length, id).toBeGreaterThanOrEqual(2);
      for (const need of c.req) expect(GUNS[need] ?? ITEMS[need], `combo ${id} needs ${need}`).toBeDefined();
    }
  });

  it('only lets real guns into the wild-card pool', () => {
    for (const id of WILD_POOL) expect(GUNS[id], id).toBeDefined();
  });

  it('gives guns sane numbers', () => {
    for (const [id, g] of Object.entries(GUNS)) {
      expect(g.delay, id).toBeGreaterThan(0);
      expect(g.clip, id).toBeGreaterThan(0);
      expect(g.dmg, id).toBeGreaterThan(0);
      expect(g.count, id).toBeGreaterThanOrEqual(1);
    }
  });

  it('names real enemies as the regulars of each level theme', () => {
    expect(THEMES).toHaveLength(STORY.goal);
    for (const t of THEMES) for (const id of t.must) expect(ENEMIES[id], id).toBeDefined();
  });
});

describe('sprites', () => {
  it('draws every gun and item', () => {
    for (const id of Object.keys(GUNS)) expect(GUN_ART[id], `gun ${id}`).toBeDefined();
    for (const id of Object.keys(ITEMS)) expect(ITEM_ART[id] ?? ITEM_MAPS[id], `item ${id}`).toBeDefined();
  });

  it('uses only letters from the palette legend, in rows of equal width', () => {
    const check = (name: string, rows: string[]) => {
      for (const row of rows) {
        expect(row.length, name).toBe(rows[0].length);
        for (const ch of row) if (ch !== '.' && ch !== ' ') expect(LEG[ch], `${name}: "${ch}"`).toBeDefined();
      }
    };
    for (const [id, rows] of Object.entries(GUN_ART)) check('gun ' + id, rows);
    for (const [id, rows] of Object.entries(ITEM_MAPS)) check('item ' + id, rows);
    for (const [id, frames] of Object.entries(ENEMY_ART)) frames.forEach((rows, i) => check(`enemy ${id}#${i}`, rows));
  });
});

describe('bosses', () => {
  it('keeps the pool to real bosses', () => {
    for (const id of BOSS_POOL) expect(ENEMIES[id]?.boss, id).toBe(true);
    expect(ENEMIES.boss3?.boss).toBe(true);
  });

  it('always ends on the Warden and never repeats a guard boss on the way', () => {
    const order = BOSS_POOL.slice().reverse();
    const seen = new Set<string>();
    for (let floor = 1; floor < STORY.goal; floor++) {
      const id = bossFor(floor, order);
      expect(BOSS_POOL).toContain(id);
      expect(seen.has(id)).toBe(false);
      seen.add(id);
    }
    expect(bossFor(STORY.goal, order)).toBe('boss3');
  });
});

describe('random numbers', () => {
  it('repeats exactly for the same seed and stays in [0, 1)', () => {
    const a = mulberry32(1234);
    const b = mulberry32(1234);
    for (let i = 0; i < 500; i++) {
      const v = a();
      expect(v).toBe(b());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('differs between seeds', () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });
});

describe('chest rarity', () => {
  const roll = (kind: string, floor: number, n = 20000) => {
    const rng = mulberry32(99);
    const count: Record<string, number> = {};
    for (let i = 0; i < n; i++) {
      const r = rollChestRarity(rng, kind, false, null, floor);
      count[r] = (count[r] ?? 0) + 1;
    }
    return count;
  };

  it('only gives rarities chests can have', () => {
    for (const kind of ['normal', 'boss', 'bonus', 'premium'])
      for (const r of Object.keys(roll(kind, 3, 2000))) expect(RARITY_ORDER).toContain(r);
  });

  it('keeps legendary rare in ordinary chests', () => {
    const c = roll('normal', 1);
    expect(c.legendary ?? 0).toBeLessThan(20000 * 0.03);
    expect(c.common).toBeGreaterThan(c.rare);
    expect(c.rare).toBeGreaterThan(c.epic);
  });

  it('makes the level 1 big chest Epic or better', () => {
    const c = roll('premium', 1, 5000);
    expect(c.common ?? 0).toBe(0);
    expect(c.rare ?? 0).toBe(0);
  });

  it('gives better chests on deeper levels', () => {
    const share = (floor: number) => {
      const c = roll('normal', floor);
      return ((c.epic ?? 0) + (c.legendary ?? 0)) / 20000;
    };
    expect(share(5)).toBeGreaterThan(share(1));
  });
});

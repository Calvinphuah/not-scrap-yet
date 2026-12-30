import { describe, expect, it } from 'vitest';
import {
  BOSS_POOL,
  COMBOS,
  ENEMIES,
  GUNS,
  ITEMS,
  RARITY,
  RARITY_UP,
  RARITY_ORDER,
  STORY,
  THEMES,
  WILD_POOL,
  bossFor,
  levelName,
  mulberry32,
  pickVisitor,
  pickGame,
  GAMES,
  RANGE_PRIZES,
  rangePrize,
  pressPrize,
  VISITOR_WEIGHT,
  rollChestRarity,
  FORMS,
  FORM_NEED,
  formsFor,
  formOf,
} from '../src/data.js';
import { ITEM_ART } from '../src/art.js';
import { ENEMY_ART, GUN_ART, ITEM_MAPS, LEG, NPC_ART } from '../src/sprites.js';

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
    expect(THEMES).toHaveLength(STORY.under); // five on the way up, and the Scrapyard below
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
    for (const [id, rows] of Object.entries(NPC_ART)) check('npc ' + id, rows);
  });
});

describe('ids', () => {
  it('never uses one id for both a gun and an item (combos name them in one list)', () => {
    for (const id of Object.keys(GUNS)) expect(ITEMS[id], id).toBeUndefined();
  });

  it('builds every combo from real guns and items', () => {
    for (const [id, c] of Object.entries(COMBOS))
      for (const need of c.req) expect(GUNS[need] ?? ITEMS[need], `${id} needs ${need}`).toBeDefined();
  });

  it('gives every enemy two frames that exist', () => {
    const drawn = new Set(Object.keys(ENEMY_ART).flatMap((id) => [id + '0', id + '1']));
    for (const [id, e] of Object.entries(ENEMIES)) {
      expect(e.frames, id).toHaveLength(2);
      if (!e.boss && id !== 'pylon') for (const f of e.frames) expect(drawn.has(f), `${id}: ${f}`).toBe(true);
    }
  });

  it('has art for everyone you can meet', () => {
    for (const id of ['clamp', 'rust', 'cell', 'cage']) expect(NPC_ART[id], id).toBeDefined();
    for (const to of Object.values(RARITY_UP)) expect(Object.values(GUNS).some((g) => g.rarity === to)).toBe(true);
  });
});

describe('visitors', () => {
  it('are rare: under half the levels, never twice in a run, and Rust never on level 1', () => {
    const rng = mulberry32(99);
    let seen = 0,
      rust = 0;
    const RUNS = 2000;
    for (let run = 0; run < RUNS; run++) {
      const met: string[] = [];
      for (let floor = 1; floor <= STORY.goal; floor++) {
        const id = pickVisitor(rng, floor, met);
        if (!id) continue;
        expect(VISITOR_WEIGHT[id], id).toBeDefined();
        expect(met).not.toContain(id);
        if (id === 'rust') expect(floor).toBeGreaterThan(1);
        met.push(id);
      }
      seen += met.length;
      if (met.includes('rust')) rust++;
    }
    expect(seen / RUNS).toBeGreaterThan(1);
    expect(seen / RUNS).toBeLessThan(2.4);
    expect(rust / RUNS).toBeLessThan(0.6); // Rust is in fewer than six runs out of ten
  });
});

describe('game rooms', () => {
  it('shows all three games before one comes back, and never the same one twice in a row', () => {
    const rng = mulberry32(5);
    for (let run = 0; run < 200; run++) {
      const played: string[] = [];
      for (let i = 0; i < 5; i++) played.push(pickGame(rng, played));
      expect(new Set(played.slice(0, 3)).size).toBe(Object.keys(GAMES).length);
      for (let i = 1; i < 5; i++) expect(played[i]).not.toBe(played[i - 1]);
    }
  });
  it('gives better prizes for better play, and never a legendary', () => {
    expect(rangePrize(0)).toBeNull();
    expect(RANGE_PRIZES.map(([need]) => rangePrize(need))).toEqual(['epic', 'rare', 'common']);
    expect(rangePrize(RANGE_PRIZES[2][0] - 1)).toBeNull();
    expect(rangePrize(999)).toBe('epic');
    expect([0, 1, 2, 3].map(pressPrize)).toEqual(['epic', 'rare', 'common', null]);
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

  it('keeps the Scrap King for the level below the pit', () => {
    expect(STORY.under).toBe(STORY.goal + 1);
    expect(bossFor(STORY.under, BOSS_POOL)).toBe('king');
    expect(ENEMIES.king.boss).toBe(true);
    expect(BOSS_POOL).not.toContain('king');
    expect(STORY.floors[STORY.under - 1]).toBe('THE SCRAPYARD');
    expect(levelName(3)).toBe('LEVEL 3 / 5');
    expect(levelName(STORY.under)).toBe('THE SCRAPYARD');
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
      const r = rollChestRarity(rng, kind, 0, null, floor);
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

  it('builds transformations out of real guns and items', () => {
    for (const [id, f] of Object.entries(FORMS)) {
      expect(f.of.length, id).toBeGreaterThanOrEqual(FORM_NEED + 2); // room to choose
      for (const part of f.of) expect(GUNS[part] || ITEMS[part], id + ' needs ' + part).toBeDefined();
    }
    // nothing sits in two families
    const all = Object.values(FORMS).flatMap((f) => f.of);
    expect(new Set(all).size).toBe(all.length);
    expect(formsFor((x) => ['hotsauce', 'hotloads'].includes(x))).toEqual([]);
    expect(formsFor((x) => ['hotsauce', 'hotloads', 'ember'].includes(x))).toEqual(['furnace']);
    expect(formOf('pup')).toBe('packleader');
    expect(formOf('sparkplug')).toBeNull();
  });

  it('makes chests better with each lucky thing, and stops at two', () => {
    const good = (lucky: number) => {
      const rng = mulberry32(7);
      let n = 0;
      for (let i = 0; i < 4000; i++)
        if (['epic', 'legendary'].includes(rollChestRarity(rng, 'normal', lucky, null, 1))) n++;
      return n;
    };
    expect(good(1)).toBeGreaterThan(good(0) * 1.3);
    expect(good(2)).toBeGreaterThan(good(1) * 1.3);
    expect(good(3)).toBe(good(2));
  });
});

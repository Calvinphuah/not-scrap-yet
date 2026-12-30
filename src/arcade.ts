// Game rooms: a side room with one game in it. Winning gives a prize, losing never costs health.
//   The Claw      steer by timing: press to drop the claw on the prize you want
//   Target Range  shoot as many targets as you can before the time is up. Ammo is on the house
//   Stress Test   dodge for half a minute. Three hits and you are out

import { CLAW_WIDTH, D, GAMES, GUNS, ITEMS, RARITY, TILE, itemIcon, pressPrize, rangePrize } from './data.js';
import { spawnEnemy } from './enemies.js';
import { setIntensity, sfx } from './audio.js';
import { ptext } from './ptext.js';
import type { Enemy, Image, Interact, RarityId, Room } from './types.js';
import type { GameScene } from './game.js';

const TAU = Math.PI * 2;
export const RANGE_S = 25;
export const PRESS_S = 30;

/** A game that is running right now with the doors shut. */
export interface Play {
  kind: 'range' | 'press';
  room: Room;
  /** seconds until it begins, then seconds left */
  wait: number;
  t: number;
  total: number;
  score: number;
  strikes: number;
  next: number;
  n: number;
  spin: number;
  /** Stress Test: the order of its patterns, and where the last gap in a wall of shots was */
  order: number[];
  gap: number;
  /** Target Range: what the guns held before, given back afterwards */
  ammo: { gun: { clip: number; ammo: number; out?: boolean }; clip: number; ammo: number }[];
  scrap: number;
  /** Target Range: the gun you held before the round, and the firing line you must stay behind */
  gunWas: number;
  line: number;
  /** Target Range: the fence along that line, and the range gun with the upgrade level it had before */
  fence?: Phaser.GameObjects.Graphics;
  plug?: { lvl?: number };
  plugLvl?: number;
  done: (prize: RarityId | null) => void;
}

const px = (tile: number) => (tile + 0.5) * TILE;

/** Puts the game of this level into its room. Called once when the level is built. */
export function setupArcade(sc: GameScene, r: Room) {
  r.game = sc.gameNow = GAMES[sc.gamePick] ? sc.gamePick : 'claw';
  if (r.game === 'claw') setupClaw(sc, r);
  else if (r.game === 'range') setupRange(sc, r);
  else setupPress(sc, r);
}

function sign(sc: GameScene, x: number, y: number, r: Room) {
  const g = GAMES[r.game!];
  ptext(sc, Math.round(x), Math.round(y), g.name.toUpperCase(), { px: 1, color: g.color })
    .setOrigin(0.5)
    .setDepth(D.OVER);
}
function glow(sc: GameScene, x: number, y: number, tint: number, scale: number, alpha = 0.25) {
  return sc.add.image(x, y, 'glow').setBlendMode('ADD').setTint(tint).setScale(scale).setAlpha(alpha).setDepth(D.POOL);
}
/** Marks floor tiles as solid, for a machine that stands there. 1 stops shots too, 3 lets them through. */
function solid(sc: GameScene, x0: number, y0: number, x1: number, y1: number, v = 1) {
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) if (sc.grid[y * sc.W + x] === 1) sc.block[y * sc.W + x] = v;
}
/** Takes the money for a try. */
function pay(sc: GameScene, n: number): boolean {
  if (sc.player.scrap < n) {
    sc.toast('Not enough scrap. You need ' + (n - sc.player.scrap) + ' more.', '#f5b680');
    sfx('deny');
    return false;
  }
  sc.player.scrap -= n;
  if (n) sfx('buy');
  return true;
}

// ---------------------------------------------------------------- The Claw
interface Prize {
  x: number;
  /** an item id, or one of: scrap, heart, key, emp */
  id: string;
  rarity: RarityId;
  spr: Image;
  glow: Image;
}
export interface Claw {
  cx: number;
  by: number;
  st: 'idle' | 'move' | 'down' | 'up' | 'carry' | 'open';
  t: number;
  x: number;
  y: number;
  dir: number;
  cost: number;
  wins: number;
  prizes: Prize[];
  held: Prize | null;
  /** the claw only just caught it: it will slip on the way up */
  slip: boolean;
  spr: Image;
  cable: Image;
  it: Interact;
}
const CLAW_TOP = 53, // height of the rail above the foot of the cabinet
  CLAW_LOW = 26,
  HOME = -54,
  LEFT = -40,
  RIGHT = 56;

/** The claw room is an arcade: a rug, a row of old cabinets along the back wall and a string of lights. Looks only. */
function dressArcade(sc: GameScene, r: Room, cx: number) {
  const g = sc.add.graphics().setDepth(D.DECAL + 1),
    mx = px(r.mx),
    my = px(r.my) + 10,
    rw = 9 * TILE,
    rh = 4 * TILE;
  // the rug
  g.fillStyle(0x2c1c44, 0.9).fillRect(mx - rw / 2, my - rh / 2, rw, rh);
  g.fillStyle(0x6a3f9a, 1);
  g.fillRect(mx - rw / 2, my - rh / 2, rw, 2).fillRect(mx - rw / 2, my + rh / 2 - 2, rw, 2);
  g.fillRect(mx - rw / 2, my - rh / 2, 2, rh).fillRect(mx + rw / 2 - 2, my - rh / 2, 2, rh);
  g.fillStyle(0xcb8dff, 0.45);
  g.fillRect(mx - rw / 2 + 5, my - rh / 2 + 5, rw - 10, 1).fillRect(mx - rw / 2 + 5, my + rh / 2 - 6, rw - 10, 1);
  for (let x = mx - rw / 2 + 16; x < mx + rw / 2 - 12; x += 16) {
    g.fillStyle(0xffd76a, 0.5).fillRect(x, my - 1, 2, 2);
    g.fillStyle(0xcb8dff, 0.35)
      .fillRect(x - 2, my - 1, 2, 2)
      .fillRect(x + 2, my - 1, 2, 2);
    g.fillRect(x, my - 3, 2, 2).fillRect(x, my + 1, 2, 2);
  }
  // old cabinets along the back wall, wherever the claw machine and a door leave room
  const door = r.doors.some((d) => d.dir === 'n'),
    COLS = [0x7ef4ff, 0xff7aa8, 0x8cf08a, 0xffd76a, 0xcb8dff],
    base = (r.y + 1) * TILE + 12;
  let k = 0;
  for (let tx = r.x + 1; tx <= r.x + r.w - 2; tx += 2) {
    const x = px(tx);
    if (Math.abs(x - cx) < 84 || (door && Math.abs(x - mx) < 40)) continue;
    const col = COLS[k++ % COLS.length],
      c = sc.add.graphics().setDepth(base);
    c.fillStyle(0x0b0e16, 0.45).fillRect(x - 8, base - 2, 16, 4);
    c.fillStyle(0x232a3d, 1).fillRect(x - 7, base - 26, 14, 26);
    c.fillStyle(0x161b29, 1).fillRect(x + 4, base - 26, 3, 26);
    c.fillStyle(col, 1).fillRect(x - 6, base - 25, 12, 3);
    c.fillStyle(0x0b0e16, 1).fillRect(x - 5, base - 20, 10, 9);
    c.fillStyle(col, 0.85).fillRect(x - 4, base - 19, 8, 7);
    c.fillStyle(0xffffff, 0.5).fillRect(x - 3, base - 18, 2, 1);
    c.fillStyle(0x3a4460, 1).fillRect(x - 7, base - 10, 14, 3);
    c.fillStyle(0xff4d6d, 1).fillRect(x - 4, base - 12, 1, 2);
    c.fillStyle(0xffd76a, 1).fillRect(x + 1, base - 10, 2, 1);
    c.fillStyle(0xc98a1e, 1).fillRect(x - 1, base - 5, 2, 2);
    solid(sc, tx, r.y, tx, r.y + 1);
    const gl = glow(sc, x, base - 4, col, 1.5, 0.2);
    sc.tweens.add({ targets: gl, alpha: 0.1, duration: 500 + k * 130, yoyo: true, repeat: -1 });
  }
  // a string of coloured bulbs across the back wall
  const y = r.y * TILE - 5,
    s = sc.add.graphics().setDepth(r.y * TILE + 1);
  s.fillStyle(0x0b0e16, 0.9).fillRect(r.x * TILE + 4, y, r.w * TILE - 8, 1);
  for (let x = r.x * TILE + 8, i = 0; x < (r.x + r.w) * TILE - 6; x += 10, i++) {
    s.fillStyle(COLS[i % COLS.length], 1).fillRect(x, y + 1, 2, 2);
    s.fillStyle(COLS[i % COLS.length], 0.25).fillRect(x - 1, y, 4, 4);
  }
}
function setupClaw(sc: GameScene, r: Room) {
  // against the back wall, and out of the way if there is a door in it
  const cx = px(r.mx) - (r.doors.some((d) => d.dir === 'n') ? 5 * TILE : 0),
    by = (r.y + 2) * TILE - 2;
  sc.add.image(cx, by, 'atlas', 'claw_cab').setOrigin(0.5, 1).setDepth(by);
  sc.add
    .image(cx, by, 'atlas', 'claw_glass')
    .setOrigin(0.5, 1)
    .setDepth(by + 0.5);
  glow(sc, cx, by + 2, 0xcb8dff, 3.4, 0.3);
  solid(sc, Math.floor((cx - 62) / TILE), r.y, Math.floor((cx + 62) / TILE), r.y + 1);
  sign(sc, cx, by - 78, r);
  dressArcade(sc, r, cx);
  const c: Claw = {
    cx,
    by,
    st: 'idle',
    t: 0,
    x: cx + HOME,
    y: by - CLAW_TOP,
    dir: 1,
    cost: 8,
    wins: 0,
    prizes: [],
    held: null,
    slip: false,
    spr: sc.add
      .image(0, 0, 'atlas', 'claw0')
      .setOrigin(0.5, 0)
      .setDepth(by + 0.3),
    cable: sc.add
      .image(0, 0, 'atlas', 'px1')
      .setOrigin(0.5, 0)
      .setTint(0xb9c5d9)
      .setDepth(by + 0.25),
    it: null as unknown as Interact,
  };
  // the best thing sits furthest from the chute
  const item = (rarity: RarityId) => {
    const pool = Object.keys(ITEMS).filter(
      (id) =>
        ITEMS[id].rarity === rarity &&
        !sc.player.has(id) &&
        !c.prizes.some((p) => p.id === id) &&
        !sc.shelves.some((s) => s.item.id === id),
    );
    return pool.length ? sc.pickFresh(pool) : null;
  };
  const list: [string, RarityId][] = [];
  for (const rarity of ['common', 'rare', 'epic'] as RarityId[]) {
    const id = item(rarity);
    list.push([id || 'scrap', id ? rarity : 'common']);
  }
  const small = ['heart', 'key', 'scrap', 'emp'].sort(() => Math.random() - 0.5);
  const row: [string, RarityId][] = [[small[0], 'common'], list[0], list[1], [small[1], 'common'], list[2]];
  row.forEach(([id, rarity], i) => {
    const x = cx - 28 + i * 20,
      y = by - 18;
    c.prizes.push({
      x,
      id,
      rarity,
      glow: sc.add
        .image(x, y - 5, 'glow')
        .setBlendMode('ADD')
        .setTint(RARITY[rarity].color)
        .setScale(0.55)
        .setAlpha(0.5)
        .setDepth(by + 0.1),
      spr: sc.add
        .image(x, y, 'atlas', prizeIcon(id))
        .setOrigin(0.5, 1)
        .setDepth(by + 0.2),
    });
  });
  const price = () => c.cost;
  c.it = sc.addInteract({
    x: cx,
    y: by + 10,
    r: 52,
    color: GAMES.claw.color,
    label: () =>
      c.st === 'move'
        ? 'Drop the claw!'
        : c.st !== 'idle'
          ? 'Come on, come on…'
          : 'Play the claw  (' + price() + ' scrap)',
    use: () => {
      if (c.st === 'move') {
        c.st = 'down';
        sfx('charge');
        return;
      }
      if (c.st !== 'idle' || !pay(sc, price())) return;
      c.cost += 4;
      c.st = 'move';
      c.t = 0;
      c.x = cx + LEFT;
      c.dir = 1;
      sfx('tick');
    },
  });
  sc.claw = c;
  placeClaw(c);
}
function prizeIcon(id: string): string {
  if (ITEMS[id] || GUNS[id]) return itemIcon(id);
  return ({ scrap: 'scrap_ic', heart: 'h_full', key: 'key', emp: 'emp' } as Record<string, string>)[id];
}
function placeClaw(c: Claw) {
  c.spr.setPosition(c.x, c.y).setFrame(c.held || c.st === 'up' || c.st === 'carry' ? 'claw1' : 'claw0');
  const top = c.by - 56;
  c.cable.setPosition(c.x, top).setScale(1, Math.max(1, c.y - top));
  if (c.held) {
    c.held.spr.setPosition(c.x, c.y + 17);
    c.held.glow.setPosition(c.x, c.y + 12);
  }
}

function updateClaw(sc: GameScene, c: Claw, dt: number) {
  if (c.st === 'idle') return;
  c.t += dt;
  const pl = sc.player;
  if (c.st === 'move') {
    // faster on deeper levels and after every win
    c.x += c.dir * (62 + sc.floor * 6 + c.wins * 14) * dt;
    if (c.x > c.cx + RIGHT) c.dir = -1;
    else if (c.x < c.cx + LEFT) c.dir = 1;
    c.x = Math.max(c.cx + LEFT, Math.min(c.cx + RIGHT, c.x));
    // walked off, or took ages: it drops by itself
    if (c.t > 14 || Math.hypot(pl.x - c.cx, pl.y - c.by) > 110) c.st = 'down';
  } else if (c.st === 'down') {
    c.y += 74 * dt;
    if (c.y >= c.by - CLAW_LOW - 7) {
      c.y = c.by - CLAW_LOW - 7;
      c.st = 'up';
      sfx('clank');
      let best: Prize | null = null;
      for (const p of c.prizes) if (!best || Math.abs(p.x - c.x) < Math.abs(best.x - c.x)) best = p;
      const off = best ? Math.abs(best.x - c.x) : 99,
        w = best ? CLAW_WIDTH[best.rarity] || 6 : 0;
      if (best && off <= w * 1.9) {
        c.held = best;
        c.slip = off > w; // caught it by the edge
      }
    }
  } else if (c.st === 'up') {
    c.y -= 46 * dt;
    if (c.held && c.slip) {
      c.held.spr.setAngle(Math.sin(c.t * 40) * 9);
      if (c.y < c.by - CLAW_LOW - 18) {
        const p = c.held;
        c.held = null;
        p.spr.setAngle(0);
        sc.tweens.add({ targets: p.spr, x: p.x, y: c.by - 18, duration: 260, ease: 'Bounce.easeOut' });
        p.glow.setPosition(p.x, c.by - 23);
        sfx('lose');
        sc.toast('So close! It slipped.', GAMES.claw.color);
      }
    }
    if (c.y <= c.by - CLAW_TOP) {
      c.y = c.by - CLAW_TOP;
      c.st = 'carry';
      if (!c.held && !c.slip) {
        sfx('lose');
        sc.toast('Nothing but air.', GAMES.claw.color);
      }
      c.slip = false;
    }
  } else if (c.st === 'carry') {
    c.x -= 80 * dt;
    if (c.x <= c.cx + HOME) {
      c.x = c.cx + HOME;
      c.st = 'open';
      c.t = 0;
      const p = c.held;
      c.held = null;
      if (p) {
        c.wins++;
        c.prizes.splice(c.prizes.indexOf(p), 1);
        p.glow.destroy();
        sfx('win');
        sc.tweens.add({
          targets: p.spr,
          y: c.by - 2,
          duration: 260,
          ease: 'Quad.easeIn',
          onComplete: () => {
            p.spr.destroy();
            givePrize(sc, p, c.x + 4, c.by + 12);
          },
        });
      }
    }
  } else if (c.st === 'open' && c.t > 0.45) {
    c.st = 'idle';
    if (!c.prizes.length) {
      sc.removeInteract(c.it);
      sc.toast('You emptied the machine!', GAMES.claw.color);
      sfx('jackpot');
    }
  }
  placeClaw(c);
}
function givePrize(sc: GameScene, p: Prize, x: number, y: number) {
  sc.fx.sparks(x, y - 4, RARITY[p.rarity].color, 12);
  if (ITEMS[p.id] && !sc.player.has(p.id)) sc.grant({ id: p.id });
  else if (p.id === 'scrap' || ITEMS[p.id]) for (let i = 0; i < 10; i++) sc.spawnPickup('scrap', x, y, 2);
  else sc.spawnPickup(p.id, x, y);
}

// ---------------------------------------------------------------- Target Range
const LANES = [2, 4, 6];
function setupRange(sc: GameScene, r: Room) {
  const x0 = r.x * TILE,
    w = r.w * TILE;
  // three rails for the targets, and the mat you stand on
  const g = sc.add.graphics().setDepth(D.DECAL + 1);
  LANES.forEach((l) => {
    const y = (r.y + l) * TILE + 12;
    g.fillStyle(0x141926, 1).fillRect(x0, y, w, 4);
    g.fillStyle(0x5a6680, 1).fillRect(x0, y, w, 1);
    g.fillStyle(0x333b52, 1);
    for (let x = x0 + 4; x < x0 + w; x += 12) g.fillRect(x, y + 1, 2, 3);
  });
  const my = (r.my + 3) * TILE;
  g.fillStyle(0xffd76a, 0.8);
  for (let x = x0 + 24; x < x0 + w - 24; x += 16) if (Math.abs(x + 4 - px(r.mx)) > 48) g.fillRect(x, my - 14, 9, 2);
  const x = px(r.mx),
    y = my + 10;
  startBox(sc, x, y, r, 'range');
}
/** The box with the big button that starts a game. */
function startBox(sc: GameScene, x: number, y: number, r: Room, kind: 'range') {
  const spr = sc.add.image(x, y, 'atlas', 'game_box').setOrigin(0.5, 0.96).setDepth(y);
  sc.add.image(x, y, 'atlas', 'shadow').setDepth(D.SHADOW).setScale(1.3, 1);
  glow(sc, x, y - 4, 0xffd76a, 1.6);
  sign(sc, x, y - 26, r);
  const it = sc.addInteract({
    x,
    y: y - 4,
    r: 24,
    color: GAMES[kind].color,
    label: () => 'Start the Target Range  (10 scrap)',
    use: () => {
      if (!pay(sc, 10)) return;
      begin(sc, r, kind, RANGE_S, (prize) => {
        const n = sc.play!.score;
        if (!prize)
          return sc.toast(
            n + (n === 1 ? ' point' : ' points') + '. Not enough for a prize. Try again?',
            GAMES[kind].color,
          );
        sc.removeInteract(it);
        spr.setTint(0x6a7288);
        award(sc, r, prize, n + ' points!');
      });
    },
  });
}
export function moveTarget(sc: GameScene, e: Enemy, dt: number) {
  e.t += dt;
  e.x += e.laneV! * dt;
  const up = Math.min(1, e.t / 0.18);
  e.spr
    .setPosition(e.x, e.y - e.oy)
    .setScale(1, up)
    .setAngle(Math.sin(e.t * 9 + e.spin) * 4)
    .setDepth(e.y);
  e.shadow.setPosition(e.x, e.y);
  if (e.laneV! > 0 ? e.x > e.laneEnd! : e.x < e.laneEnd!) dropTarget(e);
}
/** Takes a target off the rail without points. */
function dropTarget(e: Enemy) {
  e.dead = true;
  e.spr.destroy();
  e.shadow.destroy();
}
/** A target was hit. */
export function targetDown(sc: GameScene, e: Enemy) {
  e.dead = true;
  e.shadow.destroy();
  const spr = e.spr,
    gold = e.pts! > 1;
  spr.setTintFill(0xffffff);
  sc.time.delayedCall(50, () => spr.active && spr.clearTint());
  sc.tweens.add({
    targets: spr,
    scaleY: 0,
    angle: 0,
    y: e.y,
    duration: 170,
    ease: 'Quad.easeIn',
    onComplete: () => spr.destroy(),
  });
  sfx(gold ? 'coin' : 'clank');
  sc.fx.sparks(e.x, e.y - e.oy, gold ? 0xffd76a : 0xffd0a0, gold ? 10 : 5);
  sc.fx.text(e.x, e.y - e.oy - 10, '+' + e.pts, gold ? '#ffd76a' : '#ffffff', 10, 12, 500);
  if (sc.play) sc.play.score += e.pts!;
}
function rangeStep(sc: GameScene, p: Play, dt: number) {
  p.next -= dt;
  if (p.next > 0 || p.t < 1.2) return;
  // it speeds up as the time runs out
  const k = 1 - p.t / p.total,
    r = p.room;
  p.next = 0.62 - k * 0.2;
  const i = p.n++ % LANES.length,
    dir = i % 2 ? -1 : 1,
    gold = Math.random() < 0.16,
    x0 = r.x * TILE + 10,
    x1 = (r.x + r.w) * TILE - 10;
  const e = spawnEnemy(sc, 'target', dir > 0 ? x0 : x1, (r.y + LANES[i]) * TILE + 14);
  e.t = 0;
  e.hp = e.maxHp = 1;
  e.pts = gold ? 3 : 1;
  e.laneV = dir * (gold ? 118 : 58 + Math.random() * 26 + k * 22);
  e.laneEnd = dir > 0 ? x1 : x0;
  if (gold) {
    e.spr.setFrame('target1');
    e.r = 6;
  }
}

// ---------------------------------------------------------------- Stress Test
function setupPress(sc: GameScene, r: Room) {
  const x = px(r.mx),
    y = (r.my + 1) * TILE + 2;
  const spr = sc.add.image(x, y, 'atlas', 'tester0').setOrigin(0.5, 0.97).setDepth(y);
  sc.add
    .image(x, y - 1, 'atlas', 'shadow')
    .setDepth(D.SHADOW)
    .setScale(3.2, 1.8);
  glow(sc, x, y - 8, 0xff5a6a, 2.4);
  solid(sc, r.mx - 1, r.my, r.mx + 1, r.my, 3); // its own shots have to get out: no safe spot right next to it
  sign(sc, x, y - 46, r);
  sc.tester = spr;
  let tries = 0;
  const cost = () => (tries ? 8 : 0);
  const it = sc.addInteract({
    x,
    y: y - 6,
    r: 38,
    color: GAMES.press.color,
    label: () => 'Take the Stress Test: dodge for 30 seconds' + (cost() ? '  (' + cost() + ' scrap)' : ''),
    use: () => {
      if (!pay(sc, cost())) return;
      tries++;
      begin(sc, r, 'press', PRESS_S, (prize) => {
        const s = sc.play!.strikes;
        spr.setFrame('tester0');
        if (!prize) return sc.toast('Three hits. Test failed. No hard feelings.', GAMES.press.color);
        sc.removeInteract(it);
        spr.setTint(0x6a7288);
        award(sc, r, prize, s ? 'You passed with ' + s + (s > 1 ? ' hits.' : ' hit.') : 'Not one hit!');
      });
    },
  });
}
/** A hit during the Stress Test: a strike, not damage. */
export function strike(sc: GameScene, p: Play) {
  const pl = sc.player;
  p.strikes++;
  pl.invT = 1.3;
  sfx('hurt');
  sc.fx.shake(180, 0.01);
  sc.fx.ring(pl.x, pl.y - 7, 2.2, 0xff4d8d, 260);
  sc.fx.text(pl.x, pl.y - 24, 'HIT ' + p.strikes + ' OF 3', '#ff7a8a', 11, 12, 800);
  sc.bullets.clearEnemy(pl.x, pl.y - 7, 40);
  if (p.strikes >= 3) end(sc, null);
}
function pressStep(sc: GameScene, p: Play, dt: number) {
  const r = p.room,
    f = sc.floor,
    x = px(r.mx),
    y = px(r.my) - 6,
    sp = (74 + f * 6) * sc.bulletMul,
    pl = sc.player,
    x0 = r.x * TILE,
    x1 = (r.x + r.w) * TILE,
    y0 = r.y * TILE,
    y1 = (r.y + r.h) * TILE;
  const shot = (bx: number, by: number, angle: number, speed: number) =>
    sc.bullets.fire({ x: bx, y: by, angle, speed, kind: 'e', friendly: false, life: 9 });
  const part = Math.min(3, Math.floor((p.total - p.t) / (p.total / 4))),
    kind = p.order[part];
  if (part !== p.n) {
    // a short breath between patterns
    p.n = part;
    p.next = 0.9;
    p.gap = 0;
    sfx('charge');
    sc.fx.ring(x, y, 3, 0xff5a6a, 400);
  }
  p.spin += dt;
  p.next -= dt;
  if (p.next > 0 || p.t < 0.6) return;
  if (kind === 0) {
    // a slow spiral
    p.next = 0.13;
    const arms = f >= 3 ? 3 : 2;
    for (let i = 0; i < arms; i++) {
      const a = p.spin * 1.15 + (i * TAU) / arms;
      shot(x + Math.cos(a) * 16, y + Math.sin(a) * 11, a, sp);
    }
  } else if (kind === 1) {
    // a wall of shots with one gap, from the left and the right in turn
    p.next = 2.1 - f * 0.08;
    const fromLeft = Math.floor(p.spin * 10) % 2 === 0,
      last = p.gap || pl.y - 6;
    p.gap = Math.max(y0 + 34, Math.min(y1 - 34, last + (Math.random() - 0.5) * 110));
    for (let by = y0 + 8; by < y1; by += 13)
      if (Math.abs(by - p.gap) > 25) shot(fromLeft ? x0 + 6 : x1 - 6, by, fromLeft ? 0 : Math.PI, sp * 1.05);
    sfx('eshoot');
  } else if (kind === 2) {
    // rings
    p.next = 0.95;
    const n = 13 + f,
      off = Math.random() * TAU;
    for (let i = 0; i < n; i++) {
      const a = off + (i * TAU) / n;
      shot(x + Math.cos(a) * 16, y + Math.sin(a) * 11, a, sp * 1.1);
    }
    sfx('eshoot');
  } else {
    // rain from the back wall
    p.next = 0.115 - f * 0.007;
    shot(x0 + 10 + Math.random() * (x1 - x0 - 20), y0 + 6, Math.PI / 2 + (Math.random() - 0.5) * 0.25, sp * 1.25);
  }
}

// ---------------------------------------------------------------- shared by the two timed games
function begin(sc: GameScene, r: Room, kind: Play['kind'], secs: number, done: Play['done']) {
  const pl = sc.player;
  r.state = 'active';
  sc.activeRoom = r;
  sc.closeGates(r);
  setIntensity(1);
  sc.play = {
    kind,
    room: r,
    wait: 2.4,
    t: secs,
    total: secs,
    score: 0,
    strikes: 0,
    next: 0,
    n: kind === 'press' ? -1 : 0,
    spin: Math.random() * TAU,
    order: [0, 1, 2, 3].sort(() => Math.random() - 0.5),
    gap: 0,
    ammo: pl.guns.map((gun) => ({ gun, clip: gun.clip, ammo: gun.ammo })),
    scrap: pl.scrap,
    gunWas: pl.cur,
    line: (r.my + 3) * TILE - 4,
    done,
  };
  if (sc.tester && kind === 'press') sc.tester.setFrame('tester1');
  sc.toast('');
  // the same for everyone: the Sparkplug, which never needs a reload here, from behind the line.
  // What you held, and the ammo in it, comes back at the end.
  if (kind === 'range') {
    for (const gun of pl.guns) {
      gun.ammo = GUNS[gun.id].ammo;
      if (!gun.out) gun.clip = pl.clipSize(gun.id);
    }
    const plug = pl.guns.findIndex((gun) => gun.id === 'sparkplug'),
      p = sc.play;
    if (plug >= 0) {
      // your upgrades still count: the range gun borrows the level of the gun you were holding
      const mine = pl.guns[plug];
      p.plug = mine;
      p.plugLvl = mine.lvl;
      mine.lvl = Math.max(mine.lvl || 0, pl.gun.lvl || 0);
      pl.switchTo(plug, true);
    }
    // a fence comes up along the line, so it is plain where you have to stay
    const x0 = r.x * TILE + 6,
      x1 = (r.x + r.w) * TILE - 6,
      g = sc.add.graphics().setPosition(0, p.line - 9);
    g.setDepth(p.line - 9);
    g.fillStyle(0x0b0e16, 0.5).fillRect(x0, 0, x1 - x0, 2);
    g.fillStyle(0x333b52, 1).fillRect(x0, -9, x1 - x0, 2);
    g.fillStyle(0x8a94ad, 1).fillRect(x0, -9, x1 - x0, 1);
    g.fillStyle(0x333b52, 1).fillRect(x0, -4, x1 - x0, 2);
    for (let x = x0; x <= x1 - 3; x += 16) {
      g.fillStyle(0x5a6680, 1).fillRect(x, -12, 3, 13);
      g.fillStyle(0xffd76a, 1).fillRect(x, -13, 3, 2);
    }
    g.setScale(1, 0);
    sc.tweens.add({ targets: g, scaleY: 1, duration: 260, ease: 'Back.easeOut' });
    p.fence = g;
    sfx('door');
    sc.toast('Shoot from behind the fence.  Range gun: no reloading', GAMES.range.color);
  }
}
function end(sc: GameScene, prize: RarityId | null) {
  const p = sc.play!,
    pl = sc.player;
  for (const e of sc.enemies) if (!e.dead && e.type === 'target') dropTarget(e);
  sc.bullets.clearEnemy(pl.x, pl.y, 99999);
  if (p.kind === 'range') {
    if (p.plug) p.plug.lvl = p.plugLvl;
    const fence = p.fence;
    if (fence) sc.tweens.add({ targets: fence, scaleY: 0, duration: 200, onComplete: () => fence.destroy() });
    pl.switchTo(p.gunWas, true);
    // the ammo was on the house
    for (const a of p.ammo) {
      if (!a.gun.out) a.gun.clip = a.clip;
      a.gun.ammo = a.ammo;
    }
    pl.scrap = Math.max(pl.scrap, p.scrap);
  }
  p.room.state = 'cleared';
  sc.activeRoom = null;
  sc.openGates(p.room);
  setIntensity(0);
  sfx(prize ? 'jackpot' : 'lose');
  sfx('door');
  p.done(prize);
  sc.play = null;
}
function award(sc: GameScene, r: Room, prize: RarityId, line: string) {
  const s = sc.freeSpotNear(px(r.mx) + (r.game === 'press' ? 44 : 34), px(r.my) + 18);
  sc.spawnChest(s.x, s.y, prize, true);
  sc.fx.sparks(s.x, s.y - 10, RARITY[prize].color, 20);
  sc.toast(line + '  You win a ' + RARITY[prize].chest + '.', GAMES[r.game!].color);
}

export function updateArcade(sc: GameScene, dt: number) {
  if (sc.claw) updateClaw(sc, sc.claw, dt);
  const p = sc.play;
  if (!p || sc.over) return;
  if (p.kind === 'range') {
    // nobody walks up to the targets, and the range gun never runs dry
    const pl = sc.player,
      gun = pl.gun;
    if (pl.y < p.line) {
      pl.y = p.line;
      if (pl.vy < 0) pl.vy = 0;
    }
    if (!gun.out) gun.clip = pl.clipSize(gun.id);
    pl.reloadT = 0;
  }
  if (p.wait > 0) {
    const a = Math.ceil(p.wait / 0.8);
    p.wait -= dt;
    const b = Math.ceil(p.wait / 0.8);
    if (a !== b || p.wait + dt >= 2.4) sfx(b > 0 ? 'tick' : 'whistle');
    return;
  }
  const before = Math.ceil(p.t);
  p.t -= dt;
  if (Math.ceil(p.t) !== before && p.t <= 5 && p.t > 0) sfx('tick');
  if (p.t <= 0) {
    end(sc, p.kind === 'range' ? rangePrize(p.score) : pressPrize(p.strikes));
    return;
  }
  if (p.kind === 'range') rangeStep(sc, p, dt);
  else pressStep(sc, p, dt);
}

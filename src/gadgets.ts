// Gadgets that stay in the room for a while: the Junk Mech you climb into, wind-up mice, and paper copies of you.

import type Phaser from 'phaser';
import { sfx } from './audio.js';
import type { GameScene } from './game.js';
import type { Enemy } from './types.js';

type Image = Phaser.GameObjects.Image;

// ---------------------------------------------------------------- Junk Mech
export const MECH_S = 8;

/** Climb in: nothing can hurt you, you cannot roll, and holding fire empties the rocket pods. */
export function startMech(sc: GameScene) {
  const p = sc.player;
  p.mechT = p.combos.has('fulltank') ? 12 : MECH_S;
  p.mechCd = 0.35;
  p.rolling = false;
  p.reloadT = 0;
  p.chargeT = 0;
  if (!p.mechSpr) p.mechSpr = sc.add.image(p.x, p.y, 'atlas', 'mech0').setOrigin(0.5, 1);
  p.mechSpr.setVisible(true);
  sc.fx.puff(p.x, p.y - 8, 0xb9c5d9, 8);
  sc.fx.ring(p.x, p.y - 8, 5, 0xffd76a, 360);
  sc.fx.shake(200, 0.008);
  sfx('door');
}

/** Climb out. The mech falls apart and shoves everything near it away. */
export function endMech(sc: GameScene, quiet?: boolean) {
  const p = sc.player;
  p.mechT = 0;
  if (p.mechSpr) p.mechSpr.setVisible(false);
  if (quiet) return;
  if (sc.pitAt(p.x, p.y - 3)) {
    // it was holding you up over a hole: land beside it
    const s = sc.freeSpotNear(p.x, p.y);
    p.x = s.x;
    p.y = s.y;
  }
  p.invT = Math.max(p.invT, 0.9);
  sc.explode(p.x, p.y - 8, 40, 30 * p.dmgMul, true, null);
  sc.fx.chips(p.x, p.y - 8, 0xd4824a, 14);
  sc.fx.chips(p.x, p.y - 8, 0xb9c5d9, 10);
}

export function updateMech(sc: GameScene, dt: number, fire: boolean) {
  const p = sc.player;
  p.mechT -= dt;
  if (p.mechT <= 0) {
    endMech(sc);
    return;
  }
  sc.bullets.clearEnemy(p.x, p.y - 10, 18); // enemy shots break on the hull
  // small enemies get walked over
  const now = sc.time.now;
  for (const e of sc.enemies) {
    if (e.dead || !e.live || e.def.boss || now - (e.crushAt || 0) < 400) continue;
    const dx = e.x - p.x,
      dy = e.y - p.y,
      d = Math.hypot(dx, dy) || 1;
    if (d > e.r + 14) continue;
    e.crushAt = now;
    if (e.type !== 'pylon' && e.type !== 'sprinkler') {
      e.kx += (dx / d) * 150;
      e.ky += (dy / d) * 150;
    }
    sfx('thump');
    sc.hitEnemy(e, 14 * p.dmgMul, null, true);
  }
  p.mechCd -= dt;
  if (!fire || p.mechCd > 0) return;
  // one rocket from each shoulder in turn
  p.mechCd = 0.1 / p.fireMul;
  p.mechSide = -p.mechSide;
  const inp = sc.inp,
    x = p.x + p.mechSide * 12,
    y = p.y - 24,
    a = (inp.usingPad ? p.aim : Math.atan2(inp.aimY - y, inp.aimX - x)) + (Math.random() - 0.5) * 0.16;
  sc.bullets.fire({
    x,
    y,
    angle: a,
    speed: 270,
    kind: 'rocket',
    friendly: true,
    dmg: 2 * p.dmgMul,
    explode: 17,
    exDmg: 5 * p.dmgMul,
    life: 1.3,
    homing: 1.6,
    burn: p.mods.sauce ? 2 : 0,
    chill: p.mods.freezer ? 0.6 : 0,
  });
  sc.fx.muzzle(x, y, a, 0xffb040, 0.8);
  sc.fx.puff(x - Math.cos(a) * 4, y - Math.sin(a) * 4, 0x8a93a8, 1);
  sc.fx.shake(40, 0.002);
  sfx('rocket');
}

export function drawMech(sc: GameScene) {
  const p = sc.player,
    spr = p.mechSpr;
  if (!spr) return;
  const step = p.walkT > 0 ? Math.floor(p.walkT * 5) % 2 : 0;
  if (step !== p.mechStep) {
    p.mechStep = step;
    if (p.walkT > 0) {
      sc.fx.dustAt(p.x + (step ? 6 : -6), p.y, 2);
      sfx('step');
    }
  }
  // it flickers for the last second and a half, so the end is no surprise
  const low = p.mechT < 1.5 && Math.floor(p.mechT * 10) % 2 === 0;
  spr
    .setFrame('mech' + step)
    .setPosition(Math.round(p.x * 2) / 2, Math.round(p.y * 2) / 2 + 2)
    .setFlipX(Math.cos(p.aim) < 0)
    .setDepth(p.y + 0.3)
    .setAlpha(low ? 0.55 : 1);
  p.shadow.setScale(2.1, 1.5);
  // time left, above the cockpit
  const w = 26,
    x0 = p.x - w / 2,
    y0 = p.y - 40,
    k = p.mechT / (p.combos.has('fulltank') ? 12 : MECH_S);
  p.bar.fillStyle(0x0b0e16, 0.9).fillRect(x0 - 1, y0 - 1, w + 2, 4);
  p.bar.fillStyle(k < 0.25 ? 0xff5a6a : 0xffd76a, 1).fillRect(x0, y0, w * k, 2);
}

// ---------------------------------------------------------------- Wind-up Mouse
export interface Mouse {
  x: number;
  y: number;
  t: number;
  tgt: Enemy | null;
  spr: Image;
}

export function releaseMice(sc: GameScene) {
  const p = sc.player,
    n = p.combos.has('mice') ? 3 : 1;
  for (let i = 0; i < n; i++) {
    const a = p.aim + (i - (n - 1) / 2) * 0.8,
      hx = p.x + Math.cos(a) * 10,
      hy = p.y + Math.sin(a) * 8,
      ok = !sc.boxSolid(hx, hy - 3, 4, 3);
    const x = ok ? hx : p.x,
      y = ok ? hy : p.y;
    sc.mice.push({ x, y, t: 5, tgt: null, spr: sc.add.image(x, y - 4, 'atlas', 'it_mouse') });
  }
  sfx('tick');
}

export function updateMice(sc: GameScene, dt: number) {
  for (let i = sc.mice.length - 1; i >= 0; i--) {
    const m = sc.mice[i];
    m.t -= dt;
    if (!m.tgt || m.tgt.dead || !m.tgt.live) {
      // each mouse takes the nearest enemy that no other mouse is after, if there is one
      let best = 1e9;
      m.tgt = null;
      for (const e of sc.enemies) {
        if (e.dead || !e.live) continue;
        const d = Math.hypot(e.x - m.x, e.y - m.y) + (sc.mice.some((o) => o !== m && o.tgt === e) ? 200 : 0);
        if (d < best) {
          best = d;
          m.tgt = e;
        }
      }
    }
    let boom = m.t <= 0;
    if (m.tgt) {
      const dx = m.tgt.x - m.x,
        dy = m.tgt.y - m.y,
        d = Math.hypot(dx, dy) || 1,
        st = Math.min(d, 165 * dt),
        mx = (dx / d) * st,
        my = (dy / d) * st;
      if (d < m.tgt.r + 7) boom = true;
      // it slides along walls and crates
      if (!sc.boxSolid(m.x + mx, m.y - 3, 4, 3)) m.x += mx;
      if (!sc.boxSolid(m.x, m.y + my - 3, 4, 3)) m.y += my;
      m.spr.setFlipX(dx < 0);
    }
    if (Math.random() < dt * 8) sfx('tick');
    m.spr.setPosition(m.x, m.y - 4 - Math.abs(Math.sin(m.t * 22)) * 1.5).setDepth(m.y);
    if (!boom) continue;
    sc.explode(m.x, m.y - 4, 30, 42 * sc.player.dmgMul, true, null);
    m.spr.destroy();
    sc.mice.splice(i, 1);
  }
}

// ---------------------------------------------------------------- Photocopier
export interface Copy {
  x: number;
  y: number;
  spr: Image;
  gun: Image;
}
export const COPY_S = 6;

/** A pale paper copy of you stands where you stood and fires whenever you fire, at the same spot you aim at. */
export function makeCopies(sc: GameScene) {
  const p = sc.player;
  clearCopies(sc);
  sc.copyT = COPY_S;
  const spots = p.combos.has('twins') ? [-24, 24] : [24];
  for (const off of spots) {
    // to the side of where you aim, so the lines of fire cross
    const x = p.x - Math.sin(p.aim) * off,
      y = p.y + Math.cos(p.aim) * off * 0.8,
      s = sc.boxSolid(x, y - 4, 5, 4) || sc.pitAt(x, y - 3) ? { x: p.x, y: p.y } : { x, y };
    const spr = sc.add
        .image(s.x, s.y - 9, 'atlas', 'bot_i0')
        .setTint(0xe4faff)
        .setAlpha(0.8)
        .setDepth(s.y),
      gun = sc.add
        .image(s.x, s.y - 6, 'atlas', 'gun_sparkplug')
        .setTint(0xe4faff)
        .setAlpha(0.8);
    sc.copies.push({ ...s, spr, gun });
    sc.fx.ring(s.x, s.y - 7, 1.8, 0x7ef4ff, 260);
  }
}
export function clearCopies(sc: GameScene) {
  for (const c of sc.copies) {
    sc.fx.puff(c.x, c.y - 7, 0xbdf6ff, 4);
    c.spr.destroy();
    c.gun.destroy();
  }
  sc.copies = [];
}
/** Where a copy points: at the same spot as you. */
export function copyAim(sc: GameScene, c: { x: number; y: number }): number {
  const inp = sc.inp;
  return inp.usingPad ? sc.player.aim : Math.atan2(inp.aimY - (c.y - 6), inp.aimX - c.x);
}
export function updateCopies(sc: GameScene, dt: number) {
  if (!sc.copies.length) return;
  sc.copyT -= dt;
  if (sc.copyT <= 0) {
    clearCopies(sc);
    return;
  }
  const p = sc.player,
    frame = 'gun_' + p.gun.id,
    dim = sc.copyT < 1 && Math.floor(sc.copyT * 10) % 2 ? 0.35 : 0.8;
  for (const c of sc.copies) {
    const a = copyAim(sc, c),
      left = Math.cos(a) < 0;
    c.spr.setFlipX(left).setAlpha(dim);
    if (c.gun.frame.name !== frame) c.gun.setFrame(frame);
    c.gun
      .setOrigin(4 / c.gun.width, 0.5)
      .setPosition(c.x + Math.cos(a) * 5, c.y - 6 + Math.sin(a) * 4)
      .setRotation(a)
      .setFlipY(left)
      .setAlpha(dim)
      .setDepth(c.y + (Math.sin(a) < -0.35 ? -0.5 : 0.5));
  }
}

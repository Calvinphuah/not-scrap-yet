import Phaser from 'phaser';
// Pooled bullets. Sprites are reused instead of created and destroyed.
import { D } from './data.js';
import { sfx } from './audio.js';
import type { Bullet, BulletLook, ShotOptions } from './types.js';
import type { GameScene } from './game.js';

const KIND: Record<string, BulletLook> = {
  bolt: { f: 'b_bolt', tint: 0xffb040, gs: 0.42, r: 3 },
  rivet: { f: 'b_rivet', tint: 0xffb040, gs: 0.3, r: 2.5, rot: true },
  pellet: { f: 'b_pellet', tint: 0xffb040, gs: 0.28, r: 2.5 },
  needle: { f: 'b_needle', tint: 0x7ef4ff, gs: 0.5, r: 3, rot: true },
  bomb: { f: 'b_bomb', tint: 0xc8d060, gs: 0.4, r: 4, spin: 8 },
  disc: { f: 'b_disc', tint: 0xb9c5d9, gs: 0.4, r: 4.5, spin: 22 },
  frost: { f: 'b_frost', tint: 0x6cc0f0, gs: 0.42, r: 3 },
  flame: { f: 'b_flame', tint: 0xff7a2c, gs: 0.55, r: 4.5, grow: true, soft: true },
  arc: { f: 'b_arc', tint: 0xa08cff, gs: 0.5, r: 3, rot: true },
  missile: { f: 'b_missile', tint: 0xffc93c, gs: 0.35, r: 3, rot: true },
  sun: { f: 'b_sun', tint: 0xffd060, gs: 0.75, r: 4, rot: true },
  seven: { f: 'b_seven', tint: 0xffc93c, gs: 0.45, r: 3.5 },
  shard: { f: 'b_shard', tint: 0xb9c5d9, gs: 0.25, r: 2.5, spin: 25 },
  duck: { f: 'b_duck', tint: 0xffd040, gs: 0.4, r: 4, face: true },
  toast: { f: 'b_toast', tint: 0xf0c070, gs: 0.35, r: 3.5, spin: 9 },
  toastb: { f: 'b_toastb', tint: 0xff7a2c, gs: 0.45, r: 3.5, spin: 9 },
  wrench: { f: 'b_wrench', tint: 0xb9c5d9, gs: 0.45, r: 5, spin: 20 },
  bubble: { f: 'b_bubble', tint: 0x9fe8ff, gs: 0.5, r: 5 },
  kernel: { f: 'b_kernel', tint: 0xffd060, gs: 0.3, r: 3, spin: 14 },
  popcorn: { f: 'b_popcorn', tint: 0xfff4d0, gs: 0.3, r: 3, spin: 12 },
  steam: { f: 'b_steam', tint: 0xe8f8ff, gs: 0.26, r: 5, grow: true, soft: true },
  coin: { f: 'b_coin', tint: 0xf5b680, gs: 0.35, r: 3, spin: 16 },
  disco: { f: 'b_disco', tint: 0xff7aa8, gs: 0.5, r: 3 },
  shrink: { f: 'b_shrink', tint: 0x8cf08a, gs: 0.5, r: 3, rot: true },
  orb: { f: 'b_orb', tint: 0x7ef4ff, gs: 0.6, r: 4.5 },
  hole: { f: 'b_hole', tint: 0xa060ff, gs: 0.8, r: 4, spin: -9 },
  sniper: { f: 'b_needle', tint: 0xff8a6a, gs: 0.55, r: 3, rot: true },
  trick: { f: 'b_bolt', tint: 0x8cf08a, gs: 0.5, r: 3.5 },
  gust: { f: 'b_steam', tint: 0xd8f0d0, gs: 0.18, r: 5, grow: true, soft: true },
  blast: { f: 'b_bolt', tint: 0x6cff9a, gs: 0.5, r: 3 },
  ball: { f: 'b_orb', tint: 0xb9a4ff, gs: 1, r: 6, spin: 5 },
  laser: { f: 'b_needle', tint: 0xff5a6a, gs: 0.5, r: 3, rot: true }, // only when a laser gun fires as a partner
  banana: { f: 'b_banana', tint: 0xffd76a, gs: 0.3, r: 4, spin: 13 },
  glove: { f: 'b_glove', tint: 0xff5a4a, gs: 0.4, r: 6, rot: true },
  rocket: { f: 'b_rocket', tint: 0xff9a3c, gs: 0.45, r: 3, rot: true },
  bee: { f: 'bee', tint: 0xffd76a, gs: 0.25, r: 3, rot: true },
  e: { f: 'e_bullet', tint: 0xff2d6d, gs: 0.6, r: 3 },
  ebig: { f: 'e_big', tint: 0xff2d6d, gs: 0.9, r: 5 },
};
const DISCO = [0xff5d8f, 0xffd24a, 0x5df0a0, 0x5db8ff, 0xc77dff];

export class Bullets {
  near!: boolean;
  pool: Bullet[];
  list: Bullet[];
  scene: GameScene;
  constructor(scene: GameScene) {
    this.scene = scene;
    this.list = [];
    this.pool = [];
  }

  fire(o: ShotOptions) {
    if (!o.friendly && this.scene.jamT > 0) return null; // an EMP just went off: enemy guns are jammed
    const sc = this.scene,
      k = KIND[o.kind];
    let b = this.pool.pop();
    if (!b) {
      b = {
        spr: sc.add.image(0, 0, 'atlas', k.f).setDepth(D.BULLET),
        glow: sc.add.image(0, 0, 'glow').setBlendMode('ADD').setDepth(D.BGLOW),
        hit: [],
      } as Pick<Bullet, 'spr' | 'glow' | 'hit'> as Bullet; // every other field is set just below
    }
    b.active = true;
    b.k = k;
    b.kind = o.kind;
    b.x = o.x;
    b.y = o.y;
    b.ang = o.angle;
    b.age = 0;
    b.vx = Math.cos(o.angle) * o.speed;
    b.vy = Math.sin(o.angle) * o.speed;
    b.speed = o.speed;
    b.friendly = !!o.friendly;
    b.dmg = o.dmg || 1;
    b.r = (o.r || k.r) * (o.rMul || 1);
    b.life = b.life0 = o.life || 2;
    b.pierce = o.pierce || 0;
    b.bounce = o.bounce || 0;
    b.explode = o.explode || 0;
    b.exDmg = o.exDmg || 0;
    b.chain = o.chain || 0;
    b.burn = o.burn || 0;
    b.chill = o.chill || 0;
    b.freeze = !!o.freeze;
    b.homing = o.homing || 0;
    b.turned = 0;
    b.shrapnel = !!o.shrapnel;
    b.crit = !!o.crit;
    b.knock = o.knock || 0;
    b.split = !!o.split;
    b.lucky = !!o.lucky;
    b.paint = !!o.paint;
    b.grow = !!o.grow;
    b.party = !!o.party;
    b.dance = o.dance || 0;
    b.shrink = o.shrink || 0;
    b.bubble = o.bubble || 0;
    b.pop = o.pop || 0;
    b.well = o.well || 0;
    b.coin = !!o.coin;
    b.dice = !!o.dice;
    b.quack = o.kind === 'duck';
    b.boom = o.boomerang ? 1 : 0;
    b.gun = o.gun || null;
    b.travel = 0;
    b.range = o.range || 0;
    b.orbit = o.orbit || 0;
    b.slot = o.slot || 0;
    b.eat = o.orbit ? 4 : 0;
    b.tick = 0;
    b.wave = o.wave || 0;
    b.waveF = o.waveF || 6;
    b.curve = o.curve || 0;
    b.curveT = o.curveT || 0;
    b.accel = o.accel || 0;
    b.grazed = false;
    b.far = o.far || 0;
    b.trick = o.trick || 0;
    b.sx = o.x;
    b.sy = o.y;
    b.retarget = 0;
    b.target = null;
    b.hit.length = 0;
    b.hide = o.hide || 0;
    const sc0 = o.scale || 1;
    b.spr
      .setFrame(k.f)
      .setVisible(true)
      .setActive(true)
      .setPosition(b.x, b.y)
      .setScale(sc0)
      .setAlpha(1)
      .setRotation(k.rot ? o.angle : 0)
      .setFlipX(false);
    let tint = o.tint || k.tint;
    if (o.kind === 'disco') {
      tint = DISCO[Math.floor(Math.random() * DISCO.length)];
      b.spr.setTint(tint);
    } else b.spr.clearTint();
    b.glow
      .setVisible(true)
      .setPosition(b.x, b.y)
      .setTint(tint)
      .setScale(k.gs * sc0 * (o.glowMul || 1))
      .setAlpha(o.glowMul ? 0.85 : o.friendly ? 0.55 : 0.75);
    if (o.stretch && k.rot) b.spr.scaleX *= o.stretch;
    b.baseScale = sc0;
    if (b.hide > 0) {
      b.spr.setVisible(false);
      b.glow.setVisible(false);
    }
    this.list.push(b);
    return b;
  }

  kill(b: Bullet) {
    if (!b.active) return;
    b.active = false;
    b.spr.setVisible(false);
    b.glow.setVisible(false);
    if (b.boom && b.gun) {
      b.gun.out = false;
      b.gun.clip = 1;
    }
  }

  // Remove enemy bullets in a radius (EMP, room clear, getting hit).
  // Leaf Blower: enemy bullets in front of the player are turned around and blown away
  blow(x: number, y: number, angle: number, range: number, half: number) {
    for (const b of this.list) {
      if (!b.active || b.friendly) continue;
      const dx = b.x - x,
        dy = b.y - y,
        d = Math.hypot(dx, dy);
      if (d > range || d < 1) continue;
      let da = Math.atan2(dy, dx) - angle;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) > half) continue;
      const sp = Math.max(b.speed, 90);
      b.vx = (dx / d) * sp;
      b.vy = (dy / d) * sp;
      b.speed = sp;
      b.ang = Math.atan2(b.vy, b.vx);
      b.curve = 0;
      b.homing = 0;
      b.accel = 0;
      b.wave = 0;
    }
  }
  clearEnemy(x: number, y: number, radius: number) {
    const r2 = radius * radius;
    let n = 0;
    for (const b of this.list) {
      if (!b.active || b.friendly) continue;
      const dx = b.x - x,
        dy = b.y - y;
      if (dx * dx + dy * dy > r2) continue;
      if (n++ < 60) this.scene.fx.sparks(b.x, b.y, 0xff6d9d, 2);
      this.kill(b);
    }
    return n;
  }
  clearAll() {
    for (const b of this.list) this.kill(b);
  }
  countEnemy() {
    let n = 0;
    for (const b of this.list) if (b.active && !b.friendly) n++;
    return n;
  }

  // What happens when a bullet ends: on a wall, on an enemy, or when it runs out of range.
  impact(b: Bullet, wall: boolean) {
    const sc = this.scene;
    if (b.well) sc.spawnWell(b.x, b.y, b.well);
    else if (b.pop) sc.popKernel(b);
    else if (b.explode) sc.explode(b.x, b.y, b.explode, b.exDmg, b.friendly, b);
    else if (b.kind === 'bubble') {
      sc.fx.ring(b.x, b.y, 0.7, 0x9fe8ff, 180);
      sfx('pop');
    } else if (!b.k.soft) sc.fx.sparks(b.x, b.y, b.k.tint, wall ? 4 : 3);
    if (b.coin) sc.coinLanded(b);
    // a banana that hit nobody leaves its peel on the floor
    if (b.kind === 'banana' && b.friendly && !b.hit.length) sc.dropPeel(b.x, b.y);
    this.kill(b);
  }

  update(dt0: number) {
    const slow = this.scene.slowT > 0 ? 0.3 : 1; // Stopwatch gadget: enemy shots crawl
    const sc = this.scene,
      pl = sc.player,
      list = this.list,
      enemies = sc.enemies;
    const px = pl.x,
      py = pl.y - 7;
    let near = false;
    for (let i = list.length - 1; i >= 0; i--) {
      const b = list[i];
      if (!b.active) {
        list[i] = list[list.length - 1];
        list.pop();
        this.pool.push(b);
        continue;
      }
      const dt = b.friendly ? dt0 : dt0 * slow;
      b.age += dt;
      if (!b.friendly && !near && Math.abs(b.x - px) < 70 && Math.abs(b.y - py) < 60) near = true;

      // ---- orbs that circle the player
      if (b.orbit) {
        const oa = sc.orbPhase + (b.slot * Math.PI) / 3;
        b.x = px + Math.cos(oa) * 27;
        b.y = py + Math.sin(oa) * 22;
        b.tick -= dt;
        if (b.tick <= 0) {
          b.tick = 0.4;
          b.hit.length = 0;
        }
        for (let j = 0; j < list.length && b.active; j++) {
          const eb = list[j];
          if (!eb.active || eb.friendly) continue;
          const dx = eb.x - b.x,
            dy = eb.y - b.y,
            rr = b.r + eb.r + 2;
          if (dx * dx + dy * dy > rr * rr) continue;
          sc.fx.sparks(eb.x, eb.y, 0x7ef4ff, 4);
          sfx('graze');
          this.kill(eb);
          if (--b.eat <= 0) {
            sc.fx.ring(b.x, b.y, 0.8, 0x7ef4ff, 200);
            this.kill(b);
          }
        }
        if (b.active)
          for (let j = 0; j < enemies.length; j++) {
            const e = enemies[j];
            if (e.dead || !e.live || b.hit.indexOf(e) !== -1) continue;
            const dx = e.x - b.x,
              dy = e.y - e.oy - b.y,
              rr = e.r + b.r + (e.def.boss ? 0 : 2.5); // a little generous, so a shot that touches the body counts
            if (dx * dx + dy * dy > rr * rr) continue;
            b.hit.push(e);
            sc.hitEnemy(e, b.dmg, b);
            b.life -= 0.5;
          }
        if (!b.active) continue;
        b.life -= dt;
        if (b.life <= 0) {
          sc.fx.ring(b.x, b.y, 0.8, 0x7ef4ff, 200);
          this.kill(b);
          continue;
        }
        b.spr.x = b.x;
        b.spr.y = b.y;
        b.glow.x = b.x;
        b.glow.y = b.y;
        b.spr.alpha = b.life < 1 ? 0.4 + 0.6 * (Math.floor(b.life * 10) % 2) : 1;
        continue;
      }

      // ---- steering
      if (b.homing && b.turned < (b.homing >= 4 ? 5 : 1.5)) {
        // Shots bend toward an enemy that is ahead of them and in plain sight. They never turn round for one
        // behind them, and a shot that has missed flies on instead of circling. (Real seekers may turn much further.)
        const cone = b.homing >= 4 ? 1.9 : 0.62,
          head = Math.atan2(b.vy, b.vx);
        b.retarget -= dt;
        if (b.retarget <= 0 || (b.target && b.target.dead)) {
          b.retarget = 0.12;
          b.target = null;
          let best = 1e9;
          for (const e of enemies) {
            if (e.dead || !e.live) continue;
            const dx = e.x - b.x,
              dy = e.y - e.oy - b.y,
              d = Math.hypot(dx, dy);
            if (d > 170) continue;
            const off = Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(dy, dx) - head));
            if (off > cone) continue;
            const score = off + d / 260;
            if (score < best && sc.los(b.x, b.y, e.x, e.y - e.oy)) {
              best = score;
              b.target = e;
            }
          }
        }
        if (b.target) {
          const tx = b.target.x - b.x,
            ty = b.target.y - b.target.oy - b.y,
            want = Math.atan2(ty, tx);
          // turn as fast as the arc to the target needs, so a fast shot at a near target still lands
          const need = (2.3 * b.speed * Math.abs(Math.sin(want - head))) / Math.max(8, Math.hypot(tx, ty)),
            rate = b.homing >= 4 ? b.homing : Math.min(10, Math.max(b.homing, need)),
            cur = Phaser.Math.Angle.RotateTo(head, want, rate * dt);
          b.turned += Math.abs(Phaser.Math.Angle.Wrap(cur - head));
          b.vx = Math.cos(cur) * b.speed;
          b.vy = Math.sin(cur) * b.speed;
        }
      }
      if (b.boom === 2) {
        const dx = px - b.x,
          dy = py - b.y,
          d = Math.hypot(dx, dy) || 1;
        if (d < 11) {
          pl.catchWrench(b);
          this.kill(b);
          continue;
        }
        b.speed = Math.min(420, b.speed + 500 * dt);
        b.vx = (dx / d) * b.speed;
        b.vy = (dy / d) * b.speed;
      }
      if (b.curve && b.age < b.curveT) {
        b.ang += b.curve * dt;
        b.vx = Math.cos(b.ang) * b.speed;
        b.vy = Math.sin(b.ang) * b.speed;
      }
      if (b.accel) {
        b.speed = Math.max(24, b.speed + b.accel * dt);
        const a = Math.atan2(b.vy, b.vx);
        b.vx = Math.cos(a) * b.speed;
        b.vy = Math.sin(a) * b.speed;
      }
      if (b.wave) {
        const a = b.ang + Math.sin(b.age * b.waveF) * b.wave;
        b.vx = Math.cos(a) * b.speed;
        b.vy = Math.sin(a) * b.speed;
      }

      // ---- move in small steps so fast bullets cannot skip through things
      const dist = b.speed * dt,
        steps = Math.max(1, Math.ceil(dist / 5));
      const sx = (b.vx * dt) / steps,
        sy = (b.vy * dt) / steps;
      b.travel += dist;
      if (b.hide > 0 && b.travel >= b.hide) {
        b.hide = 0;
        b.spr.setVisible(true);
        b.glow.setVisible(true);
      }
      for (let s = 0; s < steps && b.active; s++) {
        const ox = b.x,
          oy = b.y;
        b.x += sx;
        b.y += sy;
        const hit = b.boom === 2 ? 0 : sc.solidAt(b.x, b.y);
        if (hit) {
          if (hit !== 1 && b.friendly) sc.damageProp(hit, b.dmg + b.exDmg);
          // enemy shots set off barrels too (two of them do it). Crates are left alone: they are your cover and your loot
          else if (hit !== 1 && hit.kind === 'barrel') sc.damageProp(hit, 3);
          if (b.boom === 1) {
            b.x = ox;
            b.y = oy;
            b.boom = 2;
            b.hit.length = 0;
            b.speed = 120;
            sc.fx.sparks(b.x, b.y, 0xffffff, 4);
            sfx('hit');
            break;
          }
          if (b.bounce > 0 && hit === 1) {
            b.bounce--;
            if (b.trick) {
              b.dmg *= b.trick;
              b.spr.setScale(b.spr.scaleX * 1.14);
              sc.fx.sparks(b.x, b.y, 0x8cf08a, 5);
              sfx('tick');
            }
            const hx = sc.solidAt(b.x, oy),
              hy = sc.solidAt(ox, b.y);
            if (hx || !hy) b.vx = -b.vx;
            if (hy || !hx) b.vy = -b.vy;
            b.ang = Math.atan2(b.vy, b.vx);
            b.x = ox;
            b.y = oy;
            b.hit.length = 0;
            sc.fx.sparks(b.x, b.y, b.friendly ? 0xffffff : 0xff6d9d, 3);
            sfx(b.quack ? 'quack' : 'hit');
            break;
          }
          b.x = ox;
          b.y = oy;
          this.impact(b, true);
          break;
        }
        if (b.friendly) {
          for (let j = 0; j < enemies.length; j++) {
            const e = enemies[j];
            if (e.dead || !e.live) continue;
            const dx = e.x - b.x,
              dy = e.y - e.oy - b.y,
              rr = e.r + b.r + (e.def.boss ? 0 : 2.5); // a little generous, so a shot that touches the body counts
            if (dx * dx + dy * dy > rr * rr || b.hit.indexOf(e) !== -1) continue;
            sc.hitEnemy(e, b.dmg, b);
            if (b.explode || b.well || b.pop) {
              this.impact(b, false);
              break;
            }
            if (b.pierce > 0) {
              b.pierce--;
              b.hit.push(e);
            } else {
              this.impact(b, false);
              break;
            }
          }
        } else {
          const dx = px - b.x,
            dy = py - b.y,
            d2 = dx * dx + dy * dy;
          if (pl.vulnerable()) {
            const rr = 3.2 + b.r * 0.8;
            if (d2 < rr * rr) {
              sc.hurtPlayer(1, b.x, b.y);
              this.kill(b);
            }
          } else if (pl.rolling && !b.grazed && d2 < 13 * 13) {
            b.grazed = true;
            sc.graze(b);
          }
        }
      }
      if (!b.active) continue;

      if (b.boom === 1 && b.travel >= b.range) {
        b.boom = 2;
        b.hit.length = 0;
        b.speed = 120;
      }
      b.life -= dt;
      if (b.life <= 0) {
        this.impact(b, false);
        continue;
      }

      const k = b.k;
      b.spr.x = b.x;
      b.spr.y = b.y;
      b.glow.x = b.x;
      b.glow.y = b.y;
      if (k.rot) b.spr.rotation = Math.atan2(b.vy, b.vx);
      else if (k.spin) b.spr.rotation += k.spin * dt;
      else if (k.face) b.spr.flipX = b.vx < 0;
      if (b.grow) b.spr.setScale(b.baseScale * (1 + 0.6 * Math.min(1, Math.hypot(b.x - b.sx, b.y - b.sy) / 170)));
      if (k.grow) {
        const t = 1 - b.life / b.life0;
        b.spr.setScale(b.baseScale * (0.55 + t * 1.5));
        b.spr.alpha = Math.min(1, (1 - t) * 2.2);
        b.glow.setScale(k.gs * (0.7 + t * 1.6));
        b.glow.alpha = 0.5 * (1 - t);
      }
    }
    this.near = near; // an enemy bullet is close to the player
  }
}

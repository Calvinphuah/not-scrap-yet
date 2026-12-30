import Phaser from 'phaser';
import { castBeam, distToSeg, drawBeam } from './beams.js';
import { markFound } from './book.js';
// Enemies and the boss. Each type has a small state machine.
import { ENEMIES, GUNS, TARGET, D, TILE } from './data.js';
import { sfx } from './audio.js';
import type { Enemy, ShotOptions } from './types.js';
import type { GameScene } from './game.js';

const TAU = Math.PI * 2;
const BOX: Record<string, [number, number]> = {
  target: [5, 4],
  boss6: [15, 10],
  pylon: [6, 5],
  scuttler: [5, 4],
  buzz: [4, 3],
  snapper: [7, 5],
  snatch: [4, 3],
  mend: [5, 4],
  mortar: [5, 4],
  burst: [5, 4],
  orbit: [5, 5],
  drone: [5, 4],
  spitter: [6, 5],
  boiler: [7, 5],
  ram: [6, 5],
  lancer: [5, 4],
  popper: [4, 3],
  sprinkler: [6, 5],
  miner: [5, 4],
  blob: [7, 5],
  mite: [3, 3],
  guard: [5, 4],
  flick: [5, 4],
  boss: [15, 10],
  boss2: [15, 10],
  boss3: [15, 10],
  king: [16, 11],
  boss4: [16, 10],
  boss5: [15, 10],
  boss7: [15, 10],
  boss8: [16, 10],
  boss9: [16, 12],
};
export const ENEMY_TINT: Record<string, number> = {
  boss6: 0x8f9a4a,
  pylon: 0x7ef4ff,
  scuttler: 0xd4503f,
  buzz: 0xd4503f,
  snapper: 0xa8703e,
  snatch: 0x8f9a4a,
  mend: 0x8cf08a,
  mortar: 0xd4824a,
  burst: 0x9fdcff,
  orbit: 0xc9a4f5,
  drone: 0x8492ab,
  spitter: 0x8c5cc4,
  boiler: 0xd4824a,
  ram: 0xffd76a,
  lancer: 0x4aa0c0,
  popper: 0xff7aa8,
  sprinkler: 0x5cc4aa,
  miner: 0x8f9a4a,
  blob: 0x3d9a86,
  mite: 0x8cf08a,
  guard: 0x7ef4ff,
  flick: 0x8c5cc4,
  boss: 0x3d9a86,
  boss2: 0xd4824a,
  boss3: 0x8492ab,
  king: 0xc98a1e,
  boss4: 0xffd76a,
  boss5: 0xd4503f,
  boss7: 0xff6a3c,
  boss8: 0x7ef4ff,
  boss9: 0xffd24a,
};

export function spawnEnemy(sc: GameScene, type: string, x: number, y: number, elite?: boolean) {
  const def = ENEMIES[type] || TARGET;
  if (def !== TARGET) markFound('enemies', type); // you have met it now: it goes in the collection book
  const hpMul = 1 + 0.4 * (sc.floor - 1);
  const e = {
    type,
    def,
    x,
    y,
    oy: def.oy,
    r: def.r,
    hw: BOX[type][0],
    hh: BOX[type][1],
    hp: def.hp * hpMul,
    maxHp: def.hp * hpMul,
    speed: def.speed,
    live: true,
    dead: false,
    t: Math.random() * 3,
    st: 'move',
    timer: 1 + Math.random() * 1.5,
    n: 0,
    kx: 0,
    ky: 0,
    flash: 0,
    burnT: 0,
    burnTick: 0,
    chillT: 0,
    chill: 0,
    frozenT: 0,
    freezeImm: 0,
    steamCd: 0,
    stun: 0.35,
    dirX: 0,
    dirY: 0,
    strafe: Math.random() < 0.5 ? 1 : -1,
    spin: Math.random() * TAU,
    tint: 0,
    danceT: 0,
    shrinkT: 0,
    bubbleT: 0,
    bub: null,
    noteT: 0,
    guardT: 0,
    guardMsg: 0,
    sh: null,
  } as Omit<Enemy, 'shadow' | 'spr' | 'pitBlock' | 'born' | 'face'> as Enemy; // those five are set just below
  e.shadow = sc.add
    .image(x, y, 'atlas', 'shadow')
    .setDepth(D.SHADOW)
    .setScale(def.boss ? 3 : def.r / 6);
  e.spr = sc.add.image(x, y - e.oy, 'atlas', def.frames[0]).setDepth(y);
  e.pitBlock = !def.fly && !def.boss; // walkers treat holes as walls, flyers cross them
  if (def.boss) {
    e.st = 'intro';
    e.timer = 1.6;
    e.patterns = [];
    e.stun = 0;
  }
  if (elite && !def.boss) {
    // elites are bigger, tougher and always drop something good
    e.elite = true;
    e.hp = e.maxHp = e.hp * 2.4;
    e.r *= 1.2;
    e.hw += 1;
    e.hh += 1;
    e.shadow.setScale((def.r / 6) * 1.3);
    e.aura = sc.add
      .image(x, y - e.oy, 'glow')
      .setBlendMode('ADD')
      .setTint(0xffc93c)
      .setScale(def.r / 9)
      .setAlpha(0.55)
      .setDepth(D.POOL);
  }
  e.born = 0;
  e.face = 1;
  e.hopT = 0;
  e.lastOne = false;
  sc.enemies.push(e);
  return e;
}

function shoot(sc: GameScene, e: Enemy, angle: number, speed: number, kind = 'e', extra?: Partial<ShotOptions>) {
  // enemy shots fly a little slower than before: easier to read, closer to the classics
  const o: ShotOptions = {
    x: e.x,
    y: e.y - e.oy,
    angle,
    speed: speed * sc.bulletMul * 0.9,
    kind,
    friendly: false,
    life: 7.7,
  };
  if (extra) Object.assign(o, extra);
  return sc.bullets.fire(o);
}
function aimAt(sc: GameScene, e: Enemy) {
  return Math.atan2(sc.player.y - 7 - (e.y - e.oy), sc.player.x - e.x);
}

/** Turns a fresh elite into the level's mini-boss. */
export function makeChampion(sc: GameScene, e: Enemy) {
  e.champ = true;
  e.champT = 2.6;
  e.hp = e.maxHp = e.hp * 2.6;
  e.r *= 1.3;
  e.hw += 2;
  e.hh += 2;
  e.speed *= 0.85;
  e.shadow.setScale((e.def.r / 6) * 1.8);
  if (e.aura) e.aura.setTint(0xff4d8d).setScale(e.def.r / 6);
}

/**
 * The guard bosses come in a new order every run, so each one is tuned by the level it turns up on:
 * 0 on level 1, up to 3 on level 4. The Warden and the Scrap King are always the same fight.
 */
export function bossRank(sc: GameScene, e: Enemy) {
  return e.type === 'boss3' || e.type === 'king' ? 0 : Math.max(0, Math.min(3, sc.floor - 1));
}
/** How much health is left when a boss turns to its harder half: later guards turn sooner. */
function rage(sc: GameScene, e: Enemy) {
  return 0.5 + 0.07 * bossRank(sc, e);
}

export function updateEnemy(sc: GameScene, e: Enemy, dt: number) {
  const pl = sc.player,
    fx = sc.fx;
  if (e.hold! > 0) {
    // its intro card is up: it stands in the room and waits. Nothing can hurt it, and it hurts nobody.
    e.hold! -= dt;
    if (e.hold! <= 0) e.live = true;
  }
  // later guards rest less between their moves
  if (e.def.boss && e.st === 'idle') e.timer -= dt * 0.13 * bossRank(sc, e);
  e.t += dt;
  if (e.flash > 0) e.flash -= dt;
  if (e.freezeImm > 0) e.freezeImm -= dt;
  if (e.steamCd > 0) e.steamCd -= dt;

  // burning
  if (e.burnT > 0) {
    e.burnT -= dt;
    e.burnTick -= dt;
    if (e.burnTick <= 0) {
      e.burnTick = 0.25;
      fx.embers(e.x, e.y - e.oy, 0xff9a3c, 2);
      sc.hitEnemy(e, 1.1 * pl.dmgMul * (pl.forms.has('furnace') ? 2 : 1), null, true);
      if (e.dead) return;
    }
  }
  if (e.chillT > 0) {
    e.chillT -= dt;
    if (e.chillT <= 0) e.chill = 0;
  }
  if (e.shrinkT > 0) {
    e.shrinkT -= dt;
    if (e.shrinkT <= 0) fx.ring(e.x, e.y - e.oy, 1.3, 0x8cf08a, 200);
  }
  if (e.danceT > 0) {
    e.danceT -= dt;
    e.noteT -= dt;
    if (e.noteT <= 0) {
      e.noteT = 0.28;
      fx.notes(e.x, e.y - e.oy - e.r, 1);
    }
  }
  if (e.bubbleT > 0) {
    e.bubbleT -= dt;
    if (pl.combos.has('hottub')) e.burnT = Math.max(e.burnT, 0.3);
    if (e.bubbleT <= 0) {
      sc.popBubble(e);
      if (e.dead) return;
    }
  }
  if (pl.combos.has('steam') && e.burnT > 0 && (e.chillT > 0 || e.frozenT > 0) && e.steamCd <= 0) {
    sc.steamBurst(e);
    if (e.dead) return;
  }

  if (e.def.boss && e.st !== 'intro' && !pl.dead) bossExtras(sc, e, dt);
  if (e.champ && e.live && e.stun <= 0 && e.frozenT <= 0 && !pl.dead) {
    // on top of what its kind does, a champion throws a ring of shots every few seconds. It swells first.
    const was = e.champT!;
    e.champT! -= dt;
    if (was > 0.7 && e.champT! <= 0.7) {
      sc.fx.ring(e.x, e.y - e.oy, 1, 0xff4d8d, 650, 6);
      sfx('charge');
    }
    if (e.champT! <= 0) {
      e.champT = 4.2;
      const a0 = Math.random() * TAU;
      for (let k = 0; k < 12; k++) shoot(sc, e, a0 + (k * TAU) / 12, 74);
      sfx('eshoot');
    }
  }
  if (e.def.boss && e.st === 'intro' && !(e.hold! > 0)) bossIntro(sc, e);
  if (e.crown) kingCrown(sc, e, dt); // it flies on even while he is stunned

  let mvx = 0,
    mvy = 0;
  const slow =
    (e.chillT > 0 ? (e.def.boss ? 0.8 : 0.55) : 1) *
    (e.rage ? 1.2 : 1) *
    (pl.forms.has('clown') && !e.def.boss ? 0.85 : 1);
  const dx = pl.x - e.x,
    dy = pl.y - e.y,
    dist = Math.hypot(dx, dy) || 1;

  if (e.hold! > 0) {
    // (waiting for its intro card)
  } else if (e.frozenT > 0) {
    e.frozenT -= dt;
  } else if (e.bubbleT > 0 || (e.danceT > 0 && !e.def.boss)) {
    // floating or dancing: too busy to fight
  } else if (e.stun > 0) {
    e.stun -= dt;
  } else if (!pl.dead) {
    const adt = dt * slow;
    switch (e.type) {
      case 'scuttler': {
        const [cx, cy] = sc.chaseDir(e);
        const sp = e.speed * (dist < 46 ? 1.3 : 1);
        const wob = Math.sin(e.t * 7 + e.spin) * 0.35;
        mvx = (cx - cy * wob) * sp;
        mvy = (cy + cx * wob) * sp;
        break;
      }
      case 'mite': {
        const [cx, cy] = sc.chaseDir(e);
        const wob = Math.sin(e.t * 10 + e.spin) * 0.6;
        mvx = (cx - cy * wob) * e.speed;
        mvy = (cy + cx * wob) * e.speed;
        break;
      }
      case 'blob': {
        // slow and tough. Splits into mites when it dies (see killEnemy)
        const [cx, cy] = sc.chaseDir(e);
        const hop = 0.4 + Math.abs(Math.sin(e.t * 3)) * 1.1;
        mvx = cx * e.speed * hop;
        mvy = cy * e.speed * hop;
        break;
      }
      case 'miner': {
        // keeps its distance and drops timed mines where you are heading
        e.timer -= adt;
        let tx = 0,
          ty = 0;
        if (dist > 150) {
          [tx, ty] = sc.chaseDir(e);
        } else if (dist < 90) {
          tx = -dx / dist;
          ty = -dy / dist;
        } else {
          tx = (-dy / dist) * e.strafe;
          ty = (dx / dist) * e.strafe;
        }
        mvx = tx * e.speed;
        mvy = ty * e.speed;
        if (Math.random() < dt * 0.3) e.strafe *= -1;
        if (e.timer <= 0 && dist < 240) {
          e.timer = 2.3 + Math.random() * 0.8;
          const n = sc.floor >= 3 ? 2 : 1;
          for (let i = 0; i < n; i++) {
            const p = sc.freeSpotNear(
              pl.x + pl.vx * 0.5 + (Math.random() - 0.5) * 30 * (i + 0.4),
              pl.y - 6 + pl.vy * 0.5 + (Math.random() - 0.5) * 30 * (i + 0.4),
            );
            sc.mortar(p.x, p.y - 4, 1.15, e);
          }
          sfx('charge');
        }
        break;
      }
      case 'guard': {
        // shoots nothing. It shields the nearest friend, so break it first
        let best = null,
          bd = 130 * 130;
        for (const o of sc.enemies) {
          if (o === e || o.dead || o.type === 'guard' || o.def.boss) continue;
          const d2 = (o.x - e.x) ** 2 + (o.y - e.y) ** 2;
          if (d2 < bd) {
            bd = d2;
            best = o;
          }
        }
        if (best) {
          best.guardT = 0.25;
          e.sub = (e.sub || 0) - dt;
          if (e.sub <= 0) {
            e.sub = 0.45;
            fx.lightning(e.x, e.y - e.oy, best.x, best.y - best.oy, 0x7ef4ff);
          }
        }
        let tx = 0,
          ty = 0;
        if (dist < 100) {
          tx = -dx / dist;
          ty = -dy / dist;
        } else if (best && bd > 60 * 60) {
          const l = Math.sqrt(bd) || 1;
          tx = (best.x - e.x) / l;
          ty = (best.y - e.y) / l;
        } else if (!best && dist > 150) {
          [tx, ty] = sc.chaseDir(e);
        }
        mvx = tx * e.speed;
        mvy = ty * e.speed;
        break;
      }
      case 'flick': {
        // blinks to a new spot, warns, then fires a small fan
        e.timer -= adt;
        if (e.st === 'move') {
          if (e.timer <= 0) {
            const R = sc.activeRoom,
              a = Math.random() * TAU,
              rad = 70 + Math.random() * 40;
            let tx = pl.x + Math.cos(a) * rad,
              ty = pl.y + Math.sin(a) * rad * 0.8;
            if (R) {
              tx = Math.max((R.x + 1.5) * TILE, Math.min((R.x + R.w - 1.5) * TILE, tx));
              ty = Math.max((R.y + 1.5) * TILE, Math.min((R.y + R.h - 1.5) * TILE, ty));
            }
            const p = sc.freeSpotNear(tx, ty);
            fx.puff(e.x, e.y - e.oy, 0x8c5cc4, 4);
            e.x = p.x;
            e.y = p.y;
            e.kx = 0;
            e.ky = 0;
            fx.ring(e.x, e.y - e.oy, 2.4, 0xc9a4f5, 260);
            sfx('spawn');
            e.st = 'aim';
            e.timer = 0.6;
          }
        } else if (e.timer <= 0) {
          const a = aimAt(sc, e),
            n = sc.floor >= 3 ? 2 : 1;
          for (let i = -n; i <= n; i++) shoot(sc, e, a + i * 0.24, 118);
          sfx('eshoot');
          e.st = 'move';
          e.timer = 1.7 + Math.random() * 0.7;
        }
        break;
      }
      case 'drone': {
        e.timer -= adt;
        if (e.st === 'move') {
          let tx = 0,
            ty = 0;
          if (dist > 135) {
            [tx, ty] = sc.chaseDir(e);
          } else if (dist < 78) {
            tx = -dx / dist;
            ty = -dy / dist;
          } else {
            tx = (-dy / dist) * e.strafe;
            ty = (dx / dist) * e.strafe;
          }
          mvx = tx * e.speed;
          mvy = ty * e.speed;
          if (Math.random() < dt * 0.4) e.strafe *= -1;
          if (e.timer <= 0 && dist < 230) {
            e.st = 'aim';
            e.timer = 0.32;
          }
        } else if (e.timer <= 0) {
          shoot(sc, e, aimAt(sc, e), 128);
          sfx('eshoot');
          if (sc.floor >= 2) {
            shoot(sc, e, aimAt(sc, e) + 0.22, 128);
            shoot(sc, e, aimAt(sc, e) - 0.22, 128);
          }
          e.st = 'move';
          e.timer = 1.25 + Math.random() * 0.8;
        }
        break;
      }
      case 'spitter': {
        e.timer -= adt;
        if (e.st === 'move') {
          const [cx, cy] = sc.chaseDir(e);
          if (dist > 70) {
            mvx = cx * e.speed;
            mvy = cy * e.speed;
          }
          if (e.timer <= 0) {
            e.st = 'aim';
            e.timer = 0.42;
            e.n = 3;
          }
        } else if (e.st === 'aim') {
          if (e.timer <= 0) {
            e.st = 'burst';
            e.timer = 0;
            e.aim = aimAt(sc, e);
          }
        } else if (e.timer <= 0) {
          for (const off of [-0.3, 0, 0.3]) shoot(sc, e, e.aim! + off, 110);
          sfx('eshoot');
          e.n--;
          e.timer = 0.24;
          if (e.n <= 0) {
            e.st = 'move';
            e.timer = 2 + Math.random();
          }
        }
        break;
      }
      case 'boiler': {
        e.timer -= adt;
        if (e.st === 'move') {
          const [cx, cy] = sc.chaseDir(e);
          if (dist > 50) {
            mvx = cx * e.speed;
            mvy = cy * e.speed;
          }
          if (e.timer <= 0) {
            e.st = 'aim';
            e.timer = 0.55;
          }
        } else if (e.timer <= 0) {
          const n = 12 + (sc.floor > 1 ? 4 : 0);
          e.spin += TAU / n / 2;
          for (let i = 0; i < n; i++) shoot(sc, e, e.spin + (i * TAU) / n, 86);
          sfx('eshoot');
          fx.ring(e.x, e.y - e.oy, 1.2, 0xff4d8d, 200);
          e.st = 'move';
          e.timer = 2.6 + Math.random() * 0.8;
        }
        break;
      }
      case 'ram': {
        e.timer -= adt;
        if (e.st === 'move') {
          const [cx, cy] = sc.chaseDir(e);
          mvx = cx * e.speed;
          mvy = cy * e.speed;
          if (e.timer <= 0 && dist < 150 && sc.los(e.x, e.y - 4, pl.x, pl.y - 4)) {
            e.st = 'aim';
            e.timer = 0.55;
            sfx('charge');
          }
        } else if (e.st === 'aim') {
          e.dirX = dx / dist;
          e.dirY = dy / dist;
          if (e.timer <= 0) {
            e.st = 'dash';
            e.timer = 0.7;
          }
        } else if (e.st === 'dash') {
          mvx = e.dirX * 290;
          mvy = e.dirY * 290;
          if (Math.random() < dt * 40) fx.dustAt(e.x, e.y, 1);
          if (e.timer <= 0) {
            e.st = 'move';
            e.timer = 1 + Math.random() * 0.6;
          }
        }
        break;
      }
      case 'lancer': {
        e.timer -= adt;
        if (e.st === 'move') {
          let tx = 0,
            ty = 0;
          if (dist < 110) {
            tx = -dx / dist;
            ty = -dy / dist;
          } else if (dist > 190 || !sc.los(e.x, e.y - e.oy, pl.x, pl.y - 7)) {
            [tx, ty] = sc.chaseDir(e);
          } else {
            tx = (-dy / dist) * e.strafe * 0.6;
            ty = (dx / dist) * e.strafe * 0.6;
          }
          mvx = tx * e.speed;
          mvy = ty * e.speed;
          if (e.timer <= 0 && dist < 300 && sc.los(e.x, e.y - e.oy, pl.x, pl.y - 7)) {
            e.st = 'aim';
            e.timer = 1.0;
            e.aim = aimAt(sc, e);
            sfx('charge');
          }
        } else {
          // the sight tracks you, then locks just before the shot
          if (e.timer > 0.3) e.aim = Phaser.Math.Angle.RotateTo(e.aim!, aimAt(sc, e), 3.2 * adt);
          const lx = e.x,
            ly = e.y - e.oy,
            locked = e.timer <= 0.3;
          let len = 0;
          const cx = Math.cos(e.aim!),
            cy = Math.sin(e.aim!);
          while (len < 420 && !sc.solidAt(lx + cx * len, ly + cy * len)) len += 6;
          sc.laserG
            .lineStyle(locked ? 2 : 1, 0xff4d8d, locked ? 0.9 : 0.45)
            .lineBetween(lx, ly, lx + cx * len, ly + cy * len);
          if (e.timer <= 0) {
            shoot(sc, e, e.aim!, 300, 'ebig');
            sfx('rail');
            fx.sparks(lx + cx * 8, ly + cy * 8, 0xff4d8d, 6, e.aim!, 30);
            e.st = 'move';
            e.timer = 2.2 + Math.random();
          }
        }
        break;
      }
      case 'popper': {
        if (e.st === 'move') {
          const [cx, cy] = sc.chaseDir(e);
          const wob = Math.sin(e.t * 9 + e.spin) * 0.5;
          mvx = (cx - cy * wob) * e.speed;
          mvy = (cy + cx * wob) * e.speed;
          if (dist < 30) {
            e.st = 'fuse';
            e.timer = 0.5;
            sfx('charge');
          }
        } else {
          e.timer -= adt;
          if (e.timer <= 0) {
            // goes off: a blast right here plus a ring of bullets (from killEnemy)
            sc.explode(e.x, e.y - e.oy, 30, 0, false, null);
            const keep = sc.suppressDrops;
            sc.killEnemy(e);
            sc.suppressDrops = keep;
            return;
          }
        }
        break;
      }
      case 'snapper': {
        // a chest that bites: it creeps, then lunges. Every third lunge it spits a ring.
        e.timer -= adt;
        if (e.st === 'move') {
          mvx = (dx / dist) * e.speed;
          mvy = (dy / dist) * e.speed;
          if (e.timer <= 0) {
            e.st = 'aim';
            e.timer = 0.4;
          }
        } else if (e.st === 'aim') {
          if (e.timer <= 0) {
            e.st = 'lunge';
            e.timer = 0.38;
            e.dvx = (dx / dist) * 190;
            e.dvy = (dy / dist) * 190;
            sfx('squish');
          }
        } else {
          mvx = e.dvx!;
          mvy = e.dvy!;
          if (e.timer <= 0) {
            e.st = 'move';
            e.timer = 0.9;
            e.n = (e.n || 0) + 1;
            if (e.n % 3 === 0) {
              for (let k = 0; k < 10; k++) shoot(sc, e, e.t + (k * TAU) / 10, 80);
              sfx('eshoot');
            }
          }
        }
        break;
      }
      case 'buzz': {
        // a flying bomb: it weaves in fast and goes off next to you. Shoot it first and it blows up its friends.
        if (e.st === 'move') {
          const wob = Math.sin(e.t * 6 + e.spin) * 0.7;
          mvx = (dx / dist - (dy / dist) * wob) * e.speed;
          mvy = (dy / dist + (dx / dist) * wob) * e.speed;
          if (dist < 24) {
            e.st = 'fuse';
            e.timer = 0.42;
            sfx('charge');
          }
        } else {
          e.timer -= adt;
          mvx = (dx / dist) * 20;
          mvy = (dy / dist) * 20;
          if (e.timer <= 0) {
            sc.explode(e.x, e.y - e.oy, 30, 0, false, null);
            const keep = sc.suppressDrops;
            sc.suppressDrops = true;
            sc.killEnemy(e);
            sc.suppressDrops = keep;
            return;
          }
        }
        break;
      }
      case 'snatch': {
        // a thief: it grabs a handful of your scrap and runs. Catch it to get the scrap back, with interest.
        if (e.st === 'move') {
          const [cx, cy] = sc.chaseDir(e);
          mvx = cx * e.speed;
          mvy = cy * e.speed;
          if (dist < 15 && pl.vulnerable() && pl.scrap > 0) {
            e.loot = Math.min(pl.scrap, 6 + 2 * sc.floor);
            pl.scrap -= e.loot;
            fx.text(pl.x, pl.y - 22, '-' + e.loot + ' scrap', '#ff7aa8', 10);
            if (!snatchTold) {
              // said once: losing scrap with no word of why would just feel like a bug
              snatchTold = true;
              sc.toast('A Snatcher took your scrap. Catch it to get it back.', '#ff7aa8');
            }
            fx.sparks(pl.x, pl.y - 8, 0xf5b680, 8);
            sfx('deny');
            e.st = 'flee';
            e.timer = 6;
          }
        } else {
          e.timer -= adt;
          // run from the player, sliding along whatever is in the way
          mvx = (-dx / dist + (-dy / dist) * 0.5 * e.strafe) * e.speed * 1.2;
          mvy = (-dy / dist + (dx / dist) * 0.5 * e.strafe) * e.speed * 1.2;
          if (Math.random() < dt * 0.8) e.strafe *= -1;
          if (Math.random() < dt * 6) fx.dustAt(e.x, e.y, 1);
          if (e.timer <= 0) {
            // it got away with the scrap
            fx.puff(e.x, e.y - e.oy, 0x8f9a4a, 8);
            fx.text(e.x, e.y - e.oy - 10, 'GOT AWAY', '#ff7aa8');
            e.loot = 0;
            const keep = sc.suppressDrops;
            sc.suppressDrops = true;
            sc.killEnemy(e);
            sc.suppressDrops = keep;
            return;
          }
        }
        break;
      }
      case 'mortar': {
        // keeps its distance and lobs three shells at where you are and where you are going
        e.timer -= adt;
        if (e.st === 'move') {
          if (dist < 95) {
            mvx = (-dx / dist) * e.speed;
            mvy = (-dy / dist) * e.speed;
          } else if (dist > 180) {
            const [cx, cy] = sc.chaseDir(e);
            mvx = cx * e.speed;
            mvy = cy * e.speed;
          }
          if (e.timer <= 0 && dist < 240) {
            e.st = 'aim';
            e.timer = 0.55;
          }
        } else if (e.timer <= 0) {
          const lead = Math.hypot(pl.vx, pl.vy) > 20 ? 0.5 : 0;
          for (let i = 0; i < 3; i++)
            sc.mortar(
              pl.x + pl.vx * lead * i + (i ? (Math.random() - 0.5) * 30 : 0),
              pl.y - 4 + pl.vy * lead * i + (i ? (Math.random() - 0.5) * 24 : 0),
              0.85 + i * 0.18,
              e,
            );
          fx.puff(e.x, e.y - e.oy - 6, 0xd4824a, 3);
          sfx('whistle');
          e.st = 'move';
          e.timer = 2.4 + Math.random() * 0.8;
        }
        break;
      }
      case 'burst': {
        // throws a slow orb at where you stand. Where it lands it bursts into a ring of shards.
        e.timer -= adt;
        if (e.orb) {
          e.orb.t -= adt;
          if (e.orb.t <= 0) {
            const a0 = Math.random() * TAU;
            for (let k = 0; k < 8; k++) shoot(sc, e, a0 + (k * TAU) / 8, 80, 'e', { x: e.orb.x, y: e.orb.y });
            fx.ring(e.orb.x, e.orb.y, 3, 0x9fdcff, 260);
            sfx('eshoot');
            e.orb = null;
          }
        }
        if (e.st === 'move') {
          if (dist > 150) {
            const [cx, cy] = sc.chaseDir(e);
            mvx = cx * e.speed;
            mvy = cy * e.speed;
          } else {
            mvx = (-dy / dist) * e.speed * 0.5 * e.strafe;
            mvy = (dx / dist) * e.speed * 0.5 * e.strafe;
          }
          if (e.timer <= 0 && dist < 200 && !e.orb) {
            e.st = 'aim';
            e.timer = 0.6;
          }
        } else if (e.timer <= 0) {
          const a = aimAt(sc, e),
            reach = Math.min(170, Math.max(40, dist)),
            sp = 62,
            T = reach / (sp * sc.bulletMul * 0.9);
          shoot(sc, e, a, sp, 'ebig', { life: T });
          e.orb = { x: e.x + Math.cos(a) * reach, y: e.y - e.oy + Math.sin(a) * reach, t: T };
          sfx('eshoot');
          e.st = 'move';
          e.timer = 2.6 + Math.random() * 0.8;
        }
        break;
      }
      case 'orbit': {
        // walks at you with three orbs circling it. The ring swings wide and close: mind its reach.
        const [cx, cy] = sc.chaseDir(e);
        if (dist > 30) {
          mvx = cx * e.speed;
          mvy = cy * e.speed;
        }
        if (!e.orbs)
          e.orbs = [0, 1, 2].map(() => sc.add.image(e.x, e.y, 'atlas', 'e_bullet').setDepth(D.BULLET).setScale(1.2));
        const rad = 34 + Math.sin(e.t * 1.9) * 18;
        e.orbs.forEach((o, i) => {
          const a = e.t * 2.3 + (i * TAU) / 3,
            ox = e.x + Math.cos(a) * rad,
            oy = e.y - e.oy + Math.sin(a) * rad * 0.85;
          o.setPosition(ox, oy).setVisible(e.live);
          if (e.live && pl.vulnerable() && Math.hypot(pl.x - ox, pl.y - 7 - oy) < 6) sc.hurtPlayer(1, ox, oy);
        });
        break;
      }
      case 'mend': {
        // a medic: it hides behind the others and mends the most damaged one. Deal with it first.
        if (dist < 100) {
          mvx = (-dx / dist) * e.speed;
          mvy = (-dy / dist) * e.speed;
        } else if (dist > 190) {
          const [cx, cy] = sc.chaseDir(e);
          mvx = cx * e.speed;
          mvy = cy * e.speed;
        }
        e.timer -= adt;
        if (e.timer <= 0) {
          e.timer = 0.4;
          let best: Enemy | null = null,
            worst = 0.98;
          for (const o of sc.enemies) {
            if (o === e || o.dead || !o.live || o.def.boss || o.type === 'mend') continue;
            const share = o.hp / o.maxHp;
            if (share < worst && Math.hypot(o.x - e.x, o.y - e.y) < 170) {
              worst = share;
              best = o;
            }
          }
          e.mate = best;
          if (best) {
            best.hp = Math.min(best.maxHp, best.hp + best.maxHp * 0.07);
            fx.sparks(best.x, best.y - best.oy, 0x8cf08a, 2);
          }
        }
        if (e.mate && (e.mate.dead || e.mate.hp >= e.mate.maxHp)) e.mate = null;
        if (e.mate) {
          const m = e.mate,
            pulse = 0.75 + 0.25 * Math.sin(e.t * 14);
          sc.laserG.lineStyle(3, 0x8cf08a, 0.5 * pulse).lineBetween(e.x, e.y - e.oy - 4, m.x, m.y - m.oy);
          sc.laserG.lineStyle(1, 0xb8ffb0, pulse).lineBetween(e.x, e.y - e.oy - 4, m.x, m.y - m.oy);
        }
        break;
      }
      case 'sprinkler': {
        e.timer -= adt;
        e.kx = 0;
        e.ky = 0;
        if (e.st === 'move') {
          if (e.timer <= 0 && dist < 260) {
            e.st = 'aim';
            e.timer = 0.5;
            e.spinDir = Math.random() < 0.5 ? 1 : -1;
          }
        } else if (e.st === 'aim') {
          if (e.timer <= 0) {
            e.st = 'burst';
            e.timer = 1.5;
            e.sub = 0;
          }
        } else {
          e.sub! -= adt;
          if (e.sub! <= 0) {
            e.sub = 0.12;
            e.spin += 0.3 * e.spinDir!;
            shoot(sc, e, e.spin, 96);
            shoot(sc, e, e.spin + Math.PI, 96);
            if (sc.floor >= 3) {
              shoot(sc, e, e.spin + Math.PI / 2, 96);
              shoot(sc, e, e.spin - Math.PI / 2, 96);
            }
            sfx('eshoot');
          }
          if (e.timer <= 0) {
            e.st = 'move';
            e.timer = 1.7 + Math.random() * 0.6;
          }
        }
        break;
      }
      case 'boss':
        bossAI(sc, e, adt, dist, dx, dy);
        if (e.st !== 'intro' && e.st !== 'spiral' && e.st !== 'cross' && dist > 80) {
          mvx = (dx / dist) * e.speed;
          mvy = (dy / dist) * e.speed;
        }
        break;
      case 'boss3':
        wardenAI(sc, e, adt, dist, dx, dy);
        if ((e.st === 'idle' || e.st === 'wiper') && dist > 80) {
          mvx = (dx / dist) * e.speed;
          mvy = (dy / dist) * e.speed;
        }
        break;
      case 'boss9':
        timekeeperAI(sc, e, adt);
        if (e.st === 'idle' && dist > 90) {
          mvx = (dx / dist) * e.speed;
          mvy = (dy / dist) * e.speed;
        }
        break;
      case 'boss8':
        copierAI(sc, e, adt, dist);
        if (e.st === 'idle' && dist > 80) {
          mvx = (dx / dist) * e.speed;
          mvy = (dy / dist) * e.speed;
        }
        break;
      case 'king':
        kingAI(sc, e, adt, dist);
        if (e.st === 'idle' && dist > 90) {
          mvx = (dx / dist) * e.speed;
          mvy = (dy / dist) * e.speed;
        }
        break;
      case 'boss4':
        shredderAI(sc, e, adt, dist, dx, dy);
        if (e.st === 'charge' && e.ph === 'go') {
          mvx = e.dvx!;
          mvy = e.dvy!;
        } else if (e.st === 'trail' && dist > 24) {
          const sp = e.hp < e.maxHp * 0.5 ? 74 : 62;
          mvx = (dx / dist) * sp;
          mvy = (dy / dist) * sp;
        } else if (e.st === 'idle' && dist > 80) {
          mvx = (dx / dist) * e.speed;
          mvy = (dy / dist) * e.speed;
        }
        break;
      case 'boss6':
        stamperAI(sc, e, adt, dist, dx, dy);
        if (e.st === 'idle' && dist > 80) {
          mvx = (dx / dist) * e.speed;
          mvy = (dy / dist) * e.speed;
        }
        break;
      case 'boss7':
        welderAI(sc, e, adt, dist, dx, dy);
        if (e.st === 'idle' && dist > 80) {
          mvx = (dx / dist) * e.speed;
          mvy = (dy / dist) * e.speed;
        }
        break;
      case 'boss5':
        magnetAI(sc, e, adt, dist, dx, dy);
        if ((e.st === 'idle' || e.st === 'bolts') && dist > 90) {
          mvx = (dx / dist) * e.speed;
          mvy = (dy / dist) * e.speed;
        }
        break;
      case 'boss2':
        crucibleAI(sc, e, adt, dist, dx, dy);
        if ((e.st === 'idle' || e.st === 'curtain') && dist > 70) {
          mvx = (dx / dist) * e.speed;
          mvy = (dy / dist) * e.speed;
        }
        break;
    }
  }

  // push apart from other enemies
  if (!e.def.boss) {
    for (const o of sc.enemies) {
      if (o === e || o.dead || o.def.boss) continue;
      const ox = e.x - o.x,
        oy = e.y - o.y,
        d = Math.hypot(ox, oy),
        min = e.r + o.r + 1;
      if (d < min && d > 0.01) {
        mvx += (ox / d) * 40;
        mvy += (oy / d) * 40;
      }
    }
  }

  // do not stand on top of the player
  if (!e.def.boss && e.st !== 'dash' && dist < e.r + 6) {
    mvx -= (dx / dist) * 70;
    mvy -= (dy / dist) * 70;
  }

  if (!e.def.speed) {
    mvx = 0;
    mvy = 0;
  } // bolted to the floor
  const hit = sc.moveBox(e, (mvx * slow + e.kx) * dt, (mvy * slow + e.ky) * dt);
  const damp = Math.pow(0.002, dt);
  e.kx *= damp;
  e.ky *= damp;
  if (e.type === 'boss4' && hit && e.st === 'charge' && e.ph === 'go') e.hitWall = true;
  if (e.type === 'ram' && e.st === 'dash' && hit) {
    e.st = 'move';
    e.timer = 1.2;
    e.stun = 0.9;
    fx.sparks(e.x, e.y - e.oy, 0xffd76a, 10);
    fx.shake(120, 0.006);
    sfx('crate');
    if (sc.floor >= 2) for (let i = 0; i < 8; i++) shoot(sc, e, (i * TAU) / 8, 90);
  }

  // touching the player hurts
  if (e.shrinkT > 0) {
    // tiny enemies cannot hurt you, and get flattened if you roll (or stomp) over them
    const cx = pl.x - e.x,
      cy = pl.y - 3 - (e.y - 3);
    if (!pl.dead && cx * cx + cy * cy < 100 && (pl.rolling || pl.combos.has('stomp'))) {
      sc.squish(e);
      return;
    }
  } else if (pl.rolling && !e.dead && !(e.bumpT! > e.t) && pl.items.includes('bumper')) {
    // Spiked Bumper: rolling into an enemy hurts it and shoves it away
    const cx = e.x - pl.x,
      cy = e.y - e.oy - (pl.y - 6),
      rr = e.r + 7,
      d = Math.hypot(cx, cy) || 1;
    if (d < rr) {
      e.bumpT = e.t + 0.5;
      const k = e.def.boss ? 20 : 150;
      e.kx += (cx / d) * k;
      e.ky += (cy / d) * k;
      sc.fx.sparks(e.x, e.y - e.oy, 0xb9c5d9, 8);
      sc.fx.text(e.x, e.y - e.oy - 12, 'BUMP', '#b9c5d9');
      sc.hitEnemy(e, 14 * pl.dmgMul, null, true);
      if (e.dead) return;
    }
  } else if ((e.type === 'snapper' && e.stun > 0) || e.hold! > 0) {
    // a Snapper that is still getting up cannot bite yet, and neither can a boss during its intro
  } else if (e.frozenT <= 0 && e.bubbleT <= 0 && pl.vulnerable() && !e.air && (e.type !== 'snatch' || pl.scrap <= 0)) {
    const cx = pl.x - e.x,
      cy = pl.y - 6 - (e.y - e.oy),
      rr = e.r + 4;
    if (cx * cx + cy * cy < rr * rr) sc.hurtPlayer(1, e.x, e.y);
  }

  // draw
  const telegraph = e.st === 'aim' || e.st === 'fuse' || (e.type === 'mend' && !!e.mate);
  let bob = 0;
  if (e.def.fly) bob = Math.sin(e.t * 5) * 1.5;
  if (e.air) bob -= e.air;
  if (e.bubbleT > 0) bob = -5 + Math.sin(e.t * 4) * 2;
  const dancing = e.danceT > 0;
  if (dancing) bob += -Math.abs(Math.sin(e.t * 11)) * 3;
  const moving = Math.abs(mvx) + Math.abs(mvy) > 2;
  // --- character: they pop in, hop as they walk, lean into their step, face you, flinch when hit, cheer when you get hurt
  const boss = !!e.def.boss,
    still = e.frozenT > 0 || e.bubbleT > 0;
  e.born += dt;
  if (e.hopT! > 0) e.hopT! -= dt;
  if (!e.def.fly && !boss && !still) {
    if (moving) bob -= Math.abs(Math.sin(e.t * 9)) * 1.6;
    if (e.hopT! > 0) bob -= Math.sin((1 - e.hopT! / 0.35) * Math.PI) * 5;
  }
  if (!boss && !still && !dancing && e.type !== 'ram' && e.type !== 'lancer' && Math.abs(dx) > 5)
    e.face = dx < 0 ? -1 : 1;
  const f = e.frozenT > 0 ? 0 : Math.floor(e.t * (e.type === 'drone' ? 14 : moving ? 8 : 3)) % 2;
  e.spr.setFrame(e.bare ? (f ? 'kingb1' : 'kingb0') : e.def.frames[f]);
  let jx = 0;
  if (telegraph || (e.def.boss && e.st === 'summon')) jx = (Math.random() - 0.5) * 2;
  if (e.lastOne && !still) jx += Math.sin(e.t * 46) * 0.7; // the last one standing shakes with fear
  if (boss && e.exposeT! > 0) jx += Math.sin(e.t * 60) * 1.2;
  e.spr.setPosition(e.x + jx, e.y - e.oy + bob);
  e.spr.setDepth(e.y);
  e.shadow.setPosition(e.x, e.y);
  // a cyan ring shows an enemy that a Guard is shielding
  if (e.guardT > 0) {
    e.guardT -= dt;
    if (!e.sh) e.sh = sc.add.image(e.x, e.y, 'atlas', 'ringfx').setTint(0x7ef4ff).setBlendMode('ADD').setDepth(D.FX);
    e.sh
      .setVisible(true)
      .setPosition(e.x, e.y - e.oy)
      .setScale(e.r / 6.5)
      .setAlpha(0.7 + Math.sin(e.t * 12) * 0.2);
  } else if (e.sh) e.sh.setVisible(false);
  if (e.aura) e.aura.setPosition(e.x, e.y - e.oy).setAlpha(0.45 + Math.sin(e.t * 6) * 0.12);
  if (e.type === 'ram') {
    if (e.st === 'dash' || e.st === 'aim') e.spr.setFlipX(e.dirX < 0);
    else if (Math.abs(dx) > 4) e.spr.setFlipX(dx < 0);
  }
  if (e.type === 'lancer') {
    if (e.st === 'aim') e.spr.setFlipX(Math.cos(e.aim!) < 0);
    else if (Math.abs(dx) > 4) e.spr.setFlipX(dx < 0);
  }
  // wind-up before an attack: swell slowly, so you can read it. A hit squashes them for a moment.
  let sq = telegraph ? 1.08 + Math.sin(e.t * 40) * 0.06 : 1;
  if (e.flash > 0 && !boss) sq *= 1.22;
  const pop = e.born < 0.22 && !boss ? 0.35 + 0.8 * Math.sin((e.born / 0.22) * Math.PI * 0.62) : 1;
  const sz = (e.shrinkT > 0 ? 0.5 : 1) * (e.champ ? 1.7 : e.elite ? 1.25 : 1) * pop * (e.form2 ? 1.2 : 1);
  if (e.champ && e.live) {
    // the champion wears its health over its head
    const w = 30,
      bx = e.x - w / 2,
      by = e.y - e.oy * 1.7 - 12;
    sc.laserG.fillStyle(0x0b0e16, 0.9).fillRect(bx - 1, by - 1, w + 2, 5);
    sc.laserG.fillStyle(0xff4d8d, 1).fillRect(bx, by, Math.max(0, (w * e.hp) / e.maxHp), 3);
  }
  e.spr.setScale(sq * sz, (2 - sq) * sz);
  e.spr.rotation = dancing
    ? Math.sin(e.t * 11) * 0.3
    : !boss && !e.def.fly && moving && !still
      ? Math.max(-0.14, Math.min(0.14, mvx / 260))
      : 0;
  // a hit knocks them back on their heels for a moment
  if (e.flash > 0 && !boss && !dancing) e.spr.rotation += (e.x < pl.x ? -1 : 1) * 0.2;
  if (!boss && !dancing && e.type !== 'ram' && e.type !== 'lancer') e.spr.setFlipX(e.face < 0);
  if (dancing && !e.def.boss) e.spr.setFlipX(Math.sin(e.t * 5.5) > 0);
  if (e.bub)
    e.bub
      .setPosition(e.x, e.y - e.oy + bob)
      .setDepth(e.y + 1)
      .setScale((e.r / 3.4) * (1 + Math.sin(e.t * 9) * 0.05));
  if (e.flash > 0) e.spr.setTintFill(0xffffff);
  else if (e.frozenT > 0) e.spr.setTint(0x8fd4ff);
  else if (e.shrinkT > 0) e.spr.setTint(0xb8ffb0);
  else if (telegraph && Math.floor(e.t * 16) % 2) e.spr.setTintFill(0xffc0d6);
  else if (e.burnT > 0) e.spr.setTint(Math.floor(e.t * 12) % 2 ? 0xffb070 : 0xffd9a0);
  else if (e.chillT > 0) e.spr.setTint(0xbfe6ff);
  else if (boss && e.exposeT! > 0) e.spr.setTint(Math.floor(e.t * 10) % 2 ? 0xffe08a : 0xffffff);
  else if (e.type === 'pylon') e.spr.setTint(0x7ef4ff);
  else if (e.form2) e.spr.setTint(0xff9aa8);
  else e.spr.clearTint();
}

// ---------- The Copier ----------
// It does what you do. Its volleys take the shape of the gun in your hand, it dashes when you roll,
// and the steps you just took blow up behind you. A light bar scans the room: roll through it.
let copyTold = false;
// The Timekeeper: the factory clock. Its hands sweep the room, it ticks out shots like the numbers on a dial,
// and it stops its own shots in the air before letting them all go at once.
function clockHand(sc: GameScene, e: Enemy, a: number, len: number, hot: boolean) {
  const x1 = e.x,
    y1 = e.y - e.oy,
    x2 = x1 + Math.cos(a) * len,
    y2 = y1 + Math.sin(a) * len,
    g = sc.laserG;
  if (!hot) {
    g.lineStyle(2, 0xff2d55, 0.3 + 0.35 * Math.abs(Math.sin(e.t * 20))).lineBetween(x1, y1, x2, y2);
    return;
  }
  g.lineStyle(8, 0xff2d55, 0.28).lineBetween(x1, y1, x2, y2);
  g.lineStyle(3, 0xff4d6d, 0.95).lineBetween(x1, y1, x2, y2);
  g.lineStyle(1, 0xffe0e6, 0.95).lineBetween(x1, y1, x2, y2);
  if (Math.random() < 0.3) sc.fx.sparks(x2, y2, 0xff4d6d, 1);
  const pl = sc.player;
  if (pl.vulnerable() && distToSeg(pl.x, pl.y - 7, { x1, y1, x2, y2 }) < 6) sc.hurtPlayer(1, e.x, e.y);
}
function timekeeperAI(sc: GameScene, e: Enemy, dt: number) {
  const fx = sc.fx,
    pl = sc.player,
    hy = e.y - e.oy,
    phase2 = e.hp < e.maxHp * rage(sc, e);
  if (phase2 && !e.enraged) {
    e.enraged = true;
    e.st = 'idle';
    e.timer = 1.2;
    fx.ring(e.x, hy, 6, 0xffd24a, 600);
    fx.shake(400, 0.012);
    sfx('boss');
    sc.toast('The Timekeeper is running fast!');
    sc.bullets.clearEnemy(e.x, e.y, 9999);
    e.hung = [];
  }
  // shots it has stopped in the air: when their time is up they all fly at where you are now
  if (e.hung && e.hung.length) {
    let go = false;
    for (const h of e.hung) {
      h.t -= dt;
      if (h.t <= 0) go = true;
    }
    if (go) {
      for (const h of e.hung)
        shoot(sc, e, Math.atan2(pl.y - 7 - h.y, pl.x - h.x), 104, 'e', { x: h.x, y: h.y, life: 4 });
      e.hung = [];
      sfx('eshoot');
    }
  }
  e.timer -= dt;
  const rest = phase2 ? 1.0 : 1.5;
  const done = () => {
    if (e.timer <= 0) {
      e.st = 'idle';
      e.timer = rest;
    }
  };
  switch (e.st) {
    case 'intro':
      if (e.timer <= 0) {
        e.st = 'idle';
        e.timer = 0.6;
      }
      break;
    case 'idle':
      if (e.timer <= 0) {
        if (!e.patterns!.length) {
          e.patterns = ['hands', 'tick', 'stop', 'tick', 'hands', 'stop'];
          e.patterns.sort(() => Math.random() - 0.5);
        }
        e.st = e.patterns!.pop()!;
        e.sub = 0;
        e.n = 0;
        if (e.st === 'hands') {
          // the hands start pointing away from you, and show as thin lines for a moment before they burn
          e.aim = aimAt(sc, e) + Math.PI * 0.6;
          e.spin = e.aim + Math.PI * 0.5;
          e.strafe = Math.random() < 0.5 ? 1 : -1;
          e.timer = phase2 ? 6 : 5;
          sfx('charge');
        } else if (e.st === 'tick')
          e.timer = 12; // (it ends when the last shot has gone)
        else {
          // (a short wind-up before the first fan)
          e.timer = phase2 ? 4.6 : 3.4;
          e.sub = 0.4;
          sfx('charge');
        }
      }
      break;
    case 'hands': {
      // (the fast half has a third hand, so it shows its warning lines for longer)
      const total = phase2 ? 6 : 5,
        hot = total - e.timer > (phase2 ? 1.4 : 0.9);
      if (hot) {
        e.aim! += e.strafe * (phase2 ? 1.3 : 1.05) * dt;
        e.spin! -= e.strafe * 0.62 * dt;
      }
      clockHand(sc, e, e.aim!, 200, hot);
      clockHand(sc, e, e.spin!, 112, hot);
      // the stub behind the long hand: short, so the far side of the room stays open
      if (phase2) clockHand(sc, e, e.aim! + Math.PI, 64, hot);
      done();
      break;
    }
    case 'tick': {
      // one shot for each number on the dial, in order, round and round
      e.sub! -= dt;
      if (e.sub! <= 0) {
        e.sub = phase2 ? 0.1 : 0.13;
        const laps = phase2 ? 3 : 2,
          k = e.n!,
          a = (k % 12) * (TAU / 12) - TAU / 4 + Math.floor(k / 12) * (TAU / 24);
        shoot(sc, e, a, 78);
        if (phase2) shoot(sc, e, a + Math.PI, 78);
        fx.sparks(e.x + Math.cos(a) * 16, hy + Math.sin(a) * 16, 0xffd24a, 1);
        sfx('tick');
        e.n = k + 1;
        if (e.n >= laps * 12) {
          e.st = 'idle';
          e.timer = rest;
        }
      }
      break;
    }
    case 'stop': {
      // a fan of shots that stops in the air and hangs there. A moment later they all come for you.
      e.sub! -= dt;
      const volleys = phase2 ? 3 : 2;
      if (e.sub! <= 0 && e.n! < volleys) {
        e.sub = 1.15;
        e.n = e.n! + 1;
        const a0 = aimAt(sc, e),
          cnt = phase2 ? 9 : 7,
          v = 170 * sc.bulletMul * 0.9;
        if (!e.hung) e.hung = [];
        for (let i = 0; i < cnt; i++) {
          const a = a0 + (i - (cnt - 1) / 2) * 0.26,
            d = 70 + (i % 2) * 34,
            T = d / v,
            x = e.x + Math.cos(a) * d,
            y = hy + Math.sin(a) * d;
          shoot(sc, e, a, 170, 'e', { life: T });
          // (a shot that barely moves takes its place, so it is seen to hang there)
          sc.time.delayedCall(T * 1000, () => {
            if (e.dead || sc.over) return;
            shoot(sc, e, a, 3, 'e', { x, y, life: 0.95 });
            e.hung!.push({ x, y, t: 0.95 });
          });
        }
        sfx('eshoot');
      }
      done();
      break;
    }
  }
}
function copierAI(sc: GameScene, e: Enemy, dt: number, dist: number) {
  const fx = sc.fx,
    pl = sc.player,
    hy = e.y - e.oy,
    phase2 = e.hp < e.maxHp * rage(sc, e),
    room = sc.activeRoom || sc.curRoom;
  if (phase2 && !e.enraged) {
    e.enraged = true;
    e.st = 'idle';
    e.timer = 1.2;
    fx.ring(e.x, hy, 6, 0x7ef4ff, 600);
    fx.shake(400, 0.012);
    sfx('boss');
    sc.toast('The Copier runs double-sided!');
    sc.bullets.clearEnemy(e.x, e.y, 9999);
  }
  // you roll, it dashes: to your side, and it answers with a quick fan
  e.copyCd = (e.copyCd || 0) - dt;
  if (!pl.rolling) e.sawRoll = false;
  else if (!e.sawRoll && e.st !== 'intro' && e.st !== 'scan') {
    e.sawRoll = true;
    if (e.copyCd <= 0 && room) {
      e.copyCd = phase2 ? 1.6 : 2.4;
      const a = Math.atan2(pl.y - e.y, pl.x - e.x) + (Math.random() < 0.5 ? 1 : -1) * 1.2;
      const tx = Math.max((room.x + 2) * TILE, Math.min((room.x + room.w - 2) * TILE, e.x + Math.cos(a) * 64)),
        ty = Math.max((room.y + 2) * TILE, Math.min((room.y + room.h - 2) * TILE, e.y + Math.sin(a) * 52));
      const p = sc.freeSpotNear(tx, ty);
      fx.puff(e.x, hy, 0xb9c5d9, 5);
      e.x = p.x;
      e.y = p.y;
      e.kx = 0;
      e.ky = 0;
      fx.ring(e.x, e.y - e.oy, 3, 0x7ef4ff, 240);
      sfx('whoosh');
      sc.time.delayedCall(280, () => {
        if (e.dead || sc.over || e.stun > 0) return;
        const n = phase2 ? 5 : 3,
          aim = aimAt(sc, e);
        for (let i = 0; i < n; i++) shoot(sc, e, aim + (i - (n - 1) / 2) * 0.2, 112);
        sfx('eshoot');
      });
    }
  }
  e.timer -= dt;
  const rest = phase2 ? 1.0 : 1.5;
  const done = (extra = 0) => {
    if (e.timer <= 0) {
      e.st = 'idle';
      e.timer = rest + extra;
    }
  };
  switch (e.st) {
    case 'intro':
      if (e.timer <= 0) {
        e.st = 'idle';
        e.timer = 0.6;
      }
      break;
    case 'idle':
      if (e.timer <= 0) {
        if (!e.patterns!.length) {
          e.patterns = phase2 ? ['mirror', 'echo', 'scan', 'mirror', 'print'] : ['mirror', 'echo', 'scan'];
          e.patterns.sort(() => Math.random() - 0.5);
        }
        e.st = e.patterns!.pop()!;
        e.sub = 0.4;
        e.n = 0;
        e.timer = { mirror: 3, echo: 3.4, scan: 3.3, print: 1.8 }[e.st]!;
        if (e.st === 'scan' || e.st === 'print') sfx('charge');
        if (e.st === 'mirror' && !copyTold) {
          copyTold = true;
          fx.text(e.x, hy - 30, 'IT COPIES YOUR GUN', '#7ef4ff', 12, 22, 1600);
        }
      }
      break;
    case 'mirror': {
      // the shape of your gun: a wide gun gives wide fans, a fast gun gives fast thin bursts
      e.sub! -= dt;
      if (e.sub! <= 0 && e.timer > 0.3) {
        const def = GUNS[pl.gun.id];
        const n = Math.max(3, Math.min(9, 1 + 2 * Math.min(def.count, 4))),
          gap = n >= 7 ? 0.15 : 0.2,
          aim = aimAt(sc, e) + (e.n++ % 2 ? gap / 2 : 0);
        e.sub = Math.max(0.36, Math.min(0.85, (def.delay / 1000) * 2.2));
        for (let i = 0; i < n; i++)
          shoot(sc, e, aim + (i - (n - 1) / 2) * gap, Math.max(88, Math.min(128, def.speed * 0.36)));
        fx.ring(e.x, hy, 2, 0x7ef4ff, 160);
        sfx('eshoot');
      }
      done();
      break;
    }
    case 'echo': {
      // every step you take is marked, and goes off a moment later: keep moving, and do not double back
      e.sub! -= dt;
      if (e.sub! <= 0 && e.timer > 1.3) {
        e.sub = phase2 ? 0.17 : 0.22;
        sc.mortar(pl.x, pl.y, 1.15, e);
        if (e.n++ % 3 === 0) sfx('tick');
      }
      done();
      break;
    }
    case 'scan': {
      // a bar of light crosses the whole room, top to bottom. In its second half a second bar comes up to meet it.
      if (!room) {
        done();
        break;
      }
      const x0 = (room.x + 0.5) * TILE,
        x1 = (room.x + room.w - 0.5) * TILE,
        y0 = (room.y + 1) * TILE,
        y1 = (room.y + room.h - 0.5) * TILE,
        k = 1 - e.timer / 3.3;
      const bar = (y: number, hot: boolean) => {
        if (!hot) {
          sc.laserG.lineStyle(2, 0xff4d6d, 0.35 + 0.35 * Math.abs(Math.sin(e.t * 20))).lineBetween(x0, y, x1, y);
          return;
        }
        // red, like every other beam that hurts
        sc.laserG.lineStyle(9, 0xff2d55, 0.3).lineBetween(x0, y, x1, y);
        sc.laserG.lineStyle(4, 0xff4d6d, 0.95).lineBetween(x0, y, x1, y);
        sc.laserG.lineStyle(1, 0xffe0e6, 0.95).lineBetween(x0, y, x1, y);
        if (pl.vulnerable() && Math.abs(pl.y - 7 - y) < 5) sc.hurtPlayer(1, pl.x, y);
      };
      const warn = 0.24; // the first part only shows where the bars start
      if (k < warn) {
        bar(y0, false);
        if (phase2) bar(y1, false);
      } else {
        const m = (k - warn) / (1 - warn);
        bar(y0 + (y1 - y0) * m, true);
        if (phase2) bar(y1 - (y1 - y0) * m, true);
        if (!e.n) {
          e.n = 1;
          sfx('whoosh');
        }
      }
      done(0.2);
      break;
    }
    case 'print': {
      // it prints two helpers. If enough are about, it prints a ring.
      if (e.timer <= 1 && !e.n) {
        e.n = 1;
        if (room && sc.enemies.filter((o) => !o.dead && !o.def.boss).length < 3) {
          for (const t of ['scuttler', 'scuttler']) {
            const p = sc.randomSpot(room, 70);
            fx.lightning(e.x, hy, p.x, p.y - 6, 0x7ef4ff);
            sc.telegraphSpawn(t, p.x, p.y, 600);
          }
          sfx('spawn');
        } else for (let i = 0; i < 16; i++) shoot(sc, e, e.spin + (i * TAU) / 16, 82);
      }
      done();
      break;
    }
  }
}

// ---------- The Scrap King ----------
// Unit 00 sits in his heap and throws the yard at you. The crown is his best weapon and his weak spot:
// while it is in the air he takes much more damage, so the throw is the moment to hit him.
const CROWN_T = 2.5;
let crownTold = false;
function kingCrown(sc: GameScene, e: Enemy, dt: number) {
  const c = e.crown!,
    pl = sc.player;
  c.t += dt;
  const k = Math.sin(Math.min(1, c.t / CROWN_T) * Math.PI); // out, then back
  c.x = e.x + Math.cos(c.a) * c.reach * k;
  c.y = e.y - e.oy - 16 * (1 - k) + Math.sin(c.a) * c.reach * k;
  if (!e.crownSpr) e.crownSpr = sc.add.image(c.x, c.y, 'atlas', 'crown').setDepth(D.BULLET).setScale(1.5);
  e.crownSpr.setPosition(c.x, c.y).setRotation(c.t * 13);
  if (Math.random() < 0.35) sc.fx.sparks(c.x, c.y, 0xffc93c, 1);
  if (!c.hit && pl.vulnerable() && Math.hypot(pl.x - c.x, pl.y - 7 - c.y) < 12) {
    c.hit = true;
    sc.hurtPlayer(1, c.x, c.y);
  }
  if (!c.burst && c.t >= CROWN_T / 2) {
    // at the far end of its flight it throws a ring
    c.burst = true;
    const n = e.enraged ? 14 : 10,
      a0 = Math.random() * TAU;
    for (let i = 0; i < n; i++) shoot(sc, e, a0 + (i * TAU) / n, 70, 'e', { x: c.x, y: c.y });
    sc.fx.ring(c.x, c.y, 3, 0xffc93c, 260);
    sfx('eshoot');
  }
  if (c.t >= CROWN_T || e.dead) {
    e.crown = null;
    e.bare = false;
    e.crownSpr.destroy();
    e.crownSpr = null;
    if (!e.dead) {
      sc.fx.ring(e.x, e.y - e.oy - 14, 2.4, 0xffc93c, 220);
      sfx('clank');
    }
  }
}
function kingAI(sc: GameScene, e: Enemy, dt: number, dist: number) {
  const fx = sc.fx,
    pl = sc.player,
    hy = e.y - e.oy,
    phase2 = e.hp < e.maxHp * rage(sc, e);
  if (phase2 && !e.enraged) {
    e.enraged = true;
    e.st = 'idle';
    e.timer = 1.2;
    fx.ring(e.x, hy, 6, 0xffc93c, 600);
    fx.shake(400, 0.012);
    sfx('boss');
    sc.toast('The heap is waking up!', '#ffd866');
    sc.bullets.clearEnemy(e.x, e.y, 9999);
  }
  e.timer -= dt;
  const rest = phase2 ? 1.0 : 1.5;
  const done = (extra = 0) => {
    if (e.timer <= 0) {
      e.st = 'idle';
      e.timer = rest + extra;
    }
  };
  const room = sc.activeRoom || sc.curRoom;
  switch (e.st) {
    case 'intro':
      if (e.timer <= 0) {
        e.st = 'idle';
        e.timer = 0.6;
      }
      break;
    case 'idle':
      if (e.timer <= 0) {
        if (!e.patterns!.length) {
          // the crown comes round twice per set: it is the fight's opening
          e.patterns = phase2
            ? ['crown', 'rain', 'fans', 'raise', 'quake', 'crown']
            : ['crown', 'rain', 'fans', 'raise'];
          e.patterns.sort(() => Math.random() - 0.5);
        }
        e.st = e.patterns!.pop()!;
        e.sub = 0.3;
        e.n = 0;
        e.timer = { crown: 3.4, rain: 3.2, fans: 2.7, raise: 1.8, quake: 3.3 }[e.st]!;
        if (e.st === 'crown') {
          e.sub = 0.7;
          sfx('charge');
          fx.ring(e.x, hy - 14, 3, 0xffc93c, 600, 2.4);
        }
        if (e.st === 'raise') sfx('charge');
      }
      break;
    case 'crown': {
      // a short wind-up, then the crown flies at you and comes back. He is bare-headed, and weak, until it lands.
      e.sub! -= dt;
      if (e.sub! <= 0 && !e.n) {
        e.n = 1;
        e.bare = true;
        e.crown = {
          x: e.x,
          y: hy - 16,
          a: aimAt(sc, e),
          t: 0,
          reach: Math.max(90, Math.min(190, dist + 34)),
          hit: false,
          burst: false,
        };
        e.exposeT = Math.max(e.exposeT || 0, CROWN_T);
        sfx('whistle');
        if (!crownTold) {
          crownTold = true;
          fx.text(e.x, hy - 34, 'CROWN OFF!  HIT HIM NOW', '#ffd866', 12, 22, 1600);
        }
      }
      done();
      break;
    }
    case 'rain': {
      // junk falls where you stand and where you are going. The rings on the floor show where.
      e.sub! -= dt;
      if (e.sub! <= 0 && e.timer > 0.9) {
        e.sub = phase2 ? 0.26 : 0.34;
        const lead = e.n++ % 3 === 0;
        let x = pl.x + (lead ? pl.vx * 0.5 : (Math.random() - 0.5) * 110),
          y = pl.y + (lead ? pl.vy * 0.5 : (Math.random() - 0.5) * 90);
        if (room) {
          x = Math.max((room.x + 1.5) * TILE, Math.min((room.x + room.w - 1.5) * TILE, x));
          y = Math.max((room.y + 1.5) * TILE, Math.min((room.y + room.h - 1.5) * TILE, y));
        }
        sc.mortar(x, y, 0.95, e);
        if (phase2 && lead)
          sc.time.delayedCall(950, () => {
            if (e.dead || sc.over) return;
            for (let i = 0; i < 4; i++) shoot(sc, e, e.spin + (i * TAU) / 4, 66, 'e', { x, y });
            e.spin += 0.5;
          });
        if (e.n % 2) sfx('whistle');
      }
      done();
      break;
    }
    case 'fans': {
      // wide fans thrown at you. Every other one is shifted, so the gap you stood in closes.
      e.sub! -= dt;
      if (e.sub! <= 0 && e.timer > 0.4) {
        e.sub = 0.6;
        const n = phase2 ? 9 : 7,
          a = aimAt(sc, e) + (e.n++ % 2 ? 0.09 : 0);
        for (let i = 0; i < n; i++)
          shoot(sc, e, a + (i - (n - 1) / 2) * 0.18, 100, i === (n - 1) / 2 && e.n % 2 ? 'ebig' : 'e');
        sfx('thump');
        fx.shake(60, 0.003);
      }
      done();
      break;
    }
    case 'raise': {
      // he powers up spare units from the heap. If enough are standing, he throws a slow ring.
      if (e.timer <= 1 && !e.n) {
        e.n = 1;
        if (room && sc.enemies.filter((o) => !o.dead && !o.def.boss).length < 3) {
          const cast = phase2 ? ['scuttler', 'popper', 'drone'] : ['scuttler', 'drone'];
          for (const t of cast) {
            const p = sc.randomSpot(room, 80);
            fx.lightning(e.x, hy, p.x, p.y - 6, 0xffc93c);
            sc.telegraphSpawn(t, p.x, p.y, 600);
          }
          sfx('spawn');
        } else for (let i = 0; i < 16; i++) shoot(sc, e, e.spin + (i * TAU) / 16, 78);
      }
      done();
      break;
    }
    case 'quake': {
      // he slams the heap: three rings, each with three doors that turn a little every time
      e.sub! -= dt;
      if (e.sub! <= 0 && e.n < 3) {
        e.sub = 0.95;
        const n = 27,
          gap = (e.n * 4 + Math.floor(e.spin * 3)) % 9;
        for (let i = 0; i < n; i++) {
          if ((i + gap) % 9 < 3) continue;
          shoot(sc, e, (i * TAU) / n, 64, i % 9 === 4 ? 'ebig' : 'e');
        }
        e.n++;
        fx.ring(e.x, e.y, 7, 0xffa040, 420);
        fx.shake(160, 0.008);
        sfx('thump');
      }
      done(0.3);
      break;
    }
  }
}

// ---------- The Stamper ----------
// It jumps. While it is in the air you cannot hit it, and its shadow hunts you. Get out from under it.
// The Welder fights with laser beams. A thin line shows where a beam will be; then it burns.
// Roll through a beam, outrun it, or stand behind a crate.
let snatchTold = false;
const WELD = 0xff6a3c;
function weldLine(sc: GameScene, e: Enemy, a: number, hot: boolean) {
  const segs = castBeam(sc, e.x, e.y - e.oy, a, { range: 560, bounces: 0, dmg: 0, width: 0 });
  if (!hot) {
    // the warning: a thin line that flickers faster as the beam gets close
    const al = 0.4 + 0.4 * Math.abs(Math.sin(e.t * 22));
    sc.laserG.lineStyle(2, WELD, al);
    for (const s of segs) sc.laserG.lineBetween(s.x1, s.y1, s.x2, s.y2);
    return;
  }
  drawBeam(sc.laserG, segs, WELD, 3 + Math.random());
  const pl = sc.player;
  for (const s of segs) {
    if (Math.random() < 0.3) sc.fx.sparks(s.x2, s.y2, WELD, 1);
    if (pl.vulnerable() && distToSeg(pl.x, pl.y - 7, s) < 6) sc.hurtPlayer(1, e.x, e.y);
  }
}
function welderAI(sc: GameScene, e: Enemy, dt: number, dist: number, dx: number, dy: number) {
  const fx = sc.fx,
    pl = sc.player,
    phase2 = e.hp < e.maxHp * rage(sc, e);
  if (phase2 && !e.enraged) {
    e.enraged = true;
    fx.ring(e.x, e.y - e.oy, 6, 0xff4d8d, 600);
    fx.shake(400, 0.012);
    sfx('boss');
    sc.toast('The Welder lights a second beam!');
  }
  e.timer -= dt;
  const rest = phase2 ? 0.9 : 1.4;
  const toIdle = () => {
    e.st = 'idle';
    e.timer = rest;
  };
  // An EMP puts the lasers out too: the attack in progress is dropped, and nothing new starts until the jam is over.
  if (sc.jamT > 0 && e.st !== 'intro') {
    if (e.st !== 'idle') {
      fx.text(e.x, e.y - e.oy - 30, 'LASERS OUT', '#7ef4ff', 10);
      fx.sparks(e.x, e.y - e.oy, 0x7ef4ff, 10);
    }
    e.st = 'idle';
    e.timer = Math.max(e.timer, sc.jamT + 0.3);
    return;
  }
  switch (e.st) {
    case 'intro':
      if (e.timer <= 0) {
        e.st = 'idle';
        e.timer = 0.6;
      }
      break;
    case 'idle':
      if (e.timer <= 0) {
        if (!e.patterns!.length) {
          e.patterns = ['sweep', 'cross', 'sparks', 'drops', 'seal'];
          e.patterns.sort(() => Math.random() - 0.5);
        }
        e.st = e.patterns!.pop()!;
        e.ph = 'warn';
        e.sub = 0;
        if (e.st === 'sweep') {
          // start to one side of the player and sweep across them
          e.spinDir = Math.random() < 0.5 ? 1 : -1;
          e.aim = Math.atan2(dy, dx) - 0.95 * e.spinDir;
          e.n = phase2 ? 2 : 1;
          e.timer = 0.85;
          sfx('charge');
        } else if (e.st === 'cross') {
          e.aim = Math.atan2(dy, dx);
          e.n = phase2 ? 4 : 3;
          e.timer = 0.75;
          sfx('charge');
        } else if (e.st === 'sparks') {
          e.n = phase2 ? 5 : 3;
          e.spin = Math.random() * TAU;
        } else if (e.st === 'seal') {
          e.sealX = pl.x;
          e.sealY = pl.y - 7;
          e.timer = 0.95;
          e.n = 0;
          sfx('charge');
        } else {
          e.n = phase2 ? 7 : 5;
        }
      }
      break;
    case 'sweep': {
      const beams = phase2 ? 2 : 1,
        T = phase2 ? 1.5 : 1.8;
      if (e.ph === 'warn') {
        for (let k = 0; k < beams; k++) weldLine(sc, e, e.aim! + k * Math.PI, false);
        if (e.timer <= 0) {
          e.ph = 'fire';
          e.timer = T;
          sfx('sun');
          fx.shake(160, 0.006);
        }
      } else {
        e.aim! += ((e.spinDir! * 1.9) / T) * dt;
        for (let k = 0; k < beams; k++) weldLine(sc, e, e.aim! + k * Math.PI, true);
        if (e.timer <= 0) {
          if (--e.n > 0) {
            // and back the other way
            e.spinDir! *= -1;
            e.ph = 'warn';
            e.timer = 0.6;
            sfx('charge');
          } else toIdle();
        }
      }
      break;
    }
    case 'cross': {
      const arms = phase2 ? 6 : 4;
      if (e.ph === 'warn') {
        for (let k = 0; k < arms; k++) weldLine(sc, e, e.aim! + (k * TAU) / arms, false);
        if (e.timer <= 0) {
          e.ph = 'fire';
          e.timer = 0.4;
          sfx('sun');
          fx.shake(120, 0.005);
        }
      } else {
        for (let k = 0; k < arms; k++) weldLine(sc, e, e.aim! + (k * TAU) / arms, true);
        if (e.timer <= 0) {
          if (--e.n > 0) {
            // the next cross is turned, and one arm points at you again
            e.aim = Math.atan2(pl.y - e.y, pl.x - e.x) + (e.n % 2 ? Math.PI / arms : 0);
            e.ph = 'warn';
            e.timer = phase2 ? 0.6 : 0.7;
            sfx('charge');
          } else toIdle();
        }
      }
      break;
    }
    case 'sparks':
      // rings of slow welding sparks, each ring turned a little
      e.sub! -= dt;
      if (e.sub! <= 0) {
        e.sub = 0.55;
        const n = 14;
        for (let k = 0; k < n; k++) shoot(sc, e, e.spin + (k * TAU) / n, 74);
        e.spin += TAU / n / 2;
        sfx('eshoot');
        if (--e.n <= 0) toIdle();
      }
      break;
    case 'seal': {
      // it welds a box shut around you. Roll out while the lines are thin, or stay in and dodge in a small space.
      const R = phase2 ? 40 : 46,
        cx = e.sealX!,
        cy = e.sealY!,
        hot = e.ph !== 'warn';
      const sides: [number, number, number, number][] = [
        [cx - R, cy - R, cx + R, cy - R],
        [cx + R, cy - R, cx + R, cy + R],
        [cx + R, cy + R, cx - R, cy + R],
        [cx - R, cy + R, cx - R, cy - R],
      ];
      for (const [x1, y1, x2, y2] of sides) {
        if (!hot) {
          sc.laserG.lineStyle(2, 0xff4d6d, 0.3 + 0.4 * Math.abs(Math.sin(e.t * 18))).lineBetween(x1, y1, x2, y2);
          continue;
        }
        sc.laserG.lineStyle(8, 0xff2d55, 0.3).lineBetween(x1, y1, x2, y2);
        sc.laserG.lineStyle(3, 0xff4d6d, 0.95).lineBetween(x1, y1, x2, y2);
        sc.laserG.lineStyle(1, 0xffe0e6, 0.95).lineBetween(x1, y1, x2, y2);
        if (pl.vulnerable() && distToSeg(pl.x, pl.y - 7, { x1, y1, x2, y2 }) < 5) sc.hurtPlayer(1, pl.x, pl.y - 7);
      }
      if (!hot) {
        if (e.timer <= 0) {
          e.ph = 'fire';
          e.timer = phase2 ? 2.3 : 1.9;
          e.sub = 0.3;
          sfx('sun');
          fx.shake(140, 0.005);
        }
      } else {
        // a few slow aimed shots, so standing still inside is not safe either
        e.sub! -= dt;
        if (e.sub! <= 0) {
          e.sub = 0.5;
          shoot(sc, e, aimAt(sc, e), 78);
          sfx('eshoot');
        }
        if (e.timer <= 0) toIdle();
      }
      break;
    }
    case 'drops':
      // blobs of hot metal land where you are standing: keep moving
      e.sub! -= dt;
      if (e.sub! <= 0) {
        e.sub = phase2 ? 0.32 : 0.42;
        sc.mortar(pl.x + (Math.random() - 0.5) * 24, pl.y - 4 + (Math.random() - 0.5) * 18, 0.75, e);
        if (--e.n <= 0) toIdle();
      }
      break;
    default:
      toIdle();
  }
}

function stamperAI(sc: GameScene, e: Enemy, dt: number, dist: number, dx: number, dy: number) {
  const fx = sc.fx,
    pl = sc.player,
    phase2 = e.hp < e.maxHp * rage(sc, e);
  if (phase2 && !e.enraged) {
    e.enraged = true;
    fx.ring(e.x, e.y - e.oy, 6, 0xff4d8d, 600);
    fx.shake(400, 0.012);
    sfx('boss');
    sc.toast('The Stamper speeds up!');
  }
  e.timer -= dt;
  const rest = phase2 ? 1.0 : 1.5;
  switch (e.st) {
    case 'intro':
      if (e.timer <= 0) {
        e.st = 'idle';
        e.timer = 0.6;
      }
      break;
    case 'idle':
      if (e.timer <= 0) {
        if (!e.patterns!.length) {
          e.patterns = ['jump', 'volley', 'jump', 'fan', 'march'];
          e.patterns.sort(() => Math.random() - 0.5);
        }
        e.st = e.patterns!.pop()!;
        e.n = phase2 ? 3 : 2;
        e.sub = 0.35;
        e.ph = 'up';
        e.timer = 0.45;
        e.air = 0;
      }
      break;
    case 'jump':
      if (e.ph === 'up') {
        // crouch, then leave the ground
        e.air! += dt * 420;
        e.live = e.air! < 26;
        if (e.timer <= 0) {
          e.ph = 'hunt';
          e.timer = phase2 ? 0.8 : 1.05;
          e.shadow.setAlpha(0.9);
        }
      } else if (e.ph === 'hunt') {
        // out of sight: only the shadow moves, and it follows you
        e.live = false;
        e.air = 190;
        const k = Math.min(1, dt * 3.2);
        const tx = e.x + (pl.x - e.x) * k,
          ty = e.y + (pl.y - e.y) * k;
        if (!sc.boxSolid(tx, e.y - e.hh, e.hw, e.hh)) e.x = tx;
        if (!sc.boxSolid(e.x, ty - e.hh, e.hw, e.hh)) e.y = ty;
        e.shadow.setScale(3.4 + Math.sin(e.t * 20) * 0.2);
        if (e.timer <= 0) {
          e.ph = 'fall';
          e.timer = 0.5;
          fx.ring(e.x, e.y - 2, 5, 0xffa040, 400, 2.4);
          sfx('whistle');
        }
      } else if (e.ph === 'fall') {
        // the shadow has stopped: this is where it lands
        e.air = Math.max(0, 190 * (e.timer / 0.5));
        e.live = e.air < 26;
        // a red ring on the floor, exactly as wide as the hit
        sc.laserG
          .fillStyle(0xff2d55, 0.1)
          .fillCircle(e.x, e.y, 30)
          .lineStyle(2, 0xff2d55, 0.45 + 0.4 * Math.abs(Math.sin(e.t * 18)))
          .strokeCircle(e.x, e.y, 30);
        if (e.timer <= 0) {
          e.air = 0;
          e.live = true;
          e.shadow.setScale(3);
          fx.boom(e.x, e.y - 4, 34, 0xffb060);
          fx.shake(260, 0.014);
          sfx('explode');
          if (Math.hypot(pl.x - e.x, pl.y - e.y) < 30) sc.hurtPlayer(1, e.x, e.y);
          const a0 = Math.random() * TAU,
            n = phase2 ? 18 : 14;
          for (let k = 0; k < n; k++) shoot(sc, e, a0 + (k * TAU) / n, 82);
          if (phase2) for (let k = 0; k < 9; k++) shoot(sc, e, a0 + ((k + 0.5) * TAU) / 9, 54);
          e.n--;
          if (e.n > 0) {
            e.ph = 'wait';
            e.timer = 0.55;
          } else {
            e.st = 'idle';
            e.timer = rest + 0.3;
          }
        }
      } else if (e.timer <= 0) {
        e.ph = 'up';
        e.timer = 0.45;
      }
      break;
    case 'march':
      // a row of stamps walks from it to you and past you. In its second half, three rows.
      e.sub! -= dt;
      if (e.sub! <= 0 && e.n > 0) {
        e.n--;
        e.sub = 1.05;
        const a0 = Math.atan2(dy, dx);
        for (const off of phase2 ? [-0.45, 0, 0.45] : [0])
          for (let i = 1; i <= 7; i++)
            sc.mortar(e.x + Math.cos(a0 + off) * i * 30, e.y - 4 + Math.sin(a0 + off) * i * 30, 0.55 + i * 0.11, e);
        sfx('whistle');
      } else if (e.sub! <= 0) {
        e.st = 'idle';
        e.timer = rest;
      }
      break;
    case 'volley':
      // three quick aimed bursts
      e.sub! -= dt;
      if (e.sub! <= 0) {
        e.sub = 0.5;
        const a = aimAt(sc, e);
        for (let k = -1; k <= 1; k++) shoot(sc, e, a + k * 0.16, 118);
        sfx('eshoot');
        e.n--;
        if (e.n < -1) {
          e.st = 'idle';
          e.timer = rest;
        }
      }
      break;
    case 'fan':
      // a wide fan that sweeps across you
      e.sub! -= dt;
      if (e.sub! <= 0) {
        e.sub = 0.11;
        if (e.fanA === undefined || e.fanN === 0) {
          e.fanA = aimAt(sc, e) - 0.9 * (Math.random() < 0.5 ? 1 : -1);
          e.fanD = e.fanA < aimAt(sc, e) ? 1 : -1;
          e.fanN = 0;
        }
        shoot(sc, e, e.fanA + e.fanD! * e.fanN! * 0.13, 96);
        if (phase2) shoot(sc, e, e.fanA + e.fanD! * e.fanN! * 0.13 + Math.PI, 96);
        sfx('eshoot');
        e.fanN!++;
        if (e.fanN! > 15) {
          e.fanN = 0;
          e.st = 'idle';
          e.timer = rest;
        }
      }
      break;
    default:
      e.st = 'idle';
      e.timer = rest;
  }
}

// ---------- shared by every guard boss ----------
// Shield pylons at two thirds and one third health, a stunned window when they break, and a last stand near the end.
// a boss that is stunned in mid-jump drops straight down, so it can be hit
function ground(e: Enemy) {
  if (e.air) {
    e.air = 0;
    e.live = true;
    e.st = 'idle';
    e.timer = 0.6;
    e.shadow.setScale(3);
  }
}
function bossExtras(sc: GameScene, e: Enemy, dt: number) {
  const fx = sc.fx,
    frac = e.hp / e.maxHp,
    hy = e.y - e.oy;
  if (e.gates === undefined) {
    e.gates = [0.66, 0.33];
    e.pylons = [];
    e.exposeT = 0;
    e.shielded = false;
  }
  if (e.exposeT! > 0) e.exposeT! -= dt;
  if (e.shielded) {
    e.pylons = e.pylons!.filter((p) => !p.dead);
    if (!e.pylons.length) {
      // every pylon is down: the shield drops and the boss is stunned. This is the time to unload.
      e.shielded = false;
      e.guardT = 0;
      e.exposeT = 3.2;
      e.stun = 3.2;
      ground(e);
      sc.bullets.clearEnemy(e.x, e.y, 99999);
      fx.text(e.x, hy - 30, 'STUNNED!  HIT IT NOW', '#ffd866', 12, 22, 1500);
      fx.ring(e.x, hy, 7, 0xffd866, 420);
      fx.shake(220, 0.008);
      sfx('emp');
    } else {
      e.guardT = 0.25;
      e.zapT = (e.zapT || 0) - dt;
      if (e.zapT <= 0) {
        e.zapT = 0.4;
        for (const p of e.pylons) fx.lightning(p.x, p.y - p.oy, e.x, hy, 0x7ef4ff);
      }
    }
  } else if (e.gates.length && frac < e.gates[0] && frac > 0 && e.exposeT! <= 0) {
    e.gates.shift();
    e.shielded = true;
    const room = sc.activeRoom || sc.curRoom,
      n = e.gates.length ? 2 : 3;
    for (let i = 0; i < n; i++) {
      // never tucked in behind the boss, where your shots cannot reach, and never two in one place
      let p = sc.randomSpot(room!, 56);
      for (let k = 0; k < 40; k++) {
        const far = Math.hypot(p.x - e.x, p.y - e.y) > 96,
          apart = e.pylons!.every((o) => Math.hypot(p.x - o.x, p.y - o.y) > 70);
        if (far && apart) break;
        p = sc.randomSpot(room!, 56);
      }
      const py = spawnEnemy(sc, 'pylon', p.x, p.y);
      py.stun = 0;
      e.pylons!.push(py);
      py.aura = sc.add
        .image(p.x, p.y - py.oy, 'glow')
        .setBlendMode('ADD')
        .setTint(0x7ef4ff)
        .setScale(1.7)
        .setAlpha(0.6)
        .setDepth(D.BGLOW);
      fx.ring(p.x, p.y - 6, 3.5, 0x7ef4ff, 320);
      fx.puff(p.x, p.y - 6, 0x7ef4ff, 5);
    }
    fx.ring(e.x, hy, 6, 0x7ef4ff, 380);
    sc.toast('Break the ' + n + ' shield pylons', '#7ef4ff');
    sfx('catch');
  }
  // the Warden's second form adds slow rings on a timer, on top of everything else it does
  if (e.form2 && e.stun <= 0) {
    e.ringT! -= dt;
    if (e.ringT! <= 0) {
      e.ringT = 3.4;
      const a0 = Math.random() * TAU;
      for (let k = 0; k < 14; k++) shoot(sc, e, a0 + (k * TAU) / 14, 58);
      fx.ring(e.x, hy, 5, 0xff4d8d, 300);
      sfx('eshoot');
    }
  }
  // last stand: it stops, spins out one long spiral, then fights faster to the end
  if (!e.lastStand && !e.shielded && e.exposeT! <= 0 && frac < 0.18 && frac > 0) {
    e.lastStand = true;
    e.rage = true;
    e.spiralT = 2.6;
    e.spiralA = Math.random() * TAU;
    e.spiralSub = 0.5;
    e.stun = Math.max(e.stun, 3.1);
    ground(e);
    fx.text(e.x, hy - 30, 'LAST STAND', '#ff7aa8', 12, 22, 1500);
    fx.ring(e.x, hy, 8, 0xff4d8d, 500);
    fx.shake(260, 0.01);
    sfx('boss');
  }
  if (e.spiralT! > 0) {
    e.spiralT! -= dt;
    e.spiralSub! -= dt;
    if (e.spiralSub! <= 0) {
      e.spiralSub = 0.13;
      e.spiralA! += 0.23;
      for (let k = 0; k < 4; k++) shoot(sc, e, e.spiralA! + (k * TAU) / 4, 70);
      sfx('eshoot');
    }
  }
}

// Every boss has its own way of turning up. `e.timer` runs from 1.6 down to 0 while it does.
function bossIntro(sc: GameScene, e: Enemy) {
  const fx = sc.fx,
    hy = e.y - e.oy,
    t = 1.6 - e.timer, // seconds since it showed up
    step = Math.floor(t / 0.2),
    tint = ENEMY_TINT[e.type] || 0xff7aa8;
  const tick = step !== e.introN; // true five times a second
  e.introN = step;
  switch (e.type) {
    case 'boss': // The Foreman is already there. It jumps and comes down hard
    case 'boss6': {
      // ...and so does the Stamper, harder
      e.air = t < 0.7 ? (e.type === 'boss6' ? 70 : 46) * Math.sin((t / 0.7) * Math.PI) : 0;
      if (t >= 0.7 && t < 0.9 && tick) {
        e.air = 0;
        fx.ring(e.x, e.y - 2, e.type === 'boss6' ? 7 : 5, 0xffb060, 420);
        fx.dustAt(e.x, e.y, 6);
        fx.shake(e.type === 'boss6' ? 320 : 200, e.type === 'boss6' ? 0.014 : 0.008);
        sfx('thump');
      }
      if (e.timer <= 0.05) e.air = 0;
      break;
    }
    case 'boss2': // The Crucible comes to the boil
      if (tick) {
        for (let i = 0; i < 4; i++)
          fx.embers(e.x + (Math.random() - 0.5) * 44, e.y - Math.random() * 30, i % 2 ? 0xffe08a : 0xff9a3c, 2);
        if (step === 5) {
          fx.ring(e.x, hy, 7, 0xff9a3c, 500);
          sfx('charge');
        }
      }
      break;
    case 'boss4': // The Shredder revs
      if (tick) {
        fx.sparks(e.x + (Math.random() - 0.5) * 30, e.y - 4, 0xffd76a, 5, -Math.PI / 2, 120);
        fx.shake(120, 0.004 + step * 0.0008);
        if (step === 6) sfx('thump');
      }
      break;
    case 'boss5': // The Magnet switches on: the room's loose metal jumps to it
      if (tick && step < 7) {
        const a = Math.random() * TAU;
        fx.lightning(e.x + Math.cos(a) * 90, hy + Math.sin(a) * 60, e.x, hy, 0x7ef4ff);
        if (step === 6) fx.ring(e.x, hy, 8, 0x7ef4ff, 500, 3);
      }
      break;
    case 'boss7': // The Welder strikes an arc
      if (tick) {
        fx.sparks(e.x + (step % 2 ? 14 : -14), hy + 6, step % 2 ? 0xffffff : 0x9fdcff, 7);
        if (step % 3 === 0) sfx('tick');
      }
      break;
    case 'boss9': // The Timekeeper winds itself up
      if (tick && step < 7) {
        const a = step * (TAU / 6) - TAU / 4;
        fx.sparks(e.x + Math.cos(a) * 26, hy + Math.sin(a) * 26, 0xffd24a, 3);
        sfx('tick');
        if (step === 6) {
          fx.ring(e.x, hy, 8, 0xffd24a, 500);
          sfx('charge');
        }
      }
      break;
    case 'boss8': // The Copier scans you once before it starts
      if (tick && step === 2) {
        fx.lightning(e.x, hy, sc.player.x, sc.player.y - 7, 0x7ef4ff);
        fx.ring(sc.player.x, sc.player.y - 7, 3, 0x7ef4ff, 400);
        fx.text(e.x, hy - 30, 'COPYING', '#7ef4ff', 9, 12, 900);
        sfx('tick');
      }
      break;
    case 'boss3': // The Warden: three locks shut around the room
      if (tick && step % 2 === 0 && step < 6) {
        fx.ring(e.x, hy, 12 - step * 1.5, tint, 450, 14 - step * 1.5);
        sfx('door');
      }
      break;
  }
}

// ---------- The Foreman ----------
function bossAI(sc: GameScene, e: Enemy, dt: number, dist: number, dx: number, dy: number) {
  const fx = sc.fx,
    phase2 = e.hp < e.maxHp * rage(sc, e);
  if (phase2 && !e.enraged) {
    e.enraged = true;
    e.st = 'idle';
    e.timer = 1.2;
    fx.ring(e.x, e.y - e.oy, 6, 0xff4d8d, 600);
    fx.shake(400, 0.012);
    sfx('boss');
    sc.toast('The Foreman is furious!');
    sc.bullets.clearEnemy(e.x, e.y, 9999);
  }
  e.timer -= dt;
  switch (e.st) {
    case 'intro':
      if (e.timer <= 0) {
        e.st = 'idle';
        e.timer = 0.6;
      }
      break;
    case 'idle':
      if (e.timer <= 0) {
        if (!e.patterns!.length) {
          e.patterns = phase2
            ? ['cross', 'fan', 'spiral', 'summon', 'rings', 'walls']
            : ['spiral', 'fan', 'rings', 'summon', 'walls'];
          e.patterns.sort(() => Math.random() - 0.5);
        }
        e.st = e.patterns!.pop()!;
        e.sub = 0;
        e.n = 0;
        e.spinDir = Math.random() < 0.5 ? 1 : -1;
        e.timer = { spiral: 3.4, rings: 3, fan: 2.6, summon: 1.9, cross: 3.2, walls: phase2 ? 4.6 : 3.6 }[e.st]!;
        if (e.st === 'summon' || e.st === 'walls') sfx('charge');
        if (e.st === 'walls') e.sub = 0.5;
      }
      break;
    case 'spiral': {
      e.sub! -= dt;
      if (e.sub! <= 0) {
        e.sub = 0.078;
        const arms = phase2 ? 4 : 3;
        e.spin += 0.2 * e.spinDir!;
        for (let i = 0; i < arms; i++) shoot(sc, e, e.spin + (i * TAU) / arms, 94);
        sfx('eshoot');
      }
      if (e.timer <= 0) {
        e.st = 'idle';
        e.timer = phase2 ? 1.0 : 1.5;
      }
      break;
    }
    case 'rings': {
      e.sub! -= dt;
      if (e.sub! <= 0) {
        e.sub = 0.56;
        const n = phase2 ? 22 : 18;
        e.n++;
        const off = ((e.n % 2) * TAU) / n / 2 + e.spin;
        for (let i = 0; i < n; i++) shoot(sc, e, off + (i * TAU) / n, 90, i % 3 === 0 ? 'ebig' : 'e');
        fx.ring(e.x, e.y - e.oy, 2.4, 0xff4d8d, 260);
        sfx('thump');
      }
      if (e.timer <= 0) {
        e.st = 'idle';
        e.timer = phase2 ? 1.0 : 1.5;
      }
      break;
    }
    case 'fan': {
      e.sub! -= dt;
      if (e.sub! <= 0) {
        e.sub = 0.4;
        const a = aimAt(sc, e),
          n = phase2 ? 9 : 7;
        for (let i = 0; i < n; i++) shoot(sc, e, a + (i - (n - 1) / 2) * 0.13, 140, i === (n - 1) / 2 ? 'ebig' : 'e');
        sfx('eshoot');
      }
      if (e.timer <= 0) {
        e.st = 'idle';
        e.timer = phase2 ? 1.0 : 1.5;
      }
      break;
    }
    case 'summon': {
      if (e.timer <= 1.1 && !e.sub) {
        e.sub = 1;
        const minions = sc.enemies.filter((o) => !o.dead && !o.def.boss).length;
        if (minions < 5) {
          const list = phase2 ? ['scuttler', 'scuttler', 'drone'] : ['scuttler', 'scuttler', 'scuttler'];
          list.forEach((t, i) => {
            const a = e.spin + (i * TAU) / 3,
              p = sc.freeSpotNear(e.x + Math.cos(a) * 44, e.y + Math.sin(a) * 36);
            sc.telegraphSpawn(t, p.x, p.y, 500);
          });
        } else {
          for (let i = 0; i < 16; i++) shoot(sc, e, e.spin + (i * TAU) / 16, 96);
        }
        fx.shake(200, 0.008);
      }
      if (e.timer <= 0) {
        e.st = 'idle';
        e.timer = phase2 ? 1.0 : 1.4;
      }
      break;
    }
    case 'cross': {
      e.sub! -= dt;
      e.spin += 0.5 * e.spinDir! * dt;
      if (e.sub! <= 0) {
        e.sub = 0.075;
        for (let i = 0; i < 4; i++) shoot(sc, e, e.spin + (i * TAU) / 4, 118);
        sfx('eshoot');
      }
      if (e.timer <= 0) {
        e.st = 'idle';
        e.timer = phase2 ? 1.0 : 1.4;
      }
      break;
    }
    case 'walls': {
      // the sorting line: a wall of shots crosses the whole room, with one gap. Find it. The next one comes the other way.
      const room = sc.activeRoom || sc.curRoom;
      e.sub! -= dt;
      if (room && e.n < (phase2 ? 4 : 3)) {
        const fromLeft = (e.n + (e.spinDir! > 0 ? 0 : 1)) % 2 === 0,
          x = fromLeft ? (room.x + 1.5) * TILE : (room.x + room.w - 1.5) * TILE,
          y0 = (room.y + 1.5) * TILE,
          y1 = (room.y + room.h - 1) * TILE;
        // a thin red line marks the side the next wall starts from
        if (e.sub! > 0 && e.sub! < 0.55)
          sc.laserG.lineStyle(2, 0xff2d55, 0.3 + 0.35 * Math.abs(Math.sin(e.t * 20))).lineBetween(x, y0, x, y1);
      }
      if (room && e.sub! <= 0 && e.n < (phase2 ? 4 : 3)) {
        e.sub = 1.05;
        const fromLeft = (e.n + (e.spinDir! > 0 ? 0 : 1)) % 2 === 0,
          x = fromLeft ? (room.x + 1.5) * TILE : (room.x + room.w - 1.5) * TILE,
          y0 = (room.y + 1.5) * TILE,
          y1 = (room.y + room.h - 1) * TILE;
        // the gap is never far from where you stand
        const gap = Math.min(y1 - 30, Math.max(y0 + 30, sc.player.y - 7 + (Math.random() - 0.5) * 110));
        for (let y = y0; y <= y1; y += 15)
          if (Math.abs(y - gap) > 26) shoot(sc, e, fromLeft ? 0 : Math.PI, 64, 'e', { x, y, life: 12 });
        e.n++;
        sfx('eshoot');
      }
      if (e.timer <= 0) {
        e.st = 'idle';
        e.timer = phase2 ? 1.0 : 1.4;
      }
      break;
    }
  }
}

// ---------- The Crucible (boss of every second level) ----------
// ---------------------------------------------------------------- The Shredder: charges across the room
function shredderAI(sc: GameScene, e: Enemy, dt: number, dist: number, dx: number, dy: number) {
  const fx = sc.fx,
    phase2 = e.hp < e.maxHp * rage(sc, e);
  if (phase2 && !e.enraged) {
    e.enraged = true;
    e.st = 'idle';
    e.timer = 1.2;
    fx.ring(e.x, e.y - e.oy, 6, 0xff4d8d, 600);
    fx.shake(400, 0.012);
    sfx('boss');
    sc.toast('The Shredder shifts up a gear!');
    sc.bullets.clearEnemy(e.x, e.y, 9999);
  }
  e.timer -= dt;
  const rest = phase2 ? 1.0 : 1.5; // a clear breather between attacks
  const done = () => {
    if (e.timer <= 0) {
      e.st = 'idle';
      e.timer = rest;
    }
  };
  switch (e.st) {
    case 'intro':
      if (e.timer <= 0) {
        e.st = 'idle';
        e.timer = 0.6;
      }
      break;
    case 'idle':
      if (e.timer <= 0) {
        if (!e.patterns!.length) {
          e.patterns = phase2
            ? ['charge', 'saws', 'spray', 'charge', 'chips', 'trail']
            : ['charge', 'saws', 'spray', 'charge', 'trail'];
          e.patterns.sort(() => Math.random() - 0.5);
        }
        e.st = e.patterns!.pop()!;
        e.sub = 0.2;
        e.n = 0;
        e.spinDir = Math.random() < 0.5 ? 1 : -1;
        e.timer = { charge: 99, saws: 2.6, spray: 2.8, chips: 1.4, trail: 2.8 }[e.st]!;
        if (e.st === 'trail') sfx('charge');
        if (e.st === 'charge') {
          e.left = phase2 ? 3 : 2;
          e.ph = 'aim';
          e.sub = 0.8;
          e.aim = Math.atan2(dy, dx);
          sfx('charge');
        }
      }
      break;
    case 'charge': {
      if (e.ph === 'aim') {
        // a wide warning lane. It follows you, then locks just before the charge.
        e.sub! -= dt;
        const locked = e.sub! < 0.25;
        if (!locked) e.aim = Math.atan2(dy, dx);
        const cx = Math.cos(e.aim!),
          cy = Math.sin(e.aim!);
        // (the pale band is as wide as the Shredder itself: stand outside it and the charge misses)
        sc.laserG
          .lineStyle(44, 0xff4d8d, locked ? 0.16 : 0.07)
          .lineBetween(e.x, e.y - 6, e.x + cx * 420, e.y - 6 + cy * 420)
          .lineStyle(locked ? 14 : 8, 0xff4d8d, locked ? 0.4 : 0.18)
          .lineBetween(e.x, e.y - 6, e.x + cx * 420, e.y - 6 + cy * 420);
        if (e.sub! <= 0) {
          e.ph = 'go';
          e.dvx = cx * 250;
          e.dvy = cy * 250;
          e.sub = 0;
          e.hitWall = false;
          e.goT = 1.7;
          sfx('whoosh');
        }
      } else if (e.ph === 'go') {
        e.goT! -= dt;
        e.sub! -= dt;
        if (e.sub! <= 0) {
          // sparks fly off to both sides
          e.sub = 0.08;
          const a = Math.atan2(e.dvy!, e.dvx!);
          shoot(sc, e, a + Math.PI / 2, 44, 'e', { life: 2.3 });
          shoot(sc, e, a - Math.PI / 2, 44, 'e', { life: 2.3 });
        }
        if (e.hitWall || e.goT! <= 0) {
          e.hitWall = false;
          e.ph = 'rest';
          e.sub = phase2 ? 0.4 : 0.7;
          fx.shake(200, 0.008);
          sfx('crate');
          fx.sparks(e.x, e.y - e.oy, 0xffd76a, 14);
          const n = phase2 ? 14 : 10;
          for (let i = 0; i < n; i++) shoot(sc, e, e.spin + (i * TAU) / n, 84, i % 2 ? 'e' : 'ebig');
          e.spin += 0.3;
        }
      } else {
        e.sub! -= dt;
        if (e.sub! <= 0) {
          if (--e.left! > 0) {
            e.ph = 'aim';
            e.sub = 0.7;
            e.aim = Math.atan2(dy, dx);
            sfx('charge');
          } else {
            e.st = 'idle';
            e.timer = rest + 0.3;
          }
        }
      }
      break;
    }
    case 'saws': {
      // saw blades that bounce off the walls
      e.sub! -= dt;
      if (e.sub! <= 0 && e.n < (phase2 ? 3 : 2)) {
        e.sub = 0.8;
        e.n++;
        const a = aimAt(sc, e);
        for (let i = -1; i <= 1; i++) shoot(sc, e, a + i * 0.45, 100, 'ebig', { bounce: 3, life: 7 });
        sfx('thump');
        fx.shake(80, 0.003);
      }
      done();
      break;
    }
    case 'spray': {
      e.sub! -= dt;
      if (e.sub! <= 0) {
        e.sub = 0.11;
        e.spin += 0.24 * e.spinDir!;
        const arms = phase2 ? 4 : 3;
        for (let i = 0; i < arms; i++) shoot(sc, e, e.spin + (i * TAU) / arms, 88);
        if ((e.n++ & 3) === 0) sfx('eshoot');
      }
      done();
      break;
    }
    case 'trail': {
      // it chases you and spits out what it chewed: shards that hang where it has been, so its path stays shut
      e.sub! -= dt;
      if (e.sub! <= 0) {
        e.sub = phase2 ? 0.11 : 0.15;
        const a = Math.random() * TAU;
        shoot(sc, e, a, 5, 'e', { x: e.x + Math.cos(a) * 8, y: e.y - 6 + Math.sin(a) * 6, life: 2.4 });
        fx.sparks(e.x, e.y - 4, 0xffd76a, 2);
      }
      done();
      break;
    }
    case 'chips': {
      if (!e.n) {
        e.n = 1;
        if (sc.enemies.filter((o) => !o.dead && !o.def.boss).length < 4)
          for (let i = 0; i < 3; i++) {
            const a = e.spin + (i * TAU) / 3,
              p = sc.freeSpotNear(e.x + Math.cos(a) * 44, e.y + Math.sin(a) * 36);
            sc.telegraphSpawn('scuttler', p.x, p.y, 500);
          }
        sfx('charge');
      }
      done();
      break;
    }
  }
}

// ---------------------------------------------------------------- The Magnet: pulls you in, and its shots come back
function magnetAI(sc: GameScene, e: Enemy, dt: number, dist: number, dx: number, dy: number) {
  const fx = sc.fx,
    pl = sc.player,
    phase2 = e.hp < e.maxHp * rage(sc, e);
  if (phase2 && !e.enraged) {
    e.enraged = true;
    e.st = 'idle';
    e.timer = 1.2;
    fx.ring(e.x, e.y - e.oy, 6, 0xff4d8d, 600);
    fx.shake(400, 0.012);
    sfx('boss');
    sc.toast('The Magnet turns the power up!');
    sc.bullets.clearEnemy(e.x, e.y, 9999);
  }
  e.timer -= dt;
  const rest = phase2 ? 1.0 : 1.5;
  const done = () => {
    if (e.timer <= 0) {
      e.st = 'idle';
      e.timer = rest;
    }
  };
  switch (e.st) {
    case 'intro':
      if (e.timer <= 0) {
        e.st = 'idle';
        e.timer = 0.6;
      }
      break;
    case 'idle':
      if (e.timer <= 0) {
        if (!e.patterns!.length) {
          e.patterns = phase2
            ? ['pull', 'recall', 'junk', 'bolts', 'recall', 'collapse']
            : ['pull', 'recall', 'junk', 'bolts', 'collapse'];
          e.patterns.sort(() => Math.random() - 0.5);
        }
        e.st = e.patterns!.pop()!;
        e.sub = 0.3;
        e.n = 0;
        e.timer = { pull: 3.2, recall: 3.3, junk: 2.8, bolts: 2.4, collapse: phase2 ? 4.4 : 3.6 }[e.st]!;
        if (e.st === 'collapse') sfx('charge');
        if (e.st === 'pull') {
          sfx('charge');
          sc.toast('It is pulling you in. Roll to break free!', '#7ef4ff');
        }
      }
      break;
    case 'pull': {
      // drags you toward it while rings come out. A roll breaks free.
      if (!pl.dead && !pl.rolling && dist > 42) {
        const f = (phase2 ? 60 : 46) * dt;
        sc.moveBox(pl, (-dx / dist) * f, (-dy / dist) * f);
      }
      e.sub! -= dt;
      if (e.sub! <= 0) {
        e.sub = phase2 ? 0.62 : 0.8;
        const n = 12;
        e.spin += TAU / n / 2;
        for (let i = 0; i < n; i++) shoot(sc, e, e.spin + (i * TAU) / n, 70);
        fx.ring(e.x, e.y - e.oy, 5, 0x7ef4ff, 400);
        sfx('eshoot');
      }
      if (e.n++ % 5 === 0) fx.sparks(pl.x, pl.y - 7, 0x7ef4ff, 1);
      done();
      break;
    }
    case 'recall': {
      // shots fly out, then every one of them turns round and comes back
      e.sub! -= dt;
      if (e.n === 0 && e.sub! <= 0) {
        e.n = 1;
        e.sub = 1.2;
        e.ph = '';
        const n = phase2 ? 22 : 16;
        for (let i = 0; i < n; i++) shoot(sc, e, e.spin + (i * TAU) / n, 120, i % 4 === 0 ? 'ebig' : 'e', { life: 6 });
        e.spin += 0.2;
        sfx('thump');
      } else if (e.n === 1 && e.sub! <= 0.45 && e.ph !== 'hold') {
        // the warning: every shot stops dead and the Magnet hums, before it calls them home
        e.ph = 'hold';
        for (const b of sc.bullets.list) {
          if (!b.active || b.friendly) continue;
          b.speed *= 0.02;
          b.vx *= 0.02;
          b.vy *= 0.02;
          b.curve = 0;
        }
        fx.ring(e.x, e.y - e.oy, 7, 0x7ef4ff, 400);
        sfx('charge');
      } else if (e.n === 1 && e.sub! <= 0) {
        e.n = 2;
        e.ph = '';
        const bx = e.x,
          by = e.y - e.oy;
        for (const b of sc.bullets.list) {
          if (!b.active || b.friendly) continue;
          const d = Math.hypot(bx - b.x, by - b.y),
            a = Math.atan2(by - b.y, bx - b.x);
          b.speed = 105;
          b.vx = Math.cos(a) * 105;
          b.vy = Math.sin(a) * 105;
          b.ang = a;
          b.curve = 0;
          b.bounce = 0;
          b.life = Math.min(b.life, d / 105);
        }
        sfx('thump');
      }
      done();
      break;
    }
    case 'junk': {
      // scrap rains down around you
      e.sub! -= dt;
      if (e.sub! <= 0 && e.n < (phase2 ? 6 : 4)) {
        e.sub = 0.4;
        e.n++;
        const a = Math.random() * TAU,
          d = e.n === 1 ? 0 : 22 + Math.random() * 46;
        const p = sc.freeSpotNear(pl.x + Math.cos(a) * d, pl.y + Math.sin(a) * d);
        sc.mortar(p.x, p.y - 4, 0.9);
      }
      done();
      break;
    }
    case 'collapse': {
      // a ring of shots appears far out and closes on the Magnet. Roll out through it, or stand in a gap.
      e.sub! -= dt;
      // a thin ring shows where the shots are about to appear
      if (e.sub! > 0 && e.sub! < 0.45 && e.n < (phase2 ? 3 : 2))
        sc.laserG.lineStyle(2, 0xff2d55, 0.25 + 0.3 * Math.abs(Math.sin(e.t * 20))).strokeCircle(e.x, e.y - e.oy, 150);
      if (e.sub! <= 0 && e.n < (phase2 ? 3 : 2)) {
        e.sub = 0.95;
        const k = 16,
          rad = 150,
          a0 = Math.random() * TAU;
        for (let i = 0; i < k; i++) {
          const a = a0 + (i * TAU) / k;
          shoot(sc, e, a + Math.PI, 50, 'e', {
            x: e.x + Math.cos(a) * rad,
            y: e.y - e.oy + Math.sin(a) * rad,
            life: 3.1,
          });
        }
        fx.ring(e.x, e.y - e.oy, 2, 0x7ef4ff, 700, 11);
        e.n++;
        sfx('eshoot');
      }
      done();
      break;
    }
    case 'bolts': {
      e.sub! -= dt;
      if (e.sub! <= 0 && e.n < 3) {
        e.sub = 0.6;
        e.n++;
        const a = aimAt(sc, e),
          k = phase2 ? 3 : 2;
        for (let i = -k; i <= k; i++) shoot(sc, e, a + i * 0.2, 135, i === 0 ? 'ebig' : 'e');
        sfx('eshoot');
      }
      done();
      break;
    }
  }
}

function crucibleAI(sc: GameScene, e: Enemy, dt: number, dist: number, dx: number, dy: number) {
  const fx = sc.fx,
    pl = sc.player,
    phase2 = e.hp < e.maxHp * rage(sc, e);
  if (phase2 && !e.enraged) {
    e.enraged = true;
    e.st = 'idle';
    e.timer = 1.2;
    fx.ring(e.x, e.y - e.oy, 6, 0xff4d8d, 600);
    fx.shake(400, 0.012);
    sfx('boss');
    sc.toast('The Crucible boils over!');
    sc.bullets.clearEnemy(e.x, e.y, 9999);
  }
  e.timer -= dt;
  const rest = phase2 ? 1.0 : 1.5;
  switch (e.st) {
    case 'intro':
      if (e.timer <= 0) {
        e.st = 'idle';
        e.timer = 0.6;
      }
      break;
    case 'idle':
      if (e.timer <= 0) {
        if (!e.patterns!.length) {
          e.patterns = phase2
            ? ['flower', 'streams', 'rain', 'curtain', 'bouncers', 'boil']
            : ['flower', 'streams', 'rain', 'curtain', 'boil'];
          e.patterns.sort(() => Math.random() - 0.5);
        }
        e.st = e.patterns!.pop()!;
        e.sub = 0.25;
        e.n = 0;
        e.timer = { flower: 3.2, streams: 3, rain: 2.8, curtain: 3.3, bouncers: 1.6, boil: 3.2 }[e.st]!;
        if (e.st === 'rain' || e.st === 'bouncers' || e.st === 'boil') sfx('charge');
      }
      break;
    case 'flower': {
      // rings whose bullets curl, so the gaps drift
      e.sub! -= dt;
      if (e.sub! <= 0) {
        e.sub = 0.52;
        e.n++;
        const n = phase2 ? 16 : 12,
          dir = e.n % 2 ? 1 : -1;
        for (let i = 0; i < n; i++)
          shoot(sc, e, e.spin + (i * TAU) / n, 82, i % 4 === 0 ? 'ebig' : 'e', { curve: 1.15 * dir, curveT: 1.5 });
        e.spin += 0.2;
        fx.ring(e.x, e.y - e.oy, 2.4, 0xff4d8d, 260);
        sfx('thump');
      }
      if (e.timer <= 0) {
        e.st = 'idle';
        e.timer = rest;
      }
      break;
    }
    case 'streams': {
      // snaking lines of bullets aimed at you
      e.sub! -= dt;
      if (e.sub! <= 0) {
        e.sub = 0.1;
        const a = aimAt(sc, e);
        const offs = phase2 ? [-0.5, 0, 0.5] : [-0.34, 0.34];
        for (const off of offs) shoot(sc, e, a + off, 118, 'e', { wave: 0.5, waveF: 5.5 });
        sfx('eshoot');
      }
      if (e.timer <= 0) {
        e.st = 'idle';
        e.timer = rest;
      }
      break;
    }
    case 'rain': {
      // marked spots that blow up a moment later
      e.sub! -= dt;
      if (e.sub! <= 0) {
        e.sub = phase2 ? 0.24 : 0.34;
        e.n++;
        const lead = e.n % 3 === 0 ? 0 : 46;
        const a = Math.random() * TAU,
          p = sc.freeSpotNear(
            pl.x + Math.cos(a) * lead * Math.random() + pl.vx * 0.4,
            pl.y - 6 + Math.sin(a) * lead * Math.random() + pl.vy * 0.4,
          );
        sc.mortar(p.x, p.y - 4, 0.85);
      }
      if (e.timer <= 0) {
        e.st = 'idle';
        e.timer = rest + 0.5;
      }
      break;
    }
    case 'curtain': {
      // a wall of bullets with one gap to slip through
      e.sub! -= dt;
      if (e.sub! <= 0) {
        e.sub = phase2 ? 0.85 : 1.05;
        const a = aimAt(sc, e),
          n = 23,
          gap = 4 + Math.floor(Math.random() * (n - 10));
        for (let i = 0; i < n; i++) {
          if (i >= gap && i < gap + 3) continue;
          shoot(sc, e, a + (i - (n - 1) / 2) * 0.115, phase2 ? 98 : 84);
        }
        sfx('thump');
        fx.shake(80, 0.003);
      }
      if (e.timer <= 0) {
        e.st = 'idle';
        e.timer = rest;
      }
      break;
    }
    case 'boil': {
      // it boils over: rings of hot metal land around it, each one further out. Step in behind a ring as it lands.
      e.sub! -= dt;
      if (e.sub! <= 0 && e.n < (phase2 ? 4 : 3)) {
        e.sub = 0.55;
        const rad = 46 + e.n * 40,
          k = 8 + e.n * 4,
          a0 = Math.random() * TAU;
        for (let i = 0; i < k; i++) {
          const a = a0 + (i * TAU) / k;
          sc.mortar(e.x + Math.cos(a) * rad, e.y - 4 + Math.sin(a) * rad * 0.8, 0.95, e);
        }
        e.n++;
        sfx('whistle');
      }
      if (e.timer <= 0) {
        e.st = 'idle';
        e.timer = rest;
      }
      break;
    }
    case 'bouncers': {
      // big slow orbs that ricochet around the room
      if (e.timer <= 1 && !e.n) {
        e.n = 1;
        const a = aimAt(sc, e);
        for (let i = -2; i <= 2; i++) shoot(sc, e, a + i * 0.5, 104, 'ebig', { bounce: 3, life: 9 });
        fx.shake(200, 0.008);
        sfx('explode');
      }
      if (e.timer <= 0) {
        e.st = 'idle';
        e.timer = rest;
      }
      break;
    }
  }
}

// The Warden guards the Core gate: it blinks around the room, cages you in and sweeps the floor.
function wardenAI(sc: GameScene, e: Enemy, dt: number, dist: number, dx: number, dy: number) {
  const fx = sc.fx,
    pl = sc.player,
    phase2 = e.hp < e.maxHp * rage(sc, e);
  if (phase2 && !e.enraged) {
    e.enraged = true;
    e.st = 'idle';
    e.timer = 1.2;
    fx.ring(e.x, e.y - e.oy, 6, 0xff4d8d, 600);
    fx.shake(400, 0.012);
    sfx('boss');
    sc.toast('The Warden seals the room!');
    sc.bullets.clearEnemy(e.x, e.y, 9999);
  }
  e.timer -= dt;
  const rest = phase2 ? 1.0 : 1.5;
  const done = (extra = 0) => {
    if (e.timer <= 0) {
      e.st = 'idle';
      e.timer = rest + extra;
    }
  };
  switch (e.st) {
    case 'intro':
      if (e.timer <= 0) {
        e.st = 'idle';
        e.timer = 0.6;
      }
      break;
    case 'idle':
      if (e.timer <= 0) {
        if (!e.patterns!.length) {
          e.patterns = phase2 ? ['blink', 'cage', 'wiper', 'gears', 'summon'] : ['blink', 'cage', 'wiper', 'gears'];
          e.patterns.sort(() => Math.random() - 0.5);
        }
        e.st = e.patterns!.pop()!;
        e.sub = 0.3;
        e.n = 0;
        e.spinDir = Math.random() < 0.5 ? 1 : -1;
        e.aim0 = aimAt(sc, e);
        e.timer = { blink: 3.2, cage: 3.4, wiper: 3, gears: 3.2, summon: 1.8 }[e.st]!;
        if (e.st === 'cage' || e.st === 'summon') sfx('charge');
      }
      break;
    case 'blink': {
      // jump next to you, then burst. The jump is the warning.
      e.sub! -= dt;
      if (e.sub! <= 0) {
        e.sub = 0.5;
        e.n++;
        if (e.n % 2) {
          const R = sc.activeRoom;
          // (it never steps out right on top of you: a corner can squeeze the spot, so it looks again)
          let p = { x: e.x, y: e.y };
          for (let k = 0; k < 10; k++) {
            const a = Math.random() * TAU;
            let tx = pl.x + Math.cos(a) * 88,
              ty = pl.y + Math.sin(a) * 66;
            if (R) {
              tx = Math.max((R.x + 2) * TILE, Math.min((R.x + R.w - 2) * TILE, tx));
              ty = Math.max((R.y + 2) * TILE, Math.min((R.y + R.h - 2) * TILE, ty));
            }
            p = sc.freeSpotNear(tx, ty);
            if (Math.hypot(p.x - pl.x, p.y - pl.y) >= 58) break;
          }
          fx.puff(e.x, e.y - e.oy, 0x8492ab, 5);
          fx.ring(e.x, e.y - e.oy, 3, 0xff4d8d, 240);
          e.x = p.x;
          e.y = p.y;
          e.kx = 0;
          e.ky = 0;
          fx.ring(e.x, e.y - e.oy, 5, 0xffffff, 300);
          sfx('spawn');
        } else {
          const n = phase2 ? 18 : 14;
          for (let i = 0; i < n; i++) shoot(sc, e, e.spin + (i * TAU) / n, 92, i % 3 === 0 ? 'ebig' : 'e');
          e.spin += 0.35;
          sfx('thump');
          fx.shake(80, 0.004);
        }
      }
      done();
      break;
    }
    case 'cage': {
      // a ring of bullets closes in on you. It has two doors.
      e.sub! -= dt;
      if (e.sub! <= 0 && e.n < (phase2 ? 2 : 1)) {
        e.sub = 1.5;
        e.n++;
        const n = 30,
          R0 = 104,
          gap = Math.floor(Math.random() * n),
          cx = pl.x,
          cy = pl.y - 7;
        for (let i = 0; i < n; i++) {
          const k = (i - gap + n) % n;
          if (k < 3 || (k >= 15 && k < 18)) continue;
          const a = (i * TAU) / n;
          shoot(sc, e, a + Math.PI, 32, 'e', { x: cx + Math.cos(a) * R0, y: cy + Math.sin(a) * R0, life: 4.6 });
        }
        fx.ring(cx, cy, 16, 0xff4d8d, 500);
        sfx('thump');
      }
      done(0.4);
      break;
    }
    case 'wiper': {
      // a stream that sweeps back and forth across you
      e.sub! -= dt;
      if (e.sub! <= 0) {
        e.sub = 0.075;
        const sw = Math.sin((3 - e.timer) * 2.4) * 0.95 * e.spinDir!;
        shoot(sc, e, e.aim0! + sw, 128);
        if (phase2) shoot(sc, e, e.aim0! - sw, 112);
        if ((e.n++ & 3) === 0) sfx('eshoot');
      }
      done();
      break;
    }
    case 'gears': {
      // two spirals turning against each other
      e.sub! -= dt;
      if (e.sub! <= 0) {
        e.sub = 0.17;
        e.spin += 0.2;
        const arms = phase2 ? 4 : 3;
        for (let i = 0; i < arms; i++) {
          shoot(sc, e, e.spin + (i * TAU) / arms, 86);
          shoot(sc, e, -e.spin + (i * TAU) / arms, 86, 'e');
        }
        sfx('eshoot');
      }
      done();
      break;
    }
    case 'summon': {
      if (e.timer <= 1 && !e.n) {
        e.n = 1;
        if (sc.enemies.filter((o) => !o.dead && !o.def.boss).length < 3) {
          ['drone', 'lancer'].forEach((t, i) => {
            const a = e.spin + i * Math.PI,
              p = sc.freeSpotNear(e.x + Math.cos(a) * 48, e.y + Math.sin(a) * 38);
            sc.telegraphSpawn(t, p.x, p.y, 500);
          });
        } else for (let i = 0; i < 18; i++) shoot(sc, e, e.spin + (i * TAU) / 18, 96);
      }
      done();
      break;
    }
  }
}

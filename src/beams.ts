// Laser beams: instant lines instead of flying bullets. A beam stops at a wall (or bounces off it),
// breaks crates, and hurts every enemy it crosses once.

import Phaser from 'phaser';
import { D } from './data.js';
import type { Enemy } from './types.js';
import type { GameScene } from './game.js';

export interface BeamSeg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface BeamOptions {
  /** how far the beam reaches in all, bounces included */
  range: number;
  /** how many times it bounces off walls */
  bounces: number;
  /** damage to each enemy crossed; 0 only traces the path (for drawing) */
  dmg: number;
  /** half-width of the beam in pixels */
  width: number;
  /** seconds of fire it leaves on what it hits */
  burn?: number;
  /** no hit sound or flash per enemy: for beams that tick many times a second */
  quiet?: boolean;
  /** runs for each enemy just before the beam hurts it. Returns how much harder the hit is (1 = no change). */
  onHit?: (e: Enemy) => number;
}

const STEP = 3;

/** How far a point is from a line segment. */
export function distToSeg(px: number, py: number, s: BeamSeg): number {
  const vx = s.x2 - s.x1,
    vy = s.y2 - s.y1,
    len2 = vx * vx + vy * vy;
  const t = len2 ? Math.min(1, Math.max(0, ((px - s.x1) * vx + (py - s.y1) * vy) / len2)) : 0;
  return Math.hypot(px - (s.x1 + vx * t), py - (s.y1 + vy * t));
}

/** Traces a beam from a point and applies its damage. Returns the path, one segment per straight run. */
export function castBeam(sc: GameScene, x: number, y: number, angle: number, o: BeamOptions): BeamSeg[] {
  const segs: BeamSeg[] = [];
  let dx = Math.cos(angle),
    dy = Math.sin(angle),
    left = o.range,
    bounces = o.bounces,
    sx = x,
    sy = y,
    px = x,
    py = y;
  while (left > 0) {
    const nx = px + dx * STEP,
      ny = py + dy * STEP,
      solid = sc.solidAt(nx, ny);
    left -= STEP;
    if (!solid) {
      px = nx;
      py = ny;
      continue;
    }
    segs.push({ x1: sx, y1: sy, x2: px, y2: py });
    sx = px;
    sy = py;
    if (solid !== 1) {
      // a crate or barrel: the beam breaks it and stops there
      if (o.dmg > 0) sc.damageProp(solid, o.dmg);
      left = 0;
      break;
    }
    if (bounces-- <= 0) {
      left = 0;
      break;
    }
    // which face was hit? Try each axis on its own.
    const hitX = sc.solidAt(nx, py) === 1,
      hitY = sc.solidAt(px, ny) === 1;
    if (hitX || !hitY) dx = -dx;
    if (hitY || !hitX) dy = -dy;
  }
  if (px !== sx || py !== sy) segs.push({ x1: sx, y1: sy, x2: px, y2: py });

  if (o.dmg > 0) {
    const done = new Set<Enemy>();
    for (const s of segs)
      for (const e of sc.enemies) {
        if (e.dead || !e.live || done.has(e)) continue;
        if (distToSeg(e.x, e.y - e.oy, s) > e.r + o.width) continue;
        done.add(e);
        if (o.burn) e.burnT = Math.max(e.burnT, o.burn);
        sc.hitEnemy(e, o.dmg * (o.onHit ? o.onHit(e) : 1), null, o.quiet);
      }
  }
  return segs;
}

/** The same path without its first few pixels: a beam starts at the hand, but should be seen from the gun's tip. */
export function fromTip(segs: BeamSeg[], len: number): BeamSeg[] {
  if (!segs.length) return segs;
  const f = segs[0],
    d = Math.hypot(f.x2 - f.x1, f.y2 - f.y1);
  if (d <= len) return segs.slice(1);
  return [{ ...f, x1: f.x1 + ((f.x2 - f.x1) * len) / d, y1: f.y1 + ((f.y2 - f.y1) * len) / d }, ...segs.slice(1)];
}

/** Draws a beam path: a soft wide glow, the coloured beam, and a white core. */
export function drawBeam(
  g: Phaser.GameObjects.Graphics,
  segs: BeamSeg[],
  color: number,
  width: number,
  alpha = 1,
): void {
  for (const [w, c, a] of [
    [width * 4, color, 0.22],
    [width * 2, color, 0.75],
    [Math.max(1, width * 0.7), 0xffffff, 0.95],
  ]) {
    g.lineStyle(w, c, a * alpha);
    for (const s of segs) g.lineBetween(s.x1, s.y1, s.x2, s.y2);
  }
}

/** A one-off laser pulse: drawn once, then it fades out. Sparks fly where it ends and where it bounced. */
export function flashBeam(sc: GameScene, segs: BeamSeg[], color: number, width: number): void {
  if (!segs.length) return;
  const g = sc.add.graphics().setDepth(D.BGLOW).setBlendMode(Phaser.BlendModes.ADD);
  drawBeam(g, segs, color, width);
  sc.tweens.add({ targets: g, alpha: 0, duration: 230, ease: 'Quad.easeIn', onComplete: () => g.destroy() });
  for (const s of segs) sc.fx.sparks(s.x2, s.y2, color, 3);
}

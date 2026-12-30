// All art is drawn here with code at pixel scale, then packed into one sprite sheet.
import { GUNS, ITEMS, RARITY_ORDER, VIEW_W, VIEW_H, mulberry32 } from './data.js';
import {
  LEG,
  BOT,
  ROLL_SHELL,
  ROLL_MARK,
  ENEMY_ART,
  NPC_ART,
  HEART,
  KEY,
  LOCK,
  MISC_ART,
  SCRAP_IC,
  SCRAP_BITS,
  EMP,
  AMMO,
  CRATE,
  BARREL,
  CRACK,
  HAIR,
  GUN_ART,
  ITEM_MAPS,
  KEEPER,
  chestRows,
} from './sprites.js';
import type { Rng } from './types.js';
type Ctx = CanvasRenderingContext2D;
type Draw = (g: Ctx) => void;
type Remap = Record<string, string> | null;

export const PAL = {
  out: '#0b0e16',
  cream: '#f4ead2',
  cream2: '#cdbd9c',
  cream3: '#9a8a6c',
  cop: '#d4824a',
  cop2: '#9c5429',
  cop3: '#63331a',
  copHi: '#f5b680',
  cyan: '#7ef4ff',
  cyan2: '#2aa3c4',
  dk: '#333b52',
  dk2: '#1f2536',
  dk3: '#141926',
  steel: '#8492ab',
  steel2: '#5a6680',
  steelHi: '#b9c5d9',
  red: '#d4503f',
  red2: '#93302c',
  redHi: '#f39678',
  pink: '#ff4d8d',
  pink2: '#c2255f',
  pinkHi: '#ffd6e4',
  amber: '#ffd76a',
  amber2: '#f39c3d',
  white: '#ffffff',
  purple: '#8c5cc4',
  purple2: '#5a3a8a',
  purpleHi: '#c9a4f5',
  green: '#3d9a86',
  green2: '#2a756a',
  green3: '#17403f',
  greenHi: '#5cc4aa',
  gold: '#ffc93c',
  gold2: '#c98a1e',
  goldHi: '#fff0a8',
  ice: '#c9f0ff',
  ice2: '#6cc0f0',
  ice3: '#3a86c4',
  fire: '#ff9a3c',
  fire2: '#e8502a',
  fireHi: '#ffe08a',
  olive: '#8f9a4a',
  olive2: '#5e6a30',
  wood: '#a8703e',
  wood2: '#7a4d28',
  wood3: '#52321a',
  woodHi: '#cf9658',
};
const P = PAL;

function mk(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
function r(g: Ctx, col: string, x: number, y: number, w = 1, h = 1) {
  g.fillStyle = col;
  g.fillRect(x, y, w, h);
}
function disc(g: Ctx, col: string, cx: number, cy: number, rad: number) {
  g.fillStyle = col;
  for (let y = Math.floor(cy - rad); y <= Math.ceil(cy + rad); y++)
    for (let x = Math.floor(cx - rad); x <= Math.ceil(cx + rad); x++) {
      const dx = x + 0.5 - cx,
        dy = y + 0.5 - cy;
      if (dx * dx + dy * dy <= rad * rad) g.fillRect(x, y, 1, 1);
    }
}
function ring(g: Ctx, col: string, cx: number, cy: number, r1: number, r0: number) {
  g.fillStyle = col;
  for (let y = Math.floor(cy - r1); y <= Math.ceil(cy + r1); y++)
    for (let x = Math.floor(cx - r1); x <= Math.ceil(cx + r1); x++) {
      const dx = x + 0.5 - cx,
        dy = y + 0.5 - cy,
        d = dx * dx + dy * dy;
      if (d <= r1 * r1 && d >= r0 * r0) g.fillRect(x, y, 1, 1);
    }
}
// Character-map drawing: each letter is looked up in `map`.
function pat(g: Ctx, rows: string[], map: Record<string, string>, ox = 0, oy = 0) {
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = map[row[x]];
      if (c) r(g, c, ox + x, oy + y);
    }
  });
}
// Letter-map drawing with the shared legend. `remap` swaps letters (or gives a colour) before lookup.
function pm(g: Ctx, rows: string[], ox = 0, oy = 0, remap: Remap = null) {
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      let ch = row[x];
      if (remap && remap[ch] !== undefined) ch = remap[ch];
      const c = ch.length > 1 ? ch : LEG[ch];
      if (c) r(g, c, ox + x, oy + y);
    }
  });
}
function rot90(rows: string[]) {
  const n = rows.length;
  return rows.map((_, y) => {
    let s = '';
    for (let x = 0; x < n; x++) s += rows[n - 1 - x][y];
    return s;
  });
}
// Gives flat shapes some volume: edges facing the light (top left) get lighter, the far edges darker.
function rimShade(g: Ctx, w: number, h: number) {
  const img = g.getImageData(0, 0, w, h),
    d = img.data,
    src = new Uint8ClampedArray(d);
  const a = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : src[(y * w + x) * 4 + 3]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (a(x, y) < 200) continue;
      const lit = !a(x - 1, y) || !a(x, y - 1),
        dark = !a(x + 1, y) || !a(x, y + 1);
      if (lit === dark) continue;
      const i = (y * w + x) * 4;
      for (let k = 0; k < 3; k++)
        d[i + k] = lit ? Math.min(255, src[i + k] + (255 - src[i + k]) * 0.3) : src[i + k] * 0.68;
    }
  g.putImageData(img, 0, 0);
}
// Shades a ball already drawn in flat colour: light from the top left.
function shadeBall(g: Ctx, cx: number, cy: number, rad: number) {
  const x0 = Math.floor(cx - rad),
    y0 = Math.floor(cy - rad),
    n = Math.ceil(rad * 2) + 1;
  const img = g.getImageData(x0, y0, n, n),
    d = img.data;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const dx = x0 + x + 0.5 - cx,
        dy = y0 + y + 0.5 - cy;
      if (dx * dx + dy * dy > rad * rad) continue;
      const i = (y * n + x) * 4;
      if (d[i + 3] < 200) continue;
      const l = (-dx * 0.6 - dy * 0.75) / rad,
        f = l > 0.62 ? 1.22 : l < -0.72 ? 0.6 : l < -0.4 ? 0.78 : 1;
      if (f !== 1) for (let k = 0; k < 3; k++) d[i + k] = Math.min(255, d[i + k] * f);
    }
  g.putImageData(img, x0, y0);
}
function outline(g: Ctx, w: number, h: number, col: string) {
  const img = g.getImageData(0, 0, w, h),
    d = img.data,
    src = new Uint8ClampedArray(d);
  const c = parseInt(col.slice(1), 16),
    R = c >> 16,
    G = (c >> 8) & 255,
    B = c & 255;
  const a = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : src[(y * w + x) * 4 + 3]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (a(x, y) > 40) continue;
      if (a(x - 1, y) > 40 || a(x + 1, y) > 40 || a(x, y - 1) > 40 || a(x, y + 1) > 40) {
        const i = (y * w + x) * 4;
        d[i] = R;
        d[i + 1] = G;
        d[i + 2] = B;
        d[i + 3] = 255;
      }
    }
  g.putImageData(img, 0, 0);
}

class Sheet {
  rowH: number;
  y: number;
  x: number;
  ctx: Ctx;
  tex: Phaser.Textures.CanvasTexture;
  size: number;
  constructor(scene: Phaser.Scene, key: string, size: number) {
    this.size = size;
    this.tex = scene.textures.createCanvas(key, size, size)!;
    this.ctx = this.tex.context;
    this.x = 1;
    this.y = 1;
    this.rowH = 0;
  }
  // Each sprite gets a 1px margin for its outline, so a frame is (w+2) x (h+2).
  add(name: string, w: number, h: number, draw: Draw, out: string | null = P.out, rim = false) {
    const c = mk(w + 2, h + 2),
      g = c.getContext('2d', { willReadFrequently: true })!;
    g.translate(1, 1);
    draw(g);
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (rim) rimShade(g, w + 2, h + 2);
    if (out) outline(g, w + 2, h + 2, out);
    if (this.x + w + 3 > this.size) {
      this.x = 1;
      this.y += this.rowH + 1;
      this.rowH = 0;
    }
    this.ctx.drawImage(c, this.x, this.y);
    this.tex.add(name, 0, this.x, this.y, w + 2, h + 2);
    this.x += w + 3;
    this.rowH = Math.max(this.rowH, h + 2);
  }
  map(name: string, rows: string[], remap: Remap = null, out: string | null = P.out) {
    const w = Math.max(...rows.map((r) => r.length));
    if (rows.some((r) => r.length !== w)) console.warn('uneven sprite rows', name);
    this.add(name, w, rows.length, (g) => pm(g, rows, 0, 0, remap), out);
  }
  done() {
    this.tex.refresh();
  }
}

// ---------- bosses (the smaller characters live in sprites.js) ----------
function warden(g: Ctx, f: number) {
  // feet
  r(g, P.dk2, 9, 38, 9, 5);
  r(g, P.dk2, 26, 38, 9, 5);
  r(g, P.dk, 8, 42, 11, 2);
  r(g, P.dk, 25, 42, 11, 2);
  // shield arms
  r(g, P.steel2, 0, 12, 6, 21);
  r(g, P.steel, 1, 13, 3, 19);
  r(g, P.steelHi, 1, 13, 1, 11);
  r(g, P.steel2, 38, 12, 6, 21);
  r(g, P.steel, 39, 13, 3, 19);
  r(g, P.dk, 42, 13, 1, 19);
  r(g, f ? P.pinkHi : P.pink, 2, 19, 2, 6);
  r(g, f ? P.pinkHi : P.pink, 40, 19, 2, 6);
  // round vault door
  disc(g, P.steel2, 22, 22, 18.5);
  disc(g, P.steel, 22, 22, 16);
  shadeBall(g, 22, 22, 18.5);
  r(g, P.steelHi, 11, 9, 9, 2);
  r(g, P.steelHi, 8, 12, 3, 6);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8,
      x = Math.round(22 + Math.cos(a) * 14) - 1,
      y = Math.round(22 + Math.sin(a) * 14) - 1;
    r(g, P.gold2, x, y, 3, 3);
    r(g, P.gold, x, y, 2, 2);
    r(g, P.goldHi, x, y, 1, 1);
  }
  // handle spokes
  r(g, P.dk, 21, 7, 3, 30);
  r(g, P.dk, 7, 21, 30, 3);
  r(g, P.steel2, 21, 7, 1, 30);
  r(g, P.steel2, 7, 21, 30, 1);
  // the eye
  disc(g, P.dk3, 22.5, 22.5, 9.5);
  disc(g, P.pink2, 22.5, 22.5, 7.5);
  disc(g, P.pink, 22.5, 22.5, 6);
  disc(g, f ? P.white : P.pinkHi, 22.5, 22.5, f ? 3.2 : 2.4);
  r(g, P.dk3, 22, 20, 1, 5);
  r(g, P.pinkHi, 18, 18, 2, 1);
  r(g, P.pinkHi, 17, 19, 1, 2);
  // warning light
  r(g, P.dk, 20, 1, 5, 3);
  r(g, f ? P.amber : P.amber2, 21, 0, 3, 2);
  r(g, P.goldHi, 21, 0, 1, 1);
}
function shredder(g: Ctx, f: number) {
  // treads
  r(g, P.dk2, 3, 33, 38, 9);
  r(g, P.dk3, 3, 40, 38, 2);
  for (let i = 0; i < 8; i++) r(g, P.dk, 5 + i * 5 + (f ? 2 : 0), 35, 2, 4);
  // exhaust pipes
  r(g, P.dk, 9, 3, 4, 8);
  r(g, P.dk, 31, 3, 4, 8);
  r(g, P.steel2, 9, 3, 1, 8);
  r(g, P.steel2, 31, 3, 1, 8);
  r(g, f ? P.steelHi : P.steel, 10, f ? 0 : 1, 2, 2);
  r(g, f ? P.steel : P.steelHi, 32, f ? 1 : 0, 2, 2);
  // body
  r(g, P.amber2, 6, 9, 32, 25);
  r(g, P.amber, 7, 10, 30, 11);
  r(g, P.goldHi, 7, 10, 30, 1);
  r(g, P.cop2, 6, 31, 32, 3);
  for (let i = 0; i < 5; i++) {
    r(g, P.dk3, 8 + i * 6, 26, 3, 4);
    r(g, P.dk3, 9 + i * 6, 25, 3, 1);
  } // hazard stripes
  // cab window with two eyes
  r(g, P.dk3, 11, 12, 22, 9);
  r(g, P.pink2, 13, 14, 7, 5);
  r(g, P.pink, 14, 14, 5, 4);
  r(g, f ? P.white : P.pinkHi, 15, 15, 2, 2);
  r(g, P.pink2, 24, 14, 7, 5);
  r(g, P.pink, 25, 14, 5, 4);
  r(g, f ? P.white : P.pinkHi, 26, 15, 2, 2);
  // saw drums on both sides
  for (const cx of [4, 40]) {
    disc(g, P.steel2, cx, 23, 6.5);
    disc(g, P.steel, cx, 23, 4.5);
    disc(g, P.dk, cx, 23, 1.6);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + (f ? 0.39 : 0);
      r(g, P.steelHi, Math.round(cx + Math.cos(a) * 6) - 1, Math.round(23 + Math.sin(a) * 6) - 1, 2, 2);
    }
  }
}
function magnetBoss(g: Ctx, f: number) {
  // legs
  r(g, P.dk2, 11, 38, 8, 5);
  r(g, P.dk2, 25, 38, 8, 5);
  r(g, P.dk, 10, 42, 10, 2);
  r(g, P.dk, 24, 42, 10, 2);
  // round body
  disc(g, P.steel2, 22, 28, 13.5);
  disc(g, P.steel, 22, 28, 11.5);
  shadeBall(g, 22, 28, 13.5);
  r(g, P.steelHi, 13, 19, 7, 2);
  r(g, P.steelHi, 11, 22, 2, 5);
  // one big eye
  disc(g, P.dk3, 22, 29, 7.5);
  disc(g, P.pink2, 22, 29, 6);
  disc(g, P.pink, 22, 29, 4.5);
  disc(g, f ? P.white : P.pinkHi, 22, 29, f ? 2.4 : 1.7);
  // horseshoe magnet held overhead: red arms, white tips
  r(g, P.red2, 5, 4, 34, 7);
  r(g, P.red, 6, 4, 32, 5);
  r(g, P.redHi, 6, 4, 32, 1);
  r(g, P.red2, 5, 4, 8, 16);
  r(g, P.red, 6, 4, 6, 15);
  r(g, P.redHi, 6, 4, 1, 15);
  r(g, P.red2, 31, 4, 8, 16);
  r(g, P.red, 32, 4, 6, 15);
  r(g, P.red2, 37, 4, 1, 15);
  r(g, P.white, 5, 17, 8, 4);
  r(g, P.steelHi, 5, 20, 8, 1);
  r(g, P.white, 31, 17, 8, 4);
  r(g, P.steelHi, 31, 20, 8, 1);
  // sparks between the tips
  r(g, f ? P.cyan : P.white, 15, f ? 18 : 19, 2, 1);
  r(g, f ? P.white : P.cyan, 20, f ? 20 : 18, 2, 1);
  r(g, f ? P.cyan : P.white, 26, f ? 18 : 19, 2, 1);
}
function stamper(g: Ctx, f: number) {
  // wide stamping foot
  r(g, P.dk, 4, 39, 36, 5);
  r(g, P.steel2, 5, 37, 34, 5);
  r(g, P.steel, 6, 37, 32, 3);
  r(g, P.steelHi, 6, 37, 32, 1);
  r(g, P.amber, 8, 40, 4, 2);
  r(g, P.dk, 12, 40, 4, 2);
  r(g, P.amber, 16, 40, 4, 2);
  r(g, P.dk, 20, 40, 4, 2);
  r(g, P.amber, 24, 40, 4, 2);
  r(g, P.dk, 28, 40, 4, 2);
  r(g, P.amber, 32, 40, 4, 2);
  // piston neck (shorter on the second frame: it bounces)
  r(g, P.steel2, 18, f ? 31 : 29, 8, f ? 6 : 8);
  r(g, P.steelHi, 19, f ? 31 : 29, 2, f ? 6 : 8);
  // blocky olive body
  const y = f ? 2 : 0;
  r(g, P.olive2, 6, 7 + y, 32, 24);
  r(g, P.olive, 7, 7 + y, 30, 22);
  r(g, P.greenHi, 7, 7 + y, 30, 1);
  r(g, P.greenHi, 7, 8 + y, 1, 20);
  r(g, P.olive2, 7, 27 + y, 30, 2);
  // rivets
  r(g, P.dk3, 9, 10 + y, 2, 2);
  r(g, P.dk3, 33, 10 + y, 2, 2);
  r(g, P.dk3, 9, 25 + y, 2, 2);
  r(g, P.dk3, 33, 25 + y, 2, 2);
  // angry visor with two eyes
  r(g, P.dk3, 11, 13 + y, 22, 9);
  r(g, P.dk, 12, 14 + y, 20, 7);
  r(g, P.pink, 14, 16 + y, 5, 4);
  r(g, P.pink, 25, 16 + y, 5, 4);
  r(g, f ? P.white : P.pinkHi, 15, 17 + y, 2, 2);
  r(g, f ? P.white : P.pinkHi, 26, 17 + y, 2, 2);
  r(g, P.dk3, 13, 14 + y, 7, 2);
  r(g, P.dk3, 24, 14 + y, 7, 2);
  // warning light on top
  r(g, P.dk2, 19, 3 + y, 6, 4);
  r(g, f ? P.fireHi : P.fire, 20, 2 + y, 4, 3);
}
function welder(g: Ctx, f: number) {
  // tracks
  r(g, P.dk, 5, 40, 34, 4);
  r(g, P.steel2, 6, 37, 32, 4);
  r(g, P.steelHi, 6, 37, 32, 1);
  for (let i = 0; i < 8; i++) r(g, P.dk3, 8 + i * 4 + (f ? 1 : 0), 39, 2, 2);
  // two torch arms
  for (const x of [1, 38]) {
    r(g, P.steel2, x, 17, 5, 14);
    r(g, P.steel, x, 17, 4, 13);
    r(g, P.steelHi, x, 17, 1, 13);
    r(g, P.amber, x, 29, 5, 2);
    r(g, P.dk2, x + 1, 31, 3, 3);
    r(g, f ? P.white : P.cyan, x + 1, 34, 3, 2);
  }
  // round body
  disc(g, P.steel2, 22, 23, 16.5);
  shadeBall(g, 22, 23, 16.5);
  r(g, P.steelHi, 12, 10, 9, 2);
  r(g, P.steelHi, 9, 13, 3, 5);
  // hazard stripe along the bottom
  for (let i = 0; i < 7; i++) r(g, i % 2 ? P.dk : P.amber, 10 + i * 3.5, 34, 3.5, 3);
  // welding mask with one big lens
  r(g, P.dk3, 7, 15, 30, 15);
  r(g, P.dk, 8, 16, 28, 13);
  r(g, P.dk2, 8, 16, 28, 1);
  disc(g, P.fire2, 22, 22.5, 6.5);
  disc(g, f ? P.fireHi : P.fire, 22, 22.5, 5);
  disc(g, f ? P.white : P.fireHi, 22, 22.5, 2.6);
  r(g, P.white, 19, 19, 2, 2);
  r(g, P.dk3, 10, 20, 3, 5);
  r(g, P.dk3, 31, 20, 3, 5);
  // cap with a warning lamp
  r(g, P.dk2, 17, 4, 10, 4);
  r(g, P.steel2, 18, 5, 8, 2);
  r(g, f ? P.fireHi : P.red, 20, 2, 4, 3);
}
function crucible(g: Ctx, f: number) {
  // stubby legs
  r(g, P.dk2, 8, 38, 8, 6);
  r(g, P.dk2, 28, 38, 8, 6);
  r(g, P.dk, 7, 42, 10, 2);
  r(g, P.dk, 27, 42, 10, 2);
  // round copper pot
  disc(g, P.cop, 22, 23, 18.5);
  shadeBall(g, 22, 23, 18.5);
  r(g, P.copHi, 10, 10, 10, 2);
  r(g, P.copHi, 7, 13, 3, 6);
  r(g, P.copHi, 9, 11, 3, 2);
  r(g, P.cop2, 8, 33, 28, 4);
  // rim with molten metal
  r(g, P.cop3, 6, 6, 32, 5);
  r(g, P.steel2, 5, 5, 34, 2);
  r(g, P.steelHi, 6, 5, 18, 1);
  r(g, f ? P.fireHi : P.fire, 8, 7, 28, 3);
  r(g, P.fire2, 8, 9, 28, 1);
  for (let i = 0; i < 5; i++) r(g, f ? P.white : P.fireHi, 10 + i * 6 + (f ? 2 : 0), 7, 2, 1);
  // drips
  r(g, P.fire, 12, 10, 2, 4 + (f ? 2 : 0));
  r(g, P.fire, 31, 10, 2, 3 + (f ? 0 : 2));
  r(g, P.fireHi, 12, 10, 1, 2);
  // handles
  r(g, P.steel2, 0, 16, 5, 3);
  r(g, P.steel2, 0, 16, 2, 10);
  r(g, P.steel2, 0, 24, 5, 3);
  r(g, P.steel2, 39, 16, 5, 3);
  r(g, P.steel2, 42, 16, 2, 10);
  r(g, P.steel2, 39, 24, 5, 3);
  // angry eyes
  r(g, P.dk3, 11, 18, 9, 7);
  r(g, P.dk3, 24, 18, 9, 7);
  r(g, P.pink, 13, 20, 5, 4);
  r(g, P.pink, 26, 20, 5, 4);
  r(g, f ? P.white : P.pinkHi, 15, 21, 2, 2);
  r(g, f ? P.white : P.pinkHi, 27, 21, 2, 2);
  r(g, P.dk3, 10, 16, 4, 2);
  r(g, P.dk3, 13, 17, 4, 2);
  r(g, P.dk3, 30, 16, 4, 2);
  r(g, P.dk3, 27, 17, 4, 2);
  // grate mouth
  r(g, P.dk3, 13, 29, 18, 6);
  for (let i = 0; i < 6; i++) r(g, f ? P.fireHi : P.fire, 14 + i * 3, 30, 2, 4);
  r(g, P.dk3, 13, 32, 18, 1);
  // band and rivets
  r(g, P.cop3, 5, 36, 34, 2);
  [
    [8, 28],
    [35, 28],
    [22, 14],
  ].forEach(([x, y]) => r(g, P.copHi, x, y, 1, 1));
}

function boss(g: Ctx, f: number) {
  // treads
  r(g, P.dk2, 3, 38, 14, 6);
  r(g, P.dk2, 27, 38, 14, 6);
  for (let i = 0; i < 4; i++) {
    r(g, P.dk, 4 + i * 3 + (f ? 1 : 0), 40, 2, 3);
    r(g, P.dk, 28 + i * 3 + (f ? 0 : 1), 40, 2, 3);
  }
  // body: big furnace
  r(g, P.green2, 6, 10, 32, 30);
  r(g, P.green, 7, 10, 30, 12);
  r(g, P.greenHi, 8, 10, 14, 2);
  r(g, P.green3, 6, 34, 32, 6);
  r(g, 'rgba(8,20,28,0.32)', 31, 11, 7, 23);
  r(g, 'rgba(8,20,28,0.18)', 27, 11, 4, 23);
  r(g, 'rgba(255,255,255,0.14)', 7, 12, 2, 20);
  // copper trim
  r(g, P.cop, 5, 8, 34, 3);
  r(g, P.copHi, 6, 8, 20, 1);
  r(g, P.cop2, 5, 10, 34, 1);
  r(g, P.cop, 5, 31, 34, 3);
  r(g, P.cop2, 5, 33, 34, 1);
  // hazard band
  for (let i = 0; i < 8; i++) {
    r(g, i % 2 ? P.dk3 : P.amber, 6 + i * 4, 35, 4, 3);
  }
  // shoulders / cannons
  r(g, P.steel2, 0, 14, 7, 12);
  r(g, P.steel, 1, 14, 5, 4);
  r(g, P.dk3, 1, 22, 5, 3);
  r(g, P.steel2, 37, 14, 7, 12);
  r(g, P.steel, 38, 14, 5, 4);
  r(g, P.dk3, 38, 22, 5, 3);
  // chimneys
  r(g, P.dk, 9, 1, 6, 8);
  r(g, P.steel2, 9, 1, 6, 2);
  r(g, P.dk, 29, 3, 6, 6);
  r(g, P.steel2, 29, 3, 6, 2);
  // hard hat
  r(g, P.amber, 15, 3, 14, 5);
  r(g, P.goldHi, 16, 3, 8, 1);
  r(g, P.amber2, 13, 7, 18, 2);
  // big eye
  r(g, P.dk3, 12, 13, 20, 12);
  disc(g, P.pink2, 22, 19, 5.2);
  disc(g, P.pink, 22, 19, 3.8);
  disc(g, f ? P.white : P.pinkHi, 22.5, 18.5, 1.6);
  // furnace grill
  r(g, P.dk3, 14, 27, 16, 3);
  for (let i = 0; i < 5; i++) r(g, f ? P.fireHi : P.fire, 15 + i * 3, 28, 2, 1);
  // rivets
  [
    [8, 14],
    [35, 14],
    [8, 29],
    [35, 29],
  ].forEach(([x, y]) => {
    r(g, P.copHi, x, y, 1, 1);
  });
}

// ---------- item icons 11x11 ----------
export const ITEM_ART: Record<string, Draw> = {
  heartcell(g: Ctx) {
    pat(
      g,
      ['.##...##.', '####.####', '#########', '#########', '.#######.', '..#####..', '...###...', '....#....'],
      { '#': P.red },
      1,
      2,
    );
    r(g, P.redHi, 2, 3, 2, 1);
    r(g, P.gold, 5, 0, 1, 2);
  },
  magnet(g: Ctx) {
    r(g, P.red, 1, 1, 3, 7);
    r(g, P.red, 7, 1, 3, 7);
    r(g, P.red, 1, 7, 9, 3);
    r(g, P.out, 4, 1, 3, 6);
    g.clearRect(4, 1, 3, 6);
    r(g, P.steelHi, 1, 1, 3, 2);
    r(g, P.steelHi, 7, 1, 3, 2);
    r(g, P.red2, 2, 9, 7, 1);
  },
  boots(g: Ctx) {
    r(g, P.cop2, 2, 1, 4, 6);
    r(g, P.cop, 2, 1, 4, 1);
    r(g, P.cop2, 2, 7, 8, 2);
    r(g, P.dk, 1, 9, 10, 1);
    r(g, P.cyan, 8, 5, 2, 1);
    r(g, P.cyan, 9, 3, 2, 1);
  },
  loader(g: Ctx) {
    disc(g, P.steel, 5.5, 5.5, 5);
    disc(g, P.dk3, 5.5, 2.5, 1.2);
    disc(g, P.dk3, 2.8, 6.8, 1.2);
    disc(g, P.dk3, 8.2, 6.8, 1.2);
    r(g, P.amber, 5, 5, 1, 1);
  },
  overclock(g: Ctx) {
    r(g, P.green3, 1, 1, 9, 9);
    r(g, P.green, 2, 2, 7, 7);
    r(g, P.amber, 4, 4, 3, 3);
    r(g, P.steelHi, 0, 3, 1, 1);
    r(g, P.steelHi, 0, 7, 1, 1);
    r(g, P.steelHi, 10, 3, 1, 1);
    r(g, P.steelHi, 10, 7, 1, 1);
    r(g, P.steelHi, 3, 0, 1, 1);
    r(g, P.steelHi, 7, 0, 1, 1);
    r(g, P.steelHi, 3, 10, 1, 1);
    r(g, P.steelHi, 7, 10, 1, 1);
  },
  hotloads(g: Ctx) {
    r(g, P.cop, 3, 3, 5, 8);
    r(g, P.copHi, 3, 3, 2, 8);
    r(g, P.fire2, 3, 1, 5, 2);
    r(g, P.fire, 4, 0, 3, 2);
    r(g, P.fireHi, 5, 1, 1, 1);
    r(g, P.cop3, 3, 9, 5, 1);
  },
  capacitor(g: Ctx) {
    r(g, P.cyan2, 3, 2, 5, 7);
    r(g, P.cyan, 3, 2, 2, 7);
    r(g, P.steel, 2, 1, 7, 1);
    r(g, P.steel, 2, 9, 7, 1);
    r(g, P.white, 5, 4, 1, 1);
    r(g, P.white, 4, 5, 2, 1);
    r(g, P.white, 5, 6, 1, 1);
    r(g, P.dk, 4, 10, 1, 1);
    r(g, P.dk, 6, 10, 1, 1);
  },
  luckycog(g: Ctx) {
    disc(g, P.gold, 5.5, 5.5, 4.2);
    [
      [5, 0],
      [5, 10],
      [0, 5],
      [10, 5],
      [1, 1],
      [9, 1],
      [1, 9],
      [9, 9],
    ].forEach(([x, y]) => r(g, P.gold, x, y, 1, 1));
    disc(g, P.goldHi, 4.5, 4.5, 1.6);
    disc(g, P.gold2, 5.5, 5.5, 1.5);
    r(g, P.green, 5, 5, 1, 1);
  },
  piggy(g: Ctx) {
    disc(g, P.pink, 5.5, 6, 4.2);
    r(g, P.pinkHi, 3, 3, 3, 1);
    r(g, P.pink2, 9, 5, 2, 3);
    r(g, P.pink2, 2, 9, 2, 2);
    r(g, P.pink2, 7, 9, 2, 2);
    r(g, P.dk3, 4, 2, 3, 1);
    r(g, P.dk3, 7, 5, 1, 1);
    r(g, P.pink2, 2, 2, 2, 2);
  },
  socks(g: Ctx) {
    r(g, P.white, 3, 0, 4, 7);
    r(g, P.cyan2, 3, 1, 4, 1);
    r(g, P.cyan2, 3, 3, 4, 1);
    r(g, P.white, 3, 7, 7, 3);
    r(g, P.cream2, 8, 9, 2, 1);
    r(g, P.amber, 0, 2, 2, 1);
    r(g, P.amber, 1, 3, 1, 2);
    r(g, P.amber, 9, 3, 1, 2);
  },
  grease(g: Ctx) {
    r(g, P.steel2, 2, 4, 7, 7);
    r(g, P.steel, 2, 4, 2, 7);
    r(g, P.amber, 2, 6, 7, 3);
    r(g, P.dk3, 4, 7, 3, 1);
    r(g, P.dk, 4, 2, 3, 2);
    r(g, P.dk, 6, 0, 4, 1);
    r(g, P.dk, 9, 1, 1, 2);
    r(g, P.greenHi, 9, 4, 1, 2);
  },
  dice(g: Ctx) {
    r(g, P.cream, 1, 1, 9, 9);
    r(g, P.cream2, 1, 9, 9, 1);
    r(g, P.cream2, 9, 1, 1, 9);
    r(g, P.red, 2, 2, 2, 2);
    r(g, P.red, 7, 2, 2, 2);
    r(g, P.red, 2, 7, 2, 2);
    r(g, P.red, 7, 7, 2, 2);
    r(g, P.red, 5, 5, 1, 1);
  },
  battery(g: Ctx) {
    r(g, P.dk, 4, 0, 3, 1);
    r(g, P.steel2, 2, 1, 7, 10);
    r(g, P.greenHi, 3, 5, 5, 5);
    r(g, '#8cf08a', 3, 5, 2, 5);
    r(g, P.dk3, 3, 2, 5, 3);
    r(g, P.amber, 5, 2, 1, 2);
    r(g, P.amber, 4, 3, 2, 1);
  },
};

// ---------- props ----------
function pedestal(g: Ctx) {
  r(g, P.steel2, 2, 0, 12, 4);
  r(g, P.steelHi, 2, 0, 12, 1);
  r(g, P.steel, 3, 1, 10, 2);
  r(g, P.dk, 4, 4, 8, 4);
  r(g, P.dk2, 2, 8, 12, 2);
  r(g, P.steel2, 2, 8, 12, 1);
}
function slotMachine(g: Ctx, f: number) {
  // cabinet
  r(g, P.purple2, 1, 6, 20, 26);
  r(g, P.purple, 2, 6, 18, 2);
  r(g, '#3a2460', 1, 28, 20, 4);
  r(g, P.gold, 0, 5, 22, 1);
  r(g, P.gold2, 0, 31, 22, 1);
  // marquee
  r(g, P.red, 3, 0, 16, 5);
  r(g, P.redHi, 4, 0, 14, 1);
  for (let i = 0; i < 5; i++) r(g, (i + f) % 2 ? P.goldHi : P.gold2, 4 + i * 3, 2, 2, 2);
  // reel window
  r(g, P.gold, 3, 9, 16, 9);
  r(g, P.cream, 4, 10, 4, 7);
  r(g, P.cream, 9, 10, 4, 7);
  r(g, P.cream, 14, 10, 4, 7);
  r(g, P.red, 5, 12, 2, 3);
  r(g, P.gold2, 10, 12, 2, 3);
  r(g, P.cyan2, 15, 12, 2, 3);
  // tray
  r(g, P.dk3, 4, 21, 14, 4);
  r(g, P.gold2, 4, 25, 14, 1);
  r(g, f ? P.amber : P.gold2, 6, 22, 2, 2);
  r(g, f ? P.gold2 : P.amber, 11, 22, 2, 2);
  // lever
  r(g, P.steel, 22, 14, 1, 8);
  r(g, P.steel, 21, 21, 2, 1);
  disc(g, P.red, 22.5, 12.5, 1.8);
}
/** The claw machine: a wide cabinet you look into. The rail is 56 px above the foot, the prizes lie 18 px above it. */
function clawCabinet(g: Ctx) {
  // the sign on top, with bulbs
  r(g, P.purple2, 4, 0, 116, 12);
  r(g, P.purple, 5, 1, 114, 3);
  for (let i = 0; i < 19; i++) r(g, i % 2 ? P.goldHi : P.gold2, 8 + i * 6, 6, 2, 2);
  // the case
  r(g, '#1b1433', 0, 12, 124, 44);
  r(g, '#261c47', 3, 14, 118, 26);
  r(g, '#30245a', 3, 14, 118, 8);
  for (let i = 0; i < 4; i++) r(g, '#2b2050', 26 + i * 26, 22, 2, 18);
  // the rail
  r(g, P.steel2, 3, 14, 118, 3);
  r(g, P.steelHi, 3, 14, 118, 1);
  // the heap of stuffing the prizes lie on
  r(g, P.purple2, 22, 53, 99, 3);
  for (let i = 0; i < 24; i++) r(g, [P.purple, P.redHi, P.cyan2][i % 3], 23 + i * 4, 52 + (i % 2), 3, 2);
  // the chute, with a flap below
  r(g, P.dk, 3, 40, 16, 16);
  r(g, P.dk2, 3, 40, 16, 2);
  r(g, P.steel, 19, 34, 2, 22);
  // the base
  r(g, P.purple2, 0, 56, 124, 16);
  r(g, P.purple, 0, 56, 124, 2);
  r(g, P.gold2, 0, 70, 124, 2);
  r(g, P.dk3, 3, 59, 16, 10);
  r(g, P.dk, 4, 60, 14, 8);
  r(g, P.gold, 3, 58, 16, 1);
  // coin slot, stick and button
  r(g, P.dk3, 50, 59, 28, 10);
  r(g, P.dk, 53, 61, 2, 6);
  r(g, P.steelHi, 62, 60, 1, 6);
  disc(g, P.red, 62.5, 60, 2);
  disc(g, P.gold2, 72, 64.5, 3);
  disc(g, P.goldHi, 72, 64, 2);
  // corner posts
  r(g, P.gold2, 0, 12, 3, 44);
  r(g, P.gold, 0, 12, 1, 44);
  r(g, P.gold2, 121, 12, 3, 44);
  r(g, P.gold, 121, 12, 1, 44);
}
/** The shine on the glass, drawn over the claw and the prizes. */
function clawGlass(g: Ctx) {
  for (let y = 0; y < 40; y++) {
    r(g, 'rgba(255,255,255,0.10)', 58 - y, 16 + y, 9, 1);
    r(g, 'rgba(255,255,255,0.07)', 72 - y, 16 + y, 3, 1);
  }
}
/** The Stress Test: a squat round machine with a warning ring and eight barrels. */
function tester(g: Ctx, on: boolean) {
  r(g, P.dk, 1, 26, 44, 9);
  r(g, P.dk3, 2, 25, 42, 7);
  for (let i = 0; i < 11; i++) r(g, i % 2 ? P.dk : P.amber, 2 + i * 4, 27, i === 10 ? 2 : 4, 4);
  disc(g, P.steel2, 23, 17, 15);
  disc(g, P.steel, 23, 15.5, 14);
  disc(g, P.steelHi, 21, 12, 8);
  disc(g, P.steel, 22, 14, 9);
  // barrels
  for (const [x, y] of [
    [5, 14],
    [37, 14],
    [9, 23],
    [33, 23],
  ]) {
    r(g, P.dk, x, y, 5, 5);
    r(g, on ? P.redHi : P.dk3, x + 1, y + 1, 3, 3);
  }
  // the gauge in the middle
  disc(g, P.dk, 23, 14.5, 7);
  disc(g, on ? P.red : P.dk3, 23, 14.5, 5.5);
  r(g, on ? P.cream : P.steel2, 22.5 | 0, 10, 2, 5);
  // the lamp on top
  r(g, P.dk3, 20, 1, 6, 2);
  r(g, on ? P.redHi : P.red, 21, -1, 4, 3);
}
/** A target on a stick. */
function target(g: Ctx, gold: boolean) {
  r(g, P.wood2, 7, 14, 2, 5);
  disc(g, gold ? P.gold2 : P.red, 8, 8, 8);
  disc(g, gold ? P.goldHi : P.cream, 8, 8, 6);
  disc(g, gold ? P.gold : P.red, 8, 8, 4);
  disc(g, gold ? P.white : P.cream, 8, 8, 1.7);
}
/** The box with the big button that starts a game. */
function gameBox(g: Ctx) {
  r(g, P.dk3, 1, 8, 18, 14);
  r(g, P.steel2, 1, 8, 18, 2);
  r(g, P.steel, 3, 11, 14, 8);
  r(g, P.dk2, 1, 20, 18, 2);
  disc(g, P.red, 10, 14.5, 3.5);
  disc(g, P.cream, 10, 14.5, 2);
  r(g, P.dk, 4, 5, 12, 3);
  r(g, P.gold2, 5, 2, 10, 4);
  r(g, P.goldHi, 5, 1, 10, 3);
}
/** The lift: a 3-tile steel platform with a hazard border, railings, corner lamps and chevrons that light up. */
function lift(g: Ctx, on: boolean, step: number, down = false) {
  // shadow, frame, deck
  r(g, P.dk, 1, 3, 46, 43);
  r(g, P.steel2, 2, 2, 44, 39);
  r(g, P.steel, 4, 4, 40, 35);
  r(g, P.steelHi, 4, 4, 40, 1);
  // hazard stripes along the top and bottom edges
  for (let i = 0; i < 10; i++) {
    const c = i % 2 ? P.dk : P.amber;
    r(g, c, 4 + i * 4, 5, 4, 3);
    r(g, c, 4 + i * 4, 35, 4, 3);
  }
  // the pad you stand on
  r(g, P.dk3, 8, 10, 32, 23);
  r(g, on ? P.dk2 : P.dk, 9, 11, 30, 21);
  r(g, P.dk3, 9, 21, 30, 1);
  // two chevrons pointing the way it goes: they take turns glowing while the lift is powered.
  // The lift that goes back down is amber, and its arrows point down.
  const chevron = (top: number, c: string) => {
    for (let i = 0; i < 6; i++) {
      const y = down ? top + 6 - i : top + i;
      r(g, c, 22 - i * 2, y, 3, 2);
      r(g, c, 23 + i * 2, y, 3, 2);
    }
  };
  const dim = down ? P.amber2 : P.cyan2;
  chevron(13, on ? (step === (down ? 1 : 0) ? P.white : dim) : P.steel2);
  chevron(23, on ? (step === (down ? 0 : 1) ? P.white : dim) : P.steel2);
  // side railings
  r(g, P.cop3, 2, 8, 3, 28);
  r(g, P.cop, 2, 8, 2, 28);
  r(g, P.cop3, 43, 8, 3, 28);
  r(g, P.cop, 44, 8, 2, 28);
  // corner posts with a lamp each: red while the lift has no power, cyan when it is ready
  for (const [x, y] of [
    [1, 1],
    [42, 1],
    [1, 33],
    [42, 33],
  ]) {
    r(g, P.cop3, x, y, 5, 7);
    r(g, P.cop, x, y, 5, 3);
    r(g, on ? (down ? P.amber : P.cyan) : P.red, x + 1, y + 1, 3, 2);
    if (on) r(g, P.white, x + 2, y + 1, 1, 1);
  }
  // front edge, so the platform has some thickness
  r(g, P.steel2, 2, 40, 44, 2);
  r(g, P.dk, 2, 42, 44, 4);
  for (let i = 0; i < 11; i++) r(g, P.amber, 3 + i * 4, 43, 2, 2);
}
// ---- the Copier: an office machine on legs. A light bar runs under its glass lid ----
function copier(g: Ctx, f: number) {
  // feet
  r(g, P.dk2, 7, 39, 9, 5);
  r(g, P.dk2, 28, 39, 9, 5);
  r(g, P.dk, 7, 39, 9, 1);
  r(g, P.dk, 28, 39, 9, 1);
  // cabinet
  r(g, P.cream3, 4, 16, 36, 24);
  r(g, P.cream2, 5, 16, 34, 14);
  r(g, P.cream, 6, 16, 16, 2);
  r(g, 'rgba(8,14,22,0.28)', 33, 17, 7, 22);
  r(g, 'rgba(255,255,255,0.14)', 5, 18, 2, 18);
  // paper drawers
  r(g, P.cream3, 7, 31, 30, 1);
  r(g, P.cream3, 7, 35, 30, 1);
  r(g, P.dk, 19, 32, 6, 1);
  r(g, P.dk, 19, 36, 6, 1);
  // the lid: dark glass with the scan bar moving under it
  r(g, P.dk, 2, 8, 40, 9);
  r(g, P.steel2, 2, 8, 40, 2);
  r(g, P.steelHi, 3, 8, 18, 1);
  r(g, P.dk3, 5, 11, 34, 5);
  r(g, P.cyan2, f ? 24 : 8, 11, 12, 5);
  r(g, P.cyan, f ? 26 : 10, 11, 8, 5);
  r(g, P.white, f ? 29 : 13, 11, 2, 5);
  // one round lens in the middle of the cabinet
  r(g, P.dk3, 16, 19, 12, 10);
  disc(g, P.cyan2, 22, 24, 4.2);
  disc(g, P.cyan, 22, 24, 3);
  disc(g, f ? P.white : P.ice, 22.5, 23.5, 1.4);
  // buttons
  r(g, P.dk3, 7, 20, 7, 8);
  r(g, P.green, 8, 21, 2, 2);
  r(g, P.red, 11, 21, 2, 2);
  r(g, P.amber, 8, 24, 2, 2);
  r(g, f ? P.greenHi : P.green3, 11, 24, 2, 2);
  // the out tray, with a sheet coming out
  r(g, P.steel2, 39, 22, 5, 3);
  r(g, P.white, 40, 19 + f, 4, 3);
  r(g, P.steel2, 0, 22, 5, 3);
  r(g, P.steel, 0, 22, 5, 1);
}
// ---- the Timekeeper: the factory clock on legs, with a bell on top ----
function timekeeper(g: Ctx, f: number) {
  // feet and legs
  r(g, P.dk2, 9, 40, 9, 4);
  r(g, P.dk2, 26, 40, 9, 4);
  r(g, P.dk, 9, 40, 9, 1);
  r(g, P.dk, 26, 40, 9, 1);
  r(g, P.steel2, 12, 35, 3, 6);
  r(g, P.steel2, 29, 35, 3, 6);
  // the bell, and its hammer (it swings)
  r(g, P.gold2, 17, 1, 10, 5);
  r(g, P.gold, 18, 1, 8, 3);
  r(g, P.goldHi, 19, 1, 3, 1);
  r(g, P.dk, 21, 6, 2, 2);
  r(g, P.steel2, f ? 28 : 13, 2, 3, 3);
  // the case: a brass ring around a cream dial
  disc(g, P.dk, 22, 22, 17);
  disc(g, P.gold2, 22, 22, 16);
  disc(g, P.gold, 21.5, 21.5, 15);
  disc(g, P.dk3, 22, 22, 13);
  disc(g, P.cream2, 22, 22, 12);
  disc(g, P.cream, 21.5, 21.5, 10.5);
  r(g, 'rgba(255,255,255,0.35)', 13, 13, 5, 2);
  // the twelve marks
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6,
      big = i % 3 === 0;
    r(
      g,
      big ? P.dk : P.cop2,
      Math.round(22 + Math.cos(a) * 10 - 0.5),
      Math.round(22 + Math.sin(a) * 10 - 0.5),
      big ? 2 : 1,
      big ? 2 : 1,
    );
  }
  // the hands: the long one ticks on between the two frames
  r(g, P.dk, 21, 15, 2, 8);
  if (f) r(g, P.red, 22, 21, 8, 2);
  else {
    r(g, P.red, 22, 21, 6, 1);
    r(g, P.red, 26, 20, 3, 1);
  }
  // the eye in the middle
  disc(g, P.dk, 22, 22, 3.2);
  disc(g, P.pink, 22, 22, 2.2);
  r(g, f ? P.white : P.pinkHi, 22, 21, 1, 1);
}
// ---- the Scrap King: a heap of old units with a crown on top ----
function crown(g: Ctx, x: number, y: number) {
  // 16 x 7: a band, three tall points and two short ones, one red stone
  r(g, P.gold2, x, y + 4, 16, 3);
  r(g, P.gold, x, y + 4, 16, 2);
  r(g, P.goldHi, x + 1, y + 4, 6, 1);
  for (const [px, h] of [
    [0, 4],
    [4, 2],
    [7, 4],
    [10, 2],
    [14, 4],
  ]) {
    r(g, P.gold, x + px, y + 4 - h, 2, h);
    r(g, P.goldHi, x + px, y + 4 - h, 1, 1);
  }
  r(g, P.red, x + 7, y + 5, 2, 1);
}
function king(g: Ctx, f: number, crowned: boolean) {
  // the heap he sits in
  r(g, P.dk3, 2, 37, 40, 9);
  r(g, P.dk2, 4, 34, 36, 5);
  r(g, P.dk, 7, 32, 30, 3);
  r(g, P.cop3, 3, 40, 9, 5);
  r(g, P.cop2, 3, 40, 9, 1);
  r(g, P.steel2, 31, 41, 10, 4);
  r(g, P.steel, 31, 41, 10, 1);
  r(g, P.wood3, 15, 42, 13, 4);
  r(g, P.wood2, 15, 42, 13, 1);
  // two old casings half buried in it: their eyes are dark
  r(g, P.cream3, 6, 35, 8, 5);
  r(g, P.cream2, 6, 35, 8, 2);
  r(g, P.dk3, 8, 37, 4, 2);
  r(g, P.cream3, 31, 36, 7, 4);
  r(g, P.cream2, 31, 36, 7, 1);
  r(g, P.dk3, 33, 37, 3, 2);
  // body: a boiler of patched plates
  r(g, P.cop3, 9, 14, 26, 21);
  r(g, P.cop2, 10, 14, 24, 9);
  r(g, P.cop, 11, 14, 13, 2);
  r(g, 'rgba(8,14,22,0.3)', 28, 15, 7, 20);
  r(g, 'rgba(255,255,255,0.1)', 10, 16, 2, 16);
  // patches, each from a different unit
  r(g, P.steel2, 12, 25, 8, 7);
  r(g, P.steel, 12, 25, 8, 1);
  r(g, P.olive2, 23, 27, 9, 6);
  r(g, P.olive, 23, 27, 9, 1);
  r(g, P.cream3, 21, 19, 6, 5);
  r(g, P.cream2, 21, 19, 6, 1);
  [
    [13, 26],
    [18, 30],
    [24, 28],
    [30, 31],
    [22, 20],
    [25, 22],
  ].forEach(([x, y]) => r(g, P.copHi, x, y, 1, 1));
  // furnace mouth: it glows
  r(g, P.dk3, 14, 33, 16, 2);
  for (let i = 0; i < 5; i++) r(g, f ? P.fireHi : P.fire, 15 + i * 3, 33, 2, 1);
  // left arm: a crane claw
  r(g, P.dk, 3, 16 + f, 8, 5);
  r(g, P.steel2, 1, 20 + f, 5, 10);
  r(g, P.steel, 1, 20 + f, 2, 10);
  r(g, P.dk3, 0, 30 + f, 2, 4);
  r(g, P.dk3, 5, 30 + f, 2, 4);
  // right arm: thin and cream, taken from a unit like you
  r(g, P.dk, 33, 17 - f, 8, 5);
  r(g, P.cream2, 38, 21 - f, 5, 9);
  r(g, P.cream, 38, 21 - f, 2, 9);
  r(g, P.cop, 38, 30 - f, 5, 3);
  // head: wide and low. One amber eye; the other is long dead
  r(g, P.dk2, 13, 6, 18, 9);
  r(g, P.dk, 14, 6, 16, 2);
  r(g, P.dk3, 15, 8, 14, 5);
  disc(g, P.amber2, 19.5, 10.5, 2.6);
  disc(g, f ? P.goldHi : P.amber, 19.5, 10.5, 1.5);
  r(g, P.red2, 24, 10, 4, 1);
  for (let i = 0; i < 5; i++) r(g, P.steel2, 16 + i * 3, 13, 2, 2);
  if (crowned) crown(g, 14, 0);
  else {
    // without the crown: bare wires where it sat
    r(g, P.cop2, 17, 5, 1, 1);
    r(g, P.cop2, 22, 4, 1, 2);
    r(g, P.cop2, 26, 5, 1, 1);
  }
}
function throne(g: Ctx) {
  // a seat welded from plates, on a low heap
  r(g, P.dk3, 0, 34, 34, 8);
  r(g, P.dk2, 3, 31, 28, 4);
  r(g, P.cop3, 6, 2, 22, 30);
  r(g, P.cop2, 7, 2, 20, 12);
  r(g, P.cop, 8, 2, 10, 2);
  r(g, 'rgba(8,14,22,0.3)', 23, 3, 5, 28);
  r(g, P.gold2, 6, 0, 4, 4);
  r(g, P.gold, 6, 0, 3, 2);
  r(g, P.gold2, 24, 0, 4, 4);
  r(g, P.gold, 24, 0, 3, 2);
  r(g, P.gold2, 15, 4, 4, 4);
  r(g, P.goldHi, 16, 5, 2, 2);
  // seat and arm rests
  r(g, P.red2, 9, 22, 16, 7);
  r(g, P.red, 9, 22, 16, 2);
  r(g, P.steel2, 3, 18, 6, 14);
  r(g, P.steel, 3, 18, 6, 2);
  r(g, P.steel2, 25, 18, 6, 14);
  r(g, P.steel, 25, 18, 6, 2);
  r(g, P.dk, 9, 29, 16, 4);
}
function lamp(g: Ctx) {
  r(g, P.cop2, 2, 0, 3, 2);
  r(g, P.cop, 1, 2, 5, 1);
  r(g, P.amber, 1, 3, 5, 4);
  r(g, P.goldHi, 2, 3, 3, 3);
  r(g, P.white, 3, 4, 1, 1);
  r(g, P.cop2, 2, 7, 3, 1);
}
function gate(g: Ctx, vertical: boolean) {
  // a steel roller shutter with a hazard strip and a red lock light, so it reads as a door and not as bars
  if (!vertical) {
    r(g, P.dk3, 0, 0, 16, 16);
    for (let y = 2; y < 12; y += 3) {
      r(g, P.steel, 0, y, 16, 2);
      r(g, P.steelHi, 0, y, 16, 1);
    }
    r(g, P.dk, 0, 0, 16, 2);
    r(g, P.steel2, 0, 1, 16, 1);
    for (let x = 0; x < 16; x += 4) {
      r(g, P.amber, x, 12, 2, 2);
      r(g, P.dk, x + 2, 12, 2, 2);
    }
    r(g, P.dk, 0, 14, 16, 2);
    r(g, P.dk, 6, 5, 4, 4);
    r(g, P.red, 7, 6, 2, 2);
  } else {
    r(g, P.dk3, 1, 0, 14, 16);
    r(g, P.steel, 2, 0, 12, 16);
    r(g, P.steelHi, 2, 0, 2, 16);
    r(g, P.steel2, 12, 0, 2, 16);
    for (let y = 3; y < 16; y += 4) r(g, P.steel2, 2, y, 12, 1);
    for (let y = 0; y < 16; y += 4) {
      r(g, P.amber, 7, y, 2, 2);
      r(g, P.dk, 7, y + 2, 2, 2);
    }
    r(g, P.dk, 6, 6, 4, 4);
    r(g, P.red, 7, 7, 2, 2);
  }
}

// ---------- slot symbols 14x14 ----------
const SYM: Record<string, Draw> = {
  gun(g: Ctx) {
    r(g, P.steel2, 1, 3, 11, 5);
    r(g, P.steel, 1, 3, 11, 3);
    r(g, P.steelHi, 1, 3, 11, 1);
    r(g, P.amber, 0, 4, 1, 2);
    r(g, P.cop3, 8, 7, 4, 6);
    r(g, P.cop, 8, 7, 3, 5);
    r(g, P.dk3, 5, 8, 3, 1);
    r(g, P.dk3, 5, 8, 1, 3);
  },
  coin(g: Ctx) {
    disc(g, P.gold2, 7, 7, 6.5);
    disc(g, P.gold, 7, 7, 5.3);
    r(g, P.goldHi, 4, 3, 3, 1);
    r(g, P.gold2, 6, 4, 2, 6);
    r(g, P.gold2, 5, 5, 4, 1);
    r(g, P.gold2, 5, 8, 4, 1);
  },
  heart(g: Ctx) {
    pat(
      g,
      [
        '.###...###.',
        '#####.#####',
        '###########',
        '###########',
        '.#########.',
        '..#######..',
        '...#####...',
        '....###....',
        '.....#.....',
      ],
      { '#': P.red },
      1,
      2,
    );
    r(g, P.redHi, 3, 3, 2, 1);
    r(g, P.white, 2, 4, 1, 1);
  },
  key(g: Ctx) {
    ring(g, P.gold, 7, 4, 3.6, 1.6);
    r(g, P.gold, 6, 7, 2, 7);
    r(g, P.gold2, 8, 10, 2, 1);
    r(g, P.gold2, 8, 12, 2, 1);
    r(g, P.goldHi, 5, 1, 2, 1);
  },
  ammo(g: Ctx) {
    r(g, P.cop, 2, 4, 3, 9);
    r(g, P.amber, 2, 1, 3, 3);
    r(g, P.cop, 6, 4, 3, 9);
    r(g, P.amber, 6, 1, 3, 3);
    r(g, P.cop, 10, 4, 3, 9);
    r(g, P.amber, 10, 1, 3, 3);
    r(g, P.copHi, 2, 4, 1, 9);
    r(g, P.copHi, 6, 4, 1, 9);
    r(g, P.copHi, 10, 4, 1, 9);
  },
  seven(g: Ctx) {
    pat(
      g,
      [
        '##########',
        '##########',
        '.......###',
        '......###.',
        '.....###..',
        '....###...',
        '...###....',
        '...###....',
        '...###....',
        '...###....',
      ],
      { '#': P.red },
      2,
      2,
    );
    r(g, P.redHi, 2, 2, 10, 1);
  },
  chest(g: Ctx) {
    r(g, P.purple2, 1, 6, 12, 7);
    r(g, P.purple, 1, 2, 12, 5);
    r(g, P.purpleHi, 2, 2, 10, 1);
    r(g, P.gold, 3, 2, 2, 11);
    r(g, P.gold, 9, 2, 2, 11);
    r(g, P.dk3, 6, 6, 2, 3);
    r(g, P.gold, 6, 6, 2, 1);
  },
  skull(g: Ctx) {
    pat(
      g,
      [
        '..######..',
        '.########.',
        '##########',
        '##..##..##',
        '##..##..##',
        '##########',
        '.###..###.',
        '..######..',
        '..#.##.#..',
        '..#.##.#..',
      ],
      { '#': P.cream },
      2,
      2,
    );
    r(g, P.pink, 5, 5, 2, 2);
    r(g, P.pink, 9, 5, 2, 2);
  },
};
export const SYMBOLS = ['coin', 'heart', 'key', 'ammo', 'chest', 'gun', 'seven', 'skull'];

// ---------- tiles ----------
export const T = { FLOOR: 0, FACE: 8, TOP: 12, AO: 28, RUG: 29, BOSSF: 30, HAZ: 31, COUNT: 32 };

function floorTile(g: Ctx, v: number, rng: Rng) {
  const base = '#2a3148',
    hi = '#333b55',
    lo = '#232a3e',
    seam = '#1b2032',
    lit = '#3d4664';
  r(g, base, 0, 0, 16, 16);
  // a few soft worn patches instead of random specks
  for (let i = 0; i < 3; i++) {
    const x = 2 + Math.floor(rng() * 10),
      y = 2 + Math.floor(rng() * 11);
    r(g, rng() < 0.5 ? hi : lo, x, y, 2 + Math.floor(rng() * 2), 1);
  }
  r(g, hi, 0, 0, 15, 1);
  r(g, hi, 0, 0, 1, 15);
  r(g, seam, 0, 15, 16, 1);
  r(g, seam, 15, 0, 1, 16);
  if (v === 2) {
    [
      [2, 2],
      [12, 2],
      [2, 12],
      [12, 12],
    ].forEach(([x, y]) => {
      r(g, lit, x, y, 1, 1);
      r(g, seam, x + 1, y + 1, 1, 1);
      r(g, lo, x + 1, y, 1, 1);
      r(g, lo, x, y + 1, 1, 1);
    });
  }
  if (v === 3) {
    // floor grate
    r(g, seam, 3, 3, 10, 10);
    r(g, '#11151f', 4, 4, 8, 8);
    for (let i = 0; i < 4; i++) {
      r(g, '#3a435e', 4, 4 + i * 2, 8, 1);
    }
    r(g, hi, 3, 13, 10, 1);
    r(g, hi, 13, 3, 1, 11);
  }
  if (v === 4) {
    let x = 3,
      y = 2;
    for (let i = 0; i < 11; i++) {
      r(g, seam, x, y, 1, 1);
      if (i % 3 === 1) r(g, hi, x + 1, y, 1, 1);
      if (rng() < 0.6) x++;
      y++;
    }
  }
  if (v === 5) {
    r(g, lo, 4, 4, 8, 8);
    r(g, seam, 4, 4, 8, 1);
    r(g, seam, 4, 4, 1, 8);
    r(g, hi, 4, 11, 8, 1);
    r(g, hi, 11, 4, 1, 8);
  }
  if (v === 6) {
    r(g, '#2c2a40', 5, 6, 6, 4);
    r(g, '#2c2a40', 4, 7, 8, 2);
    r(g, '#322c42', 6, 7, 3, 2);
  } // old stain
  if (v === 7) {
    r(g, seam, 7, 0, 1, 16);
    r(g, hi, 8, 0, 1, 15);
  }
}
function faceTile(g: Ctx, v: number) {
  // copper trim, two rows of staggered teal blocks, dark skirting
  r(g, P.green, 0, 0, 16, 16);
  r(g, P.copHi, 0, 0, 16, 1);
  r(g, P.cop, 0, 1, 16, 1);
  r(g, P.cop3, 0, 2, 16, 1);
  r(g, P.greenHi, 0, 3, 16, 1);
  r(g, P.green, 0, 4, 16, 4);
  r(g, P.green2, 0, 7, 16, 1);
  r(g, P.green3, 0, 8, 16, 1);
  r(g, P.green, 0, 9, 16, 1);
  r(g, P.green2, 0, 10, 16, 3);
  r(g, '#235f58', 0, 12, 16, 1);
  r(g, P.green3, 0, 13, 16, 2);
  r(g, '#0f2c2d', 0, 15, 16, 1);
  r(g, P.green3, 7, 3, 1, 5);
  r(g, P.greenHi, 8, 3, 1, 1);
  r(g, P.green3, 15, 3, 1, 5);
  r(g, P.greenHi, 0, 3, 1, 1);
  r(g, P.green3, 3, 9, 1, 4);
  r(g, P.green3, 11, 9, 1, 4);
  r(g, '#7ad9c0', 1, 4, 2, 1);
  r(g, '#7ad9c0', 9, 4, 2, 1);
  if (v === 1) {
    r(g, P.cop3, 0, 9, 16, 1);
    r(g, P.copHi, 0, 10, 16, 1);
    r(g, P.cop, 0, 11, 16, 1);
    r(g, P.cop2, 0, 12, 16, 1);
    r(g, P.cop3, 5, 10, 1, 3);
    r(g, P.steelHi, 6, 10, 2, 1);
    r(g, P.steel2, 6, 11, 2, 2);
  } // pipe with a clamp
  if (v === 2) {
    r(g, P.green3, 3, 4, 10, 8);
    r(g, P.out, 4, 5, 8, 6);
    for (let i = 0; i < 3; i++) r(g, P.green2, 4, 5 + i * 2, 8, 1);
    r(g, P.greenHi, 3, 12, 10, 1);
  } // vent
  if (v === 3) {
    r(g, '#1c4a47', 10, 8, 3, 5);
    r(g, '#1c4a47', 11, 5, 1, 3);
    r(g, '#235f58', 10, 13, 2, 1);
  } // grime drip
}
function topTile(g: Ctx, mask: number, rng: Rng) {
  r(g, '#1b2c34', 0, 0, 16, 16);
  for (let i = 0; i < 8; i++)
    r(g, rng() < 0.5 ? '#21353e' : '#17262d', Math.floor(rng() * 16), Math.floor(rng() * 16), 2, 1);
  const rim = '#3d9a86',
    rim2 = '#255a58';
  if (mask & 1) {
    r(g, rim, 0, 0, 16, 1);
    r(g, rim2, 0, 1, 16, 1);
  }
  if (mask & 4) {
    r(g, rim2, 0, 14, 16, 1);
    r(g, rim, 0, 15, 16, 1);
  }
  if (mask & 8) {
    r(g, rim, 0, 0, 1, 16);
    r(g, rim2, 1, 0, 1, 16);
  }
  if (mask & 2) {
    r(g, rim2, 14, 0, 1, 16);
    r(g, rim, 15, 0, 1, 16);
  }
}

function buildTiles(scene: Phaser.Scene) {
  const n = T.COUNT,
    tex = scene.textures.createCanvas('tiles', n * 18, 18)!,
    ctx = tex.context;
  const rng = mulberry32(1337);
  for (let i = 0; i < n; i++) {
    const c = mk(16, 16),
      g = c.getContext('2d')!;
    if (i < 8) floorTile(g, i, rng);
    else if (i < 12) faceTile(g, i - 8);
    else if (i < 28) topTile(g, i - 12, rng);
    else if (i === T.AO) {
      for (let y = 0; y < 9; y++) {
        g.fillStyle = `rgba(5,7,14,${0.5 * (1 - y / 9)})`;
        g.fillRect(0, y, 16, 1);
      }
    } else if (i === T.RUG) {
      // shop carpet: calm weave with a faint diamond
      r(g, '#5a2f3c', 0, 0, 16, 16);
      for (let y = 0; y < 16; y += 2) r(g, '#62333f', 0, y, 16, 1);
      [
        [7, 3],
        [6, 4],
        [9, 4],
        [5, 5],
        [10, 5],
        [4, 6],
        [11, 6],
        [4, 9],
        [11, 9],
        [5, 10],
        [10, 10],
        [6, 11],
        [9, 11],
        [7, 12],
      ].forEach(([x, y]) => r(g, '#74404a', x, y, x === 7 ? 2 : 1, 1));
      r(g, '#74404a', 3, 7, 1, 2);
      r(g, '#74404a', 12, 7, 1, 2);
    } else if (i === T.BOSSF) {
      r(g, '#2b2a3f', 0, 0, 16, 16);
      r(g, '#33324a', 0, 0, 15, 1);
      r(g, '#33324a', 0, 0, 1, 15);
      r(g, '#1e1d2e', 0, 15, 16, 1);
      r(g, '#1e1d2e', 15, 0, 1, 16);
      r(g, '#312c44', 7, 7, 2, 2);
    } else if (i === T.HAZ) {
      floorTile(g, 0, rng);
      for (let k = -16; k < 16; k += 6) {
        g.fillStyle = '#a8862e';
        for (let y = 4; y < 12; y++) g.fillRect(k + y, y, 3, 1);
      }
      r(g, '#1a1f30', 0, 3, 16, 1);
      r(g, '#1a1f30', 0, 12, 16, 1);
    }
    // extrude 1px so tiles never show seams
    const x = 1 + i * 18;
    ctx.drawImage(c, x, 1);
    ctx.drawImage(c, 0, 0, 1, 16, x - 1, 1, 1, 16);
    ctx.drawImage(c, 15, 0, 1, 16, x + 16, 1, 1, 16);
    ctx.drawImage(c, 0, 0, 16, 1, x, 0, 16, 1);
    ctx.drawImage(c, 0, 15, 16, 1, x, 17, 16, 1);
    tex.add('t' + i, 0, x, 1, 16, 16);
  }
  tex.refresh();
}

function buildSoft(scene: Phaser.Scene) {
  // soft round glow
  let tex = scene.textures.createCanvas('glow', 64, 64)!,
    g = tex.context;
  let grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grd.addColorStop(0.6, 'rgba(255,255,255,0.14)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  tex.refresh();
  // vignette
  tex = scene.textures.createCanvas('vignette', VIEW_W / 2, VIEW_H / 2)!;
  g = tex.context;
  const w = VIEW_W / 2,
    h = VIEW_H / 2;
  grd = g.createRadialGradient(w / 2, h / 2, h * 0.45, w / 2, h / 2, w * 0.72);
  grd.addColorStop(0, 'rgba(4,6,12,0)');
  grd.addColorStop(1, 'rgba(4,6,12,0.78)');
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
  tex.refresh();
  // red edge flash for damage
  tex = scene.textures.createCanvas('hurt', VIEW_W / 2, VIEW_H / 2)!;
  g = tex.context;
  grd = g.createRadialGradient(w / 2, h / 2, h * 0.5, w / 2, h / 2, w * 0.7);
  grd.addColorStop(0, 'rgba(255,40,90,0)');
  grd.addColorStop(1, 'rgba(255,40,90,0.75)');
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
  tex.refresh();
}

function bulletArt(s: Sheet) {
  const core = (g: Ctx, c1: string, c2: string, rad: number) => {
    disc(g, c1, rad + 0.5, rad + 0.5, rad + 0.5);
    disc(g, c2, rad + 0.5, rad + 0.5, rad - 0.6);
    disc(g, P.white, rad + 0.5, rad + 0.5, rad - 1.7);
  };
  s.add('b_bolt', 6, 6, (g) => core(g, P.amber2, P.amber, 2.5), null);
  s.add(
    'b_rivet',
    6,
    3,
    (g) => {
      r(g, P.amber2, 0, 0, 6, 3);
      r(g, P.amber, 1, 0, 5, 3);
      r(g, P.white, 3, 1, 3, 1);
    },
    null,
  );
  s.add(
    'b_pellet',
    4,
    4,
    (g) => {
      disc(g, P.amber2, 2, 2, 2);
      r(g, P.white, 1, 1, 2, 2);
    },
    null,
  );
  s.add(
    'b_needle',
    14,
    3,
    (g) => {
      r(g, P.cyan2, 0, 0, 14, 3);
      r(g, P.cyan, 2, 0, 12, 3);
      r(g, P.white, 4, 1, 10, 1);
    },
    null,
  );
  s.add(
    'b_bomb',
    8,
    8,
    (g) => {
      disc(g, P.olive2, 4, 4, 4);
      disc(g, P.olive, 4, 4, 3);
      r(g, P.amber, 3, 3, 2, 2);
      r(g, P.white, 2, 2, 1, 1);
    },
    P.out,
  );
  s.add(
    'b_disc',
    9,
    9,
    (g) => {
      disc(g, P.steelHi, 4.5, 4.5, 4.5);
      disc(g, P.steel2, 4.5, 4.5, 2.6);
      disc(g, P.white, 4.5, 4.5, 1);
      [
        [4, 0],
        [8, 4],
        [4, 8],
        [0, 4],
      ].forEach(([x, y]) => r(g, P.white, x, y, 1, 1));
    },
    null,
  );
  s.add('b_frost', 6, 6, (g) => core(g, P.ice3, P.ice2, 2.5), null);
  s.add(
    'b_flame',
    8,
    8,
    (g) => {
      disc(g, P.fire2, 4, 4, 4);
      disc(g, P.fire, 4, 4, 3);
      disc(g, P.fireHi, 4, 4, 1.8);
    },
    null,
  );
  s.add(
    'b_arc',
    7,
    5,
    (g) => {
      r(g, P.purpleHi, 0, 1, 7, 3);
      r(g, P.cyan, 1, 0, 5, 5);
      r(g, P.white, 2, 1, 4, 3);
    },
    null,
  );
  s.add(
    'b_missile',
    7,
    5,
    (g) => {
      r(g, P.gold2, 0, 1, 5, 3);
      r(g, P.gold, 1, 1, 5, 3);
      r(g, P.red, 5, 1, 2, 3);
      r(g, P.fireHi, 0, 2, 1, 1);
    },
    P.out,
  );
  s.add(
    'b_sun',
    14,
    5,
    (g) => {
      r(g, P.gold, 0, 0, 14, 5);
      r(g, P.goldHi, 1, 1, 13, 3);
      r(g, P.white, 3, 2, 11, 1);
    },
    null,
  );
  s.add('b_seven', 7, 7, (g) => core(g, P.gold2, P.gold, 3), null);
  s.add(
    'b_shard',
    5,
    5,
    (g) => {
      r(g, P.steelHi, 2, 0, 1, 5);
      r(g, P.steelHi, 0, 2, 5, 1);
      r(g, P.white, 2, 2, 1, 1);
    },
    null,
  );
  s.add(
    'b_duck',
    9,
    8,
    (g) => {
      disc(g, P.gold, 4, 5, 3.4);
      disc(g, P.gold, 6.5, 2.5, 2.4);
      r(g, P.goldHi, 2, 3, 3, 1);
      r(g, P.dk3, 7, 2, 1, 1);
      r(g, P.fire, 8, 3, 1, 1);
      r(g, P.gold2, 1, 7, 6, 1);
    },
    P.out,
  );
  s.add(
    'b_toast',
    7,
    7,
    (g) => {
      r(g, P.wood, 0, 0, 7, 7);
      r(g, P.goldHi, 1, 1, 5, 5);
      r(g, P.woodHi, 2, 2, 3, 3);
    },
    P.out,
  );
  s.add(
    'b_toastb',
    7,
    7,
    (g) => {
      r(g, P.wood3, 0, 0, 7, 7);
      r(g, P.dk, 1, 1, 5, 5);
      r(g, P.fire, 2, 2, 1, 1);
      r(g, P.fire2, 4, 4, 1, 1);
    },
    P.out,
  );
  s.add(
    'b_wrench',
    11,
    11,
    (g) => {
      for (let i = 2; i < 9; i++) r(g, P.steel, i, i, 2, 1);
      r(g, P.steelHi, 0, 0, 3, 1);
      r(g, P.steelHi, 0, 0, 1, 3);
      r(g, P.steel, 0, 2, 3, 1);
      r(g, P.steel, 2, 0, 1, 3);
      r(g, P.steelHi, 8, 10, 3, 1);
      r(g, P.steelHi, 10, 8, 1, 3);
      r(g, P.steel, 8, 8, 2, 2);
    },
    P.out,
  );
  s.add(
    'b_bubble',
    11,
    11,
    (g) => {
      ring(g, P.ice, 5.5, 5.5, 5.5, 4.3);
      g.fillStyle = 'rgba(160,232,255,0.22)';
      g.beginPath();
      g.arc(5.5, 5.5, 4.4, 0, 7);
      g.fill();
      r(g, P.white, 3, 2, 2, 1);
      r(g, P.white, 2, 3, 1, 2);
    },
    null,
  );
  s.add(
    'b_kernel',
    5,
    5,
    (g) => {
      disc(g, P.gold2, 2.5, 2.5, 2.5);
      disc(g, P.gold, 2.3, 2.2, 1.6);
      r(g, P.goldHi, 1, 1, 1, 1);
    },
    null,
  );
  s.add(
    'b_popcorn',
    7,
    7,
    (g) => {
      disc(g, P.white, 2.5, 2.5, 2.2);
      disc(g, P.white, 4.6, 3, 2.2);
      disc(g, P.cream, 3.4, 4.8, 2);
      r(g, P.gold, 3, 3, 1, 1);
    },
    null,
  );
  s.add(
    'b_steam',
    8,
    8,
    (g) => {
      disc(g, P.steelHi, 4, 4, 4);
      disc(g, P.white, 4, 4, 3);
    },
    null,
  );
  s.add(
    'b_coin',
    7,
    7,
    (g) => {
      ring(g, P.cop, 3.5, 3.5, 3.5, 1.4);
      r(g, P.copHi, 2, 1, 2, 1);
      r(g, P.copHi, 1, 2, 1, 2);
    },
    null,
  );
  s.add(
    'b_disco',
    6,
    6,
    (g) => {
      disc(g, P.white, 3, 3, 3);
      r(g, P.steelHi, 1, 3, 4, 1);
      r(g, P.steelHi, 3, 1, 1, 4);
    },
    null,
  );
  s.add(
    'b_shrink',
    10,
    5,
    (g) => {
      ring(g, '#8cf08a', 2.5, 2.5, 2.5, 1.4);
      ring(g, '#c8ffc0', 6.5, 2.5, 2, 1);
      r(g, P.white, 8, 2, 2, 1);
    },
    null,
  );
  s.add(
    'b_orb',
    9,
    9,
    (g) => {
      disc(g, P.cyan2, 4.5, 4.5, 4.5);
      disc(g, P.cyan, 4.5, 4.5, 3.4);
      disc(g, P.white, 4, 4, 1.6);
    },
    null,
  );
  s.add(
    'b_hole',
    15,
    15,
    (g) => {
      disc(g, P.purple2, 7.5, 7.5, 7.5);
      disc(g, '#1a0f2e', 7.5, 7.5, 6);
      disc(g, P.out, 7.5, 7.5, 4.2);
      r(g, P.purpleHi, 2, 5, 2, 1);
      r(g, P.purpleHi, 11, 9, 2, 1);
      r(g, P.purple, 6, 1, 3, 1);
      r(g, P.purple, 6, 13, 3, 1);
      r(g, P.white, 10, 3, 1, 1);
      r(g, P.white, 4, 11, 1, 1);
    },
    null,
  );
  s.add(
    'e_bullet',
    9,
    9,
    (g) => {
      disc(g, '#6a1038', 4.5, 4.5, 4.5);
      disc(g, P.pink, 4.5, 4.5, 3.6);
      disc(g, P.pinkHi, 4.5, 4.5, 2.3);
      disc(g, P.white, 4.5, 4.5, 1.3);
    },
    null,
  );
  s.add(
    'e_big',
    13,
    13,
    (g) => {
      disc(g, '#6a1038', 6.5, 6.5, 6.5);
      disc(g, P.pink2, 6.5, 6.5, 5.6);
      disc(g, P.pink, 6.5, 6.5, 4.6);
      disc(g, P.pinkHi, 6.5, 6.5, 3);
      disc(g, P.white, 6.5, 6.5, 1.7);
    },
    null,
  );
}

export function buildArt(scene: Phaser.Scene) {
  buildTiles(scene);
  buildSoft(scene);
  const s = new Sheet(scene, 'atlas', 512);

  // player: idle (2), blink, walk (4), roll (4)
  const botFrame = (name: string, legs: keyof typeof BOT.legs, bob: number, face?: string) =>
    s.add(name, BOT.w, BOT.h, (g) => {
      const body = face ? BOT.body.map((row, i) => BOT.faces[face][i] || row) : BOT.body;
      pm(g, BOT.legs[legs], 0, BOT.h - BOT.legs[legs].length);
      pm(g, body, 0, bob);
    });
  botFrame('bot_i0', 'stand', 0);
  botFrame('bot_i1', 'squat', 1);
  botFrame('bot_blink', 'stand', 0, 'blink');
  botFrame('bot_look', 'stand', 0, 'look');
  botFrame('bot0', 'squat', 1);
  botFrame('bot1', 'stepA', 0);
  botFrame('bot2', 'squat', 1);
  botFrame('bot3', 'stepB', 0);
  // the wince and the happy eyes also work while walking
  for (const face of ['hurt', 'happy']) {
    botFrame('bot_' + face, 'stand', 0, face);
    botFrame('bot0_' + face, 'squat', 1, face);
    botFrame('bot1_' + face, 'stepA', 0, face);
    botFrame('bot2_' + face, 'squat', 1, face);
    botFrame('bot3_' + face, 'stepB', 0, face);
  }
  // the scrapped units of the Scrapyard are the same model as you, only dull: slumped with dark eyes,
  // then with their eyes lit, then on their feet with both arms in the air
  const DULL: Remap = { w: 'C', c: 'C', C: 'e', e: 'E', y: 's', o: 'O', p: 'O', a: 'D', A: 'D' };
  const AWAKE: Remap = { ...DULL, a: 'a', A: 'A', y: 'y' };
  // no two are quite alike: `kind` a is whole, b has lost its antenna, c has one dead eye
  const huskFrame = (name: string, lit: boolean, up: boolean, kind: string) =>
    s.add(name, 17, 17, (g) => {
      const legs = BOT.legs[up ? 'stand' : 'squat'],
        re = lit ? AWAKE : DULL;
      // standing, the arms leave the sides of the body and go up in a V, hands above the head
      let body = up ? BOT.body.map((row, y) => (y >= 11 && y <= 13 ? row.replace(/[Ds]/g, '.') : row)) : BOT.body;
      if (kind === 'b') body = body.map((row, y) => (y < 2 ? '.............' : row));
      if (kind === 'c') body = body.map((row, y) => (y === 6 || y === 7 ? row.replace(/a[aA]/, 'KK') : row));
      pm(g, legs, 2, BOT.h - legs.length, re);
      pm(g, body, 2, up ? 0 : 2, re);
      if (!up) return;
      for (const side of [0, 1]) {
        const at = (x: number) => (side ? 16 - x : x);
        [
          [3, 11],
          [2, 10],
          [1, 9],
          [1, 8],
          [0, 7],
          [0, 6],
        ].forEach(([x, y]) => r(g, P.dk, at(x), y, 1, 1));
        r(g, P.steel, at(0), 4, 1, 2);
      }
    });
  for (const kind of 'abc') {
    huskFrame('husk0' + kind, false, false, kind);
    huskFrame('husk1' + kind, true, false, kind);
    huskFrame('husk2' + kind, true, true, kind);
  }
  let mark = ROLL_MARK;
  for (let f = 0; f < 4; f++) {
    const m = mark;
    s.add('roll' + f, 12, 12, (g) => {
      pm(g, ROLL_SHELL);
      pm(g, m);
    });
    mark = rot90(mark);
  }
  for (const id in ENEMY_ART) {
    s.map(id + '0', ENEMY_ART[id][0]);
    s.map(id + '1', ENEMY_ART[id][1]);
  }
  s.add('boss0', 44, 44, (g) => boss(g, 0), P.out, true);
  s.add('boss1', 44, 44, (g) => boss(g, 1), P.out, true);
  s.add('cruc0', 44, 44, (g) => crucible(g, 0), P.out, true);
  s.add('cruc1', 44, 44, (g) => crucible(g, 1), P.out, true);
  s.add('ward0', 44, 44, (g) => warden(g, 0), P.out, true);
  s.add('ward1', 44, 44, (g) => warden(g, 1), P.out, true);
  s.add('shred0', 46, 44, (g) => shredder(g, 0), P.out, true);
  s.add('shred1', 46, 44, (g) => shredder(g, 1), P.out, true);
  s.add('weld0', 44, 45, (g) => welder(g, 0), P.out, true);
  s.add('weld1', 44, 45, (g) => welder(g, 1), P.out, true);
  s.add('mag0', 44, 45, (g) => magnetBoss(g, 0), P.out, true);
  s.add('mag1', 44, 45, (g) => magnetBoss(g, 1), P.out, true);
  s.add('stamp0', 44, 45, (g) => stamper(g, 0), P.out, true);
  s.add('stamp1', 44, 45, (g) => stamper(g, 1), P.out, true);

  for (const id of Object.keys(GUNS)) s.map('gun_' + id, GUN_ART[id]);
  for (const id of Object.keys(ITEMS)) {
    if (ITEM_ART[id]) s.add('it_' + id, 11, 11, ITEM_ART[id], P.out, true);
    else s.map('it_' + id, ITEM_MAPS[id]);
  }

  bulletArt(s);

  const EMPTY: Remap = { r: '5', R: '5', Q: '5', q: '9', w: '9' };
  s.map('h_full', HEART);
  s.map('h_empty', HEART, EMPTY);
  s.add('h_half', 13, 11, (g) => {
    pm(
      g,
      HEART.map((row) => row.slice(0, 7)),
    );
    pm(
      g,
      HEART.map((row) => '.......' + row.slice(7)),
      0,
      0,
      EMPTY,
    );
  });
  s.map('key', KEY);
  s.map('lock', LOCK);
  for (const id in MISC_ART) s.map(id, MISC_ART[id]);
  for (const id in NPC_ART) s.map('npc_' + id, NPC_ART[id]);
  s.map('keeper0', KEEPER[0]);
  s.map('keeper1', KEEPER[1]);
  // Scrap Storm: a dark cloud (the HUD draws it along the top), and the pressed cube of junk that ends it
  s.add(
    'stormcloud',
    72,
    24,
    (g) => {
      const lumps = [
        [9, 9, 8],
        [21, 11, 11],
        [35, 9, 10],
        [48, 12, 11],
        [61, 9, 9],
      ];
      for (const [x, y, k] of lumps) disc(g, '#1a2030', x, y, k);
      for (const [x, y, k] of lumps) disc(g, '#2b3245', x, y - 3, k - 2.5);
      for (const [x, y, k] of lumps) disc(g, '#3f4963', x - 1, y - 6, k - 6);
    },
    null,
  );
  s.add(
    'junkcube',
    30,
    28,
    (g) => {
      r(g, P.dk, 1, 1, 28, 26);
      const bits: [string, number, number, number, number][] = [
        [P.steel, 2, 2, 9, 7],
        [P.amber, 12, 2, 7, 5],
        [P.steel2, 20, 2, 8, 9],
        [P.pink2, 2, 10, 6, 6],
        [P.steel, 9, 8, 10, 8],
        [P.gold, 20, 12, 8, 5],
        [P.steel2, 2, 17, 11, 9],
        [P.amber2, 14, 17, 6, 9],
        [P.steel, 21, 18, 7, 8],
      ];
      for (const [c, x, y, w, h] of bits) {
        r(g, c, x, y, w, h);
        r(g, 'rgba(255,255,255,0.35)', x, y, w, 1);
        r(g, 'rgba(0,0,0,0.35)', x, y + h - 1, w, 1);
      }
      disc(g, P.dk, 14, 12, 2.4);
      r(g, P.dk, 23, 5, 2, 3);
      r(g, P.dk, 5, 20, 5, 1);
      r(g, P.dk, 5, 22, 5, 1);
    },
    P.out,
    true,
  );
  s.map('scrap0', SCRAP_BITS[0]);
  s.map('scrap1', SCRAP_BITS[1]);
  s.map('scrap_ic', SCRAP_IC);
  s.map('ammo', AMMO);
  s.map('emp', EMP);
  const CHEST_PAL: Record<string, Record<string, string>> = {
    common: { 1: 'H', 2: 'W', 3: 'X', 4: 'Z', a: 'p', b: 'o', c: 'O', L: 'Y', M: 'y' },
    rare: { 1: 'h', 2: 'S', 3: 's', 4: 'U', a: 'I', b: '6', c: 'B', L: 'B', M: 'I' },
    epic: { 1: 'l', 2: 'v', 3: 'V', 4: 'P', a: 'j', b: 'g', c: 'G', L: 'v', M: 'n' },
    legendary: { 1: 'j', 2: 'g', 3: 'G', 4: 'J', a: 'w', b: 'a', c: 'A', L: 'y', M: 'w' },
  };
  for (const rar of RARITY_ORDER) {
    s.map('chest_' + rar + '_c', chestRows(rar, false), CHEST_PAL[rar]);
    s.map('chest_' + rar + '_o', chestRows(rar, true), CHEST_PAL[rar]);
  }
  s.map('crate', CRATE);
  s.map('barrel', BARREL);
  s.map('crack', CRACK);
  HAIR.forEach((rows, i) => s.map('hair' + i, rows));
  // Junk Mech: a walking pile of scrap with rocket pods on its shoulders. You can see yourself in the cockpit.
  for (const f of [0, 1])
    s.add(
      'mech' + f,
      36,
      35,
      (g) => {
        // legs: one foot up at a time
        for (const [x, up] of [
          [8, f ? 2 : 0],
          [22, f ? 0 : 2],
        ]) {
          r(g, '#5a6680', x + 1, 22, 4, 8 - up);
          r(g, '#8492ab', x + 1, 22, 1, 8 - up);
          r(g, '#333b52', x - 1, 30 - up, 8, 4);
          r(g, '#5a6680', x - 1, 30 - up, 8, 1);
          r(g, '#ffd76a', x + 1, 25 - up, 4, 1);
        }
        // rocket pods
        for (const x of [0, 28]) {
          r(g, '#5a6680', x, 5, 8, 10);
          r(g, '#8492ab', x, 5, 8, 2);
          r(g, '#333b52', x, 13, 8, 2);
          for (const [ox, oy] of [
            [1, 8],
            [5, 8],
            [1, 11],
            [5, 11],
          ]) {
            r(g, '#1f2536', x + ox - 1, oy - 1, 3, 3);
            r(g, '#d4503f', x + ox, oy, 1, 1);
          }
        }
        // body
        r(g, '#d4824a', 7, 5, 22, 19);
        r(g, '#f5b680', 7, 5, 22, 2);
        r(g, '#9c5429', 7, 21, 22, 3);
        r(g, '#9c5429', 27, 7, 2, 14);
        for (let i = 0; i < 6; i++) r(g, i % 2 ? '#141926' : '#ffd76a', 9 + i * 3, 21, 3, 2);
        // cockpit, with the robot in it
        r(g, '#333b52', 10, 7, 17, 13);
        r(g, '#1f4a66', 11, 8, 15, 11);
        r(g, '#f4ead2', 14, 10, 10, 9);
        r(g, '#ffffff', 14, 10, 10, 1);
        r(g, '#141926', 16, 12, 8, 4);
        r(g, '#7ef4ff', 18, 13, 2, 2);
        r(g, '#7ef4ff', 21, 13, 2, 2);
        r(g, '#ffd76a', 18, 8, 1, 2);
        r(g, 'rgba(255,255,255,0.28)', 11, 8, 2, 11);
        // bits it was built from
        r(g, '#8492ab', 8, 8, 1, 1);
        r(g, '#8492ab', 8, 18, 1, 1);
        r(g, '#8c5cc4', 7, 12, 3, 4);
        r(g, '#3d9a86', 13, 2, 9, 3);
        r(g, '#5cc4aa', 13, 2, 9, 1);
      },
      P.out,
      true,
    );
  s.add('pedestal', 16, 10, pedestal, P.out, true);
  s.add('slot0', 24, 32, (g) => slotMachine(g, 0), P.out, true);
  s.add('slot1', 24, 32, (g) => slotMachine(g, 1), P.out, true);
  s.add('claw_cab', 124, 72, clawCabinet, P.out, false);
  s.add('claw_glass', 124, 72, clawGlass, null);
  s.add('tester0', 46, 36, (g) => tester(g, false), P.out, true);
  s.add('tester1', 46, 36, (g) => tester(g, true), P.out, true);
  s.add('target0', 16, 19, (g) => target(g, false), P.out, true);
  s.add('target1', 16, 19, (g) => target(g, true), P.out, true);
  s.add('game_box', 20, 22, gameBox, P.out, true);
  s.add('liftd_off', 48, 46, (g) => lift(g, false, 0, true), P.out, true);
  s.add('liftd_on', 48, 46, (g) => lift(g, true, 0, true), P.out, true);
  s.add('liftd_on2', 48, 46, (g) => lift(g, true, 1, true), P.out, true);
  s.add('copy0', 44, 44, (g) => copier(g, 0), P.out, true);
  s.add('copy1', 44, 44, (g) => copier(g, 1), P.out, true);
  s.add('clock0', 44, 44, (g) => timekeeper(g, 0), P.out, true);
  s.add('clock1', 44, 44, (g) => timekeeper(g, 1), P.out, true);
  s.add('king0', 44, 46, (g) => king(g, 0, true), P.out, true);
  s.add('king1', 44, 46, (g) => king(g, 1, true), P.out, true);
  s.add('kingb0', 44, 46, (g) => king(g, 0, false), P.out, true);
  s.add('kingb1', 44, 46, (g) => king(g, 1, false), P.out, true);
  s.add('crown', 16, 7, (g) => crown(g, 0, 0), P.out);
  s.add('throne', 34, 42, (g) => throne(g), P.out, true);
  s.add('lift_off', 48, 46, (g) => lift(g, false, 0), P.out, true);
  s.add('lift_on', 48, 46, (g) => lift(g, true, 0), P.out, true);
  s.add('lift_on2', 48, 46, (g) => lift(g, true, 1), P.out, true);
  s.add('lamp', 7, 8, lamp);
  s.add('gate_h', 16, 16, (g) => gate(g, false), null);
  s.add('gate_v', 16, 16, (g) => gate(g, true), null);
  for (const k of SYMBOLS) s.add('sym_' + k, 14, 14, SYM[k], P.out, true);

  // effects (no outline)
  s.add('px', 2, 2, (g) => r(g, P.white, 0, 0, 2, 2), null);
  s.add('px1', 1, 1, (g) => r(g, P.white, 0, 0, 1, 1), null);
  s.add(
    'smoke',
    8,
    8,
    (g) => {
      disc(g, P.white, 4, 4, 4);
    },
    null,
  );
  s.add(
    'shell',
    3,
    2,
    (g) => {
      r(g, P.amber2, 0, 0, 3, 2);
      r(g, P.amber, 0, 0, 2, 1);
    },
    null,
  );
  s.add(
    'chip',
    2,
    2,
    (g) => {
      r(g, P.white, 0, 0, 2, 2);
    },
    null,
  );
  s.add(
    'bit',
    2,
    2,
    (g) => {
      r(g, P.white, 0, 0, 2, 1);
      r(g, '#b0b0b0', 0, 1, 2, 1);
    },
    null,
  );
  s.add(
    'shadow',
    14,
    6,
    (g) => {
      g.fillStyle = 'rgba(0,0,0,0.38)';
      g.beginPath();
      g.ellipse(7, 3, 7, 3, 0, 0, 7);
      g.fill();
    },
    null,
  );
  s.add(
    'flash',
    11,
    9,
    (g) => {
      r(g, P.white, 0, 3, 7, 3);
      r(g, P.white, 2, 2, 4, 5);
      r(g, P.white, 7, 4, 4, 1);
      r(g, P.white, 3, 0, 2, 9);
    },
    null,
  );
  s.add(
    'ringfx',
    31,
    31,
    (g) => {
      ring(g, P.white, 15.5, 15.5, 15.5, 13.6);
    },
    null,
  );
  s.add('cross', 13, 13, (g) => {
    r(g, P.white, 6, 0, 1, 4);
    r(g, P.white, 6, 9, 1, 4);
    r(g, P.white, 0, 6, 4, 1);
    r(g, P.white, 9, 6, 4, 1);
    r(g, P.amber, 6, 6, 1, 1);
  });
  s.add(
    'core',
    5,
    5,
    (g) => {
      disc(g, P.pink, 2.5, 2.5, 2.5);
      disc(g, P.white, 2.5, 2.5, 1.5);
    },
    P.out,
  );
  s.add(
    'note',
    5,
    7,
    (g) => {
      r(g, P.white, 3, 0, 1, 5);
      r(g, P.white, 4, 0, 1, 2);
      r(g, P.white, 1, 4, 3, 3);
      r(g, P.white, 0, 5, 1, 1);
    },
    null,
  );
  s.add(
    'scorch',
    12,
    6,
    (g) => {
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.ellipse(6, 3, 6, 3, 0, 0, 7);
      g.fill();
      g.clearRect(1, 0, 1, 1);
      g.clearRect(10, 5, 1, 1);
      g.clearRect(4, 5, 1, 1);
    },
    null,
  );
  s.add(
    'bolt_ic',
    5,
    8,
    (g) => {
      r(g, P.amber, 2, 0, 3, 3);
      r(g, P.amber, 1, 3, 3, 2);
      r(g, P.amber, 0, 5, 3, 3);
    },
    P.out,
  );
  s.done();
  if (s.y + s.rowH > s.size) console.warn('sprite sheet is full', s.y + s.rowH);
  if (window.__debug) window.__atlasUsed = s.y + s.rowH;
}

// The mouse pointer is a real system cursor, so it never lags behind the mouse.
export function cursorCss(color = '#ffffff') {
  const c = mk(32, 32),
    g = c.getContext('2d')!;
  const bar = (x: number, y: number, w: number, h: number) => {
    g.fillStyle = '#0b0e16';
    g.fillRect(x - 1, y - 1, w + 2, h + 2);
  };
  const fill = (x: number, y: number, w: number, h: number) => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  const parts: [number, number, number, number][] = [
    [15, 3, 2, 9],
    [15, 20, 2, 9],
    [3, 15, 9, 2],
    [20, 15, 9, 2],
  ];
  parts.forEach((p) => bar(...p));
  bar(15, 15, 2, 2);
  parts.forEach((p) => fill(...p));
  g.fillStyle = '#ffd76a';
  g.fillRect(15, 15, 2, 2);
  return 'url(' + c.toDataURL() + ') 16 16, crosshair';
}

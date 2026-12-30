import Phaser from 'phaser';
import { SMALL_FONT, SMALL_ROWS } from './smallfont.js';
// Crisp pixel text and pixel panels for the HUD.
// Words use Galmuri11 Bold (see smallfont.ts) as hard 1-bit pixels, one font pixel to one grid pixel, so
// nothing is ever blurred. The chunky logos use Tiny5 (SIL Open Font License). Big numbers are hand-drawn.
const INK_DARK = '#0b0e16';
const TINY_CHARS = ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~';

export type FontName = 'small' | 'tiny' | 'big';
export type TextAlign = 'left' | 'center' | 'right';

/** Options for ptext() and the PText constructor. */
export interface PTextOptions {
  /** size: 2 for normal words on screen (default), 1 in the world (its camera doubles it), 4 for headlines */
  px?: number;
  font?: FontName;
  /** dark one-pixel outline around the letters (default true) */
  outline?: boolean;
  align?: TextAlign;
  /** wrap width in screen pixels; 0 means no wrapping */
  wrap?: number;
  /** extra space between lines, in steps of two pixels (default 2) */
  gap?: number;
  /** one CSS colour per font row, painted over the letters */
  ramp?: (string | null)[] | null;
  color?: string | number;
}

/** Options for panel(). Colours are 0xRRGGBB numbers. */
export interface PanelOptions {
  /** size of one UI pixel (default 2) */
  u?: number;
  fill?: number;
  alpha?: number;
  border?: number | null;
  borderAlpha?: number;
  hi?: number;
  hiAlpha?: number;
  shade?: number;
}

/** Where one character sits in a font strip. */
interface Glyph {
  x: number;
  w: number;
  adv: number;
}

/** One character on its way into a font strip: its bitmap rows, width and advance. */
interface GlyphSource {
  ch: string;
  rows: string[];
  w: number;
  adv: number;
}

interface PixelFont {
  cv: HTMLCanvasElement;
  map: Record<string, Glyph>;
  rows: number;
  /** font pixels per unit of `px`: the small font is twice as fine as the others */
  fine: number;
}

// extra symbols for the small font (9 rows, baseline under row 6)
const TINY_EXTRA: Record<string, string[]> = {
  '·': ['', '', '', '', '#', '', '', '', ''],
  '…': ['', '', '', '', '', '', '#.#.#', '', ''],
  '∞': ['', '', '', '.##.##.', '#..#..#', '#..#..#', '.##.##.', '', ''],
  '●': ['', '', '', '.##.', '####', '####', '.##.', '', ''],
  '○': ['', '', '', '.##.', '#..#', '#..#', '.##.', '', ''],
  '✓': ['', '', '', '....#', '...#.', '#.#..', '.#...', '', ''],
  '→': ['', '', '', '..#.', '####', '..#.', '', '', ''],
  '×': ['', '', '', '', '#.#', '.#.', '#.#', '', ''],
  '♥': ['', '', '', '#.#', '###', '###', '.#.', '', ''],
};

// bold digits, 8 rows
const BIG: Record<string, string[]> = {
  0: ['.####.', '##..##', '##..##', '##..##', '##..##', '##..##', '##..##', '.####.'],
  1: ['..##..', '.###..', '..##..', '..##..', '..##..', '..##..', '..##..', '.####.'],
  2: ['.####.', '##..##', '....##', '...##.', '..##..', '.##...', '##....', '######'],
  3: ['.####.', '##..##', '....##', '..###.', '....##', '....##', '##..##', '.####.'],
  4: ['...###', '..####', '.##.##', '##..##', '######', '....##', '....##', '....##'],
  5: ['######', '##....', '#####.', '....##', '....##', '....##', '##..##', '.####.'],
  6: ['.####.', '##..##', '##....', '#####.', '##..##', '##..##', '##..##', '.####.'],
  7: ['######', '....##', '....##', '...##.', '..##..', '..##..', '..##..', '..##..'],
  8: ['.####.', '##..##', '##..##', '.####.', '##..##', '##..##', '##..##', '.####.'],
  9: ['.####.', '##..##', '##..##', '##..##', '.#####', '....##', '##..##', '.####.'],
  '/': ['....##', '....##', '...##.', '...##.', '..##..', '..##..', '.##...', '.##...'],
  '∞': ['', '', '.##...##.', '#..#.#..#', '#...#...#', '#..#.#..#', '.##...##.', ''],
  '+': ['', '', '..##..', '..##..', '######', '..##..', '..##..', ''],
  '-': ['', '', '', '', '######', '', '', ''],
  x: ['', '', '##..##', '.####.', '..##..', '.####.', '##..##', ''],
  ':': ['', '', '##', '##', '', '##', '##', ''],
  '%': ['##..##', '##..##', '...##.', '..##..', '..##..', '.##...', '##..##', '##..##'],
  ' ': ['', '', '', '', '', '', '', ''],
};

const FONTS: Record<FontName, PixelFont | null> = { small: null, tiny: null, big: null };
let scratchW: HTMLCanvasElement, scratchD: HTMLCanvasElement, scratchO: HTMLCanvasElement;

function mk(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function buildFont(rows: number, list: GlyphSource[], fine = 1): PixelFont {
  // list: [char, bitmapRows or null, advance]
  let total = 0;
  for (const it of list) total += it.w + 1;
  const cv = mk(Math.max(1, total), rows),
    g = cv.getContext('2d')!,
    map: Record<string, Glyph> = {};
  g.fillStyle = '#fff';
  let x = 0;
  for (const it of list) {
    it.rows.forEach((row, y) => {
      for (let i = 0; i < row.length; i++) if (row[i] === '#') g.fillRect(x + i, y, 1, 1);
    });
    map[it.ch] = { x, w: it.w, adv: it.adv };
    x += it.w + 1;
  }
  return { cv, map, rows, fine };
}

export function initFont() {
  // small font: read each glyph from the web font as 1-bit pixels
  const ROWS = 9,
    BASE = 7,
    t = mk(16, ROWS),
    g = t.getContext('2d', { willReadFrequently: true })!;
  const ok = document.fonts && document.fonts.check && document.fonts.check('8px "Tiny5"');
  g.font = ok ? '8px "Tiny5"' : 'bold 8px monospace';
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#fff';
  const list: GlyphSource[] = [];
  for (const ch of TINY_CHARS) {
    g.clearRect(0, 0, 16, ROWS);
    g.fillText(ch, 1, BASE);
    const d = g.getImageData(0, 0, 16, ROWS).data,
      rows: string[] = [];
    let maxX = 0;
    for (let y = 0; y < ROWS; y++) {
      let s = '';
      for (let x = 1; x < 16; x++) {
        const on = d[(y * 16 + x) * 4 + 3] >= 128;
        s += on ? '#' : '.';
        if (on) maxX = Math.max(maxX, x);
      }
      rows.push(s);
    }
    const adv = Math.max(2, Math.round(g.measureText(ch).width));
    list.push({ ch, rows, w: Math.max(adv, maxX), adv });
  }
  for (const ch in TINY_EXTRA) {
    const rows = TINY_EXTRA[ch],
      w = Math.max(...rows.map((r) => r.length));
    list.push({ ch, rows, w, adv: w + 1 });
  }
  FONTS.tiny = buildFont(ROWS, list);
  const small: GlyphSource[] = [];
  for (const ch in SMALL_FONT) {
    const [adv, top, bits] = SMALL_FONT[ch],
      rows: string[] = new Array(top).fill('');
    let w = adv;
    if (bits)
      for (const hex of bits.split(',')) {
        // lowest bit first: the left-most pixel
        const row = parseInt(hex, 16).toString(2).split('').reverse().join('').replace(/0/g, '.').replace(/1/g, '#');
        rows.push(row);
        w = Math.max(w, row.length);
      }
    small.push({ ch, rows, w, adv });
  }
  // the symbols are the old ones, each pixel doubled
  for (const ch in TINY_EXTRA) {
    if (SMALL_FONT[ch]) continue;
    const rows = TINY_EXTRA[ch].flatMap((r) => {
        const d = r.replace(/./g, '$&$&');
        return [d, d];
      }),
      w = Math.max(...rows.map((r) => r.length));
    small.push({ ch, rows, w, adv: w + 2 });
  }
  FONTS.small = buildFont(SMALL_ROWS, small, 2);
  const bl: GlyphSource[] = [];
  for (const ch in BIG) {
    const rows = BIG[ch],
      w = Math.max(...rows.map((r) => r.length)) || 3;
    bl.push({ ch, rows, w, adv: w + 1 });
  }
  FONTS.big = buildFont(8, bl);
  scratchW = mk(64, 32);
  scratchD = mk(64, 32);
  scratchO = mk(64, 32);
}

function lineWidth(f: PixelFont, s: string) {
  let w = 0;
  for (const ch of s) {
    const m = f.map[ch] || f.map['?'] || f.map[' '];
    w += m.adv;
  }
  return Math.max(0, w - 1);
}

function wrapLines(f: PixelFont, str: string, maxW: number) {
  const out: string[] = [];
  for (const raw of String(str).split('\n')) {
    if (!maxW || lineWidth(f, raw) <= maxW) {
      out.push(raw);
      continue;
    }
    let cur = '';
    for (const word of raw.split(' ')) {
      const next = cur ? cur + ' ' + word : word;
      if (cur && lineWidth(f, next) > maxW) {
        out.push(cur);
        cur = word;
      } else cur = next;
    }
    out.push(cur);
  }
  return out;
}

function hexNum(c: string | number) {
  return typeof c === 'number' ? c : parseInt(String(c).replace('#', ''), 16);
}

let uid = 0;
export class PText extends Phaser.GameObjects.Image {
  str: string | null;
  ramp: (string | null)[] | null;
  gap: number;
  wrap: number;
  align: TextAlign;
  outline: boolean;
  font: PixelFont;
  px: number;
  ptex: Phaser.Textures.CanvasTexture;
  pkey: string;
  constructor(scene: Phaser.Scene, x: number, y: number, str: string, o: PTextOptions = {}) {
    if (!FONTS.tiny) initFont();
    const key = '_pt' + uid++;
    scene.textures.createCanvas(key, 2, 2);
    super(scene, x, y, key);
    this.pkey = key;
    this.ptex = scene.textures.get(key) as Phaser.Textures.CanvasTexture;
    this.px = o.px || 2;
    this.font = FONTS[o.font || 'small']!;
    this.outline = o.outline !== false;
    this.align = o.align || 'left';
    this.wrap = o.wrap || 0;
    this.gap = o.gap === undefined ? 2 : o.gap;
    this.ramp = o.ramp || null;
    this.str = null;
    this.setOrigin(0, 0);
    const tm = scene.textures;
    this.once('destroy', () => {
      if (tm.exists(key)) tm.remove(key);
    });
    this.setText(str);
    if (o.color !== undefined) this.setColor(o.color);
    scene.add.existing(this);
  }
  setColor(c: string | number) {
    this.setTint(hexNum(c));
    return this;
  }
  setPx(px: number) {
    if (px !== this.px) {
      this.px = px;
      const s = this.str;
      this.str = null;
      this.setText(s);
    }
    return this;
  }
  setText(str: string | null | undefined) {
    str = String(str === undefined || str === null ? '' : str);
    if (str === this.str) return this;
    this.str = str;
    const f = this.font,
      // size of one font pixel. Below 1 (words in the world) the picture is drawn at 1 and shown smaller.
      unit = this.px / f.fine,
      px = Math.max(1, unit),
      pad = this.outline ? f.fine : 0,
      gap = this.gap * f.fine;
    this.setScale(unit / px);
    const lines = wrapLines(f, str, this.wrap ? Math.floor(this.wrap / unit) : 0);
    const ws = lines.map((l) => lineWidth(f, l));
    const w = Math.max(1, ...ws),
      h = lines.length * f.rows + (lines.length - 1) * gap;
    const W = w + pad * 2,
      H = h + pad * 2;
    for (const c of [scratchW, scratchD, scratchO]) {
      if (c.width < W || c.height < H) {
        c.width = Math.max(c.width, W);
        c.height = Math.max(c.height, H);
      }
    }
    const gw = scratchW.getContext('2d')!;
    gw.globalCompositeOperation = 'source-over';
    gw.clearRect(0, 0, scratchW.width, scratchW.height);
    lines.forEach((l, i) => {
      let x = this.align === 'center' ? Math.floor((w - ws[i]) / 2) : this.align === 'right' ? w - ws[i] : 0;
      const y = i * (f.rows + gap);
      for (const ch of l) {
        const m = f.map[ch] || f.map['?'] || f.map[' '];
        if (m.w > 0) gw.drawImage(f.cv, m.x, 0, m.w, f.rows, x, y, m.w, f.rows);
        x += m.adv;
      }
      if (this.ramp) {
        gw.globalCompositeOperation = 'source-atop';
        this.ramp.forEach((col, r) => {
          if (col) {
            gw.fillStyle = col;
            gw.fillRect(0, y + r, w, 1);
          }
        });
        gw.globalCompositeOperation = 'source-over';
      }
    });
    const go = scratchO.getContext('2d')!;
    go.clearRect(0, 0, scratchO.width, scratchO.height);
    if (pad) {
      const gd = scratchD.getContext('2d')!;
      gd.globalCompositeOperation = 'source-over';
      gd.clearRect(0, 0, scratchD.width, scratchD.height);
      gd.drawImage(scratchW, 0, 0);
      gd.globalCompositeOperation = 'source-in';
      gd.fillStyle = INK_DARK;
      gd.fillRect(0, 0, w, h);
      for (let dy = 0; dy <= 2 * pad; dy++)
        for (let dx = 0; dx <= 2 * pad; dx++)
          if (dx !== pad || dy !== pad) go.drawImage(scratchD, 0, 0, w, h, dx, dy, w, h);
    }
    go.drawImage(scratchW, 0, 0, w, h, pad, pad, w, h);
    this.ptex.setSize(W * px, H * px);
    const ctx = this.ptex.context;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W * px, H * px);
    ctx.drawImage(scratchO, 0, 0, W, H, 0, 0, W * px, H * px);
    this.ptex.refresh();
    this.setFrame('__BASE');
    return this;
  }
}

export function ptext(scene: Phaser.Scene, x: number, y: number, str: string, o?: PTextOptions) {
  return new PText(scene, x, y, str, o);
}

// A flat pixel panel: square pixels, corners cut by one UI pixel, optional top highlight.
export function panel(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  o: PanelOptions = {},
) {
  const u = o.u || 2,
    fill = o.fill === undefined ? 0x0b0e16 : o.fill,
    alpha = o.alpha === undefined ? 0.88 : o.alpha;
  g.fillStyle(fill, alpha).fillRect(x + u, y + u, w - 2 * u, h - 2 * u);
  if (o.border !== undefined && o.border !== null) {
    g.fillStyle(o.border, o.borderAlpha === undefined ? 1 : o.borderAlpha);
    g.fillRect(x + u, y, w - 2 * u, u);
    g.fillRect(x + u, y + h - u, w - 2 * u, u);
    g.fillRect(x, y + u, u, h - 2 * u);
    g.fillRect(x + w - u, y + u, u, h - 2 * u);
  }
  if (o.hi !== undefined) {
    g.fillStyle(o.hi, o.hiAlpha === undefined ? 1 : o.hiAlpha).fillRect(x + 2 * u, y + u, w - 4 * u, u);
  }
  if (o.shade !== undefined) {
    g.fillStyle(o.shade, 1).fillRect(x + 2 * u, y + h - 2 * u, w - 4 * u, u);
  }
}

// A big logo: each font pixel becomes a block of `k` art pixels, then the blocks get a bevel,
// a colour ramp, a dark outline and a drop shadow, all at art-pixel size.
const LOGO_WIDE: Record<string, string[]> = {
  N: ['X...X', 'XX..X', 'X.X.X', 'X..XX', 'X...X'],
  V: ['X...X', 'X...X', 'X...X', '.X.X.', '..X..'], // the font's V read as a Y
};
export function logoTexture(
  scene: Phaser.Scene,
  key: string,
  str: string,
  k: number,
  ramp = ['#ffe9c4', '#fbc88f', '#f5b680', '#e89a5c', '#d4824a', '#b5673a', '#9c5429'],
  edge = ['#fff6e0', '#63331a', '#7a4222'],
) {
  if (scene.textures.exists(key)) return;
  if (!FONTS.tiny) initFont();
  const f = FONTS.tiny!,
    top = 2,
    rows = 5; // capital letters use rows 2..6
  // the letters as a grid of cells. A few are redrawn wider here: at this size the font's N read as an H.
  const wide = (ch: string) => LOGO_WIDE[ch];
  let w0 = 0;
  for (const ch of str) w0 += wide(ch) ? wide(ch)[0].length + 1 : f.map[ch].adv;
  const m = mk(w0, f.rows),
    mg = m.getContext('2d', { willReadFrequently: true })!;
  const bits = new Uint8Array(w0 * rows);
  let x = 0;
  for (const ch of str) {
    const big = wide(ch);
    if (big) {
      big.forEach((row, cy) => [...row].forEach((c, i) => c === 'X' && (bits[cy * w0 + x + i] = 1)));
      x += big[0].length + 1;
      continue;
    }
    const g = f.map[ch];
    mg.drawImage(f.cv, g.x, 0, g.w, f.rows, x, 0, g.w, f.rows);
    x += g.adv;
  }
  const d = mg.getImageData(0, 0, w0, f.rows).data;
  const cell = (cx: number, cy: number) =>
    cx >= 0 && cy >= 0 && cx < w0 && cy < rows && (bits[cy * w0 + cx] === 1 || d[((top + cy) * w0 + cx) * 4 + 3] > 128);
  const W = w0 * k + 4,
    H = rows * k + 6,
    on = (ux: number, uy: number) => {
      if (ux < 0 || uy < 0 || ux >= w0 * k || uy >= rows * k) return false;
      const cx = Math.floor(ux / k),
        cy = Math.floor(uy / k);
      if (cell(cx, cy)) return true;
      // where two letter pixels only touch at a corner, bridge them with a 45 degree slope
      const lx = ux - cx * k,
        ly = uy - cy * k,
        m = k - 1;
      if (cell(cx - 1, cy) && cell(cx, cy - 1) && !cell(cx - 1, cy - 1) && lx + ly < m) return true;
      if (cell(cx + 1, cy) && cell(cx, cy - 1) && !cell(cx + 1, cy - 1) && m - lx + ly < m) return true;
      if (cell(cx - 1, cy) && cell(cx, cy + 1) && !cell(cx - 1, cy + 1) && lx + (m - ly) < m) return true;
      if (cell(cx + 1, cy) && cell(cx, cy + 1) && !cell(cx + 1, cy + 1) && m - lx + (m - ly) < m) return true;
      return false;
    };
  const tex = scene.textures.createCanvas(key, W, H)!,
    g = tex.context;
  const px = (c: string, ux: number, uy: number) => {
    g.fillStyle = c;
    g.fillRect(ux + 2, uy + 2, 1, 1);
  };
  // shadow and outline first
  for (let uy = -2; uy < rows * k + 4; uy++)
    for (let ux = -2; ux < w0 * k + 2; ux++) {
      if (on(ux, uy)) continue;
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++)
        for (let dx = -1; dx <= 1; dx++)
          if (on(ux + dx, uy + dy)) {
            near = true;
            break;
          }
      if (near || on(ux, uy - 2) || on(ux - 1, uy - 2) || on(ux + 1, uy - 2) || on(ux, uy - 3)) px(INK_DARK, ux, uy);
    }
  for (let uy = 0; uy < rows * k; uy++)
    for (let ux = 0; ux < w0 * k; ux++) {
      if (!on(ux, uy)) continue;
      let c = ramp[Math.min(ramp.length - 1, 1 + Math.floor((uy / (rows * k)) * (ramp.length - 1)))];
      if (!on(ux, uy - 1))
        c = edge[0]; // top edge catches the light
      else if (!on(ux, uy + 1))
        c = edge[1]; // bottom edge in shadow
      else if (!on(ux - 1, uy)) c = ramp[0];
      else if (!on(ux + 1, uy)) c = edge[2];
      px(c, ux, uy);
    }
  tex.refresh();
}

// The collection book screen: four pages (guns, items, combos, enemies). What you have found is shown;
// the rest is a dark shape. It is drawn on whatever scene opens it, so the title screen and the game share it.

import type Phaser from 'phaser';
import {
  COMBOS,
  ENEMIES,
  ENEMY_TIPS,
  GUNS,
  ITEMS,
  RARITY,
  VIEW_H,
  VIEW_W,
  itemIcon,
  itemName,
  itemRarity,
} from './data.js';
import { BOOK_KINDS, book, bookAll, found } from './book.js';
import type { BookKind } from './book.js';
import { hit, hitCode, keyName } from './keys.js';
import { sfx } from './audio.js';
import { logoTexture, panel, ptext } from './ptext.js';
import type { PTextOptions } from './ptext.js';
import { grid } from './res.js';

/** The test room uses the book as its pick list: everything is open, and choosing a thing gives it to you. */
export interface BookTools {
  /** do you hold this now? */
  holds(kind: BookKind, id: string): boolean;
  pick(kind: BookKind, id: string): void;
  buttons: { label: () => string; fn: () => void }[];
}

export interface BookView {
  /** call every frame: keys and the pointer */
  update(): void;
  /** a click or tap, in screen pixels */
  click(x: number, y: number): void;
  close(): void;
}

interface Cell {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const INK = '#e9edf5',
  DIM = '#a9b5cb',
  GOLD = '#ffd76a',
  CYAN = '#7ef4ff';
const TAB_NAME: Record<BookKind, string> = { guns: 'GUNS', items: 'ITEMS', combos: 'COMBOS', enemies: 'ENEMIES' };
const RANK = ['starter', 'common', 'rare', 'epic', 'legendary'];
const GRID_X = 32,
  GRID_Y = 138,
  DX = 626;

/** The order things are shown in: guns and items by rarity, enemies with the bosses last. */
function ordered(kind: BookKind): string[] {
  const ids = bookAll(kind);
  if (kind === 'guns' || kind === 'items')
    return ids.sort((a, b) => RANK.indexOf(itemRarity(a)) - RANK.indexOf(itemRarity(b)));
  if (kind === 'enemies') return ids.sort((a, b) => (ENEMIES[a].boss ? 1 : 0) - (ENEMIES[b].boss ? 1 : 0));
  return ids;
}

export function openBook(scene: Phaser.Scene, onClose: () => void, tools?: BookTools): BookView {
  const seen = (k: BookKind, id: string) => !!tools || found(k, id);
  const W = VIEW_W,
    H = VIEW_H,
    c = scene.add.container(0, 0).setDepth(140);
  const bg = scene.add.graphics();
  bg.fillStyle(0x070910, 1).fillRect(0, 0, W, H);
  bg.fillStyle(0x9c5429, 1).fillRect(32, 76, W - 64, 2);
  c.add(bg);
  const T = (x: number, y: number, s: string, o?: PTextOptions) => {
    const t = ptext(scene, x, y, s, Object.assign({ outline: false }, o));
    c.add(t);
    return t;
  };
  const logo = tools ? 'logo_test' : 'logo_book';
  logoTexture(scene, logo, tools ? 'TEST ROOM' : 'COLLECTION', 3);
  c.add(scene.add.image(32, 26, logo).setOrigin(0).setScale(2));
  T(W - 32, 50, 'Esc: back     Tab: next page', { color: DIM }).setOrigin(1, 0.5);

  // the four page tabs
  const tabG = scene.add.graphics();
  c.add(tabG);
  const tabs = BOOK_KINDS.map((kind, i) => ({ kind, x: 32 + i * 146, y: 90, w: 138, h: 30 }));
  const tabT = tabs.map((t) => T(t.x + t.w / 2, t.y + 15, '').setOrigin(0.5));

  // details of the thing you point at
  panel(bg, DX - 14, GRID_Y - 4, W - 32 - DX + 14, 344, { alpha: 1, fill: 0x10141f, border: 0x3a4460 });
  const dIcon = scene.add.image(DX + 30, GRID_Y + 44, 'atlas', 'key');
  c.add(dIcon);
  const dName = T(DX + 76, GRID_Y + 22, ''),
    dSub = T(DX + 76, GRID_Y + 44, '', { color: DIM, wrap: 210 }),
    dDesc = T(DX, GRID_Y + 92, '', { wrap: 284 }),
    dMore = T(DX, 0, '', { wrap: 284, color: '#bdf6ff' });
  const total = T(32, H - 36, '', { color: DIM });

  const page = scene.add.container(0, 0);
  c.add(page);
  const selG = scene.add.graphics();
  c.add(selG);

  let kind: BookKind = 'guns',
    cells: Cell[] = [],
    cols = 1,
    sel = 0,
    open = true;

  const drawTabs = () => {
    tabG.clear();
    tabs.forEach((t, i) => {
      const on = t.kind === kind;
      panel(tabG, t.x, t.y, t.w, t.h, { alpha: 1, fill: on ? 0x2a3147 : 0x141926, border: on ? 0xffd866 : 0x3a4460 });
      tabT[i]
        .setText(TAB_NAME[t.kind] + (tools ? '' : '  ' + book()[t.kind].length + '/' + bookAll(t.kind).length))
        .setColor(on ? GOLD : DIM);
    });
  };

  const showDetail = () => {
    const cell = cells[sel];
    selG.clear();
    if (!cell) return;
    selG.lineStyle(2, 0xffd866, 1).strokeRect(cell.x - 1, cell.y - 1, cell.w + 2, cell.h + 2);
    const id = cell.id,
      has = seen(kind, id);
    let more = '';
    dIcon
      .setVisible(kind !== 'combos')
      .clearTint()
      .setAlpha(1);
    if (kind === 'combos') {
      const cb = COMBOS[id];
      // the parts you already know are named: the rest is for you to work out
      const part = (r: string) => (has || seen(GUNS[r] ? 'guns' : 'items', r) ? itemName(r) : '?');
      dName
        .setText(has ? cb.name : '? ? ?')
        .setColor(has ? CYAN : DIM)
        .setPosition(DX, GRID_Y + 22);
      dSub.setText(cb.req.map(part).join('  +  ')).setPosition(DX, GRID_Y + 44);
      dDesc.setText(has ? cb.desc : 'Not found yet. Hold both things at once to find it.').setPosition(DX, GRID_Y + 76);
    } else if (kind === 'enemies') {
      const e = ENEMIES[id];
      dIcon.setFrame(e.frames[0]).setScale(e.boss ? 1.5 : 3);
      dName
        .setText(has ? e.name : '? ? ?')
        .setColor(has ? (e.boss ? '#ff7aa8' : INK) : DIM)
        .setPosition(DX + 76, GRID_Y + 22);
      dSub
        .setText(has ? (e.boss ? 'Boss.  ' + (e.title || '') : 'Enemy') : 'Not met yet')
        .setPosition(DX + 76, GRID_Y + 44);
      dDesc.setText(has ? ENEMY_TIPS[id] || '' : 'You have not run into this one.').setPosition(DX, GRID_Y + 100);
    } else {
      const def: { name: string; desc: string; use?: boolean } = GUNS[id] || ITEMS[id],
        R = RARITY[itemRarity(id)],
        what = GUNS[id] ? ' gun' : def.use ? ' gadget' : ' item';
      dIcon.setFrame(itemIcon(id)).setScale(GUNS[id] ? 3 : 4);
      dName
        .setText(has ? def.name : '? ? ?')
        .setColor(has ? R.css : DIM)
        .setPosition(DX + 76, GRID_Y + 22);
      dSub.setText(R.name + what + (has ? '' : '.  Not found yet')).setPosition(DX + 76, GRID_Y + 44);
      dDesc.setText(has ? def.desc : 'Get it from a chest, the shop or the Lucky Lathe.').setPosition(DX, GRID_Y + 92);
      if (has) {
        const mine = Object.keys(COMBOS).filter((k) => COMBOS[k].req.includes(id)),
          known = mine.filter((k) => seen('combos', k));
        more = known.map((k) => '● ' + COMBOS[k].name + ':  ' + COMBOS[k].desc).join('\n');
        if (mine.length > known.length)
          more +=
            (more ? '\n' : '') +
            '○ ' +
            (mine.length - known.length) +
            ' combo' +
            (mine.length - known.length > 1 ? 's' : '') +
            ' not found yet';
      }
    }
    if (!has && kind !== 'combos') dIcon.setTint(0x000000).setAlpha(0.6);
    if (tools) {
      const what =
        kind === 'enemies'
          ? 'Click to send one in.'
          : kind === 'combos'
            ? 'Click to get both parts.'
            : tools.holds(kind, id)
              ? 'You have this. Click to put it back.'
              : 'Click to take it.';
      more = what + (more ? '\n\n' + more : '');
    }
    dMore.setText(more).setPosition(DX, dDesc.y + dDesc.height + 18);
  };

  const build = () => {
    page.removeAll(true);
    const g = scene.add.graphics();
    page.add(g);
    const ids = ordered(kind);
    cells = [];
    if (kind === 'combos') {
      // names in four columns, packed so that they all fit above the bottom line
      cols = 4;
      const rows = Math.ceil(ids.length / cols),
        rowH = Math.min(20, Math.floor(340 / rows)),
        colW = Math.floor((DX - 18 - GRID_X) / cols);
      ids.forEach((id, i) => {
        const has = seen('combos', id),
          cell = { id, x: GRID_X + Math.floor(i / rows) * colW, y: GRID_Y + (i % rows) * rowH, w: colW - 2, h: rowH };
        // column by column on screen, but the arrow keys expect row by row: keep the list in screen order
        cells.push(cell);
        // not found yet: the parts you already know are named, so you can see what to look for
        const known = COMBOS[id].req.map((r) => (seen(GUNS[r] ? 'guns' : 'items', r) ? itemName(r) : '')),
          hint = known.some(Boolean)
            ? known.map((n) => (known.every(Boolean) ? n.split(' ')[0] : n) || '?').join(' + ')
            : '? ? ?';
        const t = ptext(scene, cell.x + 3, cell.y + rowH / 2, has ? COMBOS[id].name : hint, {
          outline: false,
          color: tools
            ? tools.holds('combos', id)
              ? GOLD
              : '#b9c5d9'
            : has
              ? CYAN
              : hint === '? ? ?'
                ? '#566078'
                : '#8a94ad',
        }).setOrigin(0, 0.5);
        page.add(t);
      });
      cells.sort((a, b) => a.y - b.y || a.x - b.x);
    } else {
      const size = kind === 'enemies' ? 54 : 40,
        gap = 4;
      cols = Math.floor((DX - 20 - GRID_X + gap) / (size + gap));
      ids.forEach((id, i) => {
        const has = seen(kind, id),
          held = !!tools && tools.holds(kind, id),
          x = GRID_X + (i % cols) * (size + gap),
          y = GRID_Y + Math.floor(i / cols) * (size + gap);
        cells.push({ id, x, y, w: size, h: size });
        const boss = kind === 'enemies' && ENEMIES[id].boss;
        const edge = !has ? 0x2a3147 : kind === 'enemies' ? (boss ? 0xff4d8d : 0x5a6680) : RARITY[itemRarity(id)].color;
        panel(g, x, y, size, size, { alpha: 1, fill: held ? 0x4a4420 : has ? 0x141926 : 0x1a2030, border: edge });
        const im = scene.add
          .image(x + size / 2, y + size / 2, 'atlas', kind === 'enemies' ? ENEMIES[id].frames[0] : itemIcon(id))
          .setScale(kind === 'enemies' ? (boss ? 1 : 2) : 2);
        if (!has) im.setTint(0x000000).setAlpha(0.55);
        page.add(im);
      });
    }
    sel = Math.min(sel, cells.length - 1);
    drawTabs();
    showDetail();
  };

  const setTab = (k: BookKind) => {
    if (k === kind) return;
    kind = k;
    sel = 0;
    sfx('tick');
    build();
  };
  const close = () => {
    if (!open) return;
    open = false;
    c.destroy(true);
    onClose();
  };

  let have = 0,
    all = 0;
  for (const k of BOOK_KINDS) {
    have += book()[k].length;
    all += bookAll(k).length;
  }
  if (!tools)
    total.setText('Found ' + have + ' of ' + all + '.   Things show here the first time you get them, or fight them.');
  build();

  // the test room's own buttons, along the bottom
  const btns = (tools ? tools.buttons : []).map((b, i) => ({ ...b, x: 32 + i * 146, y: H - 48, w: 138, h: 28 }));
  const btnT = btns.map((b) => {
    panel(bg, b.x, b.y, b.w, b.h, { alpha: 1, fill: 0x1c2233, border: 0x7ef4ff });
    return T(b.x + b.w / 2, b.y + b.h / 2, b.label(), { color: CYAN }).setOrigin(0.5);
  });
  const pick = () => {
    const cell = cells[sel];
    if (!tools || !cell) return;
    tools.pick(kind, cell.id);
    build();
  };

  let lastX = -1,
    lastY = -1;
  const openedAt = performance.now();
  return {
    update() {
      // the key press that opened the book must not close it again
      if (!open || performance.now() - openedAt < 150) return;
      if (hitCode('Escape') || hit('book') || hit('pause')) return close();
      if (hitCode('Tab')) return setTab(BOOK_KINDS[(BOOK_KINDS.indexOf(kind) + 1) % BOOK_KINDS.length]);
      if (hitCode('Enter')) return pick();
      let to = sel;
      if (hitCode('ArrowLeft')) to--;
      if (hitCode('ArrowRight')) to++;
      if (hitCode('ArrowUp')) to -= cols;
      if (hitCode('ArrowDown')) to += cols;
      // the pointer picks a cell only when it moves, so it does not fight the arrow keys
      const p = { x: grid(scene.input.activePointer.x), y: grid(scene.input.activePointer.y) };
      if (p.x !== lastX || p.y !== lastY) {
        lastX = p.x;
        lastY = p.y;
        const i = cells.findIndex((o) => p.x >= o.x && p.x < o.x + o.w && p.y >= o.y && p.y < o.y + o.h);
        if (i >= 0) to = i;
      }
      if (to !== sel && to >= 0 && to < cells.length) {
        sel = to;
        showDetail();
      }
    },
    click(x: number, y: number) {
      if (!open) return;
      const inside = (b: { x: number; y: number; w: number; h: number }) =>
        x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
      const t = tabs.find(inside);
      if (t) return setTab(t.kind);
      const i = cells.findIndex(inside);
      if (i >= 0) {
        sel = i;
        if (tools) pick();
        else showDetail();
        return;
      }
      const b = btns.find(inside);
      if (b) {
        sfx('tick');
        b.fn();
        if (!open) return; // that button left the room
        btns.forEach((o, k) => btnT[k].setText(o.label()));
        build();
      } else if (y < 80 && x > W - 320) close(); // the "Esc: back" corner, for touch
    },
    close,
  };
}

/** A small line for menus: how full the book is. */
export function bookLine(): string {
  let have = 0,
    all = 0;
  for (const k of BOOK_KINDS) {
    have += book()[k].length;
    all += bookAll(k).length;
  }
  return keyName('book') + ':  COLLECTION  ' + have + '/' + all;
}

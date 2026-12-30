import Phaser from 'phaser';
import { bookLine, openBook } from './bookui.js';
import type { BookView } from './bookui.js';
// Heads-up display. Everything sits on a 2px grid so it matches the pixel art in the world.
import {
  VIEW_W,
  VIEW_H,
  ZOOM,
  GUNS,
  ITEMS,
  COMBOS,
  RARITY,
  itemName,
  itemIcon,
  itemRarity,
  ENEMIES,
  bossFor,
  FORMS,
  FORM_NEED,
  formOf,
  GAMES,
  RANGE_PRIZES,
  rangePrize,
  pressPrize,
  STORY,
  levelName,
} from './data.js';
import { SYMBOLS, cursorCss } from './art.js';
import {
  sfx,
  isMuted,
  initAudio,
  setVolume,
  getVolume,
  VOL_NAMES,
  setMusicLevel,
  getMusicLevel,
  setIntensity,
} from './audio.js';
import { padJust } from './input.js';
import {
  ACTIONS,
  hit,
  hitCode,
  keyName,
  moveName,
  rebind,
  cancelRebind,
  rebinding,
  resetKeys,
  rollToPointer,
  setRollToPointer,
  toggleFull,
  onFullScreenLeft,
  isFull,
  SHAKE_NAMES,
  shakeLevel,
  setShake,
} from './keys.js';
import { ptext, panel, logoTexture } from './ptext.js';
import { playEscape } from './escape.js';
import { playThrone } from './throne.js';
import type { PText, PTextOptions } from './ptext.js';
import { fitCamera, grid, lite, setSharp, sharpOn } from './res.js';
import type { Action } from './keys.js';
import type { Room, RoomType, SlotResult } from './types.js';
import type { GameScene } from './game.js';
import type { Player } from './player.js';

type Image = Phaser.GameObjects.Image;
type Graphics = Phaser.GameObjects.Graphics;
type Container = Phaser.GameObjects.Container;

/** A box on screen that the pointer can be inside. */
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One of the top-left counters: an icon, a number, and where the number ends. */
interface Counter {
  icon: Image;
  t: PText;
  end?: number;
}

/** A button on the settings screen. */
interface SetBtn extends Rect {
  fn: () => void;
  /** says whether the button should be drawn lit */
  on?: () => boolean;
  t: PText;
  /** set on the key buttons: the action this button rebinds */
  key?: Action;
  /** the full screen button remembers the last state it was drawn in */
  was?: boolean;
}

/** A gun, item or combo box on the inventory screen. */
interface InvSlot extends Rect {
  key: string;
  id?: string;
  combo?: string;
}

/** A room box on the big map. */
interface MapCell extends Rect {
  r: Room;
  name: string;
}

interface BannerMsg {
  title: string;
  sub?: string | null;
  color: string;
  icon: string | null;
}

/** What the HUD last drew, so it only redraws a part when its value changes. */
interface HudCache {
  hp?: number;
  keys?: number;
  scrap?: number;
  emps?: number;
  graze?: number;
  gun?: string;
  prompt?: string;
  bossName?: string;
  bossBar?: number;
  mini?: number;
  floor?: number;
  goal?: string;
}

const INK = '#e9edf5',
  DIM = '#a9b5cb',
  COPPER = '#f5b680',
  GOLD = '#ffd76a',
  DARK = '#0b0e16';
const ROOM_COL: Record<RoomType, number> = {
  start: 0x8492ab,
  combat: 0x8492ab,
  bonus: 0xff7aa8,
  treasure: 0x74b8ff,
  shop: 0xffd866,
  boss: 0xff4d8d,
  game: 0xcb8dff,
  secret: 0x8cf08a,
  trap: 0xff9a3c,
};
const even = (v: number) => Math.round(v / 2) * 2;
const MOOD_TINT = [0xff9a3c, 0x9fdcff, 0xc8b0ff];
const DISCO_LIGHTS = [0xff5d8f, 0xffd24a, 0x5df0a0, 0x5db8ff, 0xc77dff];

// items that change your shots. The HUD shows these so you can see what your bullets do.
const BULLET_ITEMS = [
  'hotsauce',
  'freezer',
  'heavyrounds',
  'paintrounds',
  'drilltips',
  'tesla',
  'bigbore',
  'bombtips',
  'luckyrounds',
  'seeker',
  'twinbarrel',
  'splitter',
  'popcaps',
  'snowball',
  'grease',
  'dice',
  'rearguard',
  'firstshot',
  'lastshot',
  'moodring',
];
// items that can be used up for a while. Their icon goes dim until they are ready again.
const READY_ITEMS = ['lid', 'battery', 'keyring', 'shell', 'juggle'];

export class UIScene extends Phaser.Scene {
  /** what the HUD last drew */
  drawn!: HudCache;
  overIcons?: Image[];
  overC!: Container;
  overHint!: PText;
  overLabs!: PText[];
  overVals!: PText[];
  overLine!: PText;
  overLogo!: Image;
  setC!: Container;
  setBackT!: PText;
  fullBtn!: SetBtn;
  setMsg!: PText;
  grabId!: Action | null;
  setG!: Graphics;
  mapBase!: string | null;
  mapSel?: MapCell | null;
  mapC!: Container;
  mapIcons!: Image[];
  mapLab!: PText[];
  mapHover!: Graphics;
  mapG!: Graphics;
  mapMsg!: PText;
  mapHint!: PText;
  ctrlLine!: PText;
  dCombo!: { a: PText; b: PText }[];
  dComboL!: PText;
  dDesc!: PText;
  dRar!: PText;
  dName!: PText;
  dIcon!: Image;
  invChipT!: PText[];
  invCombN!: PText;
  invCombL!: PText;
  invEmpty!: PText;
  invItemsL!: PText;
  bagGunsL!: PText;
  invSel!: string | null;
  invSlots!: InvSlot[];
  bagIcons!: Image[];
  bagG!: Graphics;
  resumeT!: PText;
  pauseC!: Container;
  setOpenBtn!: Rect;
  flashR!: Phaser.GameObjects.Rectangle;
  tintR!: Phaser.GameObjects.Rectangle;
  /** Scrap Storm: dark clouds along the top of the screen */
  clouds: Image[] = [];
  cloudK = 0;
  mapLegend!: PText;
  bookBtn!: Rect;
  bookBtnT!: PText;
  /** the collection book, while it is open */
  book: BookView | null = null;
  slotC!: Container;
  slotMsg!: PText;
  reels!: Image[];
  gadX!: number;
  setBtns!: SetBtn[];
  setOn!: boolean;
  /** settings were opened straight from the game (Esc), so closing them goes back to the game */
  setQuick!: boolean;
  /** when the menu was last opened (performance.now) */
  menuAt = 0;
  restartBtn!: SetBtn;
  /** the Restart run button was clicked once and waits for a second click */
  restartArmed!: boolean;
  /** the small "Esc: menu" label under the map, which can also be clicked */
  menuT!: PText;
  paused!: boolean;
  mapCells!: MapCell[];
  mapOn!: boolean;
  overReady!: boolean;
  overOn!: boolean;
  /** skips the escape scene while it plays */
  skipEscape!: (() => void) | null;
  muteT!: PText;
  fpsT!: PText;
  curCursor!: string;
  cursors!: { aim: string; reload: string };
  cross!: Image;
  pauseBtn!: { x: number; y: number; r: number };
  touchT!: PText[];
  touchG!: Graphics;
  hintRows!: PText[];
  hint!: Container;
  bossT!: PText;
  bossG!: Graphics;
  gameT!: PText;
  gameN!: PText;
  countT!: PText;
  banBusy!: boolean;
  /** the banner on screen now, as title|sub */
  banNow = '';
  banQueue!: BannerMsg[];
  banIcon!: Image;
  banSub!: PText;
  banTitle!: PText;
  banG!: Graphics;
  toastT!: PText;
  keyCap!: PText;
  keyInk?: { id: string; x: number; y: number };
  promptT!: PText | null;
  promptCache!: Map<string, PText>;
  promptC!: Container;
  promptG!: Graphics;
  invG!: Graphics;
  invIcons!: { img: Image; t: PText }[];
  reloadT!: PText;
  ammoT!: PText;
  gad2T!: PText;
  gad2Icon!: Image;
  modKey!: string;
  modIcons!: Image[];
  rowUntil!: number;
  rowKey?: string;
  gadKeyS!: string | null;
  gadKey!: PText;
  gunCount!: PText;
  gunName!: PText;
  gunIcon!: Image;
  gunG!: Graphics;
  levelT!: PText;
  /** what to do next, under the small map */
  goalT!: PText;
  /** the thing the inventory is showing, and the button that drops it */
  invCur!: InvSlot | null;
  dropBtn!: Rect;
  dropG!: Phaser.GameObjects.Graphics;
  dropT!: PText;
  dropHint!: PText;
  mini!: Graphics;
  gadIcon!: Image;
  gadG!: Graphics;
  grazeG!: Graphics;
  empT!: PText;
  scrapT!: PText;
  keyT!: PText;
  cEmp!: Counter;
  cScrap!: Counter;
  cKey!: Counter;
  rowY!: number;
  hearts!: Image[];
  hurt!: Image;
  ready!: boolean;
  g!: GameScene;
  constructor() {
    super('UI');
  }
  init(data: { game: GameScene }) {
    this.g = data.game;
    this.ready = false;
  }

  // small text (px 2) or headline text (px 4); `big` picks the bold digit font
  pointer() {
    const p = this.input.activePointer;
    return { x: grid(p.x), y: grid(p.y) };
  }
  txt(x: number, y: number, s: string, o: PTextOptions = {}) {
    return ptext(this, x, y, s, o);
  }

  create() {
    fitCamera(this);
    const W = VIEW_W,
      H = VIEW_H;
    // dark screen edges. The middle of that picture is clear, so only a frame of four strips is drawn.
    const vig = [
      [0, 0, 480, 76],
      [0, 194, 480, 76],
      [0, 76, 135, 118],
      [345, 76, 135, 118],
    ].map(([x, y, w, h]) =>
      this.add.image(0, 0, 'vignette').setOrigin(0).setScale(2).setCrop(x, y, w, h).setVisible(!lite),
    );
    const goLite = () => vig.forEach((v) => v.setVisible(!lite));
    this.game.events.on('lite', goLite);
    this.events.once('shutdown', () => this.game.events.off('lite', goLite));
    this.hurt = this.add.image(0, 0, 'hurt').setOrigin(0).setScale(2).setAlpha(0);
    // a wash of colour over the whole screen: a quick flash when a gadget goes off, a steady tint while time is slow
    this.flashR = this.add.rectangle(0, 0, VIEW_W, VIEW_H, 0xffffff).setOrigin(0).setAlpha(0);
    this.tintR = this.add.rectangle(0, 0, VIEW_W, VIEW_H, 0x8fa8ff).setOrigin(0).setAlpha(0);
    this.cloudK = 0;
    this.clouds = [0, 1, 2, 3, 4, 5, 6].map((i) =>
      this.add
        .image(i * 160, i % 2 ? 6 : 26, 'atlas', 'stormcloud')
        .setScale(4)
        .setFlipX(i % 3 === 1)
        .setVisible(false),
    );

    // hearts, then one row of counters: key, scrap, EMP
    this.hearts = [];
    this.rowY = 62;
    const mk = (frame: string, color: string): Counter => ({
      icon: this.add.image(0, this.rowY, 'atlas', frame).setScale(2),
      t: this.txt(0, this.rowY, '0', { font: 'big', color }).setOrigin(0, 0.5),
    });
    this.cKey = mk('key', '#ffd866');
    this.cScrap = mk('scrap_ic', '#ffc93c');
    this.cEmp = mk('emp', '#7ef4ff');
    this.keyT = this.cKey.t;
    this.scrapT = this.cScrap.t;
    this.empT = this.cEmp.t;
    this.grazeG = this.add.graphics();
    this.gadG = this.add.graphics();
    this.gadIcon = this.add.image(0, 0, 'atlas', 'key').setScale(2).setVisible(false);
    this.layoutCounters();

    // minimap
    this.mini = this.add.graphics();
    this.levelT = this.txt(W - 16, 0, '', { color: COPPER }).setOrigin(1, 0);
    this.goalT = this.txt(W - 16, 0, '', { color: '#7ef4ff' }).setOrigin(1, 0);
    this.menuT = this.txt(W - 16, 0, 'Esc: menu', { color: DIM }).setOrigin(1, 0);
    // leaving full screen with Esc should not leave the game running behind your back
    const stop = onFullScreenLeft(() => this.openMenu());
    this.events.once('shutdown', stop);

    // gun panel
    this.gunG = this.add.graphics();
    this.gunIcon = this.add.image(W - 174, H - 54, 'atlas', 'gun_sparkplug').setScale(4);
    this.gunName = this.txt(W - 138, H - 82, '');
    // made fresh for every level: the scene object is reused, so old text objects must not be kept
    this.gunCount = this.txt(0, 0, '', { color: DIM });
    this.gadKey = this.txt(0, 0, '', { color: DIM }).setVisible(false);
    this.gadKeyS = null;
    this.rowKey = undefined;
    this.rowUntil = 0;
    this.modIcons = [];
    this.modKey = '';
    this.gad2Icon = this.add.image(0, 0, 'atlas', 'it_cryo').setScale(2).setVisible(false);
    this.gad2T = this.txt(0, 0, 'X: swap', { color: DIM }).setVisible(false);
    this.ammoT = this.txt(W - 138, H - 60, '', { font: 'big' });
    this.reloadT = this.txt(W - 138, H - 58, 'RELOADING', { color: GOLD }).setVisible(false);
    this.invIcons = [];
    this.invG = this.add.graphics();

    // prompt, toast
    this.promptG = this.add.graphics();
    // Each wording is drawn once and kept. Redrawing text every time you step between shop items caused small hitches.
    this.promptC = this.add.container(0, 0);
    this.promptCache = new Map();
    this.promptT = null;
    this.keyCap = this.txt(0, 446, 'E', { outline: false, color: DARK }).setVisible(false);
    this.toastT = this.txt(W / 2, 196, '', { px: 4 })
      .setOrigin(0.5)
      .setAlpha(0);

    // banner
    this.banG = this.add.graphics().setAlpha(0);
    this.banTitle = this.txt(W / 2, 100, '', { px: 4, outline: false })
      .setOrigin(0.5)
      .setAlpha(0);
    this.banSub = this.txt(W / 2, 134, '', { outline: false, align: 'center', wrap: 640 })
      .setOrigin(0.5, 0)
      .setAlpha(0);
    this.banIcon = this.add.image(0, 100, 'atlas', 'key').setScale(2).setAlpha(0);
    this.banQueue = [];
    this.banBusy = false;

    // boss bar
    this.bossG = this.add.graphics();
    this.bossT = this.txt(W / 2, H - 58, '', { color: '#ff7aa8' })
      .setOrigin(0.5)
      .setVisible(false);
    // game rooms: the name, the points or hits, and the 3-2-1
    this.gameT = this.txt(W / 2, H - 58, '')
      .setOrigin(0.5)
      .setVisible(false);
    this.gameN = this.txt(W / 2, H - 80, '', { color: GOLD })
      .setOrigin(0.5)
      .setVisible(false);
    this.countT = this.txt(W / 2, 176, '', { px: 4 })
      .setOrigin(0.5)
      .setVisible(false);

    // controls hint (first room)
    this.hint = this.add.container(16, 0);
    const U = (a: Action) => keyName(a).toUpperCase();
    // only the four things you need to start. Everything else is on the inventory screen.
    const rows = [
      [moveName().toUpperCase(), 'Move'],
      ['LEFT CLICK', 'Shoot'],
      [U('roll'), 'Dodge roll'],
      [U('reload'), 'Reload'],
      [U('inv'), 'All controls and your items'],
      [U('book'), 'Collection book'],
    ];
    const hg = this.add.graphics();
    const hintH = rows.length * 18 + 16;
    this.hint.y = H - hintH - 16; // always the same gap under it, however many rows there are
    panel(hg, 0, 0, 330, hintH, { alpha: 0.8, border: 0x9c5429 });
    this.hint.add(hg);
    this.hintRows = [];
    rows.forEach(([k, d], i) => {
      this.hintRows.push(this.txt(12, 8 + i * 18, k, { outline: false, color: GOLD }));
      this.hintRows.push(this.txt(116, 8 + i * 18, d, { outline: false }));
    });
    this.hint.add(this.hintRows);
    this.hint.setVisible(false);

    this.buildSlot();
    this.buildPause();
    this.buildSettings();
    this.buildMap();
    this.buildOver();

    // touch controls (only drawn after the first touch)
    this.touchG = this.add.graphics().setDepth(40);
    this.touchT = [];
    this.pauseBtn = { x: W / 2, y: 26, r: 20 };

    this.cross = this.add.image(0, 0, 'atlas', 'cross').setScale(2).setDepth(500).setVisible(false);
    this.cursors = { aim: cursorCss('#ffffff'), reload: cursorCss('#ffd76a') };
    this.curCursor = '';
    this.fpsT = this.txt(W / 2, 4, '', { color: '#9af0c8' })
      .setOrigin(0.5, 0)
      .setDepth(500)
      .setVisible(false);
    this.muteT = this.txt(W - 16, H - 8, '', { color: DIM })
      .setOrigin(1, 1)
      .setDepth(500);

    this.input.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
      const p = { x: grid(ptr.x), y: grid(ptr.y), wasTouch: ptr.wasTouch };
      initAudio();
      if (this.book) {
        this.book.click(p.x, p.y);
        return;
      }
      if (this.skipEscape) {
        this.skipEscape();
        return;
      }
      if (this.overOn) {
        if (this.overReady) this.g.restartRun();
        return;
      }
      // the "Esc: menu" label is a button too, for when the key is taken by something else
      // (not while a menu or the map is open: it sits under the Music buttons there)
      if (
        !p.wasTouch &&
        !this.setOn &&
        !this.paused &&
        !this.mapOn &&
        p.x > this.menuT.x - 84 &&
        p.x <= this.menuT.x &&
        p.y >= this.menuT.y - 4 &&
        p.y < this.menuT.y + 16
      ) {
        this.openMenu();
        return;
      }
      const inside = (b: Rect) => p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;
      if (this.mapOn) {
        const cell = this.mapCells.find(inside);
        if (cell && this.canJump(cell.r)) {
          this.setMap(false);
          this.g.teleportTo(cell.r);
        } else if (!cell && p.wasTouch) this.setMap(false);
        return;
      }
      if (p.wasTouch && !this.paused && !this.g.over && !this.g.leaving && p.x > VIEW_W - 150 && p.y < 110) {
        this.setMap(true);
        return;
      } // on touch, tapping the small map opens the big one
      if (this.setOn) {
        const b = this.setBtns.find(inside);
        if (b) {
          b.fn();
          sfx('tick');
          this.refreshSettings();
        }
        return;
      }
      if (this.paused && inside(this.bookBtn)) {
        this.openBook();
        return;
      }
      if (this.paused && inside(this.setOpenBtn)) {
        this.openSettings(true);
        sfx('tick');
        return;
      }
      if (this.paused && this.invCur && this.invCur.id && inside(this.dropBtn)) {
        this.dropSelected();
        return;
      }
      if (!p.wasTouch || this.g.over || this.g.leaving) return;
      if (this.paused) this.setPaused(false);
      else if (Math.hypot(p.x - this.pauseBtn.x, p.y - this.pauseBtn.y) < this.pauseBtn.r + 10) this.setPaused(true);
    });
    this.paused = false;
    this.overOn = false;
    this.skipEscape = null;
    this.overReady = false;
    this.mapOn = false;
    this.mapCells = [];
    this.drawn = {} as HudCache;
    this.ready = true;
    this.events.once('shutdown', () => {
      this.ready = false;
    });
  }

  // Lines up the top-left counters. Called when a number changes width.
  layoutCounters() {
    let x = 16;
    for (const c of [this.cKey, this.cScrap, this.cEmp]) {
      c.icon.setPosition(x + 12, this.rowY);
      c.t.setPosition(x + 30, this.rowY);
      c.end = x + 30 + Math.max(14, c.t.width);
      x = c.end + 14;
    }
    const e = this.cEmp,
      gg = this.grazeG,
      pl = this.g && this.g.player;
    gg.clear();
    const gx = e.icon.x - 12,
      gw = even(e.end! - gx);
    gg.fillStyle(0x0b0e16, 1).fillRect(gx, this.rowY + 16, gw, 8);
    gg.fillStyle(0x1f3a4a, 1).fillRect(gx + 2, this.rowY + 18, gw - 4, 4);
    gg.fillStyle(0x7ef4ff, 1).fillRect(
      gx + 2,
      this.rowY + 18,
      even((gw - 4) * (pl ? Math.min(1, pl.graze / 22) : 0)),
      4,
    );
    this.gadX = e.end! + 18;
  }
  // the gadget in hand: its icon, and a bar that fills as it recharges
  drawGadget(pl: Player) {
    const g = this.gadG;
    g.clear();
    this.gadIcon.setVisible(!!pl.gadget);
    // the spare gadget sits above the box, small
    // (on touch screens the box sits under the hearts, so the spare goes to its right instead of above it)
    const onTouch = !!(this.g && this.g.inp && this.g.inp.touch);
    const sp = pl.gadget ? pl.gadget2 : null,
      gx = onTouch ? 76 : 26,
      gy = onTouch ? 98 : VIEW_H - 62 - 16;
    this.gad2Icon.setVisible(!!sp);
    this.gad2T.setVisible(!!sp);
    if (sp) {
      this.gad2Icon
        .setFrame(itemIcon(sp.id))
        .setPosition(gx, gy)
        .setAlpha(sp.cd <= 0 ? 1 : 0.4);
      const inp = this.g.inp;
      this.gad2T
        .setText(inp.touch ? 'spare' : inp.usingPad ? 'D-pad up: swap' : 'X: swap')
        .setPosition(gx + 18, gy)
        .setOrigin(0, 0.5);
    }
    if (!pl.gadget) {
      if (this.gadKey) this.gadKey.setVisible(false);
      return;
    }
    // bottom left corner, like the active item in the classics (on touch screens the move stick lives there, so it sits higher)
    const touch = this.g && this.g.inp && this.g.inp.touch;
    const x = 14,
      y = touch ? 84 : VIEW_H - 62,
      ready = pl.gadgetCd <= 0,
      p = ready ? 1 : 1 - pl.gadgetCd / pl.gadgetMax;
    panel(g, x, y, 44, 44, { alpha: 0.9, fill: 0x161b2a, border: ready ? 0xffd866 : 0x4a5470 });
    this.gadIcon
      .setFrame(itemIcon(pl.gadget))
      .setScale(3)
      .setPosition(x + 22, y + 22)
      .setAlpha(ready ? 1 : 0.4);
    g.fillStyle(0x0b0e16, 1).fillRect(x, y + 44, 44, 8);
    g.fillStyle(0x3a3020, 1).fillRect(x + 2, y + 46, 40, 4);
    g.fillStyle(0xffd76a, 1).fillRect(x + 2, y + 46, even(40 * p), 4);
    this.gadKey.setPosition(x + 50, y + 30);
    const kn = touch ? 'ITEM' : keyName('gadget').toUpperCase();
    if (this.gadKeyS !== kn) {
      this.gadKeyS = kn;
      this.gadKey.setText(kn);
    }
    this.gadKey.setVisible(true).setColor(ready ? GOLD : DIM);
  }

  // ---------------------------------------------------------------- messages
  toast(msg: string, color = INK) {
    const t = this.toastT;
    t.setPx(msg.length > 22 ? 2 : 4)
      .setText(msg)
      .setColor(color)
      .setAlpha(1)
      .setPosition(VIEW_W / 2, 190);
    this.tweens.killTweensOf(t);
    this.tweens.add({ targets: t, y: 196, duration: 120 });
    this.tweens.add({
      targets: t,
      alpha: 0,
      delay: Math.max(1500, Math.min(4200, 700 + msg.length * 45)),
      duration: 400,
    });
  }
  /**
   * A boss walks in: a dark band closes over the middle of the screen, its picture slides in from the left and
   * its name from the right. The fight waits for the two seconds this takes.
   */
  bossCard(name: string, title: string, kicker: string, frame: string, tint: number) {
    const W = VIEW_W,
      key = 'logo_boss_' + name.replace(/\W/g, '');
    logoTexture(
      this,
      key,
      name.toUpperCase(),
      3,
      ['#fff0f4', '#ffd0dc', '#ffa8c0', '#ff84a6', '#f0628c', '#d04672', '#a8305a'],
      ['#fff6f9', '#4a1026', '#6a1a36'],
    );
    const css = '#' + tint.toString(16).padStart(6, '0');
    const band = this.add.graphics().setPosition(0, 270).setDepth(600);
    band.fillStyle(0x07090f, 0.92).fillRect(0, -76, W, 152);
    band.fillStyle(tint, 0.1).fillRect(0, -76, W, 152);
    band.fillStyle(tint, 1).fillRect(0, -76, W, 3).fillRect(0, 73, W, 3);
    band.setScale(1, 0);
    const shade = this.add
      .image(-190, 276, 'atlas', frame)
      .setScale(5)
      .setTintFill(0x000000)
      .setAlpha(0.5)
      .setDepth(601);
    const pic = this.add.image(-200, 268, 'atlas', frame).setScale(5).setDepth(602);
    const logo = this.add
      .image(W + 40, 264, key)
      .setOrigin(0, 0.5)
      .setScale(3)
      .setDepth(602);
    const lx = Math.min(410, W - 24 - logo.displayWidth);
    const kick = this.txt(lx, 212, kicker, { outline: false, color: css }).setAlpha(0).setDepth(602);
    const sub = this.txt(lx, 306, title, { px: 2, outline: false, color: '#ffe4ec' }).setAlpha(0).setDepth(602);
    const all = [band, shade, pic, logo, kick, sub];
    this.tweens.add({ targets: band, scaleY: 1, duration: 160, ease: 'Cubic.easeOut' });
    this.tweens.add({ targets: pic, x: 200, duration: 300, delay: 90, ease: 'Cubic.easeOut' });
    this.tweens.add({ targets: shade, x: 210, duration: 300, delay: 90, ease: 'Cubic.easeOut' });
    this.tweens.add({ targets: logo, x: lx, duration: 300, delay: 170, ease: 'Cubic.easeOut' });
    this.tweens.add({ targets: [kick, sub], alpha: 1, duration: 200, delay: 430 });
    // while it holds, the picture drifts on a little, so the card never sits dead still
    this.tweens.add({ targets: [pic, shade], x: '+=24', duration: 2300, delay: 400 });
    this.time.delayedCall(2750, () => {
      this.tweens.add({ targets: [pic, shade], x: -220, duration: 200, ease: 'Cubic.easeIn' });
      this.tweens.add({ targets: [logo, kick, sub], x: W + 40, duration: 200, ease: 'Cubic.easeIn' });
      this.tweens.add({
        targets: band,
        scaleY: 0,
        duration: 180,
        delay: 120,
        onComplete: () => all.forEach((o) => o.destroy()),
      });
    });
  }
  /**
   * Puts the letter in the middle of its yellow key. The two fonts leave different room around a letter, so
   * this goes by the pixels the letter really has, not by the size of its picture.
   */
  placeKey(cx: number, cy: number) {
    const k = this.keyCap,
      src = k.ptex,
      id = src.width + 'x' + src.height;
    if (this.keyInk?.id !== id) {
      let x0 = src.width,
        x1 = -1,
        y0 = src.height,
        y1 = -1;
      try {
        const d = src.context.getImageData(0, 0, src.width, src.height).data;
        for (let y = 0; y < src.height; y++)
          for (let x = 0; x < src.width; x++)
            if (d[(y * src.width + x) * 4 + 3] > 40) {
              x0 = Math.min(x0, x);
              x1 = Math.max(x1, x);
              y0 = Math.min(y0, y);
              y1 = Math.max(y1, y);
            }
      } catch (e) {
        /* no pixels to read: fall back to the middle of the picture */
      }
      if (x1 < 0) [x0, x1, y0, y1] = [0, src.width - 1, 0, src.height - 1];
      this.keyInk = { id, x: (x0 + x1 + 1) / 2, y: (y0 + y1 + 1) / 2 };
    }
    k.setPosition(cx - this.keyInk.x * k.scaleX, cy - this.keyInk.y * k.scaleY).setVisible(true);
  }
  banner(title: string, sub?: string | null, color = COPPER, icon: string | null = null, urgent = false) {
    if (urgent) {
      // boss and ending banners jump the queue
      this.banQueue.length = 0;
      this.banBusy = false;
      this.tweens.killTweensOf([this.banG, this.banTitle, this.banSub, this.banIcon]);
    }
    // the same banner again while it is showing or waiting adds nothing: drop it
    const key = title + '|' + (sub || '');
    if ((this.banBusy && this.banNow === key) || this.banQueue.some((b) => b.title + '|' + (b.sub || '') === key))
      return;
    this.banQueue.push({ title, sub, color, icon });
    if (!this.banBusy) this.nextBanner();
  }
  nextBanner() {
    const b = this.banQueue.shift();
    if (!b) {
      this.banBusy = false;
      return;
    }
    this.banBusy = true;
    this.banNow = b.title + '|' + (b.sub || '');
    const W = VIEW_W,
      col = Phaser.Display.Color.HexStringToColor(b.color).color;
    this.banTitle
      .setPx(b.title.length > 24 ? 2 : 4)
      .setText(b.title)
      .setColor(b.color);
    this.banSub.setText(b.sub || '');
    const iw = b.icon ? 44 : 0;
    const bw = even(Math.min(760, Math.max(320, this.banTitle.width + iw + 64, this.banSub.width + 48))),
      bx = even(W / 2 - bw / 2);
    const bh = even(58 + (b.sub ? this.banSub.height + 6 : 0));
    this.banG.clear();
    this.banG.y = 0;
    panel(this.banG, bx, 70, bw, bh, { alpha: 0.92, border: col, hi: 0x1c2233 });
    this.banG.fillStyle(col, 1).fillRect(bx + 4, 70 + bh - 6, bw - 8, 2);
    this.banTitle.setPosition(even(W / 2 + iw / 2), 98);
    this.banSub.setPosition(W / 2, 124);
    const parts: (Graphics | Image)[] = [this.banG, this.banTitle, this.banSub];
    if (b.icon) {
      this.banIcon.setFrame(b.icon).setPosition(even(this.banTitle.x - this.banTitle.width / 2 - 24), 98);
      parts.push(this.banIcon);
    } else this.banIcon.setAlpha(0);
    for (const o of parts) o.y -= 8;
    this.tweens.add({ targets: parts, y: '+=8', duration: 160, ease: 'Cubic.easeOut' });
    this.tweens.add({ targets: parts, alpha: 1, duration: 120 });
    this.tweens.add({
      targets: parts,
      alpha: 0,
      delay: Math.max(this.banQueue.length ? 1500 : 2300, Math.min(4200, 1100 + (b.sub || '').length * 36)),
      duration: 300,
      onComplete: () => this.nextBanner(),
    });
  }
  /** The whole screen flashes a colour and fades. */
  flash(color: number, alpha = 0.3, dur = 450) {
    this.flashR.setFillStyle(color).setAlpha(alpha);
    this.tweens.killTweensOf(this.flashR);
    this.tweens.add({ targets: this.flashR, alpha: 0, duration: dur, ease: 'Quad.easeOut' });
  }
  hurtFlash() {
    this.hurt.setAlpha(0.9);
    this.tweens.killTweensOf(this.hurt);
    this.tweens.add({ targets: this.hurt, alpha: 0, duration: 500 });
  }

  // ---------------------------------------------------------------- slot machine
  buildSlot() {
    const W = VIEW_W,
      c = this.add
        .container(W / 2, 150)
        .setDepth(50)
        .setVisible(false);
    const g = this.add.graphics();
    panel(g, -172, -92, 344, 184, { alpha: 0.96, border: 0xffc93c, u: 4 });
    g.fillStyle(0x5a3a8a, 1).fillRect(-160, -80, 320, 32);
    g.fillStyle(0x8c5cc4, 1).fillRect(-160, -80, 320, 2);
    g.fillStyle(0x3a2460, 1).fillRect(-160, -50, 320, 2);
    c.add(g);
    c.add(this.txt(0, -64, 'LUCKY LATHE', { px: 4, color: '#ffd866' }).setOrigin(0.5));
    this.reels = [];
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * 96;
      const w = this.add.graphics();
      panel(w, x - 40, -40, 80, 80, { fill: 0xf4ead2, alpha: 1, border: 0x9c5429 });
      w.fillStyle(0xcdbd9c, 1).fillRect(x - 36, 30, 72, 6);
      w.fillStyle(0xffffff, 1).fillRect(x - 36, -38, 72, 2);
      c.add(w);
      const s = this.add.image(x, 0, 'atlas', 'sym_coin').setScale(4);
      c.add(s);
      this.reels.push(s);
    }
    this.slotMsg = this.txt(0, 66, '', { outline: false }).setOrigin(0.5);
    c.add(this.slotMsg);
    this.slotC = c;
  }
  slotSpin(res: SlotResult, done: () => void) {
    const c = this.slotC;
    this.tweens.killTweensOf(c);
    c.setVisible(true).setAlpha(1).setY(142);
    this.tweens.add({ targets: c, y: 150, duration: 140, ease: 'Cubic.easeOut' });
    this.slotMsg.setText('3 alike: jackpot   ·   2 alike: small prize').setColor(DIM);
    const stopped = [false, false, false];
    const ev = this.time.addEvent({
      delay: 60,
      loop: true,
      callback: () => {
        this.reels.forEach((s, i) => {
          if (stopped[i]) return;
          s.setFrame('sym_' + SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)]);
          s.y = -14;
          this.tweens.add({ targets: s, y: 8, duration: 58 });
        });
        sfx('tick');
      },
    });
    this.reels.forEach((s, i) => {
      this.time.delayedCall(750 + i * 560 + (i === 2 && res.reels[0] === res.reels[1] ? 500 : 0), () => {
        stopped[i] = true;
        this.tweens.killTweensOf(s);
        s.setFrame('sym_' + res.reels[i]);
        s.y = -8;
        this.tweens.add({ targets: s, y: 0, duration: 160, ease: 'Bounce.easeOut' });
        sfx('stop');
        if (i === 2) {
          ev.remove();
          this.time.delayedCall(300, () => {
            const win = res.kind !== 'none' && res.sym !== 'skull';
            this.slotMsg
              .setText(
                res.kind === 'triple'
                  ? res.sym === 'skull'
                    ? 'THREE SKULLS…'
                    : 'JACKPOT!'
                  : res.kind === 'pair'
                    ? res.sym === 'skull'
                      ? 'Skulls. Ouch.'
                      : 'A pair!'
                    : 'Nothing. Spin again?',
              )
              .setColor(res.kind === 'none' ? DIM : win ? '#ffd866' : '#ff7aa8');
            if (res.kind !== 'none')
              this.reels.forEach((r2, j) => {
                if (res.reels[j] === res.sym)
                  this.tweens.add({ targets: r2, y: -6, duration: 140, yoyo: true, repeat: 2 });
              });
            done();
            this.tweens.add({
              targets: c,
              alpha: 0,
              delay: 1300,
              duration: 250,
              onComplete: () => c.setVisible(false),
            });
          });
        }
      });
    });
  }

  // ---------------------------------------------------------------- pause
  // Pause and inventory are one screen: icons first, words only for the thing you point at.
  buildPause() {
    const W = VIEW_W,
      H = VIEW_H,
      c = this.add.container(0, 0).setDepth(100).setVisible(false);
    const g = this.add.graphics();
    g.fillStyle(0x070910, 0.95).fillRect(0, 0, W, H);
    g.fillStyle(0x9c5429, 1).fillRect(32, 76, W - 64, 2);
    c.add(g);
    this.pauseC = c;
    const T = (x: number, y: number, s: string, o?: PTextOptions) => {
      const t = this.txt(x, y, s, Object.assign({ outline: false }, o));
      c.add(t);
      return t;
    };
    logoTexture(this, 'logo_pause', 'INVENTORY', 3);
    c.add(this.add.image(32, 26, 'logo_pause').setOrigin(0).setScale(2));
    this.setOpenBtn = { x: W - 32 - 150, y: 34, w: 150, h: 30 };
    panel(g, this.setOpenBtn.x, this.setOpenBtn.y, 150, 30, { alpha: 1, fill: 0x1c2233, border: 0xffd866 });
    T(W - 32 - 75, 49, 'SETTINGS', { color: GOLD }).setOrigin(0.5);
    this.bookBtn = { x: W - 32 - 150 - 8 - 196, y: 34, w: 196, h: 30 };
    panel(g, this.bookBtn.x, this.bookBtn.y, this.bookBtn.w, 30, { alpha: 1, fill: 0x1c2233, border: 0x7ef4ff });
    this.bookBtnT = T(this.bookBtn.x + 98, 49, '', { color: '#7ef4ff' }).setOrigin(0.5);
    this.resumeT = T(this.bookBtn.x - 14, 50, '', { color: DIM }).setOrigin(1, 0.5);
    this.bagG = this.add.graphics();
    c.add(this.bagG);
    this.bagIcons = [];
    this.invSlots = [];
    this.invSel = null;
    this.bagGunsL = T(32, 92, 'GUNS', { color: GOLD });
    this.invItemsL = T(32, 0, 'ITEMS', { color: GOLD });
    this.invEmpty = T(32, 0, '', { color: DIM });
    this.invCombL = T(32, 0, 'COMBOS', { color: '#7ef4ff' });
    this.invCombN = T(120, 0, '', { color: DIM });
    this.invChipT = [];
    for (let i = 0; i < 10; i++) this.invChipT.push(T(0, 0, '', { color: '#7ef4ff' }));
    // details of the thing under the pointer
    const DX = 626;
    panel(g, DX - 14, 92, W - 32 - DX + 14, 386, { alpha: 1, fill: 0x10141f, border: 0x3a4460 });
    this.dIcon = this.add.image(DX + 30, 138, 'atlas', 'key').setScale(4);
    c.add(this.dIcon);
    this.dName = T(DX + 76, 118, '');
    this.dRar = T(DX + 76, 140, '', { color: DIM });
    this.dDesc = T(DX, 186, '', { wrap: 284 });
    this.dComboL = T(DX, 0, 'COMBOS', { color: '#7ef4ff' });
    this.dCombo = [];
    for (let i = 0; i < 6; i++)
      this.dCombo.push({ a: T(DX, 0, ''), b: T(DX + 14, 0, '', { wrap: 270, color: '#bdf6ff' }) });
    this.ctrlLine = T(32, H - 36, '', { color: DIM });
    // drop the gun, item or gadget you are pointing at
    this.dropBtn = { x: DX, y: 442, w: 96, h: 26 };
    this.dropG = this.add.graphics();
    c.add(this.dropG);
    panel(this.dropG, this.dropBtn.x, this.dropBtn.y, this.dropBtn.w, this.dropBtn.h, {
      alpha: 1,
      fill: 0x2a1820,
      border: 0xff7aa8,
    });
    this.dropT = T(DX + 48, 455, 'DROP', { color: '#ff7aa8' }).setOrigin(0.5);
    this.dropHint = T(DX + 108, 455, 'Leaves it on the floor', { color: DIM }).setOrigin(0, 0.5);
    this.invCur = null;
  }
  /** Drops what the inventory is showing next to the player. */
  dropSelected() {
    const sl = this.invCur;
    if (!sl || !sl.id) return;
    const why = this.g.dropFromBag(sl.id);
    if (why) {
      sfx('deny');
      this.dropHint.setText(why).setColor('#ff7aa8');
      return;
    }
    sfx('swap');
    this.refreshPause();
  }
  refreshPause() {
    const pl = this.g.player,
      g = this.bagG;
    g.clear();
    this.resumeT.setText(keyName('inv') + ' or Esc: back      ' + keyName('map') + ': map');
    this.bookBtnT.setText(this.g.creative ? keyName('book') + ':  PICK LIST' : bookLine());
    this.ctrlLine.setText(
      moveName() +
        ' move    ' +
        keyName('roll') +
        ' roll    ' +
        keyName('gadget') +
        ' gadget    ' +
        keyName('use') +
        ' use    ' +
        keyName('reload') +
        ' reload    ' +
        keyName('emp') +
        ' EMP    ' +
        keyName('next') +
        ' next gun',
    );
    this.invSlots = [];
    let n = 0;
    const icon = (frame: string, x: number, y: number, sc: number) => {
      let im = this.bagIcons[n];
      if (!im) {
        im = this.add.image(0, 0, 'atlas', frame);
        this.pauseC.add(im);
        this.bagIcons.push(im);
      }
      n++;
      return im.setFrame(frame).setPosition(x, y).setScale(sc).setVisible(true);
    };
    const inCombo = (id: string) => [...pl.combos].some((cid) => COMBOS[cid].req.includes(id));
    const slot = (id: string, x: number, y: number, cur: boolean) => {
      panel(g, x, y, 44, 44, { alpha: 1, fill: cur ? 0x2c3350 : 0x161b2a, border: RARITY[itemRarity(id)].color });
      icon(itemIcon(id), x + 22, y + 22, 2);
      if (inCombo(id)) {
        g.fillStyle(0x0b0e16, 1).fillRect(x + 30, y + 2, 12, 11);
        g.fillStyle(0x7ef4ff, 1).fillTriangle(x + 36, y + 4, x + 32, y + 11, x + 40, y + 11);
      } // blue arrow: part of a combo
      this.invSlots.push({ key: id, id, x, y, w: 44, h: 44 });
    };
    let y = 114;
    pl.guns.forEach((gun, i) => slot(gun.id, 32 + (i % 11) * 50, y + Math.floor(i / 11) * 50, i === pl.cur));
    y += Math.ceil(pl.guns.length / 11) * 50 + 12;
    this.invItemsL.setPosition(32, y);
    y += 22;
    const bag = (pl.gadget ? [pl.gadget] : []).concat(
      pl.gadget2 ? [pl.gadget2.id] : [],
      pl.bench.map((b) => b.id),
      pl.items,
    ); // the gadget sits first, with a gold frame
    bag.forEach((id, i) => slot(id, 32 + (i % 11) * 50, y + Math.floor(i / 11) * 50, id === pl.gadget));
    this.invEmpty.setText(bag.length ? '' : 'None yet. Chests and the shop have them.').setPosition(32, y + 2);
    y += bag.length ? Math.ceil(bag.length / 11) * 50 + 12 : 34;
    this.invCombL.setPosition(32, y);
    const on = Object.keys(COMBOS).filter((id) => pl.combos.has(id));
    const forms = [...pl.forms].map((f) => FORMS[f].name);
    this.invCombN
      .setText(
        on.length +
          ' of ' +
          Object.keys(COMBOS).length +
          ' found' +
          (forms.length ? '      Form:  ' + forms.join(', ') : ''),
      )
      .setPosition(120, y);
    y += 24;
    this.invChipT.forEach((t, i) => {
      const id = on[i];
      if (!id) {
        t.setText('');
        return;
      }
      const cb = COMBOS[id],
        x = 32 + (i % 2) * 280,
        cy = y + Math.floor(i / 2) * 30;
      panel(g, x, cy, 272, 26, { alpha: 1, fill: 0x11202c, border: 0x2aa3c4 });
      icon(itemIcon(cb.req[0]), x + 18, cy + 13, 1);
      icon(itemIcon(cb.req[1]), x + 52, cy + 13, 1);
      g.fillStyle(0x7ef4ff, 1)
        .fillRect(x + 32, cy + 12, 6, 2)
        .fillRect(x + 34, cy + 10, 2, 6);
      t.setText(cb.name).setPosition(x + 72, cy + 6);
      this.invSlots.push({ key: 'c:' + id, combo: id, x, y: cy, w: 272, h: 26 });
    });
    for (let i = n; i < this.bagIcons.length; i++) this.bagIcons[i].setVisible(false);
    this.invSel = null;
    this.showDetail(this.invSlots[pl.cur] || this.invSlots[0]);
  }
  // fills the box on the right for one gun, item or combo
  showDetail(sl: InvSlot | undefined) {
    if (!sl || sl.key === this.invSel) return;
    this.invSel = sl.key;
    this.invCur = sl;
    const canDrop = !!sl.id;
    this.dropG.setVisible(canDrop);
    this.dropT.setVisible(canDrop);
    this.dropHint.setVisible(canDrop).setText('Leaves it on the floor').setColor(DIM);
    const pl = this.g.player;
    let list: string[] = [],
      y = 0;
    if (sl.combo) {
      const cb = COMBOS[sl.combo];
      this.dIcon.setVisible(false);
      this.dName.setText(cb.name).setColor('#7ef4ff').setPosition(626, 118);
      this.dRar.setText('Combo:  ' + cb.req.map(itemName).join('  +  ')).setPosition(626, 140);
      this.dDesc.setText(cb.desc).setPosition(626, 172);
      this.dComboL.setText('');
    } else {
      const id = sl.id!,
        def: { name: string; desc: string; use?: boolean } = GUNS[id] || ITEMS[id],
        R = RARITY[itemRarity(id)];
      this.dIcon
        .setVisible(true)
        .setFrame(itemIcon(id))
        .setScale(GUNS[id] ? 3 : 4);
      this.dName.setText(def.name).setColor(R.css).setPosition(702, 118);
      this.dRar
        .setText(
          (ITEMS[id] && ITEMS[id].curse ? 'Cursed ' + R.name.toLowerCase() : R.name) +
            (GUNS[id] ? ' gun' : def.use ? ' gadget   [' + keyName('gadget') + ']' : ' item'),
        )
        .setColor(ITEMS[id] && ITEMS[id].curse ? '#e07aff' : DIM)
        .setPosition(702, 140);
      // the family it belongs to: three from one family transform you
      const fam = formOf(id),
        got = fam ? FORMS[fam].of.filter((x) => pl.has(x)).length : 0;
      this.dDesc
        .setText(
          def.desc + (fam ? '\n\n' + FORMS[fam].name + ' set:  ' + Math.min(got, FORM_NEED) + ' of ' + FORM_NEED : ''),
        )
        .setPosition(626, 186);
      y = 186 + this.dDesc.height + 20;
      list = Object.keys(COMBOS)
        .filter((c) => COMBOS[c].req.includes(id))
        .sort((a, b) => (pl.combos.has(b) ? 1 : 0) - (pl.combos.has(a) ? 1 : 0))
        .slice(0, 6);
      this.dComboL.setText(list.length ? 'COMBOS' : '').setPosition(626, y);
      y += 22;
    }
    this.dCombo.forEach(({ a, b }, i) => {
      const cid = list[i];
      if (!cid) {
        a.setText('');
        b.setText('');
        return;
      }
      const cb = COMBOS[cid],
        has = pl.combos.has(cid),
        other = cb.req.find((r) => r !== sl.id);
      a.setText(has ? '● ' + cb.name : '○ with ' + itemName(other!))
        .setColor(has ? '#7ef4ff' : '#c9b78f')
        .setPosition(626, y);
      y += 18;
      b.setText(has ? cb.desc : '').setPosition(640, y);
      if (has) y += b.height + 8;
    });
  }
  /** Opens the collection book over the inventory. */
  openBook(fromGame = false) {
    if (this.book) return;
    sfx('tick');
    const g = this.g,
      leave = () => {
        this.setPaused(false);
        setIntensity(0);
        this.scene.stop('Game');
        this.scene.start('Title'); // this also stops the HUD
      };
    this.book = openBook(
      this,
      () => {
        this.book = null;
        if (fromGame && this.paused) this.setPaused(false);
      },
      g.creative ? g.testTools(leave) : undefined,
    );
  }
  setPaused(on: boolean) {
    this.paused = on;
    if (!on && this.book) this.book.close();
    if (!on) this.openSettings(false);
    if (on) {
      this.refreshPause();
      this.scene.pause('Game');
    } else this.scene.resume('Game');
    this.pauseC.setVisible(on);
  }

  // ---------------------------------------------------------------- big map
  buildMap() {
    const W = VIEW_W,
      H = VIEW_H,
      c = this.add.container(0, 0).setDepth(105).setVisible(false);
    const g = this.add.graphics();
    g.fillStyle(0x070910, 0.95).fillRect(0, 0, W, H);
    g.fillStyle(0x9c5429, 1).fillRect(32, 76, W - 64, 2);
    c.add(g);
    logoTexture(this, 'logo_map', 'MAP', 3);
    c.add(this.add.image(32, 26, 'logo_map').setOrigin(0).setScale(2));
    const T = (x: number, y: number, s2: string, o?: PTextOptions) => {
      const t = this.txt(x, y, s2, Object.assign({ outline: false }, o));
      c.add(t);
      return t;
    };
    this.mapHint = T(W - 32, 50, '', { color: DIM }).setOrigin(1, 0.5);
    // what the colours and marks mean, in one line under the heading
    let lx = 178;
    const key = (draw: (x: number, y: number) => void, word: string) => {
      draw(lx, 50);
      const t = T(lx + 18, 50, word, { color: DIM }).setOrigin(0, 0.5);
      lx += 18 + t.width + 16;
    };
    const box = (col: number) => (x: number, y: number) => {
      g.fillStyle(col, 1).fillRect(x, y - 6, 14, 12);
      g.fillStyle(0x232b40, 1).fillRect(x + 2, y - 4, 10, 8);
    };
    key(box(ROOM_COL.combat), 'Room');
    key(box(ROOM_COL.shop), 'Shop');
    key(box(ROOM_COL.treasure), 'Chest');
    key(box(ROOM_COL.game), 'Game');
    key(box(ROOM_COL.bonus), 'Ambush');
    key(box(ROOM_COL.boss), 'Boss');
    key((x, y) => {
      g.fillStyle(0x8cf08a, 1);
      for (let i = 0; i < 3; i++) g.fillRect(x + 1 + i * 2, y - 1 + i * 2, 2, 4);
      for (let i = 0; i < 5; i++) g.fillRect(x + 5 + i * 2, y + 3 - i * 2, 2, 4);
    }, 'Cleared');
    key((x, y) => c.add(this.txt(x + 7, y, '?', { outline: false, color: DIM }).setOrigin(0.5)), 'Not seen');
    this.mapMsg = T(W / 2, H - 40, '', { color: GOLD }).setOrigin(0.5);
    this.mapLegend = T(W / 2 + 10, H - 64, 'You can jump to rooms with this mark.   Dim rooms: clear them first.', {
      color: '#7ef4ff',
    }).setOrigin(0.5);
    this.mapG = this.add.graphics();
    c.add(this.mapG);
    this.mapHover = this.add.graphics();
    c.add(this.mapHover);
    this.mapLab = [];
    for (let i = 0; i < 16; i++) this.mapLab.push(T(0, 0, '').setOrigin(0.5, 0));
    this.mapIcons = [];
    for (let i = 0; i < 16; i++) {
      const im = this.add.image(0, 0, 'atlas', 'key').setVisible(false);
      c.add(im);
      this.mapIcons.push(im);
    }
    this.mapC = c;
  }
  canJump(r: Room) {
    const g = this.g;
    return r.visited && r.state === 'cleared' && r !== g.curRoom && !g.activeRoom;
  }
  setMap(on: boolean) {
    this.mapOn = on;
    this.mapC.setVisible(on);
    if (on) {
      this.scene.pause('Game');
      this.drawMap();
    } else this.scene.resume('Game');
  }
  drawMap() {
    const g = this.g,
      L = g.level,
      mg = this.mapG,
      W = VIEW_W,
      H = VIEW_H;
    mg.clear();
    this.mapHover.clear();
    this.mapSel = null;
    const cw = Math.min(130, Math.floor((W - 120) / L.GW)),
      ch = Math.min(86, Math.floor((H - 190) / L.GH));
    // centred on the part of the grid this level really uses
    const xs = L.rooms.map((r) => r.cx),
      ys = L.rooms.map((r) => r.cy);
    const x0 = Math.min(...xs),
      x1 = Math.max(...xs) + 1,
      y0 = Math.min(...ys),
      y1 = Math.max(...ys) + 1;
    const ox = Math.round((W - (x1 - x0) * cw) / 2) - x0 * cw,
      oy = 100 + Math.round((H - 190 - (y1 - y0) * ch) / 2) - y0 * ch;
    this.mapHint.setText(keyName('map') + ' or Esc: close');
    this.mapMsg
      .setText(
        g.activeRoom
          ? 'Finish the fight first. You cannot jump during a fight.'
          : 'Click a room you have cleared to jump there.',
      )
      .setColor(g.activeRoom ? '#ff9abb' : GOLD);
    this.mapCells = [];
    // the jump mark, next to the line that explains it
    const mark = (cx: number, cy: number) => {
      mg.fillStyle(0x0b0e16, 1).fillRect(cx - 7, cy - 7, 14, 14);
      mg.fillStyle(0x7ef4ff, 1);
      mg.fillRect(cx - 1, cy - 5, 2, 2)
        .fillRect(cx - 3, cy - 3, 6, 2)
        .fillRect(cx - 5, cy - 1, 10, 2);
      mg.fillRect(cx - 3, cy + 1, 6, 2).fillRect(cx - 1, cy + 3, 2, 2);
    };
    this.mapLegend.setVisible(!g.activeRoom);
    if (!g.activeRoom) mark(this.mapLegend.x - this.mapLegend.width / 2 - 14, this.mapLegend.y);
    mg.fillStyle(0x5a6680, 1);
    for (const r of L.rooms) {
      if (!r.seen) continue;
      const x = ox + r.cx * cw + cw / 2,
        y = oy + r.cy * ch + ch / 2;
      for (const id of r.links) {
        const o = L.rooms[id];
        if (!o.seen || o.id < r.id || (!r.visited && !o.visited)) continue;
        const x2 = ox + o.cx * cw + cw / 2,
          y2 = oy + o.cy * ch + ch / 2;
        if (y2 === y) mg.fillRect(Math.min(x, x2), y - 2, Math.abs(x2 - x), 4);
        else mg.fillRect(x - 2, Math.min(y, y2), 4, Math.abs(y2 - y));
      }
    }
    const NAME: Record<RoomType, string> = {
      start: 'START',
      shop: 'SHOP',
      treasure: 'CHEST',
      boss: 'BOSS',
      bonus: 'AMBUSH',
      combat: '',
      game: 'GAME ROOM',
      secret: 'HIDDEN ROOM',
      trap: 'LASER VAULT',
    };
    let n = 0;
    for (const r of L.rooms) {
      if (!r.seen) continue;
      const w = cw - 26,
        h = ch - 30,
        x = even(ox + r.cx * cw + 13),
        y = even(oy + r.cy * ch + 8);
      const kn = r.visited || r.known;
      const col = kn ? ROOM_COL[r.type] : 0x4a5470,
        done = r.visited && r.state === 'cleared',
        can = this.canJump(r),
        here = r === g.curRoom;
      if (r === g.curRoom) mg.fillStyle(0xffffff, 1).fillRect(x - 4, y - 4, w + 8, h + 8);
      panel(mg, x, y, w, h, { alpha: 1, fill: !r.visited ? 0x141926 : done ? 0x232b40 : 0x3a2030, border: col });
      // a picture says what the room is: you, a coin for the shop, a chest, the boss, an enemy for an ambush
      const t = this.mapLab[n],
        im = this.mapIcons[n];
      n++;
      const mx = x + w / 2,
        my = y + h / 2;
      let frame: string | null = null,
        sc = 2;
      if (r === g.curRoom) frame = 'bot_i0';
      else if (!kn) frame = null;
      else if (r.type === 'shop') frame = 'scrap_ic';
      else if (r.type === 'treasure' || r.type === 'secret' || r.type === 'trap') frame = 'chest_common_c';
      else if (r.type === 'game') {
        frame = r.game === 'claw' ? 'claw1' : r.game === 'range' ? 'target0' : 'tester0';
        if (r.game === 'press') sc = 1;
      } else if (r.type === 'boss') {
        frame = ENEMIES[bossFor(g.floor, g.bossOrder)].frames[0];
        sc = 1;
      } else if (r.type === 'bonus' && !done && r.visited) frame = 'scut0';
      else if (r.visitor && done) {
        frame = 'npc_' + r.visitor; // someone is waiting in this room
        sc = 1;
      }
      if (im) {
        im.setVisible(!!frame);
        // rooms you cannot jump to are dimmed
        if (frame)
          im.setFrame(frame)
            .setScale(sc)
            .setPosition(mx, my)
            .setAlpha(can || here ? 1 : 0.4);
      }
      if (t)
        t.setText(!frame && !kn ? '?' : '')
          .setColor(DIM)
          .setPosition(mx, my - 7);
      if (!frame && done) {
        // a cleared room with nothing special: a green tick
        mg.fillStyle(0x8cf08a, 1);
        for (let i = 0; i < 4; i++) mg.fillRect(mx - 8 + i * 2, my - 2 + i * 2, 2, 4);
        for (let i = 0; i < 7; i++) mg.fillRect(mx + i * 2, my + 4 - i * 2, 2, 4);
      }
      if (can) {
        // a bright edge and the jump mark in the corner
        mg.lineStyle(2, 0x7ef4ff, 1).strokeRect(x - 1, y - 1, w + 2, h + 2);
        mark(x + w - 3, y + 3);
      } else if (!here) mg.fillStyle(0x070910, 0.5).fillRect(x, y, w, h);
      this.mapCells.push({
        r,
        x,
        y,
        w,
        h,
        name:
          r === g.curRoom
            ? 'You are here'
            : !r.visited
              ? 'Not visited yet.  Walk there first.'
              : (NAME[r.type] ? NAME[r.type][0] + NAME[r.type].slice(1).toLowerCase() : 'Room') +
                (done
                  ? g.activeRoom
                    ? '.  No jumping during a fight.'
                    : ''
                  : ', not cleared.  Clear it to jump here.'),
      });
    }
    for (let i = n; i < this.mapLab.length; i++) {
      this.mapLab[i].setText('');
      this.mapIcons[i].setVisible(false);
    }
    this.mapBase = this.mapMsg.str;
  }
  hoverMap() {
    const p = this.pointer(),
      cell = this.mapCells.find((o) => p.x >= o.x && p.x < o.x + o.w && p.y >= o.y && p.y < o.y + o.h);
    if (cell === this.mapSel) return;
    this.mapSel = cell;
    this.mapHover.clear();
    const ok = cell && this.canJump(cell.r);
    // the name only shows for the room you point at
    this.mapMsg.setText(cell ? cell.name + (ok ? '.  Click to jump here.' : '') : this.mapBase);
    if (ok) this.mapHover.lineStyle(2, 0xffd866, 1).strokeRect(cell.x - 3, cell.y - 3, cell.w + 6, cell.h + 6);
  }

  /** The score and the clock of a game room, where the boss bar would be. */
  drawPlay() {
    const p = this.g.play;
    this.gameT.setVisible(!!p);
    this.gameN.setVisible(!!p);
    this.countT.setVisible(!!p && p.wait > 0);
    if (!p) return;
    const G = GAMES[p.kind],
      range = p.kind === 'range',
      col = parseInt(G.color.slice(1), 16);
    if (p.wait > 0) this.countT.setText(String(Math.ceil(p.wait / 0.8))).setColor(G.color);
    // the prize you have in hand if it ended now, and what the next one takes
    const prize = range ? rangePrize(p.score) : pressPrize(p.strikes),
      next = range ? RANGE_PRIZES.filter(([need]) => p.score < need).pop() : null;
    this.gameT
      .setText(range ? p.score + (p.score === 1 ? ' POINT' : ' POINTS') : 'HITS  ' + p.strikes + ' / 3')
      .setColor(prize ? RARITY[prize].css : INK);
    this.gameN
      .setText(
        next
          ? RARITY[next[1]].chest + ' at ' + next[0]
          : range
            ? 'Top prize!'
            : prize
              ? 'Hold on for a ' + RARITY[prize].chest
              : '',
      )
      .setColor(DIM);
    const bw = 300,
      x = VIEW_W / 2 - bw / 2,
      y = VIEW_H - 42,
      fw = even(bw * Math.max(0, Math.min(1, p.t / p.total))),
      bg = this.bossG;
    bg.fillStyle(0x0b0e16, 1).fillRect(x - 4, y - 4, bw + 8, 16);
    bg.fillStyle(0x232b40, 1).fillRect(x, y, bw, 8);
    bg.fillStyle(p.t < 5 ? 0xff5a6a : col, 1).fillRect(x, y, fw, 8);
    bg.fillStyle(0xffffff, 0.35).fillRect(x, y, fw, 2);
  }

  // ---------------------------------------------------------------- settings
  buildSettings() {
    const W = VIEW_W,
      H = VIEW_H,
      c = this.add.container(0, 0).setDepth(120).setVisible(false);
    const g = this.add.graphics();
    g.fillStyle(0x070910, 1).fillRect(0, 0, W, H);
    g.fillStyle(0x9c5429, 1).fillRect(32, 76, W - 64, 2);
    const bg = this.add.graphics();
    c.add([g, bg]);
    const T = (x: number, y: number, s: string, o?: PTextOptions) => {
      const t = this.txt(x, y, s, Object.assign({ outline: false }, o));
      c.add(t);
      return t;
    };
    logoTexture(this, 'logo_set', 'SETTINGS', 3);
    c.add(this.add.image(32, 26, 'logo_set').setOrigin(0).setScale(2));
    this.setBtns = [];
    this.setG = bg;
    this.grabId = null;
    const btn = (x: number, y: number, w: number, h: number, label: string, fn: () => void, on?: () => boolean) => {
      const b: SetBtn = { x, y, w, h, fn, on, t: T(x + w / 2, y + h / 2, label).setOrigin(0.5) };
      this.setBtns.push(b);
      return b;
    };

    T(32, 92, 'KEYS', { color: GOLD });
    T(92, 92, 'Click a key, then press the new one.', { color: DIM });
    ACTIONS.forEach(([id, name], i) => {
      const x = 32 + (i < 8 ? 0 : 252),
        y = 116 + (i % 8) * 25;
      T(x, y + 12, name).setOrigin(0, 0.5);
      const b = btn(
        x + 132,
        y,
        104,
        23,
        '',
        () => {
          this.grabId = id;
          this.setMsg.setText('Press a key for "' + name + '".  Esc cancels.').setColor(GOLD);
          rebind(id, (res) => {
            this.grabId = null;
            this.setMsg.setText(res === 'bad' ? 'That key cannot be used.' : '').setColor('#f39678');
            this.refreshSettings();
          });
        },
        () => this.grabId === id,
      );
      b.key = id;
    });
    btn(32, 320, 150, 26, 'Reset keys', () => {
      cancelRebind();
      this.grabId = null;
      resetKeys();
      this.setMsg.setText('');
    });
    T(196, 333, 'Arrow keys always move. Right click also rolls.', { color: DIM }).setOrigin(0, 0.5);
    this.setMsg = T(32, 364, '', { color: GOLD });

    const X = 580;
    T(X, 92, 'SOUND', { color: GOLD });
    T(X, 131, 'Volume').setOrigin(0, 0.5);
    VOL_NAMES.forEach((n, i) =>
      btn(
        X + 76 + i * 70,
        118,
        66,
        26,
        n,
        () => setVolume(i),
        () => getVolume() === i,
      ),
    );
    T(X, 165, 'Music').setOrigin(0, 0.5);
    VOL_NAMES.forEach((n, i) =>
      btn(
        X + 76 + i * 70,
        152,
        66,
        26,
        n,
        () => setMusicLevel(i),
        () => getMusicLevel() === i,
      ),
    );
    T(X, 206, 'DODGE ROLL', { color: GOLD });
    btn(
      X,
      228,
      170,
      26,
      'Toward the pointer',
      () => setRollToPointer(true),
      () => rollToPointer(),
    );
    btn(
      X + 176,
      228,
      170,
      26,
      'The way I move',
      () => setRollToPointer(false),
      () => !rollToPointer(),
    );
    T(X, 282, 'SCREEN', { color: GOLD });
    this.fullBtn = btn(
      X,
      304,
      170,
      26,
      'Full screen',
      () =>
        toggleFull(() =>
          this.setMsg.setText('Full screen is blocked in this view. Open the game in its own tab.').setColor('#f39678'),
        ),
      () => isFull(),
    );
    T(X, 351, 'Shake').setOrigin(0, 0.5);
    SHAKE_NAMES.forEach((n, i) =>
      btn(
        X + 76 + i * 70,
        338,
        66,
        26,
        n,
        () => setShake(i),
        () => shakeLevel() === i,
      ),
    );
    // drawing twice as fine looks cleaner on big screens and costs some speed
    T(X, 385, 'Sharp').setOrigin(0, 0.5);
    ['Auto', 'Off'].forEach((n, i) =>
      btn(
        X + 76 + i * 70,
        372,
        66,
        26,
        n,
        () => {
          setSharp(this.game, i === 0);
          this.setMsg
            .setText(
              i ? 'Plain drawing: the fastest.' : 'Sharper on big screens. Goes off by itself if the game is slow.',
            )
            .setColor(DIM);
        },
        () => sharpOn() === (i === 0),
      ),
    );
    btn(W - 32 - 150, H - 62, 150, 30, 'BACK', () => this.openSettings(false));
    // starting over is asked for twice, so a stray click cannot throw a run away
    this.restartBtn = btn(
      W - 32 - 150 - 16 - 170,
      H - 62,
      170,
      30,
      'Restart run',
      () => {
        if (!this.restartArmed) {
          this.restartArmed = true;
          this.restartBtn.t.setText('Click again');
          this.setMsg.setText('Restarting throws away this run and starts a new unit on level 1.').setColor('#f39678');
          return;
        }
        this.setQuick = false;
        this.openSettings(false);
        this.setPaused(false);
        this.g.restartRun();
      },
      () => this.restartArmed,
    );
    this.setBackT = T(32, H - 47, '', { color: DIM }).setOrigin(0, 0.5);
    this.setC = c;
    this.setOn = false;
    this.setQuick = false;
  }
  refreshSettings() {
    const g = this.setG;
    g.clear();
    for (const b of this.setBtns) {
      const on = b.on ? b.on() : false;
      panel(g, b.x, b.y, b.w, b.h, { alpha: 1, fill: on ? 0x3a3020 : 0x1c2233, border: on ? 0xffd866 : 0x4a5470 });
      if (b.key) b.t.setText(this.grabId === b.key ? '...' : keyName(b.key));
      b.t.setColor(on ? GOLD : INK);
    }
    this.setBackT.setText(
      this.setQuick
        ? 'Esc: back to the game      ' + keyName('inv') + ': inventory'
        : 'Esc or ' + keyName('pause') + ': back',
    );
  }
  openSettings(on: boolean) {
    if (!on) {
      cancelRebind();
      this.grabId = null;
    }
    this.setOn = on;
    this.setC.setVisible(on);
    this.restartArmed = false;
    this.restartBtn.t.setText('Restart run');
    if (on) {
      this.setMsg.setText('').setColor(GOLD);
      this.refreshSettings();
    } else if (this.setQuick) {
      this.setQuick = false;
      this.setPaused(false);
    } else if (this.paused) this.refreshPause();
  }
  /** Esc in the game: pause and go straight to the settings. */
  openMenu() {
    const g = this.g;
    if (this.paused || this.setOn || this.mapOn || this.overOn || this.skipEscape || g.over || g.leaving) return;
    this.setPaused(true);
    this.setQuick = true;
    this.menuAt = performance.now();
    this.openSettings(true);
  }

  // ---------------------------------------------------------------- game over
  buildOver() {
    const W = VIEW_W,
      H = VIEW_H,
      c = this.add.container(0, 0).setDepth(110).setVisible(false);
    const g = this.add.graphics();
    g.fillStyle(0x070910, 0.95).fillRect(0, 0, W, H);
    c.add(g);
    logoTexture(
      this,
      'logo_win',
      'ESCAPED',
      6,
      ['#fff6c8', '#ffe79a', '#ffd76a', '#ffc93c', '#f0a82a', '#c98a1e', '#8a5a12'],
      ['#fffbe6', '#4a300a', '#6e4a10'],
    );
    logoTexture(
      this,
      'logo_king',
      'CROWNED',
      6,
      ['#fff6c8', '#ffe79a', '#ffd76a', '#ffc93c', '#f0a82a', '#c98a1e', '#8a5a12'],
      ['#fffbe6', '#4a300a', '#6e4a10'],
    );
    logoTexture(
      this,
      'logo_over',
      'RECYCLED',
      6,
      ['#ffd6e4', '#ffa3c4', '#ff7aa8', '#ff4d8d', '#e8387a', '#c2255f', '#9c1f52'],
      ['#fff0f6', '#5e1238', '#8a1c4a'],
    );
    this.overLogo = this.add.image(W / 2, 96, 'logo_over').setScale(2);
    c.add(this.overLogo);
    this.overLine = this.txt(W / 2, 176, '', { color: '#f5b680' }).setOrigin(0.5);
    c.add(this.overLine);
    // six big numbers in a panel, each with a plain label under it
    const pw = 600,
      ph = 190,
      px0 = W / 2 - pw / 2,
      py0 = 204;
    panel(g, px0, py0, pw, ph, { alpha: 1, fill: 0x141926, border: 0x9c5429, hi: 0x1c2233 });
    g.fillStyle(0x2b3245, 1).fillRect(px0 + 16, py0 + ph / 2 - 1, pw - 32, 2);
    this.overVals = [];
    this.overLabs = [];
    ['LEVEL REACHED', 'ENEMIES SCRAPPED', 'ROOMS CLEARED', 'CHESTS OPENED', 'COMBOS FOUND', 'TIME'].forEach(
      (lab, i) => {
        const x = px0 + pw / 6 + (i % 3) * (pw / 3),
          y = py0 + 22 + Math.floor(i / 3) * (ph / 2);
        const v = this.txt(x, y, '0', { font: 'big', px: 4, outline: false }).setOrigin(0.5, 0);
        const l = this.txt(x, y + 44, lab, { outline: false, color: '#b9c5d9' }).setOrigin(0.5, 0);
        this.overVals.push(v);
        this.overLabs.push(l);
        c.add([v, l]);
      },
    );
    this.overHint = this.txt(W / 2, 452, 'CLICK OR PRESS ENTER TO TRY AGAIN', { px: 4, color: GOLD }).setOrigin(0.5);
    c.add(this.overHint);
    this.overC = c;
  }
  /** The win: the robot runs out of the gate, then the end screen comes up. */
  showEscape(throne = false) {
    if (this.paused) this.setPaused(false);
    if (throne) {
      this.skipEscape = playThrone(this, {
        unit: this.g.unit,
        done: () => {
          this.skipEscape = null;
          this.showGameOver(true);
        },
      });
      return;
    }
    const have = this.g.player.items;
    this.skipEscape = playEscape(this, {
      unit: this.g.unit,
      pets: ['pup', 'chomper', 'liddrone', 'magpie'].filter((id) => have.includes(id)),
      freed: this.g.player.stats.freed || 0,
      done: () => {
        this.skipEscape = null;
        this.showGameOver(true);
      },
    });
  }
  showGameOver(win: boolean) {
    const pl = this.g.player,
      s = pl.stats;
    let best = this.g.floor;
    try {
      best = Math.max(best, +(localStorage.getItem('scrapvault.best') || 0));
    } catch (e) {
      /* ignore */
    }
    const mm = Math.floor(s.time / 60),
      ss = String(Math.floor(s.time % 60)).padStart(2, '0');
    const u = (n: number) => 'Unit ' + String(n).padStart(2, '0');
    const king = win && this.g.floor > STORY.goal;
    this.overLogo.setTexture(king ? 'logo_king' : win ? 'logo_win' : 'logo_over');
    this.overLine.setText(
      king
        ? u(this.g.unit) + ' went back down, beat the Scrap King and woke the units he kept.'
        : win
          ? u(this.g.unit) +
            ' beat the Warden and walked out the front gate' +
            (s.freed ? ', with ' + s.freed + (s.freed > 1 ? ' others' : ' other') + ' it set free.' : '.')
          : u(this.g.unit) + ' goes back in the furnace.  ' + u(this.g.unit + 1) + ' is on the belt.',
    );
    this.overHint.setText(win ? 'CLICK OR PRESS ENTER TO PLAY AGAIN' : 'CLICK OR PRESS ENTER TO TRY AGAIN');
    [this.g.floor, s.kills, s.rooms, s.chests, pl.combos.size, mm + ':' + ss].forEach((v, i) =>
      this.overVals[i].setText(String(v)),
    );
    this.overVals[0].setColor(this.g.floor >= best ? GOLD : INK);
    this.overLabs[0].setText('LEVEL  (BEST ' + best + ')');
    // what this unit was carrying, as a row of icons
    for (const im of this.overIcons || []) im.destroy();
    const ids = pl.guns
      .map((gn) => gn.id)
      .concat(
        pl.gadget ? [pl.gadget] : [],
        pl.gadget2 ? [pl.gadget2.id] : [],
        pl.bench.map((b) => b.id),
        pl.items,
      )
      .filter((id, i, all) => all.indexOf(id) === i)
      .slice(0, 22);
    this.overIcons = ids.map((id, i) =>
      this.add.image(VIEW_W / 2 + (i - (ids.length - 1) / 2) * 40, 417, 'atlas', itemIcon(id)).setScale(3),
    );
    this.overC.add(this.overIcons);
    this.overC.setVisible(true).setAlpha(0);
    this.tweens.add({ targets: this.overC, alpha: 1, duration: 400 });
    this.tweens.add({ targets: this.overHint, alpha: 0.65, duration: 700, yoyo: true, repeat: -1 });
    this.overOn = true;
    this.time.delayedCall(500, () => {
      this.overReady = true;
    });
  }

  // ---------------------------------------------------------------- per frame
  override update() {
    const g = this.g;
    if (!g || !g.player) return;
    const pl = g.player,
      W = VIEW_W,
      H = VIEW_H,
      c = this.drawn;

    // a controller's Start is the menu key and its Back is the map key; A restarts after a run
    const padStart = padJust(9),
      padBack = padJust(8),
      padA = padJust(0);
    const hitP = (a: Action) => hit(a) || (a === 'pause' && padStart) || (a === 'map' && padBack);
    if (hit('full')) toggleFull(() => this.toast('Full screen is blocked in this view'));
    // Stopwatch and Slow Lens: the world goes blue while time is slow. Disco Ball: the lights change colour.
    // the clouds of a Scrap Storm slide in from above, drift, and leave again
    this.cloudK += ((g.stormT > 0 ? 1 : 0) - this.cloudK) * Math.min(1, this.game.loop.delta / 160);
    const ck = this.cloudK;
    this.clouds.forEach((im, i) => {
      im.setVisible(ck > 0.02);
      if (ck > 0.02)
        im.setPosition(((i * 160 + g.time.now * 0.05) % 1120) - 80, (i % 2 ? 6 : 26) - 110 * (1 - ck)).setAlpha(0.92);
    });
    if (ck > 0.02) this.tintR.setFillStyle(0x0a0f1e).setAlpha(0.4 * ck);
    else if (g.discoT > 0)
      this.tintR.setFillStyle(DISCO_LIGHTS[Math.floor(g.time.now / 180) % DISCO_LIGHTS.length]).setAlpha(0.13);
    else this.tintR.setFillStyle(0x8fa8ff).setAlpha(g.slowT > 0 ? 0.14 : 0);
    this.muteT.setText(isMuted() ? 'Sound is off (see Settings)' : '');
    if (this.book) this.book.update();
    else if (this.skipEscape) {
      if (hitCode('Enter') || hitCode('Escape')) this.skipEscape();
    } else if (this.overOn) {
      if (this.overReady && (hit('reload') || hitCode('Enter') || padA)) g.restartRun();
    } else if (this.mapOn) {
      if (hitP('map') || hitP('pause') || hit('inv')) this.setMap(false);
      else this.hoverMap();
    } else if (hitP('map') && !this.setOn && !g.over && !g.leaving) {
      if (this.paused) this.setPaused(false);
      this.setMap(true);
    } else if (this.setOn) {
      // (an Esc that both left full screen and reached the game must not open the menu and close it again)
      if (hitP('pause') && !rebinding() && performance.now() - this.menuAt > 300) this.openSettings(false);
      else if (this.setQuick && hit('inv') && !rebinding()) {
        // from the quick menu, the inventory key goes on to the inventory
        this.setQuick = false;
        this.openSettings(false);
      } else if (this.fullBtn.was !== isFull()) {
        this.fullBtn.was = isFull();
        this.refreshSettings();
      }
    } else if (this.paused) {
      if (hitP('pause') || hit('inv')) this.setPaused(false);
      else if (hit('book')) this.openBook();
    } else if (hitP('pause')) this.openMenu();
    else if (hit('inv') && !g.over && !g.leaving) this.setPaused(true);
    else if (hit('book') && !g.over && !g.leaving) {
      // straight from the game: the book opens on its own, and closing it goes back to the game
      this.setPaused(true);
      this.openBook(true);
    }
    if (this.paused && !this.setOn && !this.book) {
      const p = this.pointer(),
        sl = this.invSlots.find((o) => p.x >= o.x && p.x < o.x + o.w && p.y >= o.y && p.y < o.y + o.h);
      if (sl) this.showDetail(sl);
    }

    if (hitCode('F3') || hitCode('Backquote')) this.fpsT.setVisible(!this.fpsT.visible);
    if (this.fpsT.visible) this.fpsT.setText(Math.round(this.game.loop.actualFps) + ' FPS');

    // crosshair: the mouse uses a real system cursor (no lag); sticks and thumbs get a drawn one
    const mouse = !g.inp.usingPad;
    const want =
      !mouse || g.over || this.paused
        ? mouse
          ? 'default'
          : 'none'
        : pl.reloadT > 0
          ? this.cursors.reload
          : this.cursors.aim;
    if (want !== this.curCursor) {
      this.curCursor = want;
      this.game.canvas.style.cursor = want;
    }
    this.cross.setVisible(!mouse && !g.over && !g.inp.touch);
    if (!mouse) {
      const wv = g.cameras.main.worldView;
      this.cross.setPosition(even((g.inp.aimX - wv.x) * ZOOM), even((g.inp.aimY - wv.y) * ZOOM));
    }

    // touch controls
    const inp = g.inp,
      tg = this.touchG;
    tg.clear();
    this.menuT.setVisible(!inp.touch); // touch screens have the pause button instead
    if (inp.touch && !g.over) {
      if (!this.touchT.length) {
        for (const b of inp.buttons)
          this.touchT.push(this.txt(b.x, b.y, b.label, { outline: false }).setOrigin(0.5).setDepth(41).setAlpha(0.9));
        this.touchT.push(
          this.txt(this.pauseBtn.x, this.pauseBtn.y, 'II', { outline: false })
            .setOrigin(0.5)
            .setDepth(41)
            .setAlpha(0.9),
        );
        this.hintRows.forEach((t) => t.destroy());
        this.hint.add(
          this.txt(
            12,
            10,
            'Left thumb: move\nRight thumb: aim and shoot\nROLL: dodge through bullets\nUSE: open chests, buy, spin\nGUN: next gun   EMP: wipe bullets',
            { outline: false, gap: 0 },
          ),
        );
      }
      const btn = (x: number, y: number, r: number, col: number, hot: boolean) =>
        panel(tg, even(x - r), even(y - r), even(r * 2), even(r * 2), {
          alpha: hot ? 0.6 : 0.3,
          border: col,
          borderAlpha: hot ? 0.95 : 0.35,
          u: r > 30 ? 6 : 4,
        });
      inp.buttons.forEach((b, i) => {
        // the two gadget buttons only show once you hold a gadget (and a second one to swap to)
        const shown = b.id === 'gadget' ? !!pl.gadget : b.id === 'swapG' ? !!pl.gadget && !!pl.gadget2 : true;
        this.touchT[i].setVisible(shown);
        if (!shown) return;
        const hot =
          b.id === 'use' ? !!g.near : b.id === 'emp' ? pl.emps > 0 : b.id === 'swap' ? pl.guns.length > 1 : true;
        btn(b.x, b.y, b.r, b.id === 'roll' ? 0xffd76a : b.id === 'emp' ? 0x7ef4ff : 0xe9edf5, hot);
      });
      btn(this.pauseBtn.x, this.pauseBtn.y, this.pauseBtn.r, 0xe9edf5, true);
      const stick = (p: Phaser.Input.Pointer | null, dx: number, dy: number, col: number) => {
        const bx = p ? grid(p.downX) : dx,
          by = p ? grid(p.downY) : dy;
        panel(tg, even(bx - 46), even(by - 46), 92, 92, {
          alpha: 0.12,
          border: col,
          borderAlpha: p ? 0.7 : 0.25,
          u: 8,
        });
        let ox = 0,
          oy = 0;
        if (p) {
          ox = grid(p.x) - bx;
          oy = grid(p.y) - by;
          const l = Math.hypot(ox, oy);
          if (l > 46) {
            ox *= 46 / l;
            oy *= 46 / l;
          }
        }
        panel(tg, even(bx + ox - 20), even(by + oy - 20), 40, 40, { fill: col, alpha: p ? 0.55 : 0.18, u: 6 });
      };
      stick(inp.tMove, 130, 400, 0xe9edf5);
      stick(inp.tAim, 660, 400, 0xffd76a);
    }

    // low health warning
    if (!this.tweens.isTweening(this.hurt))
      this.hurt.setAlpha(pl.hp === 1 && !g.over ? 0.28 + Math.sin(this.time.now / 160) * 0.14 : 0);

    // your bullet upgrades, as a row of small icons under the counters
    const mods = BULLET_ITEMS.concat(READY_ITEMS).filter((id) => pl.items.includes(id)),
      off = (id: string) =>
        (id === 'lid' && g.lidLeft <= 0) ||
        (id === 'battery' && g.batteryUsed) ||
        (id === 'keyring' && !!g.masterUsed) ||
        (id === 'shell' && pl.shellCd > 0) ||
        (id === 'juggle' && pl.juggleCd > 0),
      mk = mods.map((id) => id + (off(id) ? '-' : '')).join(',') + (mods.includes('moodring') ? pl.mood : '');
    if (mk !== this.modKey) {
      const grew = mods.length > this.modIcons.length;
      this.modKey = mk;
      for (const im of this.modIcons) im.destroy();
      this.modIcons = mods.map((id, i) =>
        this.add
          .image((this.g.inp && this.g.inp.touch ? 76 : 28) + i * 24, 104, 'atlas', 'it_' + id)
          .setScale(2)
          .setAlpha(off(id) ? 0.3 : 0.95)
          .setTint(id === 'moodring' ? MOOD_TINT[pl.mood] || 0xffffff : 0xffffff),
      );
      const last = this.modIcons[this.modIcons.length - 1];
      if (last && grew) {
        last.setScale(3.4);
        this.tweens.add({ targets: last, scale: 2, duration: 350, ease: 'Back.easeOut' });
      }
    }
    // hearts
    const nh = pl.maxHp / 2;
    while (this.hearts.length < nh)
      this.hearts.push(this.add.image(30 + this.hearts.length * 30, 28, 'atlas', 'h_full').setScale(2));
    for (let i = 0; i < this.hearts.length; i++) {
      const v = pl.hp - i * 2;
      this.hearts[i].setFrame(v >= 2 ? 'h_full' : v === 1 ? 'h_half' : 'h_empty');
    }
    if (c.hp !== pl.hp) {
      if (c.hp !== undefined)
        this.hearts.forEach((h, i) => {
          h.y = 22;
          this.tweens.add({ targets: h, y: 28, duration: 220, delay: i * 25, ease: 'Bounce.easeOut' });
        });
      c.hp = pl.hp;
    }
    let relay = false;
    if (c.keys !== pl.keys) {
      c.keys = pl.keys;
      this.keyT.setText(String(pl.keys));
      relay = true;
    }
    if (c.scrap !== pl.scrap) {
      c.scrap = pl.scrap;
      this.scrapT.setText(String(pl.scrap));
      relay = true;
    }
    if (c.emps !== pl.emps) {
      c.emps = pl.emps;
      this.empT.setText(String(pl.emps));
      relay = true;
    }
    if (c.graze !== pl.graze) {
      c.graze = pl.graze;
      relay = true;
    }
    if (relay) this.layoutCounters();
    this.drawGadget(pl);

    // gun panel
    const gun = pl.gun,
      def = GUNS[gun.id],
      R = RARITY[def.rarity];
    // the row of all your guns only shows for a moment after you switch or pick one up
    const rowKey = pl.guns.length + ':' + pl.cur + ':' + gun.id;
    if (this.rowKey !== rowKey) {
      if (this.rowKey !== undefined) this.rowUntil = this.time.now + 1800;
      this.rowKey = rowKey;
    }
    const showRow = this.time.now < (this.rowUntil || 0);
    const sig =
      gun.id +
      '|' +
      gun.clip +
      '|' +
      gun.ammo +
      '|' +
      pl.guns.length +
      '|' +
      pl.cur +
      '|' +
      (pl.reloadT > 0) +
      '|' +
      showRow +
      '|' +
      (gun.lvl || 0);
    if (c.gun !== sig) {
      c.gun = sig;
      const px0 = W - 214,
        py0 = H - 92,
        pw = 200,
        ph = 78;
      this.gunIcon.setFrame('gun_' + gun.id);
      this.gunName.setText(def.name + (gun.lvl ? ' +' + gun.lvl : '')).setColor(R.css);
      // a long name starts further left, so it stays inside the box
      this.gunName.x = Math.min(VIEW_W - 138, VIEW_W - 20 - this.gunName.width);
      // reloading, or an empty clip waiting for a click
      const empty = gun.clip <= 0 && gun.ammo > 0 && !gun.out,
        rel = pl.reloadT > 0 || empty;
      this.reloadT.setText(pl.reloadT > 0 ? 'RELOADING' : 'CLICK: RELOAD');
      this.reloadT.setVisible(rel);
      this.ammoT.setVisible(!rel);
      this.ammoT
        .setText(gun.clip + ' / ' + (gun.ammo === Infinity ? '∞' : gun.ammo))
        .setColor(gun.clip === 0 ? GOLD : INK);
      const gg = this.gunG;
      gg.clear();
      panel(gg, px0, py0, pw, ph, { alpha: 0.86, border: R.color, hi: 0x1c2233 });
      gg.fillStyle(0x141926, 1).fillRect(px0 + 8, py0 + 16, 64, 44); // icon well
      gg.fillStyle(0x070910, 1).fillRect(px0 + 8, py0 + 16, 64, 2);
      // clip pips
      const size = pl.clipSize(gun.id),
        bw = pw - 20,
        x0 = px0 + 10,
        y0 = py0 + ph - 14;
      gg.fillStyle(0x070910, 1).fillRect(x0 - 2, y0 - 2, bw + 4, 8);
      if (size <= 30) {
        const pwid = Math.max(2, Math.floor((bw + 2) / size / 2) * 2);
        for (let i = 0; i < size; i++)
          gg.fillStyle(i < gun.clip ? R.color : 0x2b3245, 1).fillRect(x0 + i * pwid, y0, pwid - 2, 4);
      } else {
        gg.fillStyle(0x2b3245, 1).fillRect(x0, y0, bw, 4);
        gg.fillStyle(R.color, 1).fillRect(x0, y0, even((bw * gun.clip) / size), 4);
      }
      // inventory row
      const ig = this.invG;
      ig.clear();
      while (this.invIcons.length < Math.min(9, pl.guns.length))
        this.invIcons.push({
          img: this.add.image(0, 0, 'atlas', 'gun_sparkplug').setScale(2),
          t: this.txt(0, 0, '', { color: DIM }),
        });
      const n = pl.guns.length,
        show = showRow ? Math.min(n, 9) : 0,
        first = Phaser.Math.Clamp(pl.cur - 4, 0, Math.max(0, n - show));
      this.invIcons.forEach((ic) => {
        ic.img.setVisible(false);
        ic.t.setVisible(false);
      });
      const sy = py0 - 34;
      for (let j = 0; j < show; j++) {
        const i = first + j,
          gn = pl.guns[i];
        const x = W - 14 - 38 - (show - 1 - j) * 42,
          on = i === pl.cur;
        panel(ig, x, sy, 38, 28, { alpha: on ? 0.92 : 0.6, border: on ? RARITY[GUNS[gn.id].rarity].color : 0x3a4460 });
        const ic = this.invIcons[j];
        ic.img
          .setVisible(true)
          .setFrame('gun_' + gn.id)
          .setPosition(x + 20, sy + 16)
          .setAlpha(on ? 1 : 0.55);
        ic.t
          .setVisible(n > 1)
          .setText(String(i + 1))
          .setPosition(x - 2, sy - 8)
          .setColor(on ? GOLD : DIM);
      }
      const ax = W - 14 - show * 42;
      // when the row is hidden, a small count says how many guns you carry
      this.gunCount
        .setVisible(!showRow && n > 1)
        .setText(pl.cur + 1 + ' / ' + n)
        .setPosition(px0 + pw - 6, py0 - 12)
        .setOrigin(1, 0.5);
      if (showRow && first > 0) {
        ig.fillStyle(0xffd76a, 1);
        ig.fillRect(ax - 2, sy + 12, 2, 4);
        ig.fillRect(ax - 4, sy + 10, 2, 8);
        ig.fillRect(ax - 6, sy + 12, 2, 4);
        ig.fillRect(ax - 8, sy + 13, 2, 2);
      }
      if (showRow && first + show < n) {
        ig.fillStyle(0xffd76a, 1);
        ig.fillRect(W - 12, sy + 10, 2, 8);
        ig.fillRect(W - 10, sy + 12, 2, 4);
        ig.fillRect(W - 8, sy + 13, 2, 2);
      }
    }

    // interact prompt
    const near = g.near && !g.over ? g.near : null,
      label = near ? near.label() : '';
    if (c.prompt !== label) {
      c.prompt = label;
      this.promptG.clear();
      if (label) {
        if (this.promptT) this.promptT.setVisible(false);
        let pt = this.promptCache.get(label);
        if (!pt) {
          if (this.promptCache.size >= 48) {
            this.promptC.removeAll(true);
            this.promptCache.clear();
          }
          pt = this.txt(W / 2, 446, label, { outline: false }).setOrigin(0, 0.5);
          this.promptC.add(pt);
          this.promptCache.set(label, pt);
        }
        this.promptT = pt.setVisible(true).setColor(near!.color || INK);
        const w = even(this.promptT.width + 58),
          x = even(W / 2 - w / 2);
        panel(this.promptG, x, 430, w, 32, { alpha: 0.9, border: 0x3a4460 });
        panel(this.promptG, x + 8, 436, 22, 20, { fill: 0xffd76a, alpha: 1 });
        this.promptG.fillStyle(0xc98a1e, 1).fillRect(x + 10, 452, 18, 2);
        this.promptT.setPosition(x + 40, 446);
        this.placeKey(x + 19, 445);
      } else {
        if (this.promptT) this.promptT.setVisible(false);
        this.keyCap.setVisible(false);
      }
    }

    // boss bar
    const b = g.boss && !g.boss.dead ? g.boss : null;
    this.bossT.setVisible(!!b);
    if (b && c.bossName !== b.def.name) {
      c.bossName = b.def.name;
      this.bossT.setText(b.def.name.toUpperCase());
    }
    // the bar is drawn again only when its length changes
    const bw = 420,
      fw = b ? even(bw * Math.max(0, b.hp / b.maxHp)) : -1;
    const redraw = c.bossBar !== fw;
    if (redraw) {
      c.bossBar = fw;
      this.bossG.clear();
    }
    if (b && redraw) {
      const x = W / 2 - bw / 2,
        y = H - 42;
      const bg = this.bossG;
      bg.fillStyle(0x0b0e16, 1)
        .fillRect(x - 4, y - 2, bw + 8, 16)
        .fillRect(x - 2, y - 4, bw + 4, 20);
      bg.fillStyle(0x3a1428, 1).fillRect(x, y, bw, 12);
      bg.fillStyle(0xff4d8d, 1).fillRect(x, y, fw, 12);
      bg.fillStyle(0xffd6e4, 1).fillRect(x, y, fw, 2);
      bg.fillStyle(0xff86b0, 1).fillRect(x, y + 2, fw, 2);
      bg.fillStyle(0xc2255f, 1).fillRect(x, y + 8, fw, 4);
      bg.fillStyle(0x0b0e16, 1).fillRect(x + bw / 2 - 1, y, 2, 12);
    }

    this.drawPlay();

    // minimap (only redrawn when a room changes)
    const L = g.level,
      mg = this.mini;
    let msig = g.curRoom ? g.curRoom.id : -1;
    for (const r of L.rooms)
      msig = msig * 5 + (r.seen ? 1 : 0) + (r.visited ? 1 : 0) + (r.state === 'cleared' ? 1 : 0) + (r.known ? 1 : 0);
    if (c.mini !== msig) {
      c.mini = msig;
      mg.clear();
      const cw = 30,
        ch = 22,
        ox = W - 16 - 8 - L.GW * cw,
        oy = 16 + 8;
      panel(mg, ox - 8, oy - 8, L.GW * cw + 16, L.GH * ch + 16, { alpha: 0.6, border: 0x2b3245 });
      this.levelT.setPosition(W - 16, oy + L.GH * ch + 14);
      this.goalT.setPosition(W - 16, oy + L.GH * ch + 30);
      this.menuT.setPosition(W - 16, oy + L.GH * ch + 46);
      for (const r of L.rooms) {
        if (!r.seen) continue;
        const x = ox + r.cx * cw,
          y = oy + r.cy * ch;
        mg.fillStyle(0x5a6680, r.visited ? 1 : 0.5);
        for (const id of r.links) {
          const o = L.rooms[id];
          if (!o.seen || o.id < r.id || (!r.visited && !o.visited)) continue;
          const x2 = ox + o.cx * cw,
            y2 = oy + o.cy * ch;
          if (y2 === y) mg.fillRect(Math.min(x, x2) + cw / 2, y + ch / 2 - 1, Math.abs(x2 - x), 2);
          else mg.fillRect(x + cw / 2 - 1, Math.min(y, y2) + ch / 2, 2, Math.abs(y2 - y));
        }
      }
      for (const r of L.rooms) {
        if (!r.seen) continue;
        const x = ox + r.cx * cw + 4,
          y = oy + r.cy * ch + 3,
          w = cw - 8,
          h = ch - 6;
        const col = r.visited || r.known ? ROOM_COL[r.type] : 0x4a5470,
          plain = r.type === 'combat' || r.type === 'start';
        if (r === g.curRoom) mg.fillStyle(0xffffff, 1).fillRect(x - 2, y - 2, w + 4, h + 4);
        if (r.visited) mg.fillStyle(r.state === 'cleared' && plain ? 0x3a4460 : col, 1).fillRect(x, y, w, h);
        else {
          mg.fillStyle(col, 0.9).fillRect(x, y, w, h);
          mg.fillStyle(0x1b2030, 1).fillRect(x + 2, y + 2, w - 4, h - 4);
        }
        // a small mark says what the room is
        const mx = x + (w >> 1),
          my = y + (h >> 1);
        mg.fillStyle(0x141926, 1);
        if (!r.visited && !r.known) {
          /* unknown room: no mark */
        } else if (r.type === 'shop') {
          mg.fillRect(mx - 1, my - 3, 2, 6);
          mg.fillRect(mx - 3, my - 1, 6, 2);
        } else if (r.type === 'treasure') {
          mg.fillRect(mx - 3, my - 2, 6, 4);
          mg.fillStyle(r.visited ? col : 0x1b2030, 1).fillRect(mx - 1, my - 1, 2, 2);
        } else if (r.type === 'game') {
          // a little claw
          mg.fillRect(mx - 1, my - 3, 2, 3);
          mg.fillRect(mx - 3, my - 1, 6, 1);
          mg.fillRect(mx - 3, my, 1, 3);
          mg.fillRect(mx + 2, my, 1, 3);
        } else if (r.type === 'boss') {
          mg.fillRect(mx - 3, my - 2, 2, 2);
          mg.fillRect(mx + 1, my - 2, 2, 2);
          mg.fillRect(mx - 2, my + 1, 4, 1);
        }
      }
    }
    if (c.floor !== g.floor) {
      c.floor = g.floor;
      this.levelT.setText('UNIT ' + String(g.unit).padStart(2, '0') + '  ·  ' + levelName(g.floor));
    }
    const goal = g.goalText();
    if (c.goal !== goal) {
      c.goal = goal;
      this.goalT.setText(goal ? 'GOAL:  ' + goal : '');
    }

    // first-room hints
    const showHint =
      g.floor === 1 && g.curRoom && g.curRoom.type === 'start' && pl.stats.rooms === 0 && !this.paused && !g.over;
    this.hint.setVisible(!!showHint);
  }
}

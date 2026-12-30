import Phaser from 'phaser';
import { castBeam, drawBeam, flashBeam, fromTip } from './beams.js';
import { markFound } from './book.js';
// The player: movement, dodge roll, guns, items and combos.
import { rollToPointer } from './keys.js';
import { ITEMS as ITEM_DEFS, GUNS, COMBOS, WILD_POOL, D, FORMS, formsFor } from './data.js';
import { sfx } from './audio.js';
import { copyAim, drawMech, makeCopies, releaseMice, startMech, updateMech } from './gadgets.js';
import type { Bullet, Enemy, GunSlot, SpareGadget, Image, PlayerCarry, RunStats, ShotOptions } from './types.js';
import type { GameScene } from './game.js';
import type { Input } from './input.js';

/** Which bullet upgrades the player owns (worked out again by recalc() whenever the items change). */
interface BulletMods {
  drill: boolean;
  tesla: boolean;
  sauce: boolean;
  freezer: boolean;
  seeker: boolean;
  bore: boolean;
  pop: boolean;
  twin: boolean;
  bomb: boolean;
  lucky: boolean;
  heavy: boolean;
  split: boolean;
  paint: boolean;
  grow: boolean;
}

/** the big, slow gadgets flash the screen when they go off: [colour, strength, milliseconds]. The everyday ones do not. */
const GADGET_FLASH: Record<string, [number, number, number]> = {
  bigred: [0xff2030, 0.5, 750],
  cryo: [0xc9f0ff, 0.25, 450],
  mirror: [0x7ef4ff, 0.25, 350],
  storm: [0xffd76a, 0.4, 600],
  mech: [0xffd76a, 0.3, 450],
  discoball: [0xff5d8f, 0.25, 400],
};
/** gadgets that would be wasted in an empty room */
// gadgets that only matter in a fight: a stray press with nobody about does not spend them.
// (The Blink Belt is left out: it is also a way to get about.)
const NEEDS_ENEMIES = [
  'storm',
  'cryo',
  'bigred',
  'discoball',
  'mech',
  'mouse',
  'copier',
  'stopwatch',
  'turret',
  'odcell',
  'shieldgen',
  'airstrike',
];
const PARTY = [0xff5d8f, 0xffd24a, 0x5df0a0, 0x5db8ff, 0xc77dff];
const SHELL_KINDS: Record<string, number> = { bolt: 1, rivet: 1, pellet: 1, seven: 1 };
const FLASH_TINT: Record<string, number> = {
  frost: 0x9fdcff,
  flame: 0xff9a3c,
  arc: 0xb9a4ff,
  needle: 0x7ef4ff,
  sun: 0xfff0a8,
  bubble: 0x9fe8ff,
  steam: 0xffffff,
  shrink: 0x8cf08a,
  disco: 0xff7aa8,
  orb: 0x7ef4ff,
  hole: 0xa060ff,
  coin: 0xf5b680,
  blast: 0x8cf08a,
  ball: 0xb9a4ff,
  laser: 0xff5a6a,
};
const NO_BOUNCE: Record<string, number> = {
  gust: 1,
  flame: 1,
  steam: 1,
  orb: 1,
  hole: 1,
  wrench: 1,
  bubble: 1,
  bomb: 1,
  missile: 1,
  kernel: 1,
};
const PERFECT = [0.42, 0.66]; // the sweet spot of a reload at normal speed, as a share of the bar
const PERFECT_MIN_S = 0.28; // the sweet spot never lasts less than this many seconds
/** items that add heart containers (in half hearts) */
const HEART_ITEMS: Record<string, number> = { goldgear: 4, heartcell: 2, plating: 4 };
export { PERFECT };

export class Player {
  gun2Id?: string;
  lastF?: number;
  ghostT?: number;
  bombN?: number;
  rollHit!: Enemy[];
  fallY!: number;
  fallX!: number;
  reloadClickOk?: boolean;
  piggy!: boolean;
  dice!: boolean;
  grease!: boolean;
  diceOdds!: number;
  hot!: boolean;
  scope!: boolean;
  rollBoost!: number;
  /** how many lucky things you hold: they add up for chests */
  lucky!: number;
  magnet!: number;
  reloadMul!: number;
  rollCd!: number;
  speed!: number;
  fireMul!: number;
  hover!: boolean;
  /** shots of a burst still to come, and the wait before the next one */
  burstLeft = 0;
  burstCd = 0;
  burstFree = false;
  cleats = false;
  echo = false;
  echoN = 0;
  /** 0 to 1: how far a spin-up gun (or the Flywheel) has wound up */
  spin = 0;
  /** The Recycler: kills in a row since the last reload */
  streak = 0;
  opening = false;
  rear = false;
  flywheel = false;
  rollLoad = false;
  steady = false;
  shaky = false;
  luckySpin = false;
  /** Steady Hands: how long you have stood still */
  stillT = 0;
  /** The test room only: gadgets past the two that fit. The swap key goes round them all. */
  bench: SpareGadget[] = [];
  /** Heavy Wallet: how many full 20s of scrap counted towards damage the last time it was worked out */
  walletN = 0;
  whoopee = false;
  /** Mood Ring: 0 fire, 1 ice, 2 lightning. -1 while you do not have the ring. */
  mood = -1;
  anvilN = 0;
  hatSpr: Phaser.GameObjects.Image | null = null;
  /** Junk Mech: seconds left inside it */
  mechT = 0;
  mechCd = 0;
  mechSide = 1;
  mechStep = 0;
  mechSpr: Phaser.GameObjects.Image | null = null;
  /** Turtle Shell: seconds until it can block again, and the picture on your back */
  shellCd = 0;
  shellSpr: Phaser.GameObjects.Image | null = null;
  /** Quick Hands: the next shot is a strong one; seconds until the next swap counts */
  juggleOn = false;
  juggleCd = 0;
  /** transformations: see FORMS */
  forms = new Set<string>();
  formT = 0;
  zapN = 0;
  /** Guard Saw blades circling the player */
  saws = 0;
  sawSprs: Phaser.GameObjects.Image[] = [];
  /** Adrenaline Pump: seconds of speed left */
  rushT = 0;
  lowHp = false;
  burstCharge = 0;
  /** how long a held laser stays drawn after its last tick */
  beamT = 0;
  beamLook = { range: 0, bounces: 0, color: 0xffffff, width: 1, angles: [0] };
  /** the flame under the Rocket Boosters, made the first time you hover */
  jet?: Phaser.GameObjects.Image;
  jetT = 0;
  magpie!: boolean;
  mods!: BulletMods;
  dmgMul!: number;
  dryTold?: boolean;
  emptyTold?: boolean;
  core: Image;
  chargeGlow: Image;
  bar: Phaser.GameObjects.Graphics;
  dualCd: number;
  gunSpr2: Image;
  gunSpr: Image;
  spr: Image;
  shadow: Image;
  catchStack: number;
  graze: number;
  reloadJam: boolean;
  reloadTried: boolean;
  hotClip: boolean;
  whistled: boolean;
  chargeT: number;
  rollBuf: number;
  dustT: number;
  aim: number;
  dead: boolean;
  sevenCount: number;
  walkT: number;
  siphonN: number;
  shieldT: number;
  odT: number;
  gadget2: SpareGadget | null;
  gadgetMax: number;
  gadgetCd: number;
  gadget: string | null;
  kick: number;
  fireCd: number;
  reloadDur: number;
  /** where the sweet spot of the current reload starts and ends, as shares of the bar */
  reloadZone: [number, number];
  /** items whose one-time pickup bonus was already given this run */
  claimed: Set<string>;
  reloadT: number;
  fallT: number;
  lockT: number;
  safeY: number;
  safeX: number;
  safeT: number;
  invT: number;
  /** happy eyes, and a hop, for this long */
  happyT = 0;
  rollDY: number;
  rollDX: number;
  rollCdT: number;
  rollT: number;
  rolling: boolean;
  stats: RunStats;
  combos: Set<string>;
  items: string[];
  cur: number;
  guns: GunSlot[];
  emps: number;
  scrap: number;
  keys: number;
  hp: number;
  maxHp: number;
  hh: number;
  hw: number;
  vy: number;
  vx: number;
  y: number;
  x: number;
  scene: GameScene;
  constructor(scene: GameScene, x: number, y: number, carry: PlayerCarry | null) {
    this.scene = scene;
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.hw = 4.5;
    this.hh = 4;
    this.maxHp = 6;
    this.hp = 6;
    this.keys = 1;
    this.scrap = 0;
    this.emps = 2;
    this.guns = [];
    this.cur = 0;
    this.items = [];
    this.combos = new Set();
    this.claimed = new Set();
    this.stats = { kills: 0, time: 0, spins: 0, chests: 0, rooms: 0 };
    this.rolling = false;
    this.rollT = 0;
    this.rollCdT = 0;
    this.rollDX = 1;
    this.rollDY = 0;
    this.invT = 0;
    this.safeT = 0;
    this.safeX = x;
    this.safeY = y;
    this.lockT = 0;
    this.fallT = 0;
    this.reloadT = 0;
    this.reloadDur = 1;
    this.reloadZone = [PERFECT[0], PERFECT[1]];
    this.fireCd = 0;
    this.kick = 0;
    this.gadget = null;
    this.gadgetCd = 0;
    this.gadgetMax = 1;
    this.gadget2 = null;
    this.odT = 0;
    this.shieldT = 0;
    this.siphonN = 0;
    this.walkT = 0;
    this.sevenCount = 0;
    this.dead = false;
    this.aim = 0;
    this.dustT = 0;
    this.rollBuf = 0;
    this.chargeT = 0;
    this.whistled = false;
    this.hotClip = false;
    this.reloadTried = false;
    this.reloadJam = false;
    this.graze = 0;
    this.catchStack = 0;

    this.shadow = scene.add.image(x, y, 'atlas', 'shadow').setDepth(D.SHADOW);
    this.spr = scene.add.image(x, y - 8, 'atlas', 'bot0');
    this.gunSpr = scene.add.image(x, y, 'atlas', 'gun_sparkplug');
    this.gunSpr2 = scene.add.image(x, y, 'atlas', 'gun_sparkplug').setVisible(false); // the second gun of a dual-wield combo
    this.dualCd = 0;
    this.bar = scene.add.graphics().setDepth(D.OVER);
    this.chargeGlow = scene.add.image(x, y, 'glow').setBlendMode('ADD').setDepth(D.FX).setVisible(false);
    this.core = scene.add.image(x, y, 'atlas', 'core').setDepth(D.OVER).setVisible(false);

    if (carry) {
      Object.assign(this, {
        maxHp: carry.maxHp,
        hp: carry.hp,
        keys: carry.keys,
        scrap: carry.scrap,
        emps: carry.emps,
        cur: carry.cur,
      });
      this.guns = carry.guns.map((g) => ({ ...g }));
      this.items = carry.items.slice();
      this.gadget = carry.gadget || null;
      this.gadgetCd = carry.gadgetCd || 0;
      this.gadgetMax = this.gadget ? ITEM_DEFS[this.gadget].cd! : 1;
      this.gadget2 = carry.gadget2 ? { ...carry.gadget2 } : null;
      this.combos = new Set(carry.combos);
      this.claimed = new Set(carry.claimed ?? carry.items);
      this.stats = { ...carry.stats };
      this.sevenCount = carry.sevenCount || 0;
      this.graze = carry.graze || 0;
    } else {
      this.guns.push({ id: 'sparkplug', clip: GUNS.sparkplug.clip, ammo: Infinity });
    }
    this.recalc();
    this.setGunSprite();
    // what you hold now goes in the collection book (this also covers a run saved before the book existed)
    for (const g of this.guns) markFound('guns', g.id);
    for (const id of this.items) markFound('items', id);
    if (this.gadget) markFound('items', this.gadget);
    if (this.gadget2) markFound('items', this.gadget2.id);
    for (const id of this.combos) markFound('combos', id);
    this.checkForms(true);
  }

  save(): PlayerCarry {
    return {
      maxHp: this.maxHp,
      hp: this.hp,
      keys: this.keys,
      scrap: this.scrap,
      emps: this.emps,
      cur: this.cur,
      guns: this.guns.map((g) => ({ id: g.id, clip: g.out ? 1 : g.clip, ammo: g.ammo, lvl: g.lvl || 0 })),
      items: this.items.slice(),
      combos: [...this.combos],
      stats: { ...this.stats },
      sevenCount: this.sevenCount,
      graze: this.graze,
      gadget: this.gadget,
      gadgetCd: this.gadgetCd,
      gadget2: this.gadget2 ? { ...this.gadget2 } : null,
      claimed: [...this.claimed],
    };
  }

  get gun() {
    return this.guns[this.cur];
  }
  // the other gun of a dual-wield combo, if you hold one of the pair
  dualOf(id: string) {
    for (const c of this.combos) {
      const d = COMBOS[c];
      if (d && d.dual && d.req.includes(id)) return d.req[0] === id ? d.req[1] : d.req[0];
    }
    return null;
  }
  // selling a gun: it leaves the bag, and combos that needed it switch off
  removeGun(i: number) {
    if (this.guns.length < 2 || i < 0 || i >= this.guns.length) return;
    this.guns.splice(i, 1);
    this.cur = Math.min(i, this.guns.length - 1);
    this.reloadT = 0;
    this.hotClip = false;
    this.chargeT = 0;
    this.emptyTold = false;
    this.dryTold = false;
    for (const c of [...this.combos]) if (!COMBOS[c].req.every((r) => this.has(r))) this.combos.delete(c);
    this.checkForms();
    this.recalc();
    this.setGunSprite();
  }
  has(id: string) {
    return (
      this.gadget === id ||
      (this.gadget2 && this.gadget2.id === id) ||
      this.bench.some((b) => b.id === id) ||
      this.items.includes(id) ||
      this.guns.some((g) => g.id === id)
    );
  }
  // invT blinks (you were just hit). safeT keeps you safe without blinking (teleports, swaps, shields).
  vulnerable() {
    return !this.dead && this.invT <= 0 && this.safeT <= 0 && !this.rolling && this.mechT <= 0;
  }
  clipSize(id: string) {
    let c = GUNS[id].clip;
    if (id === 'rivet' && this.combos.has('overdrive')) c = Math.round(c * 1.5);
    if (this.items.includes('extmag')) c = Math.max(c + 1, Math.round(c * 1.3));
    if (this.items.includes('hairtrigger')) c = Math.max(1, Math.round((c * 2) / 3));
    return c;
  }

  recalc() {
    const it = (id: string) => this.items.includes(id);
    this.dmgMul =
      (it('hotloads') ? 1.2 : 1) *
      (it('goldgear') ? 1.35 : 1) *
      (it('bigbore') ? 1.25 : 1) *
      (it('laststand') && this.hp <= 2 ? 1.5 : 1) *
      (it('glass') ? 1.4 : 1) *
      (it('wallet') ? 1 + 0.04 * (this.walletN = Math.min(6, Math.floor(this.scrap / 20))) : 1) *
      (this.forms.has('packleader') ? 1.2 : 1);
    // bullet upgrades
    this.mods = {
      drill: it('drilltips'),
      tesla: it('tesla'),
      sauce: it('hotsauce'),
      freezer: it('freezer'),
      seeker: it('seeker'),
      bore: it('bigbore'),
      pop: it('popcaps'),
      twin: it('twinbarrel'),
      bomb: it('bombtips'),
      lucky: it('luckyrounds'),
      heavy: it('heavyrounds'),
      split: it('splitter'),
      paint: it('paintrounds'),
      grow: it('snowball'),
    };
    this.magpie = it('magpie');
    this.hover = it('boosters');
    const rush = this.rushT > 0;
    this.fireMul =
      (it('overclock') ? 1.2 : 1) *
      (it('hairtrigger') ? 1.3 : 1) *
      (it('goldgear') ? 1.35 : 1) *
      (rush ? 1.3 : 1) *
      (it('espresso') ? 1.12 : 1) *
      (this.combos.has('doubleshot') ? 1.15 : 1);
    this.speed =
      112 * (it('boots') ? 1.12 : 1) * (rush ? 1.18 : 1) * (it('espresso') ? 1.12 : 1) * (it('plating') ? 0.88 : 1);
    this.cleats = it('cleats');
    this.echo = it('echo');
    this.opening = it('firstshot');
    this.rear = it('rearguard');
    this.flywheel = it('flywheel');
    this.rollLoad = it('rollload');
    this.steady = it('steady');
    this.shaky = it('espresso');
    this.whoopee = it('whoopee');
    if (!it('moodring')) this.mood = -1;
    else if (this.mood < 0) this.mood = Math.floor(Math.random() * 3);
    this.saws = it('guardsaw') ? (this.combos.has('buzzcut') ? 2 : 1) : 0;
    this.rollCd = it('boots') ? 0.06 : 0.16;
    const C = this.combos;
    this.reloadMul = (it('loader') ? 0.7 : 1) * (C.has('hair') ? 0.75 : 1);
    this.magnet = it('magnet') ? 130 : 44;
    this.lucky = (it('luckycog') ? 1 : 0) + (it('horseshoe') ? 1 : 0);
    this.luckySpin = it('luckycog');
    this.rollBoost = it('spring') ? 1.25 : 1;
    this.scope = it('scope');
    this.hot = it('hotloads');
    this.diceOdds = C.has('odds') ? 1 / 2 : 1 / 4;
    this.grease = it('grease');
    this.dice = it('dice');
    this.piggy = it('piggy');
  }

  setGunSprite() {
    const id = this.gun.id;
    this.gunSpr.setFrame('gun_' + id);
    this.gunSpr.setOrigin(4 / this.gunSpr.width, 0.5);
  }

  addGun(id: string) {
    markFound('guns', id);
    const have = this.guns.find((g) => g.id === id);
    if (have) {
      have.ammo = GUNS[id].ammo;
      have.clip = this.clipSize(id);
      return;
    }
    this.guns.push({ id, clip: this.clipSize(id), ammo: GUNS[id].ammo });
    this.switchTo(this.guns.length - 1, true);
    this.checkCombos();
  }
  swapGadget() {
    const g2 = this.gadget2;
    if (!g2 || !this.gadget) return;
    const was = { id: this.gadget, cd: this.gadgetCd, max: this.gadgetMax };
    // the test room: the swap key goes round every gadget you picked
    if (this.bench.length) {
      this.bench.push(was);
      this.gadget2 = this.bench.shift()!;
    } else this.gadget2 = was;
    this.gadget = g2.id;
    this.gadgetCd = g2.cd;
    this.gadgetMax = g2.max;
    sfx('swap');
    this.scene.fx.text(this.x, this.y - 24, ITEM_DEFS[this.gadget].name, '#ffd76a', 9, 10, 600);
  }
  addItem(id: string) {
    markFound('items', id);
    if (ITEM_DEFS[id].use) {
      // gadgets: one in hand and one spare. X swaps them. A third pushes the one in hand out onto the floor.
      const old = this.gadget;
      if (old && !this.gadget2) {
        this.gadget2 = { id, cd: 0, max: ITEM_DEFS[id].cd! };
        this.scene.toast(
          'Spare gadget stored.  ' + (this.scene.inp.touch ? 'SWAP' : 'X') + ' swaps gadgets',
          '#ffd76a',
        );
        this.checkCombos();
        return;
      }
      if (old) this.scene.dropGadget(old, this.x, this.y);
      this.gadget = id;
      this.gadgetCd = 0;
      this.gadgetMax = ITEM_DEFS[id].cd!;
      this.scene.gadgetHint(old);
      this.dropCombos();
      this.checkCombos();
      return;
    }
    if (this.items.includes(id)) return;
    this.items.push(id);
    // Bonus hearts come back every time you hold the item, but the heal and the free EMP are given once a run,
    // so dropping an item and taking it again cannot farm them.
    const first = !this.claimed.has(id);
    this.claimed.add(id);
    const hearts = HEART_ITEMS[id];
    if (hearts) {
      this.maxHp += hearts;
      if (first) this.hp = Math.min(this.maxHp, this.hp + hearts);
    }
    if (id === 'floorplan') this.scene.revealAll();
    if (id === 'capacitor' && first) this.emps += 1;
    this.recalc();
    this.checkCombos();
  }

  /** Why this gun cannot be dropped, or null if it can. */
  gunDropBlock(i: number): string | null {
    const g = this.guns[i];
    if (!g) return 'Nothing to drop';
    if (this.guns.length < 2) return 'You need at least one gun';
    if (g.out) return 'That gun is in the air';
    const endless = (s: GunSlot) => GUNS[s.id].ammo === Infinity;
    if (endless(g) && !this.guns.some((o, j) => j !== i && endless(o))) return 'Keep one gun that never runs dry';
    return null;
  }
  /** Takes a gun out of your hands and returns it (with its ammo), or null if it has to stay. */
  dropGun(i: number): GunSlot | null {
    if (this.gunDropBlock(i)) return null;
    const [slot] = this.guns.splice(i, 1);
    const next = Math.min(i < this.cur ? this.cur - 1 : this.cur, this.guns.length - 1);
    this.cur = -1; // so switchTo sets the new gun up even if the number is the same
    this.switchTo(next, true);
    this.dropCombos();
    return slot;
  }
  /** Puts a dropped gun back in your hands with the ammo it had. */
  takeGun(slot: GunSlot) {
    markFound('guns', slot.id);
    if (this.guns.some((g) => g.id === slot.id)) {
      this.addGun(slot.id); // you found another one meanwhile: this one just tops it up
      return;
    }
    this.guns.push(slot);
    this.switchTo(this.guns.length - 1, true);
    this.checkCombos();
  }
  /** Takes an item or gadget away. Returns false if you do not hold it. */
  removeItem(id: string): boolean {
    if (this.gadget === id) {
      const spare = this.gadget2;
      this.gadget = spare ? spare.id : null;
      this.gadgetCd = spare ? spare.cd : 0;
      this.gadgetMax = spare ? spare.max : 0;
      this.gadget2 = this.bench.shift() || null;
    } else if (this.gadget2 && this.gadget2.id === id) {
      this.gadget2 = this.bench.shift() || null;
    } else if (this.bench.some((b) => b.id === id)) {
      this.bench = this.bench.filter((b) => b.id !== id);
    } else {
      const i = this.items.indexOf(id);
      if (i < 0) return false;
      this.items.splice(i, 1);
      const hearts = HEART_ITEMS[id];
      if (hearts) {
        this.maxHp = Math.max(2, this.maxHp - hearts);
        this.hp = Math.min(this.hp, this.maxHp);
      }
      this.scene.onItemGone(id);
    }
    this.dropCombos();
    return true;
  }
  /** Switches off combos whose parts you no longer hold. */
  dropCombos() {
    for (const id of [...this.combos]) if (!COMBOS[id].req.every((r) => this.has(r))) this.combos.delete(id);
    this.checkForms();
    this.recalc();
    this.setGunSprite();
  }
  useGadget() {
    const sc = this.scene,
      id = this.gadget!,
      def = ITEM_DEFS[id];
    if (this.gadgetCd > 0) {
      sfx('deny');
      return;
    }
    if (id === 'medkit' && this.hp >= this.maxHp) {
      sc.toast('Already at full health');
      sfx('deny');
      return;
    }
    if (NEEDS_ENEMIES.includes(id) && !sc.enemies.some((e) => !e.dead && e.live)) {
      sc.toast('No enemies here');
      sfx('deny');
      return;
    }
    if (id === 'resupply') {
      const g = this.gun,
        size = this.clipSize(g.id);
      if (g.out || (g.clip >= size && g.ammo >= GUNS[g.id].ammo)) {
        sc.toast('This gun is already full');
        sfx('deny');
        return;
      }
      g.clip = size;
      if (g.ammo !== Infinity) g.ammo = GUNS[g.id].ammo;
      this.reloadT = 0;
      this.dryTold = this.emptyTold = false;
    }
    if (id === 'mirror' && !sc.bullets.countEnemy()) {
      sc.toast('No enemy shots to send back');
      sfx('deny');
      return;
    }
    this.gadgetCd = this.gadgetMax = def.cd!;
    sfx('perfect');
    sc.fx.ring(this.x, this.y - 7, 3, 0xffd76a, 320);
    sc.fx.text(this.x, this.y - 26, def.name.toUpperCase(), '#ffd76a', 10);
    // every gadget shows what it is
    sc.fx.icon(this.x, this.y - (GADGET_FLASH[id] ? 56 : 46), 'it_' + id, GADGET_FLASH[id] ? 3 : 2);
    const fl = GADGET_FLASH[id];
    if (fl) sc.flash(fl[0], fl[1], fl[2]);
    if (id === 'medkit')
      for (let i = 0; i < 3; i++) sc.fx.text(this.x - 10 + i * 10, this.y - 14 - i * 3, '+', '#5cc4aa', 12, 20, 600);
    if (id === 'discoball') {
      const dur = this.combos.has('dancefloor') ? 8 : 4;
      sc.discoT = dur;
      for (const e of sc.enemies) if (!e.dead && e.live) sc.danceEnemy(e, dur);
      for (let i = 0; i < 4; i++)
        sc.fx.ring(this.x, this.y - 7, 10 + i * 3, [0xff5d8f, 0xffd24a, 0x5df0a0, 0x5db8ff][i], 500 + i * 120);
    }
    if (id === 'resupply')
      sc.fx.drop('it_resupply', this.x + 14, this.y, () => sc.fx.dustAt(this.x + 14, this.y, 6), 2);
    if (id === 'stopwatch') sc.slowT = 4;
    if (id === 'turret') {
      const tx = this.x + Math.cos(this.aim) * 16,
        ty = this.y + Math.sin(this.aim) * 12;
      if (sc.boxSolid(tx, ty - 4, 5, 4)) sc.dropTurret(this.x, this.y);
      else sc.dropTurret(tx, ty);
    }
    if (id === 'medkit') {
      this.hp = Math.min(this.maxHp, this.hp + 2);
      sfx('heart');
    }
    if (id === 'odcell') this.odT = 5;
    if (id === 'blink') {
      // walk the line toward the pointer and stop before the first wall, so you can never hop out of a room
      const inp = sc.inp,
        want = Math.min(96, Math.max(24, Math.hypot(inp.aimX - this.x, inp.aimY - (this.y - 6))));
      const ax = Math.cos(this.aim),
        ay = Math.sin(this.aim);
      let d = 0;
      while (d + 4 <= want && !sc.boxSolid(this.x + ax * (d + 4), this.y + ay * (d + 4) - this.hh, this.hw, this.hh))
        d += 4;
      sc.fx.ring(this.x, this.y - 7, 2, 0xcb8dff, 260);
      sc.fx.puff(this.x, this.y - 7, 0xcb8dff, 5);
      while (d > 0 && sc.pitAt(this.x + ax * d, this.y + ay * d - 3)) d -= 4; // never land in a hole
      this.x += ax * d;
      this.y += ay * d;
      this.vx = this.vy = 0;
      this.safeT = Math.max(this.safeT, 0.3);
      sc.fx.ring(this.x, this.y - 7, 2, 0xcb8dff, 260);
      sfx('whoosh');
      if (this.combos.has('landing')) sc.explode(this.x, this.y - 7, 36, 26 * this.dmgMul, true, null);
    }
    if (id === 'shieldgen') {
      this.shieldT = 3;
      this.safeT = Math.max(this.safeT, 3);
    }
    if (id === 'mirror') sc.mirrorShots();
    if (id === 'storm') sc.scrapStorm();
    if (id === 'airstrike') {
      const far = sc.inp.usingPad;
      sc.airStrike(
        far ? this.x + Math.cos(this.aim) * 90 : sc.inp.aimX,
        far ? this.y + Math.sin(this.aim) * 90 : sc.inp.aimY,
      );
    }
    if (id === 'bigred') sc.bigRed();
    if (id === 'mech') startMech(sc);
    if (id === 'mouse') releaseMice(sc);
    if (id === 'copier') makeCopies(sc);
    if (id === 'cryo') {
      for (const e of sc.enemies) if (!e.dead && e.live) sc.freezeEnemy(e);
      sc.fx.ring(this.x, this.y - 7, 7, 0x9fdcff, 500);
      sc.fx.ring(this.x, this.y - 7, 14, 0xc9f0ff, 700);
      // a flurry of snow all over the room
      for (let i = 0; i < 26; i++)
        sc.fx.puff(this.x + (Math.random() - 0.5) * 360, this.y + (Math.random() - 0.5) * 220, 0xe8f8ff, 2);
    }
  }
  /** Adrenaline Pump: a kill starts (or tops up) three seconds of speed. */
  rush() {
    const was = this.rushT > 0;
    this.rushT = this.combos.has('runner') ? 6 : 3;
    if (!was) {
      this.recalc();
      this.scene.fx.text(this.x, this.y - 24, 'RUSH!', '#ff7aa8');
    }
  }
  /** Things that run every frame for the items you carry. */
  itemTick(dt: number) {
    const sc = this.scene;
    // transformations: a few specks so you can see the change, and the two that act on their own
    if (this.forms.size && !this.dead) {
      const F = this.forms,
        px = this.x + (Math.random() - 0.5) * 12,
        py = this.y - 6 + (Math.random() - 0.5) * 12;
      if (F.has('furnace') && Math.random() < dt * 9) sc.fx.embers(px, py, 0xff9a3c, 1);
      if (F.has('snowplow') && Math.random() < dt * 6) sc.fx.puff(px, py, 0xe8f8ff, 1);
      if (F.has('dynamo') && Math.random() < dt * 6) sc.fx.sparks(px, py, 0xb9a4ff, 1);
      if (F.has('highroller') && Math.random() < dt * 6) sc.fx.sparks(px, py, 0xffd76a, 1);
      if (F.has('clown') && Math.random() < dt * 6)
        sc.fx.sparks(px, py, [0xff5d8f, 0xffd24a, 0x5df0a0, 0x5db8ff][Math.floor(Math.random() * 4)], 1);
      this.formT -= dt;
      if (this.formT <= 0) {
        this.formT = 0.5;
        if (F.has('snowplow'))
          for (const e of sc.enemies)
            if (!e.dead && e.live && Math.hypot(e.x - this.x, e.y - this.y) < 58 + e.r) sc.chillEnemy(e, 1.2);
        if (F.has('dynamo') && (this.zapN = (this.zapN + 1) % 4) === 0) sc.rodZap(1);
      }
    }
    // spin-up: the Crank Gun and the Flywheel wind up while the trigger is down, and wind down when it is not
    const winding =
      sc.inp.fire &&
      !this.rolling &&
      this.reloadT <= 0 &&
      this.gun.clip > 0 &&
      (!!GUNS[this.gun.id].spin || this.flywheel);
    this.spin = Math.min(1, Math.max(0, this.spin + (winding ? dt / 1.8 : -dt * 1.6)));
    // you can see it wind up: the barrel throws more and more sparks
    if (winding && this.spin > 0.35 && Math.random() < dt * 26 * this.spin)
      sc.fx.sparks(
        this.x + Math.cos(this.aim) * 13,
        this.y - 6 + Math.sin(this.aim) * 11,
        0xffc46a,
        1,
        this.aim + Math.PI,
        60,
      );
    // Steady Hands: a ring closes on you when your feet are planted
    if (this.steady) {
      const was = this.stillT;
      this.stillT = !this.rolling && Math.hypot(this.vx, this.vy) < 14 ? this.stillT + dt : 0;
      if (was < 0.2 && this.stillT >= 0.2) sc.fx.ring(this.x, this.y - 6, 0.7, 0xffd76a, 260, 2);
    }
    if (this.rushT > 0) {
      this.rushT -= dt;
      if (this.rushT <= 0) this.recalc();
      else if (Math.random() < dt * 14) sc.fx.sparks(this.x, this.y - 2, 0xff7aa8, 1);
    }
    const low = this.hp <= 2;
    if (low !== this.lowHp) {
      this.lowHp = low;
      this.recalc();
      if (low && this.items.includes('laststand')) sc.fx.text(this.x, this.y - 24, 'LAST STAND', '#ff4d8d', 10);
    }
    // Afterburner: the roll lights up whatever it passes
    if (this.rolling && this.items.includes('afterburn')) {
      if (Math.random() < dt * 40) sc.fx.sparks(this.x, this.y - 3, Math.random() < 0.5 ? 0xff9a3c : 0xffe08a, 1);
      for (const e of sc.enemies) {
        if (e.dead || !e.live || Math.hypot(e.x - this.x, e.y - this.y) > e.r + 16) continue;
        e.burnT = Math.max(e.burnT, this.combos.has('napalm') ? 6 : 3);
      }
    }
    // Guard Saw: blades that circle the player
    while (this.sawSprs.length > this.saws) this.sawSprs.pop()!.destroy();
    while (this.sawSprs.length < this.saws)
      this.sawSprs.push(sc.add.image(this.x, this.y, 'atlas', 'b_disc').setTint(0xdfe8f5).setScale(1.15));
    const now = sc.time.now;
    this.sawSprs.forEach((spr, i) => {
      const a = now / 300 + (i * Math.PI * 2) / this.sawSprs.length,
        sx = this.x + Math.cos(a) * 26,
        sy = this.y - 7 + Math.sin(a) * 19;
      spr.setPosition(sx, sy).setDepth(sy + 8);
      spr.rotation = now / 40;
      for (const e of sc.enemies) {
        if (e.dead || !e.live || now - (e.sawAt || 0) < 300) continue;
        if (Math.hypot(e.x - sx, e.y - e.oy - sy) > e.r + 6) continue;
        e.sawAt = now;
        sc.hitEnemy(e, 8 * this.dmgMul, null);
        if (this.combos.has('hotsaw')) e.burnT = Math.max(e.burnT, 2.5);
        sc.fx.sparks(sx, sy, 0xffe08a, 3);
      }
    });
  }
  checkCombos() {
    for (const [id, c] of Object.entries(COMBOS)) {
      if (this.combos.has(id) || !c.req.every((r) => this.has(r))) continue;
      this.combos.add(id);
      markFound('combos', id);
      this.scene.onCombo(id);
      this.recalc();
    }
    this.checkForms();
  }
  /** Works out which transformations you have now. A new one is announced, unless `quiet`. */
  checkForms(quiet?: boolean) {
    const now = formsFor((id) => this.has(id));
    let changed = false;
    for (const f of [...this.forms])
      if (!now.includes(f)) {
        this.forms.delete(f);
        changed = true;
      }
    for (const f of now)
      if (!this.forms.has(f)) {
        this.forms.add(f);
        changed = true;
        if (!quiet) this.scene.onForm(f);
      }
    if (changed) this.recalc();
  }

  switchTo(i: number, quiet?: boolean) {
    if (i < 0 || i >= this.guns.length || i === this.cur) return;
    if (!quiet && this.scene.play && this.scene.play.kind === 'range') return; // one gun on the Target Range
    if (!quiet && this.combos.has('juggler') && !this.gun.out && this.gun.ammo > 0) {
      // Juggler: the gun you put away fills its clip
      const g = this.gun,
        take = Math.min(Math.max(0, this.clipSize(g.id) - g.clip), g.ammo);
      g.clip += take;
      if (g.ammo !== Infinity) g.ammo -= take;
    }
    this.cur = i;
    if (!quiet && this.juggleCd <= 0 && this.items.includes('juggle')) {
      this.juggleOn = true;
      this.juggleCd = 2;
      this.scene.fx.ring(this.x, this.y - 7, 0.8, 0xffd76a, 220, 1.8);
    }
    this.reloadT = 0;
    this.emptyTold = false;
    this.dryTold = false;
    this.fireCd = Math.max(this.fireCd, 0.12);
    this.chargeT = 0;
    this.whistled = false;
    this.hotClip = false;
    this.streak = 0;
    this.spin = 0;
    this.setGunSprite();
    if (!quiet) sfx('swap');
  }
  startReload() {
    const g = this.gun,
      def = GUNS[g.id];
    if (this.reloadT > 0 || g.out || g.clip >= this.clipSize(g.id) || g.ammo <= 0) return;
    this.reloadDur = this.reloadT = (def.reload / 1000) * this.reloadMul;
    // A faster reload must not make the sweet spot harder to hit: it keeps the length in seconds it has at
    // normal speed (so it takes up more of the bar), and never drops under a floor.
    const base = PERFECT[1] - PERFECT[0];
    const w = Math.min(
      0.62,
      Math.max((base * (def.reload / 1000)) / this.reloadDur, PERFECT_MIN_S / this.reloadDur, base),
    );
    const from = Math.min(Math.max((PERFECT[0] + PERFECT[1]) / 2 - w / 2, 0.2), 0.94 - w);
    this.reloadZone = [from, from + w];
    this.reloadTried = false;
    this.reloadJam = false;
    this.hotClip = false;
    this.chargeT = 0;
    this.emptyTold = false;
    this.reloadClickOk = false; // the click that started this reload must be let go first
    this.streak = 0;
    sfx('reload');
  }
  finishReload() {
    const g = this.gun,
      size = this.clipSize(g.id),
      need = size - g.clip;
    const take = Math.min(need, g.ammo);
    g.clip += take;
    if (g.ammo !== Infinity) g.ammo -= take;
    sfx('reload');
  }
  // Refill a gun that uses ammo. Returns false if nothing needed it.
  giveAmmo(all: boolean) {
    const finite = this.guns.filter((g) => g.ammo !== Infinity);
    if (!finite.length) return false;
    const frac = (g: GunSlot) => (g.ammo + g.clip) / (GUNS[g.id].ammo + this.clipSize(g.id));
    if (all) {
      finite.forEach((g) => {
        g.ammo = GUNS[g.id].ammo;
        g.clip = this.clipSize(g.id);
      });
      return true;
    }
    const t =
      this.gun.ammo !== Infinity && frac(this.gun) < 0.95
        ? this.gun
        : finite.slice().sort((a, b) => frac(a) - frac(b))[0];
    if (frac(t) >= 0.999) return false;
    t.ammo = GUNS[t.id].ammo;
    t.clip = this.clipSize(t.id);
    return true;
  }

  damage(n: number) {
    this.hp = Math.max(0, this.hp - n);
    this.invT = 1.15;
    this.catchStack = 0;
  }

  // The Boomerang Wrench came back.
  catchWrench(b: Bullet) {
    const sc = this.scene;
    if (!b.gun) {
      // an extra wrench from Twin Barrel or Rear Guard: nothing to load
      sc.fx.sparks(this.x, this.y - 7, 0xb9c5d9, 3);
      return;
    }
    b.gun.out = false;
    b.gun.clip = 1;
    this.fireCd = Math.min(this.fireCd, 0.06);
    sfx('catch');
    sc.fx.sparks(this.x, this.y - 7, 0xb9c5d9, 5);
    if (this.combos.has('catch')) {
      this.catchStack = Math.min(3, this.catchStack + 1);
      sc.fx.text(this.x, this.y - 20, 'CATCH x' + (this.catchStack + 1), '#ffd76a', 9);
    }
  }

  update(dt: number, inp: Input) {
    if (this.dead) return;
    const sc = this.scene;
    this.stats.time += dt;
    // Heavy Wallet follows the scrap you carry: buying something costs you damage
    if (this.walletN !== Math.min(6, Math.floor(this.scrap / 20)) && this.items.includes('wallet')) this.recalc();
    if (this.fallT > 0) {
      // dropping into a hole: slide to its middle, shrink, spin, fade. Then land back on safe ground.
      this.fallT -= dt;
      const p = 1 - Math.max(0, this.fallT) / 0.55,
        k = Math.min(1, dt * 12);
      this.x += (this.fallX - this.x) * k;
      this.y += (this.fallY - this.y) * k;
      this.spr
        .setPosition(this.x, this.y - 9 + p * p * 9)
        .setScale(1 - p * 0.8)
        .setAngle(p * 220)
        .setAlpha(1 - p * p * 0.75);
      this.gunSpr.setVisible(false);
      this.gunSpr2.setVisible(false);
      this.shadow.setVisible(false);
      this.chargeGlow.setVisible(false);
      this.bar.clear();
      if (this.fallT <= 0) {
        this.spr.setScale(1).setAngle(0).setAlpha(1);
        this.shadow.setVisible(true);
        sc.fallLand();
      }
      return;
    }
    if (this.gadgetCd > 0) this.gadgetCd -= dt * (this.items.includes('toolbelt') ? 1.4 : 1);
    if (this.gadget2 && this.gadget2.cd > 0) this.gadget2.cd -= dt * (this.items.includes('toolbelt') ? 1.4 : 1);
    if (inp.swapG) this.swapGadget();
    if (this.shieldT > 0) {
      this.shieldT -= dt;
      this.scene.bullets.clearEnemy(this.x, this.y - 7, 17);
    }
    if (this.odT > 0) {
      this.odT -= dt;
      // Overdrive Cell: you leave a hot trail while it lasts
      if (Math.random() < dt * 40) sc.fx.embers(this.x + (Math.random() - 0.5) * 8, this.y - 4, 0xffa040, 1);
    }
    // with no gadget in hand, the gadget key is a spare roll key
    if (inp.gadget) {
      if (this.gadget) this.useGadget();
      else inp.roll = true;
    }
    this.aim = inp.aimAngle;
    if (this.invT > 0) this.invT -= dt;
    if (this.safeT > 0) this.safeT -= dt;
    if (this.dualCd > 0) this.dualCd -= dt;
    if (this.fireCd > 0) this.fireCd -= dt;
    if (this.rollCdT > 0) this.rollCdT -= dt;
    this.kick *= Math.pow(0.0001, dt);

    // weapon switching
    if (inp.select >= 0) this.switchTo(inp.select);
    if (inp.swap && this.guns.length > 1)
      this.switchTo((this.cur + Math.sign(inp.swap) + this.guns.length) % this.guns.length);

    // roll. A press slightly too early is remembered, so it never feels dropped. A mech cannot roll.
    if (this.mechT > 0) this.rollBuf = 0;
    else if (inp.roll) this.rollBuf = 0.16;
    if (this.rollBuf > 0) {
      this.rollBuf -= dt;
      if (!this.rolling && this.rollCdT <= 0) {
        this.rollBuf = 0;
        // mouse players roll toward the pointer (a setting); sticks and thumbs roll the way they move
        let dx = inp.mx,
          dy = inp.my;
        if ((rollToPointer() && !inp.usingPad) || (!dx && !dy)) {
          dx = Math.cos(this.aim);
          dy = Math.sin(this.aim);
        }
        const l = Math.hypot(dx, dy);
        this.rollDX = dx / l;
        this.rollDY = dy / l;
        this.rolling = true;
        this.rollT = 0;
        this.rollHit = [];
        if (this.rollLoad && !this.gun.out && this.gun.ammo > 0 && this.gun.clip < this.clipSize(this.gun.id)) {
          // Roll Loader: the roll does the reload
          this.reloadT = 0;
          this.finishReload();
          this.streak = 0;
          this.emptyTold = false;
          sc.fx.text(this.x, this.y - 24, 'LOADED', '#ffd76a', 9);
        }
        sfx('roll');
        sc.fx.dustAt(this.x, this.y, 4);
      }
    }

    if (this.rolling) {
      const DUR = 0.4;
      this.rollT += dt;
      const t = this.rollT / DUR,
        sp = this.speed * (2.5 - 1.5 * t) * this.rollBoost;
      if (this.combos.has('rocket')) {
        for (const e of sc.enemies) {
          if (e.dead || this.rollHit.includes(e) || Math.hypot(e.x - this.x, e.y - e.oy - (this.y - 7)) > e.r + 9)
            continue;
          this.rollHit.push(e);
          sc.hitEnemy(e, 16 * this.dmgMul, null);
          e.kx += this.rollDX * 120;
          e.ky += this.rollDY * 120;
          sc.fx.sparks(e.x, e.y - e.oy, 0xffb060, 6);
          sfx('hit');
        }
      }
      sc.moveBox(this, this.rollDX * sp * dt, this.rollDY * sp * dt);
      this.vx = this.rollDX * this.speed;
      this.vy = this.rollDY * this.speed;
      this.dustT -= dt;
      if (this.dustT <= 0) {
        this.dustT = 0.05;
        sc.fx.dustAt(this.x, this.y, 1);
      }
      if (this.rollT >= DUR) {
        this.rolling = false;
        this.rollCdT = this.rollCd;
        if (this.whoopee) sc.whoopee(this.x, this.y - 4);
      }
    } else {
      // starts and stops almost at once. On a sheet of ice (Cold Storage) you slide instead, unless you hover.
      const k = 1 - Math.exp(-dt * (!this.hover && !this.cleats && sc.iceAt(this.x, this.y - 2) ? 4.5 : 70));
      // just climbed out of a hole: a short pause, so a held key does not walk you straight back in
      const go = this.lockT > 0 ? 0 : 1;
      if (this.lockT > 0) this.lockT -= dt;
      const sp = this.speed * (this.mechT > 0 ? 0.85 : 1);
      this.vx += (inp.mx * go * sp - this.vx) * k;
      this.vy += (inp.my * go * sp - this.vy) * k;
      sc.moveBox(this, this.vx * dt, this.vy * dt);
      if (sc.belts.length) sc.beltPush(this, dt);
      if (inp.mx || inp.my) this.walkT += dt;
      else this.walkT = 0;
    }

    // holes in the floor: a roll carries you over, walking in drops you
    if (this.mechT > 0) {
      // the mech steps right over holes
    } else if (!this.rolling && this.hover) {
      if (sc.pitAt(this.x, this.y - 3) && Math.random() < dt * 30)
        sc.fx.embers(this.x + (Math.random() - 0.5) * 6, this.y, 0xff9a3c, 1);
    } else if (!this.rolling) {
      if (sc.pitAt(this.x, this.y - 3)) sc.fallInPit();
      else if (!sc.boxSolid(this.x, this.y - this.hh, this.hw + 5, this.hh + 5, true)) {
        this.safeX = this.x;
        this.safeY = this.y;
      }
    }

    // reload. Press reload again inside the gold zone for a perfect reload.
    if (this.reloadT > 0) {
      if (!inp.fire) this.reloadClickOk = true;
      if ((inp.reload || (inp.fireJust && this.reloadClickOk && !inp.usingPad)) && !this.reloadTried) {
        this.reloadTried = true;
        // the timing click itself never fires a shot: the mouse has to be let go first
        if (!inp.reload) {
          this.fireCd = Math.max(this.fireCd, 0.15);
          inp.holdFire = true;
          inp.fire = false;
          inp.fireJust = false;
        }
        const p = 1 - this.reloadT / this.reloadDur;
        if (p >= this.reloadZone[0] && p <= this.reloadZone[1]) {
          this.reloadT = 0;
          this.finishReload();
          this.hotClip = true;
          if (this.items.includes('rod')) sc.rodZap(this.combos.has('conductor') ? 6 : 3);
          sfx('perfect');
          sc.fx.text(this.x, this.y - 24, 'PERFECT!', '#ffd76a', 10);
          sc.fx.ring(this.x, this.y - 7, 1.6, 0xffd76a, 240);
        } else {
          this.reloadJam = true;
          sfx('deny');
        }
      }
      if (this.reloadT > 0) {
        this.reloadT -= dt;
        if (this.reloadT <= 0) this.finishReload();
      }
    } else if (inp.reload) this.startReload();

    if (this.shellCd > 0) this.shellCd -= dt;
    if (this.juggleCd > 0) this.juggleCd -= dt;
    // in the mech, the fire button works the rockets
    if (this.mechT > 0) {
      updateMech(sc, dt, inp.fire && !this.dead);
      if (inp.emp) this.useEmp();
      this.itemTick(dt);
      this.draw(dt);
      return;
    }

    // shooting
    const g = this.gun,
      def = GUNS[g.id];
    if (inp.fireJust && this.fireCd > 0 && def.delay >= 180 && this.fireCd < (def.delay / 1000) * 0.35) this.fireCd = 0; // quick fingers fire faster
    if (def.charge) {
      const ready = this.reloadT <= 0 && this.fireCd <= 0 && g.clip > 0;
      if (inp.fire && !this.rolling && ready) {
        this.chargeT = Math.min(def.charge, this.chargeT + dt * (this.combos.has('breakfast') ? 2 : 1));
        if (this.chargeT >= def.charge && !this.whistled) {
          this.whistled = true;
          sfx('whistle');
        }
      } else if (this.chargeT > 0) {
        if (!inp.fire && !this.rolling) {
          this.tryFire(this.chargeT / def.charge);
          this.chargeT = 0;
          this.whistled = false;
        }
      } else if (inp.fire && !this.rolling) this.tryFire(0);
    } else if (inp.fire && !this.rolling) this.tryFire(0);
    // the rest of a burst follows by itself
    if (this.burstLeft > 0) {
      this.burstCd -= dt;
      if (this.rolling || this.gun !== g) this.burstLeft = 0;
      else if (this.burstCd <= 0) {
        this.burstLeft--;
        this.burstCd = 0.075;
        this.burstFree = true;
        this.tryFire(this.burstCharge);
      }
    }
    if (this.beamT > 0) {
      this.beamT -= dt;
      const L = this.beamLook,
        x = this.x + Math.cos(this.aim) * 3,
        y = this.y - 6 + Math.sin(this.aim) * 3,
        a = this.beamAim(x, y, this.aim, L.range);
      // Twin Barrel and Rear Guard give a held beam more than one line
      for (const off of L.angles) {
        const segs = castBeam(sc, x, y, a + off, { range: L.range, bounces: L.bounces, dmg: 0, width: L.width });
        const tip = fromTip(segs, off === Math.PI ? 6 : GUNS[this.gun.id].len - 1);
        drawBeam(sc.laserG, tip, L.color, L.width * (0.85 + 0.3 * Math.random()), Math.min(1, this.beamT / 0.05));
      }
    }
    if (inp.emp) this.useEmp();
    this.itemTick(dt);

    this.draw(dt);
  }

  /** Seeker Chip on a laser: light cannot curve, so the gun leans toward an enemy that is nearly in line. */
  beamAim(x: number, y: number, a: number, range: number): number {
    if (!this.mods.seeker) return a;
    const sc = this.scene;
    let best = 0.2,
      to = a;
    for (const e of sc.enemies) {
      if (e.dead || !e.live) continue;
      const dx = e.x - x,
        dy = e.y - e.oy - y;
      if (dx * dx + dy * dy > range * range) continue;
      const at = Math.atan2(dy, dx),
        off = Math.abs(Phaser.Math.Angle.Wrap(at - a));
      if (off < best && sc.los(x, y, e.x, e.y - e.oy)) {
        best = off;
        to = at;
      }
    }
    return to;
  }

  useEmp() {
    const sc = this.scene;
    if (this.emps <= 0) {
      sfx('deny');
      return;
    }
    if (sc.play && sc.play.kind === 'press') {
      // the Stress Test is about dodging: wiping its shots away would be a free win
      sc.toast('No EMPs in the Stress Test', '#ff7aa8');
      sfx('deny');
      return;
    }
    this.emps--;
    sc.empBlast(this.x, this.y - 6);
    if (this.items.includes('cable') && this.gadget && this.gadgetCd > 0) {
      this.gadgetCd = Math.max(0, this.gadgetCd - 15);
      sc.fx.icon(this.x, this.y - 30, 'it_cable', 2);
      sc.fx.text(this.x, this.y - 22, this.gadgetCd > 0 ? '-15 SEC' : 'GADGET READY', '#7ef4ff', 9);
    }
    if (this.combos.has('storm')) {
      for (const e of sc.enemies) {
        if (e.dead || Math.hypot(e.x - this.x, e.y - this.y) > 230) continue;
        sc.fx.lightning(this.x, this.y - 7, e.x, e.y - e.oy);
        sc.hitEnemy(e, 22 * this.dmgMul, null, true);
      }
      sfx('zap');
    }
  }

  tryFire(charge: number) {
    const sc = this.scene,
      g = this.gun,
      def = GUNS[g.id],
      C = this.combos;
    // the second and third shot of a burst are part of the same pull: no clip, no waiting
    const free = this.burstFree;
    this.burstFree = false;
    if (!free && (this.fireCd > 0 || this.reloadT > 0 || g.out)) return;
    if (!free && g.clip <= 0) {
      if (g.ammo > 0) {
        // an empty clip waits for a fresh click (sticks and thumbs reload by themselves)
        if (sc.inp.fireJust || sc.inp.usingPad) this.startReload();
        else if (!this.emptyTold) {
          this.emptyTold = true;
          sfx('empty');
          sc.fx.text(this.x, this.y - 24, 'EMPTY', '#ffd76a');
        }
      } else if (sc.inp.fireJust || !this.dryTold) {
        this.dryTold = true;
        sfx('empty');
        this.fireCd = 0.3;
        sc.fx.text(this.x, this.y - 24, 'OUT OF AMMO', '#ff7a8a');
      }
      return;
    }
    if (def.costScrap && this.scrap < def.costScrap) {
      sfx('empty');
      this.fireCd = 0.4;
      sc.toast('No scrap left to shoot', '#f5b680');
      return;
    }
    let slot = 0;
    if (def.orbit) {
      const used = sc.bullets.list.filter((b) => b.active && b.orbit).map((b) => b.slot);
      if (used.length >= 6) {
        this.fireCd = 0.2;
        return;
      }
      // spread the orbs out: take the free slot farthest from the others
      for (const s of [0, 3, 1, 4, 2, 5])
        if (!used.includes(s)) {
          slot = s;
          break;
        }
    }
    // Opening Round: the first shot out of a full clip
    const clip = this.clipSize(g.id),
      opener = this.opening && !free && this.odT <= 0 && clip >= 3 && g.clip >= clip;
    if (this.odT <= 0 && !free) g.clip--;
    // Grand Finale: the last one in the clip. Guns that hold one or two shots would only have last shots.
    const finale = !free && this.odT <= 0 && clip >= 3 && g.clip === 0 && this.items.includes('lastshot'),
      juggled = this.juggleOn && !free;
    if (juggled) this.juggleOn = false;
    if (!free) {
      this.burstCharge = charge;
      if (def.burst) {
        this.burstLeft = def.burst - 1;
        this.burstCd = 0.075;
      }
      // Echo Chamber: every fifth shot goes off a second time
      if (this.echo && !def.orbit && ++this.echoN >= (C.has('feedback') ? 3 : 5)) {
        this.echoN = 0;
        this.burstLeft++;
        this.burstCd = Math.min(this.burstCd || 0.09, 0.09);
        sc.fx.ring(this.x, this.y - 7, 1.1, 0x7ef4ff, 160);
      }
    }
    if (def.costScrap) this.scrap -= def.costScrap;
    const wound = def.spin && C.has('handcrank') ? 1 : this.spin;
    this.fireCd =
      def.delay /
      1000 /
      this.fireMul /
      (this.odT > 0 ? 2 : 1) /
      (1 + (def.spin || 0) * wound + (this.flywheel ? 0.45 * this.spin : 0));

    let a0 = this.aim;
    const cos = Math.cos(a0),
      sin = Math.sin(a0);
    const gx = this.x + cos * 5,
      gy = this.y - 6 + sin * 4;
    const mx = gx + cos * def.len,
      my = gy + sin * def.len; // gun tip, for the flash
    // Bullets start at the hand, not the gun tip, so point-blank shots still hit.
    const bx = this.x + cos * 3,
      by = this.y - 6 + sin * 3;
    const inp = sc.inp;
    if (!inp.usingPad) {
      if (Math.hypot(inp.aimX - this.x, inp.aimY - (this.y - 6)) > 20) a0 = Math.atan2(inp.aimY - by, inp.aimX - bx);
    } else {
      // gentle aim help for sticks and thumbs
      let best = 0.28,
        tgt: Enemy | null = null;
      for (const e of sc.enemies) {
        if (e.dead || !e.live) continue;
        const ex = e.x - bx,
          ey = e.y - e.oy - by,
          d = Math.hypot(ex, ey);
        if (d > 250) continue;
        const diff = Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(ey, ex) - a0));
        if (diff < best && sc.los(bx, by, e.x, e.y - e.oy)) {
          best = diff;
          tgt = e;
        }
      }
      if (tgt) a0 = Math.atan2(tgt.y - tgt.oy - by, tgt.x - bx);
    }

    // The Wildcard borrows another gun's bullets for this shot.
    let id = g.id,
      src = def;
    if (def.wild) {
      id = WILD_POOL[Math.floor(Math.random() * WILD_POOL.length)];
      src = GUNS[id];
    }

    let crit = false;
    if (id === 'lucky7') {
      this.sevenCount++;
      if (this.sevenCount % (C.has('jackpot') ? 4 : 7) === 0) crit = true;
    }
    const dice = this.dice && Math.random() < (def.wild && C.has('double') ? 0.5 : this.diceOdds);
    const c = charge || 0,
      full = c >= 0.999;
    let count = src.count,
      spread = src.spread,
      dmgMul = this.dmgMul * (this.hotClip ? 1.25 : 1) * (dice ? 2 : 1) * (1 + 0.25 * (g.lvl || 0)),
      rangeMul = 1;
    if (id === 'prism' && C.has('rainbow')) {
      count = 7;
      spread = 56;
    }
    if (id === 'stapler' && C.has('paperwork')) {
      count = 4;
      spread = 12;
    }
    if (id === 'icefork' && C.has('trident')) {
      count = 5;
      spread = 34;
    }
    if (id === 'nova' && C.has('supernova')) count *= 2;
    if (id === 'bigbang' && C.has('crunch')) count = 14;
    if (id === 'confetti' && C.has('bigparty')) count *= 2;
    if (id === 'glove' && C.has('onetwo')) {
      count = 2;
      spread = 16;
    }
    if (this.shaky && count > 0) spread += 4; // too much coffee
    if (id === 'coin' && C.has('trustfund')) dmgMul *= 2;
    if (id === 'ember' && C.has('blueflame')) {
      dmgMul *= 1.6;
      rangeMul *= 1.4;
    }
    if (id === 'recycler') dmgMul *= 1 + 0.25 * Math.min(8, this.streak);
    if (opener) dmgMul *= C.has('quickdraw') ? 5 : 3;
    if (finale) dmgMul *= 4;
    if (juggled) dmgMul *= 2;
    // Steady Hands: planted feet, harder hits
    const planted = this.steady && Math.hypot(this.vx, this.vy) < 14;
    if (planted) dmgMul *= 1.4;
    const mode = src.charge ? src.chargeMode || 'steam' : null;
    if (mode === 'steam') {
      count = 4 + Math.round(10 * c);
      spread = 30 + 12 * c;
      dmgMul *= 1 + 1.3 * c;
      rangeMul = 1 + 0.8 * c;
    }
    if (mode === 'volley') {
      count = 1 + Math.round(7 * c);
      spread = 4 + 12 * c;
    }
    if (mode === 'beam') {
      dmgMul *= 1 + 4 * c;
      rangeMul = 1 + 0.5 * c;
    }
    if (mode === 'blast') dmgMul *= 1 + 2.5 * c;
    const M = this.mods,
      plain = !src.orbit && id !== 'wrench' && !src.vac && !src.anvil;
    if (M.twin && !src.vac && !src.anvil) {
      count += 1;
      spread = Math.max(spread, id === 'wrench' ? 24 : 7);
    }
    if (id === 'wrench') dmgMul *= 1 + 0.5 * this.catchStack;
    const scoped = this.scope && !src.orbit && id !== 'wrench';
    if (scoped) {
      spread *= 0.6;
      rangeMul *= 1.25;
    }

    // counted per pull of the trigger, not per pellet
    const bombShot = M.bomb && plain && (this.bombN = (this.bombN || 0) + 1) % 5 === 0;
    const luckyShot = M.lucky && Math.random() < 1 / 6;
    // guns without bullets: the upgrades that act on what you hit still work on them
    if (src.vac || src.anvil || src.beam) dmgMul *= (M.heavy ? 1.15 : 1) * (luckyShot ? 3 : 1);
    if (src.vac) {
      const reach = src.range * rangeMul * (C.has('suction') ? 2 : 1);
      if (M.twin) dmgMul *= 1.5; // two hoses pull harder
      sc.vacuum(bx, by, a0, reach, src.dmg * dmgMul);
      if (this.rear) sc.vacuum(bx, by, a0 + Math.PI, reach, src.dmg * dmgMul);
    }
    if (src.anvil) {
      // the anvil lands where you point, as far as the remote reaches
      const far = inp.usingPad ? 110 : Math.hypot(inp.aimX - bx, inp.aimY - by);
      const d = Math.min(src.range * rangeMul, far);
      const piano = C.has('piano') && ++this.anvilN % 3 === 0,
        big = (M.bore ? 1.25 : 1) * ((this.bombN = (this.bombN || 0) + 1) % 5 === 0 && M.bomb ? 1.6 : 1),
        at = (a: number, r: number) =>
          sc.dropAnvil(bx + Math.cos(a) * r, by + Math.sin(a) * r, src.dmg * dmgMul, piano, big);
      at(a0, d);
      if (M.twin) at(a0 + 0.35, d); // a second one, next to it
      if (this.rear) at(a0 + Math.PI, Math.min(d, 70));
      if (luckyShot) sc.fx.text(this.x, this.y - 22, 'LUCKY!', '#ffd866', 10, 12, 500);
    }
    if (src.vac || src.anvil) count = 0; // these two do their work without bullets
    if (src.beam) {
      // lasers: no bullets, a line that hits at once. Bullet upgrades that make sense for light still count.
      const fan = (spread * Math.PI) / 180,
        held = src.beam === 'hold',
        // a held beam hits many times a second, so each touch carries only part of an upgrade
        weight = held ? 0.2 : 1,
        color =
          luckyShot || opener || finale
            ? 0xffd76a
            : M.sauce || this.mood === 0
              ? 0xff9a3c
              : M.freezer || this.mood === 1
                ? 0x9fdcff
                : FLASH_TINT[src.kind] || 0x7ef4ff,
        width =
          (held ? 1.5 : 2) * (M.bore ? 1.5 : 1) * (this.hot || this.hotClip ? 1.3 : 1) * (luckyShot && !held ? 1.6 : 1),
        range = src.range * rangeMul,
        aim = this.beamAim(bx, by, a0, range),
        angles: number[] = [];
      // Bomb Bullets on a laser: every fifth pulse, or one touch in twenty-five of a held beam, ends in a blast
      let bomb = false;
      if (M.bomb) {
        const was = Math.floor((this.bombN || 0) / 5 + 1e-6);
        this.bombN = (this.bombN || 0) + weight;
        bomb = Math.floor(this.bombN / 5 + 1e-6) > was;
      }
      for (let i = 0; i < count; i++) angles.push(count > 1 ? (i / (count - 1) - 0.5) * fan : 0);
      if (this.rear) angles.push(Math.PI);
      for (const off of angles) {
        if (free && held) continue;
        let first: Enemy | null = null;
        const hitDmg = src.dmg * dmgMul * (crit ? 7 : 1);
        const segs = castBeam(sc, bx, by, aim + off, {
          range,
          bounces: (src.bounce || 0) + (this.grease ? 1 : 0) + (id === 'mlaser' && C.has('hall') ? 3 : 0),
          dmg: hitDmg,
          width,
          burn: id === 'cutter' && C.has('weld') ? 2 : 0,
          quiet: held,
          onHit: (e) => {
            const d = Math.hypot(e.x - bx, e.y - e.oy - by);
            if (!first || d < Math.hypot(first.x - bx, first.y - first.oy - by)) first = e;
            if (luckyShot && !held) sc.fx.text(e.x, e.y - e.oy - 10, 'LUCKY!', '#ffd866', 10, 12, 500);
            sc.upgradeHit(e, hitDmg / weight, weight, bx, by);
            return M.grow ? 1 + 0.6 * Math.min(1, d / 170) : 1;
          },
        });
        if (bomb && segs.length) {
          const t = first as Enemy | null,
            end = segs[0];
          sc.explode(t ? t.x : end.x2, t ? t.y - t.oy : end.y2, 30, (hitDmg / weight) * 1.5, true, null);
          bomb = false;
        }
        for (const c of sc.copies) {
          const ca = copyAim(sc, c) + off,
            path = castBeam(sc, c.x, c.y - 6, ca, {
              range,
              bounces: (src.bounce || 0) + (this.grease ? 1 : 0),
              dmg: hitDmg,
              width,
              quiet: held,
              onHit: (e) => {
                sc.upgradeHit(e, hitDmg / weight, weight, c.x, c.y - 6);
                return 1;
              },
            });
          flashBeam(sc, fromTip(path, src.len + 2), color, width);
        }
        if (src.beam === 'pulse') flashBeam(sc, fromTip(segs, off === Math.PI ? 6 : src.len - 1), color, width);
        else {
          // a held beam is redrawn every frame from the hand (see update), so it never flickers between ticks
          this.beamT = 0.1;
          this.beamLook = {
            range,
            bounces: (src.bounce || 0) + (this.grease ? 1 : 0),
            color,
            width,
            angles,
          };
          for (const s of segs) if (Math.random() < 0.5) sc.fx.sparks(s.x2, s.y2, color, 1);
        }
      }
      count = 0;
    }
    let firstShot: (ShotOptions & { dmg: number }) | null = null;
    for (let i = 0; i < count; i++) {
      let a = a0;
      const sp = (spread * Math.PI) / 180;
      if (src.ring) a += (i / count) * Math.PI * 2;
      else if (id === 'hive') a += ((i - (count - 1) / 2) / (count - 1)) * sp;
      else a += (Math.random() - 0.5) * sp;
      const speed =
        src.speed *
        (scoped ? 1.25 : 1) *
        (1 + (Math.random() - 0.5) * 2 * (src.speedVar || (mode === 'steam' || mode === 'volley' ? 0.2 : 0)));
      const o: ShotOptions & { dmg: number } = {
        x: bx,
        y: by,
        angle: a,
        speed,
        kind: src.kind,
        friendly: true,
        dmg: src.dmg * dmgMul,
        life: (src.range * rangeMul + src.len + 2) / speed,
        pierce: src.pierce,
        bounce: src.bounce,
        explode: src.explode,
        exDmg: (src.exDmg || 0) * dmgMul,
        chain: src.chain,
        burn: src.burn,
        chill: src.chill,
        homing: src.homing,
        dance: src.dance,
        shrink: src.shrink,
        bubble: src.bubble,
        pop: src.pop,
        well: src.well,
        dice,
        far: src.far,
        trick: src.trick,
        knock: src.knock,
        // seen from the tip of the gun on, not from inside the robot
        hide: src.ring || src.orbit ? 0 : src.len + 1,
      };
      if (id === 'stapler') o.tint = 0xd9e2f2;
      if (id === 'bolter') {
        o.tint = 0xffc46a;
        o.scale = 1.35;
      }
      if (id === 'ricochet') {
        o.tint = 0xc9a4f5;
        if (C.has('bankroll')) o.trick = 1.4;
      }
      if (id === 'pinball') {
        o.tint = 0xdfe6f2;
        o.scale = 1.4;
        if (C.has('tilt')) o.trick = 1.3;
      }
      if (id === 'dozer') {
        o.tint = 0xffc93c;
        if (C.has('roadworks')) o.pierce = 1;
        if (C.has('snowplough')) {
          o.chill = 1;
          o.tint = 0xc9f0ff;
        }
      }
      if (id === 'bolter' && C.has('skewer')) o.pierce = 99;
      if (id === 'nailrack' && C.has('nailstorm')) o.pierce = 99;
      if (id === 'ember' && C.has('blueflame')) {
        o.tint = 0x6cc0f0;
        o.burn = 4.5;
      }
      if (id === 'lobber' && C.has('firebomb')) {
        o.burn = 4;
        o.tint = 0xff7a2c;
      }
      if (id === 'flare') {
        o.tint = 0xff7a2c;
        o.scale = 1.3;
        o.glowMul = 1.8;
      }
      if (id === 'nova') o.tint = 0xffd76a;
      if (id === 'hook') {
        o.tint = 0xb9c5d9;
        o.scale = 1.2;
        o.paint = true;
        if (C.has('reel')) o.freeze = true;
      }
      if (id === 'confetti') {
        o.tint = PARTY[Math.floor(Math.random() * PARTY.length)];
        o.party = true;
      }
      if (id === 'glove') o.scale = 1.3;
      if (id === 'recycler') {
        o.tint = 0x8cf08a;
        o.scale = 1.3 + 0.06 * Math.min(8, this.streak);
      }
      if (id === 'longshot') {
        o.tint = 0xffb09a;
        if (C.has('deadeye')) {
          o.far = 2;
          o.pierce = 99;
        }
      }
      if (id === 'trick') o.tint = 0xb8ffb0;
      if (id === 'dart') {
        o.tint = 0xff9a8a;
        if (C.has('bullseye')) o.pierce = 2;
      }
      if (id === 'cracker') {
        o.tint = 0xff7a5a;
        if (C.has('skipper')) o.bounce = 3;
      }
      if (id === 'squall' && C.has('thunderhead')) o.chain = 3;
      if (id === 'bigbang') o.tint = 0xffe08a;
      if (id === 'ball') {
        o.scale = 1.7;
        if (C.has('thunder')) o.chain = 7;
      }
      if (id === 'pulse' && C.has('overload')) {
        o.explode = 14;
        o.exDmg = o.dmg * 0.6;
      }
      if (id === 'blower' && C.has('tailwind')) {
        o.burn = 3;
        o.tint = 0xff9a3c;
      }
      if (id === 'sparkplug' && C.has('livewire')) {
        o.chain = 1;
        o.tint = 0xa08cff;
      }
      if (id === 'scatter' && C.has('dragon')) {
        o.burn = 3;
        o.tint = 0xff7a2c;
      }
      if (id === 'scatter' && C.has('pinball')) o.bounce = 2;
      if (id === 'needle' && C.has('icicle')) {
        o.freeze = true;
        o.tint = 0xc9f0ff;
      }
      if (id === 'lobber' && C.has('shrapnel')) o.shrapnel = true;
      if (id === 'rivet' && C.has('guided')) o.homing = 2.6;
      if (id === 'sunbeam' && C.has('solar')) {
        o.burn = 3;
        o.tint = 0xff9a3c;
      }
      if (id === 'quacker' && C.has('rubber')) {
        o.bounce! += 3;
        o.pierce = 2;
      }
      if (id === 'toaster' && (C.has('breakfast') || Math.random() < src.burnt!)) {
        o.kind = 'toastb';
        o.burn = 3;
      }
      if (id === 'bubble') {
        o.wave = 0.3;
        o.waveF = 5;
      }
      if (id === 'coin') o.coin = true;
      if (id === 'wrench') {
        o.boomerang = true;
        if (i === 0) o.gun = g; // only the first one is your gun: an extra wrench just flies out and back
        o.range = src.range;
        o.life = 6;
        g.out = true;
      }
      if (id === 'gyro') {
        o.orbit = src.orbit;
        o.slot = (slot + 3 * i) % 6; // an extra orb goes to the other side
        o.life = src.orbit;
        if (C.has('glitter')) o.dance = 1.2;
      }
      if (mode === 'steam' && full) {
        o.pierce = 4;
        o.knock = 120;
      }
      if (mode === 'beam') {
        o.pierce = full ? 99 : 1 + Math.round(3 * c);
        o.scale = 0.8 + 0.9 * c;
        o.tint = 0x7ef4ff;
        if (full) o.far = 1;
      }
      if (mode === 'blast') {
        o.explode = src.explode! + 30 * c;
        o.scale = 1 + 0.7 * c;
      }
      if (plain) {
        // bullet upgrades that change how a shot flies
        if (M.drill) o.pierce = (o.pierce || 0) + 1;
        if (M.seeker && !NO_BOUNCE[o.kind]) o.homing = Math.max(o.homing || 0, 2.4);
        if (M.pop && !o.explode) {
          o.explode = 13;
          o.exDmg = o.dmg * 0.5;
        }
        if (M.grow) o.grow = true;
        if (M.split && !o.explode) o.split = true;
      }
      {
        // and the ones that change what it does when it hits: these work on every gun, the wrench and the orbs too
        if (M.tesla) o.chain = Math.max(o.chain || 0, 1);
        if (M.sauce) o.burn = Math.max(o.burn || 0, 2);
        if (M.freezer) o.chill = Math.max(o.chill || 0, 0.6);
        if (M.bore) {
          o.scale = (o.scale || 1) * 1.35;
          o.rMul = 1.35;
        }
        if (M.heavy) {
          o.dmg *= 1.15;
          if (!(o.knock! < 0)) o.knock = Math.max(o.knock || 0, 95); // a hook still pulls
        }
        // Mood Ring: this room's mood rides on every shot
        if (this.mood === 0) {
          o.burn = Math.max(o.burn || 0, 2);
          if (!o.tint) o.tint = 0xff9a3c;
        } else if (this.mood === 1) {
          o.chill = Math.max(o.chill || 0, 0.6);
          if (!o.tint) o.tint = 0x9fdcff;
        } else if (this.mood === 2) {
          o.chain = Math.max(o.chain || 0, 1);
          if (!o.tint) o.tint = 0xb9a4ff;
        }
        if (M.paint) {
          o.paint = true;
          if (!o.tint) o.tint = 0xff8ab8;
        }
        if (luckyShot) {
          o.dmg *= 3;
          o.lucky = true;
          o.scale = (o.scale || 1) * 1.4;
          o.tint = 0xffd76a;
          o.glowMul = 1.7;
        }
        if (bombShot && i === 0) {
          o.explode = Math.max(o.explode || 0, 30);
          o.exDmg = Math.max(o.exDmg || 0, o.dmg * 1.5);
          o.scale = (o.scale || 1) * 1.6;
          o.tint = 0xff9a3c;
          o.split = false;
        }
      }
      if (this.grease && !NO_BOUNCE[o.kind]) o.bounce = (o.bounce || 0) + 1;
      // upgrades show on the shots: Hot Loads and a perfect reload make them bigger and red-hot, the scope stretches them
      if (this.hot || this.hotClip) {
        o.scale = (o.scale || 1) * (this.hot && this.hotClip ? 1.5 : 1.3);
        o.glowMul = 1.7;
        if (!o.tint) o.tint = this.hot ? 0xff7a1c : 0xffd76a;
      }
      if (scoped) o.stretch = 1.5;
      if (dice) o.scale = (o.scale || 1) * 1.35;
      if (opener || planted || finale || juggled) {
        o.glowMul = 1.9;
        if ((opener || finale) && C.has('bookends')) o.pierce = 99;
        if (opener || finale) {
          o.scale = (o.scale || 1) * 1.5;
          o.tint = 0xffd76a;
        }
      }
      if (crit) {
        o.dmg *= 7;
        o.scale = 1.9;
        o.crit = true;
        o.pierce = 3;
      }
      if (!firstShot) firstShot = o;
      sc.bullets.fire(o);
      // paper copies fire the same shot, from where they stand
      if (!src.orbit)
        for (const c of sc.copies) {
          const ca = copyAim(sc, c);
          sc.bullets.fire({
            ...o,
            x: c.x + Math.cos(ca) * 3,
            y: c.y - 6 + Math.sin(ca) * 3,
            angle: ca + (a - a0),
            gun: undefined,
            coin: false,
          });
        }
    }

    // Rear Guard: one more shot, straight back, with every upgrade the first one had
    if (this.rear && !src.orbit && !src.ring && firstShot)
      sc.bullets.fire({ ...firstShot, angle: a0 + Math.PI, coin: false, gun: undefined, hide: 7 });
    if (opener) sc.fx.text(this.x, this.y - 22, 'OPENER', '#ffd76a', 9, 10, 400);
    if (finale) {
      sc.fx.text(this.x, this.y - 22, 'FINALE', '#ffd76a', 9, 10, 400);
      for (const c of PARTY) sc.fx.sparks(mx, my, c, 2, a0, 40);
    }
    if (src.blow) sc.bullets.blow(this.x, this.y - 6, a0, 86, 0.6);
    const kick = src.kick * (full ? 2 : 1);
    this.kick = kick;
    sc.kickCam(a0, kick);
    if (kick >= 4) {
      this.vx -= Math.cos(a0) * kick * 7;
      this.vy -= Math.sin(a0) * kick * 7;
    }
    if (id !== 'gyro' && id !== 'wrench' && !src.vac && !src.anvil)
      sc.fx.muzzle(
        mx,
        my,
        a0,
        FLASH_TINT[src.kind] || 0xffe08a,
        src.kind === 'flame' || src.beam === 'hold' ? 0.5 : crit || full ? 1.6 : 1,
      );
    if (SHELL_KINDS[src.kind]) sc.fx.shell(gx, gy, a0);
    sc.fx.shake(60, src.shake * 0.5 * (crit ? 3 : full ? 2.5 : 1));
    sfx(crit ? 'seven' : def.wild ? 'card' : src.snd);
    if (crit) sc.fx.text(this.x, this.y - 22, '777!', '#ffd866', 12);
    // dual wield: the partner gun fires along, at its own pace, without using ammo
    const pid = this.dualOf(g.id);
    if (pid && this.dualCd <= 0) {
      const s2 = GUNS[pid];
      this.dualCd = s2.delay / 1000 / this.fireMul;
      const ox = -Math.sin(a0) * 5,
        oy = Math.cos(a0) * 4;
      for (let i = 0; i < s2.count; i++) {
        const a = a0 + ((Math.random() - 0.5) * s2.spread * Math.PI) / 180;
        sc.bullets.fire({
          x: bx + ox,
          y: by + oy,
          angle: a,
          speed: s2.speed,
          kind: s2.kind,
          friendly: true,
          dmg: s2.dmg * this.dmgMul * 0.7,
          life: (s2.range + s2.len + 2) / s2.speed,
          pierce: s2.pierce,
          bounce: s2.bounce,
          explode: s2.explode,
          exDmg: (s2.exDmg || 0) * this.dmgMul * 0.7,
          chain: s2.chain,
          burn: s2.burn,
          chill: s2.chill,
          homing: s2.homing,
          hide: s2.len + 1,
        });
      }
      sc.fx.muzzle(mx + ox, my + oy, a0, FLASH_TINT[s2.kind] || 0xffe08a, 0.8);
    }
    if (g.clip <= 0 && g.ammo > 0 && !g.out && sc.inp.usingPad) this.startReload();
  }

  draw(dt: number) {
    const sc = this.scene,
      cos = Math.cos(this.aim),
      sin = Math.sin(this.aim);
    const left = cos < 0;
    this.shadow.setPosition(this.x, this.y);
    let bob = 0,
      rollF = false;
    if (this.rolling) {
      const t = this.rollT / 0.4;
      const dir = this.rollDX < 0 ? -1 : 1;
      this.spr.setFrame('roll' + (Math.floor(t * 8) & 3)).setFlipX(dir < 0);
      bob = 2 - Math.round(Math.sin(Math.min(1, t) * Math.PI) * 3); // small hop
      rollF = true;
      this.gunSpr.setVisible(false);
      // a fading trail of copies, so the roll reads as fast
      this.ghostT = (this.ghostT || 0) - dt;
      if (this.ghostT <= 0) {
        this.ghostT = 0.05;
        const gh = sc.add
          .image(this.spr.x, this.spr.y, this.spr.texture.key, this.spr.frame.name)
          .setFlipX(this.spr.flipX)
          .setDepth(this.spr.depth - 1)
          .setAlpha(0.4)
          .setTint(0x7ef4ff);
        sc.tweens.add({ targets: gh, alpha: 0, duration: 230, onComplete: () => gh.destroy() });
      }
    } else {
      const moving = this.walkT > 0 && !this.hover; // hovering: the legs hang still and kick up no dust
      const f = moving ? Math.floor(this.walkT * 11) % 4 : 0;
      if (moving && f !== this.lastF && (f === 1 || f === 3)) sc.fx.dustAt(this.x, this.y, 1);
      this.lastF = f;
      const now = sc.time.now;
      // standing: slow breathing, and a blink every few seconds
      // (and every so often, a glance over the shoulder)
      const idle =
        now % 3400 < 130 ? 'bot_blink' : now % 7300 < 650 ? 'bot_look' : now % 1100 < 550 ? 'bot_i0' : 'bot_i1';
      // a wince for a moment after a hit, happy eyes after a room is won
      const face = this.invT > 0.75 ? '_hurt' : this.happyT > 0 ? '_happy' : '';
      this.spr.setFrame(face ? (moving ? 'bot' + f : 'bot') + face : moving ? 'bot' + f : idle).setFlipX(left);
      this.gunSpr.setVisible(true);
    }
    // snap to screen pixels (half a world pixel), the same grid the camera uses, so nothing jitters
    const sx = Math.round(this.x * 2) / 2,
      sy = Math.round(this.y * 2) / 2;
    // Rocket Boosters: you float a few pixels up, bobbing, on a jet of flame, over a smaller shadow
    const hov = this.hover && !rollF ? 5 + Math.round(Math.sin(sc.time.now / 230)) : 0;
    this.shadow.setScale(hov ? 0.65 : 1).setAlpha(hov ? 0.55 : 1);
    if (hov) {
      if (!this.jet) this.jet = sc.add.image(sx, sy, 'glow').setBlendMode('ADD').setTint(0xff9a3c);
      this.jet
        .setVisible(true)
        .setPosition(sx, sy - 3)
        .setScale(0.34 + Math.random() * 0.1, 0.5 + Math.random() * 0.14)
        .setAlpha(0.75)
        .setDepth(this.y - 1);
      this.jetT -= dt;
      if (this.jetT <= 0) {
        this.jetT = 0.05;
        sc.fx.embers(sx + (Math.random() < 0.5 ? -3 : 3), sy - 1, Math.random() < 0.4 ? 0xffe08a : 0xff9a3c, 1);
      }
    } else if (this.jet) this.jet.setVisible(false);
    // a little hop of joy when a room is won
    if (this.happyT > 0) this.happyT -= dt;
    const joy = this.happyT > 0.45 && !rollF ? Math.round(Math.sin(((0.8 - this.happyT) / 0.35) * Math.PI) * 4) : 0;
    this.spr.setPosition(sx, sy + (rollF ? -6 + bob : -9 - hov - joy));
    this.spr.setDepth(this.y);
    // a transformation colours the whole robot (the newest one wins)
    let form: string | null = null;
    for (const f of this.forms) form = f;
    if (form) this.spr.setTint(FORMS[form].tint);
    else this.spr.clearTint();
    // Tiny Top Hat: it does nothing, but you do wear it
    const hat = this.items.includes('tophat');
    if (hat && !this.hatSpr) this.hatSpr = sc.add.image(0, 0, 'atlas', 'tophat').setOrigin(0.5, 1);
    if (this.hatSpr)
      this.hatSpr
        .setVisible(hat && !rollF)
        // down on the head, over the antenna, and it dips with the robot's step (it used to hang above the head)
        .setPosition(this.spr.x, this.spr.y - 4 + (/^bot(_i1|[02](_[a-z]+)?)$/.test(this.spr.frame.name) ? 1 : 0))
        .setDepth(this.y + 0.2)
        .setAlpha(this.spr.alpha);
    // Turtle Shell: it sits on your back, so you can see which side is safe. Faint while it recovers.
    const shell = this.items.includes('shell') && !rollF && this.mechT <= 0;
    if (shell && !this.shellSpr) this.shellSpr = sc.add.image(0, 0, 'atlas', 'it_shell');
    if (this.shellSpr)
      this.shellSpr
        .setVisible(shell)
        .setPosition(sx - cos * 7, sy - 7 - hov - sin * 4)
        .setFlipX(left)
        .setAlpha(this.shellCd > 0 ? 0.25 : 1)
        .setDepth(this.y + (sin > 0.2 ? -0.7 : -0.3));
    const blink = this.invT > 0 && Math.floor(this.invT * 14) % 2 === 0;
    this.spr.setAlpha(blink ? 0.35 : 1);
    this.gunSpr.setAlpha(blink ? 0.35 : 1);

    const k = this.kick;
    const ch = this.chargeT > 0 ? this.chargeT / GUNS[this.gun.id].charge! : 0;
    const jx = ch ? (Math.random() - 0.5) * ch * 1.6 : 0,
      jy = ch ? (Math.random() - 0.5) * ch * 1.6 : 0;
    this.gunSpr.setPosition(sx + cos * (5 - k) + jx, sy - 6 + bob - hov + sin * (4 - k) + jy);
    this.chargeGlow.setVisible(ch > 0);
    if (ch > 0)
      this.chargeGlow
        .setPosition(this.x + cos * 15, this.y - 6 - hov + sin * 13)
        .setScale(0.25 + ch * 0.7)
        .setTint(ch >= 0.999 ? 0xffffff : 0xffd0a0)
        .setAlpha(0.5 + ch * 0.4);
    if (this.hotClip) this.gunSpr.setTint(0xffd27a);
    else this.gunSpr.clearTint();
    this.gunSpr.setRotation(this.aim).setFlipY(left);
    const pid2 = this.gunSpr.visible ? this.dualOf(this.gun.id) : null;
    this.gunSpr2.setVisible(!!pid2);
    if (pid2) {
      if (this.gun2Id !== pid2) {
        this.gun2Id = pid2;
        this.gunSpr2.setFrame('gun_' + pid2);
        this.gunSpr2.setOrigin(4 / this.gunSpr2.width, 0.5);
      }
      this.gunSpr2
        .setPosition(this.gunSpr.x - sin * 5 * (left ? -1 : 1), this.gunSpr.y + cos * 4 * (left ? -1 : 1) + 1)
        .setRotation(this.aim)
        .setFlipY(left)
        .setAlpha(this.gunSpr.alpha)
        .setDepth(this.y + (sin < -0.35 ? -0.6 : 0.4));
    }
    this.gunSpr.setDepth(this.y + (sin < -0.35 ? -0.5 : 0.5));

    // the small dot is the only part of you a bullet can hit
    const showCore = false; // (it used to show a pink dot on your chest when shots were near. It looked like a stuck enemy bullet.)
    this.core.setVisible(showCore);
    if (showCore) this.core.setPosition(this.x, this.y - 7).setAlpha(0.75 + Math.sin(sc.time.now / 70) * 0.25);

    // reload bar above the head
    this.bar.clear();
    if (this.mechT > 0) {
      // inside the mech: only the mech shows
      this.spr.setVisible(false);
      this.gunSpr.setVisible(false);
      this.gunSpr2.setVisible(false);
      if (this.hatSpr) this.hatSpr.setVisible(false);
      if (this.jet) this.jet.setVisible(false);
      this.chargeGlow.setVisible(false);
      drawMech(sc);
      return;
    }
    this.spr.setVisible(true);
    if (this.shieldT > 0) {
      // Bubble Shield: a ring that flickers just before it runs out
      const on = this.shieldT > 0.7 || Math.floor(this.shieldT * 12) % 2;
      this.bar.lineStyle(1, 0x7ef4ff, on ? 0.9 : 0.3).strokeCircle(this.x, this.y - 7, 13);
      this.bar.fillStyle(0x7ef4ff, 0.12).fillCircle(this.x, this.y - 7, 13);
    }
    // sniper guns show a thin sight line up to the first wall
    if (GUNS[this.gun.id].sight && this.reloadT <= 0 && this.rollT <= 0 && !this.dead) {
      const ca = Math.cos(this.aim),
        sa = Math.sin(this.aim),
        x0 = this.x + ca * 14,
        y0 = this.y - 6 + sa * 12;
      let d = 0;
      while (d < 460 && !sc.solidAt(x0 + ca * d, y0 + sa * d)) d += 4;
      this.bar.lineStyle(1, 0xff5a6a, 0.3).lineBetween(x0, y0, x0 + ca * d, y0 + sa * d);
      this.bar.fillStyle(0xff5a6a, 0.8).fillRect(x0 + ca * d - 1, y0 + sa * d - 1, 2, 2);
    }
    if (this.reloadT > 0) {
      const p = 1 - this.reloadT / this.reloadDur,
        w = 22,
        x0 = this.x - w / 2,
        y0 = this.y - 25;
      this.bar.fillStyle(0x0b0e16, 0.9).fillRect(x0 - 1, y0 - 1, w + 2, 5);
      this.bar.fillStyle(0x3a4460, 1).fillRect(x0, y0, w, 3);
      if (!this.reloadTried)
        this.bar
          .fillStyle(0xffd76a, 1)
          .fillRect(x0 + w * this.reloadZone[0], y0, w * (this.reloadZone[1] - this.reloadZone[0]), 3);
      this.bar.fillStyle(this.reloadJam ? 0xff4d8d : 0xffffff, 1).fillRect(x0 + w * p - 0.5, y0 - 1, 1.5, 5);
    }
  }

  die() {
    this.dead = true;
    if (this.hatSpr) this.hatSpr.setVisible(false);
    if (this.shellSpr) this.shellSpr.setVisible(false);
    if (this.mechSpr) this.mechSpr.setVisible(false);
    if (this.jet) this.jet.setVisible(false);
    this.spr.setVisible(false);
    this.gunSpr.setVisible(false);
    this.gunSpr2.setVisible(false);
    this.shadow.setVisible(false);
    this.bar.clear();
    this.chargeGlow.setVisible(false);
    this.core.setVisible(false);
  }
}

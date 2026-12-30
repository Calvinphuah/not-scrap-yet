import Phaser from 'phaser';
// The main scene: builds a level, runs rooms, combat, chests, the shop and the slot machine.
import {
  TILE,
  ZOOM,
  D,
  GUNS,
  ITEMS,
  COMBOS,
  ENEMIES,
  RARITY,
  RARITY_ORDER,
  itemName,
  itemRarity,
  itemIcon,
  rollChestRarity,
  mulberry32,
  STORY,
  SHIFTS,
  THEMES,
  bossFor,
  newBossOrder,
  FORMS,
  GAMES,
  pickGame,
} from './data.js';
import { generateFloor } from './dungeon.js';
import { T, SYMBOLS } from './art.js';
import { FX } from './fx.js';
import { Bullets } from './bullets.js';
import { Input } from './input.js';
import { Player } from './player.js';
import { spawnEnemy, updateEnemy, makeChampion, ENEMY_TINT } from './enemies.js';
import { sfx, setIntensity, setSong } from './audio.js';
import { ptext } from './ptext.js';
import { endMech, updateCopies, updateMice } from './gadgets.js';
import type { Copy, Mouse } from './gadgets.js';
import { fitCamera, lite } from './res.js';
import { dareEnd, dareHit, dareStart, placeVisitors, showVisitor } from './npcs.js';
import { HUSK_TINTS } from './throne.js';
import type { Dare } from './npcs.js';
import { moveTarget, setupArcade, strike, targetDown, updateArcade } from './arcade.js';
import type { Claw, Play } from './arcade.js';
import { saveRun, clearRun, setSandbox } from './save.js';
import type { BookTools } from './bookui.js';
import type { PText } from './ptext.js';
import { shakeMul, keyName } from './keys.js';
import type { UIScene } from './ui.js';
import type {
  Enemy,
  Bullet,
  Room,
  Pet,
  Buddy,
  Keeper,
  Turret,
  Belt,
  BeltDef,
  Body,
  Zone,
  Interact,
  Pickup,
  PropBox,
  ThemeDef,
  Level,
  Rng,
  ShiftDef,
  Image,
  RarityId,
  GunSlot,
  ItemDef,
  RunCarry,
  SlotResult,
} from './types.js';

/** What goes from one level to the next: the player's things, and the order of the bosses for this run. */
type Carry = RunCarry;

/** What a Game scene is started with. */
interface GameData {
  /** the test room: take anything, nothing is kept */
  creative?: boolean;
  floor?: number;
  carry?: Carry | null;
  shift?: string | null;
}

/** what falls out of a Scrap Storm */
const JUNK = [
  'scrap0',
  'scrap1',
  'it_spring',
  'it_lid',
  'it_boots',
  'it_luckycog',
  'it_battery',
  'it_magnet',
  'it_toolbelt',
];

/** A prize: either a gun or item, or a pile of scrap. */
interface Loot {
  id?: string;
  scrap?: number;
}

interface Chest {
  /** what is inside, once someone has looked (Magnifying Glass) */
  loot?: Loot;
  x: number;
  y: number;
  rarity: RarityId;
  free: boolean;
  kind: string;
  glow: Image;
  shadow: Image;
  spr: Image;
  tag: PText;
  it: Interact;
  sparkle?: Phaser.Time.TimerEvent;
  starter?: boolean;
  opened?: boolean;
  /** the padlock on a chest that needs a key */
  lock?: Image;
  lockEv?: Phaser.Time.TimerEvent;
  /** a Snapper in disguise, and the time until it next gives itself away */
  snap?: boolean;
  snapT?: number;
}

interface SlotMachine {
  x: number;
  y: number;
  cost: number;
  busy: boolean;
  /** spins in a row that paid nothing */
  dry: number;
  /** what the last spin cost */
  paid?: number;
  spr: Image;
  f?: boolean;
}

/** A number for some of the rarities (the starter gun has no price). */
type ByRarity = Partial<Record<RarityId, number>>;

/** One thing for sale on a shop pedestal. */
interface ShopItem {
  kind: string;
  frame: string;
  name: string;
  price: number;
  id?: string;
  color?: string;
  tint?: number;
}

const PICK_GLOW: Record<string, number> = {
  heart: 0xff5a6a,
  half: 0xff5a6a,
  key: 0xffc93c,
  ammo: 0xc8d860,
  emp: 0x7ef4ff,
};

const TAU = Math.PI * 2;
const clamp = Phaser.Math.Clamp;

export class GameScene extends Phaser.Scene {
  offY?: number;
  offX?: number;
  slot?: SlotMachine;
  god?: boolean;
  suppressDrops?: boolean;
  flow?: Int16Array;
  roomIdx!: Int8Array;
  camY!: number;
  camX!: number;
  roster!: string[];
  player!: Player;
  inp!: Input;
  bullets!: Bullets;
  laserG!: Phaser.GameObjects.Graphics;
  /** Sgt. Clamp's dare, if one is on */
  dare!: Dare | null;
  /** how the last dare on this level went, for what Sgt. Clamp says afterwards */
  dareLast: 'won' | 'lost' | null = null;
  fx!: FX;
  crateLuck!: number;
  clutter!: number;
  chestBias!: number[];
  shift!: ShiftDef | null;
  unit!: number;
  pets!: Record<string, Pet>;
  buddy!: Buddy | null;
  masterUsed!: boolean;
  lidLeft!: number;
  orbPhase!: number;
  batteryUsed!: boolean;
  bossHurt!: boolean;
  /** the lift has power and can be ridden */
  liftReady!: boolean;
  /** you had already escaped before this run: the lift at the front gate can also go back down */
  wonBefore = false;
  /** the Spark's lines heard this run, and when it last spoke */
  said: string[] = [];
  sparkAt = -1e9;
  idleT = 0;
  /** bricks left in the hidden room's doorway, the room that doorway is in, and where the bricks stand */
  cracks = 0;
  snaps: Chest[] = [];
  crackRoom = -1;
  crackAt: { x: number; y: number }[] = [];
  /** the hidden room, while it is still hidden: which tiles to draw as blank wall, and how to draw them again after */
  hid: Uint8Array | null = null;
  secret: Room | null = null;
  repaint: ((x: number, y: number) => void) | null = null;
  addLamps: ((r: Room) => void) | null = null;
  /** the laser vault of this level, if it has one */
  trap: { r: Room; c: Chest; t: number; off?: boolean } | null = null;
  /** the scrapped units lying about in the Scrapyard */
  husks: { spr: Phaser.GameObjects.Image; boss: boolean; kind: string }[] = [];
  ice!: Uint8Array;
  /** seconds until the run is next written to the browser's storage */
  keepT!: number;
  bossSigns!: Phaser.GameObjects.Image[];
  /** guns and items shops have shown this run, so the next shop shows new ones */
  shopSeen!: string[];
  /** the characters that showed up on earlier levels of this run, and the one on this level */
  met!: string[];
  visitorNow: string | null = null;
  /** the game rooms of earlier levels, the game this level would have, and the one it really has (if the room fits) */
  games: string[] = [];
  gamePick = 'claw';
  gameNow: string | null = null;
  claw: Claw | null = null;
  tester: Image | null = null;
  /** the game that is running right now, with the doors shut */
  play: Play | null = null;
  /** the gun and item shelves of this level's shop */
  shelves!: { item: ShopItem; swap: () => void }[];
  shopTags!: { tag: PText; cost: () => number; shown: number }[];
  keeper!: Keeper | null;
  camKY!: number;
  camKX!: number;
  jamT!: number;
  slowT!: number;
  creative = false;
  /** Disco Ball: seconds of coloured lights left */
  discoT = 0;
  /** Scrap Storm: seconds left, and the timers for the light rain and the heavy hits */
  /** wind-up mice on the loose, and paper copies of you */
  mice: Mouse[] = [];
  copies: Copy[] = [];
  copyT = 0;
  /** Shopping List: the first buy on this level is still to come */
  firstBuy = true;
  stormT = 0;
  stormRain = 0;
  stormCd = 0;
  peels: { x: number; y: number; t: number; spr: Image }[] = [];
  turrets!: Turret[];
  belts!: Belt[];
  zones!: Zone[];
  chestSpots!: number;
  boss!: Enemy | null;
  bulletMul!: number;
  flowRoom!: Room | null;
  flowT!: number;
  leaving!: boolean;
  over!: boolean;
  hitstop!: number;
  curRoom!: Room | null;
  activeRoom!: Room | null;
  waves!: string[][];
  pending!: number;
  near!: Interact | null;
  interacts!: Interact[];
  pickups!: Pickup[];
  enemies!: Enemy[];
  props!: Map<number, PropBox>;
  block!: Uint8Array;
  pit!: Uint8Array;
  grid!: Uint8Array;
  H!: number;
  W!: number;
  theme!: ThemeDef;
  level!: Level;
  rng!: Rng;
  forceShift!: string | null;
  bossOrder!: string[];
  carry!: Carry | null;
  floor!: number;
  constructor() {
    super('Game');
  }

  init(data?: GameData) {
    this.creative = !!(data && data.creative);
    setSandbox(this.creative);
    this.god = this.creative;
    this.floor = (data && data.floor) || 1;
    this.carry = (data && data.carry) || null;
    this.bossOrder = (this.carry && this.carry.bossOrder) || newBossOrder();
    this.shopSeen = (this.carry && this.carry.shopSeen) || [];
    this.met = (this.carry && this.carry.met) || [];
    this.said = ((this.carry && this.carry.said) || []).slice();
    this.sparkAt = -1e9;
    this.idleT = 0;
    this.visitorNow = null;
    this.games = (this.carry && this.carry.games) || [];
    this.gameNow = null;
    this.shelves = [];
    this.forceShift = (data && data.shift) || null;
  }

  create() {
    this.rng = mulberry32((Math.random() * 2 ** 31) | 0);
    this.level = generateFloor(this.rng, this.floor);
    this.theme = THEMES[(this.floor - 1) % THEMES.length];
    // every level has its own tune, and the last two bosses share one
    setSong(
      ['floor', 'lava', 'belts', 'ice', 'core', 'yard'][(this.floor - 1) % 6],
      this.floor >= STORY.goal ? 'final' : 'boss',
    );
    this.W = this.level.W;
    this.H = this.level.H;
    this.grid = this.level.grid;
    this.pit = this.level.pit;
    this.ice = this.level.ice;
    this.block = new Uint8Array(this.W * this.H); // 1 = gate or machine, 2 = crate or barrel, 3 = stops walkers only
    this.props = new Map();
    this.enemies = [];
    this.pickups = [];
    this.interacts = [];
    this.near = null;
    this.pending = 0;
    this.waves = [];
    this.snaps = [];
    this.hid = null;
    this.secret = null;
    this.cracks = 0;
    this.crackRoom = -1;
    this.crackAt = [];
    this.trap = null;
    this.activeRoom = null;
    this.curRoom = null;
    this.hitstop = 0;
    this.over = false;
    this.leaving = false;
    this.flowT = 0;
    this.flowRoom = null;
    this.bulletMul = 1 + 0.05 * (this.floor - 1);
    this.boss = null;
    this.chestSpots = 0;
    this.zones = [];
    this.belts = [];
    this.turrets = [];
    this.slowT = 0;
    this.discoT = 0;
    this.stormT = 0;
    this.mice = [];
    this.copies = [];
    this.copyT = 0;
    this.firstBuy = true;
    this.peels = [];
    this.jamT = 0;
    this.camKX = 0;
    this.camKY = 0;
    this.keeper = null;
    this.claw = null;
    this.tester = null;
    this.play = null;
    this.gamePick = pickGame(this.rng, this.games);
    this.dare = null;
    this.dareLast = null;
    this.shopTags = [];
    this.bossHurt = false;
    this.batteryUsed = false;
    this.orbPhase = 0;
    this.lidLeft = 0;
    this.masterUsed = false;
    this.buddy = null;
    this.liftReady = false;
    this.keepT = 0.5;
    // closing or refreshing the page keeps the run as it is at that moment
    const keep = () => this.keepRun();
    window.addEventListener('pagehide', keep);
    this.events.once('shutdown', () => window.removeEventListener('pagehide', keep));
    this.pets = {};
    // every rebuild gets the next unit number
    let unit = 1;
    try {
      unit = +(localStorage.getItem('scrapvault.unit') || 0);
      if (this.floor === 1 && !this.carry && !this.creative) {
        unit++;
        localStorage.setItem('scrapvault.unit', String(unit));
      }
    } catch (e) {
      /* storage may be off */
    }
    this.unit = Math.max(1, unit);
    // a work order for this level, and its own chest odds, so runs differ
    this.shift =
      this.creative || (this.floor === 1 && this.unit === 1) || Math.random() < 0.3
        ? null
        : SHIFTS[Math.floor(Math.random() * SHIFTS.length)];
    if (this.forceShift) this.shift = SHIFTS.find((v) => v.id === this.forceShift) || null;
    this.chestBias = [0, 0, 0, 0].map(() => 0.7 + Math.random() * 0.7);
    this.clutter = 0.45 + Math.random() * 0.55; // how many crates this level keeps
    this.crateLuck = 0.7 + Math.random() * 0.6; // how often they hold something

    this.fx = new FX(this);
    this.laserG = this.add.graphics().setDepth(D.BGLOW).setBlendMode('ADD');
    this.bullets = new Bullets(this);
    this.inp = new Input(this);
    this.buildMap();

    const start = this.level.rooms[0];
    this.player = new Player(this, (start.mx + 0.5) * TILE, (start.my + 0.5) * TILE + 12, this.carry);
    if (this.carry)
      this.player.emps = Math.max(this.player.emps, 2 + (this.player.items.includes('capacitor') ? 1 : 0));
    // this level's enemy roster: 3 of the 4 basic kinds and 4 of the 8 special kinds, different every level
    const sh = (a: string[]) => {
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };
    this.roster = sh(['scuttler', 'drone', 'popper', 'spitter', 'buzz'])
      .slice(0, 3)
      .concat(
        sh(
          ['boiler', 'ram', 'lancer', 'sprinkler', 'blob', 'miner', 'guard', 'flick', 'snatch', 'mend'].filter(
            (t) => !this.theme.must.includes(t),
          ),
        ).slice(0, 4 - this.theme.must.length),
      )
      .concat(this.theme.must);
    this.roster = [...new Set(this.roster)]; // the level's regulars are always on it
    this.drawPits();
    this.drawIce();
    this.populate();
    this.wonBefore = false;
    try {
      this.wonBefore = !this.creative && !!localStorage.getItem('scrapvault.won');
    } catch {
      /* storage may be off */
    }
    this.husks = [];
    if (this.floor > STORY.goal && !this.creative) this.layHusks();
    if (this.player.items.includes('floorplan')) this.revealAll();

    const cam = this.cameras.main;
    fitCamera(this, ZOOM);
    cam.setBackgroundColor('#0a0d14');
    this.camX = this.player.x;
    this.camY = this.player.y - 8;
    cam.centerOn(this.camX, this.camY);
    cam.fadeIn(350, 10, 13, 20);

    // you arrive on the lift you rode up (level 1 starts in the pit, with no lift)
    if (this.floor > 1) {
      const pl = this.player;
      this.add.image(pl.x, pl.y - 4, 'atlas', this.floor > STORY.goal ? 'liftd_off' : 'lift_off').setDepth(D.DECAL + 1);
      this.fx.dustAt(pl.x, pl.y + 12, 4);
    }

    this.scene.stop('UI');
    this.scene.launch('UI', { game: this });
    setIntensity(0);
    this.time.delayedCall(500, () => {
      const pick = (list: string[]) => list[Math.min(this.floor, list.length) - 1];
      // one banner per level, not three
      if (this.floor === 1)
        this.banner(
          'UNIT ' + String(this.unit).padStart(2, '0') + ' ONLINE',
          this.unit === 1 ? STORY.first : STORY.wake[this.unit % STORY.wake.length],
          '#7ef4ff',
        );
      else
        this.banner(
          (this.floor > STORY.goal ? '' : 'LEVEL ' + this.floor + '  ·  ') + pick(STORY.floors),
          'The Spark: ' + pick(STORY.radio),
          '#f5b680',
        );
      if (this.shift) this.toast(this.shift.name + ':  ' + this.shift.desc, '#ffd866');
      // the story goes in the banner. What the level does to you comes after it, as a short note.
      // (On level 1 that note is the Spark's first call.)
      const after = this.floor === 1 ? 'The Spark: ' + STORY.radio[0] : this.theme.note;
      if (after && !this.creative)
        this.time.delayedCall(this.shift ? 4300 : 3000, () => !this.over && this.toast(after, '#f5b680'));
    });
  }
  is(id: string) {
    return !!this.shift && this.shift.id === id;
  }
  // ---- conveyor belts: they carry you, and enemies that walk
  addBelt(b: BeltDef) {
    const key = b.dx > 0 ? 'belt_r' : 'belt_l';
    if (!this.textures.exists(key)) {
      const t = this.textures.createCanvas(key, 16, 16)!,
        c = t.context;
      c.fillStyle = '#1b2130';
      c.fillRect(0, 0, 16, 16);
      c.fillStyle = '#0f131d';
      c.fillRect(0, 0, 16, 1);
      c.fillRect(0, 15, 16, 1);
      c.fillStyle = '#3a4560';
      for (let i = 0; i < 5; i++) {
        const x = b.dx > 0 ? 4 + i : 11 - i;
        c.fillRect(x, 3 + i, 2, 1);
        c.fillRect(x, 12 - i, 2, 1);
      }
      t.refresh();
    }
    const x = b.x * TILE,
      y = b.y * TILE,
      w = b.w * TILE,
      h = b.h * TILE;
    const spr = this.add.tileSprite(x, y, w, h, key).setOrigin(0).setDepth(D.DECAL);
    this.add
      .rectangle(x, y, w, 1, 0xf5b680, 0.35)
      .setOrigin(0)
      .setDepth(D.DECAL + 1);
    this.add
      .rectangle(x, y + h - 1, w, 1, 0x0b0e16, 0.8)
      .setOrigin(0)
      .setDepth(D.DECAL + 1);
    this.belts.push({ x0: x, y0: y, x1: x + w, y1: y + h, vx: b.dx * 40, spr });
  }
  beltPush(o: Body, dt: number) {
    for (const b of this.belts)
      if (o.x > b.x0 && o.x < b.x1 && o.y > b.y0 && o.y < b.y1 + 4) {
        this.moveBox(o, b.vx * dt, 0);
        return;
      }
  }
  // ---- the big map: jump to any room you have already cleared
  teleportTo(r: Room) {
    const pl = this.player;
    const s = this.freeSpotNear((r.mx + 0.5) * TILE, (r.my + 0.5) * TILE + 30);
    this.fx.ring(pl.x, pl.y - 7, 2.4, 0x7ef4ff, 300);
    this.fx.sparks(pl.x, pl.y - 7, 0x7ef4ff, 12);
    pl.x = s.x;
    pl.y = s.y;
    pl.vx = pl.vy = 0;
    pl.safeT = Math.max(pl.safeT, 0.4);
    this.inp.holdFire = true;
    pl.fireCd = Math.max(pl.fireCd, 0.2);
    this.fx.ring(pl.x, pl.y - 7, 2.4, 0x7ef4ff, 300);
    this.fx.sparks(pl.x, pl.y - 7, 0x7ef4ff, 12);
    sfx('whoosh');
  }
  // Floor Plan: every room shows on the map, with what is inside
  revealAll() {
    for (const r of this.level.rooms) {
      r.seen = true;
      r.known = true;
    }
  }
  // Mirror Plate: every enemy shot turns round and becomes yours
  mirrorShots() {
    const pl = this.player;
    let n = 0;
    for (const b of this.bullets.list.slice()) {
      if (!b.active || b.friendly) continue;
      const a = Math.atan2(-b.vy, -b.vx),
        x = b.x,
        y = b.y,
        sp = Math.max(160, b.speed * 1.6);
      this.bullets.kill(b);
      const nb = this.bullets.fire({
        x,
        y,
        angle: a,
        speed: sp,
        kind: 'e',
        friendly: true,
        dmg: 7 * pl.dmgMul,
        life: 2.5,
        tint: 0x7ef4ff,
      });
      nb!.spr.setTint(0x7ef4ff);
      if (n++ < 40) this.fx.sparks(x, y, 0x7ef4ff, 1);
    }
    this.fx.ring(pl.x, pl.y - 7, 9, 0x7ef4ff, 500);
  }
  // Scrap Storm: clouds roll in and it rains junk. Three heavy waves hit every enemy, then one huge cube ends it.
  scrapStorm() {
    this.stormT = 3;
    this.stormRain = 0;
    this.stormCd = 0.45;
    sfx('thunder');
    this.fx.shake(800, 0.006);
  }
  updateStorm(dt: number) {
    const pl = this.player;
    this.stormT = Math.max(0, this.stormT - dt);
    if (this.over || this.leaving) {
      this.stormT = 0;
      return;
    }
    // light junk, all over the room (or around you, in a corridor)
    const r = this.curRoom,
      view = (v: number, c: number, half: number) => Math.min(c + half, Math.max(c - half, v));
    this.stormRain -= dt;
    while (this.stormRain <= 0) {
      this.stormRain += 0.028;
      const x = r ? view((r.x + Math.random() * r.w) * TILE, pl.x, 230) : pl.x + (Math.random() - 0.5) * 300,
        y = r ? view((r.y + Math.random() * r.h) * TILE, pl.y, 130) : pl.y + (Math.random() - 0.5) * 200;
      if (this.solidAt(x, y) || this.pitAt(x, y)) continue;
      const frame = JUNK[Math.floor(Math.random() * JUNK.length)];
      this.fx.drop(
        frame,
        x,
        y,
        () => {
          this.fx.dustAt(x, y, 2);
          this.fx.chips(x, y - 2, 0xb9c5d9, 3);
          // it lies there for a moment and fades: nothing stays that could be taken for a pickup
          const im = this.add
            .image(x, y - 2, 'atlas', frame)
            .setDepth(y - 4)
            .setTint(0x8a93a8)
            .setAngle(Math.random() * 50 - 25);
          this.tweens.add({ targets: im, alpha: 0, delay: 350, duration: 450, onComplete: () => im.destroy() });
          sfx('clank');
          for (const e of this.enemies)
            if (!e.dead && e.live && Math.hypot(e.x - x, e.y - y) < e.r + 8)
              this.hitEnemy(e, 5 * pl.dmgMul, null, true);
        },
        1.5,
        undefined,
        300,
      );
    }
    // the heavy waves
    this.stormCd -= dt;
    if (this.stormCd <= 0 && this.stormT > 0.6) {
      this.stormCd = 0.75;
      sfx('thunder');
      this.flash(0xfff4d0, 0.3, 200);
      this.fx.shake(260, 0.009);
      let i = 0;
      for (const e of this.enemies.slice()) {
        if (e.dead || !e.live) continue;
        this.time.delayedCall(35 * i++, () => this.stormHit(e));
      }
    }
    if (this.stormT <= 0) this.stormEnd();
  }
  // one lump lands on one enemy. It cannot miss: it goes where the enemy is by the time it lands.
  stormHit(e: Enemy) {
    if (e.dead || this.over) return;
    this.fx.drop(
      'scrap' + (Math.random() < 0.5 ? 0 : 1),
      e.x,
      e.y,
      () => {
        if (e.dead) return;
        const x = e.x,
          y = e.y - e.oy;
        this.fx.boom(x, y, 22, 0xffd76a);
        this.fx.chips(x, y, 0xcf9658, 6);
        sfx('explode');
        this.fx.lightning(x + (Math.random() - 0.5) * 30, y - 130, x, y, 0xffe9b0);
        if (!e.def.boss) e.stun = Math.max(e.stun, 0.35);
        this.hitEnemy(e, (e.def.boss ? 45 : 35) * this.player.dmgMul, null, true);
      },
      3,
      undefined,
      220,
    );
  }
  // the end of the storm: a pressed cube of junk falls on the toughest enemy left
  stormEnd() {
    const pl = this.player;
    let tgt: Enemy | null = null;
    for (const e of this.enemies)
      if (!e.dead && e.live && (!tgt || (e.def.boss ? 1e6 : 0) + e.hp > (tgt.def.boss ? 1e6 : 0) + tgt.hp)) tgt = e;
    const p = tgt
      ? { x: tgt.x, y: tgt.y }
      : this.freeSpotNear(pl.x + Math.cos(pl.aim) * 70, pl.y + Math.sin(pl.aim) * 60);
    sfx('whistle');
    this.fx.ring(p.x, p.y, 0.6, 0xffd76a, 420, 5);
    this.fx.drop(
      'junkcube',
      p.x,
      p.y,
      () => {
        // it follows its target down
        const x = tgt && !tgt.dead ? tgt.x : p.x,
          y = tgt && !tgt.dead ? tgt.y : p.y;
        this.flash(0xffe9b0, 0.55, 420);
        this.explode(x, y - 6, 66, 80 * pl.dmgMul, true, null);
        this.fx.ring(x, y, 12, 0xffd76a, 520);
        this.fx.ring(x, y, 7, 0xffffff, 380);
        this.fx.shake(520, 0.02);
        this.fx.text(x, y - 24, 'CRUNCH!', '#ffd76a', 14, 22, 900);
        for (let i = 0; i < 4; i++) this.fx.chips(x, y, [0xb9c5d9, 0xcf9658, 0xffd76a, 0x8a93a8][i], 9);
        sfx('thunder');
        this.fx.decal('scorch', x, y, 0x1a1420, 0.7, 2.2);
        for (let i = 0; i < 5; i++) this.spawnPickup('scrap', x, y, 1);
      },
      2.4,
      undefined,
      420,
    );
  }
  /**
   * What your bullet upgrades do to an enemy hit by something that is not a bullet: a laser, the Shop Vac, an anvil.
   * `dmg` is a full hit. `k` is the share of one this touch is worth: guns that hit many times a second pass a small
   * one, so they gain as much as the others. With a point to push from, Heavy Rounds shove too.
   */
  upgradeHit(e: Enemy, dmg: number, k: number, x?: number, y?: number) {
    const pl = this.player,
      M = pl.mods,
      now = this.time.now,
      go = () => k >= 1 || Math.random() < k,
      ex = e.x,
      ey = e.y - e.oy;
    if (M.sauce || pl.mood === 0) e.burnT = Math.max(e.burnT, 2);
    if (M.freezer || pl.mood === 1) this.chillEnemy(e, 0.6 * k);
    if (M.paint) {
      if (!(e.paintUntil! > now)) this.fx.chips(ex, ey, 0xff4d8d, 5);
      e.paintUntil = now + 4000;
    }
    if (M.heavy && x !== undefined && y !== undefined && e.type !== 'pylon') {
      const d = Math.hypot(ex - x, ey - y) || 1,
        push = (95 * k) / (e.def.boss ? 8 : 1);
      e.kx += ((ex - x) / d) * push;
      e.ky += ((ey - y) / d) * push;
    }
    if ((M.tesla || pl.mood === 2) && go()) this.chainFrom(e, 1, dmg * 0.7, [e]);
    if (M.pop && go()) this.explode(ex, ey, 13, dmg * 0.5, true, null);
    if (M.split && go()) {
      const a = x !== undefined && y !== undefined ? Math.atan2(ey - y, ex - x) : pl.aim;
      for (const s of [-0.6, 0.6])
        this.bullets.fire({
          x: ex + Math.cos(a + s) * (e.r + 7),
          y: ey + Math.sin(a + s) * (e.r + 7),
          angle: a + s,
          speed: 300,
          kind: 'rivet',
          friendly: true,
          dmg: dmg * 0.45,
          life: 0.45,
          scale: 0.7,
          tint: 0x7ef4ff,
        });
    }
  }
  // Buddy Bot: a small drone that circles you and shoots the nearest enemy it can see
  updateBuddy(dt: number) {
    const pl = this.player;
    let b = this.buddy;
    if (!b)
      b = this.buddy = {
        t: 0,
        cd: 0.6,
        x: pl.x,
        y: pl.y - 20,
        spr: this.add.image(pl.x, pl.y - 20, 'atlas', 'it_buddy'),
      };
    b.t += dt;
    b.cd -= dt;
    // drifts around the room instead of sitting on your shoulder
    b.wT = (b.wT || 0) - dt;
    if (b.wx === undefined || b.wT <= 0) {
      b.wT = 1.5 + Math.random() * 2.5;
      const a = Math.random() * TAU,
        r = 20 + Math.random() * 50;
      b.wx = Math.cos(a) * r;
      b.wy = Math.sin(a) * r * 0.7;
    }
    const tx = pl.x + b.wx + Math.cos(b.t * 1.6) * 8,
      ty = pl.y - 22 + b.wy! + Math.sin(b.t * 3.2) * 3;
    const k = 1 - Math.exp(-dt * (Math.hypot(tx - b.x, ty - b.y) > 130 ? 8 : 2.2));
    b.x += (tx - b.x) * k;
    b.y += (ty - b.y) * k;
    b.spr
      .setPosition(b.x, b.y)
      .setDepth(pl.y + 30)
      .setVisible(!pl.dead);
    if (b.cd > 0 || pl.dead) return;
    let best = 190 * 190,
      tgt = null;
    for (const e of this.enemies) {
      if (e.dead || !e.live) continue;
      const d = (e.x - b.x) ** 2 + (e.y - e.oy - b.y) ** 2;
      if (d < best && this.los(b.x, b.y, e.x, e.y - e.oy)) {
        best = d;
        tgt = e;
      }
    }
    if (!tgt) return;
    b.cd = pl.combos.has('wingman') ? 0.14 : 0.28;
    const a = Math.atan2(tgt.y - tgt.oy - b.y, tgt.x - b.x);
    this.bullets.fire({
      x: b.x + Math.cos(a) * 5,
      y: b.y + Math.sin(a) * 5,
      angle: a,
      speed: 300,
      kind: 'rivet',
      friendly: true,
      dmg: (pl.combos.has('butler') ? 16 : 8) * pl.dmgMul,
      life: 0.9,
    });
    sfx('smg');
  }
  // ---- pets: small helpers that follow you. Each one does one clear job.
  updatePets(dt: number) {
    const pl = this.player;
    for (const id of ['pup', 'liddrone', 'chomper', 'magpie']) {
      if (!pl.items.includes(id)) continue;
      let p = this.pets[id];
      if (!p)
        p = this.pets[id] = {
          id,
          x: pl.x - 10,
          y: pl.y,
          t: Math.random() * 6,
          cd: 1,
          tgt: null,
          spr: this.add.image(pl.x, pl.y, 'atlas', 'it_' + id),
          sh:
            id === 'liddrone' || id === 'magpie'
              ? null
              : this.add.image(pl.x, pl.y, 'atlas', 'shadow').setDepth(D.SHADOW).setScale(0.8, 0.6),
        };
      p.t += dt;
      p.cd -= dt;
      let tx,
        ty,
        speed = 130,
        lift = 0;
      if (id === 'liddrone') {
        // circles you and swats enemy shots out of the air
        const a = p.t * 2.6;
        tx = pl.x + Math.cos(a) * 32;
        ty = pl.y - 7 + Math.sin(a) * 25;
        speed = 400;
        if (p.cd <= 0)
          for (const b of this.bullets.list) {
            if (!b.active || b.friendly) continue;
            if ((b.x - p.x) ** 2 + (b.y - p.y) ** 2 < 100) {
              this.bullets.kill(b);
              this.fx.sparks(b.x, b.y, 0xb9c5d9, 4);
              sfx('catch');
              p.cd = 0.3;
              break;
            }
          }
      } else if (id === 'magpie') {
        // flies about the room on its own, and comes back when you walk off
        p.wT = (p.wT || 0) - dt;
        if (p.wx === undefined || p.wT <= 0) {
          p.wT = 1.5 + Math.random() * 2.5;
          const a = Math.random() * TAU,
            r = 25 + Math.random() * 60;
          p.wx = Math.cos(a) * r;
          p.wy = Math.sin(a) * r * 0.7;
        }
        const away = Math.hypot(pl.x - p.x, pl.y - 26 - p.y) > 120;
        tx = pl.x + (away ? 0 : p.wx) + Math.cos(p.t * 1.3) * 5;
        ty = pl.y - 26 + (away ? 0 : p.wy!) + Math.sin(p.t * 2.6) * 3;
        speed = away ? 230 : 80;
        // (it does not fly into the walls either)
        if (this.solidAt(tx, ty + 22) === 1) {
          tx = pl.x;
          ty = pl.y - 26;
        }
      } else {
        // ground pets: find something to bite, else trot along behind you
        if (p.tgt && (p.tgt.dead || !p.tgt.live)) p.tgt = null;
        if (!p.tgt && (id === 'pup' || p.cd <= 0)) {
          let best = 170 * 170;
          for (const e of this.enemies) {
            if (e.dead || !e.live || e.shrinkT > 0) continue;
            if (id === 'chomper' && (e.def.boss || e.elite || e.r > 7)) continue;
            const d = (e.x - pl.x) ** 2 + (e.y - pl.y) ** 2;
            if (d < best && this.los(p.x, p.y - 4, e.x, e.y - e.oy)) {
              best = d;
              p.tgt = e;
            }
          }
        }
        if (p.tgt) {
          const e = p.tgt;
          tx = e.x;
          ty = e.y + 2;
          speed = id === 'pup' ? 170 : 210;
          if (Math.hypot(e.x - p.x, e.y - p.y) < e.r + 7 && p.cd <= 0) {
            if (id === 'pup') {
              p.cd = 0.45;
              this.hitEnemy(e, 7 * pl.dmgMul, null, true);
              this.fx.sparks(e.x, e.y - e.oy, 0xcf9658, 5);
              sfx('thump');
            } else {
              p.cd = 7;
              p.tgt = null;
              this.fx.text(e.x, e.y - e.oy - 12, 'GULP!', '#5cc4aa', 10);
              this.fx.ring(e.x, e.y - e.oy, 2, 0x5cc4aa, 260);
              sfx('catch');
              this.killEnemy(e);
            }
          }
        } else if (Math.hypot(pl.x - p.x, pl.y - p.y) > 125) {
          // you walked off: run back to your side
          p.wx = undefined;
          tx = pl.x + (id === 'pup' ? -14 : 14);
          ty = pl.y + 4;
          speed = 190;
        } else {
          // nothing to bite: wander and sniff around the room
          p.wT = (p.wT || 0) - dt;
          if (p.wx === undefined || p.wT <= 0) {
            p.wT = 1.2 + Math.random() * 2.4;
            p.wx = p.x;
            p.wy = p.y;
            for (let k = 0; k < 6; k++) {
              const a = Math.random() * TAU,
                r = 30 + Math.random() * 65,
                x = pl.x + Math.cos(a) * r,
                y = pl.y + Math.sin(a) * r * 0.8;
              if (this.boxSolid(x, y - 4, 5, 5, true) || !this.los(p.x, p.y - 4, x, y - 4)) continue;
              let hole = false;
              for (let q = 0.1; q < 1 && !hole; q += 0.1) hole = this.pitAt(p.x + (x - p.x) * q, p.y + (y - p.y) * q);
              if (!hole) {
                p.wx = x;
                p.wy = y;
                break;
              }
            }
          }
          tx = p.wx;
          ty = p.wy!;
          speed = 70;
          if (Math.hypot(tx - p.x, ty - p.y) < 3) {
            tx = p.x;
            ty = p.y;
          }
        }
        lift = Math.abs(Math.sin(p.t * 12)) * (Math.hypot(tx - p.x, ty - p.y) > 2 ? 2 : 0);
      }
      const dx = tx - p.x,
        dy = ty - p.y,
        d = Math.hypot(dx, dy);
      if (d > 220) {
        p.x = pl.x;
        p.y = pl.y;
      } // left far behind (a teleport): catch up at once
      else if (d > 0.5) {
        const st = Math.min(d, speed * dt),
          sx = (dx / d) * st,
          sy = (dy / d) * st;
        if (!p.sh) {
          p.x += sx;
          p.y += sy;
        } else {
          // the ones that walk stay on the floor: they slide along a wall, never through it
          const x0 = p.x,
            y0 = p.y;
          if (!this.boxSolid(p.x + sx, p.y - 3, 4, 3)) p.x += sx;
          if (!this.boxSolid(p.x, p.y + sy - 3, 4, 3)) p.y += sy;
          // boxed in behind something: after a moment it hops back to your side
          // (the same if you got far ahead of it, through a teleport or a long corridor)
          const lost = !p.tgt && Math.hypot(pl.x - p.x, pl.y - p.y) > 240;
          p.stuck = Math.hypot(p.x - x0, p.y - y0) < st * 0.3 || lost ? (p.stuck || 0) + dt : 0;
          if (p.stuck > (lost ? 0.6 : 1.1)) {
            p.stuck = 0;
            p.tgt = null;
            p.wx = undefined;
            this.fx.puff(p.x, p.y - 4, 0xb9c5d9, 3);
            p.x = pl.x;
            p.y = pl.y;
            this.fx.puff(p.x, p.y - 4, 0xb9c5d9, 3);
          }
        }
        if (Math.abs(dx) > 1) p.spr.setFlipX(dx < 0);
      }
      p.spr
        .setPosition(Math.round(p.x * 2) / 2, Math.round((p.y - (p.sh ? 5 : 0) - lift) * 2) / 2)
        .setDepth(p.sh ? p.y : pl.y + 30)
        .setVisible(!pl.dead);
      if (p.sh) p.sh.setPosition(p.x, p.y).setVisible(!pl.dead);
    }
  }
  // Scrap Pup digs something up after most fights
  petDig() {
    const p = this.pets.pup;
    if (!p || !this.player.items.includes('pup') || Math.random() > 0.6) return;
    this.time.delayedCall(700, () => {
      const q = Math.random(),
        pl = this.player;
      this.fx.dustAt(p.x, p.y, 8);
      this.fx.text(p.x, p.y - 14, 'DIG!', '#cf9658', 10);
      sfx('crate');
      if (q < 0.15) this.spawnPickup('key', p.x, p.y);
      else if (q < 0.35 && pl.hp < pl.maxHp) this.spawnPickup('half', p.x, p.y);
      else if (q < 0.5 && pl.guns.length > 1) this.spawnPickup('ammo', p.x, p.y);
      else if (q < 0.58) this.spawnPickup('emp', p.x, p.y);
      else for (let i = 0; i < 3; i++) this.spawnPickup('scrap', p.x, p.y, 1);
    });
  }
  // Holes are drawn over the floor: black, with a lit back wall so they read as deep
  drawPits() {
    const g = this.add.graphics().setDepth(D.DECAL - 1),
      W = this.W,
      P = this.pit,
      lava = this.theme.kind === 'lava',
      tiles: number[] = [];
    const at = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < this.H && P[y * W + x] === 1;
    for (let y = 0; y < this.H; y++)
      for (let x = 0; x < W; x++) {
        if (!P[y * W + x]) continue;
        const px = x * TILE,
          py = y * TILE;
        if (lava) {
          // the Smeltery: the holes are full of molten metal
          g.fillStyle(0xe8502a, 1).fillRect(px, py, TILE, TILE);
          g.fillStyle(0xff9a3c, 1);
          for (let k = 0; k < 3; k++) {
            const h = (x * 73 + y * 151 + k * 37) % 97;
            g.fillRect(px + 1 + (h % 11), py + 2 + ((h * 7) % 11), 3 + (h % 3), 1 + (h % 2));
          }
          g.fillStyle(0xffe08a, 1).fillRect(px + 3 + ((x * 31 + y * 17) % 9), py + 4 + ((x * 13 + y * 29) % 8), 2, 1);
          if (!at(x, y - 1)) {
            g.fillStyle(0x333b52, 1).fillRect(px, py, TILE, 2);
            g.fillStyle(0x93302c, 1).fillRect(px, py + 2, TILE, 3);
          }
          if (!at(x - 1, y)) g.fillStyle(0x93302c, 1).fillRect(px, py, 1, TILE);
          if (!at(x + 1, y)) g.fillStyle(0x93302c, 1).fillRect(px + TILE - 1, py, 1, TILE);
          if (!at(x, y + 1)) g.fillStyle(0xffe08a, 0.6).fillRect(px, py + TILE - 1, TILE, 1);
          tiles.push(x, y);
          continue;
        }
        g.fillStyle(0x05070c, 1).fillRect(px, py, TILE, TILE);
        if (!at(x, y - 1)) {
          g.fillStyle(0x333b52, 1).fillRect(px, py, TILE, 2);
          g.fillStyle(0x1f2536, 1).fillRect(px, py + 2, TILE, 4);
          g.fillStyle(0x141926, 1).fillRect(px, py + 6, TILE, 3);
        }
        if (!at(x - 1, y)) g.fillStyle(0x141926, 1).fillRect(px, py, 2, TILE);
        if (!at(x + 1, y)) g.fillStyle(0x141926, 1).fillRect(px + TILE - 2, py, 2, TILE);
        if (!at(x, y + 1)) g.fillStyle(0x454f6b, 1).fillRect(px, py + TILE - 1, TILE, 1);
      }
    if (tiles.length)
      this.time.addEvent({
        delay: 180,
        loop: true,
        callback: () => {
          const k = Math.floor((Math.random() * tiles.length) / 2) * 2,
            x = tiles[k] * TILE + 8,
            y = tiles[k + 1] * TILE + 8,
            pl = this.player;
          if (Math.abs(x - pl.x) < 260 && Math.abs(y - pl.y) < 160)
            this.fx.embers(x + (Math.random() - 0.5) * 10, y, 0xff9a3c, 1);
        },
      });
  }
  // ---- gadgets
  // a gadget pushed out of your hands lies on the floor, so you can take it back
  /** Leaves a gun, item or gadget on the floor near a spot. `take` runs when the player picks it back up. */
  dropOnFloor(id: string, x: number, y: number, take: () => void) {
    const p = this.freeSpotNear(x + 18, y);
    const icon = this.add.image(p.x, p.y - 6, 'atlas', itemIcon(id)).setDepth(p.y);
    const glow = this.add
      .image(p.x, p.y - 6, 'glow')
      .setBlendMode('ADD')
      .setTint(RARITY[itemRarity(id)].color)
      .setScale(1.1)
      .setAlpha(0.35)
      .setDepth(D.POOL);
    const it = this.addInteract({
      x: p.x,
      y: p.y - 4,
      r: 18,
      color: RARITY[itemRarity(id)].css,
      label: () => 'Take ' + itemName(id),
      use: () => {
        icon.destroy();
        glow.destroy();
        this.removeInteract(it);
        take();
        sfx('get');
      },
    });
  }
  dropGadget(id: string, x: number, y: number) {
    this.dropOnFloor(id, x, y, () => this.player.addItem(id));
  }
  /** Drops a gun, item or gadget from the bag next to the player. Returns why it cannot be dropped, or null. */
  dropFromBag(id: string): string | null {
    const pl = this.player;
    if (GUNS[id]) {
      const i = pl.guns.findIndex((g) => g.id === id);
      const why = pl.gunDropBlock(i);
      if (why) return why;
      const slot = pl.dropGun(i)!;
      this.dropOnFloor(id, pl.x, pl.y, () => pl.takeGun(slot));
      return null;
    }
    if (!pl.removeItem(id)) return 'Nothing to drop';
    this.dropOnFloor(id, pl.x, pl.y, () => pl.addItem(id));
    return null;
  }
  /** An item left the bag: tidy up anything it had standing in the level. */
  onItemGone(id: string) {
    const pet = this.pets[id];
    if (pet) {
      pet.spr.destroy();
      if (pet.sh) pet.sh.destroy();
      delete this.pets[id];
    }
    if (id === 'buddy' && this.buddy) {
      this.buddy.spr.destroy();
      this.buddy = null;
    }
  }
  gadgetHint(old: string | null) {
    if (old) return; // you already know how gadgets work
    this.time.delayedCall(2600, () =>
      this.toast('Press ' + keyName('gadget').toUpperCase() + ' to use your gadget', '#ffd76a'),
    );
  }
  dropTurret(x: number, y: number) {
    const base = this.add.image(x, y - 3, 'atlas', 'pedestal').setDepth(y - 1);
    const gun = this.add.image(x, y - 12, 'atlas', 'gun_rivet').setDepth(y);
    this.turrets.push({ x, y, t: 8, cd: 0.2, base, gun });
    this.fx.puff(x, y - 6, 0x7ef4ff, 5);
    sfx('door');
  }
  updateTurrets(dt: number) {
    const pl = this.player;
    for (let i = this.turrets.length - 1; i >= 0; i--) {
      const t = this.turrets[i];
      t.t -= dt;
      t.cd -= dt;
      let best = 230 * 230,
        tgt = null;
      for (const e of this.enemies) {
        if (e.dead || !e.live) continue;
        const d = (e.x - t.x) ** 2 + (e.y - t.y) ** 2;
        if (d < best && this.los(t.x, t.y - 12, e.x, e.y - e.oy)) {
          best = d;
          tgt = e;
        }
      }
      if (tgt) {
        const a = Math.atan2(tgt.y - tgt.oy - (t.y - 12), tgt.x - t.x);
        t.gun.setRotation(a).setFlipY(Math.cos(a) < 0);
        if (t.cd <= 0) {
          t.cd = 0.17;
          sfx('smg');
          // Crossfire: a second barrel
          if (pl.combos.has('crossfire'))
            this.bullets.fire({
              x: t.x + Math.cos(a) * 8,
              y: t.y - 12 + Math.sin(a) * 8,
              angle: a + 0.14,
              speed: 320,
              kind: 'rivet',
              friendly: true,
              dmg: 4 * pl.dmgMul,
              life: 0.8,
            });
          this.bullets.fire({
            x: t.x + Math.cos(a) * 8,
            y: t.y - 12 + Math.sin(a) * 8,
            angle: a + (Math.random() - 0.5) * 0.08 - (pl.combos.has('crossfire') ? 0.14 : 0),
            speed: 320,
            kind: 'rivet',
            friendly: true,
            dmg: 4 * pl.dmgMul,
            life: 0.8,
          });
        }
      }
      if (t.t < 1.5) t.gun.setAlpha(Math.floor(t.t * 10) % 2 ? 0.4 : 1);
      if (t.t <= 0) {
        this.fx.puff(t.x, t.y - 8, 0x8492ab, 6);
        t.base.destroy();
        t.gun.destroy();
        this.turrets.splice(i, 1);
      }
    }
  }
  chestRoll(kind: string) {
    return rollChestRarity(this.rng, kind, this.player.lucky + (this.is('lucky') ? 1 : 0), this.chestBias, this.floor);
  }

  get ui() {
    const u = this.scene.get('UI') as UIScene;
    return u && u.ready && u.g === this ? u : null;
  }
  /** The Spark says one short line about what you just did. Each line once a run, and never two close together. */
  spark(key: string, delay = 0) {
    if (this.creative || this.over || this.said.includes(key) || this.time.now - this.sparkAt < 25000) return;
    this.said.push(key);
    this.sparkAt = this.time.now;
    this.time.delayedCall(delay, () => !this.over && this.toast('The Spark: ' + STORY.react[key], '#ffd866'));
  }
  toast(msg: string, color?: string) {
    const u = this.ui;
    if (u) u.toast(msg, color);
  }
  /** A transformation just happened: tell the player, loudly. */
  onForm(id: string) {
    const f = FORMS[id],
      pl = this.player;
    this.time.delayedCall(500, () => {
      if (this.over) return;
      sfx('legendary');
      this.flash(f.tint, 0.45, 800);
      for (let k = 0; k < 3; k++) this.time.delayedCall(k * 140, () => this.fx.ring(pl.x, pl.y - 7, 9, f.tint, 520));
      this.fx.shake(300, 0.008);
      this.banner('TRANSFORMED  ·  ' + f.name.toUpperCase(), f.desc, f.css);
    });
  }
  /** The whole screen flashes a colour. */
  flash(color: number, alpha?: number, dur?: number) {
    const u = this.ui;
    if (u) u.flash(color, alpha, dur);
  }
  banner(title: string, sub: string, color: string, icon?: string | null, urgent?: boolean) {
    const u = this.ui;
    if (u) u.banner(title, sub, color, icon, urgent);
  }

  // ------------------------------------------------------------------ map
  buildMap() {
    const { W, H, grid } = this,
      rooms = this.level.rooms,
      rng = this.rng;
    // The hidden room, its corridor and its doorway are drawn as if they were not there: plain wall where the
    // doorway is, nothing behind it. (Walls are every tile within two of a floor, so the same rule is used here.)
    const sec = rooms.find((r) => r.type === 'secret'),
      secFrom = sec ? rooms[sec.links[0]] : null,
      secDoor = sec && secFrom ? secFrom.doors.find((d) => d.to === sec.id) : null;
    this.hid = null;
    if (sec && secDoor) {
      const hid = (this.hid = new Uint8Array(W * H)),
        stack = [sec.my * W + sec.mx];
      for (const t of secDoor.tiles) hid[t.y * W + t.x] = 1;
      while (stack.length) {
        const i = stack.pop()!;
        if (hid[i] || grid[i] !== 1) continue;
        hid[i] = 1;
        stack.push(i - 1, i + 1, i - W, i + W);
      }
      this.secret = sec;
    }
    const raw = (x: number, y: number) => (x >= 0 && y >= 0 && x < W && y < H ? grid[y * W + x] : 0);
    const shown = (x: number, y: number) => raw(x, y) === 1 && !this.hid![y * W + x];
    const get = (x: number, y: number) => {
      if (!this.hid) return raw(x, y);
      if (shown(x, y)) return 1;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (shown(x + i, y + j)) return 2;
      return 0;
    };
    this.roomIdx = new Int8Array(W * H).fill(-1);
    for (const r of rooms)
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) this.roomIdx[y * W + x] = r.id;

    const map = this.make.tilemap({ tileWidth: TILE, tileHeight: TILE, width: W, height: H });
    const ts = map.addTilesetImage('tiles', 'tiles', TILE, TILE, 1, 2)!;
    const ground = map.createBlankLayer('ground', ts)!.setDepth(D.FLOOR);
    const over = map.createBlankLayer('over', ts)!.setDepth(D.FLOOR + 1);
    const th = THEMES[(this.floor - 1) % THEMES.length];
    const doorTiles = new Set<number>();
    for (const r of rooms) for (const d of r.doors) for (const t of d.tiles) doorTiles.add(t.y * W + t.x);

    const paint = (x: number, y: number, rng: () => number) => {
      {
        const i = y * W + x,
          v = get(x, y);
        if (v === 1) {
          let idx;
          const rid = this.roomIdx[i],
            room = rid >= 0 ? rooms[rid] : null;
          if (doorTiles.has(i)) idx = T.HAZ;
          else if (
            room &&
            room.type === 'shop' &&
            x > room.x + 1 &&
            x < room.x + room.w - 2 &&
            y > room.y + 1 &&
            y < room.y + room.h - 2
          )
            idx = T.RUG;
          else if (room && room.type === 'treasure' && Math.abs(x - room.mx) <= 2 && Math.abs(y - room.my) <= 1)
            idx = T.RUG;
          else if (room && room.type === 'boss' && (x + y) % 2 === 0) idx = T.BOSSF;
          else if (!room) idx = rng() < 0.3 ? 7 : 0;
          else {
            const q = rng();
            idx = q < 0.62 ? 0 : q < 0.86 ? 1 : q < 0.92 ? 2 : q < 0.935 ? 3 : q < 0.965 ? 4 : q < 0.98 ? 5 : 6;
          }
          const tl = ground.putTileAt(idx, x, y);
          if (idx < 8) tl.tint = th.floor;
          if (get(x, y - 1) === 2) over.putTileAt(T.AO, x, y);
        } else if (v === 2) {
          if (get(x, y + 1) === 1) {
            const q = rng();
            ground.putTileAt(T.FACE + (q < 0.62 ? 0 : q < 0.76 ? 1 : q < 0.88 ? 2 : 3), x, y).tint = th.wall;
          } else {
            const m =
              (get(x, y - 1) !== 2 ? 1 : 0) |
              (get(x + 1, y) !== 2 ? 2 : 0) |
              (get(x, y + 1) !== 2 ? 4 : 0) |
              (get(x - 1, y) !== 2 ? 8 : 0);
            ground.putTileAt(T.TOP + m, x, y).tint = th.wall;
          }
        }
      }
    };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) paint(x, y, rng);
    this.repaint = (x, y) => {
      if (x < 0 || y < 0 || x >= W || y >= H) return;
      ground.removeTileAt(x, y);
      over.removeTileAt(x, y);
      paint(x, y, Math.random);
    };

    // lamps. (The wide light on the floor is the first thing to go on a slow computer.)
    const pools: Image[] = [];
    const goLite = () => pools.forEach((p) => p.setVisible(!lite));
    this.game.events.on('lite', goLite);
    this.events.once('shutdown', () => this.game.events.off('lite', goLite));
    const lampsFor = (r: Room) => {
      for (const l of r.lamps) {
        const lx = l.x * TILE + 8,
          ly = l.y * TILE + 8;
        this.add.image(lx, ly, 'atlas', 'lamp').setDepth(D.DECAL);
        const g1 = this.add
          .image(lx, ly + 2, 'glow')
          .setBlendMode('ADD')
          .setTint(th.lamp)
          .setScale(1.5)
          .setAlpha(0.5)
          .setDepth(D.POOL);
        pools.push(
          this.add
            .image(lx, ly + 22, 'glow')
            .setBlendMode('ADD')
            .setTint(th.lamp)
            .setScale(2.6, 1.5)
            .setAlpha(0.16)
            .setDepth(D.POOL)
            .setVisible(!lite),
        );
        this.tweens.add({
          targets: g1,
          alpha: 0.38,
          duration: 700 + rng() * 900,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }
    };
    for (const r of rooms) if (r !== this.secret) lampsFor(r);
    this.addLamps = lampsFor;

    // the boss door is marked, so you can tell it apart before you walk through it
    this.bossSigns = [];
    for (const r of rooms) {
      if (r.type !== 'boss') continue;
      for (const d of r.doors) {
        const cx = (d.tiles.reduce((a, t) => a + t.x, 0) / d.tiles.length + 0.5) * TILE,
          cy = (d.tiles.reduce((a, t) => a + t.y, 0) / d.tiles.length + 0.5) * TILE;
        const glow = this.add.image(cx, cy, 'glow').setBlendMode('ADD').setTint(0xff4d8d).setScale(2.2).setAlpha(0.3);
        const skull = this.add.image(cx, cy - 2, 'atlas', 'sym_skull');
        glow.setDepth(D.POOL);
        skull.setDepth(D.OVER);
        this.tweens.add({ targets: glow, alpha: 0.14, duration: 800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        this.tweens.add({ targets: skull, y: cy - 5, duration: 800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        this.bossSigns.push(glow, skull);
      }
    }

    // gates (hidden until a room locks)
    for (const r of rooms) {
      r.gates = [];
      for (const d of r.doors) {
        if (rooms[d.to].type === 'secret') continue; // that doorway is bricked up: no shutter
        for (const t of d.tiles) {
          const horiz = d.dir === 'n' || d.dir === 's';
          const s = this.add
            .image(t.x * TILE + 8, t.y * TILE + 8, 'atlas', horiz ? 'gate_h' : 'gate_v')
            .setVisible(false)
            .setDepth(t.y * TILE + 12);
          r.gates.push({ spr: s, i: t.y * W + t.x });
        }
      }
    }
  }

  populate() {
    let chestRooms = 0;
    // like the classics: one treasure room holds a gun, the other an item
    const kinds = this.rng() < 0.5 ? ['gun', 'item'] : ['item', 'gun'];
    for (const r of this.level.rooms) {
      if (r !== this.secret)
        for (const p of r.props) if (r.type === 'start' || this.rng() < this.clutter) this.addProp(p.kind, p.x, p.y);
      const cx = (r.mx + 0.5) * TILE,
        cy = (r.my + 0.5) * TILE;
      for (const b of r.belts || []) this.addBelt(b);
      if (r.type === 'treasure') {
        this.spawnChest(
          cx,
          cy + 6,
          this.chestRoll(chestRooms === 0 ? 'premium' : 'treasure'),
          false,
          true,
          kinds[chestRooms % 2],
        );
        chestRooms++;
      }
      if (r.type === 'secret') {
        // a free chest, behind a doorway that someone walled up. (The chest goes in when the wall comes down.)
        if (!this.secret) this.spawnChest(cx, cy + 6, this.chestRoll('treasure'), true, true);
        const from = this.level.rooms[r.links[0]],
          door = from.doors.find((d) => d.to === r.id);
        this.cracks = 0;
        this.crackRoom = from.id;
        this.crackAt = door ? door.tiles.map((t) => ({ x: t.x * TILE + 8, y: t.y * TILE + 8 })) : [];
        for (const t of door ? door.tiles : []) {
          this.addProp('crack', t.x, t.y);
          if (this.props.has(t.y * this.W + t.x)) this.cracks++;
        }
      }
      if (r.type === 'trap')
        this.trap = { r, c: this.spawnChest(cx, cy + 6, this.chestRoll('premium'), true, true), t: 0 };
      if (r.type === 'start' && this.is('overtime'))
        this.spawnChest(cx + 30, cy + 10, this.chestRoll('bonus'), true, true);
      // some work orders fill the rooms with extra crates or barrels
      if ((this.is('crates') || this.is('barrels')) && (r.type === 'combat' || r.type === 'bonus')) {
        const kind = this.is('crates') ? 'crate' : 'barrel';
        for (let k = 0; k < (kind === 'crate' ? 9 : 5); k++) {
          const tx = r.x + 2 + Math.floor(this.rng() * Math.max(1, r.w - 4)),
            ty = r.y + 2 + Math.floor(this.rng() * Math.max(1, r.h - 4));
          if (tx !== r.mx && ty !== r.my && Math.abs(tx - r.mx) + Math.abs(ty - r.my) > 2) this.addProp(kind, tx, ty);
        }
      }
      if (r.type === 'start' && this.floor === 1)
        this.spawnChest(cx, cy - 26, 'common', true, true, 'gun').starter = true;
      if (r.type === 'shop') this.setupShop(r);
      if (r.type === 'game') setupArcade(this, r);
    }
    placeVisitors(this);
  }

  addProp(kind: string, tx: number, ty: number) {
    const i = ty * this.W + tx;
    if (this.grid[i] !== 1 || this.block[i]) return;
    const P = this.pit,
      W = this.W;
    if (P[i] || P[i - 1] || P[i + 1] || P[i - W] || P[i + W]) return; // never in a hole, and never on the lip of one
    // (the wall over a hidden doorway shows as a hairline crack, nothing more)
    const spr = this.add
      .image(tx * TILE + 8, ty * TILE + 16, 'atlas', kind === 'crack' ? 'hair' + ((tx + ty) % 2) : kind)
      .setOrigin(0.5, kind === 'crack' ? 1 : 0.95)
      .setDepth(ty * TILE + 15);
    const sh = this.add
      .image(tx * TILE + 8, ty * TILE + 15, 'atlas', 'shadow')
      .setDepth(D.SHADOW)
      .setScale(1.5, 1.1)
      .setAlpha(0.9) // a shadow pins it to the floor
      .setVisible(kind !== 'crack');
    this.block[i] = 2;
    this.props.set(i, { kind, hp: kind === 'crate' ? 9 : kind === 'crack' ? 16 : 6, spr, sh, tx, ty, i });
  }

  // ------------------------------------------------------------------ collision
  solidTile(tx: number, ty: number) {
    if (tx < 0 || ty < 0 || tx >= this.W || ty >= this.H) return true;
    const i = ty * this.W + tx;
    return this.grid[i] !== 1 || this.block[i] !== 0;
  }
  // 0 = free, 1 = wall or gate, otherwise the crate/barrel object.
  solidAt(x: number, y: number) {
    const tx = Math.floor(x / TILE),
      ty = Math.floor(y / TILE);
    if (tx < 0 || ty < 0 || tx >= this.W || ty >= this.H) return 1;
    const i = ty * this.W + tx;
    if (this.grid[i] !== 1) return 1;
    const b = this.block[i];
    if (b === 1) return 1;
    if (b === 2) return this.props.get(i) || 1;
    return 0;
  }
  // `pits`: also count holes in the floor as blocked (for things that walk and must not fall in)
  boxSolid(cx: number, cy: number, hw: number, hh: number, pits?: boolean) {
    const x0 = Math.floor((cx - hw) / TILE),
      x1 = Math.floor((cx + hw) / TILE);
    const y0 = Math.floor((cy - hh) / TILE),
      y1 = Math.floor((cy + hh) / TILE);
    for (let ty = y0; ty <= y1; ty++)
      for (let tx = x0; tx <= x1; tx++) if (this.solidTile(tx, ty) || (pits && this.pit[ty * this.W + tx])) return true;
    return false;
  }
  iceAt(x: number, y: number) {
    const tx = Math.floor(x / TILE),
      ty = Math.floor(y / TILE);
    return tx >= 0 && ty >= 0 && tx < this.W && ty < this.H && this.ice[ty * this.W + tx] === 1;
  }
  /** Cold Storage: sheets of ice, pale and glossy, with a bright rim so their edge is easy to read. */
  drawIce() {
    const W = this.W,
      I = this.ice;
    if (!I.includes(1)) return;
    const g = this.add.graphics().setDepth(D.DECAL - 1);
    const at = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < this.H && I[y * W + x] === 1;
    for (let y = 0; y < this.H; y++)
      for (let x = 0; x < W; x++) {
        if (!I[y * W + x]) continue;
        const px = x * TILE,
          py = y * TILE,
          h = (x * 73 + y * 151) % 97;
        g.fillStyle(0xa8dcf8, 0.55).fillRect(px, py, TILE, TILE);
        // glints: short diagonal streaks, different on every tile
        g.fillStyle(0xffffff, 0.75);
        g.fillRect(px + 2 + (h % 9), py + 3 + ((h * 5) % 9), 3, 1);
        g.fillRect(px + 3 + (h % 9), py + 2 + ((h * 5) % 9), 1, 1);
        if (h % 3 === 0) g.fillRect(px + 9 - (h % 5), py + 11 - (h % 4), 2, 1);
        g.fillStyle(0x5a9ad0, 0.5).fillRect(px + ((h * 3) % 12), py + 13 - (h % 6), 4, 1); // a crack
        g.fillStyle(0xe8f8ff, 0.9);
        if (!at(x, y - 1)) g.fillRect(px, py, TILE, 1);
        if (!at(x, y + 1)) g.fillRect(px, py + TILE - 1, TILE, 1);
        if (!at(x - 1, y)) g.fillRect(px, py, 1, TILE);
        if (!at(x + 1, y)) g.fillRect(px + TILE - 1, py, 1, TILE);
      }
  }
  pitAt(x: number, y: number) {
    const tx = Math.floor(x / TILE),
      ty = Math.floor(y / TILE);
    return tx >= 0 && ty >= 0 && tx < this.W && ty < this.H && this.pit[ty * this.W + tx] === 1;
  }
  // The player stepped into a hole: lose half a heart and climb out where you last stood.
  fallInPit() {
    const pl = this.player;
    if (pl.dead || this.over) return;
    if (pl.fallT > 0) return;
    // first the drop: you slide to the middle of the hole, shrink and spin. The cost comes when you land.
    pl.fallT = 0.55;
    this.spark('pit', 1500);
    pl.fallX = (Math.floor(pl.x / TILE) + 0.5) * TILE;
    pl.fallY = (Math.floor((pl.y - 3) / TILE) + 0.5) * TILE + 5;
    pl.vx = pl.vy = 0;
    pl.rolling = false;
    pl.safeT = Math.max(pl.safeT, 0.7);
    sfx('roll');
  }

  fallLand() {
    const pl = this.player;
    if (pl.dead || this.over) return;
    const lava = this.theme.kind === 'lava';
    this.fx.puff(pl.fallX, pl.fallY - 4, lava ? 0xff9a3c : 0x333b52, 8);
    this.fx.puff(pl.safeX, pl.safeY - 4, 0xdfe6f5, 5);
    this.fx.text(pl.safeX, pl.safeY - 22, lava ? 'BURNED!' : 'FELL!', lava ? '#ff9a3c' : '#ff7a8a', 10);
    sfx(lava ? 'steam' : 'crate');
    pl.x = pl.safeX;
    pl.y = pl.safeY;
    pl.vx = pl.vy = 0;
    pl.rolling = false;
    pl.rollCdT = 0.45;
    pl.lockT = 0.45;
    if (pl.invT > 0) return; // still blinking from the last hit: no second charge
    pl.safeT = 0;
    const lid = this.lidLeft;
    this.lidLeft = 0; // a pot lid does not help with gravity
    this.hurtPlayer(1, pl.x, pl.y);
    this.lidLeft = lid;
    if (!pl.dead) pl.invT = Math.max(pl.invT, 1.2);
  }
  // Nearest place to (x, y) where this entity's box is clear of walls, or null.
  fitNear(o: Body, x: number, y: number) {
    for (let rad = 0; rad <= 16; rad += 2)
      for (let oy = -rad; oy <= rad; oy += 2)
        for (let ox = -rad; ox <= rad; ox += 2) {
          if (Math.max(Math.abs(ox), Math.abs(oy)) !== rad) continue;
          if (!this.boxSolid(x + ox, y + oy - o.hh, o.hw, o.hh, true)) return { x: x + ox, y: y + oy };
        }
    return null;
  }
  // Moves an entity whose box sits on its feet (x, y). Returns 1 if x was blocked, 2 if y, 3 if both.
  moveBox(e: Body, dx: number, dy: number) {
    let hit = 0;
    const hw = e.hw,
      hh = e.hh,
      pb = !!e.pitBlock;
    if (dx) {
      e.x += dx;
      if (this.boxSolid(e.x, e.y - hh, hw, hh, pb)) {
        e.x =
          dx > 0
            ? Math.floor((e.x + hw) / TILE) * TILE - hw - 0.01
            : (Math.floor((e.x - hw) / TILE) + 1) * TILE + hw + 0.01;
        hit |= 1;
        if (this.boxSolid(e.x, e.y - hh, hw, hh, pb)) e.x -= dx; // stuck: undo
      }
    }
    if (dy) {
      e.y += dy;
      if (this.boxSolid(e.x, e.y - hh, hw, hh, pb)) {
        e.y =
          dy > 0
            ? Math.floor(e.y / TILE) * TILE - 0.01
            : (Math.floor((e.y - 2 * hh) / TILE) + 1) * TILE + 0.01 + 2 * hh;
        hit |= 2;
        if (this.boxSolid(e.x, e.y - hh, hw, hh, pb)) e.y -= dy;
      }
    }
    return hit;
  }
  los(x1: number, y1: number, x2: number, y2: number) {
    const d = Math.hypot(x2 - x1, y2 - y1),
      n = Math.ceil(d / 6);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (this.solidAt(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t)) return false;
    }
    return true;
  }

  // ------------------------------------------------------------------ pathing
  computeFlow(room: Room) {
    const w = room.w,
      h = room.h;
    if (!this.flow || this.flow.length !== w * h) this.flow = new Int16Array(w * h);
    const flow = this.flow;
    flow.fill(9999);
    const px = clamp(Math.floor(this.player.x / TILE) - room.x, 0, w - 1),
      py = clamp(Math.floor((this.player.y - 4) / TILE) - room.y, 0, h - 1);
    const q = [px + py * w];
    flow[px + py * w] = 0;
    for (let qi = 0; qi < q.length; qi++) {
      const c = q[qi],
        cx = c % w,
        cy = (c - cx) / w,
        d = flow[c] + 1;
      for (const [ox, oy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = cx + ox,
          ny = cy + oy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const ni = nx + ny * w;
        if (flow[ni] <= d || this.solidTile(room.x + nx, room.y + ny) || this.pit[(room.y + ny) * this.W + room.x + nx])
          continue;
        flow[ni] = d;
        q.push(ni);
      }
    }
    this.flowRoom = room;
  }
  chaseDir(e: Enemy) {
    const pl = this.player,
      dx = pl.x - e.x,
      dy = pl.y - e.y,
      d = Math.hypot(dx, dy) || 1;
    const r = this.flowRoom;
    if (!r || this.los(e.x, e.y - 4, pl.x, pl.y - 4)) return [dx / d, dy / d];
    const tx = Math.floor(e.x / TILE) - r.x,
      ty = Math.floor((e.y - 4) / TILE) - r.y;
    if (tx < 0 || ty < 0 || tx >= r.w || ty >= r.h) return [dx / d, dy / d];
    const f = this.flow!,
      at = (x: number, y: number) => (x < 0 || y < 0 || x >= r.w || y >= r.h ? 9999 : f[x + y * r.w]);
    let best = at(tx, ty),
      bx = 0,
      by = 0;
    for (const [ox, oy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ]) {
      const v = at(tx + ox, ty + oy);
      if (v >= best) continue;
      if (ox && oy && (at(tx + ox, ty) >= 9999 || at(tx, ty + oy) >= 9999)) continue;
      best = v;
      bx = ox;
      by = oy;
    }
    if (!bx && !by) return [dx / d, dy / d];
    const gx = (r.x + tx + bx + 0.5) * TILE - e.x,
      gy = (r.y + ty + by + 0.5) * TILE + 4 - e.y,
      gl = Math.hypot(gx, gy) || 1;
    return [gx / gl, gy / gl];
  }
  randomSpot(room: Room, minDist = 72) {
    const pl = this.player;
    for (let i = 0; i < 60; i++) {
      const tx = room.x + 1 + Math.floor(Math.random() * (room.w - 2)),
        ty = room.y + 1 + Math.floor(Math.random() * (room.h - 2));
      if (this.solidTile(tx, ty) || this.pit[ty * this.W + tx]) continue;
      const x = (tx + 0.5) * TILE,
        y = (ty + 0.5) * TILE + 4;
      if (Math.hypot(x - pl.x, y - pl.y) < minDist && i < 50) continue;
      return { x, y };
    }
    return { x: (room.mx + 0.5) * TILE, y: (room.my + 0.5) * TILE };
  }
  freeSpotNear(x: number, y: number) {
    const tx = Math.floor(x / TILE),
      ty = Math.floor(y / TILE);
    for (let rad = 0; rad < 4; rad++)
      for (let oy = -rad; oy <= rad; oy++)
        for (let ox = -rad; ox <= rad; ox++) {
          if (!this.solidTile(tx + ox, ty + oy) && !this.pit[(ty + oy) * this.W + tx + ox])
            return { x: (tx + ox + 0.5) * TILE, y: (ty + oy + 0.5) * TILE + 4 };
        }
    return { x, y };
  }

  // ------------------------------------------------------------------ combat
  hitEnemy(e: Enemy, dmg: number, b: Bullet | null, silent?: boolean) {
    if (e.dead) return;
    if (e.pts) {
      this.killEnemy(e);
      return;
    }
    let d = dmg;
    if (e.guardT > 0) {
      // shielded by a Guard: most of the hit bounces off
      d *= 0.2;
      if (this.time.now > e.guardMsg) {
        e.guardMsg = this.time.now + 900;
        this.fx.text(e.x, e.y - e.oy - 10, 'SHIELDED', '#7ef4ff');
        sfx('catch');
      }
    }
    if (e.danceT > 0) d *= this.player.combos.has('showtime') ? 2 : 1.25;
    if (e.shrinkT > 0) d *= 1.6;
    if ((e.frozenT > 0 || e.chill > 0) && this.player.cleats) d *= 1.3;
    if (e.paintUntil! > this.time.now) d *= 1.2;
    if (e.exposeT! > 0) d *= 1.6;
    if (e.burnT > 0 && this.player.combos.has('magma')) d *= 1.25;
    if (b) {
      // Snowball Rounds: more damage the farther the shot flew
      if (b.grow) d *= 1 + 0.6 * Math.min(1, Math.hypot(e.x - b.sx, e.y - e.oy - b.sy) / 170);
      if (b.paint) {
        if (!(e.paintUntil! > this.time.now)) this.fx.chips(e.x, e.y - e.oy, 0xff4d8d, 5);
        e.paintUntil = this.time.now + 4000;
      }
      if (b.lucky) this.fx.text(e.x, e.y - e.oy - 10, 'LUCKY!', '#ffd866', 10, 12, 500);
      if (b.split) {
        // Splitter Rounds: two small shots fly on, to either side
        const a = Math.atan2(b.vy, b.vx);
        for (const s of [-0.6, 0.6])
          this.bullets.fire({
            x: e.x + Math.cos(a + s) * (e.r + 7),
            y: e.y - e.oy + Math.sin(a + s) * (e.r + 7),
            angle: a + s,
            speed: Math.max(220, b.speed),
            kind: b.kind,
            friendly: true,
            dmg: b.dmg * 0.45,
            life: 0.45,
            scale: 0.7,
            tint: 0x7ef4ff,
            burn: b.burn,
            chill: b.chill,
          });
      }
      if (e.frozenT > 0 && b.kind === 'needle') d *= 1.5;
      if (b.party) e.partyAt = this.time.now;
      if (b.kind === 'banana') this.slipEnemy(e);
      if (b.kind === 'glove') {
        if (!e.def.boss) e.stun = Math.max(e.stun, this.player.combos.has('knockout') ? 2 : 0.5);
        this.fx.text(e.x, e.y - e.oy - e.r - 6, 'POW!', '#ff7a6a', 11, 12, 450);
        this.fx.shake(90, 0.006);
      }
      if (b.burn) e.burnT = Math.max(e.burnT, b.burn);
      if (b.chill) this.chillEnemy(e, b.chill);
      if (b.freeze) this.freezeEnemy(e);
      if (b.dance) this.danceEnemy(e, b.dance);
      if (b.shrink) this.shrinkEnemy(e, b.shrink);
      if (b.far) {
        // sniper: up to double damage for a long flight
        const m = b.far === 2 ? 2 : 1 + Math.min(1, Math.hypot(e.x - b.sx, e.y - b.sy) / 190);
        d *= m;
        if (m >= 1.8) this.fx.text(e.x, e.y - e.oy - 10, 'LONG SHOT', '#ffd866', 9, 10, 500);
      }
      if (b.bubble) this.bubbleEnemy(e, b.bubble);
      const kb =
        (b.knock || (b.kind === 'pellet' ? 60 : b.k.soft || b.kind === 'frost' ? 8 : b.kind === 'bubble' ? 0 : 34)) /
        (e.def.boss ? 8 : 1);
      if (b.orbit) {
        const ox = e.x - this.player.x,
          oy = e.y - this.player.y,
          od = Math.hypot(ox, oy) || 1;
        e.kx += (ox / od) * 70;
        e.ky += (oy / od) * 70;
      } else {
        e.kx += (b.vx / b.speed) * kb;
        e.ky += (b.vy / b.speed) * kb;
      }
      if (b.chain > 0) this.chainFrom(e, b.chain, d * 0.7, [e]);
      if (b.crit) {
        this.fx.boom(e.x, e.y - e.oy, 26, 0xffc93c);
        this.fx.text(e.x, e.y - e.oy - 12, 'JACKPOT ' + Math.round(d), '#ffd866', 12, 20, 900);
      } else if (b.dice) this.fx.text(e.x, e.y - e.oy - 10, 'x2', '#ffd866', 9, 10, 450);
    }
    e.hp -= d;
    e.flash = 0.07;
    if (!silent) sfx('hit');
    if (e.hp <= 0) this.killEnemy(e);
  }

  // ---- silly status effects
  cancelAttack(e: Enemy) {
    if (e.st === 'dash' || e.st === 'aim' || e.st === 'burst' || e.st === 'fuse') {
      e.st = 'move';
      e.timer = 1;
    }
  }
  // Swapper: the player and the enemy trade places
  danceEnemy(e: Enemy, dur: number) {
    if (e.danceT <= 0) {
      sfx('disco');
      this.fx.notes(e.x, e.y - e.oy - 6, 2);
    }
    e.danceT = Math.max(e.danceT, e.def.boss ? dur * 0.6 : dur);
    if (!e.def.boss) this.cancelAttack(e);
  }
  shrinkEnemy(e: Enemy, dur: number) {
    if (e.def.boss) {
      if (!e.tooBig || this.time.now - e.tooBig > 1500) {
        e.tooBig = this.time.now;
        this.fx.text(e.x, e.y - e.oy - 26, 'TOO BIG', '#8cf08a', 10);
      }
      return;
    }
    if (e.shrinkT <= 0) {
      sfx('shrink');
      this.fx.ring(e.x, e.y - e.oy, 1.2, 0x8cf08a, 240, 1.4);
    }
    e.shrinkT = dur;
  }
  bubbleEnemy(e: Enemy, dur: number) {
    if (e.def.boss) return;
    if (e.bubbleT <= 0) {
      sfx('bubble');
      this.cancelAttack(e);
      e.bub = this.add
        .image(e.x, e.y - e.oy, 'atlas', 'b_bubble')
        .setScale(e.r / 3.4)
        .setAlpha(0.85)
        .setDepth(e.y + 1);
    }
    e.bubbleT = dur;
  }
  popBubble(e: Enemy) {
    const pl = this.player,
      x = e.x,
      y = e.y - e.oy;
    if (e.bub) {
      e.bub.destroy();
      e.bub = null;
    }
    e.bubbleT = 0;
    this.fx.ring(x, y, 1.3, 0x9fe8ff, 220);
    this.fx.sparks(x, y, 0xc9f0ff, 8);
    sfx('pop');
    if (pl.combos.has('bathtime')) {
      let tgt = null,
        best = 220 * 220;
      for (const o of this.enemies) {
        if (o === e || o.dead || !o.live) continue;
        const d = (o.x - x) ** 2 + (o.y - y) ** 2;
        if (d < best) {
          best = d;
          tgt = o;
        }
      }
      const a = tgt ? Math.atan2(tgt.y - tgt.oy - y, tgt.x - x) : Math.random() * TAU;
      this.bullets.fire({
        x,
        y,
        angle: a,
        speed: 240,
        kind: 'duck',
        friendly: true,
        dmg: 10 * pl.dmgMul,
        life: 2.4,
        bounce: 3,
      });
      sfx('quack');
    }
    this.hitEnemy(e, 12 * pl.dmgMul, null, true);
  }
  squish(e: Enemy) {
    this.fx.text(e.x, e.y - 14, 'SQUISH!', '#8cf08a', 11, 16, 800);
    sfx('squish');
    this.fx.decal('scorch', e.x, e.y - 1, 0x2a4a34, 0.7, 1.2);
    this.killEnemy(e);
  }
  popKernel(b: Bullet) {
    const pl = this.player,
      n = b.pop,
      dance = pl.combos.has('movie') ? 1.2 : 0;
    this.fx.sparks(b.x, b.y, 0xfff4d0, 8);
    this.fx.puff(b.x, b.y, 0xfff4d0, 2);
    sfx('pop');
    const a0 = Math.random() * TAU;
    for (let i = 0; i < n; i++) {
      this.bullets.fire({
        x: b.x,
        y: b.y,
        angle: a0 + (i * TAU) / n + (Math.random() - 0.5) * 0.5,
        speed: 150 + Math.random() * 110,
        kind: 'popcorn',
        friendly: true,
        dmg: 5 * pl.dmgMul,
        life: 0.42 + Math.random() * 0.15,
        bounce: 1,
        dance,
      });
    }
  }
  coinLanded(b: Bullet) {
    if (Math.random() < (this.player.combos.has('refund') ? 1 : 0.35)) this.spawnPickup('scrap', b.x, b.y + 4, 1);
  }
  // Rolling through an enemy bullet. Sixteen of them earn an EMP.
  graze(b: Bullet) {
    if (this.play) return; // no free EMPs out of the Stress Test
    const pl = this.player;
    pl.graze++;
    pl.stats.grazes = (pl.stats.grazes || 0) + 1;
    this.fx.sparks(b.x, b.y, 0x7ef4ff, 3);
    sfx('graze');
    if (pl.items.includes('lens')) this.slowT = Math.max(this.slowT, pl.combos.has('bullettime') ? 1.6 : 0.8);
    if (pl.items.includes('socks')) {
      let tgt = null,
        best = 160 * 160;
      for (const o of this.enemies) {
        if (o.dead || !o.live) continue;
        const d = (o.x - pl.x) ** 2 + (o.y - pl.y) ** 2;
        if (d < best) {
          best = d;
          tgt = o;
        }
      }
      if (tgt) {
        this.fx.lightning(pl.x, pl.y - 7, tgt.x, tgt.y - tgt.oy);
        sfx('zap');
        const seen = [tgt];
        this.hitEnemy(tgt, 12 * pl.dmgMul, null, true);
        if (pl.combos.has('shock')) this.chainFrom(tgt, 3, 9 * pl.dmgMul, seen);
      }
    }
    if (pl.graze >= 22) {
      pl.graze = 0;
      pl.emps++;
      sfx('key');
      this.fx.text(pl.x, pl.y - 22, '+1 EMP', '#7ef4ff', 11);
      this.fx.ring(pl.x, pl.y - 7, 2, 0x7ef4ff, 300);
    }
  }
  kickCam(a: number, k: number) {
    k *= Math.min(1, shakeMul() * 1.6);
    this.camKX -= Math.cos(a) * k * 1.3;
    this.camKY -= Math.sin(a) * k * 1.3;
    const l = Math.hypot(this.camKX, this.camKY);
    if (l > 9) {
      this.camKX *= 9 / l;
      this.camKY *= 9 / l;
    }
  }

  // ---- Sinkhole: pulls in enemies and their bullets, then bursts
  spawnWell(x: number, y: number, dur: number) {
    const z = { x, y, t: 0, dur, zap: 0 } as Zone;
    z.glow = this.add
      .image(x, y, 'glow')
      .setBlendMode('ADD')
      .setTint(0x9a5cff)
      .setScale(0.5)
      .setAlpha(0.7)
      .setDepth(D.POOL);
    z.spr = this.add
      .image(x, y, 'atlas', 'b_hole')
      .setScale(0.4)
      .setDepth(D.DECAL + 2);
    this.zones.push(z);
    sfx('hole');
    this.fx.ring(x, y, 3.2, 0xa060ff, 300);
  }
  updateZones(dt: number) {
    const pl = this.player;
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.t += dt;
      const grow = Math.min(1, z.t / 0.25),
        k = grow * (1 + Math.sin(z.t * 14) * 0.06);
      z.spr.setScale(2.7 * k).setRotation(-z.t * 7);
      z.glow.setScale(3.2 * k);
      for (const e of this.enemies) {
        if (e.dead || !e.live) continue;
        const dx = z.x - e.x,
          dy = z.y - (e.y - e.oy),
          d = Math.hypot(dx, dy) || 1;
        if (d > 100) continue;
        if (!e.def.boss && e.def.speed) {
          const pull = 1100 * (1 - d / 130);
          e.kx += (dx / d) * pull * dt;
          e.ky += (dy / d) * pull * dt;
        }
        if (d < 30 + e.r) this.hitEnemy(e, 18 * dt * pl.dmgMul, null, true);
      }
      for (const b of this.bullets.list) {
        if (!b.active || b.friendly) continue;
        const dx = z.x - b.x,
          dy = z.y - b.y,
          d = Math.hypot(dx, dy) || 1;
        if (d > 90) continue;
        if (d < 12) {
          this.fx.sparks(b.x, b.y, 0xa060ff, 2);
          this.bullets.kill(b);
          continue;
        }
        b.x += (dx / d) * 170 * dt;
        b.y += (dy / d) * 170 * dt;
        b.vx *= 0.94;
        b.vy *= 0.94;
      }
      if (pl.combos.has('drain')) {
        z.zap -= dt;
        if (z.zap <= 0) {
          z.zap = 0.45;
          for (const e of this.enemies) {
            if (e.dead || !e.live || Math.hypot(e.x - z.x, e.y - e.oy - z.y) > 100) continue;
            this.fx.lightning(z.x, z.y, e.x, e.y - e.oy, 0xc9a4f5);
            this.hitEnemy(e, 7 * pl.dmgMul, null, true);
          }
          sfx('zap');
        }
      }
      if (z.t >= z.dur) {
        z.spr.destroy();
        z.glow.destroy();
        this.zones[i] = this.zones[this.zones.length - 1];
        this.zones.pop();
        this.explode(z.x, z.y, 46, 26 * pl.dmgMul, true, null);
        this.fx.ring(z.x, z.y, 4, 0xa060ff, 360);
      }
    }
  }
  // A marked spot on the floor that blows up a moment later (enemy attack).
  // A timed blast on the floor. `owner` is the enemy that dropped it: if it dies first, the mine fizzles.
  mortar(x: number, y: number, delay: number, owner?: Enemy) {
    const ring = this.add
      .image(x, y, 'atlas', 'ringfx')
      .setTint(0xffa040)
      .setBlendMode('ADD')
      .setScale(1.9)
      .setAlpha(0.9)
      .setDepth(D.DECAL + 3);
    const dot = this.add
      .image(x, y, 'glow')
      .setTint(0xff8a20)
      .setBlendMode('ADD')
      .setScale(1.3)
      .setAlpha(0.2)
      .setDepth(D.DECAL + 2);
    this.tweens.add({ targets: ring, scale: 0.3, duration: delay * 1000, onComplete: () => ring.destroy() });
    this.tweens.add({ targets: dot, alpha: 0.75, duration: delay * 1000, onComplete: () => dot.destroy() });
    this.time.delayedCall(delay * 1000, () => {
      // (before, mines dropped outside a boss fight never went off: they just left a red dot on the player)
      const src = owner || this.boss;
      if (this.over || !src || src.dead) return;
      this.explode(x, y, 26, 0, false, null);
      if (owner) return;
      const a0 = Math.random() * TAU;
      for (let i = 0; i < 6; i++)
        this.bullets.fire({
          x,
          y,
          angle: a0 + (i * TAU) / 6,
          speed: 72 * this.bulletMul,
          kind: 'e',
          friendly: false,
          life: 6,
        });
    });
  }

  chainFrom(src: Enemy, jumps: number, dmg: number, seen: Enemy[]) {
    let best = 84 * 84,
      tgt = null;
    for (const e of this.enemies) {
      if (e.dead || !e.live || seen.includes(e)) continue;
      const dx = e.x - src.x,
        dy = e.y - src.y,
        d = dx * dx + dy * dy;
      if (d < best) {
        best = d;
        tgt = e;
      }
    }
    if (!tgt) return;
    seen.push(tgt);
    this.fx.lightning(src.x, src.y - src.oy, tgt.x, tgt.y - tgt.oy);
    this.fx.sparks(tgt.x, tgt.y - tgt.oy, 0xbdf6ff, 4);
    sfx('zap');
    this.hitEnemy(tgt, dmg, null, true);
    if (jumps > 1)
      this.time.delayedCall(60, () => {
        if (!this.over) this.chainFrom(tgt, jumps - 1, dmg * 0.8, seen);
      });
  }
  chillEnemy(e: Enemy, n: number) {
    e.chill += n;
    e.chillT = 2.5;
    if (e.chill >= 7) this.freezeEnemy(e);
  }
  freezeEnemy(e: Enemy) {
    if (e.def.boss) {
      e.chillT = 3;
      return;
    }
    if (e.freezeImm > 0 || e.frozenT > 0) return;
    const long = this.player.combos.has('permafrost');
    e.frozenT = long ? 3.6 : 1.8;
    e.chill = 0;
    e.chillT = 0;
    e.freezeImm = long ? 5.4 : 3.6;
    this.cancelAttack(e);
    this.fx.ring(e.x, e.y - e.oy, 1.3, 0x9fdcff, 260);
    this.fx.sparks(e.x, e.y - e.oy, 0xc9f0ff, 6);
    sfx('freeze');
  }
  steamBurst(e: Enemy) {
    e.burnT = 0;
    e.chillT = 0;
    e.chill = 0;
    e.steamCd = 1.2;
    const x = e.x,
      y = e.y - e.oy;
    this.fx.puff(x, y, 0xffffff, 12);
    this.fx.ring(x, y, 3, 0xffffff, 320);
    this.fx.glow(x, y, 0xffffff, 1.6, 220, 0.7);
    this.fx.text(x, y - 12, 'STEAM!', '#e8f8ff', 10);
    sfx('steam');
    for (const o of this.enemies) {
      if (o.dead || !o.live) continue;
      if (Math.hypot(o.x - x, o.y - o.oy - y) < 44 + o.r) this.hitEnemy(o, 18 * this.player.dmgMul, null, true);
    }
  }

  killEnemy(e: Enemy) {
    if (e.dead) return;
    if (e.pts) {
      targetDown(this, e);
      return;
    }
    // the Warden on the last level does not go down the first time
    if (e.type === 'boss3' && this.floor >= STORY.goal && !e.form2 && !this.suppressDrops) {
      this.wardenUnbound(e);
      return;
    }
    e.dead = true;
    const x = e.x,
      y = e.y - e.oy,
      tint = ENEMY_TINT[e.type],
      fx = this.fx;
    if (e.def.boss) e.spr.destroy();
    if (e.orbs) {
      for (const o of e.orbs) o.destroy();
      e.orbs = undefined;
    }
    if (e.crownSpr) {
      e.crownSpr.destroy();
      e.crownSpr = null;
      e.crown = null;
    } else {
      // a quick white pop, not an instant vanish
      const sp = e.spr;
      sp.setTintFill(0xffffff);
      this.tweens.add({
        targets: sp,
        scaleX: sp.scaleX * 1.5,
        scaleY: sp.scaleY * 0.55,
        alpha: 0,
        duration: 110,
        onComplete: () => sp.destroy(),
      });
    }
    e.shadow.destroy();
    if (e.aura) e.aura.destroy();
    if (e.sh) e.sh.destroy();
    // the others react: neighbours flinch, and the very last one gets scared
    let alive = 0,
      last = null;
    for (const o of this.enemies) {
      if (o.dead || o === e || o.def.boss || o.type === 'pylon') continue;
      alive++;
      last = o;
      const ddx = o.x - e.x,
        ddy = o.y - e.y,
        dd = Math.hypot(ddx, ddy) || 1;
      if (dd < 70) {
        o.hopT = 0.35;
        o.kx += (ddx / dd) * 40;
        o.ky += (ddy / dd) * 40;
      }
    }
    if (alive === 1 && last && !this.boss && !(this.waves && this.waves.length)) {
      last.lastOne = true;
      this.fx.text(last.x, last.y - last.oy - 12, '!', '#ffd866', 12, 10, 600);
    }
    if (e.type === 'blob' && !this.suppressDrops && !this.over) {
      for (let i = 0; i < 3; i++) {
        const a = e.spin + (i * TAU) / 3,
          p = this.freeSpotNear(e.x + Math.cos(a) * 10, e.y + Math.sin(a) * 8);
        spawnEnemy(this, 'mite', p.x, p.y);
      }
    }
    if (e.bub) {
      e.bub.destroy();
      e.bub = null;
    }
    fx.decal('scorch', x, e.y - 1, 0x10131c, 0.5, e.def.boss ? 3 : e.r / 6);
    for (let i = 0; i < (e.def.boss ? 8 : 2); i++)
      fx.decal('bit', x + (Math.random() - 0.5) * e.r * 3, e.y + (Math.random() - 0.5) * e.r * 2, 0x3a4258, 0.9);
    if (e.type === 'snapper' && e.prize) this.spawnChest(x, e.y, e.prize.rarity, true, false, e.prize.kind);
    if (e.type === 'buzz' && !this.suppressDrops) {
      // shot out of the air: the bomb still goes off, and it is the other enemies that are standing next to it
      this.time.delayedCall(70, () => {
        if (!this.over) this.explode(x, y, 30, 16 * this.player.dmgMul, true, null);
      });
    }
    if (e.type === 'snatch' && e.loot && !this.suppressDrops) {
      // the thief drops what it took, and a bit more
      const back = Math.ceil(e.loot * 1.5);
      const coins = Math.min(10, back);
      for (let i = 0; i < coins; i++)
        this.spawnPickup('scrap', x, y, Math.floor(back / coins) + (i < back % coins ? 1 : 0));
      fx.text(x, y - 12, 'SCRAP BACK', '#ffd866');
    }
    if (e.type === 'popper' && !this.suppressDrops && e.shrinkT <= 0) {
      for (let i = 0; i < 8; i++)
        this.bullets.fire({
          x,
          y,
          angle: e.spin + (i * TAU) / 8,
          speed: 84 * this.bulletMul,
          kind: 'e',
          friendly: false,
          life: 6,
        });
      fx.ring(x, y, 1.4, 0xff4d8d, 220);
    }
    fx.chips(x, y, tint, e.def.boss ? 24 : 6);
    fx.sparks(x, y, 0xffd0a0, 8);
    fx.puff(x, y, 0x4a4656, 3);
    fx.glow(x, y, 0xffffff, e.r / 9, 130, 0.9);
    fx.ring(x, y, e.r / 7, 0xffd0a0, 200);
    sfx('kill');
    fx.shake(90, 0.004);
    if (e.elite || e.def.boss) this.hitstop = Math.max(this.hitstop, 30); // no freeze on normal kills: it made the controls feel late
    this.player.stats.kills++;
    if (!this.suppressDrops) {
      const pl = this.player;
      if (pl.items.includes('adrenaline')) pl.rush();
      // Confetti Cannon: a party where it died, and something for the guests
      if (e.partyAt && this.time.now - e.partyAt < 1200) {
        this.spawnPickup('scrap', x, e.y, 2);
        for (const c of [0xff5d8f, 0xffd24a, 0x5df0a0, 0x5db8ff, 0xc77dff]) fx.sparks(x, y, c, 4);
      }
      // Wildfire: fire jumps from a burning enemy that dies to the ones around it
      if (e.burnT > 0 && pl.combos.has('wildfire')) {
        let lit = 0;
        for (const o of this.enemies) {
          if (o.dead || !o.live || o === e || Math.hypot(o.x - e.x, o.y - e.y) > 64) continue;
          o.burnT = Math.max(o.burnT, 3);
          lit++;
        }
        if (lit) fx.ring(x, y, 3.2, 0xff9a3c, 260);
      }
      // The Recycler: a kill fills the clip again, and the next shots hit harder
      if (pl.gun.id === 'recycler' && !pl.dead) {
        pl.gun.clip = pl.clipSize('recycler');
        pl.streak++;
        if (pl.streak > 1 && pl.streak <= 8) fx.text(pl.x, pl.y - 24, 'x' + pl.streak, '#8cf08a', 9, 10, 450);
        if (pl.combos.has('salvage')) this.spawnPickup('scrap', x, e.y, 3);
      }
      if (pl.items.includes('powderkeg') && !e.def.boss && e.type !== 'buzz' && e.type !== 'pylon') {
        const big = pl.combos.has('reaction');
        this.time.delayedCall(90, () => {
          if (!this.over) this.explode(x, y, big ? 40 : 24, (big ? 14 : 10) * pl.dmgMul, true, null);
        });
      }
    }
    if (this.player.items.includes('siphon') && ++this.player.siphonN >= 20) {
      // at full health it waits, and heals on the first kill after you are hurt
      const pl = this.player;
      if (pl.hp < pl.maxHp && !pl.dead) {
        pl.siphonN = 0;
        pl.hp++;
        sfx('heart');
        this.fx.text(pl.x, pl.y - 24, 'OIL SIPHON', '#5cc4aa', 10);
        this.fx.icon(pl.x, pl.y - 38, 'it_siphon', 2);
      }
    }
    if (this.suppressDrops) return;
    const [a, b] = e.def.scrap;
    let n =
      a +
      Math.floor(Math.random() * (b - a + 1)) +
      (this.player.combos.has('jackpot') ? 1 : 0) +
      (this.player.piggy ? 1 : 0) +
      (this.player.combos.has('gentlebot') ? 1 : 0) +
      (this.player.forms.has('highroller') ? 1 : 0) +
      (this.is('payday') ? 1 : 0);
    if (e.def.boss || this.player.items.includes('dirtymoney')) n *= 2;
    // money is meant to be tight: about a third less than before
    n = Math.floor(n * 0.65 + Math.random());
    while (n > 0) {
      const v = n >= 6 ? 3 : n >= 3 ? 2 : 1;
      this.spawnPickup('scrap', x, e.y, v);
      n -= v;
    }
    // Short Fuse: every enemy goes off like a small barrel. It does not care who is standing next to it.
    if (this.player.items.includes('shortfuse') && !e.def.boss && e.type !== 'pylon')
      this.time.delayedCall(140, () => {
        if (this.over) return;
        this.explode(x, y, 30, 14 * this.player.dmgMul, true, null);
        const pl = this.player;
        if (pl.vulnerable() && Math.hypot(pl.x - x, pl.y - 6 - y) < 24) this.hurtPlayer(1, x, y);
      });
    const q = Math.random();
    if (e.champ) {
      // a champion always pays: a key, a heart, an EMP and a pile of scrap
      for (const t of ['key', 'heart', 'emp']) this.spawnPickup(t, x, e.y);
      for (let i = 0; i < 4; i++) this.spawnPickup('scrap', x, e.y, 3);
      fx.text(x, y - 18, 'CHAMPION DOWN', '#ff7aa8', 12, 20, 1200);
      this.spark('champ', 1600);
      fx.ring(x, y, 7, 0xff4d8d, 500);
      fx.shake(220, 0.008);
      sfx('jackpot');
    } else if (e.elite) {
      this.spawnPickup(q < 0.25 ? 'key' : q < 0.65 ? 'heart' : 'emp', x, e.y);
      for (let i = 0; i < 2; i++) this.spawnPickup('scrap', x, e.y, 3);
      fx.text(x, y - 14, 'ELITE DOWN', '#ffd866');
      fx.ring(x, y, 4, 0xffc93c, 320);
    } else if (!e.def.boss) {
      // drops are rare on purpose: most healing comes from clearing rooms
      if (q < 0.006) this.spawnPickup('heart', x, e.y);
      else if (q < 0.03) this.spawnPickup('half', x, e.y);
      else if (q < (this.player.items.includes('ammobelt') ? 0.062 : 0.036) && this.player.guns.length > 1)
        this.spawnPickup('ammo', x, e.y);
      // keys are scarce on purpose: a level has two locked chests, and you should have to pick or pay
      else if (q < 0.042) this.spawnPickup('key', x, e.y);
      else if (q < 0.042 + (this.is('surge') ? 0.03 : 0.01)) this.spawnPickup('emp', x, e.y);
    } else this.bossDeath(e);
  }

  wardenUnbound(e: Enemy) {
    e.form2 = true;
    e.maxHp *= 0.8;
    e.hp = e.maxHp;
    e.gates = [0.5];
    e.shielded = false;
    e.lastStand = false;
    e.rage = true;
    e.exposeT = 0;
    e.stun = 3;
    e.ringT = 4;
    e.spiralT = 0;
    e.pylons = [];
    this.suppressDrops = true;
    for (const o of this.enemies) if (!o.dead && o !== e) this.killEnemy(o);
    this.suppressDrops = false;
    this.bullets.clearEnemy(e.x, e.y, 99999);
    const x = e.x,
      y = e.y - e.oy;
    for (let i = 0; i < 6; i++)
      this.time.delayedCall(i * 160, () => {
        this.fx.boom(x + (Math.random() - 0.5) * 50, y + (Math.random() - 0.5) * 40, 24, 0xff4d8d);
        sfx('explode');
      });
    this.cameras.main.flash(300, 255, 120, 160);
    this.fx.shake(500, 0.014);
    sfx('boss');
    this.banner('THE WARDEN, UNBOUND', 'It tears off its own locks.', '#ff7aa8', null, true);
  }

  bossDeath(e: Enemy) {
    this.pending++;
    this.bullets.clearEnemy(e.x, e.y, 99999);
    this.suppressDrops = true;
    for (const o of this.enemies) if (!o.dead) this.killEnemy(o);
    this.suppressDrops = false;
    setIntensity(0);
    const x = e.x,
      y = e.y - e.oy;
    // the Warden and the King go out much harder than a guard: a longer chain that grows, then one white blast
    const big = e.type === 'boss3' || e.type === 'king',
      n = big ? 20 : 9,
      gap = big ? 140 : 150;
    for (let i = 0; i < n; i++) {
      this.time.delayedCall(i * gap, () => {
        const wide = big ? 1 + i / 8 : 1;
        this.fx.boom(
          x + (Math.random() - 0.5) * 50 * wide,
          y + (Math.random() - 0.5) * 40 * wide,
          22 + Math.random() * 14 + (big ? i : 0),
          i % 2 ? 0xff4d8d : 0xffb060,
        );
        if (big) {
          this.fx.shake(140, 0.003 + i * 0.0005);
          if (i % 4 === 3) this.fx.ring(x, y, 4 + i / 3, 0xffd76a, 500);
        }
        sfx('explode');
      });
    }
    this.time.delayedCall(n * gap + 150, () => {
      this.fx.boom(x, y, big ? 110 : 70, 0xffd76a);
      this.fx.ring(x, y, 9, 0xffffff, 700);
      if (big) {
        for (let i = 1; i < 4; i++)
          this.time.delayedCall(i * 160, () => this.fx.ring(x, y, 9 + i * 5, i % 2 ? 0xffd76a : 0x7ef4ff, 800));
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2;
          this.fx.sparks(x + Math.cos(a) * 30, y + Math.sin(a) * 22, 0xffd76a, 4);
        }
        this.flash(0xffffff, 0.85, 900);
        this.fx.shake(700, 0.014);
        sfx('legendary');
      }
      sfx('explode');
      sfx('win');
      this.cameras.main.flash(250, 255, 240, 220);
      if (this.floor === STORY.goal) {
        this.banner(STORY.win[0], 'The Spark: ' + STORY.win[1], '#7ef4ff', null, true);
        try {
          if (!this.creative) localStorage.setItem('scrapvault.won', '1');
        } catch (err) {
          /* storage may be off */
        }
        // the choice is there on the very first run: most people only play once
        this.time.delayedCall(
          5200,
          () => !this.over && this.banner(STORY.twoWays[0], STORY.twoWays[1], '#ffd866', null, true),
        );
        this.time.delayedCall(
          9800,
          () =>
            !this.over && this.toast('The Spark: ' + (this.wonBefore ? STORY.downAgain : STORY.downHint), '#ffd866'),
        );
      } else if (this.floor > STORY.goal && e.type === 'king') {
        this.banner(STORY.kingWin[0], STORY.kingWin[1], '#ffd866', null, true);
        try {
          if (!this.creative) localStorage.setItem('scrapvault.king', '1');
        } catch (err) {
          /* storage may be off */
        }
        this.wakeHusks();
      } else
        this.banner(
          e.def.dead!,
          this.creative && !this.liftReady ? 'Press ' + keyName('book') + ' to pick another.' : 'Take the lift up.',
          '#ffd866',
          null,
          true,
        );
      this.pending--;
    });
  }

  explode(x: number, y: number, radius: number, dmg: number, friendly: boolean, b: Bullet | null) {
    this.fx.boom(x, y, radius, friendly ? 0xffb060 : 0xff6d5d);
    sfx('explode');
    if (friendly) {
      for (const e of this.enemies) {
        if (e.dead || !e.live) continue;
        const dx = e.x - x,
          dy = e.y - e.oy - y,
          d = Math.hypot(dx, dy);
        if (d > radius + e.r) continue;
        const k = 90 / (e.def.boss ? 8 : 1);
        e.kx += (dx / (d || 1)) * k;
        e.ky += (dy / (d || 1)) * k;
        if (b && b.burn) e.burnT = Math.max(e.burnT, b.burn);
        this.hitEnemy(e, dmg, null, true);
      }
    }
    const pl = this.player;
    if (!friendly && pl.vulnerable() && Math.hypot(pl.x - x, pl.y - 6 - y) < radius * 0.8) this.hurtPlayer(1, x, y);
    // crates and barrels in range
    const t0x = Math.floor((x - radius) / TILE),
      t1x = Math.floor((x + radius) / TILE),
      t0y = Math.floor((y - radius) / TILE),
      t1y = Math.floor((y + radius) / TILE);
    for (let ty = t0y; ty <= t1y; ty++)
      for (let tx = t0x; tx <= t1x; tx++) {
        const p = this.props.get(ty * this.W + tx);
        if (p && Math.hypot((tx + 0.5) * TILE - x, (ty + 0.5) * TILE - y) < radius + 6) this.damageProp(p, 20);
      }
    if (b && b.shrapnel) {
      const a0 = Math.random() * TAU;
      for (let i = 0; i < 6; i++)
        this.bullets.fire({
          x,
          y,
          angle: a0 + (i * TAU) / 6,
          speed: 230,
          kind: 'shard',
          friendly: true,
          dmg: 6 * pl.dmgMul,
          life: 0.9,
          pierce: 1,
          bounce: 1,
        });
    }
  }

  damageProp(p: PropBox, dmg: number) {
    if (p.dead) return;
    p.hp -= dmg;
    if (p.kind === 'crack' && p.hp > 0) {
      // it gives: the crack opens wider and bits fall off
      p.spr.setFrame('hair2');
      this.fx.chips(p.tx * TILE + 8, p.ty * TILE + 8, 0x9aa4b8, 3);
      sfx('crate');
    }
    p.spr.setTintFill(0xffffff);
    this.time.delayedCall(50, () => {
      if (!p.dead) p.spr.clearTint();
    });
    if (p.hp > 0) return;
    p.dead = true;
    this.block[p.i] = 0;
    this.props.delete(p.i);
    p.spr.destroy();
    if (p.sh) p.sh.destroy();
    const x = p.tx * TILE + 8,
      y = p.ty * TILE + 8;
    if (p.kind === 'crate') {
      this.fx.chips(x, y, 0xa8703e, 9);
      this.fx.puff(x, y, 0x8a7a66, 3);
      sfx('crate');
      const q = (Math.random() / this.crateLuck) * (this.is('crates') ? 0.6 : 1);
      if (this.player.items.includes('surprise')) {
        // Surprise Box: the crate goes off a moment after it breaks
        const big = this.player.combos.has('fireworks');
        this.time.delayedCall(70, () => {
          if (!this.over) this.explode(x, y, big ? 48 : 28, (big ? 18 : 12) * this.player.dmgMul, true, null);
        });
      }
      if (this.player.items.includes('party')) {
        this.spawnPickup('scrap', x, y + 6, 1);
        for (const c of [0xff5d8f, 0xffd24a, 0x5df0a0, 0x5db8ff]) this.fx.sparks(x, y, c, 5);
        this.fx.notes(x, y - 6, 3);
        sfx('pop');
      }
      if (q < 0.34) {
        const n = 1 + Math.floor(Math.random() * 2);
        for (let i = 0; i < n; i++) this.spawnPickup('scrap', x, y + 6, 1);
      } else if (q < 0.35) this.spawnPickup('heart', x, y + 6);
      else if (q < 0.375) this.spawnPickup('half', x, y + 6);
      else if (q < 0.395 && this.player.guns.length > 1) this.spawnPickup('ammo', x, y + 6);
      else if (q < 0.405) this.spawnPickup('emp', x, y + 6);
    } else if (p.kind === 'crack') {
      this.fx.chips(x, y, 0x9aa4b8, 10);
      this.fx.puff(x, y, 0x8a8f9c, 4);
      sfx('crate');
      if (--this.cracks <= 0) {
        this.fx.shake(160, 0.006);
        sfx('open');
        this.toast('A hidden room!', '#8cf08a');
        this.revealSecret();
      }
    } else {
      this.fx.chips(x, y, 0xd4503f, 6);
      this.time.delayedCall(70, () => {
        if (!this.over) this.barrelBoom(x, y);
      });
    }
  }
  /** The wall is down: the hidden room, its corridor and what is in it are drawn for the first time. */
  revealSecret() {
    const hid = this.hid,
      r = this.secret;
    if (!hid || !r) return;
    const W = this.W;
    let x0 = W,
      x1 = 0,
      y0 = this.H,
      y1 = 0;
    for (let i = 0; i < hid.length; i++)
      if (hid[i]) {
        x0 = Math.min(x0, i % W);
        x1 = Math.max(x1, i % W);
        y0 = Math.min(y0, Math.floor(i / W));
        y1 = Math.max(y1, Math.floor(i / W));
      }
    this.hid = null;
    this.secret = null;
    // the doorway gets a shutter like any other, so an open wall is no way out of a fight
    const from = this.level.rooms[this.crackRoom],
      door = from ? from.doors.find((d) => d.to === r.id) : null;
    if (from && door) {
      const horiz = door.dir === 'n' || door.dir === 's',
        shut = this.activeRoom === from;
      for (const t of door.tiles) {
        const spr = this.add
          .image(t.x * TILE + 8, t.y * TILE + 8, 'atlas', horiz ? 'gate_h' : 'gate_v')
          .setVisible(shut)
          .setDepth(t.y * TILE + 12);
        from.gates!.push({ spr, i: t.y * W + t.x });
        if (shut) {
          this.block[t.y * W + t.x] = 1;
          spr.setScale(1, 0.1);
          this.tweens.add({ targets: spr, scaleY: 1, duration: 200, ease: 'Back.easeOut' });
        }
      }
      if (shut) sfx('door');
    }
    for (let y = y0 - 3; y <= y1 + 3; y++) for (let x = x0 - 3; x <= x1 + 3; x++) this.repaint!(x, y);
    this.addLamps!(r);
    for (const p of r.props) if (this.rng() < this.clutter) this.addProp(p.kind, p.x, p.y);
    this.spawnChest((r.mx + 0.5) * TILE, (r.my + 0.5) * TILE + 6, this.chestRoll('treasure'), true, true);
    for (const c of this.crackAt) this.fx.puff(c.x, c.y, 0x8a8f9c, 5);
  }
  /** An EMP shakes a cracked wall down, if it goes off near one. */
  shakeCracks(x: number, y: number, radius: number) {
    if (this.cracks <= 0) return;
    for (const c of this.crackAt) {
      const p = this.props.get(Math.floor(c.y / TILE) * this.W + Math.floor(c.x / TILE));
      if (p && p.kind === 'crack' && Math.hypot(c.x - x, c.y - y) < radius) this.damageProp(p, 99);
    }
  }
  /** The laser vault: beams sweep the whole room until its chest is opened. A roll goes through them. */
  runTrap(dt: number) {
    const t = this.trap!,
      r = t.r,
      pl = this.player;
    if (t.c.opened) {
      if (!t.off) {
        t.off = true;
        sfx('open');
        this.toast('Beams off', '#ff9a3c');
        this.spark('vault', 2600);
      }
      return;
    }
    const x0 = (r.x + 0.5) * TILE,
      x1 = (r.x + r.w - 0.5) * TILE,
      y0 = (r.y + 0.5) * TILE,
      y1 = (r.y + r.h - 0.5) * TILE;
    if (pl.x < x0 - 300 || pl.x > x1 + 300 || pl.y < y0 - 220 || pl.y > y1 + 220) return; // nobody is near
    t.t += dt;
    const tri = (period: number) => Math.abs(((t.t / period) % 2) - 1); // 0 .. 1 .. 0
    const bars: [boolean, number][] = [
      [true, y0 + (y1 - y0) * tri(2.6)],
      [false, x0 + (x1 - x0) * tri(3.4)],
    ];
    if (this.floor >= 4) bars.push([true, y1 - (y1 - y0) * tri(2.6)]);
    const inRoom = pl.x > x0 && pl.x < x1 && pl.y - 7 > y0 && pl.y - 7 < y1,
      g = this.laserG;
    for (const [flat, v] of bars) {
      const a = flat ? [x0, v, x1, v] : [v, y0, v, y1];
      g.lineStyle(8, 0xff2d55, 0.28).lineBetween(a[0], a[1], a[2], a[3]);
      g.lineStyle(3, 0xff4d6d, 0.95).lineBetween(a[0], a[1], a[2], a[3]);
      g.lineStyle(1, 0xffe0e6, 0.95).lineBetween(a[0], a[1], a[2], a[3]);
      if (inRoom && pl.vulnerable() && Math.abs((flat ? pl.y - 7 : pl.x) - v) < 5) this.hurtPlayer(1, pl.x, pl.y - 7);
    }
  }
  barrelBoom(x: number, y: number) {
    this.explode(x, y, 40, 30, true, null);
    const pl = this.player;
    if (pl.items.includes('mitts')) return; // Oven Mitts
    if (pl.vulnerable() && Math.hypot(pl.x - x, pl.y - 6 - y) < 30) this.hurtPlayer(1, x, y);
  }

  hurtPlayer(n: number, sx: number, sy: number) {
    const pl = this.player;
    // in the test room with damage off a hit costs nothing, but the items that react to one still go off
    const free = this.creative && !!this.god;
    if (!pl.vulnerable() || this.over || (this.god && !free)) return;
    if (this.play) {
      // in a game room a hit costs a strike or nothing at all, never health
      if (this.play.kind === 'press') strike(this, this.play);
      return;
    }
    if (this.lidLeft > 0 && pl.items.includes('lid')) {
      // Pot Lid: the first hit in a room just rings off it
      this.lidLeft--;
      pl.invT = 0.9;
      sfx('catch');
      this.fx.text(pl.x, pl.y - 22, 'CLANG!', '#b9c5d9');
      this.fx.icon(pl.x, pl.y - 34, 'it_lid', 2);
      this.fx.ring(pl.x, pl.y - 7, 2, 0xb9c5d9, 240);
      this.bullets.clearEnemy(pl.x, pl.y - 7, 30);
      if (pl.combos.has('porcupine')) this.spikes(pl.x, pl.y - 7);
      return;
    }
    if (pl.items.includes('shell') && pl.shellCd <= 0) {
      // Turtle Shell: did it come from behind? Behind is the side you are not aiming at. (A fall comes from no side.)
      const off = Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(sy - (pl.y - 7), sx - pl.x) - pl.aim));
      if (off > 1.75 && Math.hypot(sx - pl.x, sy - (pl.y - 7)) > 7.5) {
        pl.shellCd = 6;
        pl.invT = 0.6;
        sfx('catch');
        this.fx.text(pl.x, pl.y - 22, 'BLOCKED', '#5cc4aa', 9);
        this.fx.sparks(sx, sy, 0x5cc4aa, 8);
        if (pl.combos.has('snapping')) this.spikes(pl.x, pl.y - 7);
        return;
      }
    }
    if (free) pl.invT = 1.15;
    else {
      pl.damage(pl.items.includes('glass') ? n * 2 : n); // Glass Barrel
      dareHit(this);
    }
    if (pl.items.includes('thorns')) {
      this.spikes(pl.x, pl.y - 7);
      this.fx.icon(pl.x - 14, pl.y - 34, 'it_thorns', 2);
    }
    if (pl.items.includes('bees')) this.bees(pl.x, pl.y - 7);
    for (const o of this.enemies) if (!o.dead && !o.def.boss && o.type !== 'pylon') o.hopT = 0.35; // they got you: a little victory hop
    if (this.boss) this.bossHurt = true;
    if (pl.hp <= 0 && pl.items.includes('battery') && !this.batteryUsed) {
      this.batteryUsed = true;
      pl.hp = pl.combos.has('jump') ? pl.maxHp : 2;
      pl.invT = 2;
      this.empBlast(pl.x, pl.y - 6);
      this.banner('SPARE BATTERY', 'Back on your feet. It will recharge next level.', '#7ef4ff', 'it_battery');
    }
    if (pl.hp > 0 && pl.items.includes('panic')) {
      this.empBlast(pl.x, pl.y - 6);
      this.fx.icon(pl.x + 14, pl.y - 34, 'it_panic', 2);
    }
    if (free) {
      this.fx.text(pl.x, pl.y - 20, 'HIT', '#ff7a8a', 9, 10, 500);
      return;
    }
    sfx('hurt');
    if (pl.hp > 0 && pl.hp <= 2 && pl.maxHp >= 6) this.spark('low', 900);
    this.fx.shake(220, 0.012);
    this.hitstop = 45;
    this.fx.sparks(pl.x, pl.y - 7, 0xff4d8d, 10);
    this.fx.ring(pl.x, pl.y - 7, 2.2, 0xff4d8d, 260);
    this.bullets.clearEnemy(pl.x, pl.y - 7, 44);
    const u = this.ui;
    if (u) u.hurtFlash();
    if (pl.hp <= 0) this.gameOver();
  }

  // Spike Plating: a ring of spikes from the player
  spikes(x: number, y: number) {
    const a0 = Math.random() * TAU;
    for (let i = 0; i < 12; i++)
      this.bullets.fire({
        x,
        y,
        angle: a0 + (i * TAU) / 12,
        speed: 240,
        kind: 'shard',
        friendly: true,
        dmg: 12 * this.player.dmgMul,
        life: 0.8,
        pierce: 1,
      });
    this.fx.ring(x, y, 2.4, 0xb9c5d9, 240);
  }
  // Lightning Rod: a perfect reload zaps the nearest enemies, one after another
  rodZap(n: number) {
    const pl = this.player;
    let tgt: Enemy | null = null,
      best = 200 * 200;
    for (const o of this.enemies) {
      if (o.dead || !o.live) continue;
      const d = (o.x - pl.x) ** 2 + (o.y - pl.y) ** 2;
      if (d < best) {
        best = d;
        tgt = o;
      }
    }
    if (!tgt) return;
    this.fx.lightning(pl.x, pl.y - 7, tgt.x, tgt.y - tgt.oy);
    sfx('zap');
    const seen = [tgt];
    this.hitEnemy(tgt, 16 * pl.dmgMul, null, true);
    if (n > 1) this.chainFrom(tgt, n - 1, 14 * pl.dmgMul, seen);
  }
  // Air Strike gadget: five bombs on one spot, one after another
  airStrike(x: number, y: number) {
    const pl = this.player;
    // bombs cannot land inside a wall: aim past one and they fall just in front of it
    const d = Math.hypot(x - pl.x, y - (pl.y - 6)),
      n = Math.ceil(d / 6);
    for (let i = 1; i <= n; i++) {
      const px = pl.x + ((x - pl.x) * i) / n,
        py = pl.y - 6 + ((y - (pl.y - 6)) * i) / n;
      if (this.solidAt(px, py) === 1) {
        x = pl.x + ((x - pl.x) * Math.max(0, i - 2)) / n;
        y = pl.y - 6 + ((y - (pl.y - 6)) * Math.max(0, i - 2)) / n;
        break;
      }
    }
    this.fx.ring(x, y, 4, 0xff9a3c, 500, 3.6);
    const bombs = pl.combos.has('signal') ? 9 : 5;
    for (let i = 0; i < bombs; i++)
      this.time.delayedCall(60 + i * (bombs > 5 ? 100 : 150), () => {
        if (this.over) return;
        const a = Math.random() * TAU,
          d = i ? 8 + Math.random() * 22 : 0,
          bx = x + Math.cos(a) * d,
          by = y + Math.sin(a) * d * 0.8;
        // you see each bomb come down
        this.fx.drop(
          'b_bomb',
          bx,
          by,
          () => {
            this.explode(bx, by, 30, 26 * pl.dmgMul, true, null);
            this.fx.shake(120, 0.006);
          },
          2,
          undefined,
          260,
        );
      });
  }
  // Big Red Button gadget: every enemy in the room goes off like a small bomb
  bigRed() {
    const pl = this.player,
      big = pl.combos.has('meltdown');
    // alarm: red waves roll out from you, a target closes in on every enemy, then they all go off
    sfx('charge');
    this.fx.shake(500, 0.014);
    for (let k = 0; k < 3; k++) this.time.delayedCall(k * 120, () => this.fx.ring(pl.x, pl.y - 7, 16, 0xff3040, 560));
    let i = 0;
    for (const e of this.enemies.slice()) {
      if (e.dead || !e.live) continue;
      const wait = 340 + 55 * i++;
      this.fx.ring(e.x, e.y - e.oy, 0.5, 0xff3040, wait, 3.4);
      this.fx.text(e.x, e.y - e.oy - e.r - 6, '!', '#ff5a6a', 12, 4, wait);
      this.time.delayedCall(wait, () => {
        if (this.over || e.dead) return;
        this.fx.glow(e.x, e.y - e.oy, 0xff3040, 2.4, 260, 0.9);
        this.explode(e.x, e.y - e.oy, big ? 40 : 30, (big ? 48 : 24) * pl.dmgMul, true, null);
        this.fx.shake(120, 0.008);
      });
    }
  }
  // Whoopee Cushion: the end of a roll shoves everything near you away
  whoopee(x: number, y: number) {
    const pl = this.player;
    let any = false;
    for (const e of this.enemies) {
      if (e.dead || !e.live) continue;
      const dx = e.x - x,
        dy = e.y - y,
        d = Math.hypot(dx, dy) || 1;
      if (d > 50 + e.r) continue;
      any = true;
      if (!e.def.boss && e.type !== 'pylon') {
        e.kx += (dx / d) * 190;
        e.ky += (dy / d) * 190;
      }
      if (pl.combos.has('spicy')) e.burnT = Math.max(e.burnT, 3);
      this.hitEnemy(e, 4 * pl.dmgMul, null, true);
    }
    if (!any) return;
    this.fx.puff(x, y, 0xb8e08a, 8);
    this.fx.ring(x, y, 3.4, 0xb8e08a, 260);
    this.fx.text(x, y - 18, 'PFFT', '#b8e08a', 10);
    sfx('squish');
  }
  // Jar of Bees: they come out angry and find their own targets
  bees(x: number, y: number) {
    const pl = this.player,
      n = pl.combos.has('queen') ? 10 : 5;
    this.fx.icon(x, y - 30, 'it_bees', 2);
    for (let i = 0; i < n; i++)
      this.bullets.fire({
        x,
        y,
        angle: (i / n) * TAU + Math.random() * 0.4,
        speed: 170 + Math.random() * 40,
        kind: 'bee',
        friendly: true,
        dmg: 6 * pl.dmgMul,
        life: 2.4,
        homing: 4,
      });
  }
  // Shop Vac: eats enemy shots in a cone in front of you, spits them back, and drags enemies in
  vacuum(x: number, y: number, a: number, reach: number, dmg: number) {
    const pl = this.player,
      half = 0.55,
      inCone = (px: number, py: number, extra: number) => {
        const d = Math.hypot(px - x, py - y);
        return d < reach + extra && (d < 14 || Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(py - y, px - x) - a)) < half);
      };
    let ate = 0;
    for (const b of this.bullets.list.slice()) {
      if (!b.active || b.friendly || !inCone(b.x, b.y, 8)) continue;
      this.fx.sparks(b.x, b.y, 0x7ef4ff, 2);
      this.bullets.kill(b);
      if (ate++ >= 3) continue;
      const nb = this.bullets.fire({
        x: x + Math.cos(a) * 10,
        y: y + Math.sin(a) * 10,
        angle: a + (Math.random() - 0.5) * 0.25,
        speed: 320,
        kind: 'e',
        friendly: true,
        dmg: 8 * pl.dmgMul,
        life: 1.2,
        tint: 0x7ef4ff,
      });
      if (nb) nb.spr.setTint(0x7ef4ff);
    }
    for (const e of this.enemies) {
      if (e.dead || !e.live || !inCone(e.x, e.y - e.oy, e.r)) continue;
      this.upgradeHit(e, dmg * 5, 0.2);
      this.hitEnemy(e, dmg, null, true);
      if (e.def.boss || e.type === 'pylon' || e.type === 'sprinkler') continue;
      const d = Math.hypot(e.x - x, e.y - e.oy - y) || 1;
      if (d > 26) {
        e.kx -= ((e.x - x) / d) * 30;
        e.ky -= ((e.y - e.oy - y) / d) * 30;
      }
    }
    // the air rushing in
    for (let i = 0; i < 2; i++) {
      const r = reach * (0.45 + Math.random() * 0.55),
        aa = a + (Math.random() - 0.5) * half * 1.8;
      this.fx.sparks(x + Math.cos(aa) * r, y + Math.sin(aa) * r, 0xd8f0d0, 1, aa + Math.PI, 14);
    }
  }
  // Anvil Remote: something heavy falls where you pointed
  dropAnvil(x: number, y: number, dmg: number, piano: boolean, size = 1) {
    const pl = this.player;
    // it cannot land inside a wall: aim past one and it falls just in front of it
    const d = Math.hypot(x - pl.x, y - (pl.y - 6)),
      n = Math.max(1, Math.ceil(d / 6));
    for (let i = 1; i <= n; i++) {
      const px = pl.x + ((x - pl.x) * i) / n,
        py = pl.y - 6 + ((y - (pl.y - 6)) * i) / n;
      if (this.solidAt(px, py) === 1) {
        x = pl.x + ((x - pl.x) * Math.max(0, i - 2)) / n;
        y = pl.y - 6 + ((y - (pl.y - 6)) * Math.max(0, i - 2)) / n;
        break;
      }
    }
    // close enough to an enemy counts as on it
    let best = 30;
    for (const e of this.enemies) {
      if (e.dead || !e.live) continue;
      const dd = Math.hypot(e.x - x, e.y - e.oy - y);
      if (dd < best) {
        best = dd;
        x = e.x;
        y = e.y - e.oy;
      }
    }
    sfx('whistle');
    const tx = x,
      ty = y;
    this.fx.drop(
      'anvil',
      tx,
      ty + 4,
      () => {
        const r = (piano ? 48 : 28) * size;
        for (const e of this.enemies.slice())
          if (!e.dead && e.live && Math.hypot(e.x - tx, e.y - e.oy - ty) < r + e.r) this.upgradeHit(e, dmg, 1, tx, ty);
        this.explode(tx, ty, r, dmg * (piano ? 2 : 1), true, null);
        this.fx.text(tx, ty - 16, piano ? 'PIANO!' : 'CLANG!', piano ? '#ffd76a' : '#b9c5d9', 12, 16, 700);
        this.fx.shake(piano ? 320 : 180, piano ? 0.016 : 0.01);
        this.fx.dustAt(tx, ty + 4, 8);
        sfx('catch');
        for (const e of this.enemies)
          if (!e.dead && e.live && !e.def.boss && Math.hypot(e.x - tx, e.y - e.oy - ty) < r + e.r)
            e.stun = Math.max(e.stun, 0.8);
      },
      (piano ? 2.6 : 1.5) * size,
      piano ? 0x4a3a2a : undefined,
      340,
    );
  }
  // Banana Launcher: a peel waits on the floor for the next enemy to walk over it
  dropPeel(x: number, y: number) {
    if (this.solidAt(x, y) === 1) return;
    if (this.peels.length >= 10) this.peels.shift()!.spr.destroy();
    this.peels.push({ x, y, t: 9, spr: this.add.image(x, y, 'atlas', 'peel').setDepth(D.DECAL + 2) });
  }
  updatePeels(dt: number) {
    for (let i = this.peels.length - 1; i >= 0; i--) {
      const p = this.peels[i];
      p.t -= dt;
      let gone = p.t <= 0;
      if (p.t < 1.5) p.spr.setAlpha(Math.floor(p.t * 10) % 2 ? 0.4 : 1);
      if (!gone)
        for (const e of this.enemies) {
          if (e.dead || !e.live || e.def.fly || e.def.boss || e.type === 'pylon' || e.type === 'sprinkler') continue;
          if (Math.hypot(e.x - p.x, e.y - p.y) > e.r + 5) continue;
          this.slipEnemy(e);
          gone = true;
          break;
        }
      if (gone) {
        p.spr.destroy();
        this.peels.splice(i, 1);
      }
    }
  }
  slipEnemy(e: Enemy) {
    if (e.def.boss || e.type === 'pylon' || e.stun > 0.3) return;
    const slap = this.player.combos.has('slapstick'),
      a = Math.random() * TAU;
    e.stun = slap ? 2.2 : 1.2;
    e.kx += Math.cos(a) * 170;
    e.ky += Math.sin(a) * 170;
    this.cancelAttack(e);
    this.fx.text(e.x, e.y - e.oy - e.r - 6, 'SLIP!', '#ffd76a', 10);
    this.fx.dustAt(e.x, e.y, 4);
    sfx('squish');
    if (slap) this.hitEnemy(e, 20 * this.player.dmgMul, null, true);
  }

  empBlast(x: number, y: number) {
    sfx('emp');
    this.fx.ring(x, y, 14, 0x7ef4ff, 420);
    this.fx.ring(x, y, 8, 0xffffff, 300);
    this.fx.glow(x, y, 0x7ef4ff, 5, 300, 0.6);
    this.fx.shake(200, 0.008);
    this.bullets.clearEnemy(x, y, 400);
    this.jamT = 2.5; // no enemy can fire for a moment, so the screen stays clear
    this.shakeCracks(x, y, 170);
    for (const e of this.enemies.slice()) {
      if (e.dead || !e.live) continue;
      const dx = e.x - x,
        dy = e.y - y,
        d = Math.hypot(dx, dy) || 1;
      if (d > 220) continue;
      if (!e.def.boss) {
        e.stun = Math.max(e.stun, 1.2);
        e.kx += (dx / d) * 160;
        e.ky += (dy / d) * 160;
        this.cancelAttack(e);
      }
      this.fx.sparks(e.x, e.y - e.oy, 0x7ef4ff, 5);
      this.hitEnemy(e, (e.def.boss ? 30 : 16) * this.player.dmgMul, null, true);
    }
  }

  gameOver() {
    if (this.over) return;
    this.over = true;
    setIntensity(0);
    const pl = this.player;
    this.fx.boom(pl.x, pl.y - 7, 46, 0x7ef4ff);
    this.fx.chips(pl.x, pl.y - 7, 0xf4ead2, 16);
    sfx('die');
    pl.die();
    this.saveBest();
    clearRun();
    this.time.delayedCall(1100, () => {
      const u = this.ui;
      if (u) u.showGameOver(false);
    });
  }
  saveBest() {
    try {
      const b = +(localStorage.getItem('scrapvault.best') || 0);
      if (this.floor > b && !this.creative) localStorage.setItem('scrapvault.best', String(this.floor));
    } catch (e) {
      /* storage may be off */
    }
  }
  restartRun() {
    clearRun();
    this.scene.restart({ floor: 1, carry: null, creative: this.creative });
  }
  // ---- the test room
  /** What the pick list can do. The book screen draws it. */
  testTools(leave: () => void): BookTools {
    const pl = this.player;
    return {
      holds: (kind, id) => (kind === 'combos' ? pl.combos.has(id) : kind !== 'enemies' && pl.has(id)),
      pick: (kind, id) => {
        if (kind === 'enemies') {
          const p = this.randomSpot(this.curRoom || this.level.rooms[0]);
          this.telegraphSpawn(id, p.x, p.y, 500);
          sfx('spawn');
          return;
        }
        const parts = kind === 'combos' ? COMBOS[id].req : [id];
        for (const part of parts) {
          if (!pl.has(part)) this.testGive(part);
          else if (kind !== 'combos') {
            const i = pl.guns.findIndex((g) => g.id === part);
            if (i < 0) pl.removeItem(part);
            else if (pl.guns.length > 1) pl.removeGun(i);
            else {
              sfx('deny'); // you always keep one gun
              return;
            }
          }
        }
        sfx('get');
      },
      buttons: [
        { label: () => (this.god ? 'Damage: off' : 'Damage: on'), fn: () => (this.god = !this.god) },
        {
          label: () => 'Clear enemies',
          fn: () => {
            this.suppressDrops = true;
            for (const e of this.enemies.slice()) if (!e.dead && !e.def.boss) this.killEnemy(e);
            this.suppressDrops = false;
            for (const e of this.enemies.slice()) if (!e.dead) this.killEnemy(e);
            this.bullets.clearEnemy(pl.x, pl.y, 99999);
          },
        },
        {
          label: () => 'Empty bag',
          fn: () => {
            for (const id of pl.items.slice()) pl.removeItem(id);
            pl.bench = [];
            for (let i = 0; i < 2; i++) if (pl.gadget) pl.removeItem(pl.gadget);
            while (pl.guns.length > 1) pl.removeGun(pl.guns.length - 1);
          },
        },
        { label: () => 'Leave', fn: leave },
      ],
    };
  }
  testGive(id: string) {
    const pl = this.player;
    if (GUNS[id]) {
      pl.addGun(id);
      return;
    }
    // two gadgets fit in the bag. Here a third one waits its turn, so picking it switches nothing off.
    if (ITEMS[id].use && pl.gadget && pl.gadget2) {
      pl.bench.push({ id, cd: 0, max: ITEMS[id].cd! });
      pl.checkCombos();
      return;
    }
    pl.addItem(id);
  }
  /** Everything the run carries right now, as it would be handed to the next level. */
  runCarry(): Carry {
    const carry: Carry = this.player.save();
    carry.bossOrder = this.bossOrder;
    carry.shopSeen = this.shopSeen;
    carry.met = this.visitorNow ? this.met.concat(this.visitorNow) : this.met;
    carry.said = this.said;
    carry.games = this.gameNow ? this.games.concat(this.gameNow) : this.games;
    return carry;
  }
  /** Keeps the run in the browser, so a refresh comes back to this level with what you hold. */
  keepRun() {
    // (not in the middle of a game: the free ammo of the Target Range must not end up in the save)
    if (this.over || this.leaving || this.player.hp <= 0 || this.play) return;
    // a refresh builds this level again, so whoever is here now does not count as met yet
    saveRun(this.floor, { ...this.runCarry(), met: this.met, games: this.games });
  }
  // you beat the Warden and climbed out: the run ends here, with the summary screen
  winRun(throne = false) {
    if (this.over || this.leaving) return;
    this.over = true;
    setIntensity(0);
    sfx('ascend');
    this.saveBest();
    clearRun();
    this.player.lockT = 99;
    this.player.invT = 99;
    this.cameras.main.flash(500, 255, 240, 220);
    this.time.delayedCall(700, () => {
      const u = this.ui;
      if (u) u.showEscape(throne);
    });
  }

  // ------------------------------------------------------------------ pickups
  spawnPickup(type: string, x: number, y: number, val = 1) {
    if (this.pitAt(x, y)) {
      const s = this.freeSpotNear(x, y);
      x = s.x;
      y = s.y - 4;
    } // nothing drops down a hole
    const frame =
      type === 'scrap'
        ? Math.random() < 0.5
          ? 'scrap0'
          : 'scrap1'
        : type === 'heart'
          ? 'h_full'
          : type === 'half'
            ? 'h_half'
            : type;
    const a = Math.random() * TAU,
      sp = 40 + Math.random() * 90;
    const p = {
      type,
      val,
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      t: Math.random() * 6,
      age: 0,
      z: 0,
      vz: 90 + Math.random() * 60,
    } as Pickup;
    if (type === 'scrap') {
      // scrap is small change: tiny, dim, no shadow, so it never pulls the eye
      p.spr = this.add
        .image(x, y, 'atlas', frame)
        .setDepth(D.DECAL + 2)
        .setAlpha(0.8);
    } else {
      // hearts, keys, ammo and EMPs matter: they glow and bob
      p.shadow = this.add.image(x, y, 'atlas', 'shadow').setDepth(D.SHADOW).setScale(0.7);
      p.glow = this.add
        .image(x, y, 'glow')
        .setBlendMode('ADD')
        .setDepth(D.BGLOW)
        .setTint(PICK_GLOW[type] || 0xffffff)
        .setScale(0.55)
        .setAlpha(0.5);
      p.spr = this.add.image(x, y, 'atlas', frame).setDepth(y);
    }
    this.pickups.push(p);
    return p;
  }
  updatePickups(dt: number) {
    const pl = this.player,
      calm = !this.activeRoom;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.age += dt;
      p.t += dt;
      // little hop when it spawns
      if (p.z > 0 || p.vz > 0) {
        p.z += p.vz * dt;
        p.vz -= 520 * dt;
        if (p.z <= 0) {
          p.z = 0;
          p.vz = p.vz < -60 ? -p.vz * 0.4 : 0;
        }
      }
      const dx = pl.x - p.x,
        dy = pl.y - 5 - p.y,
        d = Math.hypot(dx, dy) || 1;
      const scrap = p.type === 'scrap';
      const wants = scrap || (p.type === 'heart' || p.type === 'half' ? pl.hp < pl.maxHp : true);
      // once the fight is over, loose scrap flies to you by itself
      if ((scrap ? calm || pl.magpie : pl.magpie && wants) && !pl.dead && p.age > 0.45 && d < 420) {
        p.fly = Math.min(520, (p.fly || 60) + 900 * dt);
        p.x += (dx / d) * Math.min(d, p.fly * dt);
        p.y += (dy / d) * Math.min(d, p.fly * dt);
        p.spr.setPosition(Math.round(p.x), Math.round(p.y - 2));
        if (d < 11 && this.collect(p)) {
          p.spr.destroy();
          this.pickups[i] = this.pickups[this.pickups.length - 1];
          this.pickups.pop();
        }
        continue;
      }
      if (!pl.dead && p.age > 0.35 && wants && d < (p.type === 'scrap' ? pl.magnet : 26)) {
        const pull = 380 * (1 - d / (pl.magnet + 30)) + 90;
        p.vx += (dx / d) * pull * dt * 6;
        p.vy += (dy / d) * pull * dt * 6;
      }
      const damp = Math.pow(0.02, dt);
      p.vx *= damp;
      p.vy *= damp;
      const nx = p.x + p.vx * dt,
        ny = p.y + p.vy * dt;
      if (!this.solidAt(nx, p.y)) p.x = nx;
      else p.vx = -p.vx * 0.5;
      if (!this.solidAt(p.x, ny)) p.y = ny;
      else p.vy = -p.vy * 0.5;
      if (scrap) p.spr.setPosition(Math.round(p.x), Math.round(p.y - 2 - p.z));
      else {
        const bob = Math.round(Math.sin(p.t * 3.2) * 2);
        p.spr.setPosition(Math.round(p.x), Math.round(p.y - 8 - p.z) + bob);
        p.spr.setDepth(p.y);
        p.shadow!.setPosition(p.x, p.y + 1);
        p.glow!.setPosition(p.x, p.y - 7 - p.z).setAlpha(0.42 + Math.sin(p.t * 3.2) * 0.12);
      }
      if (!pl.dead && p.age > 0.3 && d < 11 && wants && this.collect(p)) {
        p.spr.destroy();
        if (p.shadow) {
          p.shadow.destroy();
          p.glow!.destroy();
        }
        this.pickups[i] = this.pickups[this.pickups.length - 1];
        this.pickups.pop();
      }
    }
  }
  collect(p: Pickup) {
    const pl = this.player;
    switch (p.type) {
      case 'scrap':
        pl.scrap += p.val + (pl.combos.has('savings') ? 1 : 0);
        sfx('scrap');
        if (pl.scrap >= 150) this.spark('rich', 600);
        return true;
      case 'half':
        if (pl.hp >= pl.maxHp) return false;
        pl.hp = Math.min(pl.maxHp, pl.hp + 1);
        sfx('heart');
        this.fx.text(pl.x, pl.y - 20, '+half heart', '#f39678');
        break;
      case 'heart':
        if (pl.hp >= pl.maxHp) return false;
        pl.hp = Math.min(pl.maxHp, pl.hp + 2);
        sfx('heart');
        this.fx.text(pl.x, pl.y - 20, '+1 heart', '#f39678');
        break;
      case 'key':
        pl.keys++;
        sfx('key');
        this.fx.text(pl.x, pl.y - 20, '+1 key', '#ffd866');
        break;
      case 'ammo':
        if (!pl.giveAmmo(false)) return false;
        sfx('ammo');
        this.fx.text(pl.x, pl.y - 20, 'Ammo refilled', '#cfe08a');
        break;
      case 'emp':
        pl.emps++;
        sfx('key');
        this.fx.text(pl.x, pl.y - 20, '+1 EMP', '#7ef4ff');
        break;
    }
    this.fx.sparks(p.x, p.y - 4, 0xffe08a, 3);
    return true;
  }

  // ------------------------------------------------------------------ rooms
  updateRooms() {
    const pl = this.player,
      tx = Math.floor(pl.x / TILE),
      ty = Math.floor((pl.y - 4) / TILE);
    const rid = tx >= 0 && ty >= 0 && tx < this.W && ty < this.H ? this.roomIdx[ty * this.W + tx] : -1;
    const r = rid >= 0 ? this.level.rooms[rid] : null;
    if (r && r !== this.curRoom) {
      this.curRoom = r;
      r.seen = true;
      r.visited = true;
      // one door away from the boss: say so, and put the boss room on the map, so there is time to get ready
      const next = r.links.map((id) => this.level.rooms[id]).find((o) => o.type === 'boss' && o.state === 'fresh');
      if (next && !next.known) {
        next.known = true;
        next.seen = true;
        const low = this.player.hp < this.player.maxHp;
        this.banner(
          'BOSS NEXT DOOR',
          'It is the door with the skull.  ' +
            (low ? 'Heal up and spend your scrap first.' : 'Spend your scrap first.'),
          '#ff7aa8',
          'sym_skull',
        );
      }
      if (r.type === 'shop' && !r.greeted) {
        r.greeted = true;
        this.keeperSay('"Scrap in, goods out. No refunds."');
      }
      if (r.type === 'treasure' && !r.greeted) {
        r.greeted = true;
        this.toast(
          this.player.keys > 0 ? 'CHEST ROOM' : 'CHEST ROOM  ·  You need a key. The shop sells them.',
          '#74b8ff',
        );
      }
      if (r.type === 'game' && !r.greeted) {
        r.greeted = true;
        const g = GAMES[r.game!];
        this.toast(g.name.toUpperCase() + '  ·  ' + g.hint, g.color);
      }
      if (r.type === 'secret' && !r.greeted) {
        r.greeted = true;
        this.toast('HIDDEN ROOM', '#8cf08a');
        this.spark('hidden', 2200);
      }
      if (r.type === 'trap' && !r.greeted) {
        r.greeted = true;
        this.toast('LASER VAULT  ·  Roll through the beams.  Opening the chest switches them off', '#ff9a3c');
      }
      // a bricked-up room stays off the map until the wall is down
      for (const id of r.links) {
        const o = this.level.rooms[id];
        if (o.type !== 'secret' || this.cracks <= 0) o.seen = true;
      }
    }
    if (r && r.state === 'fresh') {
      const m = 22;
      if (
        pl.x > r.x * TILE + m &&
        pl.x < (r.x + r.w) * TILE - m &&
        pl.y - 4 > r.y * TILE + m &&
        pl.y - 4 < (r.y + r.h) * TILE - m
      )
        this.startEncounter(r);
    }
    const a = this.activeRoom;
    if (a && this.pending === 0 && !this.over && !this.play) {
      let alive = false;
      for (const e of this.enemies)
        if (!e.dead) {
          alive = true;
          break;
        }
      if (!alive) {
        if (this.waves.length) this.spawnWave(a, this.waves.shift()!);
        else this.clearRoom(a);
      }
    }
  }

  startEncounter(r: Room) {
    r.state = 'active';
    this.activeRoom = r;
    this.lidLeft = this.player.combos.has('thick') ? 2 : 1;
    dareStart(this);
    const pl0 = this.player;
    if (pl0.mood >= 0) {
      // Mood Ring: a new mood for this fight
      pl0.mood = (pl0.mood + 1 + Math.floor(Math.random() * 2)) % 3;
      this.fx.icon(pl0.x, pl0.y - 38, 'it_moodring', 2);
      this.fx.text(
        pl0.x,
        pl0.y - 24,
        ['MOOD: FIRE', 'MOOD: ICE', 'MOOD: LIGHTNING'][pl0.mood],
        ['#ff9a3c', '#9fdcff', '#b9a4ff'][pl0.mood],
        10,
        14,
        1100,
      );
    }
    this.closeGates(r);
    this.computeFlow(r);
    if (r.type === 'boss') {
      for (const sign of this.bossSigns) sign.destroy();
      this.bossSigns = [];
      setIntensity(2);
      const e = spawnEnemy(this, bossFor(this.floor, this.bossOrder), (r.mx + 0.5) * TILE, (r.my + 0.5) * TILE - 8);
      this.boss = e;
      this.bossHurt = false;
      sfx('boss');
      this.fx.shake(500, 0.008);
      // The boss is standing in the room when you walk in. A beat later its intro card comes up; until the card
      // is gone it does not move and cannot be hurt.
      const f = this.floor;
      e.hold = 3.6;
      e.live = false;
      const ui = this.ui;
      if (ui)
        this.time.delayedCall(550, () =>
          ui.bossCard(
            e.def.name,
            e.def.title!,
            f < STORY.goal
              ? 'GUARD ' + f + ' OF ' + (STORY.goal - 1)
              : f === STORY.goal
                ? 'THE LAST DOOR'
                : 'BELOW THE PIT',
            e.def.frames[0],
            ENEMY_TINT[e.type] || 0xff7aa8,
          ),
        );
      this.waves = [];
      return;
    }
    setIntensity(1);
    const f = this.floor;
    let budget = Math.round(
      (4 + f * 3 + Math.min(r.depth, 4) + (r.type === 'bonus' ? 5 : 0)) * (this.is('overtime') ? 1.3 : 1),
    );
    let types = ['scuttler', 'drone', 'popper', 'spitter'];
    if (r.depth >= 2 || f >= 2) types.push('boiler');
    if (r.depth >= 3 || f >= 2) types.push('ram');
    if (r.depth >= 3 || f >= 2) types.push('lancer');
    if (r.depth >= 4 || f >= 2) types.push('sprinkler');
    if (r.depth >= 2 || f >= 2) types.push('blob');
    if (r.depth >= 3 || f >= 2) types.push('miner');
    if (f >= 2) types.push('guard');
    if (f >= 3 || (f >= 2 && r.depth >= 3)) types.push('flick');
    if (r.depth >= 3 || f >= 2) types.push('buzz');
    if (f >= 2) types.push('snatch');
    if (f >= 3 || (f >= 2 && r.depth >= 3)) types.push('mend');
    if (f >= 3) types.push('mortar', 'burst', 'orbit'); // each is on one level's roster only
    // Each level has its own roster, so no two levels fight the same mix.
    const local = types.filter((t) => this.roster.includes(t));
    if (local.length >= 2) types = local;
    // Each room has its own small cast (2 or 3 kinds) instead of a bit of everything, so rooms feel different.
    for (let i = types.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [types[i], types[j]] = [types[j], types[i]];
    }
    const cast = types.slice(0, Math.random() < 0.45 ? 2 : 3);
    if (!cast.some((t) => ENEMIES[t].cost <= 2)) cast.push(Math.random() < 0.5 ? 'scuttler' : 'drone');
    const list = [];
    for (let guard = 0; budget > 0 && guard < 80; guard++) {
      const t = cast[Math.floor(Math.random() * cast.length)],
        c = ENEMIES[t].cost;
      if (c <= budget) {
        list.push(t);
        budget -= c;
      }
    }
    const nw = r.type === 'bonus' ? 3 : list.length > 4 ? 2 : 1,
      per = Math.ceil(list.length / nw);
    this.waves = [];
    for (let i = 0; i < list.length; i += per) this.waves.push(list.slice(i, i + per));
    if (r.type === 'bonus') this.toast('Ambush! Survive for a chest.', '#ff7aa8');
    this.spawnWave(r, this.waves.shift()!);
    // from level 2 on, the deepest fight of a level has a champion: one of the room's own kind, much bigger
    if (f >= 2 && r.type === 'combat' && r.id === this.champRoom()) {
      const t = cast.slice().sort((a, b) => ENEMIES[b].cost - ENEMIES[a].cost)[0],
        p = this.randomSpot(r, 60);
      this.telegraphSpawn(t, p.x, p.y, 1100, true, true);
      this.toast('A champion guards this room: Big ' + ENEMIES[t].name, '#ff7aa8');
    }
  }
  /** The room with the level's mini-boss: the fight furthest from the start. */
  champRoom(): number {
    let best = -1,
      depth = 1;
    for (const r of this.level.rooms)
      if (r.type === 'combat' && r.depth > depth) {
        depth = r.depth;
        best = r.id;
      }
    return best;
  }
  spawnWave(r: Room, list: string[]) {
    // now and then one enemy in a wave is an elite
    const el =
      (this.floor >= 2 || r.depth >= 3) &&
      Math.random() <
        Math.min(0.7, (0.14 + 0.07 * this.floor) * (this.theme.kind === 'core' || this.floor > STORY.goal ? 1.7 : 1))
        ? Math.floor(Math.random() * list.length)
        : -1;
    list.forEach((t, i) => {
      const p = this.randomSpot(r);
      this.telegraphSpawn(t, p.x, p.y, 620 + i * 90, i === el);
    });
  }
  telegraphSpawn(type: string, x: number, y: number, delay: number, elite?: boolean, champ?: boolean) {
    this.pending++;
    const ring = this.add
      .image(x, y - 4, 'atlas', 'ringfx')
      .setTint(elite ? 0xffc93c : 0xff4d8d)
      .setBlendMode('ADD')
      .setScale(elite ? 1.3 : 0.9)
      .setAlpha(0)
      .setDepth(D.FX);
    this.tweens.add({
      targets: ring,
      alpha: 1,
      scale: 0.25,
      duration: delay,
      ease: 'Cubic.easeIn',
      onComplete: () => ring.destroy(),
    });
    this.time.delayedCall(delay, () => {
      this.pending--;
      if (this.over) return;
      const e = spawnEnemy(this, type, x, y, elite);
      if (champ) makeChampion(this, e);
      this.fx.puff(x, y - 5, 0xff9abb, 4);
      this.fx.sparks(x, y - 5, 0xff4d8d, 6);
      sfx('spawn');
    });
  }
  closeGates(r: Room) {
    for (const g of r.gates!) {
      // the shutter slams shut: it drops from nothing to full height with a little bounce and a puff of dust
      this.block[g.i] = 1;
      this.tweens.killTweensOf(g.spr);
      g.spr.setVisible(true).setAlpha(1).setScale(1, 0.1);
      this.tweens.add({ targets: g.spr, scaleY: 1, duration: 200, ease: 'Back.easeOut' });
      this.fx.dustAt(g.spr.x, g.spr.y + 6, 2);
    }
    sfx('door');
    this.fx.shake(120, 0.004);
  }
  openGates(r: Room) {
    for (const g of r.gates!) {
      this.block[g.i] = 0;
      this.tweens.killTweensOf(g.spr);
      this.tweens.add({
        targets: g.spr,
        scaleY: 0.1,
        alpha: 0.3,
        duration: 240,
        ease: 'Quad.easeIn',
        onComplete: () => g.spr.setVisible(false),
      });
    }
  }
  clearRoom(r: Room) {
    r.state = 'cleared';
    this.activeRoom = null;
    this.flowRoom = null;
    this.player.stats.rooms++;
    this.player.happyT = 0.8;
    this.openGates(r);
    this.bullets.clearEnemy(this.player.x, this.player.y, 99999);
    setIntensity(0);
    sfx('clear');
    sfx('door');
    const cx = (r.mx + 0.5) * TILE,
      cy = (r.my + 0.5) * TILE + 4,
      pl = this.player;
    const spot = this.freeSpotNear(cx, cy);
    dareEnd(this, r, spot.x, spot.y);
    if (r.type === 'boss') {
      this.boss = null;
      for (let i = 0; i < 3; i++) this.spawnPickup('heart', spot.x, spot.y);
      this.spawnChest(spot.x - 52, spot.y, this.chestRoll('boss'), true);
      if (!this.bossHurt) {
        pl.maxHp += 2;
        pl.hp = Math.min(pl.maxHp, pl.hp + 2);
        this.time.delayedCall(2600, () => {
          sfx('legendary');
          this.banner('FLAWLESS', 'Not a scratch. +1 heart container.', '#9af0c8', 'h_full');
        });
        this.spark('flawless', 7000);
      }
      if (this.floor > STORY.goal) this.spawnThrone(spot.x + 60, spot.y);
      else {
        this.spawnLift(spot.x + 60, spot.y);
        // at the gate a second lift goes down, for the ones still in the yard
        if (this.floor === STORY.goal) this.spawnLift(spot.x + 124, spot.y, true);
      }
      return;
    }
    this.toast('ROOM CLEAR', '#9af0c8');
    showVisitor(this, r);
    if (pl.items.includes('tipjar')) {
      const n = Math.min(pl.combos.has('interest') ? 10 : 5, Math.floor(pl.scrap / 10));
      for (let i = 0; i < n; i++) this.spawnPickup('scrap', pl.x, pl.y - 4, 1);
      if (n) this.fx.text(pl.x, pl.y - 34, 'TIPS +' + n, '#ffd76a', 9);
    }
    if (pl.items.includes('lunch') && pl.hp < pl.maxHp) {
      pl.hp = Math.min(pl.maxHp, pl.hp + (pl.combos.has('packed') ? 2 : 1));
      sfx('heart');
      this.fx.text(pl.x, pl.y - 22, 'Lunch break', '#f39678');
      this.fx.icon(pl.x, pl.y - 36, 'it_lunch', 2);
    }
    const n = 2 + Math.floor(Math.random() * 3);
    this.spawnPickup('scrap', spot.x, spot.y, 1);
    this.spawnPickup('scrap', spot.x, spot.y, n - 1);
    this.petDig();
    const q = Math.random();
    if (q < 0.08) this.spawnPickup('key', spot.x, spot.y);
    else if (q < 0.33) {
      if (pl.hp < pl.maxHp && !pl.items.includes('dirtymoney'))
        this.spawnPickup(pl.hp <= pl.maxHp - 3 ? 'heart' : 'half', spot.x, spot.y);
    } else if (q < 0.43 && pl.guns.length > 1) this.spawnPickup('ammo', spot.x, spot.y);
    else if (q < 0.49) this.spawnPickup('emp', spot.x, spot.y);
    if (r.type === 'bonus') this.spawnChest(spot.x, spot.y - 10, this.chestRoll('bonus'), true);
  }

  // ------------------------------------------------------------------ interactables
  addInteract(o: Interact) {
    this.interacts.push(o);
    return o;
  }
  removeInteract(o: Interact) {
    const i = this.interacts.indexOf(o);
    if (i >= 0) this.interacts.splice(i, 1);
    if (this.near === o) this.near = null;
  }
  updateInteract() {
    const pl = this.player;
    let best = null,
      bd = 1e9;
    if (!pl.dead && !this.activeRoom) {
      for (const o of this.interacts) {
        const d = Math.hypot(o.x - pl.x, o.y - (pl.y - 6));
        if (d < (o.r || 26) && d < bd) {
          bd = d;
          best = o;
        }
      }
    }
    this.near = best;
    if (best && this.inp.use) best.use();
  }

  // ---------- chests ----------
  spawnChest(x: number, y: number, rarity: RarityId, free: boolean, quiet?: boolean, kind?: string) {
    const R = RARITY[rarity];
    const c = { x, y, rarity, free, kind: kind || (Math.random() < 0.5 ? 'gun' : 'item') } as Chest;
    c.glow = this.add
      .image(x, y - 4, 'glow')
      .setBlendMode('ADD')
      .setTint(R.color)
      .setScale(1.5)
      .setAlpha(0.4)
      .setDepth(D.POOL);
    this.tweens.add({
      targets: c.glow,
      alpha: 0.22,
      scale: 1.25,
      duration: 800,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    c.shadow = this.add.image(x, y, 'atlas', 'shadow').setDepth(D.SHADOW).setScale(1.5, 1.2);
    c.spr = this.add
      .image(x, y, 'atlas', 'chest_' + rarity + '_c')
      .setOrigin(0.5, 0.94)
      .setDepth(y);
    if (!quiet) {
      c.spr.y -= 60;
      c.spr.alpha = 0;
      this.tweens.add({ targets: c.spr, y, alpha: 1, duration: 380, ease: 'Bounce.easeOut' });
      this.time.delayedCall(260, () => {
        this.fx.dustAt(x, y, 6);
        this.fx.sparks(x, y - 6, R.color, 10);
        sfx('chest');
      });
    }
    if (rarity === 'epic' || rarity === 'legendary') {
      c.sparkle = this.time.addEvent({
        delay: rarity === 'legendary' ? 220 : 420,
        loop: true,
        callback: () => this.fx.embers(x + (Math.random() - 0.5) * 14, y - 4, R.color, 1),
      });
    }
    // a small name tag, so you know what kind of prize is inside
    c.tag = ptext(
      this,
      Math.round(x),
      Math.round(y - (rarity === 'legendary' ? 25 : rarity === 'epic' ? 23 : 20)),
      R.name.toUpperCase() + (c.kind === 'gun' ? ' GUN' : ' ITEM'),
      { px: 1, color: R.css },
    )
      .setOrigin(0.5)
      .setDepth(D.OVER);
    const masterFree = () => !free && this.player.items.includes('keyring') && !this.masterUsed;
    if (!free) {
      // a padlock on the front says "this one needs a key". It is gold while you can open it, grey while you cannot.
      const lock = this.add
        .image(x, y - 6, 'atlas', 'lock')
        .setDepth(y + 0.1)
        .setAlpha(quiet ? 1 : 0);
      if (!quiet) this.tweens.add({ targets: lock, alpha: 1, delay: 380, duration: 120 });
      const tint = () => lock.setTint(this.player.keys > 0 || masterFree() ? 0xffffff : 0x7a8399);
      tint();
      c.lock = lock;
      c.lockEv = this.time.addEvent({ delay: 250, loop: true, callback: tint });
    }
    c.it = this.addInteract({
      x,
      y: y - 6,
      r: 26,
      label: () =>
        (free ? 'Open ' : 'Unlock ') +
        R.chest +
        ': ' +
        (this.player.items.includes('magnifier') ? this.lootName(this.chestLoot(c)) : c.kind) +
        (free ? '' : masterFree() ? '  (Master Key)' : '  (1 key)'),
      color: R.css,
      use: () => this.openChest(c),
    });
    // now and then a locked chest is a Snapper in disguise. It gives itself away: watch for the shudder and the teeth.
    if (!free && this.floor >= 2 && Math.random() < 0.12) {
      c.snap = true;
      c.snapT = 1.2 + Math.random() * 1.5;
      this.snaps.push(c);
    }
    return c;
  }
  closeChest(c: Chest) {
    c.opened = true;
    this.removeInteract(c.it);
    if (c.tag) c.tag.destroy();
    if (c.sparkle) c.sparkle.remove();
    if (c.lock) c.lock.destroy();
    if (c.lockEv) c.lockEv.remove();
  }
  /** A chest that was a Snapper all along jumps up. Beat it and the prize is still yours. */
  wakeSnapper(c: Chest, shot = false) {
    if (!c.opened) this.closeChest(c);
    this.tweens.killTweensOf(c.glow);
    this.tweens.killTweensOf(c.spr);
    c.glow.destroy();
    c.shadow.destroy();
    c.spr.destroy();
    const e = spawnEnemy(this, 'snapper', c.x, c.y);
    e.prize = { rarity: c.rarity, kind: c.kind };
    e.hp = e.maxHp = 60 + this.floor * 22;
    // it needs a moment to get up: time to step back, more if you were standing right at it
    e.stun = shot ? 0.5 : 1.1;
    sfx('squish');
    this.fx.shake(160, 0.008);
    this.fx.puff(c.x, c.y - 6, 0xa8703e, 8);
    this.toast(
      shot ? 'A Snapper! Beat it and the prize is yours.' : 'It was a Snapper! Step back, then beat it.',
      '#ff7aa8',
    );
  }
  /** Snappers in disguise: every few seconds one shudders and shows its teeth, and a shot wakes it from a safe way off. */
  updateSnaps(dt: number) {
    for (let i = this.snaps.length - 1; i >= 0; i--) {
      const c = this.snaps[i];
      if (c.opened) {
        this.snaps.splice(i, 1);
        continue;
      }
      if (Math.abs(c.x - this.player.x) > 300 || Math.abs(c.y - this.player.y) > 190) continue;
      c.snapT! -= dt;
      if (c.snapT! <= 0) {
        c.snapT = 2.6 + Math.random() * 2.2;
        const parts = c.lock ? [c.spr, c.lock] : [c.spr];
        this.tweens.add({ targets: parts, angle: { from: -6, to: 6 }, duration: 55, yoyo: true, repeat: 3 });
        this.time.delayedCall(450, () => parts.forEach((p) => p.active && p.setAngle(0)));
        const g = this.add.graphics().setDepth(c.y + 0.2);
        g.fillStyle(0x1a0d12, 1).fillRect(c.x - 6, c.y - 9, 12, 3);
        g.fillStyle(0xfff4e0, 1);
        for (let k = 0; k < 4; k++) g.fillRect(c.x - 6 + k * 3, c.y - 9, 2, 1).fillRect(c.x - 5 + k * 3, c.y - 7, 2, 1);
        g.fillStyle(0xff4d6d, 1)
          .fillRect(c.x - 5, c.y - 12, 2, 1)
          .fillRect(c.x + 3, c.y - 12, 2, 1);
        this.time.delayedCall(420, () => g.destroy());
        this.fx.dustAt(c.x, c.y, 2);
      }
      if (this.activeRoom) continue;
      for (const b of this.bullets.list)
        if (b.active && b.friendly && Math.abs(b.x - c.x) < 9 && Math.abs(b.y - (c.y - 6)) < 9) {
          this.bullets.impact(b, true);
          this.wakeSnapper(c, true);
          break;
        }
    }
  }
  openChest(c: Chest) {
    const pl = this.player;
    if (!c.free && pl.items.includes('keyring') && !this.masterUsed) {
      this.masterUsed = true;
      this.fx.text(c.x, c.y - 30, 'MASTER KEY', '#ffc93c', 10);
      this.fx.icon(c.x, c.y - 44, 'it_keyring', 2);
    } else if (!c.free) {
      if (pl.keys < 1) {
        this.toast('You need a key. The shop sells them.', '#ffd866');
        sfx('deny');
        return;
      }
      pl.keys--;
    }
    this.closeChest(c);
    if (c.snap) {
      this.wakeSnapper(c);
      return;
    }
    pl.stats.chests++;
    const R = RARITY[c.rarity];
    c.spr.setFrame('chest_' + c.rarity + '_o');
    sfx('chest');
    this.fx.sparks(c.x, c.y - 8, R.color, 12);
    this.fx.glow(c.x, c.y - 8, R.color, 1.4, 300);
    const loot = this.chestLoot(c);
    this.lootReel(c.x, c.y - 34, loot, c.rarity);
  }
  /** What a chest holds. It is picked once, the first time someone looks or opens it. */
  chestLoot(c: Chest): Loot {
    if (c.loot && !(c.loot.id && this.player.has(c.loot.id))) return c.loot;
    c.loot = c.starter
      ? {
          id: this.pickFresh(
            ['rivet', 'scatter', 'quacker', 'toaster', 'nailrack', 'stapler', 'bolter', 'ricochet', 'pulse'].filter(
              (id) => !this.player.has(id),
            ),
          ),
        }
      : this.rollLoot(c.rarity, c.kind);
    return c.loot;
  }
  lootName(l: Loot): string {
    return l.id ? itemName(l.id) : l.scrap + ' scrap';
  }
  // The prize is decided up front. The reel is the show.
  // Picks from a list, but skips what you were given lately (this run or the last few), so chests do not repeat.
  pickFresh(pool: string[]) {
    let recent: string[] = [];
    try {
      recent = JSON.parse(localStorage.getItem('scrapvault.recent') || '[]');
    } catch (e) {
      recent = [];
    }
    if (!Array.isArray(recent)) recent = [];
    // order the list from "not seen for longest" to "just seen", then pick from the oldest third
    const by = pool.slice().sort((a, b) => recent.indexOf(a) - recent.indexOf(b));
    const from = by.slice(0, Math.max(1, Math.ceil(by.length / 3)));
    const id = from[Math.floor(Math.random() * from.length)];
    recent = recent.filter((r) => r !== id);
    recent.push(id);
    try {
      localStorage.setItem('scrapvault.recent', JSON.stringify(recent.slice(-40)));
    } catch (e) {
      /* no storage: plain random */
    }
    return id;
  }

  rollLoot(rarity: RarityId, kind: string): Loot {
    const pl = this.player;
    const guns = Object.keys(GUNS).filter((id) => GUNS[id].rarity === rarity && !pl.has(id));
    const items = Object.keys(ITEMS).filter((id) => ITEMS[id].rarity === rarity && !pl.has(id));
    // A chest only ever gives a prize of its own rarity, and a gun chest gives a gun if there is one left.
    // If you own everything of that rarity, it pays coins instead.
    const first = kind === 'gun' ? guns : kind === 'item' ? items : guns.concat(items);
    // not what this level's shop is selling, if there is anything else
    const selling = this.shelves.map((sh) => sh.item.id);
    const unsold = (list: string[]) => {
      const rest = list.filter((id) => !selling.includes(id));
      return rest.length ? rest : list;
    };
    const pool = unsold(first.length ? first : guns.concat(items));
    if (pool.length) return { id: this.pickFresh(pool) };
    return { scrap: ({ common: 25, rare: 40, epic: 60, legendary: 90 } as ByRarity)[rarity] || 40 };
  }
  lootReel(x: number, y: number, loot: Loot, rarity: RarityId, done?: () => void) {
    const R = RARITY[rarity];
    // the reel only shows prizes of the same rarity as what you are getting
    const want = loot.id ? itemRarity(loot.id) : rarity;
    let all = Object.keys(GUNS)
      .filter((id) => id !== 'sparkplug')
      .concat(Object.keys(ITEMS))
      .filter((id) => itemRarity(id) === want);
    // a gun chest spins through guns, an item chest through items
    if (loot.id) {
      const same = all.filter((id) => !!GUNS[id] === !!GUNS[loot.id!]);
      if (same.length >= 3) all = same;
    }
    if (all.length < 3)
      all = Object.keys(GUNS)
        .filter((id) => id !== 'sparkplug')
        .concat(Object.keys(ITEMS));
    const bg = this.add.graphics().setDepth(D.OVER);
    const drawBg = (col: number) => {
      bg.clear();
      bg.fillStyle(0x0b0e16, 0.92).fillRoundedRect(x - 18, y - 13, 36, 26, 3);
      bg.lineStyle(1, col, 1).strokeRoundedRect(x - 18, y - 13, 36, 26, 3);
    };
    drawBg(R.color);
    const icon = this.add
      .image(x, y, 'atlas', 'scrap0')
      .setDepth(D.OVER + 1)
      .setScale(2);
    const steps = 16;
    let i = 0;
    const next = () => {
      i++;
      if (i < steps) {
        const id = all[Math.floor(Math.random() * all.length)];
        icon.setFrame(itemIcon(id));
        drawBg(RARITY[itemRarity(id)].color);
        icon.setScale(2.3);
        this.tweens.add({ targets: icon, scale: 2, duration: 60 });
        sfx('tick');
        this.time.delayedCall(45 + i * i * 1.25, next);
      } else {
        const finalRar = loot.id ? itemRarity(loot.id) : rarity,
          FR = RARITY[finalRar];
        icon.setFrame(loot.id ? itemIcon(loot.id) : 'scrap0');
        drawBg(FR.color);
        icon.setScale(3);
        this.tweens.add({ targets: icon, scale: 2.2, duration: 220, ease: 'Back.easeOut' });
        this.fx.ring(x, y, 2.4, FR.color, 360);
        this.fx.sparks(x, y, FR.color, 16);
        this.fx.glow(x, y, FR.color, 2, 400, 0.8);
        sfx(finalRar === 'legendary' ? 'legendary' : finalRar === 'epic' ? 'jackpot' : 'get');
        if (finalRar === 'legendary') this.fx.shake(200, 0.006);
        this.time.delayedCall(650, () => {
          const pl = this.player;
          this.tweens.add({
            targets: icon,
            x: pl.x,
            y: pl.y - 10,
            scale: 0.8,
            duration: 240,
            ease: 'Cubic.easeIn',
            onComplete: () => {
              icon.destroy();
              bg.destroy();
              this.grant(loot);
              if (done) done();
            },
          });
          this.tweens.add({ targets: bg, alpha: 0, duration: 120 });
        });
      }
    };
    this.time.delayedCall(120, next);
  }
  grant(loot: Loot) {
    const pl = this.player;
    if (loot.scrap) {
      pl.scrap += loot.scrap;
      sfx('scrap');
      this.banner('+' + loot.scrap + ' SCRAP', 'You already own everything else.', '#f5b680');
      return;
    }
    const id = loot.id!,
      R = RARITY[itemRarity(id)];
    const def = GUNS[id] || ITEMS[id];
    if (itemRarity(id) === 'legendary') this.spark('legend', 4600);
    else if ((def as ItemDef).curse) this.spark('curse', 4600);
    this.banner(
      def.name,
      R.name.toUpperCase() +
        (GUNS[id] ? ' GUN' : (def as ItemDef).use ? ' GADGET' : ' ITEM') +
        '  ·  ' +
        def.desc.replace('Gadget. ', ''),
      R.css,
      itemIcon(id),
    );
    if (GUNS[id]) pl.addGun(id);
    else pl.addItem(id);
    this.fx.sparks(pl.x, pl.y - 8, R.color, 10);
  }
  onCombo(id: string) {
    const c = COMBOS[id];
    this.time.delayedCall(1700, () => {
      sfx('combo');
      this.banner('COMBO  ·  ' + c.name, c.req.map(itemName).join('  +  ') + '  →  ' + c.desc, '#7ef4ff');
      const pl = this.player;
      this.fx.ring(pl.x, pl.y - 7, 4, 0x7ef4ff, 500);
      this.fx.sparks(pl.x, pl.y - 7, 0x7ef4ff, 20);
      // a blue arrow pops over your head, so you know a combo just switched on
      const ar = this.add.graphics().setDepth(D.OVER + 2);
      ar.fillStyle(0x0b0e16, 1).fillTriangle(0, -7, -7, 3, 7, 3).fillRect(-3, 3, 6, 6);
      ar.fillStyle(0x7ef4ff, 1).fillTriangle(0, -5, -5, 2, 5, 2).fillRect(-2, 2, 4, 5);
      let t = 0;
      const ev = this.time.addEvent({
        delay: 16,
        loop: true,
        callback: () => {
          t += 16;
          ar.setPosition(pl.x, pl.y - 30 - Math.min(6, t / 30) + Math.sin(t / 120) * 1.5);
          if (t > 1800) {
            ar.destroy();
            ev.remove();
          }
        },
      });
    });
  }

  // ---------- shop ----------
  // Shop stock: 2 guns and 1 item on the top row, supplies on the bottom row.
  rollShop(kind: string, taken: string[]) {
    const pl = this.player,
      src = kind === 'gun' ? GUNS : ITEMS;
    const q = this.rng(),
      want = q < 0.42 ? 0 : q < 0.8 ? 1 : q < 0.985 ? 2 : 3;
    // Never something you own or that is already on a shelf. Things an earlier shop showed this run come last,
    // so each shop has new goods for as long as there are any.
    for (const fresh of [true, false])
      for (const i of [want, want - 1, want + 1, want - 2, want + 2, want - 3, want + 3]) {
        if (i < 0 || i > 3) continue;
        const pool = Object.keys(src).filter(
          (id) =>
            src[id].rarity === RARITY_ORDER[i] &&
            !pl.has(id) &&
            !taken.includes(id) &&
            !(fresh && this.shopSeen.includes(id)),
        );
        if (pool.length) {
          const id = pool[Math.floor(this.rng() * pool.length)];
          taken.push(id);
          this.shopSeen.push(id);
          return id;
        }
      }
    return null;
  }
  /** What a gun or item costs and looks like on a shop shelf. */
  shopLoot(id: string): ShopItem {
    const rar = itemRarity(id),
      up = 1 + 0.1 * (this.floor - 1),
      sale = this.is('sale') ? 0.7 : 1;
    const base = ({ common: 30, rare: 48, epic: 75, legendary: 170 } as Record<string, number>)[rar];
    return {
      kind: 'loot',
      id,
      frame: itemIcon(id),
      name: itemName(id),
      price: Math.round(Math.round(base * up) * sale),
      color: RARITY[rar].css,
      tint: RARITY[rar].color,
    };
  }
  setupShop(r: Room) {
    const taken: string[] = [];
    const loot = (
      [
        this.rollShop('gun', taken),
        this.rollShop('gun', taken),
        this.rollShop('item', taken),
        this.rollShop('item', taken),
      ].filter(Boolean) as string[]
    ).map((id) => this.shopLoot(id));
    const supplies = [
      { kind: 'heart', frame: 'h_full', name: 'Heart', price: 12 },
      { kind: 'key', frame: 'key', name: 'Key', price: 15 },
      { kind: 'key', frame: 'key', name: 'Key', price: 18 },
      { kind: 'ammo', frame: 'ammo', name: 'Ammo Box', price: 12 },
      { kind: 'emp', frame: 'emp', name: 'EMP Charge', price: 14 },
    ];
    const place = (list: ShopItem[], cols: number[], ty: number) =>
      list.map((s, i) => ({ ...s, x: (r.mx + cols[i] + 0.5) * TILE, y: ty * TILE + 12 }));
    const stock = place(loot, [-6, -3, 0, 3], r.my - 2).concat(place(supplies, [-6, -3, 0, 3, 6], r.my + 2));
    if (this.is('sale')) for (const s of stock) if (s.kind !== 'loot') s.price = Math.round(s.price * 0.7);
    this.shopTags = [];
    this.shelves = [];
    for (const s of stock) {
      const { x, y } = s;
      this.add
        .image(x, y, 'atlas', 'pedestal')
        .setOrigin(0.5, 0.9)
        .setDepth(y - 2);
      const glow = this.add
        .image(x, y - 12, 'glow')
        .setBlendMode('ADD')
        .setTint(s.tint || 0xffd76a)
        .setScale(0.8)
        .setAlpha(0.35)
        .setDepth(y - 1);
      const icon = this.add.image(x, y - 16, 'atlas', s.frame).setDepth(y + 1);
      this.tweens.add({ targets: icon, y: y - 19, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      const tag = ptext(this, Math.round(x), Math.round(y + 3), String(s.price), { px: 1, color: '#ffc93c' })
        .setOrigin(0.5, 0)
        .setDepth(y + 1);
      const cost = () => {
        const p = this.player;
        // Shopping List: only the first thing you buy
        if (this.firstBuy && p.items.includes('shoplist'))
          return Math.ceil(s.price * (p.combos.has('bigspender') ? 0.25 : 0.5));
        return Math.round(s.price * (p.items.includes('coupon') ? 0.75 : 1));
      };
      const entry = { tag, cost, shown: s.price };
      this.shopTags.push(entry);
      const clear = () => {
        icon.destroy();
        tag.destroy();
        glow.setVisible(false);
        this.removeInteract(it);
        this.shopTags.splice(this.shopTags.indexOf(entry), 1);
        this.shelves = this.shelves.filter((sh) => sh.item !== s);
      };
      if (s.kind === 'loot')
        this.shelves.push({
          item: s,
          // you got this one somewhere else: put something new on the shelf (or leave it empty if nothing is left)
          swap: () => {
            const kind = GUNS[s.id!] ? 'gun' : 'item';
            const id = this.rollShop(
              kind,
              this.shelves.map((sh) => sh.item.id!),
            );
            if (!id) return clear();
            Object.assign(s, this.shopLoot(id));
            icon.setFrame(s.frame);
            glow.setTint(s.tint!);
            it.color = s.color;
            entry.shown = -1;
            this.fx.sparks(x, y - 16, s.tint!, 6);
          },
        });
      const it: Interact = this.addInteract({
        x,
        y: y - 8,
        r: 22,
        color: s.color,
        label: () => 'Buy ' + s.name + '  (' + cost() + ' scrap)',
        use: () => {
          const pl = this.player;
          const price = cost();
          if (pl.scrap < price) {
            this.toast('Not enough scrap. You need ' + (price - pl.scrap) + ' more.', '#f5b680');
            sfx('deny');
            return;
          }
          if (s.kind === 'heart' && pl.hp >= pl.maxHp) {
            this.toast('Already at full health', '#f39678');
            sfx('deny');
            return;
          }
          if (s.kind === 'ammo' && !pl.giveAmmo(false)) {
            this.toast('Ammo is already full', '#cfe08a');
            sfx('deny');
            return;
          }
          pl.scrap -= price;
          this.firstBuy = false;
          sfx('buy');
          if (s.kind === 'heart') pl.hp = Math.min(pl.maxHp, pl.hp + 2);
          if (s.kind === 'key') pl.keys++;
          if (s.kind === 'emp') pl.emps++;
          if (s.kind === 'loot') this.grant({ id: s.id });
          this.fx.sparks(x, y - 16, 0xffe08a, 10);
          clear();
          if (this.keeper)
            this.keeperSay(
              ['"Pleasure."', '"Good pick."', '"No refunds."', '"Mind the boss."'][Math.floor(Math.random() * 4)],
            );
        },
      });
    }
    // prices you cannot pay yet are shown in red
    this.time.addEvent({
      delay: 200,
      loop: true,
      callback: () => {
        const sc = this.player.scrap;
        for (const sh of this.shelves.slice()) if (this.player.has(sh.item.id!)) sh.swap();
        for (const t of this.shopTags) {
          const c = t.cost();
          if (c !== t.shown) {
            t.shown = c;
            t.tag.setText(String(c));
          }
          t.tag.setColor(sc >= c ? '#ffc93c' : '#e0566a');
        }
      },
    });

    // two work stations: upgrade the gun in your hand, or sell it
    const station = (col: number, frame: string, name: string, color: number, label: () => string, use: () => void) => {
      const x = (r.mx + col + 0.5) * TILE,
        y = (r.my + 4) * TILE + 10;
      this.add
        .image(x, y, 'atlas', 'pedestal')
        .setOrigin(0.5, 0.9)
        .setDepth(y - 2);
      this.add
        .image(x, y - 12, 'glow')
        .setBlendMode('ADD')
        .setTint(color)
        .setScale(0.8)
        .setAlpha(0.3)
        .setDepth(y - 1);
      this.add.image(x, y - 16, 'atlas', frame).setDepth(y + 1);
      ptext(this, Math.round(x), Math.round(y + 3), name, { px: 1, color: '#' + color.toString(16).padStart(6, '0') })
        .setOrigin(0.5, 0)
        .setDepth(y + 1);
      this.addInteract({ x, y: y - 8, r: 22, color: '#' + color.toString(16).padStart(6, '0'), label, use });
    };
    const disc = () => (this.player.items.includes('coupon') ? 0.75 : 1) * (this.is('sale') ? 0.7 : 1);
    const up = 1 + 0.1 * (this.floor - 1);
    const upCost = (g: GunSlot) => Math.round((28 + 22 * (g.lvl || 0)) * up * disc());
    // (they stand between the shelves: right under one, they covered its price)
    station(
      -4.5,
      'it_toolbelt',
      'UPGRADE',
      0x7ef4ff,
      () => {
        const g = this.player.gun,
          lv = g.lvl || 0;
        return lv >= 3
          ? GUNS[g.id].name + ' is fully upgraded'
          : 'Upgrade ' + GUNS[g.id].name + ' to +' + (lv + 1) + '  (' + upCost(g) + ' scrap)';
      },
      () => {
        const pl = this.player,
          g = pl.gun,
          lv = g.lvl || 0,
          c = upCost(g);
        if (lv >= 3) {
          this.toast('That gun is fully upgraded. Switch to another one.');
          sfx('deny');
          return;
        }
        if (pl.scrap < c) {
          this.toast('Not enough scrap. You need ' + (c - pl.scrap) + ' more.', '#f5b680');
          sfx('deny');
          return;
        }
        pl.scrap -= c;
        g.lvl = lv + 1;
        sfx('perfect');
        this.fx.ring(pl.x, pl.y - 7, 3, 0x7ef4ff, 320);
        this.fx.sparks(pl.x, pl.y - 7, 0x7ef4ff, 14);
        this.banner(
          GUNS[g.id].name + ' +' + g.lvl,
          'Upgraded. It now hits ' + 25 * g.lvl + '% harder.',
          '#7ef4ff',
          'gun_' + g.id,
        );
      },
    );
    const sellValue = (g: GunSlot) =>
      ((({ common: 8, rare: 14, epic: 24, legendary: 45 }) as ByRarity)[GUNS[g.id].rarity] || 0) + 8 * (g.lvl || 0);
    station(
      4.5,
      'scrap_ic',
      'SELL',
      0xffc93c,
      () => {
        const g = this.player.gun;
        return g.id === 'sparkplug'
          ? 'The Sparkplug cannot be sold'
          : 'Sell ' + GUNS[g.id].name + '  (+' + sellValue(g) + ' scrap)';
      },
      () => {
        const pl = this.player,
          g = pl.gun;
        if (g.id === 'sparkplug' || g.out) {
          this.toast('You cannot sell that one. Switch to the gun you want to sell.');
          sfx('deny');
          return;
        }
        const v = sellValue(g),
          name = GUNS[g.id].name;
        pl.removeGun(pl.cur);
        pl.scrap += v;
        sfx('buy');
        this.toast('Sold ' + name + ' for ' + v + ' scrap', '#ffc93c');
        if (this.keeper) this.keeperSay('"I will find it a good home."');
      },
    );

    // the shopkeeper stands by the back wall
    const kx = (r.mx + 6 + 0.5) * TILE,
      ky = r.y * TILE + 24;
    this.add.image(kx, ky, 'atlas', 'shadow').setDepth(D.SHADOW).setScale(1.2, 1);
    const k = this.add.image(kx, ky, 'atlas', 'keeper0').setOrigin(0.5, 0.97).setDepth(ky);
    this.keeper = { x: kx, y: ky, spr: k, line: 0 };
    this.time.addEvent({
      delay: 2600,
      loop: true,
      callback: () => {
        k.setFrame('keeper1');
        this.time.delayedCall(140, () => k.setFrame('keeper0'));
      },
    });
    ptext(this, Math.round(kx), Math.round(ky - 26), 'TALLY', { px: 1, color: '#ffd866' })
      .setOrigin(0.5)
      .setDepth(D.OVER);
    const lines = [
      '"Scrap is money down here. Break things. Bring it to me."',
      '"Every level has two chest rooms. Locked chests want a key."',
      '"Out of keys? I always stock two."',
      '"Guns up top, supplies below. Red price means you are short."',
      '"The slot machine? Not mine. It just lives here."',
    ];
    this.addInteract({
      x: kx,
      y: ky - 8,
      r: 20,
      color: '#ffd866',
      label: () => 'Talk to Tally',
      use: () => {
        this.keeperSay(lines[this.keeper!.line++ % lines.length]);
        sfx('tick');
      },
    });
    this.setupSlot((r.mx - 6 + 0.5) * TILE, r.y * TILE + 14);
  }

  keeperSay(str: string) {
    const k = this.keeper;
    if (!k) return;
    this.toast('Tally: ' + str, '#ffd866');
    this.tweens.add({ targets: k.spr, y: k.y - 3, duration: 90, yoyo: true });
  }

  // ---------- slot machine ----------
  setupSlot(x: number, y: number) {
    const m = { x, y, cost: 10, busy: false, dry: 0 } as SlotMachine;
    m.spr = this.add.image(x, y, 'atlas', 'slot0').setOrigin(0.5, 0.95).setDepth(y);
    this.add
      .image(x, y - 14, 'glow')
      .setBlendMode('ADD')
      .setTint(0xffc93c)
      .setScale(1.6)
      .setAlpha(0.22)
      .setDepth(D.POOL);
    this.time.addEvent({
      delay: 380,
      loop: true,
      callback: () => {
        m.f = !m.f;
        m.spr.setFrame(m.f ? 'slot1' : 'slot0');
      },
    });
    ptext(this, Math.round(x), Math.round(y - 40), 'LUCKY LATHE', { px: 1, color: '#ffd866' })
      .setOrigin(0.5)
      .setDepth(D.OVER);
    this.addInteract({
      x,
      y: y + 4,
      r: 26,
      color: '#ffd866',
      label: () => (m.busy ? 'Spinning…' : 'Spin the Lucky Lathe  (' + this.slotCost(m) + ' scrap)'),
      use: () => this.spinSlot(m),
    });
    this.slot = m;
  }
  rollSlot(pity = false): SlotResult {
    const lucky = this.player.luckySpin,
      q = Math.random();
    const pick = (w: Record<string, number>) => {
      let t = 0;
      for (const k in w) t += w[k];
      let r = Math.random() * t;
      for (const k in w) {
        if ((r -= w[k]) < 0) return k;
      }
      return 'coin';
    };
    // about two spins in three win something; a machine that has just eaten two spins always pays on the third
    const pT = lucky ? 0.24 : 0.18,
      pP = pity ? 1 : lucky ? 0.48 : 0.44;
    if (q < pT) {
      const s = pick({ coin: 24, heart: 16, key: 12, ammo: 10, chest: 14, gun: 14, seven: 5, skull: pity ? 0 : 5 });
      return { kind: 'triple', sym: s, reels: [s, s, s] };
    }
    if (q < pT + pP) {
      const s = pick({ coin: 28, heart: 18, key: 14, ammo: 12, chest: 10, gun: 10, seven: 4, skull: pity ? 0 : 4 });
      const others = SYMBOLS.filter((k) => k !== s),
        o = others[Math.floor(Math.random() * others.length)];
      const z = Math.random();
      return { kind: 'pair', sym: s, reels: z < 0.6 ? [s, s, o] : z < 0.8 ? [s, o, s] : [o, s, s] };
    }
    const sh = SYMBOLS.slice().sort(() => Math.random() - 0.5);
    return { kind: 'none', sym: null, reels: [sh[0], sh[1], sh[2]] };
  }
  slotCost(m: SlotMachine) {
    return this.player.combos.has('rigged') ? Math.ceil(m.cost / 2) : m.cost;
  }
  spinSlot(m: SlotMachine) {
    const pl = this.player;
    if (m.busy) return;
    if (pl.scrap < this.slotCost(m)) {
      this.toast('Not enough scrap', '#f5b680');
      sfx('deny');
      return;
    }
    m.paid = this.slotCost(m);
    pl.scrap -= m.paid;
    m.cost = Math.min(30, m.cost + 2);
    m.busy = true;
    pl.stats.spins++;
    sfx('buy');
    const res = this.rollSlot(m.dry >= 2);
    m.dry = res.kind === 'none' || res.sym === 'skull' ? m.dry + 1 : 0;
    const finish = () => {
      m.busy = false;
      if (!this.over) this.slotPayout(m, res);
    };
    const u = this.ui;
    if (u) u.slotSpin(res, finish);
    else finish();
  }
  slotPayout(m: SlotMachine, res: SlotResult) {
    const pl = this.player,
      x = m.x,
      y = m.y + 14,
      triple = res.kind === 'triple';
    const coins = (n: number, val: number) => {
      for (let i = 0; i < n; i++) this.spawnPickup('scrap', x, y, val);
    };
    const chestAt = (rar: RarityId, kind?: string) => {
      const k = this.chestSpots++ % 4,
        cx = x + 34 + k * 26;
      const p = this.freeSpotNear(cx, y + 26);
      this.spawnChest(p.x, p.y, rar, true, false, kind);
    };
    if (res.kind === 'none') {
      sfx('lose');
      // Lucky Penny: a dead spin pays part of it back
      const back = pl.items.includes('penny') ? Math.ceil((m.paid || 0) * (pl.combos.has('housemoney') ? 1 : 0.5)) : 0;
      if (back) coins(back, 1);
      this.toast(back ? 'No luck.  Your penny gets ' + back + ' scrap back' : 'No luck this time');
      return;
    }
    if (triple) {
      sfx(res.sym === 'skull' ? 'lose' : 'jackpot');
      if (res.sym !== 'skull') this.spark('jackpot', 3200);
      this.fx.sparks(x, y - 20, 0xffd866, 30);
      this.fx.ring(x, y - 16, 5, 0xffd866, 500);
    } else sfx(res.sym === 'skull' ? 'lose' : 'win');
    switch (res.sym) {
      case 'coin':
        coins(triple ? 30 : 10, 2);
        this.toast(triple ? 'JACKPOT!  +60 scrap' : 'Pair of coins  +20 scrap', '#ffd866');
        break;
      case 'heart':
        pl.hp = triple ? pl.maxHp : Math.min(pl.maxHp, pl.hp + 2);
        sfx('heart');
        this.toast(triple ? 'Three hearts!  Fully repaired' : 'Pair of hearts  +1 heart', '#f39678');
        break;
      case 'key':
        pl.keys += triple ? 3 : 1;
        sfx('key');
        this.toast(triple ? 'Three keys!  +3 keys' : 'Pair of keys  +1 key', '#ffd866');
        break;
      case 'ammo':
        if (!pl.giveAmmo(triple)) coins(4, 2);
        sfx('ammo');
        this.toast(triple ? 'Three ammo!  All guns refilled' : 'Pair of ammo  Gun refilled', '#cfe08a');
        break;
      case 'chest':
        chestAt(triple ? 'epic' : Math.random() < 0.45 ? 'common' : Math.random() < 0.85 ? 'rare' : 'epic');
        this.toast(triple ? 'Three chests!  A Royal Chest appears' : 'Pair of chests  A free chest appears', '#cb8dff');
        break;
      case 'gun':
        // guns are the prize people play for: a pair always pays one out
        if (triple) chestAt(Math.random() < 0.8 ? 'epic' : 'legendary', 'gun');
        else chestAt(Math.random() < 0.55 ? 'common' : 'rare', 'gun');
        this.toast(
          triple ? 'Three guns!  A Royal gun chest appears' : 'Pair of guns  A free gun chest appears',
          '#cb8dff',
        );
        break;
      case 'seven':
        if (triple) {
          chestAt('legendary');
          coins(26, 3);
          this.banner('7 7 7', 'A Prism Chest and a pile of scrap!', '#ffd866');
          this.fx.shake(300, 0.01);
        } else {
          coins(10, 3);
          pl.keys++;
          this.toast('Pair of sevens  +30 scrap and a key', '#ffd866');
        }
        break;
      case 'skull':
        if (triple) {
          if (pl.hp > 1) {
            pl.hp -= 1;
            pl.invT = 1;
          }
          this.fx.shake(250, 0.012);
          const u = this.ui;
          if (u) u.hurtFlash();
          sfx('hurt');
          this.toast('Three skulls!  The house bites back', '#ff7aa8');
        } else this.toast('Pair of skulls  Nothing', '#ff7aa8');
        break;
    }
  }

  // ---------- exit ----------
  /** The lift rises out of the floor once the boss is beaten. On the last level it is the way out. */
  spawnLift(x: number, y: number, down = false) {
    const last = this.floor >= STORY.goal;
    const F = down ? 'liftd_' : 'lift_',
      glow = down ? 0xffb040 : 0x7ef4ff;
    const spr = this.add
      .image(x, y, 'atlas', F + 'off')
      .setDepth(D.DECAL + 1)
      .setScale(1, 0.1)
      .setAlpha(0);
    this.tweens.add({ targets: spr, scaleY: 1, alpha: 1, duration: 500, ease: 'Back.easeOut' });
    this.fx.dustAt(x, y + 16, 4);
    const beam = this.add
      .image(x, y - 26, 'glow')
      .setBlendMode('ADD')
      .setTint(glow)
      .setScale(1.5, 4.2)
      .setAlpha(0)
      .setDepth(D.POOL);
    const pool = this.add
      .image(x, y, 'glow')
      .setBlendMode('ADD')
      .setTint(glow)
      .setScale(3)
      .setAlpha(0)
      .setDepth(D.POOL);
    this.time.delayedCall(900, () => {
      this.liftReady = true;
      sfx('open');
      this.fx.ring(x, y, 3.4, glow, 450);
      // the chevrons run upwards while the lift waits
      let step = 0;
      this.time.addEvent({
        delay: 260,
        loop: true,
        callback: () => {
          if (this.leaving) return;
          step ^= 1;
          spr.setFrame(F + (step ? 'on2' : 'on'));
        },
      });
      spr.setFrame(F + 'on');
      this.tweens.add({ targets: beam, alpha: last ? 0.36 : 0.22, duration: 400 });
      this.tweens.add({ targets: pool, alpha: last ? 0.36 : 0.26, duration: 400 });
      if (last) {
        // at the gate the two lifts say where they go, and an arrow bobs over each
        const col = down ? '#ffd866' : '#7ef4ff';
        ptext(this, Math.round(x), Math.round(y - 44), down ? 'THE OTHERS' : 'WAY OUT', {
          px: 1,
          color: col,
        })
          .setOrigin(0.5)
          .setDepth(D.OVER);
        const arrow = ptext(this, Math.round(x), Math.round(y - 32), down ? 'v' : '^', { px: 1, color: col })
          .setOrigin(0.5)
          .setDepth(D.OVER);
        this.tweens.add({ targets: arrow, y: arrow.y + (down ? 4 : -4), duration: 420, yoyo: true, repeat: -1 });
      }
      const left = STORY.goal - this.floor;
      // (at the gate a banner explains the two lifts instead)
      if (!down && !last)
        this.toast('Lift powered.  ' + left + (left === 1 ? ' level' : ' levels') + ' to the front gate', '#7ef4ff');
    });
    this.addInteract({
      x,
      y: y - 2,
      r: 26,
      color: down ? '#ffd866' : '#7ef4ff',
      label: () =>
        !this.liftReady
          ? 'The lift is powering up…'
          : down
            ? 'Go back down, for the others'
            : last
              ? 'Leave through the front gate'
              : 'Ride the lift up to Level ' + (this.floor + 1),
      use: () => {
        if (!this.liftReady) return;
        if (down) this.rideLift(spr, beam, true);
        else if (last) this.winRun();
        else this.rideLift(spr, beam);
      },
    });
  }
  /** The King's seat, once he is out of it. Sitting down ends the run. */
  spawnThrone(x: number, y: number) {
    const spr = this.add
      .image(x, y - 14, 'atlas', 'throne')
      .setDepth(y - 6)
      .setAlpha(0);
    this.tweens.add({ targets: spr, alpha: 1, y: y - 18, duration: 600, ease: 'Quad.easeOut' });
    this.add
      .image(x, y - 14, 'glow')
      .setBlendMode('ADD')
      .setTint(0xffc93c)
      .setScale(2.6)
      .setAlpha(0.22)
      .setDepth(D.POOL);
    this.fx.dustAt(x, y + 4, 4);
    this.time.delayedCall(900, () => {
      this.liftReady = true;
      this.fx.ring(x, y - 14, 3.4, 0xffc93c, 450);
      this.toast('The throne is empty', '#ffd866');
    });
    this.addInteract({
      x,
      y: y + 2,
      r: 28,
      color: '#ffd866',
      label: () => (this.liftReady ? 'Take the throne' : '…'),
      use: () => this.liftReady && this.winRun(true),
    });
  }
  /** Scrapped units lie about the Scrapyard, against the back walls. Most of all in the King's room. */
  layHusks() {
    for (const r of this.level.rooms) {
      if (r.type === 'start') continue;
      const boss = r.type === 'boss';
      let want = boss ? 14 : 3 + Math.floor(Math.random() * 3);
      for (let tries = 0; tries < 120 && want > 0; tries++) {
        // against the back wall mostly. In the King's room they lie all round him, where you can see them wake.
        const tx = r.x + 1 + Math.floor(Math.random() * (r.w - 2)),
          ty = r.y + (!boss && Math.random() < 0.7 ? 0 : Math.floor(Math.random() * r.h));
        const i = ty * this.W + tx;
        if (this.solidTile(tx, ty) || this.pit[i] || Math.abs(tx - r.mx) <= 1 || Math.abs(ty - r.my) <= 1) continue;
        if (boss && (Math.hypot(tx - r.mx, ty - r.my) < 4 || Math.hypot(tx - r.mx, ty - r.my) > 11)) continue;
        const x = (tx + 0.5) * TILE + (Math.random() - 0.5) * 6,
          y = (ty + 0.5) * TILE + 2;
        if (this.husks.some((h) => Math.abs(h.spr.x - x) < 14 && Math.abs(h.spr.y - (y - 9)) < 10)) continue;
        const kind = 'aabc'[Math.floor(Math.random() * 4)];
        const spr = this.add
          .image(x, y - 9, 'atlas', 'husk0' + kind)
          .setDepth(y - 8)
          .setFlipX(Math.random() < 0.5)
          .setTint(HUSK_TINTS[Math.floor(Math.random() * HUSK_TINTS.length)]);
        this.husks.push({ spr, boss, kind });
        want--;
      }
    }
  }
  /** The King is down: the units he kept light up, the ones in his room first. */
  wakeHusks() {
    const list = this.husks.slice().sort((a, b) => +b.boss - +a.boss);
    list.forEach((h, i) =>
      this.time.delayedCall(500 + i * (h.boss ? 260 : 60), () => {
        if (!h.spr.active) return;
        h.spr.setFrame('husk1' + h.kind);
        if (h.boss) {
          this.fx.ring(h.spr.x, h.spr.y, 1.6, 0x7ef4ff, 300);
          sfx('tick');
        }
      }),
    );
  }
  /** Stand the robot on the platform, lift both out of the room, then build the next level. */
  rideLift(spr: Phaser.GameObjects.Image, beam: Phaser.GameObjects.Image, down = false) {
    if (this.leaving) return;
    this.leaving = true;
    const pl = this.player;
    if (pl.mechT > 0) endMech(this, true);
    pl.lockT = 9;
    pl.invT = Math.max(pl.invT, 9);
    pl.vx = pl.vy = 0;
    pl.x = spr.x;
    pl.y = spr.y + 4;
    sfx(down ? 'descend' : 'ascend');
    this.floor++;
    this.saveBest();
    this.floor--;
    const carry = this.runCarry();
    saveRun(this.floor + 1, carry); // a refresh during the ride lands on the next level
    spr.setDepth(D.BGLOW - 2); // above the walls, so the lift can leave through the top of the room
    // the player is frozen while leaving, so its sprites are moved by hand: stand still, gun away
    pl.gunSpr.setVisible(false);
    pl.gunSpr2.setVisible(false);
    pl.shadow.setVisible(false);
    if (pl.jet) pl.jet.setVisible(false);
    pl.spr
      .setFrame('bot_i0')
      .setFlipX(false)
      .setAlpha(1)
      .setScale(1)
      .setRotation(0)
      .setVisible(true)
      .setDepth(D.BGLOW - 1);
    pl.spr.setPosition(pl.x, pl.y - 8);
    this.tweens.add({ targets: beam, alpha: 0.5, scaleY: 7, duration: 500 });
    this.fx.ring(spr.x, spr.y, 3, down ? 0xffb040 : 0x7ef4ff, 400);
    // the platform climbs and takes the robot with it. (Going down, it sinks into its shaft.)
    const from = { y: spr.y, py: pl.y };
    const ride = { t: 0 };
    this.tweens.add({
      targets: ride,
      t: 1,
      duration: 1100,
      delay: 150,
      ease: 'Quad.easeIn',
      onUpdate: () => {
        if (down) {
          const k = 1 - ride.t * 0.5;
          spr.setScale(k).setAlpha(1 - ride.t * 0.85);
          spr.y = from.y + ride.t * 8;
          pl.y = from.py + ride.t * 8;
          pl.spr.setScale(k).setAlpha(1 - ride.t * 0.85);
          pl.spr.setPosition(spr.x, pl.y - 8 * k);
          return;
        }
        const up = ride.t * 190;
        spr.y = from.y - up;
        pl.y = from.py - up;
        pl.x = spr.x;
        pl.spr.setPosition(pl.x, pl.y - 8);
        if (Math.random() < 0.5) this.fx.sparks(spr.x + (Math.random() - 0.5) * 40, spr.y + 20, 0x7ef4ff, 1);
      },
    });
    this.time.delayedCall(950, () => this.cameras.main.fadeOut(400, 10, 13, 20));
    this.time.delayedCall(1400, () => this.scene.restart({ floor: this.floor + 1, carry, creative: this.creative }));
  }
  /** What the player should be doing right now, for the HUD. */
  goalText(): string {
    if (this.over) return '';
    if (this.creative) return 'Test room.  ' + keyName('book') + ': pick anything';
    const last = this.floor >= STORY.goal;
    if (this.boss && !this.boss.dead) return 'Beat ' + this.boss.def.name;
    // Sgt. Clamp's dare comes first while it is on
    if (this.dare && this.dare.state !== 'lost')
      return this.dare.state === 'live' ? 'Dare: do not get hit' : 'Dare: next room, no hits';
    const room = this.level.rooms.find((r) => r.type === 'boss');
    if (room && room.state === 'cleared')
      return this.floor > STORY.goal ? 'Take the throne' : last ? 'Pick a lift: up or down' : 'Ride the lift up';
    if (room && (room.known || room.seen)) return 'Beat the boss';
    return 'Find the boss room';
  }

  // ------------------------------------------------------------------ loop
  override update(time: number, delta: number) {
    const pl = this.player;
    this.inp.update(pl.x, pl.y - 6);
    if (this.hitstop > 0) {
      this.hitstop -= delta;
      if (this.inp.roll) pl.rollBuf = 0.2;
      return;
    }
    let dt = Math.min(delta, 50) / 1000;
    const steps = dt > 0.022 ? 2 : 1;
    dt /= steps;
    for (let s = 0; s < steps; s++) {
      this.step(dt);
      // one-shot inputs are only used once per frame
      const i = this.inp;
      i.roll = i.reload = i.use = i.emp = i.gadget = i.swapG = i.fireJust = false;
      i.swap = 0;
      i.select = -1;
    }
    this.updateCamera(delta / 1000);
  }

  step(dt: number) {
    const pl = this.player;
    this.laserG.clear();
    this.orbPhase += 3.1 * dt;
    if (this.trap) this.runTrap(dt);
    if (this.snaps.length) this.updateSnaps(dt);
    // standing about in a quiet room for a long while
    if (this.activeRoom || this.over || this.leaving || pl.vx || pl.vy) this.idleT = 0;
    else if ((this.idleT += dt) > 30) {
      this.idleT = -1e9;
      this.spark('idle');
    }
    // a little dust falls from the bricked-up doorway now and then: the only hint that it is one
    if (this.cracks > 0 && this.curRoom && this.curRoom.id === this.crackRoom && Math.random() < dt * 1.2) {
      const c = this.crackAt[Math.floor(Math.random() * this.crackAt.length)];
      if (c) this.fx.dustAt(c.x + (Math.random() - 0.5) * 10, c.y + 4, 1);
      if (c && Math.hypot(c.x - pl.x, c.y - pl.y) < 56) this.spark('hollow');
    }
    if (!this.over && !this.leaving) pl.update(dt, this.inp);
    if (this.activeRoom) {
      this.flowT -= dt;
      if (this.flowT <= 0) {
        this.flowT = 0.2;
        this.computeFlow(this.activeRoom);
      }
    }
    const en = this.enemies;
    if (this.slowT > 0) this.slowT -= dt;
    if (this.discoT > 0) this.discoT -= dt;
    if (this.stormT > 0) this.updateStorm(dt);
    if (this.mice.length) updateMice(this, dt);
    if (this.copies.length) updateCopies(this, dt);
    if (this.creative) {
      // nothing runs out in the test room
      for (const g of this.player.guns) g.ammo = GUNS[g.id].ammo;
      this.player.scrap = Math.max(this.player.scrap, 500);
      this.player.keys = Math.max(this.player.keys, 9);
    }
    if (this.peels.length) this.updatePeels(dt);
    if (this.jamT > 0) this.jamT -= dt;
    const edt = this.slowT > 0 ? dt * 0.3 : dt; // Stopwatch gadget
    for (let i = 0; i < en.length; i++)
      if (!en[i].dead) {
        if (en[i].pts) {
          moveTarget(this, en[i], edt);
          continue;
        }
        updateEnemy(this, en[i], edt);
        if (this.belts.length && !en[i].def.fly && en[i].live) this.beltPush(en[i], edt);
      }
    for (const b of this.belts) b.spr.tilePositionX -= b.vx * dt;
    if (this.turrets.length) this.updateTurrets(dt);
    if (this.player.items.includes('buddy')) this.updateBuddy(dt);
    this.updatePets(dt);
    for (let i = en.length - 1; i >= 0; i--)
      if (en[i].dead) {
        en[i] = en[en.length - 1];
        en.pop();
      }
    if (this.play || this.claw) updateArcade(this, dt);
    this.bullets.update(dt);
    if (this.zones.length) this.updateZones(dt);
    this.updatePickups(dt);
    if (!this.over && !this.leaving) {
      this.updateRooms();
      this.updateInteract();
      // the run is kept every couple of seconds, but not in the middle of a fight
      this.keepT -= dt;
      if (this.keepT <= 0 && !this.activeRoom) {
        this.keepT = 2;
        this.keepRun();
      }
    }
  }

  updateCamera(dt: number) {
    const pl = this.player,
      inp = this.inp,
      cam = this.cameras.main;
    // The camera is locked to the player, so moving never lags. Only the look toward the pointer glides.
    let ox = 0,
      oy = 0;
    if (!pl.dead) {
      if (inp.usingPad) {
        ox = Math.cos(inp.aimAngle) * 26;
        oy = Math.sin(inp.aimAngle) * 18;
      } else {
        ox = clamp((inp.aimX - pl.x) * 0.2, -44, 44);
        oy = clamp((inp.aimY - pl.y) * 0.2, -30, 30);
      }
    }
    const k = 1 - Math.exp(-dt * 10);
    this.offX = (this.offX || 0) + (ox - (this.offX || 0)) * k;
    this.offY = (this.offY || 0) + (oy - (this.offY || 0)) * k;
    if (!this.leaving) {
      this.camX = pl.x + this.offX;
      this.camY = pl.y - 8 + this.offY;
    }
    const kd = Math.exp(-dt * 16);
    this.camKX *= kd;
    this.camKY *= kd; // recoil kick springs back
    cam.centerOn(Math.round((this.camX + this.camKX) * 2) / 2, Math.round((this.camY + this.camKY) * 2) / 2);
  }
}

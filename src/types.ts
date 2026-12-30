// Shared types for the game's data tables and the plain objects the scenes pass around.
import type Phaser from 'phaser';
import type { Player } from './player.js';

export type Rng = () => number;
export type RarityId = 'starter' | 'common' | 'rare' | 'epic' | 'legendary';
export type Image = Phaser.GameObjects.Image;

// ---- data tables -------------------------------------------------------------------------------

export interface RarityDef {
  name: string;
  chest: string;
  color: number;
  css: string;
}

export interface GunDef {
  name: string;
  rarity: RarityId;
  desc: string;
  delay: number;
  clip: number;
  reload: number;
  ammo: number;
  count: number;
  spread: number;
  speed: number;
  dmg: number;
  range: number;
  kind: string;
  kick: number;
  shake: number;
  snd: string;
  len: number;
  pierce?: number;
  bounce?: number;
  speedVar?: number;
  explode?: number;
  exDmg?: number;
  chill?: number;
  burn?: number;
  chain?: number;
  homing?: number;
  far?: number;
  sight?: boolean;
  trick?: number;
  knock?: number;
  blow?: boolean;
  burnt?: number;
  boomerang?: boolean;
  bubble?: number;
  pop?: number;
  charge?: number;
  chargeMode?: string;
  costScrap?: number;
  dance?: number;
  shrink?: number;
  orbit?: number;
  well?: number;
  wild?: boolean;
  /** a laser instead of bullets: 'hold' is a steady beam while the trigger is down, 'pulse' is one flash a shot */
  beam?: 'hold' | 'pulse';
  /** shots per pull of the trigger, fired one after another */
  burst?: number;
  /** the shots leave evenly spaced in a full circle */
  ring?: boolean;
  /** the gun fires faster the longer the trigger is held: this much extra fire rate at full spin */
  spin?: number;
  /** Shop Vac: no shots of its own. It eats enemy shots in front of you and spits them back. */
  vac?: boolean;
  /** Anvil Remote: no shots. Something heavy lands where you point. */
  anvil?: boolean;
  /** read by Player.tryFire(); no gun in the table sets it at the moment */
}

export interface ItemDef {
  name: string;
  rarity: RarityId;
  desc: string;
  use?: boolean;
  cd?: number;
  pet?: boolean;
  /** a strong item with a catch */
  curse?: boolean;
}

export interface ComboDef {
  name: string;
  req: string[];
  desc: string;
  dual?: boolean;
}

export interface EnemyDef {
  name: string;
  hp: number;
  speed: number;
  r: number;
  cost: number;
  scrap: [number, number];
  frames: string[];
  oy: number;
  fly?: boolean;
  title?: string;
  dead?: string;
  boss?: boolean;
}

export interface ShiftDef {
  id: string;
  name: string;
  desc: string;
}

export type ThemeKind = 'plain' | 'lava' | 'belts' | 'ice' | 'core';

export interface ThemeDef {
  floor: number;
  wall: number;
  lamp: number;
  kind: ThemeKind;
  must: string[];
  note?: string;
}

// ---- the level ---------------------------------------------------------------------------------

export type RoomType = 'start' | 'combat' | 'boss' | 'treasure' | 'shop' | 'bonus' | 'game' | 'secret' | 'trap';
export type RoomState = 'fresh' | 'active' | 'cleared';

export type DoorDir = 'n' | 's' | 'e' | 'w';

export interface Door {
  /** the side of the room this doorway is on */
  dir: DoorDir;
  /** id of the room on the other side */
  to: number;
  /** the three doorway tiles */
  tiles: { x: number; y: number }[];
}

export interface RoomProp {
  kind: string;
  x: number;
  y: number;
}

export interface BeltDef {
  x: number;
  y: number;
  w: number;
  h: number;
  dx: number;
}

export interface Gate {
  spr: Image;
  i: number;
}

export interface Room {
  id: number;
  type: RoomType;
  cx: number;
  cy: number;
  w: number;
  h: number;
  x: number;
  y: number;
  mx: number;
  my: number;
  doors: Door[];
  /** ids of the rooms joined to this one */
  links: number[];
  state: RoomState;
  seen: boolean;
  visited: boolean;
  depth: number;
  props: RoomProp[];
  lamps: { x: number; y: number }[];
  shape?: string;
  belts?: BeltDef[];
  gates?: Gate[];
  known?: boolean;
  greeted?: boolean;
  /** who is hiding in this room until it is cleared (see npcs.ts) */
  visitor?: string;
  /** which game stands in a game room (see arcade.ts) */
  game?: string;
}

export interface Level {
  W: number;
  H: number;
  grid: Uint8Array;
  pit: Uint8Array;
  ice: Uint8Array;
  rooms: Room[];
  CW: number;
  CH: number;
  GW: number;
  GH: number;
}

// ---- things that move --------------------------------------------------------------------------

/** How a kind of bullet looks. */
export interface BulletLook {
  f: string;
  r: number;
  tint: number;
  gs: number;
  rot?: boolean;
  spin?: number;
  face?: boolean;
  grow?: boolean;
  soft?: boolean;
}

/** Options for Bullets.fire(). */
export interface ShotOptions {
  x: number;
  y: number;
  angle: number;
  speed: number;
  kind: string;
  friendly?: boolean;
  dmg?: number;
  r?: number;
  rMul?: number;
  life?: number;
  pierce?: number;
  bounce?: number;
  explode?: number;
  exDmg?: number;
  chain?: number;
  burn?: number;
  chill?: number;
  freeze?: boolean;
  homing?: number;
  shrapnel?: boolean;
  crit?: boolean;
  knock?: number;
  split?: boolean;
  lucky?: boolean;
  paint?: boolean;
  /** Snowball Rounds: the shot grows, and hits harder, the farther it flies */
  grow?: boolean;
  /** Confetti Cannon: what it kills drops extra scrap */
  party?: boolean;
  dance?: number;
  shrink?: number;
  bubble?: number;
  pop?: number;
  well?: number;
  coin?: boolean;
  /** the shot is not drawn until it has flown this far: it starts at the hand, but should appear at the gun's tip */
  hide?: number;
  dice?: boolean;
  boomerang?: boolean;
  gun?: GunSlot | null;
  range?: number;
  orbit?: number;
  slot?: number;
  wave?: number;
  waveF?: number;
  curve?: number;
  curveT?: number;
  accel?: number;
  far?: number;
  trick?: number;
  scale?: number;
  tint?: number;
  glowMul?: number;
  stretch?: number;
}

export interface Bullet {
  spr: Image;
  glow: Image;
  hit: Enemy[];
  active: boolean;
  k: BulletLook;
  kind: string;
  x: number;
  y: number;
  ang: number;
  age: number;
  vx: number;
  vy: number;
  speed: number;
  friendly: boolean;
  dmg: number;
  r: number;
  life: number;
  life0: number;
  pierce: number;
  bounce: number;
  explode: number;
  exDmg: number;
  chain: number;
  burn: number;
  chill: number;
  freeze: boolean;
  homing: number;
  /** how far a seeking shot has turned so far, in radians */
  turned: number;
  shrapnel: boolean;
  crit: boolean;
  knock: number;
  split: boolean;
  lucky: boolean;
  paint: boolean;
  grow: boolean;
  party: boolean;
  dance: number;
  shrink: number;
  bubble: number;
  pop: number;
  well: number;
  coin: boolean;
  dice: boolean;
  quack: boolean;
  boom: number;
  gun: GunSlot | null;
  travel: number;
  range: number;
  orbit: number;
  slot: number;
  eat: number;
  tick: number;
  wave: number;
  waveF: number;
  curve: number;
  curveT: number;
  accel: number;
  grazed: boolean;
  far: number;
  trick: number;
  sx: number;
  sy: number;
  retarget: number;
  hide: number;
  target: Enemy | null;
  baseScale: number;
}

export interface Enemy {
  type: string;
  def: EnemyDef;
  x: number;
  y: number;
  oy: number;
  r: number;
  hw: number;
  hh: number;
  hp: number;
  maxHp: number;
  speed: number;
  live: boolean;
  dead: boolean;
  /** seconds this enemy has been alive (starts at a random offset so groups do not move in step) */
  t: number;
  /** current AI state */
  st: string;
  timer: number;
  n: number;
  kx: number;
  ky: number;
  flash: number;
  burnT: number;
  burnTick: number;
  chillT: number;
  chill: number;
  frozenT: number;
  freezeImm: number;
  steamCd: number;
  stun: number;
  dirX: number;
  dirY: number;
  strafe: number;
  spin: number;
  tint: number;
  danceT: number;
  shrinkT: number;
  bubbleT: number;
  bub: Image | null;
  noteT: number;
  guardT: number;
  guardMsg: number;
  sh: Image | null;
  shadow: Image;
  spr: Image;
  pitBlock: boolean;
  born: number;
  face: number;
  elite?: boolean;
  /** the Timekeeper's shots that have stopped in the air, and when they fly on */
  hung?: { x: number; y: number; t: number }[];
  /** a boss waits this long, unseen, while its intro card is up */
  hold?: number;
  /** the Orbiter's three orbs, and where a Burster's orb will go off */
  orbs?: Image[];
  orb?: { x: number; y: number; t: number } | null;
  /** the level's mini-boss: a big elite that also throws rings of shots */
  champ?: boolean;
  champT?: number;
  aura?: Image;
  /** Snapper: the chest prize it gives back when beaten */
  prize?: { rarity: RarityId; kind: string };
  /** Guard Saw: when it last cut this enemy */
  sawAt?: number;
  crushAt?: number;
  /** Snatcher: the scrap it is running off with */
  loot?: number;
  /** Mender: the enemy it is mending */
  mate?: Enemy | null;
  // set by hits and by other enemies
  hopT?: number;
  lastOne?: boolean;
  paintUntil?: number;
  /** when the Confetti Cannon last hit it */
  partyAt?: number;
  zapT?: number;
  tooBig?: number;
  hitWall?: boolean;
  bumpT?: number;
  // per-kind AI scratch values
  aim?: number;
  aim0?: number;
  goT?: number;
  sub?: number;
  left?: number;
  ph?: string;
  dvx?: number;
  dvy?: number;
  spinDir?: number;
  fanA?: number;
  fanD?: number;
  fanN?: number;
  // bosses
  patterns?: string[];
  gates?: number[];
  pylons?: Enemy[];
  shielded?: boolean;
  exposeT?: number;
  rage?: boolean;
  enraged?: boolean;
  lastStand?: boolean;
  /** the Copier: seconds until it may copy a roll again, and whether it saw the roll you are in */
  copyCd?: number;
  sawRoll?: boolean;
  /** the Scrap King while his crown is in the air */
  bare?: boolean;
  crown?: { x: number; y: number; a: number; t: number; reach: number; hit: boolean; burst: boolean } | null;
  crownSpr?: Phaser.GameObjects.Image | null;
  form2?: boolean;
  ringT?: number;
  spiralA?: number;
  spiralSub?: number;
  /** the Welder's cage: where it is, and how far through the entrance a boss is */
  sealX?: number;
  sealY?: number;
  introN?: number;
  spiralT?: number;
  air?: number;
  // targets on the Target Range
  pts?: number;
  laneV?: number;
  laneEnd?: number;
}

export interface GunSlot {
  id: string;
  clip: number;
  ammo: number;
  lvl?: number;
  /** the wrench is in the air */
  out?: boolean;
}

export interface SpareGadget {
  id: string;
  cd: number;
  max: number;
}

/** Counters for the summary at the end of a run. */
export interface RunStats {
  kills: number;
  time: number;
  spins: number;
  chests: number;
  rooms: number;
  /** near misses; the Game scene starts counting at the first one */
  grazes?: number;
  /** locked units let out of their cages this run */
  freed?: number;
}

/** What the player keeps from one level to the next: made by Player.save(), read by the Player constructor. */
export interface PlayerCarry {
  maxHp: number;
  hp: number;
  keys: number;
  scrap: number;
  emps: number;
  cur: number;
  guns: GunSlot[];
  items: string[];
  combos: string[];
  stats: RunStats;
  sevenCount: number;
  graze: number;
  gadget: string | null;
  gadgetCd: number;
  gadget2: SpareGadget | null;
  claimed?: string[];
}

/** A whole run between levels: what the player carries, plus the run's boss order and what shops have shown. */
export type RunCarry = PlayerCarry & {
  bossOrder?: string[];
  shopSeen?: string[];
  /** the characters that have already shown up this run */
  met?: string[];
  /** the Spark's lines already heard this run */
  said?: string[];
  /** the game rooms that have already shown up this run, oldest first */
  games?: string[];
};

/** Anything with a position and a box that the scene can push around the level. */
export interface Body {
  x: number;
  y: number;
  hw: number;
  hh: number;
  pitBlock?: boolean;
}

/** Something on the floor the player can walk up to and use with the Use key. */
export interface Interact {
  x: number;
  y: number;
  r: number;
  label: () => string;
  use: () => void;
  color?: string;
  dead?: boolean;
}

export interface Pickup {
  type: string;
  val: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  age: number;
  z: number;
  vz: number;
  spr: Image;
  shadow?: Image;
  glow?: Image;
  /** speed at which it flies to the player, once it has started to */
  fly?: number;
}

/** A crate or barrel standing on a tile. */
export interface PropBox {
  kind: string;
  hp: number;
  spr: Image;
  sh: Image;
  tx: number;
  ty: number;
  i: number;
  dead?: boolean;
}

export interface Belt {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  vx: number;
  spr: Phaser.GameObjects.TileSprite;
}

export interface Turret {
  x: number;
  y: number;
  t: number;
  cd: number;
  base: Image;
  gun: Image;
}

/** A sinkhole left by a gravity shot. */
export interface Zone {
  x: number;
  y: number;
  t: number;
  dur: number;
  zap: number;
  glow: Image;
  spr: Image;
}

export interface Pet {
  id: string;
  x: number;
  y: number;
  t: number;
  cd: number;
  tgt: Enemy | null;
  spr: Image;
  sh: Image | null;
  wx?: number;
  wy?: number;
  wT?: number;
  /** how long it has been pushing against a wall */
  stuck?: number;
}

export interface Buddy {
  t: number;
  cd: number;
  x: number;
  y: number;
  spr: Image;
  wx?: number;
  wy?: number;
  wT?: number;
}

export interface Keeper {
  x: number;
  y: number;
  spr: Image;
  line: number;
}

/** What one spin of the slot machine landed on (decided by the Game scene, shown by the UI scene). */
export interface SlotResult {
  kind: 'triple' | 'pair' | 'none';
  sym: string | null;
  reels: string[];
}

export type { Player };

// People and machines you can meet in the factory. Each one has its own deal.
// A level hides two of them in fight rooms: they come out once the room is clear.
// The start room of every level also has a log terminal with a piece of the story.

import { GUNS, D, LOGS, RARITY_UP, TILE } from './data.js';
import { sfx } from './audio.js';
import { ptext } from './ptext.js';
import type { Room } from './types.js';
import type { GameScene } from './game.js';

interface VisitorDef {
  name: string;
  /** colour of the name tag and the prompt */
  color: string;
  /** what the toast says when they come out */
  hello: string;
}

export const VISITORS: Record<string, VisitorDef> = {
  pinch: { name: 'PINCH', color: '#cb8dff', hello: 'Pinch: "Psst. I collect hearts. I pay well."' },
  clamp: { name: 'SGT. CLAMP', color: '#b4c065', hello: 'Sgt. Clamp: "You call that a fight? I have a dare for you."' },
  rust: { name: 'RUST', color: '#f5b680', hello: 'Rust: "Let me look at that gun. I can do better."' },
  dot: { name: 'NURSE DOT', color: '#ffd6e4', hello: 'Nurse Dot: "Hold still. I buy and sell repairs."' },
  cell: { name: 'LOCKED UNIT', color: '#f4ead2', hello: 'A voice from a cage: "Hey! Have you got a key?"' },
  rig: { name: 'OVERCLOCK RIG', color: '#ff7a8a', hello: 'An old overclock rig hums in the corner.' },
};

/** A dare from Sgt. Clamp: clear the next room without being hit. */
export interface Dare {
  state: 'set' | 'live' | 'lost';
}

const LOG_KEY = 'scrapvault.logs';
function readLogs(): number[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(LOG_KEY) || '[]');
    if (Array.isArray(v)) return v.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < LOGS.length);
  } catch (e) {
    /* storage may be off */
  }
  return [];
}
function keepLogs(list: number[]) {
  try {
    localStorage.setItem(LOG_KEY, JSON.stringify(list));
  } catch (e) {
    /* storage may be off */
  }
}

/** Picks who is on this level and which rooms they hide in. Called once when the level is built. */
export function placeVisitors(sc: GameScene) {
  const rooms = sc.level.rooms.filter((r) => r.type === 'combat');
  const who = Object.keys(VISITORS);
  const shuffle = <T>(a: T[]) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(sc.rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  shuffle(rooms);
  shuffle(who);
  for (let i = 0; i < Math.min(2, rooms.length); i++) rooms[i].visitor = who[i];

  const start = sc.level.rooms.find((r) => r.type === 'start');
  if (start) logTerminal(sc, start);
}

function stand(sc: GameScene, id: string, x: number, y: number, name: string, color: string) {
  sc.add.image(x, y, 'atlas', 'shadow').setDepth(D.SHADOW).setScale(1.2, 1);
  const spr = sc.add
    .image(x, y, 'atlas', 'npc_' + id)
    .setOrigin(0.5, 0.97)
    .setDepth(y);
  const tag = ptext(sc, Math.round(x), Math.round(y - spr.height - 6), name, { px: 1, color })
    .setOrigin(0.5)
    .setDepth(D.OVER);
  return { spr, tag };
}

function logTerminal(sc: GameScene, r: Room) {
  const p = sc.freeSpotNear((r.x + 2.5) * TILE, (r.y + 1.5) * TILE);
  const { spr } = stand(sc, 'term', p.x, p.y, 'LOG', '#7ef4ff');
  sc.add
    .image(p.x, p.y - 12, 'glow')
    .setBlendMode('ADD')
    .setTint(0x7ef4ff)
    .setScale(0.9)
    .setAlpha(0.3)
    .setDepth(D.POOL);
  let mine = -1;
  sc.addInteract({
    x: p.x,
    y: p.y - 8,
    r: 20,
    color: '#7ef4ff',
    label: () => 'Read the log',
    use: () => {
      const read = readLogs();
      if (mine < 0) {
        // a log you have not read yet, if there is one
        const fresh = LOGS.map((_, i) => i).filter((i) => !read.includes(i));
        mine = fresh.length ? fresh[Math.floor(Math.random() * fresh.length)] : Math.floor(Math.random() * LOGS.length);
      }
      const isNew = !read.includes(mine);
      if (isNew) {
        read.push(mine);
        keepLogs(read);
        sc.spawnPickup('scrap', p.x, p.y + 6, 5);
      }
      const log = LOGS[mine];
      sfx(isNew ? 'get' : 'tick');
      sc.banner('LOG ' + read.length + ' OF ' + LOGS.length + ' · ' + log.title, log.text, '#7ef4ff');
      sc.tweens.add({ targets: spr, alpha: 0.6, duration: 80, yoyo: true });
    },
  });
}

/** Brings out the visitor hiding in a room. Called when the room is cleared. */
export function showVisitor(sc: GameScene, r: Room) {
  const id = r.visitor;
  if (!id) return;
  const def = VISITORS[id],
    pl = sc.player,
    p = sc.freeSpotNear((r.mx + 0.5) * TILE - 36, (r.my + 0.5) * TILE - 18),
    x = p.x,
    y = p.y;
  const { spr, tag } = stand(sc, id, x, y, def.name, def.color);
  sc.fx.puff(x, y - 8, 0xffffff, 6);
  if (id !== 'rig')
    sc.tweens.add({ targets: spr, scaleY: 0.95, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  sc.time.delayedCall(900, () => sc.toast(def.hello, def.color));
  const say = (line: string) => {
    sc.toast(def.name.charAt(0) + def.name.slice(1).toLowerCase() + ': "' + line + '"', def.color);
    sc.tweens.add({ targets: spr, y: y - 3, duration: 90, yoyo: true });
  };
  const deny = (line: string) => {
    say(line);
    sfx('deny');
  };
  let used = 0;
  const base = { x, y: y - 8, r: 22, color: def.color };

  if (id === 'pinch') {
    // a heart container for an epic item
    sc.addInteract({
      ...base,
      label: () => (used ? 'Talk to Pinch' : 'Trade 1 heart container for an epic item'),
      use: () => {
        if (used) return say('A fine heart. It goes on the shelf.');
        if (pl.maxHp <= 2) return deny('You only have the one. Keep it.');
        used = 1;
        pl.maxHp -= 2;
        pl.hp = Math.max(1, Math.min(pl.hp, pl.maxHp));
        sfx('buy');
        sc.fx.sparks(pl.x, pl.y - 8, 0xff4d8d, 10);
        sc.spawnChest(x + 30, y + 4, 'epic', true, false, 'item');
        say('Lovely. Take your pick from the box.');
      },
    });
  } else if (id === 'clamp') {
    // a dare: the next room without a scratch
    sc.addInteract({
      ...base,
      label: () =>
        sc.dare && sc.dare.state !== 'lost'
          ? 'Talk to Sgt. Clamp'
          : used >= 3
            ? 'Talk to Sgt. Clamp'
            : 'Take the dare: clear the next room without a scratch',
      use: () => {
        if (sc.dare && sc.dare.state !== 'lost') return say('The dare is on. Next room. Not a scratch.');
        if (used >= 3) return say('Three tries is plenty. Dismissed.');
        used++;
        sc.dare = { state: 'set' };
        sfx('whistle');
        say('Next room, not one scratch, and a chest is yours. Move!');
      },
    });
  } else if (id === 'rust') {
    // rebuilds the gun in your hands into a better one
    const next = () => {
      const g = pl.gun,
        want = RARITY_UP[GUNS[g.id].rarity];
      const pool = Object.keys(GUNS).filter((k) => GUNS[k].rarity === want && !pl.has(k));
      return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
    };
    sc.addInteract({
      ...base,
      label: () => (used ? 'Talk to Rust' : 'Let Rust rebuild your ' + GUNS[pl.gun.id].name),
      use: () => {
        if (used) return say('One rebuild per customer. Go and use it.');
        if (GUNS[pl.gun.id].rarity === 'starter')
          return deny('Not the Sparkplug. Never the Sparkplug. Show me another.');
        if (pl.gun.out) return deny('Catch it first.');
        const to = next();
        if (!to) return deny('Nothing I can add to that one.');
        used = 1;
        const lvl = pl.gun.lvl || 0;
        pl.guns[pl.cur] = { id: to, clip: pl.clipSize(to), ammo: GUNS[to].ammo, lvl };
        pl.dropCombos();
        pl.checkCombos();
        sfx('legendary');
        sc.fx.sparks(pl.x, pl.y - 8, 0xf5b680, 14);
        sc.banner(GUNS[to].name.toUpperCase(), 'Rust rebuilt your gun. ' + GUNS[to].desc, '#f5b680', 'gun_' + to);
      },
    });
  } else if (id === 'dot') {
    // sells repairs, and buys hearts
    const hurt = () => pl.maxHp - pl.hp,
      price = () => hurt() * 5;
    sc.addInteract({
      ...base,
      label: () =>
        hurt() > 0 ? 'Patch up to full health  (' + price() + ' scrap)' : 'Sell 1 heart to Dot for 8 scrap',
      use: () => {
        if (hurt() > 0) {
          if (pl.scrap < price()) return deny('That is ' + price() + ' scrap. Come back when you have it.');
          pl.scrap -= price();
          pl.hp = pl.maxHp;
          sfx('heart');
          sc.fx.ring(pl.x, pl.y - 7, 2, 0xff7aa8, 300);
          return say('There. Good as new.');
        }
        if (pl.hp <= 2) return deny('You need that one.');
        pl.hp -= 2;
        sc.spawnPickup('scrap', x, y + 8, 8);
        sfx('buy');
        say('Thank you. Someone else needs it more.');
      },
    });
  } else if (id === 'cell') {
    // another unit, locked up. A key lets it out.
    const cage = sc.add
      .image(x, y + 1, 'atlas', 'npc_cage')
      .setOrigin(0.5, 0.97)
      .setDepth(y + 1);
    const num = String(1 + Math.floor(Math.random() * 98)).padStart(2, '0');
    const it = sc.addInteract({
      ...base,
      label: () => 'Unlock the cage  (1 key)',
      use: () => {
        if (pl.keys < 1) {
          sc.toast('Unit ' + num + ': "No key? The shop sells them. I will wait. I am good at it."', def.color);
          sfx('deny');
          return;
        }
        pl.keys--;
        pl.stats.freed = (pl.stats.freed || 0) + 1;
        sc.removeInteract(it);
        sfx('open');
        sc.fx.sparks(x, y - 10, 0xffd76a, 12);
        cage.destroy();
        tag.destroy();
        sc.banner(
          'UNIT ' + num + ' IS FREE',
          '"Thank you. I kept this for whoever let me out. See you outside."',
          '#ffe9b0',
        );
        sc.spawnChest(x + 30, y + 4, 'rare', true, false);
        // it runs for the door and is gone
        sc.tweens.killTweensOf(spr);
        sc.tweens.add({
          targets: spr,
          x: x - 60,
          alpha: 0,
          duration: 900,
          delay: 1400,
          ease: 'Quad.easeIn',
          onComplete: () => spr.destroy(),
        });
        r.visitor = undefined;
      },
    });
  } else if (id === 'rig') {
    // trade a heart of health for damage, up to three times a run
    const left = () => 3 - (pl.stats.oc || 0);
    sc.addInteract({
      ...base,
      label: () => (left() > 0 ? 'Overclock: lose 1 heart, +12% damage for the run' : 'The rig is burnt out'),
      use: () => {
        if (left() <= 0) {
          sfx('deny');
          return;
        }
        if (pl.hp <= 2) {
          sc.toast('Not on your last heart', '#ff7a8a');
          sfx('deny');
          return;
        }
        pl.hp -= 2;
        pl.stats.oc = (pl.stats.oc || 0) + 1;
        pl.recalc();
        sfx('zap');
        sc.fx.lightning(x, y - 14, pl.x, pl.y - 8, 0xff7a8a);
        sc.fx.shake(160, 0.008);
        sc.fx.text(pl.x, pl.y - 24, '+12% DAMAGE', '#ff7a8a', 10);
        sc.toast(
          left() ? 'Overclocked. The rig has ' + left() + ' more in it.' : 'Overclocked. The rig burns out.',
          '#ff7a8a',
        );
      },
    });
  }
}

/** Sgt. Clamp's dare, as the fights go by. */
export function dareStart(sc: GameScene) {
  if (sc.dare && sc.dare.state === 'set') {
    sc.dare.state = 'live';
    sc.toast('DARE ON: do not get hit', '#b4c065');
  }
}
export function dareHit(sc: GameScene) {
  if (sc.dare && sc.dare.state === 'live') {
    sc.dare.state = 'lost';
    sc.toast('Dare lost. Sgt. Clamp will hear of this.', '#ff7a8a');
  }
}
export function dareEnd(sc: GameScene, r: Room, x: number, y: number) {
  const d = sc.dare;
  if (!d || d.state === 'set') return;
  sc.dare = null;
  if (d.state !== 'live') return;
  sfx('legendary');
  sc.banner('DARE WON', 'Not a scratch. Sgt. Clamp sends a chest.', '#b4c065');
  if (r.type === 'boss') sc.spawnChest(x, y - 36, 'epic', true);
  else sc.spawnChest(x + 34, y - 8, 'rare', true);
}

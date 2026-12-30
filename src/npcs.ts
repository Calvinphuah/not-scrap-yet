// The few you can meet in the factory. Each one has its own deal.
// They are rare: a level hides one in a fight room only some of the time, and never the same one twice in a run.
// They come out once the room is clear.

import { GUNS, D, RARITY_UP, TILE, pickVisitor } from './data.js';
import { sfx } from './audio.js';
import { markFound } from './book.js';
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
  clamp: { name: 'SGT. CLAMP', color: '#b4c065', hello: 'Sgt. Clamp: "You call that a fight? I have a dare for you."' },
  rust: { name: 'RUST', color: '#f5b680', hello: 'Rust: "Let me look at that gun. I can do better."' },
  cell: { name: 'LOCKED UNIT', color: '#f4ead2', hello: 'A voice from a cage: "Hey! Have you got a key?"' },
};

/** A dare from Sgt. Clamp: clear the next room without being hit. */
export interface Dare {
  state: 'set' | 'live' | 'lost';
}

/** Decides whether anyone is on this level, and which room they hide in. Called once when the level is built. */
export function placeVisitors(sc: GameScene) {
  const rooms = sc.level.rooms.filter((r) => r.type === 'combat');
  const id = rooms.length ? pickVisitor(sc.rng, sc.floor, sc.met) : null;
  sc.visitorNow = id;
  if (id) rooms[Math.floor(sc.rng() * rooms.length)].visitor = id;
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
  sc.tweens.add({ targets: spr, scaleY: 0.95, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  sc.time.delayedCall(900, () => sc.toast(def.hello, def.color));
  const say = (line: string) => {
    // (each word gets its capital back: it used to say "Sgt. clamp")
    const name = def.name.toLowerCase().replace(/(^|\s)[a-z]/g, (ch) => ch.toUpperCase());
    sc.toast(name + ': "' + line + '"', def.color);
    sc.tweens.add({ targets: spr, y: y - 3, duration: 90, yoyo: true });
  };
  const deny = (line: string) => {
    say(line);
    sfx('deny');
  };
  let used = 0,
    talk = 0;
  const base = { x, y: y - 8, r: 22, color: def.color };

  if (id === 'clamp') {
    // a dare: the next room without a scratch
    sc.addInteract({
      ...base,
      // once the dare is over he stops offering it: he talks about how it went. A lost dare gets one more try.
      label: () =>
        (sc.dare && sc.dare.state !== 'lost') || sc.dareLast === 'won' || used >= 2
          ? 'Talk to Sgt. Clamp'
          : sc.dareLast === 'lost'
            ? 'Ask Sgt. Clamp for one more try'
            : 'Take the dare: clear the next room without a scratch',
      use: () => {
        const pick = (lines: string[]) => say(lines[talk++ % lines.length]);
        if (sc.dare && sc.dare.state !== 'lost') return say('The dare is on. Next room. Not a scratch.');
        if (sc.dareLast === 'won')
          return pick([
            'Not a scratch. I have seen worse. Most of them, in fact.',
            'Clean work. Do not let it go to your head.',
            'You earned that chest. Now earn the next room.',
          ]);
        if (used >= 2)
          return pick([
            'Two tries is plenty. Dismissed.',
            'You got hit. It happens. To you, mostly.',
            'Keep moving next time. Standing still is how you get scrapped.',
          ]);
        used++;
        sc.dare = { state: 'set' };
        sfx('whistle');
        say(
          sc.dareLast === 'lost'
            ? 'One more. Not a scratch this time. Move!'
            : 'Next room, not one scratch, and a chest is yours. Move!',
        );
      },
    });
  } else if (id === 'rust') {
    // rebuilds the gun in your hands into a better one. He says what you would get first, and only a second
    // press does it. The offer for a gun stays the same, so asking again is not a free reroll.
    const offers: Record<string, string | null> = {};
    const offer = (): string | null => {
      const g = pl.gun;
      if (offers[g.id] === undefined || (offers[g.id] && pl.has(offers[g.id]!))) {
        const want = RARITY_UP[GUNS[g.id].rarity],
          pool = Object.keys(GUNS).filter((k) => GUNS[k].rarity === want && !pl.has(k));
        offers[g.id] = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
      }
      return offers[g.id];
    };
    let askedFor = '',
      askedAt = 0;
    const asked = () => askedFor === pl.gun.id && sc.time.now - askedAt < 9000;
    sc.addInteract({
      ...base,
      label: () => {
        if (used) return 'Talk to Rust';
        const mine = GUNS[pl.gun.id];
        if (mine.rarity === 'starter') return 'Hold another gun for Rust to look at';
        const to = asked() && offer();
        return to ? 'Yes, trade ' + mine.name + ' for ' + GUNS[to].name : 'Ask Rust about your ' + mine.name;
      },
      use: () => {
        if (used) return say('One rebuild per customer. Go and use it.');
        const mine = GUNS[pl.gun.id];
        if (mine.rarity === 'starter') return deny('Not the Sparkplug. Never the Sparkplug. Show me another.');
        if (pl.gun.out) return deny('Catch it first.');
        const to = offer();
        if (!to) return deny('Nothing I can add to that one.');
        if (!asked()) {
          askedFor = pl.gun.id;
          askedAt = sc.time.now;
          sfx('swap');
          sc.fx.icon(x, y - 44, 'gun_' + to, 2);
          return say(
            'I can turn your ' + mine.name + ' into a ' + GUNS[to].name + '. You will not get the old one back. Deal?',
          );
        }
        if (sc.time.now - askedAt < 350) return; // one press must not ask and agree
        used = 1;
        const lvl = pl.gun.lvl || 0;
        pl.guns[pl.cur] = { id: to, clip: pl.clipSize(to), ammo: GUNS[to].ammo, lvl };
        markFound('guns', to);
        pl.dropCombos();
        pl.checkCombos();
        sfx('legendary');
        sc.fx.sparks(pl.x, pl.y - 8, 0xf5b680, 14);
        sc.banner(GUNS[to].name.toUpperCase(), 'Rust rebuilt your gun. ' + GUNS[to].desc, '#f5b680', 'gun_' + to);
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
    sc.dareLast = 'lost';
    sc.toast('Dare lost. Sgt. Clamp will hear of this.', '#ff7a8a');
  }
}
export function dareEnd(sc: GameScene, r: Room, x: number, y: number) {
  const d = sc.dare;
  if (!d || d.state === 'set') return;
  sc.dare = null;
  if (d.state !== 'live') return;
  sc.dareLast = 'won';
  sfx('legendary');
  sc.banner('DARE WON', 'Not a scratch. Sgt. Clamp sends a chest.', '#b4c065');
  if (r.type === 'boss') sc.spawnChest(x, y - 36, 'epic', true);
  else sc.spawnChest(x + 34, y - 8, 'rare', true);
}

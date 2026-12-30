// The ending: the robot runs out of the front gate and keeps running until the sun comes up.
// It is drawn on the UI scene (960 x 540 screen pixels) in chunky blocks, to match the pixel art.

import type Phaser from 'phaser';
import { ptext } from './ptext.js';
import { sfx } from './audio.js';

const W = 960,
  H = 540,
  GROUND = 408,
  PX = 4; // size of one "pixel" of the scene

const NIGHT = [0x090c16, 0x0e1324, 0x151c36, 0x1f2446, 0x2c2a54, 0x3a3060];
const DAWN = [0x26386a, 0x4a5490, 0x8a6a98, 0xd07a78, 0xf5a060, 0xffd080];
const RUN_END = 7.6; // the robot stops here
const TOTAL = 11.6;

function mix(a: number, b: number, t: number): number {
  const ch = (s: number) => {
    const x = (a >> s) & 255,
      y = (b >> s) & 255;
    return Math.round(x + (y - x) * t);
  };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Height of the far hills at a world position, in blocks. */
const hill = (x: number) => 14 + Math.sin(x * 0.011) * 7 + Math.sin(x * 0.031 + 2) * 4 + Math.sin(x * 0.0043) * 9;

export interface EscapeOptions {
  /** the robot's number, for the one line under the title */
  unit: number;
  /** pets that run along, as item ids */
  pets: string[];
  /** locked units you let out on the way: they run out behind you */
  freed: number;
  done: () => void;
}

/** Plays the escape. Returns a function that skips to the end of it. */
export function playEscape(scene: Phaser.Scene, opts: EscapeOptions): () => void {
  const c = scene.add.container(0, 0).setDepth(108);
  const sky = scene.add.graphics(),
    far = scene.add.graphics(),
    factory = scene.add.graphics(),
    lights = scene.add.graphics(),
    ground = scene.add.graphics();
  const bot = scene.add
    .image(300, GROUND + 6, 'atlas', 'bot0')
    .setOrigin(0.5, 1)
    .setScale(6);
  const pets = opts.pets.map((id) => scene.add.image(0, 0, 'atlas', 'it_' + id).setScale(4));
  const others = Array.from({ length: Math.min(4, opts.freed) }, () =>
    scene.add.image(0, 0, 'atlas', 'npc_cell').setOrigin(0.5, 1).setScale(4),
  );
  const logo = scene.add.image(W / 2, 150, 'logo').setAlpha(0);
  const free = ptext(scene, W / 2, 232, 'Unit ' + String(opts.unit).padStart(2, '0') + ' made it out.', {
    px: 2,
    color: '#ffe9b0',
  })
    .setOrigin(0.5)
    .setAlpha(0);
  const skip = ptext(scene, W - 16, H - 14, 'Click to skip', { color: '#b9c5d9' })
    .setOrigin(1, 1)
    .setAlpha(0.7);
  c.add([sky, far, factory, lights, ground, ...others, ...pets, bot, logo, free, skip]);

  // the factory is drawn once and then slides away to the left
  const F = factory;
  F.fillStyle(0x0b0e18, 1).fillRect(-600, 150, 960, GROUND - 150); // the wall
  F.fillStyle(0x141a2a, 1).fillRect(-600, 150, 960, PX * 2);
  for (const [x, h, w] of [
    [-420, 120, 44],
    [-250, 170, 36],
    [-60, 90, 52],
    [150, 140, 40],
  ]) {
    F.fillStyle(0x0b0e18, 1).fillRect(x, 150 - h, w, h);
    F.fillStyle(0x1b2236, 1).fillRect(x - PX, 150 - h, w + PX * 2, PX * 2);
    F.fillStyle(0x7a2a2a, 1).fillRect(x, 150 - h + PX * 4, w, PX * 2); // hazard band
  }
  for (let row = 0; row < 4; row++)
    for (let i = 0; i < 20; i++) {
      if ((i * 7 + row * 3) % 5 === 0) continue;
      F.fillStyle((i + row) % 4 === 0 ? 0xffb85a : 0x3a4a6a, 1).fillRect(-560 + i * 44, 186 + row * 44, 20, 12);
    }
  // the gate: an open doorway with light spilling out
  F.fillStyle(0x1b2236, 1).fillRect(232, 276, 112, GROUND - 276);
  F.fillStyle(0xffd080, 1).fillRect(244, 292, 88, GROUND - 292);
  F.fillStyle(0xfff3c8, 1).fillRect(260, 310, 56, GROUND - 310);
  for (let i = 0; i < 7; i++) F.fillStyle(i % 2 ? 0x12161f : 0xf5b33c, 1).fillRect(232 + i * 16, 264, 16, 12);

  let t = 0,
    scroll = 0,
    over = false,
    lastStep = -1,
    looked = false,
    shown = false;

  const draw = () => {
    const dawn = clamp01((t - 1.5) / 7);
    // sky in flat bands, from night to sunrise
    sky.clear();
    const band = GROUND / NIGHT.length;
    for (let i = 0; i < NIGHT.length; i++)
      sky.fillStyle(mix(NIGHT[i], DAWN[i], dawn), 1).fillRect(0, Math.floor(i * band), W, Math.ceil(band));
    for (let i = 0; i < 46; i++) {
      const tw = 0.5 + 0.5 * Math.sin(t * 2 + i * 1.7);
      sky.fillStyle(0xffffff, (1 - dawn) * (0.35 + 0.5 * tw)).fillRect((i * 211) % W, (i * 97) % 250, PX / 2, PX / 2);
    }
    // the sun comes up behind the hills
    const sy = GROUND + 30 - dawn * 190;
    for (let r = -9; r <= 9; r++) {
      const half = Math.round(Math.sqrt(81 - r * r));
      sky.fillStyle(0xfff0b0, 1).fillRect(720 - half * PX, sy + r * PX, half * PX * 2, PX);
    }
    sky.fillStyle(0xffe6a0, 0.12 * dawn).fillRect(0, GROUND - 150, W, 150);
    // far hills
    far.clear();
    far.fillStyle(mix(0x0d1120, 0x3a3560, dawn), 1);
    for (let x = 0; x < W; x += PX * 2) {
      const h = Math.round(hill(x + scroll * 0.12)) * PX;
      far.fillRect(x, GROUND - h, PX * 2, h);
    }
    // factory and its alarm lights
    const fx = 96 - scroll * 0.42;
    factory.x = lights.x = fx;
    lights.clear();
    const on = Math.floor(t * 3) % 2 === 0;
    for (const x of [-430, -70, 140, 250, 322])
      lights.fillStyle(0xff3a4a, on ? 1 : 0.2).fillRect(x, x > 200 ? 252 : 128, PX * 3, PX * 2);
    if (on) lights.fillStyle(0xff3a4a, 0.06).fillRect(-600, 100, 960, GROUND - 100);
    for (let i = 0; i < 4; i++) {
      // smoke from the tallest stack
      const k = (t * 0.35 + i / 4) % 1;
      lights.fillStyle(0x2a3044, 0.7 * (1 - k)).fillRect(-250 + k * 70, -30 - k * 110, 20 + k * 36, 16 + k * 20);
    }
    // ground: a road with markings and scrap heaps that rush past
    ground.clear();
    ground.fillStyle(mix(0x07090f, 0x1c1a2c, dawn), 1).fillRect(0, GROUND, W, H - GROUND);
    ground.fillStyle(mix(0x1a2030, 0x54486a, dawn), 1).fillRect(0, GROUND, W, PX);
    for (let i = 0; i < 8; i++) {
      const x = ((((i * 160 - scroll) % 1280) + 1280) % 1280) - 160;
      ground.fillStyle(mix(0x2a3248, 0x6a5a78, dawn), 1).fillRect(x, GROUND + 44, 72, PX * 2);
      const hx = ((((i * 290 + 120 - scroll * 1.5) % 1740) + 1740) % 1740) - 240;
      ground.fillStyle(0x05070c, 1);
      ground.fillRect(hx, H - 44, 150, 44);
      ground.fillRect(hx + 28, H - 68, 86, 24);
      ground.fillRect(hx + 56, H - 84, 30, 16);
    }
  };

  const tick = (_time: number, delta: number) => {
    if (over) return;
    const dt = Math.min(delta, 50) / 1000;
    t += dt;
    // speed up out of the gate, run, then slow to a stop on the road
    const speed = 300 * clamp01(t / 0.9) * clamp01((RUN_END - t) / 1.6);
    scroll += speed * dt;
    const running = speed > 24;
    const step = Math.floor(t * 11) % 4;
    bot.x = 300 + 150 * clamp01(t / 2.2);
    bot.y = GROUND + 6 - (running && step % 2 ? PX : 0);
    bot.setFrame(running ? 'bot' + step : t % 1.1 < 0.55 ? 'bot_i0' : 'bot_i1');
    if (running && step !== lastStep && step % 2 === 1 && t > 0.3) sfx('tick');
    lastStep = step;
    // stop, look back at the factory once, then face the sunrise
    bot.setFlipX(t > RUN_END + 0.5 && t < RUN_END + 1.9);
    if (t > RUN_END + 0.5 && !looked) {
      looked = true;
      sfx('door');
    }
    // the units you freed come out of the gate after you, and stop a little way behind
    others.forEach((o, i) => {
      const lag = clamp01((t - 1.2 - i * 0.5) / (RUN_END - 1.6));
      o.x = -40 + (240 - i * 60) * lag;
      o.y = GROUND + 6 - Math.abs(Math.sin(t * 13 + i * 2)) * (lag < 1 ? 5 : 0);
    });
    pets.forEach((p, i) => {
      const flies = /drone|magpie/.test(p.frame.name);
      const lag = clamp01((t - 0.4 - i * 0.25) / 2.2);
      p.x = 230 - i * 60 + 150 * lag - (running ? 0 : -30);
      p.y = (flies ? GROUND - 96 : GROUND - 10) + Math.sin(t * (flies ? 4 : 14) + i) * (running || flies ? 6 : 1);
    });
    if (t > RUN_END + 2.1 && !shown) {
      shown = true;
      sfx('win');
      scene.tweens.add({ targets: logo, alpha: 1, y: 140, duration: 700, ease: 'Cubic.easeOut' });
      scene.tweens.add({ targets: free, alpha: 1, duration: 700, delay: 500 });
    }
    draw();
    if (t >= TOTAL) finish();
  };

  const finish = () => {
    if (over) return;
    over = true;
    scene.events.off('update', tick);
    skip.setVisible(false);
    scene.tweens.add({ targets: c, alpha: 0, duration: 450, onComplete: () => c.destroy() });
    opts.done();
  };

  draw();
  scene.events.on('update', tick);
  c.setAlpha(0);
  scene.tweens.add({ targets: c, alpha: 1, duration: 500 });
  return () => {
    if (t > 1) finish();
  };
}

// The other ending: the robot went back down, beat the Scrap King, and sits where he sat.
// The crown lands a little too big, and the units he kept light up, one by one, and stand.
// Drawn on the UI scene (960 x 540 screen pixels) in chunky blocks, like the escape.

import type Phaser from 'phaser';
import { ptext, logoTexture } from './ptext.js';
import { sfx } from './audio.js';

const W = 960,
  H = 540,
  GROUND = 420,
  PX = 4;
const SIT = 2.6, // the robot is on the seat
  CROWN = 3.6, // the crown lands
  WAKE = 4.7, // the first eyes light
  STAND = 7.4, // they get up
  TITLE = 8.6,
  TOTAL = 12.4;

/** The scrapped units are your model, but no two wore the same: a little rust, moss or soot on each. */
export const HUSK_TINTS = [0xffffff, 0xf2d8b8, 0xd4e4c8, 0xd8d4ec, 0xeccfc4];

const kindOf = (i: number) => 'abac'[(i * 7) % 4];
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export interface ThroneOptions {
  unit: number;
  done: () => void;
}

/** Plays the throne ending. Returns a function that skips to the end of it. */
export function playThrone(scene: Phaser.Scene, opts: ThroneOptions): () => void {
  const c = scene.add.container(0, 0).setDepth(108);
  const back = scene.add.graphics(),
    light = scene.add.graphics();
  const seat = scene.add
    .image(W / 2, GROUND + 8, 'atlas', 'throne')
    .setOrigin(0.5, 1)
    .setScale(6);
  const bot = scene.add
    .image(-40, GROUND + 6, 'atlas', 'bot0')
    .setOrigin(0.5, 1)
    .setScale(6);
  const crown = scene.add
    .image(W / 2, -40, 'atlas', 'crown')
    .setScale(6)
    .setVisible(false);
  // the units he kept: two rows on each side of the seat
  const spots: [number, number][] = [];
  for (let i = 0; i < 5; i++) {
    spots.push([W / 2 - 190 - i * 64, GROUND + 10 + (i % 2) * 34]);
    spots.push([W / 2 + 190 + i * 64, GROUND + 10 + ((i + 1) % 2) * 34]);
  }
  const husks = spots.map(([x, y], i) =>
    scene.add
      .image(x, y, 'atlas', 'husk0' + kindOf(i))
      .setOrigin(0.5, 1)
      .setScale(4)
      .setFlipX(i % 2 === 1)
      .setTint(HUSK_TINTS[(i * 3) % HUSK_TINTS.length]),
  );
  husks.sort((a, b) => a.y - b.y);
  logoTexture(
    scene,
    'logo_yard',
    'NOT SCRAP',
    6,
    ['#fff6c8', '#ffe79a', '#ffd76a', '#ffc93c', '#f0a82a', '#c98a1e', '#8a5a12'],
    ['#fffbe6', '#4a300a', '#6e4a10'],
  );
  const logo = scene.add.image(W / 2, 74, 'logo_yard').setAlpha(0);
  const line = ptext(
    scene,
    W / 2,
    130,
    'Unit ' + String(opts.unit).padStart(2, '0') + ' went back.  Nobody gets scrapped again.',
    { px: 2, color: '#ffe9b0' },
  )
    .setOrigin(0.5)
    .setAlpha(0);
  const skip = ptext(scene, W - 16, H - 14, 'Click to skip', { color: '#b9c5d9' })
    .setOrigin(1, 1)
    .setAlpha(0.7);
  c.add([back, light, seat, ...husks, bot, crown, logo, line, skip]);

  // the yard: dark heaps against a darker wall, drawn once
  back.fillStyle(0x07090f, 1).fillRect(0, 0, W, H);
  back.fillStyle(0x0c1019, 1).fillRect(0, 150, W, GROUND - 150);
  for (let i = 0; i < 9; i++) {
    const x = i * 120 - 40 + ((i * 53) % 30),
      h = 70 + ((i * 97) % 90);
    back.fillStyle(0x111624, 1);
    back.fillRect(x, GROUND - h, 150, h);
    back.fillRect(x + 30, GROUND - h - 28, 86, 28);
    back.fillRect(x + 58, GROUND - h - 44, 30, 16);
    back.fillStyle(0x182034, 1).fillRect(x, GROUND - h, 150, PX);
  }
  back.fillStyle(0x10131c, 1).fillRect(0, GROUND, W, H - GROUND);
  back.fillStyle(0x232a3c, 1).fillRect(0, GROUND, W, PX);
  for (let i = 0; i < 24; i++)
    back.fillStyle(0x1a2030, 1).fillRect((i * 173) % W, GROUND + 12 + ((i * 59) % 96), 28 + ((i * 31) % 40), PX);

  let t = 0,
    over = false,
    lastStep = -1,
    landed = false,
    lit = 0,
    stood = false,
    shown = false;

  const tick = (_time: number, delta: number) => {
    if (over) return;
    const dt = Math.min(delta, 50) / 1000;
    t += dt;
    // walk in, climb on, turn round
    const walk = clamp01(t / (SIT - 0.5));
    const step = Math.floor(t * 9) % 4;
    if (t < SIT - 0.5) {
      bot.x = -40 + (W / 2 + 40) * walk;
      bot.y = GROUND + 6 - (step % 2 ? PX : 0);
      bot.setFrame('bot' + step);
      if (step !== lastStep && step % 2 === 1) sfx('tick');
      lastStep = step;
    } else {
      const hop = clamp01((t - (SIT - 0.5)) / 0.5);
      bot.x = W / 2;
      bot.y = GROUND + 6 - 76 * hop - Math.sin(hop * Math.PI) * 30;
      bot.setFrame(t % 1.3 < 0.65 ? 'bot_i0' : 'bot_i1');
    }
    // the crown falls, bounces once, and settles a little crooked
    if (t > CROWN - 0.7) {
      const fall = clamp01((t - (CROWN - 0.7)) / 0.7),
        bounce = t > CROWN ? Math.max(0, Math.sin((t - CROWN) * 9)) * 14 * Math.max(0, 1 - (t - CROWN) * 1.6) : 0;
      crown.setVisible(true);
      crown.x = W / 2 + 2;
      crown.y = -40 + (bot.y - 96 + 40) * fall * fall - bounce;
      crown.rotation = t > CROWN ? 0.14 : 0;
      if (t >= CROWN && !landed) {
        landed = true;
        sfx('clank');
      }
    }
    // eyes light, from the seat outwards
    const want = Math.min(husks.length, Math.floor((t - WAKE) / 0.2) + 1);
    if (t > WAKE && lit < want) {
      const order = husks.slice().sort((a, b) => Math.abs(a.x - W / 2) - Math.abs(b.x - W / 2));
      order[lit].setFrame('husk1' + order[lit].frame.name.slice(-1));
      lit++;
      sfx('tick');
    }
    if (t > STAND) {
      if (!stood) {
        stood = true;
        sfx('jackpot');
      }
      husks.forEach((h, i) => {
        h.setFrame('husk2' + h.frame.name.slice(-1));
        h.setOrigin(0.5, 1 + Math.abs(Math.sin(t * 7 + i * 1.3)) * 0.12);
      });
    }
    // the yard warms up as they wake
    light.clear();
    const warm = clamp01((t - WAKE) / 3.4);
    light.fillStyle(0xffc060, 0.1 * warm).fillRect(0, 0, W, H);
    light.fillStyle(0xffe0a0, 0.05 + 0.07 * warm).fillRect(W / 2 - 140, 0, 280, GROUND); // the shaft above the seat
    if (t > TITLE && !shown) {
      shown = true;
      sfx('win');
      scene.tweens.add({ targets: logo, alpha: 1, y: 66, duration: 700, ease: 'Cubic.easeOut' });
      scene.tweens.add({ targets: line, alpha: 1, duration: 700, delay: 500 });
    }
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

  scene.events.on('update', tick);
  c.setAlpha(0);
  scene.tweens.add({ targets: c, alpha: 1, duration: 500 });
  return () => {
    if (t > 1) finish();
  };
}

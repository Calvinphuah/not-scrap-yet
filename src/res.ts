// How finely the game is drawn. Everything is laid out on a 960 x 540 grid. On most screens that grid is
// drawn twice as fine and then fitted to the window, so letters and pixels keep even edges at any window size.
// A computer that cannot keep up goes back to the plain grid by itself.
import type Phaser from 'phaser';
import { VIEW_H, VIEW_W } from './data.js';

/** the player can switch the finer drawing off in Settings. (Read before RES below is worked out.) */
let sharp = true;
try {
  sharp = localStorage.getItem('scrapvault.sharp') !== '0';
} catch {
  /* storage may be off */
}
/** drawn dots per grid pixel: 1 or 2 */
export let RES = wanted();
/** set when this computer turned out too slow for the finer drawing */
let slow = false;
/** set when it is still slow on the plain grid: the dark screen edges and the lamp light on the floor go */
export let lite = new URLSearchParams(window.location.search).get('lite') === '1';
const cams = new Map<Phaser.Cameras.Scene2D.Camera, number>();

/** width of the picture on the real screen, in real dots */
function realWidth(): number {
  return Math.min(window.innerWidth, (window.innerHeight * VIEW_W) / VIEW_H) * (window.devicePixelRatio || 1);
}
function wanted(): 1 | 2 {
  // for tests: ?debug&res=1 or ?debug&res=2
  const q = new URLSearchParams(window.location.search);
  if (q.has('debug') && q.has('res')) return q.get('res') === '2' ? 2 : 1;
  return sharp && realWidth() > VIEW_W * 1.1 ? 2 : 1;
}

/** Every scene calls this once: its camera then shows the 960 x 540 grid (or the world, `zoom` times bigger). */
export function fitCamera(scene: Phaser.Scene, zoom = 1) {
  const cam = scene.cameras.main;
  if (zoom === 1) cam.setOrigin(0, 0); // the grid starts in the top left corner
  cams.set(cam, zoom);
  cam.setZoom(zoom * RES);
  scene.events.once('shutdown', () => cams.delete(cam));
}

/** A pointer position (or distance) in real dots, on the 960 x 540 grid. */
export function grid(v: number): number {
  return v / RES;
}

function apply(game: Phaser.Game, res: 1 | 2) {
  if (res !== RES) {
    RES = res;
    game.scale.setGameSize(VIEW_W * res, VIEW_H * res);
    for (const [cam, zoom] of cams) cam.setZoom(zoom * res);
  }
  // hard pixels when the picture fits the screen evenly, soft fitting when it does not
  const k = realWidth() / (VIEW_W * RES),
    even = Math.abs(k - Math.round(k)) < 0.02;
  game.canvas.style.imageRendering = even || RES === 1 ? 'pixelated' : 'auto';
}

export const sharpOn = (): boolean => sharp;
/** Settings: finer drawing when the computer keeps up (true), or never (false). */
export function setSharp(game: Phaser.Game, on: boolean) {
  sharp = on;
  slow = false;
  try {
    localStorage.setItem('scrapvault.sharp', on ? '1' : '0');
  } catch {
    /* storage may be off */
  }
  apply(game, wanted());
}

/** Follows the window size, and steps down if the game runs slowly for a while. */
export function watchRes(game: Phaser.Game) {
  apply(game, RES as 1 | 2);
  window.addEventListener('resize', () => apply(game, slow ? 1 : wanted()));
  let t0 = performance.now(),
    frames = 0,
    bad = 0,
    before = 0,
    top = 0, // the fastest this screen has shown the game: its refresh rate, more or less
    beforeGame = false,
    low = 0,
    liteBefore = 0,
    liteDone = lite,
    done = false;
  // tests keep the full picture unless they ask: ?debug&lite=auto
  const q = new URLSearchParams(window.location.search),
    liteAuto = !q.has('debug') || q.get('lite') === 'auto';
  game.events.on('poststep', () => {
    if (done && (liteDone || !liteAuto)) return;
    frames++;
    const now = performance.now(),
      dt = now - t0;
    if (dt < 2500) return;
    const fps = (frames * 1000) / dt;
    t0 = now;
    frames = 0;
    // a hidden tab, or a stop of the whole page, says nothing about speed
    if (document.hidden || dt > 4000) {
      bad = 0;
      return;
    }
    top = Math.max(top, fps);
    const inGame = game.scene.isActive('Game');
    // still well under what this screen can show, on the plain grid, in a room: drop the two soft layers
    // (A screen or a battery saver that caps the speed gains nothing from it: then they come back, for good.)
    if (liteAuto && !liteDone && RES === 1 && inGame) {
      if (lite) {
        liteDone = true;
        if (fps < liteBefore * 1.08) {
          lite = false;
          game.events.emit('lite');
        }
      } else {
        low = fps < 45 ? low + 1 : 0;
        if (low >= 2) {
          liteBefore = fps;
          lite = true;
          game.events.emit('lite');
        }
      }
    }
    if (done) return;
    if (before) {
      // we stepped down: did it help? If not, the screen or battery saver is the limit, so go back.
      // (Only judged within one screen: the title and a fight cannot be compared. Then plain drawing stays.)
      done = true;
      if (inGame === beforeGame && fps < before * 1.1 && sharp) {
        slow = false;
        apply(game, wanted());
      }
      return;
    }
    // a healthy game runs as fast as the screen shows it, 60 a second or more: clearly under that is worth a try
    // without. The title screen counts too, so a slow computer is usually sorted out before the first room.
    bad = RES === 2 && fps < Math.max(54, top * 0.9) ? bad + 1 : 0;
    if (bad >= 2) {
      before = fps;
      beforeGame = inGame;
      slow = true;
      apply(game, 1);
    }
  });
}

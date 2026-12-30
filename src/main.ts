import '@fontsource/tiny5/latin-400.css';
import './style.css';
import './keyboard.js'; // first, so the key listener is in place before anything else
import './focus.js';
import Phaser from 'phaser';
import { VIEW_W, VIEW_H } from './data.js';
import { BootScene, TitleScene } from './scenes.js';
import { GameScene } from './game.js';
import { UIScene } from './ui.js';
import { initAudio, setSong, setIntensity, audioPeak, audioBands, SONG_IDS } from './audio.js';
import { endFrame, onAnyKey } from './keys.js';
import { RES, watchRes } from './res.js';

window.__debug = new URLSearchParams(window.location.search).has('debug');
const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: VIEW_W * RES,
  height: VIEW_H * RES,
  backgroundColor: '#0a0d14',
  pixelArt: true,
  roundPixels: false,
  disableContextMenu: true,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  render: { powerPreference: 'high-performance' },
  fps: { smoothStep: true },
  scene: [BootScene, TitleScene, GameScene, UIScene],
});
// test hook: only with ?debug in the address, so the game object is not left on the page for everyone
if (window.__debug) {
  window.__game = game;
  (window as unknown as Record<string, unknown>).__audio = { setSong, setIntensity, audioPeak, audioBands, SONG_IDS };
}

// Browsers only allow sound after a real click, tap or key press.
for (const ev of ['pointerup', 'touchend', 'click']) window.addEventListener(ev, initAudio, { passive: true });
onAnyKey(initAudio);
game.events.once('ready', () => watchRes(game));
// key presses last one frame
game.events.on('poststep', endFrame);
// click the game so the keyboard goes to it
window.addEventListener('pointerdown', () => {
  try {
    window.focus();
  } catch {
    /* focus can be refused inside some frames: the game still works */
  }
});

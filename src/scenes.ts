import Phaser from 'phaser';
// Boot (draws the art, waits for the pixel font) and the title screen.
import { VIEW_W, VIEW_H } from './data.js';
import { buildArt } from './art.js';
import { initAudio, sfx, setSong, setIntensity } from './audio.js';
import { loadRun, setSandbox } from './save.js';
import { bookLine, openBook } from './bookui.js';
import { HUSK_TINTS } from './throne.js';
import type { BookView } from './bookui.js';
import { ptext, initFont, logoTexture } from './ptext.js';
import { fitCamera, grid } from './res.js';
import { onAnyKey, moveName, keyName, isKey } from './keys.js';
import { padJust } from './input.js';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }
  create() {
    buildArt(this);
    const fonts = document.fonts && document.fonts.load ? document.fonts.load('8px "Tiny5"') : Promise.resolve();
    const wait = new Promise((res) => setTimeout(res, 2500));
    Promise.race([fonts, wait])
      .catch(() => {})
      .then(() => {
        initFont();
        this.scene.start('Title');
      });
  }
}

export class TitleScene extends Phaser.Scene {
  constructor() {
    super('Title');
  }
  create() {
    setSong('title');
    setIntensity(0);
    const W = VIEW_W,
      H = VIEW_H;
    fitCamera(this);
    this.input.setDefaultCursor('default');
    this.cameras.main.setBackgroundColor('#0a0d14');

    // backdrop: a strip of vault wall and floor
    const T = 48;
    for (let x = 0; x < W / T + 1; x++) {
      const face = 8 + (x % 5 === 2 ? 2 : x % 7 === 4 ? 1 : 0);
      this.add
        .image(x * T, 210, 'tiles', 't' + face)
        .setOrigin(0)
        .setScale(3);
      for (let y = 0; y < 6; y++) {
        const idx = (x * 7 + y * 3) % 23 === 0 ? 3 : (x + y * 5) % 9 === 0 ? 2 : (x * 3 + y) % 13 === 0 ? 4 : 0;
        this.add
          .image(x * T, 258 + y * T, 'tiles', 't' + idx)
          .setOrigin(0)
          .setScale(3);
      }
      this.add
        .image(x * T, 258, 'tiles', 't28')
        .setOrigin(0)
        .setScale(3);
    }
    for (const lx of [150, 480, 810]) {
      this.add.image(lx, 234, 'atlas', 'lamp').setScale(3);
      const g = this.add.image(lx, 240, 'glow').setBlendMode('ADD').setTint(0xffb050).setScale(5).setAlpha(0.45);
      this.add.image(lx, 300, 'glow').setBlendMode('ADD').setTint(0xff9a40).setScale(8, 4).setAlpha(0.14);
      this.tweens.add({ targets: g, alpha: 0.32, duration: 900 + lx, yoyo: true, repeat: -1 });
    }
    const dark = this.add.graphics();
    dark.fillStyle(0x0a0d14, 1).fillRect(0, 0, W, 207);
    dark.fillGradientStyle(0x0a0d14, 0x0a0d14, 0x0a0d14, 0x0a0d14, 0, 0, 0.9, 0.9).fillRect(0, 380, W, 160);

    // the title remembers how your runs ended
    let outOnce = false,
      crowned = false;
    try {
      outOnce = !!localStorage.getItem('scrapvault.won');
      crowned = !!localStorage.getItem('scrapvault.king');
    } catch (e) {
      /* ignore */
    }

    // cast
    const cast = (frame: string, x: number, y: number, s: number, flip?: boolean) => {
      this.add.image(x, y + 4, 'atlas', 'shadow').setScale(s * 0.9, s * 0.8);
      const im = this.add.image(x, y, 'atlas', frame).setOrigin(0.5, 1).setScale(s).setFlipX(!!flip);
      return im;
    };
    const bot = cast('bot_i0', 250, 372, 6);
    const gun = this.add.image(276, 334, 'atlas', 'gun_sparkplug').setScale(6).setOrigin(0.25, 0.5);
    this.tweens.add({ targets: [bot, gun], y: '-=5', duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    if (crowned) {
      // nobody is shooting any more: the crown is on, and the others are up and about
      // (so the gun is put away: held out, it looked as if it was pointed at them)
      gun.setVisible(false);
      bot.setFrame('bot_happy');
      // (so the gun is put away: held out, it looked as if it was pointed at them)
      gun.setVisible(false);
      bot.setFrame('bot_happy');
      const crown = this.add.image(246, 266, 'atlas', 'crown').setScale(4).setAngle(-8);
      this.tweens.add({ targets: crown, y: '-=5', duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      [560, 660, 760, 860].forEach((x, i) => {
        const h = cast('husk2' + 'abca'[i], x, 372, 5, true).setTint(HUSK_TINTS[i % HUSK_TINTS.length]);
        this.tweens.add({
          targets: h,
          y: '-=8',
          duration: 300,
          delay: i * 170,
          yoyo: true,
          repeat: -1,
          repeatDelay: 900,
        });
      });
    } else {
      // one of the others, switched off in the corner, once you know they are there
      if (outOnce) cast('husk0b', 96, 372, 5).setTint(0x8f9bb5);
      cast('scut0', 560, 372, 5, true);
      cast('spit0', 650, 368, 5, true);
      cast('boil0', 760, 372, 5, true);
      const dr = cast('drone0', 850, 322, 5, true);
      this.tweens.add({ targets: dr, y: '-=10', duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      for (const [bx, by] of [
        [430, 330],
        [470, 348],
        [512, 322],
      ]) {
        this.add.image(bx, by, 'glow').setBlendMode('ADD').setTint(0xff2d6d).setScale(1.6).setAlpha(0.7);
        this.add.image(bx, by, 'atlas', 'e_bullet').setScale(4);
      }
      this.add.image(338, 334, 'glow').setBlendMode('ADD').setTint(0xffb040).setScale(1.4).setAlpha(0.7);
      this.add.image(338, 334, 'atlas', 'b_bolt').setScale(4);
    }

    this.add.image(0, 0, 'vignette').setOrigin(0).setScale(2);

    // logo: chunky bevelled letters built from the pixel font
    logoTexture(this, 'logo', 'NOT SCRAP YET', 6);
    const logo = this.add.image(W / 2, 108, 'logo').setScale(2);
    this.tweens.add({ targets: logo, y: 104, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    ptext(
      this,
      W / 2,
      186,
      crowned
        ? 'The factory recycles nothing.  Not any more.'
        : outOnce
          ? 'The Spark is free.  Not everyone is.  Not yet.'
          : 'The factory recycles everything.  Not you.  Not yet.',
      { color: crowned ? '#ffd76a' : '#c9d2e3' },
    ).setOrigin(0.5);
    ptext(
      this,
      W / 2,
      470,
      outOnce && !crowned
        ? 'The others are still down there.  The lift at the gate goes both ways.'
        : 'Climb five levels.  Beat each boss to power its lift.  Reach the front gate.',
      { color: '#7ef4ff' },
    ).setOrigin(0.5);
    ptext(this, W - 12, H - 12, 'v1.0', { color: '#8492ab' }).setOrigin(1, 1);

    // a run left unfinished (a refresh, a closed tab) picks up at the start of its level
    setSandbox(false);
    const saved = loadRun();
    const start = ptext(
      this,
      W / 2,
      446,
      saved ? 'CLICK OR TAP TO CONTINUE  ·  LEVEL ' + saved.floor : 'CLICK OR TAP TO START',
      { px: 4, color: '#ffd76a' },
    ).setOrigin(0.5);
    this.tweens.add({ targets: start, alpha: 0.35, duration: 650, yoyo: true, repeat: -1 });
    let best = 0,
      won = false,
      unit = 0;
    try {
      best = +(localStorage.getItem('scrapvault.best') || 0);
      won = !!localStorage.getItem('scrapvault.won');
      unit = +(localStorage.getItem('scrapvault.unit') || 0);
    } catch (e) {
      /* ignore */
    }
    ptext(
      this,
      W / 2,
      494,
      moveName() +
        ' move  ·  Mouse aim  ·  Click shoot  ·  ' +
        keyName('roll') +
        ' roll  ·  ' +
        keyName('use') +
        ' use' +
        (best ? '      Best: level ' + best : '') +
        (unit ? '   ·   Units built: ' + unit : '') +
        (crowned ? '   ·   Nobody gets scrapped' : won ? '   ·   The Spark is free' : ''),
      { color: '#b9c5d9' },
    ).setOrigin(0.5);

    let going = false;
    const go = (creative = false) => {
      if (going) return;
      going = true;
      initAudio();
      sfx('get');
      this.cameras.main.fadeOut(300, 10, 13, 20);
      this.time.delayedCall(320, () =>
        this.scene.start(
          'Game',
          creative ? { floor: 1, creative: true } : saved ? { floor: saved.floor, carry: saved.carry } : { floor: 1 },
        ),
      );
    };
    // the collection book can be read from here: C, or a click on its line
    this.book = null;
    const openIt = () => {
      initAudio();
      sfx('tick');
      this.book = openBook(this, () => {
        this.book = null;
      });
    };
    const bookT = ptext(this, 12, H - 12, bookLine(), { color: '#7ef4ff' }).setOrigin(0, 1);
    // the test room: every gun, item and enemy, and nothing is kept
    const testT = ptext(this, bookT.width + 40, H - 12, 'T:  TEST ROOM', { color: '#8cf08a' }).setOrigin(0, 1);
    this.input.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
      const p = { x: grid(ptr.x), y: grid(ptr.y) };
      if (this.book) this.book.click(p.x, p.y);
      else if (p.y > H - 34 && p.x >= testT.x - 12 && p.x < testT.x + testT.width + 12) go(true);
      else if (p.x < bookT.width + 24 && p.y > H - 34) openIt();
      else go();
    });
    this.padGo = () => {
      off();
      go();
    };
    const off = onAnyKey((code) => {
      if (this.book || going) return;
      if (isKey('book', code)) return openIt();
      off();
      go(code === 'KeyT');
    });
    this.events.once('shutdown', off);
  }
  /** the collection book, while it is open */
  book: BookView | null = null;
  /** starts a run from the title screen (set once the screen is built) */
  padGo: (() => void) | null = null;
  override update() {
    if (this.book) this.book.update();
    // a controller can start the game too: A or Start
    else if ((padJust(0) || padJust(9)) && this.padGo) this.padGo();
  }
}

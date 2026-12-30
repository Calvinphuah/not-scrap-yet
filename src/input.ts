// Reads keyboard, mouse and gamepad into one simple state object.
import { grid } from './res.js';
import { down, hit, hitCode } from './keys.js';
import type Phaser from 'phaser';
import type { GameScene } from './game.js';

export interface TouchButton {
  id: string;
  x: number;
  y: number;
  r: number;
  label: string;
}
/** A pointer plus the time of the last press this class has already handled. */
type TouchPointer = Phaser.Input.Pointer & { __press?: number };

export class Input {
  holdFire: boolean;
  swapG: boolean;
  gadget: boolean;
  buttons: TouchButton[];
  tAim: Phaser.Input.Pointer | null;
  tMove: Phaser.Input.Pointer | null;
  aimY: number;
  aimX: number;
  select: number;
  swap: number;
  mute: boolean;
  pause: boolean;
  emp: boolean;
  use: boolean;
  reload: boolean;
  roll: boolean;
  fire: boolean;
  my: number;
  mx: number;
  aimAngle: number;
  fireJust: boolean;
  prevFire: boolean;
  prevPad: Record<number, boolean>;
  /** touches that landed since the last frame */
  taps: [number, number][] = [];
  prevRight: boolean;
  usingPad: boolean;
  touch: boolean;
  wheel: number;
  scene: GameScene;
  constructor(scene: GameScene) {
    this.scene = scene;
    scene.input.mouse!.disableContextMenu();
    this.wheel = 0;
    scene.input.on('wheel', (p: Phaser.Input.Pointer, o: Phaser.GameObjects.GameObject[], dx: number, dy: number) => {
      this.wheel += Math.sign(dy);
    });
    scene.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!p.wasTouch && !this.touch) this.usingPad = false;
    });
    this.usingPad = false;
    this.prevRight = false;
    this.prevPad = {};
    this.prevFire = false;
    this.fireJust = false;
    this.aimAngle = 0;
    this.mx = 0;
    this.my = 0;
    this.fire = false;
    this.roll = this.reload = this.use = this.emp = this.pause = this.mute = false;
    this.gadget = this.swapG = this.holdFire = false;
    this.swap = 0;
    this.select = -1;
    this.aimX = 0;
    this.aimY = 0;

    // touch: left thumb moves, right thumb aims and shoots, round buttons do the rest
    this.touch = false;
    this.tMove = null;
    this.tAim = null;
    this.buttons = [
      { id: 'roll', x: 896, y: 268, r: 38, label: 'ROLL' },
      { id: 'use', x: 808, y: 306, r: 30, label: 'USE' },
      { id: 'swap', x: 904, y: 180, r: 28, label: 'GUN' },
      { id: 'emp', x: 826, y: 214, r: 28, label: 'EMP' },
      { id: 'reload', x: 742, y: 262, r: 26, label: 'LOAD' },
      { id: 'gadget', x: 760, y: 194, r: 26, label: 'ITEM' },
      { id: 'swapG', x: 688, y: 208, r: 26, label: 'SWAP' },
    ];
    scene.input.addPointer(2);
    scene.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (p.wasTouch) {
        this.touch = true;
        this.usingPad = true;
        // remembered here, so that a tap shorter than one frame still presses its button
        this.taps.push([grid(p.x), grid(p.y)]);
      }
    });
  }

  updateTouch() {
    const pts: TouchPointer[] = this.scene.input.manager.pointers;
    if (this.tMove && !this.tMove.isDown) this.tMove = null;
    if (this.tAim && !this.tAim.isDown) this.tAim = null;
    const on = (x: number, y: number, b: { x: number; y: number; r: number }) =>
      Math.hypot(x - b.x, y - b.y) <= b.r + 8;
    for (const [x, y] of this.taps)
      for (const b of this.buttons) {
        if (!on(x, y, b)) continue;
        if (b.id === 'roll') this.roll = true;
        if (b.id === 'use') this.use = true;
        if (b.id === 'swap') this.swap += 1;
        if (b.id === 'emp') this.emp = true;
        if (b.id === 'reload') this.reload = true;
        if (b.id === 'gadget') this.gadget = true;
        if (b.id === 'swapG') this.swapG = true;
      }
    this.taps.length = 0;
    for (const p of pts) {
      if (!p.isDown || !p.wasTouch || p.__press === p.downTime) continue;
      p.__press = p.downTime;
      const hitBtn = this.buttons.some((b) => on(grid(p.downX), grid(p.downY), b));
      if (hitBtn || grid(p.downY) < 70) continue;
      if (grid(p.downX) < 430) {
        if (!this.tMove) this.tMove = p;
      } else if (!this.tAim) this.tAim = p;
    }
    let mx = 0,
      my = 0;
    if (this.tMove) {
      mx = grid(this.tMove.x - this.tMove.downX) / 46;
      my = grid(this.tMove.y - this.tMove.downY) / 46;
      const l = Math.hypot(mx, my);
      if (l < 0.18) {
        mx = 0;
        my = 0;
      } else if (l > 1) {
        mx /= l;
        my /= l;
      }
    }
    this.fire = false;
    if (this.tAim) {
      const ax = grid(this.tAim.x - this.tAim.downX),
        ay = grid(this.tAim.y - this.tAim.downY);
      if (Math.hypot(ax, ay) > 12) {
        this.aimAngle = Math.atan2(ay, ax);
        this.fire = true;
      }
    }
    return [mx, my];
  }

  update(px: number, py: number) {
    const ptr = this.scene.input.activePointer;
    let mx = (down('right') ? 1 : 0) - (down('left') ? 1 : 0);
    let my = (down('down') ? 1 : 0) - (down('up') ? 1 : 0);
    const right = ptr.rightButtonDown();
    this.fire = !this.touch && ptr.leftButtonDown();
    this.roll = hit('roll') || (right && !this.prevRight && !this.touch);
    this.prevRight = right;
    this.reload = hit('reload');
    this.use = hit('use');
    this.emp = hit('emp');
    this.gadget = hit('gadget');
    this.swapG = hitCode('KeyX');
    this.pause = hit('pause');
    this.swap = this.wheel + (hit('next') ? 1 : 0);
    this.wheel = 0;
    this.select = -1;
    for (let i = 1; i <= 9; i++) if (hitCode('Digit' + i)) this.select = i - 1;

    // gamepad
    let pad: Gamepad | null = null;
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const p of pads)
        if (p && p.connected) {
          pad = p;
          break;
        }
    } catch (e) {
      /* no pads */
    }
    if (pad) {
      const dz = (v: number) => (Math.abs(v) < 0.22 ? 0 : v);
      const lx = dz(pad.axes[0] || 0),
        ly = dz(pad.axes[1] || 0),
        rx = pad.axes[2] || 0,
        ry = pad.axes[3] || 0;
      const b = (i: number) => !!(pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > 0.4));
      const just = (i: number) => {
        const d = b(i),
          was = this.prevPad[i];
        this.prevPad[i] = d;
        return d && !was;
      };
      if (lx || ly) {
        mx = lx;
        my = ly;
        this.usingPad = true;
      }
      if (Math.hypot(rx, ry) > 0.35) {
        this.aimAngle = Math.atan2(ry, rx);
        this.usingPad = true;
      }
      if (b(7) || b(5)) {
        this.fire = true;
        this.usingPad = true;
      }
      if (just(1) || just(6)) this.roll = true;
      if (just(4)) this.gadget = true;
      if (just(0)) this.use = true;
      if (just(2)) this.reload = true;
      if (just(3)) this.swap += 1;
      if (just(10) || just(11)) this.emp = true;
      if (just(9)) this.pause = true;
      if (just(12)) this.swapG = true; // d-pad up: swap gadgets
      if (just(14)) this.swap -= 1;
      if (just(15)) this.swap += 1;
    }

    if (this.touch) {
      const [tx, ty] = this.updateTouch();
      if (tx || ty) {
        mx = tx;
        my = ty;
      }
      this.usingPad = true;
    }

    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }
    this.mx = mx;
    this.my = my;
    // after a click on a menu or the map, ignore the mouse until it is let go, so that click does not fire the gun
    if (this.holdFire) {
      if (!this.fire) this.holdFire = false;
      this.fire = false;
    }
    this.fireJust = this.fire && !this.prevFire;
    this.prevFire = this.fire;

    if (this.usingPad) {
      if (!pad && len && !this.tAim) this.aimAngle = Math.atan2(my, mx);
      this.aimX = px + Math.cos(this.aimAngle) * 70;
      this.aimY = py + Math.sin(this.aimAngle) * 70;
    } else {
      const wp = ptr.positionToCamera(this.scene.cameras.main) as Phaser.Math.Vector2;
      this.aimX = wp.x;
      this.aimY = wp.y;
      this.aimAngle = Math.atan2(wp.y - py, wp.x - px);
    }
  }
}

// ---- gamepad buttons for the menus (the game itself reads the pad in Input above)
const padWas: Record<number, boolean> = {};
/** True on the frame a gamepad button goes down. 0 is A, 8 is Back, 9 is Start. */
export function padJust(i: number): boolean {
  let down = false;
  try {
    for (const p of navigator.getGamepads ? navigator.getGamepads() : [])
      if (p && p.connected && p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.4)) down = true;
  } catch (e) {
    /* no pads */
  }
  const was = padWas[i];
  padWas[i] = down;
  return down && !was;
}

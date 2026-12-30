// The game's own keyboard reader, with keys the player can change.
// The listener itself lives in keyboard.ts.
import { K } from './keyboard.js';

/** Something the player can do that has a key. */
export type Action =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'roll'
  | 'use'
  | 'reload'
  | 'emp'
  | 'next'
  | 'pause'
  | 'full'
  | 'inv'
  | 'gadget'
  | 'map'
  | 'book';
type Binds = Record<Action, string>;
export type RebindResult = 'ok' | 'bad' | 'cancel';

export const ACTIONS: [Action, string][] = [
  ['up', 'Move up'],
  ['down', 'Move down'],
  ['left', 'Move left'],
  ['right', 'Move right'],
  ['roll', 'Dodge roll'],
  ['use', 'Open, buy, use'],
  ['reload', 'Reload'],
  ['emp', 'EMP'],
  ['next', 'Next gun'],
  ['gadget', 'Use gadget'],
  ['inv', 'Inventory'],
  ['map', 'Map and teleport'],
  ['book', 'Collection book'],
  ['pause', 'Pause'],
  ['full', 'Full screen'],
];
const DEFAULTS: Binds = {
  up: 'KeyW',
  down: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  roll: 'Shift',
  use: 'KeyE',
  reload: 'KeyR',
  emp: 'KeyQ',
  next: 'KeyF',
  pause: 'KeyP',
  full: 'KeyG',
  inv: 'KeyI',
  gadget: 'Space',
  map: 'Tab',
  book: 'KeyC',
};
// spare keys that also work, unless the player gave that key to something else
const EXTRA: Partial<Record<Action, string[]>> = {
  up: ['ArrowUp'],
  down: ['ArrowDown'],
  left: ['ArrowLeft'],
  right: ['ArrowRight'],
  roll: ['Space'],
  pause: ['Escape'],
};
const FIXED = [
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Digit1',
  'Digit2',
  'Digit3',
  'Digit4',
  'Digit5',
  'Digit6',
  'Digit7',
  'Digit8',
  'Digit9',
  'Enter',
  'F3',
  'Backquote',
  'Escape',
  'Tab',
  'KeyX', // swap gadgets
];
const BANNED = /^(Control|Alt|Meta|Escape|Tab|Enter|F\d+|Digit[1-9]|ContextMenu|OS|CapsLock|Unidentified|)$/;
const STORE = 'scrapvault.keys';

const ACTION_IDS = Object.keys(DEFAULTS) as Action[];
let binds: Binds = { ...DEFAULTS };
try {
  const saved: unknown = JSON.parse(localStorage.getItem(STORE) || 'null');
  if (saved && typeof saved === 'object') {
    const map = saved as Record<string, unknown>;
    for (const a of ACTION_IDS) {
      const c = map[a];
      if (typeof c === 'string' && !BANNED.test(c)) binds[a] = c;
    }
  }
} catch {
  /* storage may be off */
}

function codes(a: Action): string[] {
  const used = Object.values(binds);
  return [binds[a]].concat((EXTRA[a] || []).filter((c) => !used.includes(c)));
}
function refresh(): void {
  const g: Record<string, 1> = {};
  for (const a of ACTION_IDS) for (const c of codes(a)) g[c] = 1;
  for (const c of FIXED) g[c] = 1;
  K.game = g;
}
function save(): void {
  try {
    localStorage.setItem(STORE, JSON.stringify(binds));
  } catch {
    /* storage may be off */
  }
}
refresh();

export const down = (a: Action): boolean => codes(a).some((c) => K.down[c]);
export const hit = (a: Action): boolean => codes(a).some((c) => K.hit[c]);
/** True if this key code is the one set for the action. */
export const isKey = (a: Action, code: string): boolean => codes(a).includes(code);
export const hitCode = (c: string): boolean => !!K.hit[c];
export function endFrame(): void {
  K.hit = {};
}
export function onAnyKey(fn: (code: string) => void): () => void {
  K.any.push(fn);
  return () => {
    const i = K.any.indexOf(fn);
    if (i >= 0) K.any.splice(i, 1);
  };
}

const NAMES: Record<string, string> = {
  Space: 'Space',
  Shift: 'Shift',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  Backspace: 'Backspace',
  Delete: 'Delete',
};
export function codeName(c: string): string {
  if (NAMES[c]) return NAMES[c];
  if (/^Key[A-Z]$/.test(c)) return c.slice(3);
  if (/^Digit\d$/.test(c)) return c.slice(5);
  if (/^Numpad/.test(c)) return 'Num ' + c.slice(6);
  return c;
}
export const keyName = (a: Action): string => codeName(binds[a]);
export function moveName(): string {
  const n = (['up', 'left', 'down', 'right'] as const).map(keyName);
  return n.every((s) => s.length === 1) ? n.join('') : n.join(' ');
}

// Wait for the next key and give it to an action. A key already in use swaps places.
export function rebind(a: Action, done: (result: RebindResult) => void): void {
  K.grab = (c) => {
    if (c === 'Escape') return done('cancel');
    if (BANNED.test(c)) return done('bad');
    const other = ACTION_IDS.find((k) => binds[k] === c && k !== a);
    if (other) binds[other] = binds[a];
    binds[a] = c;
    save();
    refresh();
    done('ok');
  };
}
export function cancelRebind(): void {
  K.grab = null;
}
export const rebinding = (): boolean => !!K.grab;
export function resetKeys(): void {
  binds = { ...DEFAULTS };
  save();
  refresh();
}

// ---- other settings kept in the browser
function read(k: string, d: string): string {
  try {
    const v = localStorage.getItem(k);
    return v === null ? d : v;
  } catch {
    return d;
  }
}
function write(k: string, v: string): void {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* storage may be off */
  }
}
let rollAim = read('scrapvault.rollAim', '0') === '1';
export const rollToPointer = (): boolean => rollAim;
export function setRollToPointer(on: boolean): void {
  rollAim = on;
  write('scrapvault.rollAim', on ? '1' : '0');
}

/** The Keyboard Lock API (Chrome, Edge): lets a full-screen page receive Esc instead of the browser. */
type KeyLock = { lock?: (keys: string[]) => Promise<void>; unlock?: () => void };
const keyLock = (): KeyLock | undefined => (navigator as Navigator & { keyboard?: KeyLock }).keyboard;

let leftByButton = false;
export function toggleFull(fail?: () => void): void {
  try {
    const d = document;
    if (d.fullscreenElement) {
      leftByButton = true;
      d.exitFullscreen();
      return;
    }
    const p = d.documentElement.requestFullscreen();
    if (p && p.then)
      p.then(() => {
        // In full screen the browser normally keeps Esc for itself. Where it can be asked for, Esc opens the menu
        // as usual (holding Esc still leaves full screen).
        const kb = keyLock();
        if (kb && kb.lock) kb.lock(['Escape']).catch(() => undefined);
      }).catch(() => fail && fail());
  } catch {
    if (fail) fail();
  }
}
/** Calls back when full screen ends some other way than the game's own button (Esc, usually). */
export function onFullScreenLeft(fn: () => void): () => void {
  const h = () => {
    if (document.fullscreenElement) return;
    const kb = keyLock();
    if (kb && kb.unlock) kb.unlock();
    if (!leftByButton) fn();
    leftByButton = false;
  };
  document.addEventListener('fullscreenchange', h);
  return () => document.removeEventListener('fullscreenchange', h);
}
export const isFull = (): boolean => !!document.fullscreenElement;

// ---------------------------------------------------------------- screen shake
export const SHAKE_NAMES = ['Off', 'Low', 'Full'];
const SHAKE = [0, 0.35, 1];
let shake = 1;
try {
  const v = localStorage.getItem('scrapvault.shake');
  if (v !== null && SHAKE[+v] !== undefined) shake = +v;
} catch {
  /* storage may be off */
}
export const shakeLevel = (): number => shake;
export const shakeMul = (): number => SHAKE[shake];
export function setShake(i: number): void {
  shake = i;
  try {
    localStorage.setItem('scrapvault.shake', String(i));
  } catch {
    /* storage may be off */
  }
}

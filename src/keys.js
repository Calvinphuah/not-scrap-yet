// The game's own keyboard reader, with keys the player can change.
// The listener itself is the first script in index.html, so it hears a key before anything else on the page.
const K = window.SVKeys;

export const ACTIONS = [
  ['up', 'Move up'], ['down', 'Move down'], ['left', 'Move left'], ['right', 'Move right'],
  ['roll', 'Dodge roll'], ['use', 'Open, buy, use'], ['reload', 'Reload'], ['emp', 'EMP'],
  ['next', 'Next gun'], ['gadget', 'Use gadget'], ['inv', 'Inventory'], ['map', 'Map and teleport'], ['pause', 'Pause'], ['full', 'Full screen'],
];
const DEFAULTS = { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', roll: 'Shift', use: 'KeyE', reload: 'KeyR', emp: 'KeyQ', next: 'KeyF', pause: 'KeyP', full: 'KeyG', inv: 'KeyI', gadget: 'Space', map: 'Tab' };
// spare keys that also work, unless the player gave that key to something else
const EXTRA = { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], roll: ['Space'], pause: ['Escape'] };
const FIXED = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Enter', 'F3', 'Backquote', 'Escape', 'Tab'];
const BANNED = /^(Control|Alt|Meta|Escape|Tab|Enter|F\d+|Digit[1-9]|ContextMenu|OS|CapsLock|Unidentified|)$/;
const STORE = 'scrapvault.keys';

let binds = { ...DEFAULTS };
try {
  const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
  if (saved) for (const a in DEFAULTS) if (typeof saved[a] === 'string' && !BANNED.test(saved[a])) binds[a] = saved[a];
} catch (e) { /* storage may be off */ }

function codes(a) {
  const used = Object.values(binds);
  return [binds[a]].concat((EXTRA[a] || []).filter(c => !used.includes(c)));
}
function refresh() {
  const g = {};
  for (const a in binds) for (const c of codes(a)) g[c] = 1;
  for (const c of FIXED) g[c] = 1;
  K.game = g;
}
function save() { try { localStorage.setItem(STORE, JSON.stringify(binds)); } catch (e) { /* storage may be off */ } }
refresh();

export const down = (a) => codes(a).some(c => K.down[c]);
export const hit = (a) => codes(a).some(c => K.hit[c]);
export const hitCode = (c) => !!K.hit[c];
export function endFrame() { K.hit = {}; }
export function onAnyKey(fn) { K.any.push(fn); return () => { const i = K.any.indexOf(fn); if (i >= 0) K.any.splice(i, 1); }; }

const NAMES = { Space: 'Space', Shift: 'Shift', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Backspace: 'Backspace', Delete: 'Delete' };
export function codeName(c) {
  if (NAMES[c]) return NAMES[c];
  if (/^Key[A-Z]$/.test(c)) return c.slice(3);
  if (/^Digit\d$/.test(c)) return c.slice(5);
  if (/^Numpad/.test(c)) return 'Num ' + c.slice(6);
  return c;
}
export const keyName = (a) => codeName(binds[a]);
export function moveName() {
  const n = ['up', 'left', 'down', 'right'].map(keyName);
  return n.every(s => s.length === 1) ? n.join('') : n.join(' ');
}

// Wait for the next key and give it to an action. A key already in use swaps places.
export function rebind(a, done) {
  K.grab = (c) => {
    if (c === 'Escape') return done('cancel');
    if (BANNED.test(c)) return done('bad');
    const other = Object.keys(binds).find(k => binds[k] === c && k !== a);
    if (other) binds[other] = binds[a];
    binds[a] = c; save(); refresh(); done('ok');
  };
}
export function cancelRebind() { K.grab = null; }
export const rebinding = () => !!K.grab;
export function resetKeys() { binds = { ...DEFAULTS }; save(); refresh(); }

// ---- other settings kept in the browser
function read(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
function write(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage may be off */ } }
let rollAim = read('scrapvault.rollAim', '0') === '1';
export const rollToPointer = () => rollAim;
export function setRollToPointer(on) { rollAim = on; write('scrapvault.rollAim', on ? '1' : '0'); }

export function toggleFull(fail) {
  try {
    const d = document;
    if (d.fullscreenElement) { d.exitFullscreen(); return; }
    const p = d.documentElement.requestFullscreen();
    if (p && p.catch) p.catch(() => fail && fail());
  } catch (e) { if (fail) fail(); }
}
export const isFull = () => !!document.fullscreenElement;

// ---------------------------------------------------------------- screen shake
export const SHAKE_NAMES = ['Off', 'Low', 'Full'];
const SHAKE = [0, 0.35, 1];
let shake = 1;
try { const v = localStorage.getItem('scrapvault.shake'); if (v !== null && SHAKE[+v] !== undefined) shake = +v; } catch (e) { /* storage may be off */ }
export const shakeLevel = () => shake;
export const shakeMul = () => SHAKE[shake];
export function setShake(i) { shake = i; try { localStorage.setItem('scrapvault.shake', String(i)); } catch (e) { /* storage may be off */ } }

// Low-level keyboard listener. It hears game keys in the capture phase, before anything else on the
// page, and keeps them from doing anything else (scrolling, browser shortcuts).

export interface KeyState {
  /** keys held right now, by code */
  down: Record<string, 1>;
  /** keys that went down this frame */
  hit: Record<string, 1>;
  /** the codes the game uses; only these are swallowed */
  game: Record<string, 1>;
  /** when set, the next key press goes here (used to rebind a key) */
  grab: ((code: string) => void) | null;
  /** called with every key press */
  any: ((code: string) => void)[];
  /** when the game last heard Esc or Tab go down (performance.now): the keys that can move the focus */
  last: number;
}

export const K: KeyState = { down: {}, hit: {}, game: {}, grab: null, any: [], last: 0 };

/** One name per key: `event.code` where the browser gives it, worked out from `event.key` otherwise. */
function norm(e: KeyboardEvent): string {
  let c = e.code || '';
  if (!c) {
    const k = e.key || '';
    c =
      k.length === 1
        ? k === ' '
          ? 'Space'
          : /[a-z]/i.test(k)
            ? 'Key' + k.toUpperCase()
            : /[0-9]/.test(k)
              ? 'Digit' + k
              : k
        : k;
  }
  return c.replace(/^(Shift|Control|Alt|Meta)(Left|Right)$/, '$1');
}

window.addEventListener(
  'keydown',
  (e) => {
    if (e.key === 'Escape' || e.key === 'Tab') K.last = performance.now();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const c = norm(e);
    for (let i = K.any.length - 1; i >= 0; i--) K.any[i](c);
    if (K.grab) {
      const g = K.grab;
      K.grab = null;
      e.preventDefault();
      e.stopImmediatePropagation();
      g(c);
      return;
    }
    if (!K.game[c]) return;
    if (!K.down[c]) K.hit[c] = 1;
    K.down[c] = 1;
    e.preventDefault();
    e.stopImmediatePropagation();
  },
  true,
);
window.addEventListener(
  'keyup',
  (e) => {
    const c = norm(e);
    delete K.down[c];
    if (K.game[c]) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  },
  true,
);
window.addEventListener('blur', () => {
  K.down = {};
});

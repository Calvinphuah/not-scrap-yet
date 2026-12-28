// Keyboard focus sits in a hidden text box. Browser add-ons with one-key shortcuts (D to scroll,
// R to reload) leave keys alone while a text box has focus, so the keys reach the game.
import { K } from './keyboard.js';

const box = document.getElementById('keys') as HTMLTextAreaElement | null;
let touch = false;
let lastPointer = 0;

function grab(): void {
  if (touch || !box) return;
  try {
    window.focus();
    box.focus({ preventScroll: true });
  } catch {
    /* focus can be refused inside some frames: the game still works */
  }
}

if (box) {
  window.addEventListener('pointerdown', (e) => {
    lastPointer = performance.now();
    touch = e.pointerType === 'touch';
    if (touch) box.blur(); // no on-screen keyboard on phones
  });
  window.addEventListener('pointerup', grab);
  window.addEventListener('focus', grab);
  box.addEventListener('blur', () => {
    const now = performance.now();
    // Those add-ons use Esc to "leave the text box": they take the focus away and keep the key for
    // themselves, so the game never hears it. Focus lost while the page is still in front, with no click
    // and no Esc or Tab heard by the game, is that Esc: pass it on.
    const quiet = !touch && now - lastPointer > 300 && now - K.last > 150;
    setTimeout(() => {
      if (!document.hasFocus()) return;
      if (quiet) {
        if (K.grab) {
          const g = K.grab;
          K.grab = null;
          g('Escape');
        } else K.hit.Escape = 1;
      }
      grab();
    }, 0);
  });
  box.addEventListener('input', () => {
    box.value = '';
  });
  grab();
}

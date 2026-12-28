// Keyboard focus sits in a hidden text box. Browser add-ons with one-key shortcuts (D to scroll,
// R to reload) leave keys alone while a text box has focus, so the keys reach the game.
const box = document.getElementById('keys') as HTMLTextAreaElement | null;
let touch = false;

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
    touch = e.pointerType === 'touch';
    if (touch) box.blur(); // no on-screen keyboard on phones
  });
  window.addEventListener('pointerup', grab);
  window.addEventListener('focus', grab);
  box.addEventListener('blur', () => {
    setTimeout(() => {
      if (document.hasFocus()) grab();
    }, 0);
  });
  box.addEventListener('input', () => {
    box.value = '';
  });
  grab();
}

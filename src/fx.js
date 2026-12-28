// Visual effects: sparks, smoke, explosions, floating text, lightning.
import { D } from './data.js';
import { ptext } from './ptext.js';
import { shakeMul } from './keys.js';

export class FX {
  constructor(scene) {
    this.scene = scene;
    const mkEm = (frame, cfg) => scene.add.particles(0, 0, 'atlas', Object.assign({ frame, emitting: false }, cfg)).setDepth(D.FX);
    this.spark = mkEm('px', { lifespan: { min: 110, max: 300 }, speed: { min: 30, max: 170 }, scale: { start: 1, end: 0 }, blendMode: 'ADD' });
    this.smoke = mkEm('smoke', { lifespan: { min: 260, max: 520 }, speed: { min: 6, max: 34 }, scale: { start: 0.7, end: 1.9 }, alpha: { start: 0.5, end: 0 } });
    this.chip = mkEm('chip', { lifespan: { min: 280, max: 620 }, speed: { min: 30, max: 130 }, alpha: { start: 1, end: 0 } });
    this.shellEm = mkEm('shell', { lifespan: 420, speed: { min: 40, max: 80 }, alpha: { start: 1, end: 0 }, gravityY: 160 });
    this.dust = mkEm('smoke', { lifespan: { min: 200, max: 360 }, speed: { min: 4, max: 18 }, scale: { start: 0.45, end: 0.9 }, alpha: { start: 0.35, end: 0 } });
    this.dust.setDepth(D.SHADOW + 1);
    this.note = mkEm('note', { lifespan: { min: 500, max: 800 }, speedY: { min: -34, max: -18 }, speedX: { min: -14, max: 14 }, scale: { start: 1, end: 1 }, alpha: { start: 1, end: 0 }, tint: [0xff5d8f, 0xffd24a, 0x5df0a0, 0x5db8ff, 0xc77dff] });
    this.decals = []; this.decalI = 0;
    this.ember = mkEm('px1', { lifespan: { min: 300, max: 700 }, speedY: { min: -40, max: -12 }, speedX: { min: -10, max: 10 }, scale: { start: 1.5, end: 0.5 }, alpha: { start: 1, end: 0 }, blendMode: 'ADD' });
  }

  sparks(x, y, tint = 0xffffff, n = 6, angle = null, spread = 50) {
    this.spark.setParticleTint(tint);
    if (angle === null) this.spark.setEmitterAngle({ min: 0, max: 360 });
    else { const a = Phaser.Math.RadToDeg(angle); this.spark.setEmitterAngle({ min: a - spread, max: a + spread }); }
    this.spark.explode(n, x, y);
  }
  puff(x, y, tint = 0xffffff, n = 4) { this.smoke.setParticleTint(tint); this.smoke.explode(n, x, y); }
  chips(x, y, tint = 0xffffff, n = 6) { this.chip.setParticleTint(tint); this.chip.explode(n, x, y); }
  dustAt(x, y, n = 2) { this.dust.setParticleTint(0x9aa6c0); this.dust.explode(n, x, y); }
  embers(x, y, tint = 0xff9a3c, n = 1) { this.ember.setParticleTint(tint); this.ember.explode(n, x + (Math.random() - 0.5) * 8, y + (Math.random() - 0.5) * 6); }
  shell(x, y, angle) {
    const a = Phaser.Math.RadToDeg(angle + Math.PI) + (Math.random() - 0.5) * 60;
    this.shellEm.setEmitterAngle({ min: a - 20, max: a + 20 });
    this.shellEm.explode(1, x, y);
  }

  glow(x, y, tint, scale, dur = 160, alpha = 0.8) {
    const s = this.scene.add.image(x, y, 'glow').setBlendMode('ADD').setTint(tint).setScale(scale).setAlpha(alpha).setDepth(D.FX);
    this.scene.tweens.add({ targets: s, alpha: 0, scale: scale * 1.4, duration: dur, onComplete: () => s.destroy() });
  }
  ring(x, y, toScale, tint = 0xffffff, dur = 260, from = 0.2) {
    const s = this.scene.add.image(x, y, 'atlas', 'ringfx').setBlendMode('ADD').setTint(tint).setScale(from).setDepth(D.FX);
    this.scene.tweens.add({ targets: s, alpha: 0, scale: toScale, duration: dur, ease: 'Cubic.easeOut', onComplete: () => s.destroy() });
  }
  muzzle(x, y, angle, tint = 0xffe08a, scale = 1) {
    const s = this.scene.add.image(x, y, 'atlas', 'flash').setBlendMode('ADD').setTint(tint).setRotation(angle).setOrigin(0.2, 0.5).setScale(scale).setDepth(D.FX);
    this.scene.tweens.add({ targets: s, alpha: 0, scaleX: scale * 1.5, duration: 70, onComplete: () => s.destroy() });
  }
  boom(x, y, radius, tint = 0xffb060) {
    const k = radius / 30;
    this.glow(x, y, 0xffffff, k * 1.2, 120, 1);
    this.glow(x, y, tint, k * 2.2, 320, 0.9);
    this.ring(x, y, radius / 15, tint, 300);
    this.sparks(x, y, tint, Math.round(10 * k + 6));
    this.puff(x, y, 0x55525f, Math.round(5 * k + 3));
    this.shake(140, 0.004 + 0.004 * k);
  }
  text(x, y, str, color = '#ffffff', size = 10, rise = 14, dur = 700) {
    x = Math.round(x); y = Math.round(y);
    const t = ptext(this.scene, x, y, str, { px: 1, color }).setOrigin(0.5).setDepth(D.OVER);
    this.scene.tweens.add({ targets: t, y: y - rise, duration: dur, ease: 'Cubic.easeOut' });
    this.scene.tweens.add({ targets: t, alpha: 0, delay: dur * 0.6, duration: dur * 0.4, onComplete: () => t.destroy() });
    return t;
  }
  lightning(x1, y1, x2, y2, tint = 0xbdf6ff) {
    const g = this.scene.add.graphics().setDepth(D.FX).setBlendMode('ADD');
    const segs = Math.max(2, Math.round(Math.hypot(x2 - x1, y2 - y1) / 9));
    for (const [w, a, c] of [[3, 0.35, tint], [1, 1, 0xffffff]]) {
      g.lineStyle(w, c, a); g.beginPath(); g.moveTo(x1, y1);
      for (let i = 1; i < segs; i++) {
        const t = i / segs;
        g.lineTo(x1 + (x2 - x1) * t + (Math.random() - 0.5) * 9, y1 + (y2 - y1) * t + (Math.random() - 0.5) * 9);
      }
      g.lineTo(x2, y2); g.strokePath();
    }
    this.scene.tweens.add({ targets: g, alpha: 0, duration: 170, onComplete: () => g.destroy() });
  }
  notes(x, y, n = 1) { this.note.explode(n, x + (Math.random() - 0.5) * 8, y); }
  // Marks that stay on the floor (scorches, bits of scrap). Old ones are reused.
  decal(frame, x, y, tint, alpha = 0.6, scale = 1, rot = 0) {
    let d = this.decals[this.decalI];
    if (!d) { d = this.scene.add.image(x, y, 'atlas', frame).setDepth(D.DECAL + 1); this.decals[this.decalI] = d; }
    d.setFrame(frame).setPosition(Math.round(x), Math.round(y)).setTint(tint).setAlpha(alpha).setScale(scale);
    this.decalI = (this.decalI + 1) % 140;
  }
  shake(dur, amt) { const m = shakeMul(); if (m > 0 && amt > 0) this.scene.cameras.main.shake(dur, amt * m); }
}

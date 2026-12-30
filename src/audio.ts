// Tiny sound synth. Every sound is made with WebAudio, so there are no audio files.
let ctx: AudioContext | null = null,
  master: GainNode | null = null,
  noiseBuf: AudioBuffer | null = null,
  musicGain: GainNode | null = null;
let muted = false,
  musicOn = true,
  musicTimer: ReturnType<typeof setInterval> | null = null,
  step = 0,
  nextTime = 0,
  intensity = 0;
const last: Record<string, number> = {};

export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return;
  }
  try {
    const AC =
      window.AudioContext || (window as typeof window & { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC();
    // everything passes a soft low-pass so nothing is shrill
    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 5200;
    soft.Q.value = 0.3;
    soft.connect(ctx.destination);
    master = ctx.createGain();
    master.gain.value = LEVELS[vol];
    master.connect(soft);
    musicGain = ctx.createGain();
    musicGain.gain.value = 0.1;
    musicGain.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    startMusic();
  } catch (e) {
    ctx = null;
  }
}
const LEVELS = [0, 0.14, 0.26, 0.42];
export const VOL_NAMES = ['Off', 'Low', 'Medium', 'High'];
let vol = 2;
try {
  const v = localStorage.getItem('scrapvault.vol');
  if (v !== null && LEVELS[+v] !== undefined) vol = +v;
  musicOn = localStorage.getItem('scrapvault.music') !== '0';
} catch (e) {
  /* storage may be off */
}
muted = vol === 0;
export function setVolume(v: number) {
  vol = ((v % 4) + 4) % 4;
  muted = vol === 0;
  if (master) master.gain.value = LEVELS[vol];
  try {
    localStorage.setItem('scrapvault.vol', String(vol));
  } catch (e) {
    /* storage may be off */
  }
  return vol;
}
export const getVolume = () => vol;
export const cycleVolume = () => setVolume(vol + 1);
export function setMusic(on: boolean) {
  musicOn = on;
  try {
    localStorage.setItem('scrapvault.music', on ? '1' : '0');
  } catch (e) {
    /* storage may be off */
  }
}
export const getMusic = () => musicOn;
export function toggleMute() {
  setVolume(muted ? 2 : 0);
  return muted;
}
export function isMuted() {
  return muted;
}
export function setIntensity(v: number) {
  intensity = v;
}

function tone(
  type: OscillatorType,
  f0: number,
  f1: number,
  dur: number,
  vol: number,
  when = 0,
  dest: GainNode | null = master,
) {
  const t = ctx!.currentTime + when,
    o = ctx!.createOscillator(),
    g = ctx!.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(dest!);
  o.start(t);
  o.stop(t + dur + 0.02);
}
function noise(
  dur: number,
  vol: number,
  freq: number,
  q = 1,
  type: BiquadFilterType = 'lowpass',
  when = 0,
  f1 = freq,
  dest: GainNode | null = master,
) {
  const t = ctx!.currentTime + when,
    s = ctx!.createBufferSource(),
    f = ctx!.createBiquadFilter(),
    g = ctx!.createGain();
  s.buffer = noiseBuf;
  s.loop = true;
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  f.Q.value = q;
  if (f1 !== freq) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f);
  f.connect(g);
  g.connect(dest!);
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur + 0.02);
}

const SFX: Record<string, () => void> = {
  shoot() {
    tone('triangle', 560, 200, 0.08, 0.17);
    noise(0.04, 0.06, 1800, 1, 'bandpass');
  },
  smg() {
    tone('triangle', 440, 180, 0.05, 0.13);
    noise(0.03, 0.05, 1600, 1, 'bandpass');
  },
  shotgun() {
    noise(0.22, 0.42, 1800, 0.7, 'lowpass', 0, 300);
    tone('square', 180, 60, 0.14, 0.2);
  },
  rail() {
    tone('triangle', 1200, 200, 0.2, 0.2);
    noise(0.1, 0.1, 3000, 2, 'bandpass');
  },
  rocket() {
    noise(0.16, 0.16, 1500, 0.8, 'bandpass', 0, 420);
    tone('sine', 190, 90, 0.09, 0.12);
  },
  step() {
    tone('sine', 95, 48, 0.12, 0.3);
    noise(0.05, 0.08, 700);
  },
  thump() {
    tone('sine', 220, 70, 0.16, 0.36);
    noise(0.07, 0.14, 900);
  },
  disc() {
    tone('triangle', 700, 1000, 0.1, 0.11);
    noise(0.06, 0.06, 3500, 3, 'bandpass');
  },
  frost() {
    noise(0.07, 0.11, 7000, 4, 'bandpass');
    tone('sine', 1500, 1900, 0.05, 0.05);
  },
  flame() {
    noise(0.09, 0.1, 900, 0.8, 'bandpass', 0, 500);
  },
  // a held laser: a low hum, played over and over while the beam is on
  beam() {
    tone('sawtooth', 180, 172, 0.13, 0.028);
    tone('sine', 720, 700, 0.13, 0.022);
  },
  zap() {
    tone('triangle', 1000, 280, 0.1, 0.13);
    tone('sine', 1600, 700, 0.06, 0.05);
  },
  sun() {
    tone('triangle', 1100, 500, 0.12, 0.2);
    tone('sine', 2200, 1100, 0.1, 0.08);
  },
  revolver() {
    noise(0.1, 0.3, 2600, 0.8, 'lowpass', 0, 500);
    tone('square', 420, 110, 0.1, 0.2);
  },
  seven() {
    tone('square', 880, 880, 0.08, 0.2);
    tone('square', 1320, 1320, 0.14, 0.2, 0.07);
    noise(0.16, 0.3, 2000);
  },
  eshoot() {
    tone('triangle', 420, 260, 0.09, 0.1);
  },
  hit() {
    noise(0.035, 0.1, 1500, 1, 'bandpass');
    tone('triangle', 260, 130, 0.04, 0.07);
  },
  kill() {
    noise(0.18, 0.3, 1400, 0.8, 'lowpass', 0, 200);
    tone('square', 260, 50, 0.18, 0.16);
  },
  hurt() {
    tone('triangle', 300, 70, 0.3, 0.34);
    noise(0.18, 0.22, 600);
  },
  explode() {
    noise(0.42, 0.55, 900, 0.6, 'lowpass', 0, 80);
    tone('sine', 120, 35, 0.4, 0.5);
  },
  thunder() {
    noise(1.3, 0.5, 260, 0.7, 'lowpass', 0, 60);
    noise(0.12, 0.35, 2400, 0.8, 'highpass');
    tone('sine', 70, 28, 1.1, 0.4);
  },
  clank() {
    tone('square', 240 + Math.random() * 260, 130, 0.06, 0.06);
    noise(0.07, 0.12, 1800, 1.4, 'bandpass');
  },
  roll() {
    noise(0.16, 0.14, 700, 1, 'bandpass', 0, 1800);
  },
  reload() {
    tone('triangle', 420, 420, 0.03, 0.08);
    tone('triangle', 620, 620, 0.04, 0.09, 0.09);
  },
  empty() {
    tone('square', 160, 160, 0.04, 0.09);
  },
  swap() {
    tone('triangle', 620, 880, 0.06, 0.1);
  },
  scrap() {
    tone('sine', 880, 880, 0.04, 0.05);
    tone('sine', 1175, 1175, 0.05, 0.05, 0.04);
  },
  key() {
    tone('triangle', 990, 990, 0.07, 0.14);
    tone('triangle', 1480, 1480, 0.12, 0.14, 0.07);
  },
  heart() {
    tone('sine', 520, 780, 0.16, 0.2);
    tone('sine', 780, 1040, 0.16, 0.14, 0.1);
  },
  ammo() {
    tone('square', 300, 300, 0.04, 0.1);
    tone('square', 450, 450, 0.06, 0.1, 0.06);
  },
  buy() {
    tone('triangle', 660, 660, 0.06, 0.14);
    tone('triangle', 990, 990, 0.1, 0.14, 0.06);
  },
  deny() {
    tone('square', 140, 110, 0.14, 0.14);
  },
  door() {
    noise(0.2, 0.2, 400, 1, 'lowpass');
    tone('square', 90, 60, 0.2, 0.18);
  },
  open() {
    tone('triangle', 400, 800, 0.2, 0.14);
    noise(0.1, 0.08, 4000, 1, 'highpass');
  },
  chest() {
    tone('square', 300, 300, 0.05, 0.12);
    tone('square', 200, 200, 0.1, 0.12, 0.06);
    noise(0.2, 0.15, 800);
  },
  tick() {
    tone('triangle', 800, 800, 0.02, 0.06);
  },
  stop() {
    tone('square', 500, 300, 0.07, 0.16);
    noise(0.05, 0.14, 1200);
  },
  win() {
    [523, 659, 784, 1047].forEach((f, i) => tone('square', f, f, 0.12, 0.14, i * 0.08));
  },
  jackpot() {
    [523, 659, 784, 1047, 1319, 1568, 2093].forEach((f, i) => {
      tone('square', f, f, 0.14, 0.15, i * 0.07);
      tone('triangle', f * 2, f * 2, 0.1, 0.07, i * 0.07);
    });
  },
  lose() {
    tone('sawtooth', 300, 120, 0.3, 0.12);
  },
  get() {
    [660, 880, 1320].forEach((f, i) => tone('triangle', f, f, 0.14, 0.16, i * 0.07));
  },
  legendary() {
    [392, 523, 659, 784, 1047, 1319].forEach((f, i) => {
      tone('triangle', f, f, 0.3, 0.14, i * 0.09);
      tone('sine', f / 2, f / 2, 0.3, 0.12, i * 0.09);
    });
  },
  combo() {
    [440, 660, 880, 1320, 1760].forEach((f, i) => tone('square', f, f, 0.1, 0.13, i * 0.06));
    noise(0.3, 0.1, 6000, 2, 'bandpass', 0.2);
  },
  emp() {
    tone('sine', 90, 900, 0.35, 0.4);
    noise(0.4, 0.3, 300, 1, 'bandpass', 0, 5000);
  },
  spawn() {
    tone('sine', 200, 500, 0.2, 0.08);
  },
  clear() {
    [392, 523, 784].forEach((f, i) => tone('triangle', f, f, 0.18, 0.15, i * 0.09));
  },
  boss() {
    tone('sawtooth', 70, 45, 1.1, 0.4);
    tone('sawtooth', 105, 60, 1.1, 0.25);
    noise(1, 0.25, 200);
  },
  charge() {
    tone('sawtooth', 120, 480, 0.45, 0.12);
  },
  freeze() {
    tone('sine', 2400, 1200, 0.12, 0.12);
    noise(0.1, 0.1, 8000, 3, 'bandpass');
  },
  steam() {
    noise(0.35, 0.3, 3000, 0.8, 'highpass', 0, 800);
  },
  die() {
    tone('sawtooth', 400, 30, 1.2, 0.4);
    noise(0.9, 0.4, 600, 0.6, 'lowpass', 0, 60);
  },
  crate() {
    noise(0.12, 0.22, 1100, 1, 'bandpass');
    tone('square', 150, 90, 0.07, 0.1);
  },
  quack() {
    tone('sawtooth', 620, 380, 0.09, 0.14);
    tone('square', 900, 520, 0.07, 0.06, 0.02);
  },
  toast() {
    tone('triangle', 300, 900, 0.07, 0.16);
    noise(0.05, 0.1, 3000, 1, 'highpass');
  },
  whoosh() {
    noise(0.2, 0.16, 500, 1.5, 'bandpass', 0, 2600);
  },
  catch() {
    tone('square', 700, 1100, 0.05, 0.12);
    noise(0.04, 0.1, 2500, 1, 'highpass');
  },
  bubble() {
    tone('sine', 300, 900, 0.1, 0.14);
  },
  pop() {
    tone('sine', 900, 300, 0.05, 0.16);
    noise(0.04, 0.14, 4000, 1, 'highpass');
  },
  coin() {
    tone('sine', 1047, 1047, 0.04, 0.08);
    tone('sine', 1397, 1397, 0.06, 0.07, 0.03);
  },
  disco() {
    const f = [523, 659, 784, 988][Math.floor(Math.random() * 4)];
    tone('square', f, f, 0.07, 0.1);
    tone('triangle', f * 2, f * 2, 0.05, 0.06, 0.03);
  },
  shrink() {
    tone('sine', 1400, 300, 0.2, 0.16);
  },
  squish() {
    noise(0.12, 0.3, 600, 1, 'lowpass', 0, 150);
    tone('sine', 400, 90, 0.12, 0.2);
  },
  orb() {
    tone('sine', 500, 1000, 0.14, 0.12);
  },
  hole() {
    tone('sine', 300, 40, 0.6, 0.4);
    noise(0.5, 0.2, 2000, 1, 'bandpass', 0, 150);
  },
  card() {
    noise(0.05, 0.16, 5000, 2, 'bandpass');
    tone('square', 700, 350, 0.07, 0.12);
  },
  graze() {
    tone('sine', 1100, 1500, 0.05, 0.05);
  },
  perfect() {
    tone('square', 880, 880, 0.05, 0.12);
    tone('square', 1320, 1320, 0.09, 0.12, 0.05);
  },
  whistle() {
    tone('sine', 1500, 1800, 0.3, 0.07);
  },
  ascend() {
    [262, 392, 523, 659, 784].forEach((f, i) => tone('triangle', f, f, 0.2, 0.14, i * 0.1));
  },
  descend() {
    [784, 659, 523, 392, 262].forEach((f, i) => tone('triangle', f, f, 0.2, 0.14, i * 0.1));
  },
};
const GAP: Record<string, number> = {
  whoosh: 150,
  clank: 70,
  rocket: 60,
  step: 90,
  thunder: 300,
  disco: 70,
  graze: 40,
  pop: 40,
  quack: 60,
  coin: 45,
  smg: 45,
  flame: 60,
  beam: 110,
  zap: 45,
  frost: 55,
  hit: 40,
  scrap: 35,
  tick: 30,
  eshoot: 50,
  kill: 50,
  crate: 50,
  explode: 60,
};

export function sfx(name: string) {
  if (!ctx || muted || !SFX[name]) return;
  const now = performance.now();
  if (now - (last[name] || 0) < (GAP[name] || 20)) return;
  last[name] = now;
  try {
    SFX[name]();
  } catch (e) {
    /* ignore */
  }
}

// ---------- music: a slow, dark 16-step loop ----------
const BASS = [55, 0, 55, 0, 55, 0, 65.4, 0, 43.65, 0, 43.65, 0, 49, 0, 49, 55];
const ARP = [220, 0, 0, 261.6, 0, 0, 329.6, 0, 0, 293.7, 0, 220, 0, 0, 196, 0];
function startMusic() {
  if (musicTimer) return;
  nextTime = ctx!.currentTime + 0.1;
  musicTimer = setInterval(() => {
    if (!ctx || !musicOn || muted) {
      nextTime = ctx ? ctx.currentTime + 0.1 : 0;
      return;
    }
    while (nextTime < ctx.currentTime + 0.25) {
      const w = nextTime - ctx.currentTime,
        s = step % 16,
        bar = Math.floor(step / 16) % 4;
      const tr = bar === 3 ? 0.89 : 1;
      if (BASS[s]) tone('triangle', BASS[s] * tr, BASS[s] * tr, 0.26, 0.5, w, musicGain);
      if (ARP[s] && (bar % 2 === 1 || intensity > 0))
        tone('triangle', ARP[s] * tr, ARP[s] * tr, 0.12, 0.1, w, musicGain);
      if (s % 4 === 2) noise(0.03, 0.06, 4000, 1, 'highpass', w, 4000, musicGain);
      if (intensity > 0) {
        if (s % 2 === 1) noise(0.02, 0.04, 4500, 1, 'highpass', w, 4500, musicGain);
        if (s % 8 === 0) tone('sine', 110, 40, 0.14, 0.7, w, musicGain);
        if (s % 8 === 4) noise(0.09, 0.3, 1800, 1, 'bandpass', w, 1800, musicGain);
      }
      nextTime += intensity > 1 ? 0.125 : 0.15;
      step++;
    }
  }, 60);
}

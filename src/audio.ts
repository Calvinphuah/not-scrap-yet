// Tiny sound synth. Every sound is made with WebAudio, so there are no audio files.
let ctx: AudioContext | null = null,
  master: GainNode | null = null,
  noiseBuf: AudioBuffer | null = null,
  musicGain: GainNode | null = null,
  // the music's two channels: a rounded one with a little echo, and a low one for the bass and the kick
  mSoft: AudioNode | null = null,
  mLow: AudioNode | null = null,
  mDelay: DelayNode | null = null;
let muted = false,
  musicOn = true,
  musicTimer: ReturnType<typeof setInterval> | null = null,
  step = 0,
  nextTime = 0,
  intensity = 0;
const last: Record<string, number> = {};
/** the pitch of the sound being played now: shots are bent a little, each one differently */
let bend = 1;
const BENT = new Set(
  'shoot smg shotgun rail revolver thump disc frost zap orb coin bubble nail pulse crank lob hive glove bolt hookshot ding dozer confetti rico eshoot hit'.split(
    ' ',
  ),
);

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
    musicGain.gain.value = MUSIC_LEVELS[musicVol];
    musicGain.connect(master);
    // The music sits in the background: quiet, with the sharp edges filtered off.
    const mix = ctx.createGain(),
      lp = (hz: number) => {
        const f = ctx!.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = hz;
        f.Q.value = 0.5;
        return f;
      },
      soft2 = lp(1900),
      low = lp(700),
      tail = lp(2200),
      send = ctx.createGain(),
      back = ctx.createGain();
    mix.gain.value = 0.4;
    mix.connect(musicGain);
    soft2.connect(mix);
    low.connect(mix);
    mDelay = ctx.createDelay(1);
    send.gain.value = 0.22;
    back.gain.value = 0.28;
    soft2.connect(send);
    send.connect(mDelay);
    mDelay.connect(tail);
    tail.connect(back);
    back.connect(mDelay);
    tail.connect(mix);
    mSoft = soft2;
    mLow = low;
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    startMusic();
  } catch (e) {
    ctx = null;
  }
}
const LEVELS = [0, 0.14, 0.26, 0.42];
/** how loud the music is next to the other sounds: off, low, medium, high */
const MUSIC_LEVELS = [0, 0.1, 0.2, 0.34];
let musicVol = 2;
export const VOL_NAMES = ['Off', 'Low', 'Medium', 'High'];
let vol = 2;
try {
  const v = localStorage.getItem('scrapvault.vol');
  if (v !== null && LEVELS[+v] !== undefined) vol = +v;
  musicOn = localStorage.getItem('scrapvault.music') !== '0';
  const mv = localStorage.getItem('scrapvault.musicVol');
  if (mv !== null && MUSIC_LEVELS[+mv] !== undefined && +mv > 0) musicVol = +mv;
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
/** Music loudness: 0 is off, then low, medium, high. */
export function setMusicLevel(i: number) {
  if (i > 0 && MUSIC_LEVELS[i] !== undefined) {
    musicVol = i;
    if (musicGain) musicGain.gain.value = MUSIC_LEVELS[i];
    try {
      localStorage.setItem('scrapvault.musicVol', String(i));
    } catch (e) {
      /* private mode: the choice lasts until the page closes */
    }
  }
  setMusic(i > 0);
}
export const getMusicLevel = () => (musicOn ? musicVol : 0);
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
  if (dest === master) {
    f0 *= bend;
    f1 *= bend;
  }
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
  dest: AudioNode | null = master,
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
  // --- guns that used to share a sound ---
  nail() {
    tone('square', 900, 500, 0.03, 0.07);
    noise(0.025, 0.07, 3200, 2, 'bandpass');
  },
  pulse() {
    tone('sine', 700, 1150, 0.07, 0.14);
    tone('triangle', 350, 575, 0.07, 0.06);
  },
  crank() {
    tone('square', 300, 230, 0.04, 0.09);
    noise(0.03, 0.05, 1200, 1, 'bandpass');
  },
  lob() {
    tone('sine', 260, 120, 0.12, 0.3);
    noise(0.05, 0.08, 700);
  },
  hive() {
    tone('sawtooth', 190, 235, 0.12, 0.07);
    tone('sawtooth', 197, 228, 0.12, 0.05);
  },
  glove() {
    tone('sine', 180, 430, 0.1, 0.22);
    tone('sine', 430, 200, 0.12, 0.12, 0.08);
  },
  bolt() {
    tone('triangle', 420, 140, 0.1, 0.2);
    noise(0.05, 0.1, 2400, 1.5, 'bandpass');
  },
  hookshot() {
    tone('square', 300, 720, 0.08, 0.08);
    noise(0.07, 0.06, 2800, 3, 'bandpass', 0, 1400);
  },
  ding() {
    tone('sine', 1320, 1320, 0.14, 0.13);
    tone('sine', 1980, 1980, 0.08, 0.05);
  },
  dozer() {
    noise(0.25, 0.4, 900, 0.7, 'lowpass', 0, 160);
    tone('square', 110, 45, 0.18, 0.2);
  },
  confetti() {
    noise(0.08, 0.22, 2600, 0.8, 'highpass');
    tone('triangle', 880, 1320, 0.06, 0.08);
  },
  rico() {
    tone('triangle', 620, 260, 0.07, 0.16);
    tone('sine', 1500, 900, 0.05, 0.05, 0.02);
  },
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
  bend = BENT.has(name) ? 0.93 + Math.random() * 0.14 : 1;
  try {
    SFX[name]();
  } catch (e) {
    /* ignore */
  }
  bend = 1;
}

// ---------- music ----------
// Every level has its own loop: a bass line over four chords, a lead that takes turns between two phrases, a
// soft pad and light drums. Bosses have their own, faster tunes. Each song is only a few rows of notes.
// All of it is played quietly, through a low-pass and a little echo, so it stays in the background.
type Notes = (number | null)[];
interface Song {
  /** the bass note of the key, in Hz, and the length of a 16th note, in seconds */
  root: number;
  step: number;
  /** the chord of each bar, in semitones from the key, and whether it is minor (m), major (M) or open (o) */
  prog: number[];
  q: string;
  /** 16 steps each, in semitones. The lead is this many times higher than the bass. */
  bass: Notes;
  lead: Notes[];
  up: number;
  bw: OscillatorType;
  lw: OscillatorType;
  pad: number;
  echo?: boolean;
}
const _ = null;
const SONGS: Record<string, Song> = {
  // the title screen: slow and open
  title: {
    root: 55,
    step: 0.17,
    prog: [0, -4, 3, -2],
    q: 'mMMM',
    bass: [0, _, _, _, _, _, _, _, 7, _, _, _, _, _, _, _],
    lead: [
      [0, _, _, _, 7, _, _, _, 12, _, _, _, 7, _, _, _],
      [3, _, _, _, 7, _, _, _, 10, _, _, _, 7, _, 5, _],
    ],
    up: 4,
    bw: 'triangle',
    lw: 'triangle',
    pad: 0.07,
  },
  // level 1, the Sorting Floor: the old loop
  floor: {
    root: 55,
    step: 0.15,
    prog: [0, 0, 0, -2],
    q: 'mmmM',
    bass: [0, _, 0, _, 0, _, 3, _, -4, _, -4, _, -2, _, -2, 0],
    lead: [
      [0, _, _, 3, _, _, 7, _, _, 5, _, 0, _, _, -2, _],
      [7, _, _, 5, _, _, 3, _, _, 0, _, 3, _, _, -2, _],
    ],
    up: 4,
    bw: 'triangle',
    lw: 'triangle',
    pad: 0.04,
  },
  // level 2, the Furnace: low and heavy
  lava: {
    root: 73.42,
    step: 0.16,
    prog: [0, 0, -2, -4],
    q: 'mmMM',
    bass: [0, _, _, 0, _, _, 0, _, 0, _, _, 3, _, _, 5, _],
    lead: [
      [0, _, _, _, 3, _, _, _, 5, _, _, _, 3, _, _, _],
      [7, _, _, 5, _, _, 3, _, 5, _, _, _, 0, _, _, _],
    ],
    up: 2,
    bw: 'sawtooth',
    lw: 'square',
    pad: 0.05,
  },
  // level 3, the Assembly Line: a machine that never misses a beat
  belts: {
    root: 82.41,
    step: 0.13,
    prog: [0, 0, 3, -2],
    q: 'mmMM',
    bass: [0, _, 0, 0, _, 0, 0, _, 0, _, 0, 0, _, 0, 7, _],
    lead: [
      [0, _, 7, _, 0, _, 7, _, 3, _, 7, _, 3, _, 10, _],
      [12, _, 7, _, 10, _, 7, _, 5, _, 7, _, 3, _, 0, _],
    ],
    up: 4,
    bw: 'square',
    lw: 'triangle',
    pad: 0.04,
  },
  // level 4, Cold Storage: thin, high and far apart
  ice: {
    root: 92.5,
    step: 0.17,
    prog: [0, -4, -2, 0],
    q: 'mMMm',
    bass: [0, _, _, _, _, _, _, _, 7, _, _, _, _, _, _, _],
    lead: [
      [7, _, _, 12, _, _, 15, _, _, 12, _, _, 10, _, _, _],
      [19, _, _, 15, _, _, 12, _, _, 10, _, _, 7, _, _, _],
    ],
    up: 4,
    bw: 'triangle',
    lw: 'sine',
    pad: 0.06,
    echo: true,
  },
  // level 5, the Core: something is wrong with the scale
  core: {
    root: 65.41,
    step: 0.14,
    prog: [0, 0, 1, 0],
    q: 'oooo',
    bass: [0, _, 0, _, 1, _, 0, _, 0, _, 0, _, 6, _, 5, _],
    lead: [
      [12, _, _, 13, _, _, 12, _, _, 8, _, _, 7, _, _, _],
      [15, _, _, 13, _, _, 12, _, 10, _, _, 8, _, _, 7, _],
    ],
    up: 2,
    bw: 'sawtooth',
    lw: 'square',
    pad: 0.05,
  },
  // the Scrapyard, below the pit: slow, and a little warm
  yard: {
    root: 73.42,
    step: 0.18,
    prog: [0, -2, 3, 5],
    q: 'mMMM',
    bass: [0, _, _, _, 7, _, _, _, 0, _, _, _, 7, _, _, 5],
    lead: [
      [7, _, _, _, 10, _, _, 12, _, _, _, _, 10, _, 7, _],
      [5, _, _, _, 7, _, _, 3, _, _, _, _, 0, _, _, _],
    ],
    up: 4,
    bw: 'triangle',
    lw: 'triangle',
    pad: 0.06,
  },
  // a guard boss
  boss: {
    root: 55,
    step: 0.115,
    prog: [0, 0, -4, -2],
    q: 'oooo',
    bass: [0, 0, 12, 0, 0, 12, 0, 0, 0, 0, 12, 0, 3, 3, 5, 5],
    lead: [
      [12, _, 15, _, 12, _, 10, _, 12, _, 15, _, 17, _, 15, _],
      [19, _, _, 17, _, _, 15, _, 17, _, _, 15, _, _, 12, _],
    ],
    up: 2,
    bw: 'sawtooth',
    lw: 'square',
    pad: 0,
  },
  // the Warden and the Scrap King
  final: {
    root: 49,
    step: 0.11,
    prog: [0, 0, 3, -2],
    q: 'oooo',
    bass: [0, 0, 0, 12, 0, 0, 0, 12, 0, 0, 0, 12, 1, 1, 0, 0],
    lead: [
      [12, _, _, _, 13, _, _, _, 15, _, _, 13, 12, _, _, _],
      [7, 8, 7, _, 12, 13, 12, _, 15, 17, 15, _, 19, _, _, _],
    ],
    up: 4,
    bw: 'sawtooth',
    lw: 'square',
    pad: 0,
  },
};
let song = 'title',
  bossSong = 'boss',
  playing: Song | null = null;
/** Pick the tune for this place, and the one its boss fight will use. */
export function setSong(id: string, boss = 'boss') {
  if (SONGS[id]) song = id;
  if (SONGS[boss]) bossSong = boss;
}
export const SONG_IDS = Object.keys(SONGS);

/** A note that swells and fades, for chords. */
function swell(f: number, dur: number, vol: number, when: number) {
  const t = ctx!.currentTime + when,
    o = ctx!.createOscillator(),
    g = ctx!.createGain();
  o.type = 'sine';
  o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + dur * 0.3);
  g.gain.setValueAtTime(vol, t + dur * 0.5);
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(mSoft!);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** A music note: a soft start, then it dies away. */
function mnote(
  dest: AudioNode,
  type: OscillatorType,
  f0: number,
  f1: number,
  dur: number,
  vol: number,
  when: number,
  rise = 0.012,
) {
  const t = ctx!.currentTime + when,
    o = ctx!.createOscillator(),
    g = ctx!.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + rise);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(dest);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function startMusic() {
  if (musicTimer) return;
  nextTime = ctx!.currentTime + 0.1;
  musicTimer = setInterval(() => {
    if (!ctx || !musicOn || muted) {
      nextTime = ctx ? ctx.currentTime + 0.1 : 0;
      return;
    }
    while (nextTime < ctx.currentTime + 0.25) {
      const S = SONGS[intensity > 1 ? bossSong : song];
      if (S !== playing) {
        playing = S;
        step = 0; // a new tune starts on its first beat
      }
      const w = nextTime - ctx.currentTime,
        s = step % 16,
        bar = Math.floor(step / 16),
        ci = bar % S.prog.length,
        tr = S.prog[ci],
        calm = S === SONGS.title, // the title screen has no drums, and its lead rests half of the time
        hz = (n: number, base: number) => base * Math.pow(2, n / 12);
      if (s === 0 && step % 64 === 0) mDelay!.delayTime.value = S.step * 3; // the echo keeps time with the tune
      const b = S.bass[s];
      if (b !== null) {
        const f = hz(b + tr, S.root);
        mnote(mLow!, 'triangle', f, f, S.step * 1.9, 0.4, w);
        mnote(mSoft!, 'sine', f * 2, f * 2, S.step * 1.5, 0.22, w); // an octave up, for small speakers
      }
      // the lead takes turns between its phrases
      const n = S.lead[Math.floor(bar / 4) % S.lead.length][s];
      if (n !== null && (!calm || bar % 4 >= 2)) {
        const f = hz(n, S.root * S.up);
        mnote(mSoft!, 'triangle', f, f, S.step * 1.6, 0.24, w);
        mnote(mSoft!, 'sine', f, f, S.step * 1.6, 0.08, w);
      }
      if (s === 0) {
        const q = S.q[ci],
          len = S.step * 16,
          pv = Math.max(S.pad, 0.05);
        swell(hz(tr, S.root * 2), len, pv, w);
        swell(hz(tr + 7, S.root * 2), len, pv * 0.8, w);
        if (q !== 'o') swell(hz(tr + (q === 'M' ? 4 : 3), S.root * 4), len, pv * 0.7, w);
      }
      if (s % 4 === 2) noise(0.03, 0.05, 5000, 1, 'highpass', w, 5000, mSoft);
      if (!calm) {
        if (s % (intensity > 1 ? 4 : 8) === 0) mnote(mLow!, 'sine', 110, 40, 0.16, 0.6, w, 0.004);
        if (s % 8 === 4) noise(0.1, 0.22, 1500, 0.8, 'bandpass', w, 1500, mSoft);
      }
      nextTime += S.step;
      step++;
    }
  }, 60);
}

/** For tests: how loud the output is right now (0 to 1), and which tune is playing. */
let meter: AnalyserNode | null = null;
/** Debug meter: how much of the sound is below and above 300 Hz. (Small speakers only play the part above.) */
export function audioBands(): [number, number] {
  if (!ctx || !master) return [0, 0];
  audioPeak();
  const d = new Float32Array(meter!.frequencyBinCount);
  meter!.getFloatFrequencyData(d);
  const hzPerBin = ctx.sampleRate / meter!.fftSize;
  let lo = 0,
    hi = 0;
  for (let i = 1; i < d.length; i++) {
    const p = Math.pow(10, d[i] / 10);
    if (i * hzPerBin < 300) lo += p;
    else hi += p;
  }
  return [lo, hi];
}
export function audioPeak() {
  if (!ctx || !master) return -1;
  if (!meter) {
    meter = ctx.createAnalyser();
    meter.fftSize = 2048;
    master.connect(meter);
  }
  const d = new Float32Array(meter.fftSize);
  meter.getFloatTimeDomainData(d);
  let m = 0;
  for (const v of d) m = Math.max(m, Math.abs(v));
  return m;
}

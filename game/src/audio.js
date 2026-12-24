// Frostline Atlas - synthesised WebAudio. No assets, no network:
// wind, a slow pentatonic pad, snow-crunch footsteps, sled scrape,
// cairn chimes and the deep note of the Sunken Bell.

let ctx = null, master = null, muted = false, padTimer = 0, chordIdx = 0;
const CHORDS = [
  [220.0, 329.63, 493.88], [174.61, 261.63, 392.0],
  [196.0, 293.66, 440.0], [164.81, 246.94, 369.99],
];

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch { return; }
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  // Wind: looped filtered noise, breathing slowly.
  const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0); let last = 0;
  for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  const filt = ctx.createBiquadFilter(); filt.type = 'bandpass'; filt.frequency.value = 480; filt.Q.value = 0.6;
  const wg = ctx.createGain(); wg.gain.value = 0.055;
  src.connect(filt).connect(wg).connect(master); src.start();
  const lfo = ctx.createOscillator(), lg = ctx.createGain();
  lfo.frequency.value = 0.07; lg.gain.value = 190;
  lfo.connect(lg).connect(filt.frequency); lfo.start();
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export function isMuted() { return muted; }

function tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
}

function noiseBurst(dur, freq, vol, type = 'lowpass') {
  if (!ctx || muted) return;
  const len = Math.max(1, (ctx.sampleRate * dur) | 0);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
  const g = ctx.createGain(); g.gain.value = vol;
  src.connect(f).connect(g).connect(master); src.start();
}

export const sfx = {
  step(ice) { noiseBurst(0.09, ice ? 2600 : 900, ice ? 0.05 : 0.09, ice ? 'highpass' : 'lowpass'); },
  sled() { noiseBurst(0.22, 1800, 0.045, 'bandpass'); },
  pin() { tone(1318.5, 0.35, 'sine', 0.14); tone(1975.5, 0.4, 'sine', 0.08, null, 0.07); },
  chart() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.9, 'triangle', 0.13, null, i * 0.11)); },
  talk() { tone(392, 0.14, 'triangle', 0.07); tone(493.88, 0.16, 'triangle', 0.06, null, 0.08); },
  mount() { tone(293.66, 0.3, 'triangle', 0.1, 440); noiseBurst(0.18, 700, 0.06); },
  crack() { noiseBurst(0.3, 3200, 0.16, 'highpass'); tone(98, 0.7, 'sine', 0.18, 65); },
  bell() { tone(146.83, 3.2, 'sine', 0.2); tone(220, 2.4, 'sine', 0.09); tone(293.66, 1.6, 'sine', 0.05); },
  fire() { noiseBurst(0.4, 500, 0.05); },
  ui() { tone(659.25, 0.1, 'triangle', 0.06); },
  win() { [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 1.4, 'triangle', 0.13, null, i * 0.16)); },
  gust() { noiseBurst(1.4, 620, 0.1, 'bandpass'); },
};

// Slow ambient pad; called from the game loop with elapsed seconds.
export function updatePad(dt) {
  if (!ctx || muted) return;
  padTimer -= dt;
  if (padTimer > 0) return;
  padTimer = 7;
  const chord = CHORDS[chordIdx++ % CHORDS.length];
  chord.forEach((f) => tone(f, 8.5, 'sine', 0.028));
  tone(chord[0] * 2, 8.5, 'triangle', 0.012);
}

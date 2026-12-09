// 효과음·배경음 — 파일 없이 Web Audio로 바로 합성 (지연 없음)
let ctx = null, master = null, sfxBus = null, bgmBus = null;
let muted = localStorage.getItem('tdd_mute') === '1';
let bgmVol = Number(localStorage.getItem('tdd_bgm') ?? 0.5);

function ac() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 6;
    master.connect(comp).connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.connect(master);
    bgmBus = ctx.createGain(); bgmBus.gain.value = bgmVol * 0.5; bgmBus.connect(master);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
export function unlockAudio() { ac(); }
export function isMuted() { return muted; }
export function setMuted(m) {
  muted = m; localStorage.setItem('tdd_mute', m ? '1' : '0');
  if (master) master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.02);
}

let noiseBuf = null;
function noise() {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; return s;
}
function env(g, t, a, peak, dec) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
}
function tone(type, f0, f1, dur, vol, bus = sfxBus, delay = 0) {
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t);
  if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  env(g, t, 0.004, vol, dur);
  o.connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.05);
}
function burst(dur, vol, freq, q = 1, type = 'bandpass', delay = 0) {
  const t = ctx.currentTime + delay;
  const n = noise(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  env(g, t, 0.002, vol, dur);
  n.connect(f).connect(g).connect(sfxBus); n.start(t); n.stop(t + dur + 0.05);
}

export const sfx = {
  key() { if (!ac()) return; burst(0.03, 0.12, 3500, 2); },
  punch(power = 1) {
    ac();
    tone('sine', 160 * (1 + power * 0.1), 45, 0.18, 0.9);
    burst(0.08, 0.6, 1400, 0.8);
    tone('square', 90, 40, 0.06, 0.25);
  },
  heavy() {
    ac();
    tone('sine', 120, 30, 0.45, 1);
    burst(0.25, 0.8, 700, 0.6, 'lowpass');
    burst(0.12, 0.5, 3000, 1);
    tone('sawtooth', 70, 35, 0.3, 0.3);
  },
  combo(n) {
    ac();
    const f = 440 * Math.pow(2, Math.min(n, 24) / 12);
    tone('triangle', f, null, 0.12, 0.25);
    tone('triangle', f * 1.5, null, 0.1, 0.12, sfxBus, 0.03);
  },
  miss() { ac(); tone('sawtooth', 180, 90, 0.22, 0.35); burst(0.15, 0.3, 300, 2); },
  hurt() { ac(); tone('square', 220, 60, 0.3, 0.4); burst(0.2, 0.5, 500, 0.7, 'lowpass'); },
  ko() {
    ac();
    tone('sine', 90, 25, 1.2, 1);
    burst(0.8, 0.9, 400, 0.5, 'lowpass');
    [523, 659, 784, 1046].forEach((f, i) => tone('square', f, null, 0.18, 0.18, sfxBus, 0.35 + i * 0.09));
  },
  charge() { ac(); tone('sawtooth', 200, 1600, 0.6, 0.25); },
  super() {
    ac();
    tone('sawtooth', 60, 20, 1.0, 0.8);
    burst(0.9, 1, 900, 0.4, 'lowpass');
    burst(0.4, 0.7, 5000, 0.8, 'highpass');
    [784, 988, 1175, 1568].forEach((f, i) => tone('square', f, null, 0.12, 0.16, sfxBus, 0.05 * i));
  },
  count(go = false) { ac(); tone('square', go ? 1046 : 523, null, go ? 0.5 : 0.18, 0.3); },
  nitro() { ac(); burst(0.7, 0.7, 1200, 0.5, 'bandpass'); tone('sawtooth', 120, 600, 0.6, 0.25); },
  line() { ac(); [659, 880].forEach((f, i) => tone('triangle', f, null, 0.12, 0.2, sfxBus, i * 0.06)); },
  bossHit() { ac(); burst(0.06, 0.35, 2200, 1.2); tone('sine', 140, 70, 0.08, 0.35); },
  roar() { ac(); tone('sawtooth', 110, 40, 1.1, 0.6); burst(1.0, 0.7, 260, 0.8, 'lowpass'); },
  win() { ac(); [523, 659, 784, 1046, 1318].forEach((f, i) => tone('square', f, null, 0.22, 0.18, sfxBus, i * 0.1)); },
  click() { ac(); tone('triangle', 880, 660, 0.06, 0.15); }
};

// ───── 엔진 소리 (레이싱) ─────
let engine = null;
export function engineStart() {
  ac();
  if (engine) return;
  const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
  o.type = 'sawtooth'; o2.type = 'square'; o.frequency.value = 50; o2.frequency.value = 25;
  f.type = 'lowpass'; f.frequency.value = 600; g.gain.value = 0.08;
  o.connect(f); o2.connect(f); f.connect(g).connect(sfxBus); o.start(); o2.start();
  engine = { o, o2, g, f };
}
export function engineSpeed(v) { // v: 0~1
  if (!engine) return;
  const t = ctx.currentTime;
  engine.o.frequency.setTargetAtTime(45 + v * 140, t, 0.15);
  engine.o2.frequency.setTargetAtTime(22 + v * 70, t, 0.15);
  engine.f.frequency.setTargetAtTime(400 + v * 1800, t, 0.15);
}
export function engineStop() {
  if (!engine) return;
  const e = engine; engine = null;
  e.g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.1);
  setTimeout(() => { try { e.o.stop(); e.o2.stop(); } catch (x) { /* 이미 멈춤 */ } }, 400);
}

// ───── 배경음 — 모드마다 다른 템포·음계로 즉석 연주 ─────
const STYLES = {
  lobby: { bpm: 104, root: 57, scale: [0, 3, 5, 7, 10], bass: [0, 0, -4, -2], kick: [0, 8], hat: true, lead: 0.05 },
  fight: { bpm: 150, root: 52, scale: [0, 3, 5, 6, 7, 10], bass: [0, 0, 3, -2], kick: [0, 4, 8, 12], hat: true, lead: 0.07 },
  race: { bpm: 132, root: 57, scale: [0, 2, 4, 7, 9], bass: [0, -3, -5, -7], kick: [0, 4, 8, 12], hat: true, lead: 0.06 },
  raid: { bpm: 92, root: 45, scale: [0, 1, 5, 7, 8], bass: [0, 0, 1, -4], kick: [0, 6, 8], hat: false, lead: 0.05 }
};
let seq = null;
const midi = n => 440 * Math.pow(2, (n - 69) / 12);

export function bgmPlay(name, intensity = 0) {
  ac();
  bgmStop();
  const st = STYLES[name]; if (!st) return;
  let step = 0, next = ctx.currentTime + 0.05, bar = 0;
  const state = { st, intensity, timer: null };
  const tick = () => {
    const spb = 60 / (st.bpm * (1 + state.intensity * 0.18)) / 4;
    while (next < ctx.currentTime + 0.12) {
      const s = step % 16;
      if (s === 0) bar++;
      const b = st.bass[Math.floor(step / 16) % st.bass.length];
      if (st.kick.includes(s)) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(130, next); o.frequency.exponentialRampToValueAtTime(40, next + 0.12); env(g, next, 0.003, 0.7, 0.16); o.connect(g).connect(bgmBus); o.start(next); o.stop(next + 0.2); }
      if (st.hat && s % 2 === 0) { const n = noise(), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'highpass'; f.frequency.value = 7000; env(g, next, 0.001, s % 4 === 2 ? 0.18 : 0.08, 0.04); n.connect(f).connect(g).connect(bgmBus); n.start(next); n.stop(next + 0.06); }
      if (s % 4 === 2 || (state.intensity > 0.5 && s % 2 === 0)) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = midi(st.root - 12 + b); env(g, next, 0.005, 0.16, spb * 1.6); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500 + state.intensity * 900; o.connect(f).connect(g).connect(bgmBus); o.start(next); o.stop(next + spb * 2); }
      if ((s * 7 + bar * 3) % 5 < 2 && s % 2 === 0) { const deg = st.scale[(s * 3 + bar) % st.scale.length]; const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'square'; o.frequency.value = midi(st.root + 12 + b + deg); env(g, next, 0.005, st.lead * (1 + state.intensity), spb * 1.2); o.connect(g).connect(bgmBus); o.start(next); o.stop(next + spb * 1.5); }
      next += spb; step++;
    }
  };
  state.timer = setInterval(tick, 25);
  seq = state;
}
export function bgmIntensity(v) { if (seq) seq.intensity = v; }
export function bgmStop() { if (seq) { clearInterval(seq.timer); seq = null; } }

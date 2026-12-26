/* 소리: 효과음과 배경음악은 모두 코드로 합성한다 (전부 새로 지은 곡). 목소리(심판, 격투가, 보스, 구경꾼, 가수)만 녹음 파일을 쓴다 */
'use strict';
const Sound = (() => {
  let ctx = null, master, sfxBus, musicBus, voxBus, low, sfxRev, musicRev, rev, noiseBuf, sfxDist, musicDist;
  const NOTE = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
  const midi = (n) => {
    if (typeof n === 'number') return n;
    const m = /^([A-G][#b]?)(-?\d)$/.exec(n);
    return m ? NOTE[m[1]] + (parseInt(m[2], 10) + 1) * 12 : 60;
  };
  const freq = (n) => 440 * Math.pow(2, (midi(n) - 69) / 12);

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.9;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
      master.connect(comp); comp.connect(ctx.destination);
      /* low: 중요한 말이 나오는 동안 음악과 효과음을 잠깐 낮추는 자리 [마디, 낮출 크기] */
      low = [[ctx.createGain(), 0.45], [ctx.createGain(), 0.6]];
      musicBus = ctx.createGain(); musicBus.connect(low[0][0]).connect(master);
      sfxBus = ctx.createGain(); sfxBus.connect(low[1][0]).connect(master);
      voxBus = ctx.createGain(); voxBus.connect(master);
      rev = ctx.createConvolver();
      const len = ctx.sampleRate * 1.8, ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = ir.getChannelData(c);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
      }
      rev.buffer = ir;
      const revSend = ctx.createGain(); revSend.gain.value = 0.32;
      revSend.connect(rev); rev.connect(master);
      /* 울림도 효과음과 음악을 따로 보낸다. 한데 모으면 음악을 껐을 때 울림만 남아 들린다 */
      sfxRev = ctx.createGain(); sfxRev.connect(revSend);
      musicRev = ctx.createGain(); musicRev.connect(revSend);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const nd = noiseBuf.getChannelData(0);
      for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
      const curve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 3.5); }
      const shaper = (bus, vol) => {
        const w = ctx.createWaveShaper(), dg = ctx.createGain();
        w.curve = curve; dg.gain.value = vol; w.connect(dg); dg.connect(bus);
        return w;
      };
      sfxDist = shaper(sfxBus, 0.5); musicDist = shaper(musicBus, 1.1);
      applyVolume();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function applyVolume() {
    if (!ctx) return;
    const s = Settings.get('sfx'), m = Settings.get('music');
    sfxBus.gain.value = voxBus.gain.value = s * 0.9; sfxRev.gain.value = s * 1.25;
    musicBus.gain.value = m * 0.55; musicRev.gain.value = m * 1.67;
  }
  const T = () => (ctx ? ctx.currentTime : 0);

  /* 소리 조각을 효과음이나 음악 줄에 잇는다. rev는 울림, dist는 거친 소리 */
  function route(g, o) {
    const mus = o.bus === musicBus;
    g.connect(o.bus || sfxBus);
    if (o.rev) { const s = ctx.createGain(); s.gain.value = o.rev; g.connect(s); s.connect(mus ? musicRev : sfxRev); }
    if (o.dist) g.connect(mus ? musicDist : sfxDist);
  }
  /* 기본 소리 조각 */
  function tone(o) {
    if (!ensure()) return;
    const t = o.t != null ? o.t : T();
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = o.type || 'square';
    osc.frequency.setValueAtTime(o.f || 440, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t + (o.slide || o.dur || 0.1));
    if (o.detune) osc.detune.value = o.detune;
    if (o.vib) {
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = o.vibRate || 5.5; lg.gain.value = o.vib;
      lfo.connect(lg); lg.connect(osc.frequency);
      lfo.start(t + (o.vibDelay || 0.08)); lfo.stop(t + (o.dur || 0.1) + (o.release || 0.05) + 0.05);
    }
    const a = o.attack || 0.003, d = o.dur || 0.1, r = o.release || 0.05, v = o.vol == null ? 0.2 : o.vol;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + a);
    if (o.sustain != null) g.gain.exponentialRampToValueAtTime(Math.max(0.0001, v * o.sustain), t + a + (o.decay || 0.08));
    g.gain.setValueAtTime(o.sustain != null ? Math.max(0.0001, v * o.sustain) : v, t + d);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d + r);
    let node = osc;
    if (o.filter) {
      const f = ctx.createBiquadFilter();
      f.type = o.filter.type || 'lowpass';
      f.frequency.setValueAtTime(o.filter.f || 1200, t);
      if (o.filter.f2) f.frequency.exponentialRampToValueAtTime(o.filter.f2, t + (o.filter.dur || d));
      f.Q.value = o.filter.q || 1;
      node.connect(f); node = f;
    }
    node.connect(g);
    route(g, o);
    osc.start(t); osc.stop(t + d + r + 0.05);
    return osc;
  }
  function noise(o) {
    if (!ensure()) return;
    const t = o.t != null ? o.t : T();
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.ft || 'bandpass';
    f.frequency.setValueAtTime(o.f || 1500, t);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + (o.dur || 0.1));
    f.Q.value = o.q || 1;
    const g = ctx.createGain();
    const v = o.vol == null ? 0.2 : o.vol, d = o.dur || 0.1, a = o.attack || 0.002;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    src.connect(f); f.connect(g); route(g, o);
    src.start(t, Math.random() * 1.5); src.stop(t + d + 0.05);
  }

  /* 효과음 */
  const sfx = {
    click() {
      noise({ f: rand(2600, 3600), q: 1.4, dur: 0.028, vol: 0.09 });
      tone({ type: 'triangle', f: rand(170, 230), f2: 90, dur: 0.018, vol: 0.06, release: 0.02 });
    },
    good(p = 0) { tone({ type: 'square', f: 880 * Math.pow(2, (p % 12) / 12), dur: 0.04, vol: 0.06, release: 0.06 }); },
    /* 맞게 친 글자마다 한 음씩 올라간다 (배경음악과 어울리는 다섯 음 음계) */
    letter(i = 0) { const S5 = [0, 3, 5, 7, 10]; tone({ type: 'triangle', f: 440 * Math.pow(2, (S5[i % 5] + 12 * Math.min(2, Math.floor(i / 5))) / 12), dur: 0.05, vol: 0.13, release: 0.09 }); },
    orb(i = 0) { const S5 = [0, 3, 5, 7, 10]; tone({ type: 'square', f: 880 * Math.pow(2, (S5[i % 5] + 12 * Math.floor(i / 5)) / 12), dur: 0.03, vol: 0.045, release: 0.07 }); },
    spring() { const t = T(); tone({ t, type: 'square', f: 260, f2: 1040, slide: 0.13, dur: 0.12, vol: 0.12, release: 0.06, filter: { f: 2600 } }); tone({ t, type: 'sine', f: 90, f2: 60, dur: 0.05, vol: 0.25 }); },
    boost(g = 1) {
      const t = T();
      tone({ t, type: 'sawtooth', f: 180 + g * 60, f2: 700 + g * 260, slide: 0.28, dur: 0.3, vol: 0.11, release: 0.1, filter: { f: 900, f2: 5200, dur: 0.3, q: 4 } });
      noise({ t, f: 500, f2: 5000, q: 1.2, dur: 0.42, vol: 0.18 });
    },
    brake() { tone({ type: 'sawtooth', f: 520, f2: 200, slide: 0.18, dur: 0.18, vol: 0.06, filter: { f: 1800 } }); },
    error() {
      tone({ type: 'square', f: 130, dur: 0.11, vol: 0.12, release: 0.04, filter: { f: 900 } });
      tone({ type: 'square', f: 123, dur: 0.11, vol: 0.1, release: 0.04, filter: { f: 900 } });
    },
    hit(power = 1) {
      const t = T();
      noise({ t, ft: 'lowpass', f: 2600 + power * 900, f2: 300, dur: 0.12 + power * 0.05, vol: 0.28 + power * 0.08, dist: power > 1 });
      tone({ t, type: 'sine', f: 160 + power * 20, f2: 42, dur: 0.12 + power * 0.06, vol: 0.45, release: 0.06 });
      tone({ t, type: 'square', f: 90, f2: 40, dur: 0.05, vol: 0.12, release: 0.03, filter: { f: 700 } });
      if (power >= 3) noise({ t: t + 0.02, ft: 'bandpass', f: 900, dur: 0.5, vol: 0.18, rev: 0.6 });
    },
    /* 가벼운 한 대: 이어질수록 조금씩 높아진다 */
    jab(n = 0) {
      const t = T(), k = Math.min(10, n);
      noise({ t, ft: 'lowpass', f: 2600 + k * 240, f2: 500, dur: 0.07, vol: 0.2 });
      tone({ t, type: 'sine', f: 185 + k * 12, f2: 70, dur: 0.07, vol: 0.28, release: 0.04 });
    },
    swing() { noise({ f: 500, f2: 2600, q: 2.2, dur: 0.13, vol: 0.16 }); },
    whoosh() { noise({ f: 300, f2: 3500, q: 1.5, dur: 0.32, vol: 0.2 }); },
    jump() { tone({ type: 'square', f: 330, f2: 990, slide: 0.1, dur: 0.1, vol: 0.12, release: 0.05, filter: { f: 3000 } }); },
    land() { tone({ type: 'sine', f: 120, f2: 50, dur: 0.07, vol: 0.25 }); },
    crash() {
      const t = T();
      noise({ t, ft: 'lowpass', f: 4000, f2: 120, dur: 0.75, vol: 0.45, dist: true });
      tone({ t, type: 'sawtooth', f: 220, f2: 40, dur: 0.5, vol: 0.2, filter: { f: 1500, f2: 200 } });
    },
    coin() { const t = T(); tone({ t, type: 'square', f: freq('B5'), dur: 0.06, vol: 0.1 }); tone({ t: t + 0.06, type: 'square', f: freq('E6'), dur: 0.18, vol: 0.1, release: 0.12 }); },
    perfect() {
      const t = T();
      ['C6', 'E6', 'G6', 'C7'].forEach((n, i) => tone({ t: t + i * 0.045, type: 'square', f: freq(n), dur: 0.05, vol: 0.08, release: 0.08, rev: 0.3 }));
    },
    combo(n) { const t = T(); const base = 72 + Math.min(12, Math.floor(n / 5)); [0, 4, 7, 12].forEach((s, i) => tone({ t: t + i * 0.04, type: 'square', f: freq(base + s), dur: 0.05, vol: 0.07, release: 0.06 })); },
    select() { tone({ type: 'square', f: 660, dur: 0.05, vol: 0.1 }); tone({ t: T() + 0.05, type: 'square', f: 990, dur: 0.1, vol: 0.1, release: 0.08 }); },
    move() { tone({ type: 'square', f: 520, dur: 0.03, vol: 0.07, release: 0.02 }); },
    back() { tone({ type: 'square', f: 440, f2: 300, dur: 0.08, vol: 0.08 }); },
    countdown() { tone({ type: 'square', f: 523, dur: 0.12, vol: 0.12, release: 0.05 }); },
    go() { const t = T(); tone({ t, type: 'sawtooth', f: freq('C5'), dur: 0.35, vol: 0.12, filter: { f: 3000 } }); tone({ t, type: 'sawtooth', f: freq('G5'), dur: 0.35, vol: 0.1, filter: { f: 3000 } }); },
    charge() {
      const t = T();
      tone({ t, type: 'sawtooth', f: 110, f2: 880, slide: 0.45, dur: 0.45, vol: 0.12, filter: { f: 400, f2: 5000, dur: 0.45, q: 6 } });
      noise({ t, f: 600, f2: 6000, q: 3, dur: 0.45, vol: 0.08 });
    },
    /* 초필살기 글을 치는 동안 기가 한 단계씩 솟을 때 */
    surge(n = 1) {
      const t = T(), base = 57 + n * 5;
      tone({ t, type: 'sawtooth', f: 90 * n, f2: 700 + n * 400, slide: 0.35, dur: 0.38, vol: 0.12, filter: { f: 500, f2: 6000, dur: 0.35, q: 5 } });
      [0, 7, 12, 16].forEach((s, i) => tone({ t: t + 0.05 + i * 0.05, type: 'square', f: freq(base + s), dur: 0.09, vol: 0.07, release: 0.14, rev: 0.4 }));
      noise({ t, f: 400, f2: 7000, q: 2, dur: 0.4, vol: 0.1 });
    },
    special() {
      const t = T();
      noise({ t, ft: 'bandpass', f: 1200, f2: 300, q: 0.8, dur: 0.6, vol: 0.3, rev: 0.5 });
      tone({ t, type: 'sawtooth', f: 660, f2: 110, dur: 0.5, vol: 0.18, filter: { f: 4000, f2: 300 }, dist: true });
    },
    superFlash() {
      const t = T();
      ['C4', 'G4', 'C5', 'E5', 'G5'].forEach((n) => tone({ t, type: 'sawtooth', f: freq(n), dur: 0.5, vol: 0.07, release: 0.6, rev: 0.5, filter: { f: 5000 } }));
      noise({ t, f: 300, f2: 8000, q: 1, dur: 0.6, vol: 0.18, rev: 0.4 });
    },
    boom() {
      const t = T();
      noise({ t, ft: 'lowpass', f: 3000, f2: 60, dur: 1.4, vol: 0.55, dist: true, rev: 0.7 });
      tone({ t, type: 'sine', f: 90, f2: 25, dur: 1.0, vol: 0.6 });
    },
    ko() {
      sfx.boom();
      const t = T();
      tone({ t: t + 0.05, type: 'sawtooth', f: 440, f2: 55, slide: 1.2, dur: 1.2, vol: 0.12, filter: { f: 2000, f2: 200 }, rev: 0.6 });
    },
    roar() {
      const t = T();
      tone({ t, type: 'sawtooth', f: 70, f2: 50, dur: 1.1, vol: 0.3, vib: 12, vibRate: 9, vibDelay: 0, filter: { f: 700, q: 3 }, dist: true, rev: 0.4 });
      noise({ t, ft: 'lowpass', f: 900, f2: 200, dur: 1.1, vol: 0.25, rev: 0.4 });
    },
    cheer(len = 1.6, vol = 0.18) {
      const t = T();
      for (let i = 0; i < 6; i++) noise({ t: t + i * 0.05, f: rand(900, 2600), q: 0.7, attack: 0.25, dur: len + rand(-0.3, 0.3), vol: vol * rand(0.5, 1), rev: 0.5 });
    },
    cymbal(t) { t = t || T(); noise({ t, ft: 'highpass', f: 5200, dur: 1.3, vol: 0.16, rev: 0.4 }); tone({ t, type: 'sine', f: 110, f2: 46, dur: 0.2, vol: 0.4, release: 0.08 }); },
    boo() { noise({ ft: 'lowpass', f: 500, f2: 300, attack: 0.2, dur: 0.9, vol: 0.16 }); },
    guard() { const t = T(); tone({ t, type: 'square', f: 1200, f2: 800, dur: 0.06, vol: 0.12 }); noise({ t, f: 5000, q: 2, dur: 0.08, vol: 0.12 }); },
    fanfare() {
      const t = T();
      const seq = [['C5', 0, 0.12], ['E5', 0.12, 0.12], ['G5', 0.24, 0.12], ['C6', 0.36, 0.5], ['A5', 0.9, 0.12], ['B5', 1.02, 0.12], ['C6', 1.14, 0.8]];
      seq.forEach(([n, d, l]) => {
        tone({ t: t + d, type: 'square', f: freq(n), dur: l, vol: 0.1, release: 0.15, rev: 0.3 });
        tone({ t: t + d, type: 'sawtooth', f: freq(n) / 2, dur: l, vol: 0.06, release: 0.15, filter: { f: 2000 } });
      });
    },
    lose() {
      const t = T();
      [['E4', 0, 0.3], ['D#4', 0.3, 0.3], ['D4', 0.6, 0.3], ['C#4', 0.9, 0.9]].forEach(([n, d, l]) => tone({ t: t + d, type: 'triangle', f: freq(n), dur: l, vol: 0.18, release: 0.2, vib: 4 }));
    },
  };

  /* ===== 배경음악: 16분음표 단위 순차 재생기 ===== */
  function parseTrack(str) {
    const tok = str.replace(/\|/g, ' ').trim().split(/\s+/);
    const ev = [];
    for (let i = 0; i < tok.length; i++) {
      const k = tok[i];
      if (k === '.' || k === '-') continue;
      let len = 1;
      while (tok[i + len] === '-') len++;
      ev.push({ step: i, len, notes: k.split('+') });
    }
    return { len: tok.length, ev };
  }
  const INST = {
    kick(t, n, len, v) { tone({ t, type: 'sine', f: 150, f2: 42, slide: 0.12, dur: 0.16, vol: 0.55 * v, release: 0.05, bus: musicBus }); tone({ t, type: 'square', f: 900, f2: 200, dur: 0.008, vol: 0.05 * v, bus: musicBus }); },
    snare(t, n, len, v) { noise({ t, f: 1900, q: 0.7, dur: 0.14, vol: 0.28 * v, bus: musicBus }); tone({ t, type: 'triangle', f: 200, f2: 150, dur: 0.06, vol: 0.18 * v, bus: musicBus }); },
    clap(t, n, len, v) { [0, 0.012, 0.024].forEach((d) => noise({ t: t + d, f: 1300, q: 1.2, dur: 0.09, vol: 0.18 * v, bus: musicBus })); },
    hat(t, n, len, v) { noise({ t, ft: 'highpass', f: 7500, dur: 0.035, vol: 0.12 * v, bus: musicBus }); },
    ohat(t, n, len, v) { noise({ t, ft: 'highpass', f: 6500, dur: 0.18, vol: 0.1 * v, bus: musicBus }); },
    tom(t, n, len, v) { tone({ t, type: 'sine', f: freq(n) || 110, f2: (freq(n) || 110) * 0.55, dur: 0.3, vol: 0.5 * v, bus: musicBus }); noise({ t, ft: 'lowpass', f: 700, dur: 0.12, vol: 0.15 * v, bus: musicBus }); },
    taiko(t, n, len, v) { tone({ t, type: 'sine', f: 75, f2: 48, dur: 0.45, vol: 0.7 * v, bus: musicBus }); noise({ t, ft: 'lowpass', f: 400, dur: 0.25, vol: 0.3 * v, bus: musicBus }); },
    janggu(t, n, len, v) { tone({ t, type: 'triangle', f: n === 'hi' ? 420 : 160, f2: n === 'hi' ? 300 : 90, dur: 0.12, vol: 0.3 * v, bus: musicBus }); noise({ t, f: n === 'hi' ? 3000 : 900, q: 2, dur: 0.06, vol: 0.12 * v, bus: musicBus }); },
    bass(t, n, len, v, sd) { tone({ t, type: 'sawtooth', f: freq(n), dur: len * sd * 0.9, vol: 0.2 * v, release: 0.04, filter: { f: 900, f2: 260, dur: 0.18, q: 4 }, bus: musicBus }); },
    sub(t, n, len, v, sd) { tone({ t, type: 'triangle', f: freq(n), dur: len * sd * 0.92, vol: 0.32 * v, release: 0.05, bus: musicBus }); },
    pluck(t, n, len, v, sd) { tone({ t, type: 'square', f: freq(n), dur: Math.min(0.12, len * sd), vol: 0.07 * v, release: 0.1, filter: { f: 3200, f2: 700, dur: 0.15 }, bus: musicBus, rev: 0.25 }); },
    arp(t, n, len, v, sd) { tone({ t, type: 'sawtooth', f: freq(n), dur: Math.min(0.1, len * sd), vol: 0.06 * v, release: 0.08, filter: { f: 4500, f2: 900, dur: 0.12, q: 3 }, bus: musicBus, rev: 0.3 }); },
    lead(t, n, len, v, sd) { tone({ t, type: 'square', f: freq(n), dur: len * sd * 0.92, vol: 0.075 * v, release: 0.08, vib: 5, vibDelay: 0.15, filter: { f: 3800 }, bus: musicBus, rev: 0.3 }); },
    saw(t, n, len, v, sd) { tone({ t, type: 'sawtooth', f: freq(n), dur: len * sd * 0.92, vol: 0.06 * v, release: 0.1, vib: 4, vibDelay: 0.2, filter: { f: 3000 }, bus: musicBus, rev: 0.35 }); tone({ t, type: 'sawtooth', f: freq(n), detune: 12, dur: len * sd * 0.92, vol: 0.05 * v, release: 0.1, filter: { f: 3000 }, bus: musicBus }); },
    brass(t, n, len, v, sd) { tone({ t, type: 'sawtooth', f: freq(n), dur: len * sd * 0.85, vol: 0.09 * v, attack: 0.02, release: 0.12, filter: { f: 500, f2: 2600, dur: 0.08, q: 2 }, bus: musicBus, rev: 0.35 }); },
    pad(t, n, len, v, sd) { for (const d of [-9, 9]) tone({ t, type: 'sawtooth', f: freq(n), detune: d, dur: len * sd, attack: 0.25, vol: 0.035 * v, release: 0.4, filter: { f: 1400 }, bus: musicBus, rev: 0.5 }); },
    epiano(t, n, len, v, sd) { tone({ t, type: 'sine', f: freq(n), dur: len * sd * 0.9, vol: 0.09 * v, sustain: 0.35, decay: 0.4, release: 0.25, bus: musicBus, rev: 0.25 }); tone({ t, type: 'triangle', f: freq(n) * 2, dur: 0.08, vol: 0.03 * v, release: 0.1, bus: musicBus }); },
    guitar(t, n, len, v, sd) { tone({ t, type: 'square', f: freq(n), dur: len * sd * 0.9, vol: 0.05 * v, release: 0.08, filter: { f: 2400, q: 1.5 }, bus: musicBus, dist: true }); },
    flute(t, n, len, v, sd) { tone({ t, type: 'triangle', f: freq(n), dur: len * sd * 0.92, attack: 0.03, vol: 0.1 * v, release: 0.15, vib: 6, vibDelay: 0.12, bus: musicBus, rev: 0.45 }); noise({ t, f: freq(n) * 2, q: 8, dur: 0.06, vol: 0.02 * v, bus: musicBus }); },
  };

  const parse = (song) => song.tracks.map((tr) => Object.assign({}, tr, parseTrack(tr.p)));
  const music = {
    song: null, next: null, playing: false, startT: 0, step: 0, nextT: 0, timer: 0, intensity: 0, tracks: [], listeners: [],
    play(song, intensity = 0) {
      if (!ensure()) return;
      this.stop();
      this.song = song;
      this.intensity = intensity;
      this.stepDur = 60 / song.bpm / 4;
      this.tracks = parse(song);
      this.step = 0;
      this.startT = this.nextT = T() + 0.08;
      this.playing = true;
      this.timer = setInterval(() => this.tick(), 25);
    },
    stop() {
      clearInterval(this.timer);
      this.playing = false;
      this.song = this.next = null;
    },
    /* 박자는 그대로 두고 다음 박부터 다른 반주로 갈아탄다 (마지막 후렴에서 조를 올릴 때) */
    swap(song) { if (this.playing) this.next = parse(song); },
    /* 곡 빠르기를 k배로 바꾼다. 박 번호는 끊기지 않고 이어진다 */
    tempo(k) {
      if (!this.playing) return;
      const d = 60 / this.song.bpm / 4 / k;
      if (Math.abs(d - this.stepDur) < 1e-4) return;
      this.startT = this.nextT - this.step * d;
      this.stepDur = d;
    },
    tick() {
      if (!this.playing) return;
      /* 탭을 잠깐 떠났다 오면 밀린 박자를 한꺼번에 울리지 않고 건너뛴다 */
      const behind = T() - this.nextT;
      if (behind > 0.25) {
        const missed = Math.floor(behind / this.stepDur);
        this.step += missed;
        this.nextT += missed * this.stepDur;
      }
      while (this.nextT < T() + 0.12) {
        if (this.next && this.step % 4 === 0) { this.tracks = this.next; this.next = null; }
        for (const tr of this.tracks) {
          if ((tr.min || 0) > this.intensity) continue;
          if (tr.max != null && this.intensity > tr.max) continue;
          const s = this.step % tr.len;
          for (const e of tr.ev) {
            if (e.step !== s) continue;
            for (const n of e.notes) INST[tr.i](this.nextT, n, e.len, tr.v == null ? 1 : tr.v, this.stepDur);
          }
        }
        const st = this.step, at = this.nextT;
        this.listeners.forEach((f) => f(st, at));
        this.step++;
        this.nextT += this.stepDur;
      }
    },
    /* 박 위상 (0~1), 현재 박 번호 */
    beat() {
      if (!this.playing) return { phase: 0, n: 0 };
      const b = (T() - this.startT) / (this.stepDur * 4);
      return { phase: b - Math.floor(b), n: Math.floor(b) };
    },
    nextGrid(div = 1) {
      if (!this.playing) return T();
      const d = this.stepDur * div;
      const k = Math.ceil((T() - this.startT + 0.005) / d);
      return this.startT + k * d;
    },
    onStep(f) { this.listeners.push(f); return () => { this.listeners = this.listeners.filter((x) => x !== f); }; },
  };

  /* 노래 모드의 전자 목소리: 가수의 녹음을 아직 못 받았거나 목소리를 꺼 두었을 때 대신 부른다.
     친 글자의 모음에 맞는 입 모양(포먼트)으로 부르고, ㅑ·ㅘ 같은 겹홀소리는 미끄러지듯 바뀐다. 첫소리는 짧은 바람·터짐 소리로 흉내 낸다 */
  const VOWEL = { ㅏ: [860, 1400], ㅓ: [640, 1050], ㅗ: [460, 820], ㅜ: [370, 780], ㅡ: [390, 1450], ㅣ: [310, 2600], ㅐ: [620, 2050], ㅔ: [560, 2100] };
  const GLIDE = { ㅑ: 'ㅣㅏ', ㅕ: 'ㅣㅓ', ㅛ: 'ㅣㅗ', ㅠ: 'ㅣㅜ', ㅒ: 'ㅣㅐ', ㅖ: 'ㅣㅔ', ㅘ: 'ㅗㅏ', ㅙ: 'ㅗㅐ', ㅚ: 'ㅜㅔ', ㅝ: 'ㅜㅓ', ㅞ: 'ㅜㅔ', ㅟ: 'ㅜㅣ', ㅢ: 'ㅡㅣ' };
  const HISS = { ㅅ: 5200, ㅆ: 6000, ㅈ: 4200, ㅉ: 4600, ㅊ: 4400, ㅎ: 1800, ㅋ: 2400, ㅌ: 3600, ㅍ: 1400 };
  const POP = { ㄱ: 1, ㄲ: 1, ㄷ: 1, ㄸ: 1, ㅂ: 1, ㅃ: 1 };
  function buzz(n, dur, t, ch, low, vol) {
    const jm = typeof Hangul !== 'undefined' && Hangul.isSyl(ch) ? Hangul.jamo(ch) : ['ㅇ', 'ㅏ'];
    const g2 = GLIDE[jm[1]], v0 = VOWEL[g2 ? g2[0] : jm[1]] || VOWEL['ㅏ'], v1 = VOWEL[g2 ? g2[1] : jm[1]] || v0;
    const nasal = 'ㄴㅁㅇ'.includes(jm[2] || '-') || 'ㄴㅁ'.includes(jm[0]);
    const k = low ? 0.86 : 1.04;
    const f = freq(n) / (low ? 2 : 1);
    const on = HISS[jm[0]] ? 0.035 : 0;
    if (HISS[jm[0]]) noise({ t, f: HISS[jm[0]], q: 1.6, dur: 0.07, vol: 0.05, bus: musicBus });
    if (POP[jm[0]]) noise({ t, ft: 'lowpass', f: 1500, dur: 0.025, vol: 0.09, bus: musicBus });
    const t1 = t + on;
    const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.setValueAtTime(f * 0.97, t1); osc.frequency.exponentialRampToValueAtTime(f, t1 + 0.05);
    const osc2 = ctx.createOscillator(); osc2.type = 'square'; osc2.frequency.value = f; osc2.detune.value = 7;
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 5.8; lg.gain.setValueAtTime(0, t1); lg.gain.linearRampToValueAtTime(f * 0.012, t1 + 0.16); lfo.connect(lg); lg.connect(osc.frequency); lg.connect(osc2.frequency);
    const mix = ctx.createGain(); mix.gain.value = 0.5;
    osc.connect(mix); osc2.connect(mix);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t1);
    g.gain.exponentialRampToValueAtTime(0.5, t1 + 0.025);
    g.gain.exponentialRampToValueAtTime(0.32, t1 + Math.min(0.12, dur * 0.6));
    g.gain.exponentialRampToValueAtTime(dur > 0.5 ? 0.17 : 0.3, t1 + dur);
    g.gain.exponentialRampToValueAtTime(0.0001, t1 + dur + 0.18);
    const band = (a, b, q, gain) => {
      const fl = ctx.createBiquadFilter(); fl.type = 'bandpass'; fl.Q.value = q;
      fl.frequency.setValueAtTime(a * k, t1); if (a !== b) fl.frequency.exponentialRampToValueAtTime(b * k, t1 + 0.11);
      const gg = ctx.createGain(); gg.gain.value = gain; mix.connect(fl); fl.connect(gg); gg.connect(g);
    };
    band(v0[0], v1[0], 5, 1.0);
    band(v0[1], v1[1], 7, 0.85);
    band(nasal ? 280 : 2900, nasal ? 280 : 2900, 4, nasal ? 0.5 : 0.22);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = nasal ? 1600 : 3000;
    const lg2 = ctx.createGain(); lg2.gain.value = 0.15; mix.connect(lp); lp.connect(lg2); lg2.connect(g);
    const out = ctx.createGain(); out.gain.value = vol * 1.6; g.connect(out); /* 반주보다 조금 크게 들리는 크기 */
    route(out, { bus: musicBus, rev: 0.35 });
    const nodes = [osc, osc2, lfo], off = t1 + dur + 0.25;
    nodes.forEach((o) => { o.start(t1); o.stop(off); });
    return { end(at) {
      at = Math.max(at, t1 + 0.05);
      if (at + 0.2 >= off) return;
      out.gain.setTargetAtTime(0, at, 0.03);
      nodes.forEach((o) => o.stop(at + 0.2));
    } };
  }

  /* ===== 노래 모드의 가수 =====
     노랫말에 나오는 음절을 한 높이로 곧게 녹음해 두고(assets/sing/voice, 자리표는 js/data/singvoice.js) 부를 음으로 옮긴다.
     목청이 한 번 떨리는 길이(P)씩 잘라 새 간격으로 다시 포개므로 음만 바뀌고 목소리의 빛깔은 남는다.
     홀소리는 고른 가운데를 오가며 얼마든지 길게 끌고, 받침은 맺을 때 붙인다 */
  const singers = new Map();
  let singer = null;
  /* 이 노래를 부를 가수를 부른다. 녹음은 노래마다 따로 받고 세 묶음까지만 들고 있는다 */
  function loadSinger(song, who) {
    singer = null;
    const list = SING_VOICE.songs[song], key = song + '-' + who;
    if (!list || !Settings.get('voice') || !ensure()) return;
    let k = singers.get(key);
    if (k) singers.delete(key);
    else {
      k = { at: {}, done: new Map(), prev: {} };
      fetch(`assets/sing/voice/${key}.mp3`)
        .then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
        .then((a) => ctx.decodeAudioData(a))
        .then((buf) => {
          const ms = buf.sampleRate / 1000;
          let at = 0;
          [...list.syl].forEach((c, i) => {
            const q = list[who].slice(i * 4, i * 4 + 4);
            k.at[c] = [0, ...q].map((v) => Math.round((at + v) * ms));
            at += q[3] + SING_VOICE.gap;
          });
          k.P = buf.sampleRate / SING_VOICE.hz[who];
          k.x = buf.getChannelData(0);
        })
        .catch(() => { setTimeout(() => singers.delete(key), 30000); });
    }
    singers.set(key, k);
    if (singers.size > 3) singers.delete(singers.keys().next().value);
    singer = k;
  }
  const waiting = () => !!(singer && !singer.x);
  const canSing = (ch) => !!(singer && singer.x && singer.at[ch] && Settings.get('voice'));
  /* 첫소리(ㅅ·ㅊ 같은 바람 소리)가 먼저 나고 홀소리가 박자에 닿도록 앞당길 시간(초) */
  const lead = (ch, inner) => { if (!canSing(ch)) return 0; const [s, vs] = singer.at[ch], l = (vs - s) / ctx.sampleRate; return l - soft(ch, l, inner); };
  /* 낱말 안의 ㄱㄷㅂㅈ는 목청이 끊기지 않아 바람 소리가 아주 짧다. 그만큼 잘라 낼 길이(초) */
  const soft = (ch, l, inner) => (inner && [0, 3, 7, 12].includes(Math.floor((ch.charCodeAt(0) - 0xac00) / 588)) ? Math.max(0, l - 0.026) : 0);
  const HANN = Float32Array.from({ length: 513 }, (_, i) => 0.5 + 0.5 * Math.cos((Math.PI * i) / 512));
  /* 한 음절을 f(Hz)로 옮긴 소리. body는 [a, b] 사이를 돌려 이으면 끝없이 이어지고, coda는 받침과 맺음 */
  function retune(k, ch, f) {
    const key = ch + Math.round(f * 4);
    let r = k.done.get(key);
    if (r) return r;
    const { x, P } = k, sr = ctx.sampleRate, [s, vs, v0, v1, e] = k.at[ch];
    /* 떨림의 꼭대기: 울리는 곳을 한 주기로 접어서 힘이 가장 센 자리 */
    const H = Math.floor(P), fold = new Float32Array(H);
    for (let i = Math.max(vs, v0 - 20 * H); i < v1; i++) fold[Math.min(H - 1, Math.floor((i - vs) % P))] += x[i] * x[i];
    const w = Math.max(1, H >> 3);
    let top = 0, m0 = vs;
    for (let i = 0; i < H; i++) { let a = 0; for (let j = -w; j <= w; j++) a += fold[(i + j + H) % H]; if (a > top) { top = a; m0 = vs + i; } }
    const lay = (out, at, i, g) => {
      const c = m0 + i * P - at, z = Math.min(out.length - 1, Math.floor(at + P));
      for (let n = Math.max(0, Math.ceil(at - P)); n <= z; n++) {
        const q = c + n, j = Math.floor(q);
        out[n] += g * HANN[(Math.abs(n - at) / P * 512) | 0] * (x[j] + (x[j + 1] - x[j]) * (q - j));
      }
    };
    const a = Math.max(0, Math.ceil((v0 - m0) / P)), L = Math.max(2, Math.floor((v1 - m0) / P) - a), M = L * 2;
    const p = Math.round((M * sr) / f) / M, g = Math.sqrt(p / P), from = m0 - s, J = Math.ceil((a * P) / p);
    const la = Math.ceil(from + J * p + P), lb = la + Math.round(M * p), out = new Float32Array(lb + 8);
    for (let n = 0; n < from; n++) out[n] = x[s + n] * (n > from - P ? HANN[((n - from + P) / P * 512) | 0] : 1);
    for (let j = 0, at = from; at - P < out.length; at = from + ++j * p) {
      const o = (j - J) % M;
      lay(out, at, j < J ? Math.round((j * p) / P) : a + (o <= L ? o : M - o), g);
    }
    const end = new Float32Array(e - v1 + H);
    for (let at = 0; at < e - v1; at += p) lay(end, at, Math.round((v1 - m0 + at) / P), g);
    const wrap = (d) => { const b = ctx.createBuffer(1, d.length, sr); b.copyToChannel(d, 0); return b; };
    r = { body: wrap(out), coda: wrap(end), a: la / sr, b: lb / sr, tail: (e - v1) / sr, lead: (vs - s) / sr };
    if (k.done.size > 150) k.done.clear();
    k.done.set(key, r);
    return r;
  }
  /* 떨림(농현): [깊이, 빠르기, 떨기 시작하는 때] */
  const VIB = { pop: [0.006, 5.7, 0.28], ballad: [0.008, 5.3, 0.24], gugak: [0.017, 4.7, 0.2] };
  function sung(k, n, dur, t, ch, low, vol, style, inner) {
    const f = freq(n) / (low ? 2 : 1), r = retune(k, ch, f), cut = soft(ch, r.lead, inner), t0 = Math.max(T() + 0.004, t - r.lead + cut), beat = t0 + r.lead - cut;
    const src = ctx.createBufferSource(), env = ctx.createGain(), rel = ctx.createGain(), out = ctx.createGain();
    src.buffer = r.body; src.loop = true; src.loopStart = r.a; src.loopEnd = r.b;
    /* 바로 앞 음에서 미끄러져 들어온다 */
    const was = k.prev[vol], pr = src.playbackRate;
    pr.setValueAtTime(was && t0 - was.end < 0.2 ? clamp(was.f / f, 0.94, 1.06) : 0.975, t0);
    pr.setTargetAtTime(1, Math.max(t0 + 0.002, beat - 0.01), 0.028);
    const lfo = ctx.createOscillator(), vib = VIB[style], end = beat + dur;
    if (vib && dur > 0.4) {
      const lg = ctx.createGain(); lfo.frequency.value = vib[1]; lg.gain.value = 0;
      lg.gain.setValueAtTime(0, beat + vib[2]); lg.gain.linearRampToValueAtTime(vib[0], beat + vib[2] + 0.3);
      lfo.connect(lg); lg.connect(pr); lfo.start(beat); lfo.stop(end + 0.4);
    } else if (!vib) pr.setTargetAtTime(0.96, beat + dur * 0.5, 0.08); /* 랩은 말끝을 조금 떨어뜨린다 */
    env.gain.setValueAtTime(0, t0); env.gain.linearRampToValueAtTime(cut ? 0.45 : 1, t0 + 0.006); env.gain.linearRampToValueAtTime(1, beat + 0.012);
    env.gain.setTargetAtTime(dur > 0.5 ? 0.62 : 0.85, beat + 0.14, dur * 0.45);
    src.connect(env); env.connect(rel); rel.connect(out);
    out.gain.value = vol * 1.6;
    route(out, { bus: musicBus, rev: 0.4 });
    src.start(t0, cut);
    const me = (k.prev[vol] = { f, end });
    let tail = null;
    /* at에서 맺는다: 받침이 있으면 at 조금 앞에서 붙인다 */
    const close = (at, fade) => {
      const c = Math.max(T() + 0.005, t0 + 0.03, at - r.tail * 0.6);
      rel.gain.cancelScheduledValues(0); rel.gain.setValueAtTime(1, c); rel.gain.linearRampToValueAtTime(0, c + fade);
      src.stop(c + fade + 0.01);
      if (tail) tail.disconnect();
      const s2 = ctx.createBufferSource(); tail = ctx.createGain();
      s2.buffer = r.coda; tail.gain.setValueAtTime(0, c); tail.gain.linearRampToValueAtTime(0.8, c + 0.018);
      s2.connect(tail); tail.connect(out); s2.start(c);
      me.end = at;
    };
    close(end, 0.03);
    return { end(at) { if (at < me.end) close(at, 0.03); } };
  }
  /* 한 음절을 부른다. dur만큼 끌다가 맺고, 돌려주는 end(t)를 부르면 그 자리에서 맺는다 (다음 음절이 나올 때) */
  function voice(n, dur = 0.32, t, ch = '아', low = false, vol = 1, style = 'pop', inner = false) {
    if (!ensure()) return null;
    t = t || T();
    return canSing(ch) ? sung(singer, n, dur, t, ch, low, vol, style, inner) : buzz(n, dur, t, ch, low, vol);
  }
  /* 관객이 한목소리로 외치는 한 음절: 같은 소리를 굵기와 때를 조금씩 달리해 여럿이 겹친다 */
  function chant(n, dur, t, ch, low) {
    if (!canSing(ch)) { buzz(n, dur, t, ch, true, 0.4); buzz(n, dur, t + 0.018, ch, false, 0.25); return; }
    const f = freq(n) / (low ? 2 : 1);
    for (const [size, late, pan] of [[1, 0, 0], [0.9, 0.022, -0.7], [1.1, 0.014, 0.7], [0.95, 0.034, 0.4], [1.05, 0.028, -0.4]]) {
      const r = retune(singer, ch, f / size), src = ctx.createBufferSource(), g = ctx.createGain(), side = ctx.createStereoPanner(), t0 = Math.max(T(), t - r.lead) + late;
      src.buffer = r.body; src.loop = true; src.loopStart = r.a; src.loopEnd = r.b; src.playbackRate.value = size; side.pan.value = pan;
      g.gain.setValueAtTime(0.42, t0 + r.lead + dur * 0.7); g.gain.linearRampToValueAtTime(0, t0 + r.lead + dur);
      src.connect(g); g.connect(side); route(side, { bus: musicBus, rev: 0.6 });
      src.start(t0); src.stop(t0 + r.lead + dur + 0.02);
    }
  }

  /* ===== 목소리: 심판, 격투가, 보스, 구경꾼 (녹음은 assets/voice, 위치표는 js/data/voice.js) ===== */
  const vox = {}, last = {}, talk = {};
  /* 묶음을 뒤에서 미리 받아 둔다. 못 받으면 목소리 없이 그대로 하고, 30초 뒤부터 다시 받아 본다 */
  function loadVoice(...who) {
    for (const g of who) {
      if (vox[g] || !VOICES[g] || (g !== 'crowd' && !Settings.get('voice')) || !ensure()) continue;
      vox[g] = {};
      fetch(`assets/voice/${g}.mp3`)
        .then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
        .then((a) => ctx.decodeAudioData(a))
        .then((buf) => { vox[g].buf = buf; })
        .catch(() => { setTimeout(() => { delete vox[g]; }, 30000); });
    }
  }
  /* 한마디 한다. line이 여럿이면 바로 앞에 안 한 것 가운데 하나를 고른다.
     한 사람은 한 번에 한마디만: 더 중요한 말(pri)을 하는 중이면 건너뛰고, 아니면 앞말을 끊는다.
     at 몇 초 뒤에, gap 비슷하게 중요한 앞말이 끝나고 이만큼은 쉬기, duck 음악과 효과음을 잠깐 낮추기 */
  const say = (who, line, o) => { if (Settings.get('voice')) clip(who, line, o); };
  function clip(who, line, { at = 0, gap = 0, pri = 0, vol = 1, pan = 0, echo = 0.18, duck = false } = {}) {
    if (!Settings.get('sfx') || !vox[who] || !vox[who].buf || !ensure()) return;
    if (Array.isArray(line)) line = pick(line.filter((x) => x !== last[who]));
    const [from, len] = VOICES[who][line], t = T() + at, was = talk[who];
    if (was && was.pri >= pri && t < was.end + gap && (gap || was.pri > pri)) return;
    if (was && t < was.end) { was.out.gain.setTargetAtTime(0, t, 0.012); was.src.stop(t + 0.08); }
    const src = ctx.createBufferSource(), out = ctx.createGain(), side = ctx.createStereoPanner();
    src.buffer = vox[who].buf; out.gain.value = vol * 1.5; side.pan.value = pan;
    src.connect(out); out.connect(side);
    route(side, { bus: voxBus, rev: echo });
    src.start(t, from, len + 0.04);
    if (duck) for (const [g, v] of low) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(v, t, 0.03); g.gain.setTargetAtTime(1, t + len, 0.15); }
    last[who] = line;
    talk[who] = { src, out, pri, end: t + len };
  }
  const SHOUT = ['a1', 'a2', 'a3', 'a4'], CRY = ['h1', 'h2'];
  /* 심판은 가운데에서 크게 울린다 */
  const announce = (line, at) => say('ann', line, { at, pri: 9, vol: 1.15, echo: 0.5, duck: true });
  /* 구경꾼 함성은 효과음이라 목소리 설정과 상관없이 난다. ooh 오오!, wow 와아!, roar 큰 함성, n_이름 이름 부르기. 아직 못 받았으면 바람 소리로 흉내 낸다 */
  function crowd(line, vol = 0.5, at = 0) {
    if (vox.crowd && vox.crowd.buf) clip('crowd', line, { at, vol, gap: 0.05, pri: { ooh: 0, wow: 1, roar: 3 }[line] ?? 2, echo: 0.1 });
    else if (line[0] !== 'n') sfx.cheer({ ooh: 0.5, wow: 1, roar: 2 }[line], vol * 0.2);
  }
  function hush() {
    for (const k in talk) { talk[k].src.stop(); delete talk[k]; }
    if (low) for (const [g] of low) { g.gain.cancelScheduledValues(0); g.gain.value = 1; }
  }

  return { ensure, applyVolume, tone, noise, sfx, music, voice, chant, lead, loadSinger, waiting, loadVoice, say, announce, crowd, hush, SHOUT, CRY, freq, midi, get ctx() { return ctx; }, now: T };
})();

/* ===== 새로 지은 배경음악들 ===== */
const SONGS = {
  lobby: {
    bpm: 118,
    tracks: [
      { i: 'kick', p: 'x . . . x . . . x . . . x . . .' },
      { i: 'snare', p: '. . . . x . . . . . . . x . . .', v: 0.8 },
      { i: 'hat', p: '. . x . . . x . . . x . . . x x', v: 0.8 },
      { i: 'sub', p: 'C3 - - . C3 . G2 . A2 - - . A2 . E2 . | F2 - - . F2 . C3 . G2 - - . G2 . D3 .' },
      { i: 'pluck', p: 'C5 E5 G5 E5 C5 E5 G5 C6 A4 C5 E5 C5 A4 C5 E5 A5 | F4 A4 C5 A4 F4 A4 C5 F5 G4 B4 D5 B4 G4 B4 D5 G5' },
      { i: 'lead', p: 'E5 - - D5 C5 - D5 - E5 - G5 - E5 - - - | C5 - - D5 E5 - D5 - C5 - B4 - D5 - - - | E5 - - D5 C5 - D5 - E5 - G5 - A5 - - - | G5 - E5 - D5 - C5 - D5 - - - C5 - - -', min: 1 },
    ],
  },
  runner: {
    bpm: 128,
    tracks: [
      { i: 'kick', p: 'x . . . x . . . x . . . x . . .' },
      { i: 'clap', p: '. . . . x . . . . . . . x . . .', v: 0.8 },
      { i: 'hat', p: '. . x . . . x . . . x . . . x .', v: 0.9 },
      { i: 'hat', p: 'x x . x x x . x x x . x x x . x', v: 0.45, min: 2 },
      { i: 'bass', p: '. A2 . A2 . A2 . A2 . A2 . A2 . A3 . A2 | . F2 . F2 . F2 . F2 . F2 . F2 . F3 . F2 | . C3 . C3 . C3 . C3 . C3 . C3 . C4 . C3 | . G2 . G2 . G2 . G2 . G2 . G2 . G3 . B2' },
      { i: 'pad', p: 'A3+C4+E4 - - - - - - - - - - - - - - - | F3+A3+C4 - - - - - - - - - - - - - - - | C4+E4+G4 - - - - - - - - - - - - - - - | G3+B3+D4 - - - - - - - - - - - - - - -', v: 0.8 },
      { i: 'arp', p: 'A4 C5 E5 A5 E5 C5 A4 C5 E5 A5 E5 C5 A4 C5 E5 C5 | F4 A4 C5 F5 C5 A4 F4 A4 C5 F5 C5 A4 F4 A4 C5 A4 | C5 E5 G5 C6 G5 E5 C5 E5 G5 C6 G5 E5 C5 E5 G5 E5 | G4 B4 D5 G5 D5 B4 G4 B4 D5 G5 D5 B4 G4 B4 D5 B4', min: 1 },
      { i: 'saw', p: 'E5 - - - D5 - C5 - D5 - - - E5 - A4 - | C5 - - - A4 - C5 - D5 - - - C5 - - - | E5 - - - G5 - E5 - D5 - - - C5 - D5 - | B4 - - - G4 - B4 - D5 - - - E5 - - -', min: 2 },
    ],
  },
  raid: {
    bpm: 140,
    tracks: [
      { i: 'taiko', p: 'x . . . . . x . x . . . . . . . | x . . . . . x . x . . . x . x .' },
      { i: 'tom', p: '. . . . A2 . . . . . D3 . . . . . | . . . . A2 . . . . . D3 . A2 . A2 .', v: 0.7 },
      { i: 'hat', p: 'x . x x x . x x x . x x x . x x', v: 0.4, min: 1 },
      { i: 'snare', p: '. . . . x . . . . . . . x . . .', v: 0.7, min: 1 },
      { i: 'sub', p: 'D2 - - - - - - - D2 - - - - - D2 - | Bb1 - - - - - - - Bb1 - - - - - Bb1 - | C2 - - - - - - - C2 - - - - - C2 - | A1 - - - - - - - A1 - - - A1 - A1 -' },
      { i: 'brass', p: 'D4+F4+A4 - - . . . D4+F4+A4 . . . . . . . . . | Bb3+D4+F4 - - . . . Bb3+D4+F4 . . . . . . . . . | C4+E4+G4 - - . . . C4+E4+G4 . . . . . . . . . | A3+C#4+E4 - - . . . A3+C#4+E4 . A3+C#4+E4 . . . . . . .', v: 0.9 },
      { i: 'pad', p: 'D4+F4+A4 - - - - - - - - - - - - - - - | Bb3+D4+F4 - - - - - - - - - - - - - - - | C4+E4+G4 - - - - - - - - - - - - - - - | A3+C#4+E4 - - - - - - - - - - - - - - -', v: 0.9 },
      { i: 'saw', p: 'A5 - - - - - G5 F5 E5 - F5 - D5 - - - | D5 - - - F5 - E5 D5 C5 - D5 - Bb4 - - - | C5 - - - E5 - G5 - F5 - E5 - C5 - - - | E5 - - - C#5 - A4 - C#5 - E5 - A5 - - -', min: 2 },
    ],
  },
  fight: {
    bpm: 152,
    tracks: [
      { i: 'kick', p: 'x . . . . . x . x . . . . . . . | x . . . . . x . x . x . . . . .' },
      { i: 'snare', p: '. . . . x . . . . . . . x . . x' },
      { i: 'hat', p: 'x . x . x . x . x . x . x . x x', v: 0.7 },
      { i: 'bass', p: 'E2 E2 E3 E2 E2 E2 E3 E2 E2 E2 E3 E2 D2 D2 D3 D2 | C2 C2 C3 C2 C2 C2 C3 C2 D2 D2 D3 D2 B1 B1 B2 B1' },
      { i: 'guitar', p: 'E4+B4 . . E4+B4 . . E4+B4 . . . D4+A4 . . . D4+A4 . | C4+G4 . . C4+G4 . . C4+G4 . D4+A4 . . . B3+F#4 . B3+F#4 .', v: 0.9 },
      { i: 'lead', p: 'B4 - - - E5 - - - G5 - F#5 - E5 - D5 - | E5 - - - - - - - B4 - - - - - - - | C5 - - - E5 - G5 - A5 - G5 - F#5 - E5 - | F#5 - - - - - - - D#5 - - - B4 - - -', min: 1 },
      { i: 'arp', p: 'E5 G5 B5 G5 E5 G5 B5 G5 D5 F#5 A5 F#5 D5 F#5 A5 F#5 | C5 E5 G5 E5 C5 E5 G5 E5 B4 D#5 F#5 D#5 B4 D#5 F#5 B5', min: 2, v: 0.8 },
    ],
  },
  fight2: {
    bpm: 144,
    tracks: [
      { i: 'janggu', p: 'lo . . hi . . lo . lo . hi . lo . hi .' },
      { i: 'kick', p: 'x . . . . . x . . . x . . . . .' },
      { i: 'snare', p: '. . . . x . . . . . . . x . . .', v: 0.6 },
      { i: 'bass', p: 'A2 - A2 . C3 . A2 . D3 - D3 . C3 . G2 . | A2 - A2 . C3 . A2 . E3 - D3 . C3 . E2 .' },
      { i: 'flute', p: 'A5 - - - C6 - A5 G5 E5 - - - G5 - A5 - | D6 - C6 - A5 - G5 - A5 - - - - - - - | E5 - G5 - A5 - C6 - D6 - E6 - D6 - C6 - | A5 - G5 - E5 - D5 - E5 - - - - - - -' },
      { i: 'pluck', p: 'A4 . E5 . A4 . E5 . D5 . A4 . G4 . D5 . | A4 . E5 . A4 . C5 . E5 . D5 . C5 . B4 .', min: 1, v: 0.9 },
    ],
  },
  victory: {
    bpm: 120,
    tracks: [
      { i: 'kick', p: 'x . . . x . . . x . . . x . . .' },
      { i: 'snare', p: '. . . . x . . . . . . . x . . .' },
      { i: 'sub', p: 'C3 - - - G2 - - - A2 - - - F2 - - -' },
      { i: 'lead', p: 'G5 - E5 - G5 - C6 - B5 - A5 - G5 - - - | A5 - F5 - A5 - D6 - C6 - B5 - C6 - - -' },
      { i: 'pluck', p: 'C5 E5 G5 E5 B4 D5 G5 D5 A4 C5 E5 C5 F4 A4 C5 A4' },
    ],
  },
};

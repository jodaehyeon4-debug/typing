/* 낱말 러너: 글자판에서 튀어나온 글쇠 '타닥이'가 밤의 책상 위를 박자에 맞춰 달린다. 낱말을 치고 Space를 누르면 장애물 앞 발판이 켜지고 저절로 뛴다
   구간마다 모드가 바뀐다: 달리기 · 종이비행기(낱말을 치면 색연필이 막은 문이 열린다) · 거꾸로(위쪽 자를 달린다)
   미리 쳐 둔 낱말이 쌓이면 부스터(×1.5·×2·×3)가 걸리고, 여유가 줄면 저절로 풀린다. 부딪힌 뒤에는 잠깐 느려진다
   틀리지 않고 친 장애물의 별 코인, 8번 연속 깨끗하게 치면 피버(점수 2배) */
'use strict';
const Runner = (() => {
  const GY = 178;
  const CEIL = 44;
  const START = 64; /* 타닥이가 서는 화면 x (부스터 때는 조금 앞으로 나간다) */
  const RMODE = {
    cube: { name: '달리기', col: '#9bd158', pal: 2 },
    ship: { name: '종이비행기', col: '#f58a94', pal: 1 },
    grav: { name: '거꾸로', col: '#ffd04a', pal: 3 },
  };
  const GAPS = [GY - 30, GY - 62, GY - 94];
  const BPM = 128;
  const BEAT = 60 / BPM;
  const GEARS = [1, 1.5, 2, 3];
  const WAITS = [1, 0.85, 0.7, 0.55, 0.42, 0.32]; /* 입문에서 손을 기다려 주는 정도 */
  const SPEEDS = [
    { name: '입문', kpm: 60, px: 64, tag: '내 속도' },
    { name: '1단', kpm: 90, px: 72 },
    { name: '2단', kpm: 150, px: 84 },
    { name: '3단', kpm: 220, px: 96 },
    { name: '4단', kpm: 300, px: 108 },
  ];
  const LEVELS = [
    { name: '한밤의 책상', bg: 'rn_town', words: 1, secs: ['cube', 'ship', 'cube'] },
    { name: '종이 은하', bg: 'rn_paper', words: 2, secs: ['cube', 'grav', 'ship'] },
    { name: '블랙홀 질주', bg: 'hole', words: 3, hole: true, secs: ['ship', 'grav', 'cube', 'ship'] },
  ];
  const INK = '#1d1612', CREAM = '#fbf3dc';
  /* 구간 색: 색연필 다섯 자루 [본색, 밝은 색, 짙은 색, 그늘] */
  const PAL = [
    ['#5fd0c0', '#d0f7ea', '#1f8d8c', '#0b3b42'],
    ['#f58a94', '#ffe2da', '#cf4667', '#5a1430'],
    ['#9bd158', '#e8f7bd', '#57952f', '#1f3d14'],
    ['#ffd04a', '#fff5c8', '#dd931c', '#6b380a'],
    ['#7ab8f0', '#e2f4ff', '#3a80cc', '#182f5c'],
  ];
  /* 가까운 층의 물건 자리 [x, 폭]. 물건마다 따로 박자에 맞춰 들썩이거나 흔들린다 */
  const NEAR_W = 520;
  const DESK = [[4, 104], [118, 76], [190, 92], [284, 26], [314, 66], [384, 44], [428, 40], [462, 54]];
  const MOBILE = [[14, 40], [78, 54], [146, 24], [188, 58], [262, 54], [330, 46], [392, 44], [452, 60]];
  /* 블랙홀 코스에서 쓰는 소행성 */
  const ROCKS = [[0, 68, 62], [68, 56, 52], [124, 44, 44], [168, 34, 36]];
  const RAINBOW = ['#f0626a', '#ffd04a', '#9bd158', '#5fd0c0', '#b79ae8'];
  /* 속도 글쇠 색: 입문은 하늘색 */
  const spPal = (i) => (i + 4) % 5;
  /* w·h: 그림 크기, hit: 부딪히는 자리(장애물 왼쪽 끝에서), jl·min: 뛰는 거리(박자·최소 px), jh: 높이 */
  const TYPES = {
    spike: { w: 26, h: 29, hit: -7, jl: 1.25, min: 52, jh: 46 },
    double: { w: 46, h: 29, hit: -7, jl: 1.5, min: 74, jh: 54 },
    tall: { w: 24, h: 44, hit: -9, jl: 1.75, min: 62, jh: 66 },
    pit: { w: 48, h: 0, hit: 3, jl: 2.0, min: 72, jh: 46 },
    saw: { w: 46, h: 30, hit: -6, jl: 1.75, min: 78, jh: 60 },
    gate: { w: 36, h: 0, hit: -8, jl: 1.25, min: 40, jh: 0 },
  };
  /* 낱말 길이마다 나올 수 있는 장애물 (같은 것이 이어지지 않게 차례로 고른다) */
  const SETS = [['spike', 'double', 'tall'], ['double', 'tall', 'saw', 'spike'], ['pit', 'saw', 'tall', 'double']];

  /* 부품 시트: 한 벌이 150줄, 구간 색마다 한 벌씩 다섯 벌 */
  const PART_H = 150;
  const PART = {
    portal: [0, 0, 32, 52], col: [33, 0, 36, 50], saw0: [70, 0, 46, 46], saw1: [117, 0, 46, 46], saw2: [164, 0, 46, 46], saw3: [0, 53, 46, 46],
    goal: [47, 53, 50, 46], tall: [98, 53, 24, 44], floor: [123, 53, 40, 34], cap: [164, 53, 36, 30], spike: [201, 53, 26, 29], double: [0, 100, 46, 29],
    life: [47, 100, 11, 11], life0: [59, 100, 11, 11], star: [71, 100, 11, 11], star0: [83, 100, 11, 11], dig: [95, 100, 40, 5], check: [47, 112, 13, 11], flag: [61, 112, 11, 13],
    coin0: [139, 100, 20, 20], coin1: [160, 100, 20, 20], coin2: [181, 100, 20, 20], coin3: [202, 100, 20, 20], ship: [0, 130, 51, 20], pad: [52, 130, 30, 16], padon: [83, 130, 30, 16],
  };
  /* 타닥이: 44x40칸, 한 줄에 일곱. 0~5 달리기, 6~11 신나서, 12~17 놀라서, 18 도약, 19 떨어짐, 20 웅크림, 21 내려앉음, 22 부딪힘, 23·24 만세, 25 앉음, 26·27 서 있기 */
  const HW = 44, HH = 40, HF = 39;
  function hero(c, f, x, y, o) { /* x: 몸 가운데, y: 발바닥이 닿는 줄 */
    const im = G.img.hero;
    if (!im) return;
    const sx = (f % 7) * HW, sy = Math.floor(f / 7) * HH;
    if (!o) { c.drawImage(im, sx, sy, HW, HH, Math.round(x) - 22, Math.round(y) - HF, HW, HH); return; }
    c.save();
    if (o.a != null) c.globalAlpha = o.a;
    c.translate(Math.round(x), Math.round(y));
    if (o.fy) c.scale(1, -1);
    if (o.sy) c.transform(2 - o.sy, 0, 0, o.sy, 0, 0);
    if (o.rot) { c.translate(0, -16); c.rotate(o.rot * Math.PI / 2); c.drawImage(im, sx, sy, HW, HH, -22, -24, HW, HH); }
    else c.drawImage(im, sx, sy, HW, HH, -22, -HF, HW, HH);
    c.restore();
  }
  /* o: fx·fy(뒤집기), a(투명도), h(위에서 몇 줄만), w0·w1(가로 일부) */
  function part(c, n, x, y, pal, o) {
    const im = G.img.parts;
    if (!im) return;
    const [sx, sy, w, h0] = PART[n];
    const X = Math.round(x), Y = Math.round(y);
    if (!o) { c.drawImage(im, sx, sy + pal * PART_H, w, h0, X, Y, w, h0); return; }
    const h = o.h || h0, a = o.w0 || 0, b = o.w1 || w;
    c.save();
    if (o.a != null) c.globalAlpha = o.a;
    if (o.fx || o.fy) { c.translate(o.fx ? X + w : X, o.fy ? Y + h : Y); c.scale(o.fx ? -1 : 1, o.fy ? -1 : 1); c.drawImage(im, sx + a, sy + pal * PART_H, b - a, h, a, 0, b - a, h); }
    else c.drawImage(im, sx + a, sy + pal * PART_H, b - a, h, X + a, Y, b - a, h);
    c.restore();
  }

  let S = null;

  /* 쪽지: 크림색 종이에 진한 글씨. 무대 위의 낱말은 모두 여기에 적힌다 */
  function note(c, str, x, y, o = {}) {
    const t = G.textCanvas(str, { bold: true, outline: null, color: o.color || '#2a2019' }), w = t.width + 5, X = Math.round(x - w / 2), Y = Math.round(y - 8);
    c.fillStyle = INK; c.fillRect(X, Y, w, 16);
    c.fillStyle = o.bg || '#d9cba6'; c.fillRect(X + 1, Y + 1, w - 2, 14);
    c.fillStyle = o.lo || '#b3a27a'; c.fillRect(X + 1, Y + 14, w - 2, 1);
    c.drawImage(t, X + 3, Y + ((16 - t.height) >> 1) + 3);
  }
  function tri(c, x, y, w, h, col) { /* 오른쪽을 보는 세모 */
    c.fillStyle = col;
    for (let i = 0; i < w; i++) { const k = Math.round((h / 2) * (1 - i / w)); if (k > 0) c.fillRect(Math.round(x) + i, Math.round(y) - k, 1, k * 2); }
  }

  /* ---------- 길 만들기 ---------- */
  /* 한 구간의 낱말 수: 천천히 치는 속도에서는 한 판이 너무 길어지지 않게 여섯 개, 아직 손이 느린 학생은 네 개 */
  const perSec = () => (S.speed > 1 ? 8 : !S.speed && S.best > 0 && S.best < (LEVELS[S.level].hole ? 60 : 35) ? 4 : 6);
  function pickWords(n) {
    const lv = LEVELS[S.level];
    const pool = wordsFor(lv.words - (S.speed === 0 ? 1 : 0));
    let list = shuffle(pool);
    while (list.length < n) list = list.concat(shuffle(pool));
    list = list.slice(0, n);
    /* '내 기록'에서 연습하러 왔으면 자주 틀린 글자가 든 말로 길을 채우고, 보통 때는 그런 낱말을 몇 개만 섞는다 */
    const weak = S.opts.weak ? Coach.weakRun(n, S.speed ? 12 : 9) : Coach.weakWords(pool, 4);
    let k = n - 1;
    for (const w of weak) if (!list.includes(w)) list[k--] = w;
    /* 뒤 구간으로 갈수록 긴 낱말이 나온다. 구간 안에서는 섞는다 */
    list.sort((a, b) => Hangul.keysOf(a) - Hangul.keysOf(b));
    const out = [];
    const per = perSec();
    for (let i = 0; i < n; i += per) out.push(...shuffle(list.slice(i, i + per)));
    return out;
  }
  function build() {
    const sp = SPEEDS[S.speed];
    const lv = LEVELS[S.level];
    const per = perSec(), n = lv.secs.length * per;
    const words = pickWords(n);
    S.obs = []; S.portals = []; S.orbs = []; S.oi = 0;
    let px = sp.px;
    const kps = sp.kpm / 60;
    let x = START + 4 * BEAT * px;
    let sec = 0, lastGap = 1, lastType = '', prevEnd = null;
    for (let i = 0; i < n; i++) {
      const w = words[i];
      const keys = Hangul.keysOf(w);
      if (i > 0 && i % per === 0) sec++;
      const md = lv.secs[sec];
      const set = SETS[keys <= 5 ? 0 : keys <= 8 ? 1 : 2].filter((t) => t !== lastType && !(t === 'saw' && S.level === 0) && !(t === 'pit' && md === 'grav'));
      let type = i < 2 ? 'spike' : pick(set);
      let gapY = 0;
      if (md === 'ship') {
        type = 'gate';
        let g; do { g = Math.floor(Math.random() * 3); } while (g === lastGap);
        lastGap = g; gapY = GAPS[g];
      }
      lastType = type;
      const T = TYPES[type];
      const budget = 0.7 + keys / kps + 0.3;
      const beats = Math.max(Math.ceil(T.jl) + 2, Math.ceil(budget / BEAT) + (i % per === 0 && i > 0 ? 2 : 0));
      const step = beats * BEAT * px;
      if (i > 0 && i % per === 0) {
        const before = S.obs[i - 1];
        const py = before.type === 'gate' ? before.gapY : before.mode === 'grav' ? CEIL + 27 : GY - 27;
        S.portals.push({ x: x + Math.floor(beats / 2) * BEAT * px, sec, mode: md, y: py, done: false });
      }
      for (let b = 1; b < beats; b++) S.orbs.push({ x: x + b * BEAT * px, md: i % per === 0 && i > 0 && b < beats / 2 ? lv.secs[sec - 1] : md });
      x += step;
      if (i > 0 && i % per === 0) px *= 1.06;
      /* 발판이 박자 위에 놓이게: 뛰는 자리 = 박자 */
      const L = Math.max(T.jl * BEAT * px, T.min);
      S.obs.push({ x: x + L / 2 - T.w / 2, w, type, keys, i, sec, mode: md, gapY, armed: false, passed: false, jumped: false, px, takeoff: x, land: x + L, jh: T.jh });
    }
    S.orbs = S.orbs.filter((b) => b.md !== 'ship' && !S.obs.some((o) => b.x > o.takeoff - 12 && b.x < o.land + 8) && !S.portals.some((p) => Math.abs(p.x - b.x) < 20));
    /* 구간마다 가장 긴 낱말에 별 코인 하나 (틀리지 않고 쳐야 먹는다) */
    for (let k = 0; k < lv.secs.length && k < 3; k++) {
      const o = S.obs.filter((q) => q.sec === k && q.i % per >= 2).sort((a, b) => b.keys - a.keys)[0];
      if (o) o.coin = true;
    }
    S.coinMax = S.obs.filter((o) => o.coin).length;
    S.finish = x + 6 * BEAT * px;
    S.total = S.finish - START;
  }
  const modeOf = (sec) => LEVELS[S.level].secs[Math.min(sec, LEVELS[S.level].secs.length - 1)];
  function cubeY() { return S.mode === 'ship' ? S.shipY : S.baseY + S.cy; }
  function restY(md) { return md === 'grav' ? CEIL + 11 : GY - 11; }
  function bestKey() { const u = Store.user; return `rn_${u ? u.pid : 'x'}_${S.level}_${S.speed}`; }
  function loadBest() { return LS.get(bestKey(), { pct: 0, coins: 0 }); }
  function saveBest(pct, coinBits) {
    const b = loadBest();
    LS.set(bestKey(), { pct: Math.max(b.pct, pct), coins: (b.coins | coinBits) });
    return pct > b.pct;
  }

  function curObs() { return S.obs.find((o) => !o.armed); }
  function nextUnpassed() { return S.obs.find((o) => !o.passed); }
  /* 지금 속도(px/초)와, 앞 낱말의 장애물에 부딪힐 때까지 남은 초 */
  const speed = () => S.px * S.slow * S.wait * GEARS[S.gi];
  /* 천천히 달릴 때는 곡도 함께 느려져서, 뛰는 자리가 늘 박자 위에 놓인다 */
  const tempo = () => Sound.music.tempo(Math.max(0.5, S.slow * S.wait));
  function timeLeft(o = curObs()) { return o ? Math.max(0, (o.x + TYPES[o.type].hit - S.cx) / speed()) : Infinity; }

  function setWord() {
    const o = curObs();
    if (!o) { Typer.stop(); renderPanel(); return; }
    Typer.set(o.w, { submit: 'keys', keys: [' ', 'Enter'] }, typerHooks({
      progress(st) { S.st = st; renderPanel(); },
      error() { Sound.sfx.error(); S.wrongT = 0.35; S.stats.miss(); G.shake(1.5, 0.12); },
      reject() { Sound.sfx.error(); S.wrongT = 0.35; },
      char(i) { S.hop = 0.12; Sound.sfx.letter(i); },
      complete(res) { armed(o, res); },
    }));
    S.st = Typer.state;
    S.wordT = S.t;
    renderPanel();
  }

  function dropRate() { const q = G.P.list; for (let i = q.length - 1; i >= 0; i--) if (q[i].o && q[i].o.rate) q.splice(i, 1); }
  function armed(o, res) {
    const t = (o.takeoff - S.cx) / speed();
    o.armed = true;
    o.armT = S.t;
    S.calm = false;
    S.stats.add(res);
    /* 입문의 PERFECT는 60타 또는 내 평소 빠르기를 넘기면 된다 */
    const kps = res.keys / (res.time / 1000), aim = SPEEDS[S.speed].kpm / 60;
    const fast = kps >= (S.speed ? aim : Math.min(aim, S.pace)) * 0.95;
    S.pace += (clamp(kps, 0.2, 3) - S.pace) * 0.4;
    let rate, pts;
    if (res.errors === 0 && fast) { rate = 'PERFECT'; pts = 300; Sound.sfx.perfect(); S.perfects++; }
    else if (res.errors === 0) { rate = 'GREAT'; pts = 200; Sound.sfx.coin(); }
    else { rate = 'OK'; pts = 100; Sound.sfx.good(4); }
    if (t < 0.45 && t > -0.2) { rate = '아슬아슬!'; pts += 150; }
    if (res.errors === 0) S.stats.hit(); else S.stats.miss();
    o.clean = res.errors === 0;
    S.happyT = 0.7;
    if (o.clean) {
      S.clean++;
      if (S.slow < 1 && ++S.easyN >= 3) {
        S.easyN = 0; S.slow = S.slow < 0.8 ? 0.85 : 1; tempo();
        tell(S.slow === 1 ? '원래 속도로!' : '조금 빠르게!', { color: 'green', pri: 0 });
      }
      if (S.clean >= 8 && !S.fever) {
        S.fever = true; S.fevers++;
        Sound.sfx.combo(20); G.flash('#ffffff', 0.4, 5); G.shake(3, 0.2);
        G.P.fx('fx_elec', 'heavy', S.sx, cubeY(), { life: 0.4 });
        tell('FEVER! 점수 2배', { size: 24, color: 'pink', pri: 3, life: 1.2 });
        Sound.music.intensity = 2;
      }
    } else { S.easyN = 0; endFever(); }
    if (o.type === 'gate') pts += 50;
    const mult = (1 + Math.min(4, Math.floor(S.stats.combo / 5)) * 0.5) * (S.fever ? 2 : 1) * (1 + S.gi * 0.25);
    S.stats.score += Math.round(pts * mult * (1 + S.speed * 0.25));
    if (o.coin && o.clean) { o.jh += 18; tell('별 스티커 길이 열렸다!', { color: 'gold' }); }
    dropRate(); /* 판정 글씨는 늘 하나만, 타닥이 머리 바로 위에 */
    G.P.num(S.sx + 30, GY - 60, rate, { rate: true, big: true, size: 12, color: rate === 'PERFECT' ? 'gold' : rate === 'GREAT' ? 'blue' : rate === 'OK' ? 'white' : 'pink', vy: -16, g: 0, life: 0.8, pop: true });
    Juice.light(S.sx, cubeY(), rate === 'PERFECT' ? 78 : 54, rate === 'PERFECT' ? '#ffd23f' : '#7ad8ff', 0.75, 0.3);
    if (S.stats.combo > 0 && S.stats.combo % 10 === 0) { Sound.sfx.combo(S.stats.combo); tell(`${S.stats.combo} 콤보!`, { color: 'green' }); }
    /* 켜진 발판에서 빛이 튄다 */
    const px = (o.type === 'gate' ? o.x + 18 : o.takeoff) - S.cam, py = o.type === 'gate' ? o.gapY : o.mode === 'grav' ? CEIL + 6 : GY - 6;
    if (px < G.W + 20) G.P.fx('fx_wind', 'light', Math.min(px, G.W - 10), py, { life: 0.26, comp: 'lighter' });
    setWord();
  }

  /* 가운데 알림은 한 번에 하나만. 겹치면 급한 것부터 잇달아 보여 주고, 밀린 것이 셋이 되면 가장 덜 급한 것을 버린다 */
  function tell(txt, o = {}) {
    const m = Object.assign({ txt, t: 0, life: 1, pri: 1, size: 12 }, o), q = S.tellQ;
    if (!S.tell) { S.tell = m; return; }
    q.push(m); q.sort((a, b) => b.pri - a.pri);
    if (q.length > 2) q.pop();
  }
  function stepTell(dt) {
    const m = S.tell;
    if (!m) return;
    m.t += dt;
    if (m.t >= m.life || (S.tellQ.length && m.t >= 0.6)) S.tell = S.tellQ.shift() || null;
  }
  function drawTell(c) {
    const m = S.tell;
    if (m && S.phase === 'run') G.big(c, m.txt, 200, 66 - Math.round(m.t * 6), { size: m.size, color: m.color, alpha: clamp((m.life - m.t) * 5, 0, 1), scale: m.t < 0.1 ? 1.6 - m.t * 6 : 1 });
  }

  function endFever() {
    S.clean = 0;
    if (!S.fever) return;
    S.fever = false;
    Sound.music.intensity = Math.min(2, S.sec);
    tell('피버 끝', { color: 'white', pri: 0 });
  }

  /* 입문은 치는 손을 기다려 준다. 박자마다 남은 글자를 이 학생의 빠르기로 다 칠 시간이 있는지 보고, 모자라면 한 단씩 천천히 달린다.
     여유가 넉넉해지면 새 낱말에서 한 단씩 되돌린다(곡이 낱말마다 들쭉날쭉하지 않게). 손을 아예 멈추면 기다리지 않고 부딪힌다 */
  function easeOff() {
    if (S.speed) return;
    const o = curObs();
    let k = 1;
    if (o) {
      const p = S.st ? S.st.prog : 0, all = Hangul.keysOf(o.w), left = Hangul.keysOf(o.w.slice(p)), t = S.t - S.wordT;
      const kps = Math.min(S.pace, Math.max(0.25, t > 2 ? (all - left + 2) / t : 9));
      k = (o.x + TYPES[o.type].hit - S.cx) / (S.px * S.slow * (left / kps + (p ? 0.6 : 1.1)));
    }
    let i = WAITS.findIndex((w) => w <= k);
    if (i < 0) i = WAITS.length - 1;
    const now = WAITS.indexOf(S.wait), next = i > now ? i : i < now && o !== S.waitObs && k >= WAITS[now - 1] * 1.12 ? now - 1 : now;
    S.waitObs = o;
    if (next === now) return;
    S.wait = WAITS[next];
    if (S.wait < 1) S.gi = 0;
    tempo();
  }

  /* 부스터: 박자마다 앞에 남은 여유를 보고 단을 올리거나 내린다.
     올릴 때는 빨라진 뒤에도 다음 낱말을 치고 2초가 남을 때만 올려서, 부스터 때문에 부딪히는 일이 없게 한다 */
  function shiftGear() {
    if (S.calm || S.wait < 1) return; /* 부딪힌 뒤 첫 낱말을 마칠 때까지, 그리고 손을 기다리는 동안에는 부스터를 켜지 않는다 */
    const o = curObs();
    const base = S.px * S.slow;
    const lead = o ? (o.x + TYPES[o.type].hit - S.cx) / base : Infinity;
    const kps = S.speed ? Math.max(SPEEDS[S.speed].kpm, S.stats.kpm * 0.9) / 60 : S.pace * 0.9;
    const need = o ? 1 + o.keys / kps : 0;
    let g = S.gi;
    if (g < GEARS.length - 1 && lead / GEARS[g + 1] >= need + 2) g++;
    while (g > 0 && lead / GEARS[g] < need + 0.4) g--;
    if (g === S.gi) return;
    const up = g > S.gi;
    S.gi = g;
    if (up) {
      S.maxGear = Math.max(S.maxGear, g);
      Sound.sfx.boost(g);
      G.flash(PAL[S.sec % 4][1], 0.22, 4);
      if (g > 1) G.shake(1 + g, 0.18);
      G.P.fx('fx_rock', 'light', S.sx - 12, cubeY(), { life: 0.24 });
      tell(`부스터 ×${GEARS[g]}`, { color: g === 3 ? 'pink' : g === 2 ? 'gold' : 'blue' });
    } else if (g === 0) Sound.sfx.brake();
  }

  function collectCoin(o) {
    o.got = true;
    S.coinBits |= 1 << o.sec;
    S.coins++;
    Sound.sfx.coin(); Sound.sfx.perfect();
    S.stats.score += 1000;
    const [cx, cy] = coinPos(o);
    G.P.fx('fx_elec', 'heavy', cx - S.cam, cy, { life: 0.36 }); Juice.light(cx - S.cam, cy, 110, '#ffe14a', 1, 0.5); Juice.punch(cx - S.cam, cy, 0.05, 0.3); G.hitstop(4);
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; G.P.add({ x: cx - S.cam, y: cy, vx: Math.cos(a) * 120, vy: Math.sin(a) * 120, drag: 3, life: 0.5, col: i % 2 ? '#ffd04a' : '#fff5c8', s: 2 }); }
    G.P.num(cx - S.cam, cy - 18, '별 스티커 +1000', { big: true, size: 12, color: 'gold', vy: -20, g: 0, life: 1, pop: true });
  }
  function coinPos(o) {
    if (o.mode === 'ship') return [o.x + 18, o.gapY];
    const apex = o.jh + (o.clean ? 0 : 18);
    return [o.x + TYPES[o.type].w / 2, o.mode === 'grav' ? CEIL + 11 + apex : GY - 11 - apex];
  }

  function crash(o) {
    S.phase = 'crash';
    S.phaseT = 0;
    S.shields--;
    S.stats.miss();
    S.crashes++;
    S.gi = 0;
    endFever();
    const pct = Math.floor(clamp((S.cx - START) / S.total, 0, 1) * 100);
    S.crashPct = pct; S.crashNew = saveBest(pct, 0) && pct > 0;
    Sound.sfx.crash();
    Sound.music.stop();
    Typer.lock(true);
    G.hitstop(10); Juice.punch(S.sx + 30, cubeY(), 0.34, 0.75, 0.5); Juice.light(S.sx, cubeY(), 120, '#ff8a5a', 1, 0.5);
    G.shake(6, 0.4);
    G.flash('#fff', 0.6, 4);
    const sx = S.sx, sy = cubeY(), cols = ['#fffdf2', '#f1e3c0', '#ffd04a', PAL[S.sec % 4][0]];
    G.P.fx('fx_red', 'heavy', sx, sy, { life: 0.42 });
    for (let i = 0; i < 34; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(40, 220);
      G.P.add({ x: sx, y: sy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, g: 380, life: rand(0.5, 1.1), col: pick(cols), s: pick([1, 2, 3]), type: 'px', floor: GY, drag: 0.5 });
    }
    S.crashObs = o; dropRate();
  }

  function respawn() {
    const o = S.crashObs;
    const beatsBack = Math.max(4, Math.ceil((0.9 + o.keys / (SPEEDS[S.speed].kpm / 60)) / BEAT));
    /* 부딪힌 뒤에는 잠깐 느리게 달린다. 틀리지 않고 세 번 치면 다시 빨라진다 */
    S.slow = S.crashes === 1 ? 0.85 : 0.7;
    S.easyN = 0; S.gi = 0; S.beatT = 0; S.calm = true;
    S.cx = o.x - beatsBack * BEAT * o.px;
    S.px = o.px;
    S.cy = 0; S.jump = null; S.rot = 0; S.sx = START; S.trail = [];
    S.mode = o.mode; S.baseY = restY(o.mode); S.baseT = restY(o.mode);
    S.shipY = GY - 62; S.shipT = GY - 62;
    S.phase = 'run';
    S.inv = 1.0;
    S.attempt++;
    S.cam = S.cx - S.sx;
    S.tell = null; S.tellQ.length = 0; tell(`${S.attempt}번째 도전 · 조금 느리게!`, { color: 'white', pri: 2, life: 1.5 });
    Sound.music.play(SONGS.runner, Math.min(2, S.sec));
    tempo();
    Typer.lock(false);
    Typer.focus();
  }

  function finish() {
    S.phase = 'finish';
    saveBest(100, S.coinBits);
    S.phaseT = 0;
    Typer.stop();
    Sound.music.stop();
    Sound.sfx.fanfare();
    G.flash('#fff', 0.7, 3);
    G.P.fx('fx_elec', 'heavy', S.sx, GY - 20, { life: 0.45 });
    const SH = ['fx_wind', 'fx_elec', 'fx_red', 'fx_dark', 'fx_rock', 'fx_ice'];
    for (let i = 0; i < 9; i++) Play.after(0.15 + i * 0.24, () => {
      const x = rand(50, 350), y = rand(34, 116);
      G.P.fx(SH[i % 6], i % 3 === 0 ? 'heavy' : 'light', x, y, { life: 0.42 });
      G.P.burst(x, y, { n: 22, cols: ['#fff', ...PAL[i % 5].slice(0, 3)], max: 190, g: 120, life: 1.2 });
    });
  }

  function results(clear) {
    const st = S.stats;
    const prog = clear ? 100 : Math.floor(clamp((S.bestX - START) / S.total, 0, 1) * 100);
    const acc = st.acc;
    const score = clear ? 40 + acc * 0.4 + Math.min(20, st.kpm / SPEEDS[S.speed].kpm * 20) - S.crashes * 4 : prog * 0.6;
    const next = SPEEDS[S.speed + 1];
    let tip = '';
    /* 낱말을 읽는 시간 때문에 잰 타수는 달리는 속도보다 낮다. 0.74배면 다음 속도도 거의 완주한다 */
    const faster = clear && next && st.kpm >= next.kpm * 0.74 && acc >= 92, course = LEVELS[S.level + 1];
    if (!clear) tip = S.speed > 0 ? `${SPEEDS[S.speed - 1].name} 속도로 낮추면 끝까지 달리기 쉬워요. 미리 쳐 둘수록 안전해요!` : '입문은 치는 손을 기다려 줘요. 멈추지 말고 한 글자씩 이어서 치면 끝까지 갈 수 있어요!';
    else if (faster) tip = `손이 아주 빨라졌어요. 이제 ${next.name}(${next.kpm}타)에 도전해 봐요!`;
    else if (S.coins < S.coinMax) tip = '별 스티커는 그 낱말을 한 번도 틀리지 않고 쳐야 먹을 수 있어요.';
    const alt = !clear ? (S.speed > 0 ? { key: 'ArrowDown', label: `${SPEEDS[S.speed - 1].name}으로 낮추기`, last: { speed: S.speed - 1 } } : null)
      : faster ? { key: 'ArrowUp', label: `${next.name}에 도전`, last: { speed: S.speed + 1 } }
        : course ? { key: 'ArrowRight', label: `다음 코스 「${course.name}」`, last: { level: S.level + 1 } }
          : next && st.kpm >= next.kpm * 0.62 ? { key: 'ArrowRight', label: `「${LEVELS[0].name}」 ${next.name}으로`, last: { level: 0, speed: S.speed + 1 } } : null;
    Play.end({
      head: clear ? '완주!' : 'GAME OVER',
      lose: !clear, alt,
      sub: `${LEVELS[S.level].name} · ${SPEEDS[S.speed].name}${S.speed ? ` (${SPEEDS[S.speed].kpm}타)` : ''}`,
      grade: clear ? gradeOf(score) : prog >= 75 ? 'C' : 'D',
      kpm: st.kpm, acc, keys: st.keys,
      score: st.score,
      extra: [['진행', prog, '%'], ['점수', fmt(st.score), ''], ['별 스티커', `${S.coins}/${S.coinMax}`, ''], ['최고 콤보', st.maxCombo, ''], ['퍼펙트', S.perfects, '번'], ['최고 부스터', `×${GEARS[S.maxGear]}`, '']],
      tier: S.speed,
      tip,
      ach: { clear, coins: S.coins, coinMax: S.coinMax, crashes: S.crashes, fevers: S.fevers, perfects: S.perfects, maxCombo: st.maxCombo, level: S.level, prog },
    });
  }

  function renderPanel() {
    const p = $('#type-panel');
    if (!S || S.phase === 'select') {
      const weak = S && S.opts.weak ? Coach.weakList().map((w) => w.ch).join(' ') : '';
      p.innerHTML = `<div class="tp-guide">${weak ? `<b>자주 틀린 글자 연습</b> — <b>${esc(weak)}</b> 글자가 든 말이 많이 나와요.` : '<b>낱말 러너</b> — 낱말을 치고 <kbd>Space</kbd>를 누르면 발판이 켜지고, 타닥이가 저절로 뛰어넘어요.'}<br>
        <kbd>←</kbd><kbd>→</kbd> 속도 · <kbd>↑</kbd><kbd>↓</kbd> 무대 · <kbd>Enter</kbd> 시작 · <kbd>Esc</kbd> 나가기 · 마우스로 눌러도 돼요</div>`;
      return;
    }
    const o = curObs();
    const banked = S.obs.filter((x) => x.armed && !x.passed).length;
    const nexts = S.obs.filter((x) => !x.armed).slice(1, 4).map((x) => esc(x.w)).join(' · ');
    p.innerHTML = `<div class="rn-panel">
      <div class="rn-side"><div class="rn-l">콤보</div><div class="rn-pct">${S.stats.combo}</div></div>
      <div class="rn-word ${S.wrongT > 0 ? 'shake' : ''}">${o ? charsHTML(o.w, S.st, true) : '<span class="done">결승선까지 전력 질주!</span>'}</div>
      <div class="rn-side right"><div class="rn-l">다음 낱말</div><div class="rn-next">${nexts || '—'}</div>${banked > 1 ? `<div class="rn-bank">미리 쳐 둔 낱말 ${banked - 1}개</div>` : ''}</div>
    </div>
    <div class="tp-hint">낱말을 다 치고 <kbd>Space</kbd> · 틀린 글자는 <kbd>Backspace</kbd>로 고쳐요 · 미리 쳐 둘수록 부스터가 걸려요 · <kbd>Esc</kbd> 멈춤</div>`;
  }

  /* ---------- 그리기 ---------- */
  /* 가까운 층의 물건들: 화면에 걸리는 것만 하나씩 그린다. move(번호) → [옆으로, 아래로] */
  function drawThings(c, im, list, off, y, move) {
    if (!im) return;
    const base = Math.floor(off / NEAR_W) * NEAR_W;
    for (let p = base; p < off + G.W; p += NEAR_W) for (let i = 0; i < list.length; i++) {
      const [ax, w] = list[i], x = p + ax - off;
      if (x > G.W + 4 || x + w < -4) continue;
      const m = move(i);
      c.drawImage(im, ax, 0, w, im.height, Math.round(x + m[0]), Math.round(y + m[1]), w, im.height);
    }
  }
  /* 먼 풍경(0.12) → 창틀(0.2) → 책상 위 물건(0.38)이 저마다 다른 빠르기로 흐른다 */
  function scenery(c, lv, camX, t, b, pulse, prog) {
    if (lv.hole) {
      const im = G.img.hole, near = G.img.rn_rocks;
      if (im) c.drawImage(im, -Math.round(clamp(prog, 0, 1) * 48), 0);
      if (!near) return;
      /* 블랙홀이 가려지지 않게 소행성만 드문드문, 장애물로 보이지 않게 흐리게 */
      const o2 = camX * 0.38, i0 = Math.floor(o2 / 150);
      c.globalAlpha = 0.7;
      for (let i = i0; i < i0 + 4; i++) {
        const [ax, aw, ah] = ROCKS[((i * 7) % 4 + 4) % 4];
        c.drawImage(near, ax, 0, aw, ah, Math.round(i * 150 + 40 - o2), Math.round(50 + ((i * 53) % 74 + 74) % 74 + Math.sin(t * 0.8 + i) * 4), aw, ah);
      }
      c.globalAlpha = 1;
      return;
    }
    G.tileX(c, G.img[lv.bg], camX * 0.12);
    if (lv.bg === 'rn_town') {
      G.tileX(c, G.img.rn_window, camX * 0.2);
      drawThings(c, G.img.rn_desk, DESK, camX * 0.38, GY - 126, (i) => [0, (b.n + i) % 2 ? 0 : -Math.round(pulse * 3)]);
    } else drawThings(c, G.img.rn_mobile, MOBILE, camX * 0.38, -2, (i) => [Math.sin(t * 1.3 + i * 1.9) * 3, Math.round(Math.sin(t * 0.9 + i) * 1.4) - ((b.n + i) % 2 ? 0 : Math.round(pulse * 2))]);
  }
  function drawBg(c) {
    const lv = LEVELS[S.level], pal = PAL[S.sec % 4], b = Sound.music.beat();
    const pulse = S.phase === 'run' ? Math.max(0, 1 - b.phase * 3.2) : 0;
    S.pulse = pulse;
    scenery(c, lv, S.cam || 0, S.t, b, pulse, (S.cam || 0) / (S.total || 1));
    /* 구간마다 달라지는 옅은 빛깔과, 앞의 장애물이 또렷해지게 까는 밤공기 */
    c.fillStyle = 'rgba(9,10,28,.32)'; c.fillRect(0, 0, G.W, GY);
    if (S.sec > 0) { c.save(); c.globalAlpha = 0.09; c.fillStyle = pal[0]; c.fillRect(0, 0, G.W, GY); c.restore(); }
    /* 피버: 색종이가 쏟아진다 */
    if (S.fever) for (let i = 0; i < 34; i++) {
      const sd = ((i * 53 + 17) % 89) / 89, y = (S.t * (34 + sd * 46) + i * 41) % (GY + 14) - 8, x = ((i * 67 - (S.cam || 0) * (0.5 + sd * 0.4) + Math.sin(S.t * 2 + i) * 9) % (G.W + 12) + G.W + 12) % (G.W + 12) - 6, k = Math.floor(S.t * 7 + i) % 4;
      c.fillStyle = RAINBOW[i % 5]; c.fillRect(Math.round(x), Math.round(y), k === 1 ? 1 : 3, k === 3 ? 1 : 4);
      if (k === 0) { c.fillStyle = '#ffffff'; c.fillRect(Math.round(x), Math.round(y), 1, 2); }
    }
    /* 부스터: 옆으로 흐르는 속도선 */
    const g = S.phase === 'run' || S.phase === 'finish' ? S.gi : 0;
    if (g > 0) {
      c.save();
      const v = speed();
      for (let i = 0; i < 6 + g * 6; i++) {
        const sd = ((i * 37 + 11) % 53) / 53, len = 26 + g * 18 + sd * 30;
        const x = G.W - ((S.t * v * (1.6 + sd) + i * 97) % (G.W + len));
        c.globalAlpha = 0.2 + sd * 0.25; c.fillStyle = i % 3 ? '#fff5c8' : '#ffffff';
        c.fillRect(Math.round(x), Math.round(50 + ((i * 61) % 122)), Math.round(len), 1);
      }
      c.restore();
    }
  }
  /* 책상 앞에 놓인 긴 자 한 줄을 색마다 미리 그려 둔다 */
  const strips = {};
  function strip(pi) {
    if (strips[pi]) return strips[pi];
    if (!G.img.parts) return null;
    const cv = document.createElement('canvas'); cv.width = 440; cv.height = 46;
    const x = cv.getContext('2d');
    const [sx, sy, w] = PART.floor;
    for (let i = 0; i < 11; i++) {
      x.drawImage(G.img.parts, sx, sy + pi * PART_H, w, 34, i * 40, 0, 40, 34);
      x.drawImage(G.img.parts, sx, sy + pi * PART_H + 14, w, 12, i * 40, 34, 40, 12);
    }
    x.fillStyle = 'rgba(16,9,8,.42)'; x.fillRect(0, 26, 440, 20);
    strips[pi] = cv;
    return cv;
  }
  /* 자의 눈금 숫자: 달린 만큼 커진다 */
  function rulerNums(c, camX, y, pi, flip) {
    const im = G.img.parts;
    if (!im) return;
    const [ax, ay] = PART.dig;
    for (let n = Math.floor(camX / 40), x = n * 40 - camX; x < G.W; n++, x += 40) {
      if (n < 1) continue;
      const str = String(n); let X = Math.round(x) + 2;
      for (const d of str) {
        if (flip) { c.save(); c.translate(0, y * 2 + 5); c.scale(1, -1); }
        c.drawImage(im, ax + d * 4, ay + pi * PART_H, 3, 5, X, y, 3, 5); X += 4;
        if (flip) c.restore();
      }
    }
  }
  function drawGround(c) {
    const pi = S.sec % 4, pal = PAL[pi], camX = S.cam, st = strip(pi);
    const off = -Math.round(((camX % 40) + 40) % 40);
    if (st) c.drawImage(st, off, GY);
    rulerNums(c, camX, GY + 4, pi);
    const glow = S.pulse || 0;
    if (glow > 0.3) { c.fillStyle = '#ffffff'; c.fillRect(0, GY, G.W, 1); }
    /* 천장: 비행·거꾸로 구간에서 내려온다 */
    if (S.ceilH > 1) {
      const h = Math.round(S.ceilH);
      c.save(); c.translate(0, h); c.scale(1, -1);
      if (st) c.drawImage(st, off, 0);
      c.restore();
      rulerNums(c, camX, h - 9, pi);
      if (glow > 0.3) { c.fillStyle = '#ffffff'; c.fillRect(0, h - 1, G.W, 1); }
    }
    /* 구덩이 */
    for (const o of S.obs) {
      if (o.type !== 'pit') continue;
      const x = Math.round(o.x - camX), w = TYPES.pit.w;
      if (x > G.W || x + w < 0) continue;
      /* 자가 끊긴 틈에서 커터 날이 돈다 */
      c.fillStyle = INK; c.fillRect(x, GY, w, G.H - GY);
      c.fillStyle = '#0c0808'; c.fillRect(x + 2, GY, w - 4, G.H - GY);
      c.fillStyle = '#2a1a12'; c.fillRect(x + 2, GY + 12, 3, G.H); c.fillRect(x + w - 5, GY + 12, 3, G.H);
      c.save(); c.beginPath(); c.rect(x + 2, GY + 4, w - 4, G.H - GY); c.clip();
      part(c, 'saw' + (Math.floor(S.t * 26) % 4), x + 1, GY + 10, o.sec % 4);
      c.restore();
      c.fillStyle = pal[1]; c.fillRect(x - 1, GY, 1, 10); c.fillRect(x + w, GY, 1, 10);
    }
  }

  function drawGate(c, x, o, pi) {
    const gh = 22, a = o.gapY - gh, b = o.gapY + gh;
    c.save();
    c.beginPath(); c.rect(x - 2, CEIL, 40, GY - CEIL); c.clip();
    /* 기둥은 문 쪽에서 바깥으로 이어 붙인다 */
    for (let y = a - 27; y > CEIL - 50; y -= 50) part(c, 'col', x, y - 50, pi);
    for (let y = b + 27; y < GY; y += 50) part(c, 'col', x, y, pi);
    part(c, 'cap', x, a - 30, pi);
    part(c, 'cap', x, b, pi, { fy: true });
    const cx = x + 18, zig = (y0, y1, a) => { /* 색연필로 북북 그은 줄 */
      const q = Math.floor(S.t * 9), n = 9; let px = cx, py = y0;
      for (let i = 1; i <= n; i++) {
        const yy = y0 + (y1 - y0) * i / n, xx = i === n ? cx : cx + (i % 2 ? 7 : -7) + ((i * 5 + q * 3) % 3) - 1;
        c.globalAlpha = a; G.line(c, px - 1, py + 1, xx - 1, yy + 1, INK, 4); G.line(c, px, py, xx, yy, '#e0443a', 2); G.line(c, px, py, xx, yy, '#ff9a80', 1); px = xx; py = yy;
      }
      c.globalAlpha = 1;
    };
    if (!o.armed) zig(a, b, 1);
    else {
      /* 지우개로 지운 듯 가운데부터 사라진다 */
      const k = clamp((S.t - o.armT) / 0.3, 0, 1), d = gh * (1 - k);
      if (k < 1) { zig(a, a + d, 1 - k * 0.6); zig(b, b - d, 1 - k * 0.6); c.fillStyle = '#ffb9b0'; for (let i = 0; i < 9; i++) c.fillRect(Math.round(cx - 12 + ((i * 7) % 25) + k * 6), Math.round(o.gapY - 14 + ((i * 11) % 29) + k * k * 22), 2, 2); }
    }
    c.restore();
  }
  function drawPad(c, o) {
    const x = Math.round(o.takeoff - S.cam) - 15;
    if (x < -40 || x > G.W + 10) return;
    const lit = o.armed, down = o.jumped && S.t - o.jumpT < 0.12 ? 4 : lit ? 0 : 1;
    if (lit && !o.jumped) { /* 켜진 글쇠에서 올라오는 빛 */
      c.save(); c.globalCompositeOperation = 'lighter'; c.fillStyle = '#ffd04a';
      for (let i = 0; i < 6; i++) { c.globalAlpha = Math.max(0, 0.26 - i * 0.045 + 0.04 * Math.sin(S.t * 12)); c.fillRect(x + 4 + i, GY - 13 - i * 6, 22 - i * 2, 6); }
      c.restore();
    }
    part(c, lit ? 'padon' : 'pad', x, GY - 9 + down, 0, { h: 9 - down });
    if (!lit || o.jumped) return;
    /* 위로 올라가는 화살표 */
    for (let i = 0; i < 2; i++) {
      const k = (S.t * 1.8 + i * 0.5) % 1, y = Math.round(GY - 16 - k * 18);
      for (const [w, col] of [[1, INK], [0, k < 0.7 ? '#fff5c8' : '#ffd04a']]) { c.fillStyle = col; for (let q = 0; q < 5; q++) { c.fillRect(x + 14 - q - w, y + q - w, 2 + w * 2, 2 + w * 2); c.fillRect(x + 14 + q - w, y + q - w, 2 + w * 2, 2 + w * 2); } }
    }
  }
  /* 바닥의 별사탕(박자마다 하나)과, 켜진 장애물 위의 궤적 구슬 */
  function orb(c, x, y, col, big) {
    c.fillStyle = INK; c.fillRect(x - 2, y - 1, 5, 3); c.fillRect(x - 1, y - 2, 3, 5);
    c.fillStyle = col; c.fillRect(x - 1, y - 1, 3, 3);
    c.fillStyle = '#ffffff'; c.fillRect(x - (big ? 1 : 0), y - 1, big ? 2 : 1, big ? 2 : 1);
  }
  function drawOrbs(c) {
    const lift = Math.round((S.pulse || 0) * 2);
    for (let i = S.oi; i < S.orbs.length; i++) {
      const b = S.orbs[i], x = Math.round(b.x - S.cam);
      if (x > G.W + 6) break;
      if (x > -4) orb(c, x, b.md === 'grav' ? CEIL + 11 + lift : GY - 11 - lift, PAL[S.sec % 4][0]);
    }
    for (const o of S.obs) {
      if (!o.armed || o.passed || o.type === 'gate') continue;
      const L = o.land - o.takeoff;
      for (let k = 1; k <= 5; k++) {
        const t = k / 6, wx = o.takeoff + L * t;
        if (wx <= S.cx) continue;
        const x = Math.round(wx - S.cam), y = Math.round(o.jh * 4 * t * (1 - t));
        if (x > -4 && x < G.W + 4) orb(c, x, o.mode === 'grav' ? CEIL + 11 + y : GY - 11 - y, '#ffd04a', true);
      }
    }
  }
  function labelPos(o) {
    const x = o.x - S.cam + TYPES[o.type].w / 2;
    if (o.mode === 'ship') return [x, o.gapY];
    const up = TYPES[o.type].h + 20;
    return [x, o.mode === 'grav' ? CEIL + up : GY - up];
  }
  function drawObs(c) {
    const camX = S.cam, cur = curObs();
    for (const p of S.portals) drawPortal(c, p, true);
    for (const o of S.obs) {
      const T = TYPES[o.type], x = Math.round(o.x - camX);
      if (x > G.W + 60 || x < -90) continue;
      const pi = o.sec % 4;
      if (o.mode === 'grav') { c.save(); c.translate(0, GY + CEIL); c.scale(1, -1); }
      if (o.type === 'gate') drawGate(c, x, o, pi);
      else {
        drawPad(c, o);
        if (o.type === 'saw') part(c, 'saw' + (Math.floor(S.t * 26 + o.i) % 4), x, GY - 30, pi, { h: 30 });
        else if (o.type !== 'pit') part(c, o.type, x, GY - T.h, pi);
      }
      if (o.mode === 'grav') c.restore();
      if (o.coin && !o.got) {
        const [cx, cy] = coinPos(o);
        const lost = o.armed && !o.clean;
        const xx = Math.round(cx - camX), yy = Math.round(cy + Math.sin(S.t * 4 + o.i) * 2);
        if (!lost) { c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.14 + 0.07 * Math.sin(S.t * 6); G.disc(c, xx, yy, 14, '#ffd04a'); c.restore(); }
        part(c, 'coin' + (Math.floor(S.t * 8 + o.i) % 4), xx - 10, yy - 10, 3, lost ? { a: 0.28 } : null);
      }
      const [tx, ty] = labelPos(o);
      if (o.armed) {
        if (!o.passed && !(o.coin && o.clean)) part(c, 'check', tx - 6, ty - 5, 0);
      } else if (o !== cur) note(c, o.w, tx, ty);
    }
    const gx = Math.round(S.finish - camX);
    if (gx < G.W + 40 && gx > -80) {
      c.save(); c.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 5; i++) { c.globalAlpha = 0.05 + 0.02 * Math.sin(S.t * 8 + i); c.fillStyle = '#ffd04a'; c.fillRect(gx - 6 - i * 5, 0, 12 + i * 10, GY); }
      c.restore();
      part(c, 'goal', gx - 25, GY - 46, 3);
      note(c, '결승선', gx, GY - 58 + Math.round(Math.sin(S.t * 6) * 2), { bg: '#ffd04a', lo: '#dd931c' });
    }
  }
  /* 구간이 바뀌는 곳의 마스킹 테이프: 뒤쪽 반은 타닥이 뒤에, 앞쪽 반은 앞에 그려 통과하는 느낌을 준다 */
  function drawPortal(c, p, back) {
    const x = Math.round(p.x - S.cam);
    if (x < -40 || x > G.W + 40) return;
    const M = RMODE[p.mode], y = Math.round(p.y);
    if (back) {
      c.save(); c.globalCompositeOperation = 'lighter'; c.fillStyle = M.col;
      for (let i = 0; i < 4; i++) { c.globalAlpha = 0.05 + 0.025 * Math.sin(S.t * 7 + i * 2); c.fillRect(x - 3 - i * 5, CEIL - 4, 6 + i * 10, GY - CEIL + 4); }
      c.globalAlpha = 0.22 + 0.1 * Math.sin(S.t * 10); G.ellipse(c, x, y, 10, 21, M.col);
      c.restore();
      part(c, 'portal', x - 16, y - 26, M.pal);
      for (let k = 0; k < 3; k++) tri(c, x - 48 + k * 9 + ((S.t * 34) % 9), y, 5, 10, M.col);
      note(c, M.name, x, y - 37, { bg: M.col, lo: PAL[M.pal][2] });
    } else part(c, 'portal', x - 16, y - 26, M.pal, { w0: 0, w1: 13 });
  }
  /* 지금 칠 낱말: 장애물이 화면 밖이면 오른쪽 가장자리에 붙어 있다가, 들어오면 장애물 위로 옮겨 붙는 말풍선.
     친 글자는 초록, 틀린 글자는 빨강, 밑줄은 부딪히기까지 남은 시간 */
  function drawBubble(c) {
    const o = curObs();
    if (!o || S.phase === 'finish' || S.phase === 'crash') return; /* 부딪힌 장면에서는 안내 글을 가리지 않게 */
    const f = { font: 'NeoDGM', size: 16, outline: null };
    const st = S.st, chars = [...o.w];
    const list = chars.map((ch, i) => {
      const s = st && st.chars ? st.chars[i] : 'todo';
      return [s === 'bad' && st.v[i] && st.v[i] !== ' ' ? st.v[i] : ch, s === 'ok' ? '#2f7d32' : s === 'bad' ? '#c8281e' : s === 'comp' ? '#a8620f' : '#2a2019'];
    });
    const bw = Math.round(G.lettersWidth(list, f)) + 14, bh = 21;
    const [tx, ty] = labelPos(o);
    const lim = G.W - bw / 2 - 12;
    const outside = tx > lim;
    const top = S.ceilH > 10 ? CEIL + 18 : 46, gx = Math.min(tx, lim), gy = outside ? top : ty;
    if (!S.bub || S.bub.o !== o) S.bub = { o, x: S.bub && Math.abs(S.bub.x - gx) < 60 ? S.bub.x : gx, y: gy };
    S.bub.x = outside ? lerp(S.bub.x, gx, 0.3) : gx;
    S.bub.y = lerp(S.bub.y, gy, 0.2);
    const wob = S.wrongT > 0 ? Math.round(Math.sin(S.t * 60) * 2) : 0;
    const x = Math.round(S.bub.x) + wob, y = Math.round(S.bub.y), bx = x - (bw >> 1), by = y - 10;
    const left = S.phase === 'run' ? timeLeft(o) : 6;
    const pal = PAL[o.sec % 4];
    const col = S.wrongT > 0 ? '#e0443a' : left < 1.5 ? (Math.floor(S.t * 8) % 2 ? '#e0443a' : '#ffb9b0') : '#ffd04a';
    c.fillStyle = INK; c.fillRect(bx - 3, by - 2, bw + 6, bh + 7); c.fillRect(bx - 2, by - 3, bw + 4, bh + 9);
    c.fillStyle = col; c.fillRect(bx - 2, by - 1, bw + 4, bh + 5); c.fillRect(bx - 1, by - 2, bw + 2, bh + 7);
    c.fillStyle = S.wrongT > 0 ? '#ffd9cf' : CREAM; c.fillRect(bx, by, bw, bh + 3);
    if (outside) { for (let i = 0; i < 2; i++) { const ax = bx + bw + 5 + i * 6 + Math.round(Math.sin(S.t * 8)); tri(c, ax - 1, y + 1, 7, 13, INK); tri(c, ax, y + 1, 5, 9, i ? pal[1] : pal[0]); } }
    else if (o.mode !== 'ship') {
      const dn = o.mode === 'grav' ? -1 : 1, ey = dn > 0 ? by + bh + 5 : by - 3;
      for (let i = 0; i < 5; i++) { c.fillStyle = INK; c.fillRect(x - 5 + i, ey + dn * i, 11 - i * 2, 1); if (i < 4) { c.fillStyle = col; c.fillRect(x - 3 + i, ey + dn * (i - 1), 7 - i * 2, 1); } }
    }
    G.letters(c, list, x, y + 3, Object.assign({ align: 'c' }, f));
    const k = clamp(left / 6, 0, 1);
    c.fillStyle = '#cdbf9c'; c.fillRect(bx + 2, by + bh - 1, bw - 4, 3);
    c.fillStyle = left > 3 ? '#57952f' : left > 1.5 ? '#dd931c' : '#e0443a'; c.fillRect(bx + 2, by + bh - 1, Math.round((bw - 4) * k), 3);
  }

  /* 지금 어느 동작인지: 달리는 동안은 간 거리에 맞춰 발을 바꾼다 */
  function pose(danger) {
    if (S.phase === 'finish') return S.cy < -4 || S.cy > 4 ? 24 : 23;
    if (S.phase === 'ready') return Math.floor(S.t * 2.4) % 4 === 3 ? 27 : 26;
    if (S.mode === 'ship') return 25;
    if (S.jump) { const t = clamp((S.cx - S.jump.x0) / (S.jump.x1 - S.jump.x0), 0, 1); return t < 0.26 ? 18 : t < 0.72 ? 20 : 19; }
    if (S.baseY !== S.baseT) return 20;
    if (S.squash > 0) return 21;
    return Math.floor(S.cx / 11) % 6 + (S.fever ? 6 : danger ? 12 : 0);
  }
  function drawCube(c) {
    if (S.phase === 'crash' || S.phase === 'over') { /* 뒤로 튕겨 나가 주저앉는다 */
      const k = Math.min(1, S.phaseT / 0.42), g = S.crashObs && S.crashObs.mode === 'grav', y0 = cubeY() + (g ? -11 : 11), fl = g ? CEIL : GY, h = Math.sin(k * Math.PI) * 26;
      hero(c, 22, S.sx - 30 * k, lerp(y0, fl, k) + (g ? h : -h), g ? { fy: true } : null);
      return;
    }
    const pal = PAL[S.sec % 4], sx = Math.round(S.sx), grav = S.mode === 'grav', ship = S.mode === 'ship';
    const hop = S.hop > 0 ? -Math.round(Math.sin((S.hop / 0.12) * Math.PI) * 3) : 0;
    const sy = Math.round(cubeY() + (S.jump || ship ? 0 : (grav ? -hop : hop)));
    const onFloor = !S.jump && !ship && Math.abs(S.baseY - S.baseT) < 1;
    const v = speed(), fy = grav ? CEIL + 1 : GY - 1;
    if (S.phase === 'run') {
      if (onFloor && Math.random() < 0.5) G.P.add({ x: sx - 12, y: fy, vx: -v * 0.5 + rand(-10, 10), vy: (grav ? 1 : -1) * rand(6, 26), g: grav ? -60 : 60, life: 0.34, col: Math.random() < 0.5 ? '#f3ead2' : '#cbbf9f', s: pick([1, 2]) });
      if (ship && Math.random() < 0.8) G.P.add({ x: sx - 26, y: sy + rand(2, 8), vx: -v * 0.5, vy: 0, life: 0.4, col: Math.random() < 0.5 ? '#ffffff' : '#a4c8ee', s: 1 });
      if (S.gi > 0) G.P.add({ x: sx - (ship ? 26 : 14), y: (ship ? sy : grav ? sy - 6 : sy + 6) + rand(-4, 4), vx: -v * 0.9, vy: rand(-10, 10), life: 0.3, col: pick(['#fff5c8', '#ffc93a', '#f0702a']), s: pick([2, 3]) });
      if (S.fever) for (let i = 0; i < 2; i++) G.P.add({ x: sx - 12, y: sy + rand(-12, 8), vx: -v * 0.9, vy: rand(-8, 8), life: 0.5, col: RAINBOW[Math.floor(S.t * 20 + i) % 5], s: 3 });
    }
    const danger = S.phase === 'run' && !S.jump && timeLeft() < 1.5;
    const f = pose(danger), foot = grav ? -11 : 11;
    /* 바닥 그림자 */
    if (!ship) { const gap = Math.abs((grav ? CEIL : GY) - (sy + foot)), w = Math.max(6, 24 - Math.round(gap / 4)); c.fillStyle = 'rgba(10,6,12,.45)'; c.fillRect(sx - (w >> 1), grav ? CEIL - 2 : GY, w, 2); }
    /* 지나온 자리의 잔상 */
    const tr = S.trail, n = S.gi > 0 || S.jump ? Math.min(tr.length, 3 + S.gi) : 0;
    if (!ship) for (let i = n; i >= 1; i--) {
      const q = tr[tr.length - i * 2];
      if (q) hero(c, q[2], q[0] - S.cam, q[1] + foot, { a: 0.3 * (1 - i / (n + 1)), fy: grav });
    }
    if (S.inv > 0 && Math.floor(S.t * 20) % 2) return;
    if (ship) {
      c.save(); c.translate(sx, sy);
      const tilt = clamp(S.shipVy / 260, -0.5, 0.5);
      c.rotate(Math.round(tilt / (Math.PI / 16)) * (Math.PI / 16));
      hero(c, f, -2, 11);
      part(c, 'ship', -27, 0, S.sec % 4);
      c.restore();
    } else {
      const t = S.jump ? clamp((S.cx - S.jump.x0) / (S.jump.x1 - S.jump.x0), 0, 1) : 0;
      hero(c, f, sx, sy + foot, f === 20 ? { fy: grav, rot: S.jump ? Math.floor(clamp((t - 0.26) / 0.46, 0, 0.99) * 4) : Math.floor(S.t * 16) % 4 } : S.squash > 0 || t > 0 ? { fy: grav, sy: S.squash > 0 ? 0.86 : t < 0.26 ? 1.1 : 1.05 } : grav ? { fy: true } : null);
    }
    if (danger && Math.floor(S.t * 8) % 2) G.text(c, '!', sx + 20, sy + (grav ? 20 : -20), { align: 'c', valign: 'm', color: '#ff7a6a', bold: true, size: 24, ow: 2, outline: INK });
    for (const p of S.portals) if (Math.abs(p.x - S.cx) < 40) drawPortal(c, p, false);
  }
  function drawHud(c) {
    const pal = PAL[S.sec % 4];
    const prog = clamp((S.cx - START) / S.total, 0, 1);
    const bw = 148, bx = 116, by = 8;
    /* 목숨과 별 스티커 */
    for (let i = 0; i < 3; i++) part(c, i < S.shields ? 'life' : 'life0', 6 + i * 13, 6, 0);
    for (let i = 0; i < S.coinMax; i++) part(c, (S.coinBits >> i) & 1 ? 'star' : 'star0', 52 + i * 13, 6, 0);
    /* 길: 자 위를 달리는 작은 타닥이와 결승 깃발 */
    G.pane(c, bx, by, bw, 7, { bg: '#2a2630' });
    const w = Math.round(bw * prog);
    for (let i = 0; i < 7; i++) { c.fillStyle = i < 1 ? pal[1] : i < 5 ? pal[0] : pal[2]; c.fillRect(bx, by + i, w, 1); }
    c.fillStyle = INK; for (let i = 8; i < bw; i += 8) c.fillRect(bx + i, by, 1, i % 40 ? 2 : 4);
    for (const p of S.portals) { const x = Math.round(bx + bw * ((p.x - START) / S.total)); c.fillStyle = INK; c.fillRect(x - 1, by, 3, 7); c.fillStyle = '#fff5c8'; c.fillRect(x, by, 1, 7); }
    if (S.bestX > S.cx + 4) { const bp = clamp((S.bestX - START) / S.total, 0, 1); c.fillStyle = '#ffffff'; c.fillRect(Math.round(bx + bw * bp), by - 2, 1, 11); }
    part(c, 'flag', bx + bw - 3, by - 7, 0);
    part(c, 'life', bx + w - 5, by - 2, 0);
    G.num(c, `${Math.floor(prog * 100)}%`, bx + bw + 11, by + 4, { valign: 'm', color: '#ffffff', bold: true });
    G.num(c, fmt(S.stats.score), G.W - 7, by + 4, { align: 'r', valign: 'm', color: '#ffe07c', bold: true });
    /* 피버까지: 색연필 여덟 칸 */
    if (S.fever) { if (!S.tell || S.tell.pri < 3) G.big(c, '피버! 점수 2배', 200, 26, { size: 12, color: ['pink', 'gold', 'green', 'blue'][Math.floor(S.t * 6) % 4], ow: 1 }); }
    else for (let i = 0; i < 8; i++) { const x = 200 - 44 + i * 11; c.fillStyle = INK; c.fillRect(x, 21, 10, 6); c.fillStyle = i < S.clean ? '#f58a94' : '#4a4452'; c.fillRect(x + 1, 22, 8, 4); if (i < S.clean) { c.fillStyle = '#ffe2da'; c.fillRect(x + 1, 22, 8, 1); c.fillStyle = '#cf4667'; c.fillRect(x + 1, 25, 8, 1); } }
    if (S.stats.combo >= 3) {
      const y = 36 + Math.round(24 * clamp(S.ceilH / CEIL, 0, 1)); /* 천장 자가 내려오면 그 아래로 */
      G.num(c, S.stats.combo, 8, y, { valign: 'm', color: S.fever ? RAINBOW[Math.floor(S.t * 10) % 5] : '#ffffff', size: 24, bold: true, ow: 2, outline: INK });
      G.tag(c, '콤보', 12 + String(S.stats.combo).length * 15, y - 6, { trim: pal[0] });
    }
    /* 부스터 단: 바닥 왼쪽 */
    const gx = 10, gy = GY + 31;
    for (let i = 0; i < 3; i++) { tri(c, gx + i * 12, gy, 11, 17, INK); tri(c, gx + 1 + i * 12, gy, 8, 12, i < S.gi ? ['#ffd04a', '#ff9a3a', '#f0583a'][i] : '#5e4636'); }
    const [msg, col] = S.gi > 0 ? [`부스터 ×${GEARS[S.gi]}`, ['', '#ffe07c', '#ffc07a', '#ffb0a0'][S.gi]] : S.slow * S.wait < 1 ? [S.wait < 1 ? '손에 맞춰 천천히' : '천천히 달리는 중', '#e8f7bd'] : ['미리 치면 부스터!', '#e8d3ae'];
    G.text(c, msg, gx + 43, gy, { valign: 'm', color: col, outline: INK });
  }

  /* ---------- 고르기 화면 ---------- */
  function recommended() {
    if (!S.best) return 0;
    let r = 0;
    /* 낱말을 찾아 읽는 시간이 있어서 잰 타수는 달리는 속도보다 2할쯤 낮다 */
    SPEEDS.forEach((sp, i) => { if (S.best >= sp.kpm * 0.8) r = i; });
    return r;
  }
  const SHOT = [[236, 26], [84, 44], [250, 14]]; /* 코스 사진에서 보여 줄 자리 */
  function drawSelect(c) {
    const b = Sound.music.beat(), lv = LEVELS[S.level];
    scenery(c, lv, S.t * 40, S.t, b, Math.max(0, 1 - b.phase * 3.2), 0.5);
    c.fillStyle = 'rgba(9,8,22,.58)'; c.fillRect(0, 0, G.W, G.H);
    G.big(c, '낱말 러너', 200, 19, { size: 24, color: 'gold' });
    /* 코스: 인화한 사진 석 장 */
    LEVELS.forEach((L, i) => {
      const w = 120, x = 14 + i * 126, on = i === S.level, y = on ? 35 : 37, h = 66;
      c.fillStyle = 'rgba(6,4,12,.5)'; c.fillRect(x + 3, y + 4, w, h);
      c.fillStyle = INK; c.fillRect(x - 1, y - 1, w + 2, h + 2);
      if (on) { c.fillStyle = '#ffd04a'; c.fillRect(x - 3, y - 3, w + 6, h + 6); c.fillStyle = INK; c.fillRect(x - 1, y - 1, w + 2, h + 2); }
      c.fillStyle = on ? CREAM : '#cdbf9c'; c.fillRect(x, y, w, h);
      const im = G.img[L.bg];
      if (im) c.drawImage(im, SHOT[i][0], SHOT[i][1], w - 10, h - 23, x + 5, y + 5, w - 10, h - 23);
      if (!on) { c.fillStyle = 'rgba(20,14,24,.4)'; c.fillRect(x + 5, y + 5, w - 10, h - 23); }
      G.text(c, L.name, x + w / 2, y + h - 7, { align: 'c', valign: 'm', color: on ? '#2a2019' : '#6b5c40', outline: null });
      G.tag(c, '낱말 ' + ['쉬움', '보통', '어려움'][i], x + 7, y + 7, { trim: PAL[[2, 3, 1][i]][0] });
      const bk = LS.get(`rn_${Store.user ? Store.user.pid : 'x'}_${i}_${S.speed}`, null);
      if (bk) {
        G.tag(c, bk.pct >= 100 ? '완주' : bk.pct + '%', x + 7, y + h - 34, { color: bk.pct >= 100 ? '#e8f7bd' : '#ffe07c' });
        for (let k = 0; k < 3; k++) part(c, (bk.coins >> k) & 1 ? 'star' : 'star0', x + w - 44 + k * 12, y + h - 31, 0);
      }
      if (on) { c.save(); c.globalAlpha = 0.85; c.fillStyle = PAL[3][2]; c.fillRect(x + w / 2 - 15, y - 6, 30, 9); c.fillStyle = PAL[3][1]; for (let k = 0; k < 5; k++) c.fillRect(x + w / 2 - 13 + k * 6, y - 6, 3, 9); c.restore(); }
      S.hit.push({ x, y, w, h, f: () => { S.level = i; Sound.sfx.move(); } });
    });
    /* 속도: 글쇠 다섯 개. 고른 글쇠 위에 타닥이가 올라선다 */
    const rec = recommended();
    SPEEDS.forEach((sp, i) => {
      const w = 71, x = 14 + i * 75.3 | 0, y = 142, h = 36, on = i === S.speed, pal = on ? PAL[spPal(i)] : 'plain', d = on ? 3 : 0;
      G.key(c, x, y, w, h, pal, on);
      G.text(c, sp.name, x + w / 2, y + 11 + d, { align: 'c', valign: 'm', color: '#2a2019', outline: null });
      G.text(c, sp.tag || `${sp.kpm}타`, x + w / 2, y + 24 + d, { align: 'c', valign: 'm', color: on ? '#2a2019' : '#6b5c40', outline: null });
      if (i === rec) note(c, '추천', x + 14, y - 5 + d, { bg: '#e0443a', lo: '#8c1c1c', color: '#fff5e0' });
      S.hit.push({ x, y, w, h, f: () => { S.speed = i; Sound.sfx.move(); } });
      if (on) {
        if (S.selAt !== i) { S.selAt = i; S.selT = S.t; }
        const q = S.t - S.selT, up = q < 0.34 ? Math.sin((q / 0.34) * Math.PI) * 20 : 0;
        hero(c, up > 3 ? (q < 0.17 ? 18 : 19) : q < 0.42 && q >= 0.34 ? 21 : i > 0 ? Math.floor(S.t * (5 + i * 3)) % 6 : Math.floor(S.t * 2.4) % 4 === 3 ? 27 : 26, x + w / 2 + 8, y + d + 1 - up);
      }
    });
    /* 출발 */
    const by = 188, k = Math.floor(S.t * 2.5) % 2;
    G.key(c, 138, by, 124, 28, 'red', k);
    G.text(c, '출발   Enter', 200, by + 12 + (k ? 3 : 0), { align: 'c', valign: 'm', color: '#fff5e0', outline: '#6e1010' });
    S.hit.push({ x: 138, y: by, w: 124, h: 28, f: () => startRun() });
    G.text(c, S.best ? `내 최고 ${S.best}타` : '첫 도전이면 입문부터!', 14, by + 13, { valign: 'm', color: '#ffe07c' });
    G.text(c, S.speed ? `목표 ${SPEEDS[S.speed].kpm}타` : '손을 기다려 줘요', 386, by + 13, { align: 'r', valign: 'm', color: PAL[spPal(S.speed)][1] });
  }

  function startRun() {
    Sound.ensure();
    S.opts.last = { speed: S.speed, level: S.level };
    Settings.set('rspeed', S.speed);
    build();
    S.phase = 'ready';
    S.phaseT = 0;
    S.cx = START; S.sx = START; S.cy = 0; S.rot = 0; S.jump = null; S.px = SPEEDS[S.speed].px;
    S.gi = 0; S.calm = false; S.maxGear = 0; S.slow = 1; S.wait = 1; S.waitObs = null; S.pace = S.best ? clamp(S.best / 60, 0.3, 3) : 0.5; S.easyN = 0; S.beatT = 0; S.trail = []; S.squash = 0; S.happyT = 0; S.bub = null;
    S.shields = 3; S.crashes = 0; S.perfects = 0; S.sec = 0; S.bestX = START; S.inv = 0;
    S.mode = modeOf(0); S.baseY = S.baseT = restY(S.mode); S.shipY = S.shipT = GY - 40; S.shipVy = 0;
    S.ceilH = S.mode === 'cube' ? 0 : CEIL;
    S.coins = 0; S.coinBits = 0; S.clean = 0; S.fever = false; S.fevers = 0; S.crashNew = false;
    S.attempt = 1;
    S.stats = new Stats();
    S.cam = S.cx - S.sx;
    Sound.music.play(SONGS.runner, 0);
    Sound.sfx.select();
    renderPanel();
    setWord();
    Typer.lock(true);
    Typer.focus();
    G.fit();
    Coach.refresh();
  }

  /* 로비 오락기 화면: 타닥이가 압정과 연필을 넘으며 달린다 */
  function preview(c, t, w, h) {
    const gy = h - 18, px = 60 * (1 + 0.6 * Math.max(0, Math.sin(t * 0.5)));
    preview.off = (preview.off || 0) + px * clamp(t - (preview.t || 0), 0, 0.1); preview.t = t;
    const off = preview.off, pi = Math.floor(t / 6) % 4, sy = 58;
    const roll = (im, k, y0) => { if (im) for (let x = -Math.round((off * k) % im.width); x < w; x += im.width) c.drawImage(im, 0, y0, im.width, gy, x, 0, im.width, gy); };
    roll(G.img.rn_town, 0.2, sy); roll(G.img.rn_window, 0.3, sy + 178 - 58 - gy);
    const near = G.img.rn_desk;
    if (near) for (let p = Math.floor((off * 0.45) / NEAR_W) * NEAR_W; p < off * 0.45 + w; p += NEAR_W) DESK.forEach(([ax, aw], i) => {
      const x = Math.round(p + ax - off * 0.45);
      if (x < w && x + aw > 0) c.drawImage(near, ax, 0, aw, 128, x, gy - 126 - (Math.floor(t * 2.1) % 2 === i % 2 ? 1 : 0), aw, 128);
    });
    c.fillStyle = 'rgba(9,10,28,.3)'; c.fillRect(0, 0, w, gy);
    const st = strip(pi);
    if (st) for (let x = -Math.round(off % 40); x < w; x += 440) c.drawImage(st, x, gy);
    rulerNums(c, off, gy + 4, pi);
    const gap = 118, X = 40, words = ['바람', '노을', '무지개', '별똥별'], kinds = ['spike', 'double', 'spike', 'tall'];
    let jy = 0, tt = -1;
    for (let k = Math.floor((off - 60) / gap); k <= Math.floor((off + w) / gap) + 1; k++) {
      const ox = Math.round(k * gap + 130 - off);
      if (ox < -60 || ox > w + 40) continue;
      const q = ((k % 4) + 4) % 4, kind = kinds[q], [, , pw, ph] = PART[kind], d = X - ox, done = d > -58, span = 38, jh = q === 3 ? 52 : 40;
      part(c, kind, ox - pw / 2, gy - ph, pi);
      part(c, done ? 'padon' : 'pad', ox - span - 15, gy - (done ? 9 : 8), 0, { h: done ? 9 : 8 });
      if (done) { if (d < 24) part(c, 'check', ox - 6, gy - ph - 17, 0); } else note(c, words[q], ox, gy - ph - 11, { bg: CREAM });
      if (d > -span && d < span) { tt = (d + span) / (span * 2); jy = -jh * 4 * tt * (1 - tt); }
    }
    if (tt >= 0) hero(c, tt < 0.26 ? 18 : tt < 0.72 ? 20 : 19, X, gy + jy, tt >= 0.26 && tt < 0.72 ? { rot: Math.floor((tt - 0.26) / 0.46 * 4) } : null);
    else hero(c, Math.floor(off / 11) % 6, X, gy);
  }

  return {
    id: 'runner',
    preview,
    autoPause: true,
    howto: ['낱말을 치고 <kbd>Space</kbd>를 누르면 발판이 켜져요', '켜진 발판에서 타닥이가 <b>저절로</b> 뛰어요', '미리 쳐 두면 <b>부스터</b>로 더 빨리 달려요', '한 번도 안 틀리면 <b>별 스티커</b>와 피버!'],
    init(o) {
      S = { phase: 'select', t: 0, speed: clamp(Settings.get('rspeed') ?? 0, 0, SPEEDS.length - 1), level: 0, hit: [], st: null, wrongT: 0, hop: 0, tell: null, tellQ: [], obs: [], portals: [], orbs: [], oi: 0, trail: [], cam: 0, sx: START, gi: 0, slow: 1, wait: 1, px: 72, happyT: 0, squash: 0, sec: 0, best: null, opts: o };
      Store.myBest('runner').then((b) => { if (S) { S.best = b; if (Settings.get('rspeed') == null) S.speed = recommended(); } });
      Sound.music.play(SONGS.lobby, 0);
      renderPanel();
      if (o.retry && o.last) { S.speed = o.last.speed; S.level = o.last.level; Play.after(0, () => { if (S && S.phase === 'select') startRun(); }); }
      Play.touch(() => (S && S.phase === 'select' ? S.hit : null));
    },
    onKey(e) {
      if (S.phase !== 'select') return false;
      const n = SPEEDS.length;
      if (e.key === 'ArrowLeft') { S.speed = (S.speed + n - 1) % n; Sound.sfx.move(); return true; }
      if (e.key === 'ArrowRight') { S.speed = (S.speed + 1) % n; Sound.sfx.move(); return true; }
      if (e.key === 'ArrowUp') { S.level = (S.level + 2) % 3; Sound.sfx.move(); return true; }
      if (e.key === 'ArrowDown') { S.level = (S.level + 1) % 3; Sound.sfx.move(); return true; }
      if (e.key === 'Enter' || e.key === ' ') { startRun(); return true; }
      return false;
    },
    /* 달리는 동안(준비·부딪힘 포함)만 멈출 수 있다. 결승선을 지난 뒤 Esc는 아무 일도 하지 않는다 */
    canPause() { return S.phase === 'ready' || S.phase === 'run' || S.phase === 'crash'; },
    isMenu() { return S.phase === 'select'; },
    playing() { return !!S && S.phase !== 'select'; },
    stats() { return S ? S.stats : null; },
    photo(c) { S.cy = 0; c.translate(50 - Math.round(S.sx) + (S.phase === 'over' ? 30 : 0), 68 - (S.mode === 'ship' ? Math.round(S.shipY) + 24 : S.mode === 'grav' ? CEIL + 58 : GY)); drawBg(c); drawGround(c); drawCube(c); },
    /* 친 글자가 날아가 꽂히는 무대 위 자리 */
    flyTo() { return S && S.bub && curObs() ? [S.bub.x, S.bub.y] : [S ? S.sx : 64, GY - 20]; },
    update(dt) {
      S.t += dt;
      if (S.wrongT > 0) { S.wrongT -= dt; if (S.wrongT <= 0) renderPanel(); }
      if (S.hop > 0) S.hop -= dt;
      if (S.inv > 0) S.inv -= dt;
      if (S.squash > 0) S.squash -= dt;
      if (S.happyT > 0) S.happyT -= dt;
      stepTell(dt);
      if (S.phase === 'select') return;
      S.phaseT += dt;
      if (S.phase === 'ready') {
        const k = Math.floor(S.phaseT / BEAT);
        if (k !== S.lastK) { S.lastK = k; if (k < 3) Sound.sfx.countdown(); else if (k === 3) Sound.sfx.go(); }
        if (S.phaseT >= 4 * BEAT) { S.phase = 'run'; Typer.lock(false); Typer.focus(); }
        return;
      }
      if (S.phase === 'crash') {
        if (S.phaseT > 1.5) { if (S.shields <= 0) { S.phase = 'over'; results(false); } else respawn(); }
        return;
      }
      if (S.phase === 'finish') {
        S.cx += S.px * dt * Math.max(0, 1.4 - S.phaseT) * GEARS[S.gi];
        if (S.phaseT > 0.4) S.gi = 0;
        S.cam = S.cx - S.sx;
        if (S.mode !== 'ship') S.cy = (S.mode === 'grav' ? 1 : -1) * Math.abs(Math.sin(S.phaseT * 6)) * 26;
        if (S.phaseT > 2.8 && !S.done) { S.done = true; results(true); }
        return;
      }
      if (S.phase !== 'run') return;
      S.beatT += dt;
      if (S.beatT >= BEAT) { S.beatT -= BEAT; easeOff(); shiftGear(); }
      S.cx += speed() * dt;
      S.sx = lerp(S.sx, START + S.gi * 11, Math.min(1, dt * 4));
      S.cam = S.cx - S.sx;
      if (S.cx > S.bestX) S.bestX = S.cx;
      S.trail.push([S.cx, cubeY(), pose(false)]); if (S.trail.length > 24) S.trail.shift();
      while (S.oi < S.orbs.length && S.orbs[S.oi].x <= S.cx) {
        const b = S.orbs[S.oi++];
        if (b.x < S.cx - 40 || (b.md === 'grav') !== (S.mode === 'grav')) continue;
        S.stats.score += 5;
        const y = b.md === 'grav' ? CEIL + 11 : GY - 11;
        for (let i = 0; i < 3; i++) G.P.add({ x: S.sx, y, vx: rand(-70, 30), vy: rand(-70, 70), life: 0.25, col: i ? PAL[S.sec % 4][1] : '#fff', s: 1 });
      }
      for (const p of S.portals) {
        if (!p.done && S.cx >= p.x) {
          p.done = true; S.sec = p.sec;
          if (p.mode !== S.mode) {
            const y = cubeY();
            S.jump = null; S.cy = 0; S.rot = 0;
            S.mode = p.mode;
            if (p.mode === 'ship') { S.shipY = y; S.shipT = GY - 62; S.shipVy = 0; }
            else { S.baseY = y; S.baseT = restY(p.mode); }
            tell(`${RMODE[p.mode].name} 모드!`, { color: p.mode === 'ship' ? 'pink' : p.mode === 'grav' ? 'gold' : 'green', pri: 2 });
          }
          const o = S.obs.find((x) => x.sec === p.sec); if (o) S.px = o.px;
          Sound.music.intensity = Math.min(2, p.sec);
          Sound.sfx.whoosh(); G.flash(RMODE[p.mode].col, 0.35, 5);
          G.P.fx(p.mode === 'ship' ? 'fx_dark' : p.mode === 'grav' ? 'fx_elec' : 'fx_wind', 'heavy', S.sx, p.y, { life: 0.36 });
        }
      }
      S.ceilH = lerp(S.ceilH, S.mode === 'cube' ? 0 : CEIL, Math.min(1, dt * 5));
      if (Math.abs(S.baseY - S.baseT) > 0.5) { S.baseY = lerp(S.baseY, S.baseT, Math.min(1, dt * 9)); S.rot += dt * 12; } else { S.baseY = S.baseT; if (!S.jump) S.rot = 0; }
      if (S.mode === 'ship') {
        const g = nextUnpassed();
        if (g && g.type === 'gate' && g.armed) S.shipT = g.gapY;
        const near = g && g.armed && g.x - 34 - S.cx < 46;
        const ny = lerp(S.shipY, S.shipT + Math.sin(S.t * 3) * 1.5, Math.min(1, dt * (near ? 18 : 7) * GEARS[S.gi]));
        S.shipVy = (ny - S.shipY) / Math.max(dt, 1e-3);
        S.shipY = ny;
      }
      if (S.jump) {
        const j = S.jump;
        const t = clamp((S.cx - j.x0) / (j.x1 - j.x0), 0, 1);
        S.cy = (S.mode === 'grav' ? 1 : -1) * j.h * 4 * t * (1 - t);
        S.rot = t * Math.PI * 2;
        /* 궤적 구슬을 먹을 때마다 한 음씩 */
        const k = Math.min(5, Math.floor(t * 6));
        while (j.k < k) { j.k++; Sound.sfx.orb(j.k - 1); S.stats.score += 5; }
        if (t >= 1) {
          S.jump = null; S.cy = 0; S.rot = 0; S.squash = 0.1; Sound.sfx.land();
          const grav = S.mode === 'grav';
          G.P.burst(S.sx, grav ? CEIL + 1 : GY - 1, { n: 8, cols: PAL[S.sec % 4].slice(0, 2), max: 80, dir: grav ? Math.PI / 2 : -Math.PI / 2, spread: 1.2 });
        }
      }
      const o = nextUnpassed();
      if (o) {
        const T = TYPES[o.type];
        if (o.type !== 'gate' && o.armed && !o.jumped && !S.jump && S.cx >= o.takeoff) {
          o.jumped = true; o.jumpT = S.t;
          S.jump = { x0: S.cx, x1: Math.max(o.land, S.cx + 40), h: o.jh, k: 0 };
          Sound.sfx.spring();
          for (let i = 0; i < 5; i++) G.P.add({ x: S.sx + rand(-8, 8), y: S.mode === 'grav' ? CEIL + 4 : GY - 4, vx: rand(-60, 10), vy: (S.mode === 'grav' ? 1 : -1) * rand(20, 90), life: 0.35, col: i % 2 ? '#ffd04a' : '#fff5c8', s: 2 });
        }
        if (!o.armed && S.cx >= o.x + T.hit && !S.jump && S.inv <= 0) { crash(o); return; }
        if (o.type === 'gate' && o.armed && !o.jumped && S.cx >= o.x + 10) { o.jumped = true; Sound.sfx.whoosh(); G.P.burst(S.sx + 8, S.shipY, { n: 8, cols: ['#ffb9b0', '#ffffff'], max: 120 }); }
        if (o.coin && !o.got && o.armed && o.clean && S.cx >= o.x + T.w / 2) collectCoin(o);
        if (S.cx > o.x + T.w + 6) o.passed = true;
      }
      if (S.cx >= S.finish) finish();
    },
    render(c) {
      S.hit = [];
      if (S.phase === 'select') { drawSelect(c); return; }
      drawBg(c);
      drawGround(c);
      drawOrbs(c);
      drawObs(c);
      if (S.fever && S.phase === 'run') Juice.light(S.sx, cubeY(), 84, RAINBOW[Math.floor(S.t * 7) % 5], 0.5);
      Juice.drawLights(c, GY);
      drawCube(c);
      G.P.draw(c);
      drawBubble(c);
      drawHud(c);
      drawTell(c);
      if (S.phase === 'ready') {
        const k = Math.floor(S.phaseT / BEAT);
        const f = (S.phaseT / BEAT) % 1;
        const txt = ['3', '2', '1', 'GO!'][Math.min(3, k)];
        G.big(c, txt, 200, 88, { size: 36, color: k === 3 ? 'green' : 'blue', scale: 1 + (1 - f) * 0.3 });
        if (k < 3) note(c, '첫 낱말을 미리 보고 준비해요', 200, 122, { bg: CREAM });
      }
      if (S.phase === 'crash' && S.phaseT > 0.5) { /* 화면이 제자리로 돌아온 뒤에 글을 보여 준다 */
        G.big(c, S.shields > 0 ? '쿵!' : 'GAME OVER', 200, 80, { size: 24, color: 'red' });
        if (S.shields > 0) note(c, `기회 ${S.shields}번 남음 · 조금 뒤에서 다시!`, 200, 107, { bg: CREAM });
        G.big(c, `${S.crashPct}%`, 200, 132, { size: 24, color: S.crashNew ? 'gold' : 'white' });
        if (S.crashNew) note(c, '지금까지 가장 멀리 왔어요!', 200, 155, { bg: '#ffd04a', lo: '#dd931c' });
      }
      if (S.phase === 'finish') G.big(c, '완주!', 200, 80, { size: 36, color: 'gold', scale: S.phaseT < 0.25 ? 1 + (0.25 - S.phaseT) * 3 : 1 });
    },
    destroy() { S = null; },
  };
})();

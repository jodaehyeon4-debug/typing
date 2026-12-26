/* 낱말 러너: 박자에 맞춰 달리는 네모. 낱말을 치고 Space를 누르면 장애물 앞 발판이 켜지고 저절로 뛴다
   구간마다 모드가 바뀐다: 큐브(뛰기) · 비행(낱말을 치면 닫힌 문이 열린다) · 거꾸로(천장을 달린다)
   미리 쳐 둔 낱말이 쌓이면 부스터(×1.5·×2·×3)가 걸리고, 여유가 줄면 저절로 풀린다. 부딪힌 뒤에는 잠깐 느려진다
   틀리지 않고 친 장애물의 별 코인, 8번 연속 깨끗하게 치면 피버(점수 2배) */
'use strict';
const Runner = (() => {
  const GY = 178;
  const CEIL = 44;
  const START = 64; /* 네모가 서는 화면 x (부스터 때는 조금 앞으로 나간다) */
  const RMODE = {
    cube: { name: '큐브', col: '#7dff3d', pal: 2 },
    ship: { name: '비행', col: '#ff3df0', pal: 1 },
    grav: { name: '거꾸로', col: '#ffcf3d', pal: 3 },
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
    { name: '네온 시티', bg: 'neon', near: 'near_city', words: 1, secs: ['cube', 'ship', 'cube'] },
    { name: '별빛 은하', bg: 'space', near: 'near_space', words: 2, secs: ['cube', 'grav', 'ship'] },
    { name: '블랙홀 질주', bg: 'hole', near: 'near_space', words: 3, hole: true, secs: ['ship', 'grav', 'cube', 'ship'] },
  ];
  const PAL = [
    ['#29e7ff', '#c4fbff', '#0d6f96', '#08122e'],
    ['#ff3df0', '#ffc8fb', '#9a108c', '#1e0828'],
    ['#7dff3d', '#e2ffc8', '#2c8a10', '#081e10'],
    ['#ffcf3d', '#fff2c8', '#a8700e', '#241606'],
    ['#9dffcf', '#e8fff4', '#2f9a6a', '#06201a'],
  ];
  /* 가까운 우주 층에서 소행성만 잘라 쓰는 자리 */
  const ROCKS = [[232, 14, 68, 62], [134, 40, 56, 52], [410, 28, 44, 44], [28, 10, 34, 36]];
  const RAINBOW = ['#ff4a6a', '#ffcf3d', '#7dff3d', '#29e7ff', '#ff3df0'];
  /* 속도 단추 색: 입문은 민트, 1~4단은 원래 색 */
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
    cube0: [47, 100, 22, 22], cube1: [70, 100, 22, 22], cube2: [93, 100, 22, 22], cube3: [116, 100, 22, 22],
    coin0: [139, 100, 20, 20], coin1: [160, 100, 20, 20], coin2: [181, 100, 20, 20], coin3: [202, 100, 20, 20], ship: [0, 130, 51, 20], pad: [52, 130, 30, 16],
  };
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

  function shieldIcon(c, x, y, on, pal) {
    const o = '#05040f', f = on ? pal[0] : '#2a2850', h = on ? pal[1] : '#3a3870', sh = on ? pal[2] : '#1a1838';
    c.fillStyle = o; c.fillRect(x, y, 11, 9); c.fillRect(x + 1, y + 9, 9, 2); c.fillRect(x + 3, y + 11, 5, 1);
    c.fillStyle = f; c.fillRect(x + 1, y + 1, 9, 8); c.fillRect(x + 2, y + 9, 7, 1); c.fillRect(x + 4, y + 10, 3, 1);
    c.fillStyle = h; c.fillRect(x + 2, y + 2, 2, 5);
    c.fillStyle = sh; c.fillRect(x + 7, y + 2, 2, 7);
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
        G.P.num(200, 118, S.slow === 1 ? '원래 속도로!' : '조금 빠르게!', { size: 12, color: '#b8ffb0', vy: -8, g: 0, life: 1.1 });
      }
      if (S.clean >= 8 && !S.fever) {
        S.fever = true; S.fevers++;
        Sound.sfx.combo(20); G.flash('#ffffff', 0.4, 5); G.shake(3, 0.2);
        G.P.fx('fx_elec', 'heavy', S.sx, cubeY(), { life: 0.4 });
        G.P.num(200, 64, 'FEVER! 점수 2배', { big: true, size: 24, color: 'pink', vy: -8, g: 0, life: 1.4, pop: true });
        Sound.music.intensity = 2;
      }
    } else { S.easyN = 0; endFever(); }
    if (o.type === 'gate') pts += 50;
    const mult = (1 + Math.min(4, Math.floor(S.stats.combo / 5)) * 0.5) * (S.fever ? 2 : 1) * (1 + S.gi * 0.25);
    S.stats.score += Math.round(pts * mult * (1 + S.speed * 0.25));
    if (o.coin && o.clean) { o.jh += 18; G.P.num(S.sx + 40, GY - 104, '★ 코인 길 열림', { size: 10, color: '#ffe14a', vy: -12, g: 0, life: 0.9 }); }
    G.P.num(S.sx + 40, GY - 62 - (S.popY = ((S.popY || 0) + 13) % 39), rate, { big: true, size: 12, color: rate === 'PERFECT' ? 'gold' : rate === 'GREAT' ? 'blue' : rate === 'OK' ? 'white' : 'pink', vy: -16, g: 0, life: 0.8, pop: true });
    if (S.stats.combo > 0 && S.stats.combo % 10 === 0) { Sound.sfx.combo(S.stats.combo); G.P.num(200, 92, `${S.stats.combo} 콤보!`, { big: true, size: 12, color: 'green', vy: -10, g: 0, life: 1.1, pop: true }); }
    /* 켜진 발판에서 빛이 튄다 */
    const px = (o.type === 'gate' ? o.x + 18 : o.takeoff) - S.cam, py = o.type === 'gate' ? o.gapY : o.mode === 'grav' ? CEIL + 6 : GY - 6;
    if (px < G.W + 20) G.P.fx('fx_wind', 'light', Math.min(px, G.W - 10), py, { life: 0.26, comp: 'lighter' });
    setWord();
  }

  function endFever() {
    S.clean = 0;
    if (!S.fever) return;
    S.fever = false;
    Sound.music.intensity = Math.min(2, S.sec);
    G.P.num(200, 64, '피버 끝', { size: 12, color: '#c8c8e8', vy: -8, g: 0, life: 0.8 });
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
      G.P.num(200, 112, `부스터 ×${GEARS[g]}`, { big: true, size: 12, color: g === 3 ? 'pink' : g === 2 ? 'gold' : 'blue', vy: -10, g: 0, life: 0.9, pop: true });
    } else if (g === 0) Sound.sfx.brake();
  }

  function collectCoin(o) {
    o.got = true;
    S.coinBits |= 1 << o.sec;
    S.coins++;
    Sound.sfx.coin(); Sound.sfx.perfect();
    S.stats.score += 1000;
    const [cx, cy] = coinPos(o);
    G.P.fx('fx_elec', 'heavy', cx - S.cam, cy, { life: 0.36 });
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; G.P.add({ x: cx - S.cam, y: cy, vx: Math.cos(a) * 120, vy: Math.sin(a) * 120, drag: 3, life: 0.5, col: i % 2 ? '#ffe14a' : '#ffffff', s: 2 }); }
    G.P.num(cx - S.cam, cy - 18, '★ +1000', { big: true, size: 12, color: 'gold', vy: -20, g: 0, life: 1, pop: true });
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
    G.hitstop(5);
    G.shake(6, 0.4);
    G.flash('#fff', 0.6, 4);
    const sx = S.sx, sy = cubeY(), cols = PAL[S.sec % 4].slice(0, 3);
    G.P.fx('fx_red', 'heavy', sx, sy, { life: 0.42 });
    for (let i = 0; i < 34; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(40, 220);
      G.P.add({ x: sx, y: sy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, g: 380, life: rand(0.5, 1.1), col: pick(cols), s: pick([1, 2, 3]), type: 'px', floor: GY, drag: 0.5 });
    }
    S.crashObs = o;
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
    G.P.num(200, 100, `${S.attempt}번째 도전 · 조금 느리게!`, { size: 12, color: '#fff7a8', vy: -6, g: 0, life: 1.5 });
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
      G.P.burst(x, y, { n: 22, cols: ['#fff', ...PAL[i % 4].slice(0, 3)], max: 190, g: 120, life: 1.2 });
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
    else if (S.coins < S.coinMax) tip = '별 코인은 그 낱말을 한 번도 틀리지 않고 쳐야 먹을 수 있어요.';
    const alt = !clear ? (S.speed > 0 ? { key: 'ArrowDown', label: `${SPEEDS[S.speed - 1].name}으로 낮추기`, last: { speed: S.speed - 1 } } : null)
      : faster ? { key: 'ArrowUp', label: `${next.name}에 도전`, last: { speed: S.speed + 1 } }
        : course ? { key: 'ArrowRight', label: `다음 코스 「${course.name}」`, last: { level: S.level + 1 } }
          : next && st.kpm >= next.kpm * 0.62 ? { key: 'ArrowRight', label: `「${LEVELS[0].name}」 ${next.name}으로`, last: { level: 0, speed: S.speed + 1 } } : null;
    Play.end({
      head: clear ? 'LEVEL COMPLETE!' : 'GAME OVER',
      lose: !clear, alt,
      sub: `${LEVELS[S.level].name} · ${SPEEDS[S.speed].name}${S.speed ? ` (${SPEEDS[S.speed].kpm}타)` : ''}`,
      grade: clear ? gradeOf(score) : prog >= 75 ? 'C' : 'D',
      kpm: st.kpm, acc, keys: st.keys,
      score: st.score,
      extra: [['진행', prog, '%'], ['점수', fmt(st.score), ''], ['별 코인', `${S.coins}/${S.coinMax}`, ''], ['최고 콤보', st.maxCombo, ''], ['퍼펙트', S.perfects, '번'], ['최고 부스터', `×${GEARS[S.maxGear]}`, '']],
      tier: S.speed,
      tip,
      ach: { clear, coins: S.coins, coinMax: S.coinMax, crashes: S.crashes, fevers: S.fevers, perfects: S.perfects, maxCombo: st.maxCombo, level: S.level, prog },
    });
  }

  function renderPanel() {
    const p = $('#type-panel');
    if (!S || S.phase === 'select') {
      const weak = S && S.opts.weak ? Coach.weakList().map((w) => w.ch).join(' ') : '';
      p.innerHTML = `<div class="tp-guide">${weak ? `<b>자주 틀린 글자 연습</b> — <b>${esc(weak)}</b> 글자가 든 말이 많이 나와요.` : '<b>낱말 러너</b> — 낱말을 치고 <kbd>Space</kbd>를 누르면 발판이 켜지고, 네모가 저절로 뛰어넘어요.'}<br>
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
  const tintCache = {};
  function tinted(im, col) {
    const k = (im.src || im.width) + col;
    if (tintCache[k]) return tintCache[k];
    const cv = document.createElement('canvas');
    cv.width = im.width; cv.height = im.height;
    const x = cv.getContext('2d');
    x.drawImage(im, 0, 0);
    x.globalCompositeOperation = 'hue';
    x.globalAlpha = 0.38;
    x.fillStyle = col;
    x.fillRect(0, 0, cv.width, cv.height);
    tintCache[k] = cv;
    return cv;
  }
  /* 먼 배경(0.12) → 박자 막대 → 가까운 층(0.38) 순서로 겹친다 */
  function drawBg(c) {
    const lv = LEVELS[S.level];
    const camX = S.cam || 0;
    const pal = PAL[S.sec % 4];
    const b = Sound.music.beat();
    const pulse = S.phase === 'run' ? Math.max(0, 1 - b.phase * 3.2) : 0;
    S.pulse = pulse;
    if (lv.hole) {
      const im = G.img.hole;
      if (im) c.drawImage(im, -Math.round(clamp(camX / (S.total || 1), 0, 1) * 48), 0);
    } else {
      let im = G.img[lv.bg];
      if (im && S.sec > 0) im = tinted(im, pal[0]);
      G.tileMirror(c, im, camX * 0.12, 0, G.H);
    }
    c.fillStyle = lv.hole ? 'rgba(6,4,20,.18)' : 'rgba(6,4,20,.34)';
    c.fillRect(0, 0, G.W, GY);
    if (S.fever) { c.save(); c.globalAlpha = 0.16; c.fillStyle = RAINBOW[Math.floor(S.t * 5) % 5]; c.fillRect(0, 0, G.W, GY); c.restore(); }
    /* 음악에 맞춰 오르내리는 막대 */
    c.save();
    const eo = camX * 0.2, e0 = Math.floor(eo / 14);
    for (let i = -1; i < 30; i++) {
      const id = e0 + i, sd = ((id * 73 + 1009) % 97 + 97) % 97 / 97;
      const h = Math.round(26 + sd * 62 + pulse * (14 + sd * 22) + Math.sin(S.t * 5 + sd * 20) * 5);
      const x = Math.round(id * 14 - eo);
      c.globalAlpha = lv.hole ? 0.12 : 0.18; c.fillStyle = pal[2]; c.fillRect(x, GY - h, 9, h);
      c.globalAlpha = lv.hole ? 0.4 : 0.55; c.fillStyle = S.fever ? RAINBOW[((id % 5) + 5) % 5] : pal[0]; c.fillRect(x, GY - h, 9, 2);
    }
    c.restore();
    const near = G.img[lv.near];
    if (near && lv.hole) {
      /* 블랙홀이 가려지지 않게 소행성만 드문드문, 장애물로 보이지 않게 흐리게 */
      const o2 = camX * 0.38, i0 = Math.floor(o2 / 150);
      c.globalAlpha = 0.45;
      for (let i = i0; i < i0 + 4; i++) {
        const [ax, ay, aw, ah] = ROCKS[((i * 7) % 4 + 4) % 4];
        c.drawImage(near, ax, ay, aw, ah, Math.round(i * 150 + 40 - o2), Math.round(50 + ((i * 53) % 74 + 74) % 74 + Math.sin(S.t * 0.8 + i) * 4), aw, ah);
      }
      c.globalAlpha = 1;
      c.fillStyle = 'rgba(6,4,20,.18)'; c.fillRect(0, 40, G.W, GY - 40);
    } else if (near) {
      if (lv.near === 'near_city') G.tileX(c, near, camX * 0.38, GY - near.height + 2);
      else G.tileX(c, near, camX * 0.38, 26 + Math.round(Math.sin(S.t * 0.8) * 3));
      c.fillStyle = 'rgba(6,4,20,.30)';
      c.fillRect(0, 40, G.W, GY - 40);
    }
    if (pulse > 0) { c.save(); c.globalAlpha = pulse * 0.10; c.fillStyle = pal[1]; c.fillRect(0, 0, G.W, GY); c.restore(); }
    /* 부스터: 옆으로 흐르는 속도선 */
    const g = S.phase === 'run' || S.phase === 'finish' ? S.gi : 0;
    if (g > 0) {
      c.save();
      const v = speed();
      for (let i = 0; i < 6 + g * 6; i++) {
        const sd = ((i * 37 + 11) % 53) / 53, len = 26 + g * 18 + sd * 30;
        const x = G.W - ((S.t * v * (1.6 + sd) + i * 97) % (G.W + len));
        c.globalAlpha = 0.18 + sd * 0.22; c.fillStyle = i % 3 ? pal[1] : '#ffffff';
        c.fillRect(Math.round(x), Math.round(50 + ((i * 61) % 122)), Math.round(len), 1);
      }
      c.restore();
    }
  }
  /* 바닥 타일 한 줄을 색마다 미리 그려 둔다 */
  const strips = {};
  function strip(pi) {
    if (strips[pi]) return strips[pi];
    if (!G.img.parts) return null;
    const cv = document.createElement('canvas'); cv.width = 440; cv.height = 46;
    const x = cv.getContext('2d');
    const [sx, sy, w] = PART.floor;
    for (let i = 0; i < 11; i++) {
      x.drawImage(G.img.parts, sx, sy + pi * PART_H, w, 34, i * 40, 0, 40, 34);
      x.drawImage(G.img.parts, sx, sy + pi * PART_H + 13, w, 12, i * 40, 34, 40, 12);
    }
    strips[pi] = cv;
    return cv;
  }
  function drawGround(c) {
    const pi = S.sec % 4, pal = PAL[pi], camX = S.cam, st = strip(pi);
    const off = -Math.round(((camX % 40) + 40) % 40);
    if (st) c.drawImage(st, off, GY);
    c.fillStyle = 'rgba(5,4,15,.38)'; c.fillRect(0, GY + 10, G.W, G.H - GY - 10);
    const glow = S.pulse || 0;
    if (glow > 0.3) { c.fillStyle = '#ffffff'; c.fillRect(0, GY, G.W, 1); }
    /* 천장: 비행·거꾸로 구간에서 내려온다 */
    if (S.ceilH > 1) {
      const h = Math.round(S.ceilH);
      c.save(); c.translate(0, h); c.scale(1, -1);
      if (st) c.drawImage(st, off, 0);
      c.restore();
      c.fillStyle = 'rgba(5,4,15,.42)'; c.fillRect(0, 0, G.W, h - 10);
      if (glow > 0.3) { c.fillStyle = '#ffffff'; c.fillRect(0, h - 1, G.W, 1); }
    }
    /* 구덩이 */
    for (const o of S.obs) {
      if (o.type !== 'pit') continue;
      const x = Math.round(o.x - camX), w = TYPES.pit.w;
      if (x > G.W || x + w < 0) continue;
      c.fillStyle = '#04030c'; c.fillRect(x, GY, w, G.H - GY);
      c.fillStyle = pal[3]; c.fillRect(x + 2, GY, w - 4, G.H - GY);
      c.fillStyle = '#04030c'; c.fillRect(x + 5, GY, w - 10, G.H - GY);
      c.save(); c.beginPath(); c.rect(x + 2, GY + 4, w - 4, G.H - GY); c.clip();
      part(c, 'saw' + (Math.floor(S.t * 26) % 4), x + 1, GY + 10, o.sec % 4);
      c.restore();
      c.fillStyle = pal[0]; c.fillRect(x, GY, 1, G.H - GY); c.fillRect(x + w - 1, GY, 1, G.H - GY);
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
    if (!o.armed) {
      /* 닫힌 문: 레이저 */
      const hot = Math.floor(S.t * 24) % 2;
      for (let k = -1; k <= 1; k++) {
        const lx = x + 18 + k * 8, y0 = a - (k ? 8 : 0), y1 = b + (k ? 8 : 0);
        c.globalAlpha = 0.35; c.fillStyle = '#ff3a5c'; c.fillRect(lx - 1, y0, 4, y1 - y0);
        c.globalAlpha = 1; c.fillStyle = (hot + k) % 2 ? '#ffd0d8' : '#ff5a78'; c.fillRect(lx, y0, 2, y1 - y0);
      }
    } else {
      const k = clamp((S.t - o.armT) / 0.25, 0, 1);
      if (k < 1) { c.globalAlpha = 1 - k; c.fillStyle = '#b8ffb0'; c.fillRect(x + 18 - Math.round(16 * k), a, Math.round(32 * k) + 1, gh * 2); }
    }
    c.restore();
  }
  function drawPad(c, o) {
    const x = Math.round(o.takeoff - S.cam) - 15;
    if (x < -40 || x > G.W + 10) return;
    const lit = o.armed, down = o.jumped && S.t - o.jumpT < 0.12 ? 3 : 0;
    part(c, 'pad', x, GY - 9 + down, lit ? 2 : o.sec % 4, { h: 10 - down, a: lit ? 1 : 0.55 });
    if (!lit || o.jumped) return;
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = '#7dff3d';
    for (let i = 0; i < 6; i++) { c.globalAlpha = Math.max(0, 0.30 - i * 0.05 + 0.05 * Math.sin(S.t * 12)); c.fillRect(x + 6, GY - 13 - i * 6, 18, 6); }
    c.restore();
    /* 위로 올라가는 화살표 */
    for (let i = 0; i < 2; i++) {
      const k = (S.t * 1.8 + i * 0.5) % 1, y = Math.round(GY - 14 - k * 18);
      c.fillStyle = k < 0.7 ? '#e2ffc8' : '#7dff3d';
      for (let q = 0; q < 4; q++) { c.fillRect(x + 15 - q, y + q, 1, 2); c.fillRect(x + 15 + q, y + q, 1, 2); }
    }
  }
  /* 바닥의 빛 구슬(박자마다 하나)과, 켜진 장애물 위의 궤적 구슬 */
  function orb(c, x, y, col, big) {
    c.fillStyle = '#05040f'; c.fillRect(x - 2, y - 1, 5, 3); c.fillRect(x - 1, y - 2, 3, 5);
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
        if (x > -4 && x < G.W + 4) orb(c, x, o.mode === 'grav' ? CEIL + 11 + y : GY - 11 - y, '#7dff3d', true);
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
        if (!lost) { c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.16 + 0.08 * Math.sin(S.t * 6); G.disc(c, xx, yy, 14, '#ffcf3d'); c.restore(); }
        part(c, 'coin' + (Math.floor(S.t * 8 + o.i) % 4), xx - 10, yy - 10, 3, lost ? { a: 0.28 } : null);
      }
      const [tx, ty] = labelPos(o);
      if (o.armed) {
        if (!o.passed) G.text(c, '✓', tx, ty, { align: 'c', valign: 'm', color: '#7dff3d', outline: '#04210a', bold: true });
      } else if (o !== cur) G.text(c, o.w, tx, ty, { align: 'c', valign: 'm', color: '#e8e8ff', outline: '#05040f' });
    }
    const gx = Math.round(S.finish - camX);
    if (gx < G.W + 40 && gx > -80) {
      c.save(); c.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 5; i++) { c.globalAlpha = 0.05 + 0.02 * Math.sin(S.t * 8 + i); c.fillStyle = '#ffcf3d'; c.fillRect(gx - 6 - i * 5, 0, 12 + i * 10, GY); }
      c.restore();
      part(c, 'goal', gx - 25, GY - 46, 3);
      G.text(c, 'GOAL', gx, GY - 56 + Math.round(Math.sin(S.t * 6) * 2), { align: 'c', valign: 'm', color: '#ffcf3d', bold: true });
    }
  }
  /* 차원문: 뒤쪽 반은 네모 뒤에, 앞쪽 반은 네모 앞에 그려 통과하는 느낌을 준다 */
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
      G.text(c, M.name, x, y - 36, { align: 'c', valign: 'm', color: M.col, outline: '#05040f', bold: true });
    } else part(c, 'portal', x - 16, y - 26, M.pal, { w0: 0, w1: 13 });
  }
  /* 지금 칠 낱말: 장애물이 화면 밖이면 오른쪽 가장자리에 붙어 있다가, 들어오면 장애물 위로 옮겨 붙는 말풍선.
     친 글자는 초록, 틀린 글자는 빨강, 밑줄은 부딪히기까지 남은 시간 */
  function drawBubble(c) {
    const o = curObs();
    if (!o || S.phase === 'finish' || S.phase === 'crash') return; /* 부딪힌 장면에서는 안내 글을 가리지 않게 */
    const f = { font: 'Galmuri14', size: 15 };
    const st = S.st, chars = [...o.w];
    const list = chars.map((ch, i) => {
      const s = st && st.chars ? st.chars[i] : 'todo';
      return [s === 'bad' && st.v[i] && st.v[i] !== ' ' ? st.v[i] : ch, s === 'ok' ? '#7dff3d' : s === 'bad' ? '#ff5a78' : s === 'comp' ? '#ffe14a' : '#ffffff'];
    });
    const bw = Math.round(G.lettersWidth(list, f)) + 14, bh = 21;
    const [tx, ty] = labelPos(o);
    const lim = G.W - bw / 2 - 12;
    const outside = tx > lim;
    const gx = Math.min(tx, lim), gy = outside ? 46 : ty;
    if (!S.bub || S.bub.o !== o) S.bub = { o, x: S.bub && Math.abs(S.bub.x - gx) < 60 ? S.bub.x : gx, y: outside ? 46 : gy };
    S.bub.x = outside ? lerp(S.bub.x, gx, 0.3) : gx;
    S.bub.y = lerp(S.bub.y, gy, 0.2);
    const wob = S.wrongT > 0 ? Math.round(Math.sin(S.t * 60) * 2) : 0;
    const x = Math.round(S.bub.x) + wob, y = Math.round(S.bub.y), bx = x - (bw >> 1), by = y - 10;
    const left = S.phase === 'run' ? timeLeft(o) : 6;
    const pal = PAL[o.sec % 4];
    const col = S.wrongT > 0 ? '#ff4a6a' : left < 1.5 ? (Math.floor(S.t * 8) % 2 ? '#ff4a6a' : '#ffd0d8') : pal[0];
    c.fillStyle = '#05040f'; c.fillRect(bx - 2, by - 1, bw + 4, bh + 5); c.fillRect(bx - 1, by - 2, bw + 2, bh + 7);
    c.fillStyle = col; c.fillRect(bx - 1, by, bw + 2, bh + 3); c.fillRect(bx, by - 1, bw, bh + 5);
    c.fillStyle = S.wrongT > 0 ? '#4a0a1e' : '#140e30'; c.fillRect(bx, by, bw, bh + 3);
    if (outside) { for (let i = 0; i < 2; i++) tri(c, bx + bw + 3 + i * 5 + Math.round(Math.sin(S.t * 8)), y + 1, 5, 9, i ? pal[1] : pal[0]); }
    else if (o.mode !== 'ship') {
      const dn = o.mode === 'grav' ? -1 : 1, ey = dn > 0 ? by + bh + 4 : by - 2;
      for (let i = 0; i < 4; i++) { c.fillStyle = col; c.fillRect(x - 3 + i, ey + dn * i, 7 - i * 2, 1); }
    }
    G.letters(c, list, x, y + 1, Object.assign({ align: 'c' }, f));
    const k = clamp(left / 6, 0, 1);
    c.fillStyle = '#2a2456'; c.fillRect(bx + 3, by + bh - 1, bw - 6, 2);
    c.fillStyle = left > 3 ? '#7dff3d' : left > 1.5 ? '#ffcf3d' : '#ff4a6a'; c.fillRect(bx + 3, by + bh - 1, Math.round((bw - 6) * k), 2);
  }

  function drawCube(c) {
    if (S.phase === 'crash') return;
    const pi = S.sec % 4;
    const pal = PAL[pi];
    const sx = Math.round(S.sx);
    const grav = S.mode === 'grav', ship = S.mode === 'ship';
    const hop = S.hop > 0 ? -Math.round(Math.sin((S.hop / 0.12) * Math.PI) * 3) : 0;
    const sy = Math.round(cubeY() + (S.jump || ship ? 0 : (grav ? -hop : hop)));
    const onFloor = !S.jump && !ship && Math.abs(S.baseY - S.baseT) < 1;
    const v = speed();
    if (S.phase === 'run') {
      const fy = grav ? CEIL + 1 : GY - 1;
      if (onFloor && Math.random() < 0.6) G.P.add({ x: sx - 10, y: fy, vx: -v * 0.6 + rand(-10, 10), vy: (grav ? 1 : -1) * rand(5, 30), g: grav ? -80 : 80, life: 0.3, col: pal[1], s: 1 });
      if ((S.jump || ship) && Math.random() < 0.9) G.P.add({ x: sx - (ship ? 25 : 6) + rand(-2, 2), y: sy + rand(-3, 3) + (ship ? 6 : 0), vx: -v * 0.4, vy: 0, life: 0.35, col: ship ? (Math.random() < 0.5 ? '#ffe14a' : pal[0]) : pal[0], s: 2 });
      if (S.gi > 0) G.P.add({ x: sx - (ship ? 26 : 12), y: sy + rand(-7, 7), vx: -v * 0.9, vy: rand(-10, 10), life: 0.3, col: pick(['#fff2c0', '#ffc23a', '#ff6a1f']), s: pick([2, 3]) });
      if (S.fever) for (let i = 0; i < 2; i++) G.P.add({ x: sx - 9, y: sy + rand(-6, 6), vx: -v * 0.9, vy: rand(-8, 8), life: 0.5, col: RAINBOW[Math.floor(S.t * 20 + i) % 5], s: 3 });
    }
    /* 지나온 자리의 잔상 */
    const tr = S.trail, n = S.gi > 0 || S.jump ? Math.min(tr.length, 3 + S.gi) : 0;
    for (let i = n; i >= 1; i--) {
      const q = tr[tr.length - i * 2];
      if (!q) continue;
      c.save(); c.globalAlpha = 0.34 * (1 - i / (n + 1)); c.fillStyle = S.fever ? RAINBOW[i % 5] : pal[0];
      const qx = Math.round(q[0] - S.cam);
      c.fillRect(qx - 9, Math.round(q[1]) - 9, 18, 18); c.restore();
    }
    if (S.inv > 0 && Math.floor(S.t * 20) % 2) return;
    const danger = S.phase === 'run' && !S.jump && timeLeft() < 1.5;
    const face = S.fever ? 3 : danger ? 2 : S.happyT > 0 || S.phase === 'finish' ? 1 : 0;
    c.save();
    c.translate(sx, sy);
    if (ship) {
      const tilt = clamp(S.shipVy / 260, -0.5, 0.5);
      c.rotate(Math.round(tilt / (Math.PI / 16)) * (Math.PI / 16));
      const [a, b, w, h] = PART['cube' + face];
      if (G.img.parts) c.drawImage(G.img.parts, a, b + pi * PART_H, w, h, -9, -11, 17, 17);
      part(c, 'ship', -27, -6, pi);
      if (Math.floor(S.t * 24) % 2) { c.fillStyle = '#ffffff'; c.fillRect(-31, 5, 6, 2); c.fillStyle = '#ffe14a'; c.fillRect(-34, 4, 4, 4); }
    } else {
      if (grav) c.scale(1, -1);
      if (S.rot) { c.rotate(Math.round(S.rot / (Math.PI / 16)) * (Math.PI / 16)); part(c, 'cube' + face, -11, -11, pi); }
      else {
        /* 내려앉을 때 납작, 튀어 오를 때 길쭉 */
        const q = S.squash > 0 ? 3 : 0, [a, b] = PART['cube' + face];
        if (G.img.parts) c.drawImage(G.img.parts, a, b + pi * PART_H, 22, 22, -11 - q, -11 + q, 22 + q * 2, 22 - q);
      }
    }
    c.restore();
    if (danger && Math.floor(S.t * 8) % 2) G.text(c, '!', sx + 14, sy + (grav ? 18 : -18), { align: 'c', valign: 'm', color: '#ff4a6a', bold: true });
    for (const p of S.portals) if (Math.abs(p.x - S.cx) < 40) drawPortal(c, p, false);
  }
  function drawHud(c) {
    const pal = PAL[S.sec % 4];
    const prog = clamp((S.cx - START) / S.total, 0, 1);
    const bw = 150, bx = Math.round((G.W - bw) / 2);
    c.fillStyle = 'rgba(5,4,15,.55)'; c.fillRect(0, 0, G.W, 22);
    G.bar(c, bx, 7, bw, 6, prog, [pal[1], pal[0], pal[2]], { bg: '#100a20' });
    /* 구간 경계 */
    c.fillStyle = '#05040f'; for (const p of S.portals) c.fillRect(Math.round(bx + bw * ((p.x - START) / S.total)), 7, 1, 6);
    if (S.bestX > START) { const bp = clamp((S.bestX - START) / S.total, 0, 1); c.fillStyle = '#fff'; c.fillRect(Math.round(bx + bw * bp), 5, 1, 10); }
    G.num(c, `${Math.floor(prog * 100)}%`, bx + bw + 6, 10, { valign: 'm', color: '#fff' });
    for (let i = 0; i < 3; i++) shieldIcon(c, 7 + i * 13, 4, i < S.shields, pal);
    for (let i = 0; i < S.coinMax; i++) G.text(c, '★', 50 + i * 11, 10, { valign: 'm', color: (S.coinBits >> i) & 1 ? '#ffe14a' : '#4a4670' });
    G.num(c, fmt(S.stats.score), G.W - 7, 10, { align: 'r', valign: 'm', color: '#fff7a8' });
    /* 피버까지: 여덟 칸 */
    if (S.fever) G.text(c, 'FEVER ×2', 200, 28, { align: 'c', valign: 'm', color: RAINBOW[Math.floor(S.t * 10) % 5], bold: true });
    else for (let i = 0; i < 8; i++) { const x = 200 - 39 + i * 10; c.fillStyle = '#05040f'; c.fillRect(x - 1, 17, 9, 5); c.fillStyle = i < S.clean ? '#ff3df0' : '#3a2f66'; c.fillRect(x, 18, 7, 3); if (i < S.clean) { c.fillStyle = '#ffc8fb'; c.fillRect(x, 18, 7, 1); } }
    if (S.stats.combo >= 3) {
      G.num(c, S.stats.combo, 8, 34, { valign: 'm', color: S.fever ? RAINBOW[Math.floor(S.t * 10) % 5] : pal[1], size: 24, bold: true, ow: 2 });
      G.text(c, '콤보', 10 + String(S.stats.combo).length * 15, 38, { valign: 'm', color: '#ffffff' });
    }
    /* 부스터 단: 바닥 왼쪽 */
    const gx = 10, gy = GY + 28;
    for (let i = 0; i < 3; i++) tri(c, gx + i * 11, gy, 9, 14, '#05040f');
    for (let i = 0; i < 3; i++) if (i < S.gi) tri(c, gx + 1 + i * 11, gy, 7, 10, ['#ffe14a', '#ff9a1f', '#ff4a6a'][i]); else tri(c, gx + 1 + i * 11, gy, 7, 10, '#3a3560');
    if (S.gi > 0) G.text(c, `부스터 ×${GEARS[S.gi]}`, gx + 40, gy, { valign: 'm', color: ['#fff', '#ffe14a', '#ffb060', '#ff8a9a'][S.gi], bold: true });
    else if (S.slow * S.wait < 1) G.text(c, S.wait < 1 ? '손에 맞춰 천천히' : '천천히 달리는 중', gx + 40, gy, { valign: 'm', color: '#b8ffb0' });
    else G.text(c, '미리 치면 부스터!', gx + 40, gy, { valign: 'm', color: '#a8a4d8' });
  }

  /* ---------- 고르기 화면 ---------- */
  function recommended() {
    if (!S.best) return 0;
    let r = 0;
    /* 낱말을 찾아 읽는 시간이 있어서 잰 타수는 달리는 속도보다 2할쯤 낮다 */
    SPEEDS.forEach((sp, i) => { if (S.best >= sp.kpm * 0.8) r = i; });
    return r;
  }
  function drawSelect(c) {
    const lv = LEVELS[S.level];
    if (lv.hole) { const im = G.img.hole; if (im) c.drawImage(im, -24, 0); }
    else G.tileMirror(c, G.img[lv.bg], S.t * 14, 0, G.H);
    G.tileX(c, G.img[lv.near], S.t * 40, lv.near === 'near_city' ? 98 : 50);
    c.fillStyle = 'rgba(4,3,14,.62)'; c.fillRect(0, 0, G.W, G.H);
    G.big(c, '낱말 러너', 200, 22, { size: 24, color: 'blue' });
    /* 무대 */
    LEVELS.forEach((L, i) => {
      const w = 120, x = 14 + i * 126, y = 42, h = 62, on = i === S.level;
      c.fillStyle = '#05040f'; c.fillRect(x - 3, y - 3, w + 6, h + 6);
      c.fillStyle = on ? (Math.floor(S.t * 4) % 2 ? '#c4fbff' : '#29e7ff') : '#3a3570'; c.fillRect(x - 2, y - 2, w + 4, h + 4);
      c.fillStyle = '#0a0820'; c.fillRect(x, y, w, h);
      const im = G.img[L.bg];
      if (im) c.drawImage(im, L.hole ? 250 : 60, L.hole ? 14 : 40, w, h - 17, x, y, w, h - 17);
      if (!on) { c.fillStyle = 'rgba(5,4,15,.45)'; c.fillRect(x, y, w, h - 17); }
      G.text(c, L.name, x + w / 2, y + h - 6, { align: 'c', valign: 'm', color: on ? '#fff7a8' : '#c8c8e8', bold: on });
      G.text(c, '낱말 ' + ['쉬움', '보통', '어려움'][i], x + 5, y + 11, { valign: 'm', color: '#ffffff' });
      const bk = LS.get(`rn_${Store.user ? Store.user.pid : 'x'}_${i}_${S.speed}`, null);
      if (bk) {
        G.text(c, bk.pct >= 100 ? 'CLEAR' : bk.pct + '%', x + 5, y + h - 25, { valign: 'm', color: bk.pct >= 100 ? '#7dff3d' : '#ffe14a' });
        for (let k = 0; k < 3; k++) G.text(c, '★', x + w - 36 + k * 11, y + h - 25, { valign: 'm', color: (bk.coins >> k) & 1 ? '#ffe14a' : '#5a5680' });
      }
      S.hit.push({ x, y, w, h, f: () => { S.level = i; Sound.sfx.move(); } });
    });
    /* 속도 */
    const rec = recommended();
    SPEEDS.forEach((sp, i) => {
      const w = 70, x = 14 + i * 75.5 | 0, y = 124, h = 42, on = i === S.speed, pi = spPal(i), pal = PAL[pi];
      c.fillStyle = '#05040f'; c.fillRect(x - 3, y - 3, w + 6, h + 6);
      c.fillStyle = on ? pal[0] : '#3a3570'; c.fillRect(x - 2, y - 2, w + 4, h + 4);
      c.fillStyle = on ? pal[3] : '#0e0b24'; c.fillRect(x, y, w, h);
      const hopY = on ? -Math.round(Math.abs(Math.sin(S.t * 5)) * 5) : 0;
      part(c, on ? 'cube1' : 'cube0', x + 5, y + 12 + hopY, pi, on ? null : { a: 0.6 });
      G.text(c, sp.name, x + 49, y + 15, { align: 'c', valign: 'm', color: on ? '#ffffff' : '#c8c8e8', bold: on });
      G.text(c, sp.tag || `${sp.kpm}타`, x + 49, y + 31, { align: 'c', valign: 'm', color: on ? pal[1] : '#a29ed0' });
      if (i === rec) {
        c.fillStyle = '#05040f'; c.fillRect(x + 20, y - 11, 31, 14); c.fillStyle = '#ff2e63'; c.fillRect(x + 21, y - 10, 29, 12);
        G.text(c, '추천', x + 36, y - 2, { align: 'c', valign: 'm', color: '#fff', outline: null });
      }
      S.hit.push({ x, y, w, h, f: () => { S.speed = i; Sound.sfx.move(); } });
    });
    /* 출발 */
    const by = 182, k = Math.floor(S.t * 2.5) % 2;
    c.fillStyle = '#05040f'; c.fillRect(146, by - 3, 134, 28);
    c.fillStyle = k ? '#ff7a96' : '#ff2e63'; c.fillRect(148, by - 1, 130, 24);
    c.fillStyle = '#7a0028'; c.fillRect(148, by + 19, 130, 4);
    G.text(c, '출발!  Enter', 213, by + 11, { align: 'c', valign: 'm', color: '#fff', bold: true, outline: '#5a0020' });
    S.hit.push({ x: 146, y: by - 3, w: 134, h: 28, f: () => startRun() });
    G.text(c, S.best ? `내 최고 ${S.best}타` : '첫 도전이면 입문부터!', 14, by + 11, { valign: 'm', color: '#ffe14a' });
    G.text(c, S.speed ? `목표 ${SPEEDS[S.speed].kpm}타` : '손을 기다려 줘요', 386, by + 11, { align: 'r', valign: 'm', color: PAL[spPal(S.speed)][1] });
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

  /* 로비 카드 미리보기 */
  function preview(c, t, w, h) {
    const gy = h - 26, px = 60 * (1 + 0.6 * Math.max(0, Math.sin(t * 0.5)));
    preview.off = (preview.off || 0) + px * clamp(t - (preview.t || 0), 0, 0.1); preview.t = t;
    const off = preview.off;
    const im = G.img.neon;
    const pi = Math.floor(t / 4) % 4;
    const pal = PAL[pi];
    if (im) {
      const sy = Math.max(0, 178 - gy);
      for (let x = -((off * 0.2) % (im.width * 2)), i = 0; x < w; x += im.width, i++) {
        if (i % 2 === 0) c.drawImage(im, 0, sy, im.width, gy, Math.round(x), 0, im.width, gy);
        else { c.save(); c.translate(Math.round(x) + im.width, 0); c.scale(-1, 1); c.drawImage(im, 0, sy, im.width, gy, 0, 0, im.width, gy); c.restore(); }
      }
    }
    c.fillStyle = 'rgba(6,4,20,.35)'; c.fillRect(0, 0, w, gy);
    const near = G.img.near_city;
    if (near) for (let x = -Math.round((off * 0.45) % near.width); x < w; x += near.width) c.drawImage(near, x, gy - 126);
    c.fillStyle = 'rgba(6,4,20,.25)'; c.fillRect(0, 0, w, gy);
    const st = strip(pi);
    if (st) for (let x = -Math.round(off % 40); x < w; x += 440) c.drawImage(st, x, gy);
    const gap = 118, cubeX = 44;
    let jy = 0, rot = 0;
    const words = ['바람', '노을', '무지개', '별똥별'], kinds = ['spike', 'double', 'saw0', 'tall'];
    for (let k = Math.floor((off - 60) / gap); k <= Math.floor((off + w) / gap) + 1; k++) {
      const ox = Math.round(k * gap + 130 - off);
      if (ox < -60 || ox > w + 30) continue;
      const q = ((k % 4) + 4) % 4, kind = kinds[q], [, , pw, ph] = PART[kind], vh = kind === 'saw0' ? 30 : ph;
      part(c, kind === 'saw0' ? 'saw' + (Math.floor(t * 26) % 4) : kind, ox - pw / 2, gy - vh, pi, { h: vh });
      const d = cubeX - ox, passed = d > -58, span = 38, jh = q === 3 ? 66 : q === 0 ? 46 : 58;
      part(c, 'pad', ox - span - 15, gy - 9, passed ? 2 : pi, { h: 10, a: passed ? 1 : 0.6 });
      if (passed) { if (d < 24) G.text(c, '✓', ox, gy - vh - 14, { align: 'c', valign: 'm', color: '#7dff3d', bold: true }); } else G.text(c, words[q], ox, gy - vh - 14, { align: 'c', valign: 'm', color: '#fff7a8', outline: '#05040f' });
      if (d > -span && d < span) { const tt = (d + span) / (span * 2); jy = -jh * 4 * tt * (1 - tt); rot = tt * Math.PI * 2; }
    }
    if (Math.abs(jy) < 1) for (let i = 0; i < 3; i++) { c.fillStyle = pal[1]; c.fillRect(cubeX - 14 - i * 4 - Math.round((t * 40) % 4), gy - 2 - (i % 2), 2, 1); }
    else for (let i = 1; i < 5; i++) { c.save(); c.globalAlpha = 0.5 - i * 0.1; c.fillStyle = pal[0]; c.fillRect(cubeX - 9 - i * 7, gy - 20 + Math.round(jy * (1 - i * 0.12)), 18, 18); c.restore(); }
    c.save();
    c.translate(cubeX, gy - 11 + Math.round(jy));
    c.rotate(Math.round(rot / (Math.PI / 16)) * (Math.PI / 16));
    part(c, Math.abs(jy) > 1 ? 'cube1' : 'cube0', -11, -11, pi);
    c.restore();
  }

  return {
    id: 'runner',
    preview,
    autoPause: true,
    howto: ['낱말을 치고 <kbd>Space</kbd>를 누르면 발판이 켜져요', '켜진 발판에서 네모가 <b>저절로</b> 뛰어요', '미리 쳐 두면 <b>부스터</b>로 더 빨리 달려요', '한 번도 안 틀리면 <b>★ 코인</b>과 피버!'],
    init(o) {
      S = { phase: 'select', t: 0, speed: clamp(Settings.get('rspeed') ?? 0, 0, SPEEDS.length - 1), level: 0, hit: [], st: null, wrongT: 0, hop: 0, obs: [], portals: [], orbs: [], oi: 0, trail: [], cam: 0, sx: START, gi: 0, slow: 1, wait: 1, px: 72, happyT: 0, squash: 0, sec: 0, best: null, opts: o };
      Store.myBest('runner').then((b) => { if (S) { S.best = b; if (Settings.get('rspeed') == null) S.speed = recommended(); } });
      Sound.music.play(SONGS.lobby, 0);
      renderPanel();
      if (o.retry && o.last) { S.speed = o.last.speed; S.level = o.last.level; Play.after(0, () => { if (S && S.phase === 'select') startRun(); }); }
      G.cv.onclick = (e) => {
        if (S.phase !== 'select') { Typer.focus(); return; }
        const [x, y] = Play.canvasPoint(e);
        const h = S.hit.find((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
        if (h) h.f();
      };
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
    /* 친 글자가 날아가 꽂히는 무대 위 자리 */
    flyTo() { return S && S.bub && curObs() ? [S.bub.x, S.bub.y] : [S ? S.sx : 64, GY - 20]; },
    update(dt) {
      S.t += dt;
      if (S.wrongT > 0) { S.wrongT -= dt; if (S.wrongT <= 0) renderPanel(); }
      if (S.hop > 0) S.hop -= dt;
      if (S.inv > 0) S.inv -= dt;
      if (S.squash > 0) S.squash -= dt;
      if (S.happyT > 0) S.happyT -= dt;
      if (S.phase === 'select') return;
      S.phaseT += dt;
      if (S.phase === 'ready') {
        const k = Math.floor(S.phaseT / BEAT);
        if (k !== S.lastK) { S.lastK = k; if (k < 3) Sound.sfx.countdown(); else if (k === 3) Sound.sfx.go(); }
        if (S.phaseT >= 4 * BEAT) { S.phase = 'run'; Typer.lock(false); Typer.focus(); }
        return;
      }
      if (S.phase === 'crash') {
        if (S.phaseT > 1.1) { if (S.shields <= 0) { S.phase = 'over'; results(false); } else respawn(); }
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
      S.trail.push([S.cx, cubeY()]); if (S.trail.length > 24) S.trail.shift();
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
            G.P.num(200, 88, `${RMODE[p.mode].name} 모드!`, { big: true, size: 12, color: p.mode === 'ship' ? 'pink' : p.mode === 'grav' ? 'gold' : 'green', vy: -8, g: 0, life: 1.1, pop: true });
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
          for (let i = 0; i < 5; i++) G.P.add({ x: S.sx + rand(-8, 8), y: S.mode === 'grav' ? CEIL + 4 : GY - 4, vx: rand(-60, 10), vy: (S.mode === 'grav' ? 1 : -1) * rand(20, 90), life: 0.35, col: i % 2 ? '#7dff3d' : '#fff', s: 2 });
        }
        if (!o.armed && S.cx >= o.x + T.hit && !S.jump && S.inv <= 0) { crash(o); return; }
        if (o.type === 'gate' && o.armed && !o.jumped && S.cx >= o.x + 10) { o.jumped = true; Sound.sfx.whoosh(); G.P.burst(S.sx + 8, S.shipY, { n: 8, cols: ['#e2ffc8', '#7dff3d'], max: 120 }); }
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
      drawCube(c);
      G.P.draw(c);
      drawBubble(c);
      drawHud(c);
      if (S.phase === 'ready') {
        const k = Math.floor(S.phaseT / BEAT);
        const f = (S.phaseT / BEAT) % 1;
        const txt = ['3', '2', '1', 'GO!'][Math.min(3, k)];
        G.big(c, txt, 200, 88, { size: 36, color: k === 3 ? 'green' : 'blue', scale: 1 + (1 - f) * 0.3 });
        if (k < 3) G.text(c, '첫 낱말을 미리 보고 준비해요', 200, 122, { align: 'c', valign: 'm', color: '#fff' });
      }
      if (S.phase === 'crash') {
        G.big(c, S.shields > 0 ? '쿵!' : 'GAME OVER', 200, 80, { size: 24, color: 'red' });
        if (S.shields > 0) G.text(c, `방패 ${S.shields}개 남음 · 조금 뒤에서 다시!`, 200, 106, { align: 'c', valign: 'm', color: '#fff' });
        G.big(c, `${S.crashPct}%`, 200, 132, { size: 24, color: S.crashNew ? 'gold' : 'white' });
        if (S.crashNew) G.text(c, '새 최고 진행!', 200, 154, { align: 'c', valign: 'm', color: '#ffe14a', bold: true });
      }
      if (S.phase === 'finish') G.big(c, 'LEVEL COMPLETE!', 200, 80, { size: 24, color: 'gold', scale: S.phaseT < 0.25 ? 1 + (0.25 - S.phaseT) * 3 : 1 });
    },
    destroy() { G.cv.onclick = null; S = null; },
  };
})();

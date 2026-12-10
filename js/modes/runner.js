/* 낱말 러너: 박자에 맞춰 달리는 네모. 낱말을 치고 Space를 누르면 장애물 앞에서 저절로 뛴다
   구간마다 모드가 바뀐다: 큐브(뛰기) · 비행(낱말을 치면 그 높이의 문으로 날아간다) · 거꾸로(천장을 달린다)
   틀리지 않고 친 장애물의 별 코인, 8번 연속 깨끗하게 치면 피버(점수 2배) */
'use strict';
const Runner = (() => {
  const GY = 178;
  const CEIL = 44;
  const RMODE = {
    cube: { name: '큐브', col: '#7dff3d', dark: '#1e6a0a' },
    ship: { name: '비행', col: '#ff3df0', dark: '#6a0a5e' },
    grav: { name: '거꾸로', col: '#ffcf3d', dark: '#6a4a06' },
  };
  const GAPS = [GY - 30, GY - 62, GY - 94];
  const CUBE_SX = 64;
  const BPM = 128;
  const BEAT = 60 / BPM;
  const SPEEDS = [
    { name: '입문', kpm: 60, px: 64 },
    { name: '1단', kpm: 90, px: 72 },
    { name: '2단', kpm: 150, px: 84 },
    { name: '3단', kpm: 220, px: 96 },
    { name: '4단', kpm: 300, px: 108 },
  ];
  const LEVELS = [
    { name: '네온 시티', bg: 'neon', words: 1, secs: ['cube', 'ship', 'cube'] },
    { name: '별빛 은하', bg: 'space', words: 2, secs: ['cube', 'grav', 'ship'] },
    { name: '블랙홀 질주', bg: 'space', words: 3, hole: true, secs: ['ship', 'grav', 'cube', 'ship'] },
  ];
  const PAL = [
    ['#29e7ff', '#c4fbff', '#0d6f96', '#08122e'],
    ['#ff3df0', '#ffc8fb', '#9a108c', '#1e0828'],
    ['#7dff3d', '#e2ffc8', '#2c8a10', '#081e10'],
    ['#ffcf3d', '#fff2c8', '#a8700e', '#241606'],
    ['#9dffcf', '#e8fff4', '#2f9a6a', '#06201a'],
  ];
  /* 속도 단추 색: 입문은 민트, 1~4단은 원래 색 */
  const spPal = (i) => (i + 4) % 5;
  const TYPES = {
    spike: { w: 16, h: 16, jl: 1.25, jh: 38 },
    double: { w: 32, h: 16, jl: 1.5, jh: 44 },
    tall: { w: 18, h: 36, jl: 1.75, jh: 62 },
    pit: { w: 44, h: 0, jl: 2.0, jh: 42 },
    saw: { w: 24, h: 24, jl: 1.75, jh: 60 },
    gate: { w: 20, h: 0, jl: 1.25, jh: 0 },
  };
  let S = null;
  const cubeCache = {};

  function cubeSprite(pi) {
    if (cubeCache[pi]) return cubeCache[pi];
    const [m, l, d] = PAL[pi];
    const c = document.createElement('canvas'); c.width = 20; c.height = 20;
    const x = c.getContext('2d');
    const r = (col, a, b, w, h) => { x.fillStyle = col; x.fillRect(a, b, w, h); };
    r('#05040f', 0, 0, 20, 20);
    r(d, 1, 1, 18, 18);
    r(m, 1, 1, 17, 17);
    r(l, 1, 1, 17, 2); r(l, 1, 1, 2, 17);
    r(d, 3, 3, 14, 14);
    r(m, 4, 4, 12, 12);
    r(l, 4, 4, 12, 1);
    /* 눈 두 개와 입 */
    r('#05040f', 6, 7, 3, 4); r('#05040f', 11, 7, 3, 4);
    r('#ffffff', 6, 7, 1, 1); r('#ffffff', 11, 7, 1, 1);
    r('#05040f', 7, 13, 6, 1); r('#05040f', 6, 12, 1, 1); r('#05040f', 13, 12, 1, 1);
    r('rgba(255,255,255,.85)', 16, 2, 2, 1);
    cubeCache[pi] = c;
    return c;
  }
  function shieldIcon(c, x, y, on, pal) {
    const o = '#05040f', f = on ? pal[0] : '#2a2850', h = on ? pal[1] : '#3a3870', sh = on ? pal[2] : '#1a1838';
    c.fillStyle = o; c.fillRect(x, y, 11, 9); c.fillRect(x + 1, y + 9, 9, 2); c.fillRect(x + 3, y + 11, 5, 1);
    c.fillStyle = f; c.fillRect(x + 1, y + 1, 9, 8); c.fillRect(x + 2, y + 9, 7, 1); c.fillRect(x + 4, y + 10, 3, 1);
    c.fillStyle = h; c.fillRect(x + 2, y + 2, 2, 5);
    c.fillStyle = sh; c.fillRect(x + 7, y + 2, 2, 7);
  }

  function fillTri(c, ax, ay, bx, by, cx, cy, col) {
    c.fillStyle = col;
    const minY = Math.round(Math.min(ay, by, cy)), maxY = Math.round(Math.max(ay, by, cy));
    for (let y = minY; y <= maxY; y++) {
      const xs = [];
      const e = [[ax, ay, bx, by], [bx, by, cx, cy], [cx, cy, ax, ay]];
      for (const [x0, y0, x1, y1] of e) {
        if ((y >= Math.min(y0, y1)) && (y <= Math.max(y0, y1)) && y0 !== y1) xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
      }
      if (xs.length >= 2) { const a = Math.min(...xs), b = Math.max(...xs); c.fillRect(Math.round(a), y, Math.max(1, Math.round(b - a)), 1); }
    }
  }
  function spike(c, x, y, w, h, pal) {
    fillTri(c, x, y, x + w / 2, y - h, x + w, y, '#05040f');
    fillTri(c, x + 2, y - 1, x + w / 2, y - h + 3, x + w - 2, y - 1, pal[3]);
    fillTri(c, x + 4, y - 1, x + w / 2, y - h + 7, x + w - 4, y - 1, pal[2]);
    G.line(c, x, y, x + w / 2, y - h, pal[0]);
    G.line(c, x + w / 2, y - h, x + w, y, pal[0]);
    G.px(c, x + w / 2, y - h, pal[1]);
    G.line(c, x + w / 2 - 1, y - h + 4, x + 3, y - 1, pal[1]);
  }

  function build() {
    const sp = SPEEDS[S.speed];
    const lv = LEVELS[S.level];
    const pool = shuffle(wordsFor(lv.words));
    const n = lv.secs.length * 8;
    S.obs = [];
    S.portals = [];
    S.decor = [];
    let px = sp.px;
    const kps = sp.kpm / 60;
    let x = CUBE_SX + 4 * BEAT * px;
    let sec = 0, lastGap = 1;
    for (let i = 0; i < n; i++) {
      const w = pool[i % pool.length];
      const keys = Hangul.keysOf(w);
      if (i > 0 && i % 8 === 0) sec++;
      const md = lv.secs[sec];
      let type = keys <= 5 ? 'spike' : keys <= 8 ? (i % 2 ? 'double' : 'spike') : keys <= 11 ? 'tall' : 'pit';
      if (keys > 8 && keys <= 11 && i % 3 === 0) type = 'double';
      if (type === 'tall' && S.level >= 1 && i % 2) type = 'saw';
      let gapY = 0;
      if (md === 'ship') {
        type = 'gate';
        let g; do { g = Math.floor(Math.random() * 3); } while (g === lastGap);
        lastGap = g; gapY = GAPS[g];
      } else if (md === 'grav' && (type === 'pit' || type === 'saw')) type = type === 'pit' ? 'double' : 'tall';
      const T = TYPES[type];
      const budget = 0.7 + keys / kps + 0.3;
      const beats = Math.max(Math.ceil(T.jl) + 2, Math.ceil(budget / BEAT) + (i % 8 === 0 && i > 0 ? 2 : 0));
      if (i > 0 && i % 8 === 0) {
        const pxp = x + Math.floor(beats / 2) * BEAT * px;
        S.portals.push({ x: pxp, sec, mode: md, done: false });
      }
      const step = beats * BEAT * px;
      x += step;
      if (i > 0 && i % 8 === 0) px *= 1.06;
      const jl = T.jl * BEAT * px;
      S.obs.push({ x, w, type, keys, i, sec, mode: md, gapY, armed: false, passed: false, px, takeoff: x + T.w / 2 - jl / 2, land: x + T.w / 2 + jl / 2, jh: T.jh, rating: '' });
    }
    /* 구간마다 가장 긴 낱말에 별 코인 하나 (틀리지 않고 쳐야 먹는다) */
    for (let k = 0; k < lv.secs.length && k < 3; k++) {
      const c = S.obs.filter((o) => o.sec === k && o.i % 8 >= 2).sort((a, b) => b.keys - a.keys)[0];
      if (c) c.coin = true;
    }
    S.coinMax = S.obs.filter((o) => o.coin).length;
    S.finish = x + 6 * BEAT * px;
    S.total = S.finish - CUBE_SX;
  }
  const modeOf = (sec) => LEVELS[S.level].secs[Math.min(sec, LEVELS[S.level].secs.length - 1)];
  function cubeY() { return S.mode === 'ship' ? S.shipY : S.baseY + S.cy; }
  function restY(md) { return md === 'grav' ? CEIL + 10 : GY - 10; }
  function bestKey() { const u = Store.user; return `rn_${u ? u.pid : 'x'}_${S.level}_${S.speed}`; }
  function loadBest() { return LS.get(bestKey(), { pct: 0, coins: 0 }); }
  function saveBest(pct, coinBits) {
    const b = loadBest();
    const nb = { pct: Math.max(b.pct, pct), coins: (b.coins | coinBits) };
    LS.set(bestKey(), nb);
    return pct > b.pct;
  }

  function curObs() { return S.obs.find((o) => !o.armed); }
  function nextUnpassed() { return S.obs.find((o) => !o.passed); }

  function setWord() {
    const o = curObs();
    if (!o) { Typer.stop(); renderPanel(); return; }
    Typer.set(o.w, { submit: 'keys', keys: [' ', 'Enter'] }, typerHooks({
      progress(st) { S.st = st; renderPanel(); },
      error() { Sound.sfx.error(); S.wrongT = 0.35; S.stats.miss(); G.shake(1.5, 0.12); },
      reject() { Sound.sfx.error(); S.wrongT = 0.35; },
      char() { S.hop = 0.12; },
      complete(res) { armed(o, res); },
    }));
    S.st = Typer.state;
    renderPanel();
  }

  function armed(o, res) {
    o.armed = true;
    S.stats.add(res);
    const dist = o.takeoff - S.cx;
    const t = dist / S.px;
    const fast = res.keys / (res.time / 1000) >= (SPEEDS[S.speed].kpm / 60) * 0.95;
    let rate, pts;
    if (res.errors === 0 && fast) { rate = 'PERFECT'; pts = 300; Sound.sfx.perfect(); S.perfects++; }
    else if (res.errors === 0) { rate = 'GREAT'; pts = 200; Sound.sfx.coin(); }
    else { rate = 'OK'; pts = 100; Sound.sfx.good(4); }
    if (t < 0.45 && t > 0) { rate = '아슬아슬!'; pts += 150; }
    if (res.errors === 0) S.stats.hit(); else S.stats.miss();
    o.clean = res.errors === 0;
    if (o.clean) {
      S.clean++;
      if (S.clean >= 8 && !S.fever) {
        S.fever = true; S.fevers++;
        Sound.sfx.combo(20); G.flash('#ffffff', 0.4, 5); G.shake(3, 0.2);
        G.P.num(200, 64, 'FEVER! 점수 2배', { big: true, size: 24, color: 'pink', vy: -8, g: 0, life: 1.4, pop: true });
        Sound.music.intensity = 2;
      }
    } else endFever();
    if (o.type === 'gate') pts += 50;
    const mult = (1 + Math.min(4, Math.floor(S.stats.combo / 5)) * 0.5) * (S.fever ? 2 : 1);
    S.stats.score += Math.round(pts * mult * (1 + S.speed * 0.25));
    if (o.coin && o.clean) { o.jh += 18; G.P.num(CUBE_SX + 34, GY - 92, '★ 코인 길 열림', { size: 10, color: '#ffe14a', vy: -12, g: 0, life: 0.9 }); }
    o.rating = rate;
    const sx = o.x - S.cam;
    G.P.num(CUBE_SX + 34, GY - 52 - (S.popY = ((S.popY || 0) + 12) % 36), rate, { big: true, size: 12, color: rate === 'PERFECT' ? 'gold' : rate === 'GREAT' ? 'blue' : rate === 'OK' ? 'white' : 'pink', vy: -16, g: 0, life: 0.8, pop: true });
    if (S.stats.combo > 0 && S.stats.combo % 10 === 0) { Sound.sfx.combo(S.stats.combo); G.P.num(200, 92, `${S.stats.combo} 콤보!`, { big: true, size: 12, color: 'green', vy: -10, g: 0, life: 1.1, pop: true }); }
    if (sx < G.W) G.P.burst(sx + 8, GY - 34, { n: 10, cols: PAL[o.sec % 4].slice(0, 2), max: 120 });
    G.P.burst(CUBE_SX, GY - 10 + S.cy, { n: 6, cols: ['#fff', PAL[S.sec % 4][1]], max: 90 });
    setWord();
  }

  function endFever() {
    S.clean = 0;
    if (!S.fever) return;
    S.fever = false;
    Sound.music.intensity = Math.min(2, S.sec);
    G.P.num(200, 64, '피버 끝', { size: 12, color: '#c8c8e8', vy: -8, g: 0, life: 0.8 });
  }
  function collectCoin(o) {
    o.got = true;
    S.coinBits |= 1 << o.sec;
    S.coins++;
    Sound.sfx.coin(); Sound.sfx.perfect();
    S.stats.score += 1000;
    const [cx, cy] = coinPos(o);
    for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; G.P.add({ x: cx - S.cam, y: cy, vx: Math.cos(a) * 110, vy: Math.sin(a) * 110, drag: 3, life: 0.5, col: i % 2 ? '#ffe14a' : '#ffffff', s: 2 }); }
    G.P.num(cx - S.cam, cy - 14, '★ +1000', { big: true, size: 12, color: 'gold', vy: -20, g: 0, life: 1, pop: true });
  }
  function coinPos(o) {
    if (o.mode === 'ship') return [o.x + 10, o.gapY];
    const T = TYPES[o.type];
    const apex = o.jh + (o.clean ? 0 : 18);
    return [o.x + T.w / 2, o.mode === 'grav' ? CEIL + 10 + apex : GY - 10 - apex];
  }

  function crash(o) {
    S.phase = 'crash';
    S.phaseT = 0;
    S.shields--;
    S.stats.miss();
    S.crashes++;
    endFever();
    const pct = Math.floor(clamp((S.cx - CUBE_SX) / S.total, 0, 1) * 100);
    S.crashPct = pct; S.crashNew = saveBest(pct, 0) && pct > 0;
    Sound.sfx.crash();
    Sound.music.stop();
    Typer.lock(true);
    G.shake(6, 0.4);
    G.flash('#fff', 0.6, 4);
    const sx = CUBE_SX, sy = cubeY();
    for (let i = 0; i < 40; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(40, 220);
      G.P.add({ x: sx, y: sy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, g: 380, life: rand(0.5, 1.1), col: pick(PAL[S.sec % 4].slice(0, 3)), s: pick([1, 2, 3]), type: 'px', floor: GY, drag: 0.5 });
    }
    S.crashObs = o;
  }

  function respawn() {
    const o = S.crashObs;
    const beatsBack = Math.max(4, Math.ceil((0.9 + o.keys / (SPEEDS[S.speed].kpm / 60)) / BEAT));
    S.cx = o.x - beatsBack * BEAT * o.px;
    S.px = o.px;
    S.cy = 0; S.jump = null; S.rot = 0;
    S.mode = o.mode; S.baseY = restY(o.mode); S.baseT = restY(o.mode);
    S.shipY = GY - 62; S.shipT = GY - 62;
    S.phase = 'run';
    S.inv = 1.0;
    S.attempt++;
    S.attemptX = S.cx + 40;
    Sound.music.play(SONGS.runner, Math.min(2, S.sec));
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
    for (let i = 0; i < 4; i++) Play.after(i * 0.22, () => G.P.burst(rand(60, 340), rand(40, 120), { n: 30, cols: ['#fff', ...PAL[i % 4].slice(0, 3)], max: 200, g: 120, life: 1.2 }));
  }

  function results(clear) {
    const st = S.stats;
    const prog = clear ? 100 : Math.floor(clamp((S.bestX - CUBE_SX) / S.total, 0, 1) * 100);
    const acc = st.acc;
    const score = clear ? 40 + acc * 0.4 + Math.min(20, st.kpm / SPEEDS[S.speed].kpm * 20) - S.crashes * 4 : prog * 0.6;
    Play.end({
      head: clear ? 'LEVEL COMPLETE!' : 'GAME OVER',
      sub: `${LEVELS[S.level].name} · ${SPEEDS[S.speed].name} (${SPEEDS[S.speed].kpm}타)`,
      grade: clear ? gradeOf(score) : 'D',
      kpm: st.kpm, acc, keys: st.keys,
      score: st.score,
      extra: [['진행', prog, '%'], ['점수', fmt(st.score), ''], ['별 코인', `${S.coins}/${S.coinMax}`, ''], ['최고 콤보', st.maxCombo, ''], ['퍼펙트', S.perfects, '번']],
      tier: S.speed,
      ach: { clear, coins: S.coins, coinMax: S.coinMax, crashes: S.crashes, fevers: S.fevers, perfects: S.perfects, maxCombo: st.maxCombo, level: S.level, prog },
    });
  }

  function renderPanel() {
    const p = $('#type-panel');
    if (!S || S.phase === 'select') {
      p.innerHTML = `<div class="tp-guide"><b>낱말 러너</b> — 장애물 위 낱말을 치고 <kbd>Space</kbd>를 누르면 네모가 박자에 맞춰 저절로 뛰어넘어요.<br>
        <kbd>←</kbd><kbd>→</kbd> 속도 · <kbd>↑</kbd><kbd>↓</kbd> 무대 · <kbd>Enter</kbd> 시작 · <kbd>Esc</kbd> 나가기 · 마우스로 눌러도 돼요</div>`;
      return;
    }
    const o = curObs();
    const banked = S.obs.filter((x) => x.armed && !x.passed).length;
    const nexts = S.obs.filter((x) => !x.armed).slice(1, 4).map((x) => esc(x.w)).join(' · ');
    const kpm = Math.round(S.stats.live());
    p.innerHTML = `<div class="rn-panel">
      <div class="rn-side"><div class="rn-l">콤보</div><div class="rn-pct">${S.stats.combo}</div><div class="rn-l" id="rn-kpm">${kpm ? kpm + '타' : '&nbsp;'}</div></div>
      <div class="rn-word ${S.wrongT > 0 ? 'shake' : ''}">${o ? charsHTML(o.w, S.st, true) : '<span class="done">결승선까지 달려요!</span>'}</div>
      <div class="rn-side right"><div class="rn-l">다음 낱말</div><div class="rn-next">${nexts || '—'}</div>${banked > 1 ? `<div class="rn-bank">미리 쳐 둔 낱말 ${banked - 1}개</div>` : ''}</div>
    </div>
    <div class="tp-hint">낱말을 다 치고 <kbd>Space</kbd> · 틀린 글자는 <kbd>Backspace</kbd>로 고쳐요 · 미리 쳐 둘수록 안전해요 · <kbd>Esc</kbd> 멈춤</div>`;
  }

  /* ---------- 그리기 ---------- */
  function drawHole(c, x, y) {
    const t = S ? S.t : 0;
    G.disc(c, x, y, 22, 'rgba(255,90,40,.18)');
    for (let i = 0; i < 46; i++) {
      const a = t * 1.6 + (i / 46) * Math.PI * 2;
      const r = 17 + (i % 3) * 3;
      G.px(c, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.38, i % 4 === 0 ? '#ffffff' : i % 2 ? '#ffb04a' : '#ff4a8a', 1);
    }
    G.disc(c, x, y, 11, '#000000');
    G.ring(c, x, y, 12, '#ff8a3d');
    for (let i = 0; i < 22; i++) {
      const a = t * 1.6 + (i / 22) * Math.PI;
      const r = 17 + (i % 2) * 4;
      G.px(c, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.38, i % 2 ? '#ffe0a0' : '#ff6a3d', 1);
    }
  }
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
  function drawBg(c) {
    const lv = LEVELS[S.level];
    const camX = S.cam || 0;
    const pal = PAL[S.sec % 4];
    let im = G.img[lv.bg];
    if (im && (S.sec > 0 || lv.hole)) im = tinted(im, lv.hole && S.sec === 0 ? '#ff3d5a' : pal[0]);
    G.tileMirror(c, im, camX * 0.12, 0, G.H);
    if (lv.hole) drawHole(c, Math.round(300 - camX * 0.03), 52);
    c.fillStyle = 'rgba(6,4,20,.30)';
    c.fillRect(0, 0, G.W, GY);
    const b = Sound.music.beat();
    const pulse = S.phase === 'run' ? Math.max(0, 1 - b.phase * 4) : 0;
    if (pulse > 0) { c.save(); c.globalAlpha = pulse * 0.10; c.fillStyle = pal[1]; c.fillRect(0, 0, G.W, GY); c.restore(); }
    S.pulse = pulse;
  }
  function drawGround(c) {
    const pal = PAL[S.sec % 4];
    const camX = S.cam;
    const gh = G.H - GY;
    /* 바닥에 비친 도시 */
    if (!S.refl || S.refl.height !== gh) { S.refl = document.createElement('canvas'); S.refl.width = G.W; S.refl.height = gh; }
    const rc = S.refl.getContext('2d');
    rc.clearRect(0, 0, G.W, gh);
    rc.drawImage(c.canvas, 0, GY - gh, G.W, gh, 0, 0, G.W, gh);
    c.save();
    c.translate(0, GY * 2);
    c.scale(1, -1);
    c.globalAlpha = 0.22;
    c.drawImage(S.refl, 0, GY - gh);
    c.restore();
    c.save();
    c.globalAlpha = 0.78;
    c.fillStyle = pal[3];
    c.fillRect(0, GY, G.W, gh);
    c.restore();
    /* 바닥 타일 */
    const T = 32;
    const off = -(((camX % T) + T) % T);
    for (let x = off; x < G.W; x += T) {
      c.fillStyle = 'rgba(255,255,255,.06)';
      c.fillRect(Math.round(x), GY + 1, 1, gh);
      c.fillStyle = 'rgba(0,0,0,.35)';
      c.fillRect(Math.round(x) + T - 1, GY + 1, 1, gh);
    }
    c.fillStyle = 'rgba(0,0,0,.35)';
    c.fillRect(0, GY + T, G.W, 1);
    c.fillStyle = 'rgba(255,255,255,.05)';
    c.fillRect(0, GY + T + 1, G.W, 1);
    const glow = S.pulse || 0;
    c.fillStyle = pal[2]; c.fillRect(0, GY + 2, G.W, 1);
    c.fillStyle = pal[0]; c.fillRect(0, GY, G.W, 2);
    c.fillStyle = glow > 0.3 ? '#ffffff' : pal[1]; c.fillRect(0, GY, G.W, 1);
    /* 천장: 비행·거꾸로 구간에서 내려온다 */
    if (S.ceilH > 1) {
      const h = Math.round(S.ceilH);
      c.fillStyle = pal[3]; c.fillRect(0, 0, G.W, h);
      for (let x = off; x < G.W; x += T) { c.fillStyle = 'rgba(255,255,255,.06)'; c.fillRect(Math.round(x), 0, 1, h); }
      c.fillStyle = pal[0]; c.fillRect(0, h - 2, G.W, 2);
      c.fillStyle = glow > 0.3 ? '#ffffff' : pal[1]; c.fillRect(0, h - 1, G.W, 1);
    }
    for (const o of S.obs) {
      if (o.type !== 'pit') continue;
      const x = Math.round(o.x - camX);
      if (x > G.W || x + TYPES.pit.w < 0) continue;
      c.fillStyle = '#020108';
      c.fillRect(x, GY, TYPES.pit.w, gh);
      c.fillStyle = pal[0];
      c.fillRect(x - 1, GY, 1, gh);
      c.fillRect(x + TYPES.pit.w, GY, 1, gh);
      const a = S.t * 8;
      const cx = x + TYPES.pit.w / 2, cy = GY + 12;
      G.disc(c, cx, cy, 9, '#141020');
      for (let i = 0; i < 10; i++) {
        const an = a + (i / 10) * Math.PI * 2;
        G.line(c, cx + Math.cos(an) * 6, cy + Math.sin(an) * 6, cx + Math.cos(an + 0.3) * 11, cy + Math.sin(an + 0.3) * 11, pal[1]);
      }
      G.ring(c, cx, cy, 7, pal[0]);
    }
  }
  function labelPos(o, x) {
    if (o.mode === 'ship') return [x + 10, o.gapY];
    const up = o.type === 'tall' || o.type === 'saw' ? 56 : o.type === 'pit' ? 30 : 36;
    const ty = o.mode === 'grav' ? CEIL + up : GY - up;
    const tx = x + (o.type === 'pit' ? TYPES.pit.w / 2 : o.type === 'double' ? 16 : o.type === 'saw' ? 12 : 8);
    return [tx, ty];
  }
  function drawSaw(c, cx, cy, r, pal, t) {
    for (let i = 0; i < 12; i++) {
      const a = t + (i / 12) * Math.PI * 2;
      fillTri(c, cx + Math.cos(a - 0.2) * (r - 3), cy + Math.sin(a - 0.2) * (r - 3), cx + Math.cos(a) * (r + 3), cy + Math.sin(a) * (r + 3), cx + Math.cos(a + 0.25) * (r - 3), cy + Math.sin(a + 0.25) * (r - 3), i % 2 ? pal[1] : pal[0]);
    }
    G.disc(c, cx, cy, r - 2, '#05040f');
    G.disc(c, cx, cy, r - 4, pal[3]);
    G.ring(c, cx, cy, r - 6, pal[2]);
    for (let i = 0; i < 3; i++) { const a = -t * 1.3 + (i / 3) * Math.PI * 2; G.line(c, cx, cy, cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6), pal[0]); }
    G.disc(c, cx, cy, 2, pal[1]);
  }
  function drawGate(c, x, o, pal) {
    const gh = 22;
    const top = CEIL, a = o.gapY - gh, b = o.gapY + gh;
    const col = (y0, y1) => {
      if (y1 <= y0) return;
      c.fillStyle = '#05040f'; c.fillRect(x - 1, y0, 22, y1 - y0);
      c.fillStyle = pal[3]; c.fillRect(x, y0, 20, y1 - y0);
      c.fillStyle = pal[2]; for (let yy = y0 + 3; yy < y1 - 2; yy += 6) c.fillRect(x + 3, yy, 14, 2);
      c.fillStyle = pal[0]; c.fillRect(x, y0, 1, y1 - y0); c.fillRect(x + 19, y0, 1, y1 - y0);
    };
    col(top, a); col(b, GY);
    /* 문 가장자리 가시 */
    for (let k = 0; k < 3; k++) {
      fillTri(c, x + k * 7, a, x + k * 7 + 3, a + 5, x + k * 7 + 6, a, pal[1]);
      fillTri(c, x + k * 7, b, x + k * 7 + 3, b - 5, x + k * 7 + 6, b, pal[1]);
    }
    c.fillStyle = o.armed ? '#b8ffb0' : pal[0]; c.fillRect(x - 2, a - 1, 24, 1); c.fillRect(x - 2, b, 24, 1);
  }
  function drawObs(c) {
    const camX = S.cam;
    const cur = curObs();
    for (const o of S.obs) {
      const x = Math.round(o.x - camX);
      if (x > G.W + 60 || x < -60) continue;
      const pal = PAL[o.sec % 4];
      if (o.mode === 'grav') { c.save(); c.translate(0, GY + CEIL); c.scale(1, -1); }
      if (o.type === 'gate') drawGate(c, x, o, pal);
      else if (o.type === 'saw') drawSaw(c, x + 12, GY - 16, 13, pal, S.t * 7);
      else if (o.type === 'spike') spike(c, x, GY, 16, 16, pal);
      else if (o.type === 'double') { spike(c, x, GY, 16, 16, pal); spike(c, x + 16, GY, 16, 16, pal); }
      else if (o.type === 'tall') {
        c.fillStyle = '#05040f'; c.fillRect(x, GY - 22, 18, 22);
        c.fillStyle = pal[3]; c.fillRect(x + 1, GY - 21, 16, 21);
        c.fillStyle = pal[0]; c.fillRect(x, GY - 22, 18, 1); c.fillRect(x, GY - 22, 1, 22); c.fillRect(x + 17, GY - 22, 1, 22);
        c.fillStyle = pal[2]; for (let yy = GY - 18; yy < GY; yy += 5) c.fillRect(x + 3, yy, 12, 1);
        spike(c, x + 1, GY - 22, 16, 14, pal);
      }
      if (o.mode === 'grav') c.restore();
      if (o.coin && !o.got) {
        const [cx, cy] = coinPos(o);
        const xx = Math.round(cx - camX), yy = Math.round(cy + Math.sin(S.t * 4 + o.i) * 2);
        const lost = o.armed && !o.clean;
        const sq = Math.abs(Math.cos(S.t * 3 + o.i));
        const rw = Math.max(1, Math.round(7 * sq));
        G.ellipse(c, xx, yy, rw + 1, 8, '#05040f');
        G.ellipse(c, xx, yy, rw, 7, lost ? '#5a5870' : '#ffcf3d');
        if (rw > 3) { G.ellipse(c, xx, yy, rw - 2, 5, lost ? '#3a3850' : '#ffe98a'); G.text(c, '★', xx, yy, { align: 'c', valign: 'm', color: lost ? '#8a88a0' : '#a8700e', size: 10, font: 'Galmuri9' }); }
      }
      const isCur = o === cur;
      const [tx, ty] = labelPos(o, x);
      if (o.armed) {
        if (o.type !== 'gate') G.text(c, '✓' + o.w, tx, ty, { align: 'c', valign: 'm', color: '#b8ffb0', outline: '#04210a' });
      } else if (isCur) {
        const wob = S.wrongT > 0 ? Math.round(Math.sin(S.t * 60) * 2) : 0;
        const t = G.textCanvas(o.w, { color: '#fff7a8' });
        const bw = t.width + 6, bx = Math.round(tx - bw / 2) + wob, by = ty - 9;
        c.fillStyle = '#05040f'; c.fillRect(bx - 1, by - 1, bw + 2, 20);
        c.fillStyle = S.wrongT > 0 ? '#5a0a1e' : '#1e1440'; c.fillRect(bx, by, bw, 18);
        c.fillStyle = S.wrongT > 0 ? '#ff4a6a' : pal[0]; c.fillRect(bx, by, bw, 1); c.fillRect(bx, by + 17, bw, 1);
        c.fillStyle = '#05040f'; c.fillRect(tx + wob - 2, by + 19, 5, 1); c.fillRect(tx + wob - 1, by + 20, 3, 1);
        c.fillStyle = S.wrongT > 0 ? '#ff4a6a' : pal[0]; c.fillRect(tx + wob - 1, by + 19, 3, 1); c.fillRect(tx + wob, by + 20, 1, 1);
        G.text(c, o.w, tx + wob, ty, { align: 'c', valign: 'm', color: '#fff7a8', outline: '#05040f' });
      } else G.text(c, o.w, tx, ty, { align: 'c', valign: 'm', color: '#d8d8f0', outline: '#05040f', alpha: 0.8 });
    }
    for (const p of S.portals) {
      const x = Math.round(p.x - camX);
      if (x < -30 || x > G.W + 30) continue;
      const M = RMODE[p.mode];
      const py = Math.round((GY + CEIL) / 2), ph = Math.round((GY - CEIL) / 2) - 4;
      for (let i = 0; i < 3; i++) G.ellipse(c, x, py, 10 - i * 2, ph - i * 6, i === 0 ? '#05040f' : i === 1 ? M.col : '#ffffff');
      G.ellipse(c, x, py, 4, ph - 16, M.dark);
      for (let k = 0; k < 3; k++) { const ax = x - 26 + k * 7 + ((S.t * 40) % 7); fillTri(c, ax, py - 6, ax + 5, py, ax, py + 6, M.col); }
      G.text(c, M.name, x, CEIL - 6 > 20 ? py - ph - 8 : 24, { align: 'c', valign: 'm', color: M.col, outline: '#05040f', bold: true });
    }
    /* 도전 횟수 글씨 (세계에 붙어 함께 흐른다) */
    if (S.attemptX != null) {
      const ax = Math.round(S.attemptX - camX);
      if (ax > -120 && ax < G.W + 20) G.text(c, `도전 ${S.attempt}회째`, ax, 74, { color: '#ffffff', outline: '#05040f', size: 12, alpha: 0.9 });
    }
    const fx = Math.round(S.finish - camX);
    if (fx < G.W + 20) {
      for (let y = 0; y < GY; y += 8) { c.fillStyle = (Math.floor(y / 8) + Math.floor(S.t * 8)) % 2 ? '#ffffff' : '#ffcf3d'; c.fillRect(fx, y, 6, 8); }
      G.text(c, 'GOAL', fx + 3, 20, { align: 'c', valign: 'm', color: '#ffcf3d', bold: true });
    }
    /* 화면 밖에서 다가오는 낱말 */
    if (cur && S.phase === 'run') {
      const x = Math.round(cur.x - camX);
      if (x > G.W - 10) {
        const secs = Math.max(0, (cur.x - 8 - S.cx) / S.px);
        const bx = G.W - 6;
        const t = G.textCanvas(cur.w, { color: '#fff7a8' });
        const w = t.width + 44;
        c.fillStyle = '#05040f'; c.fillRect(bx - w - 1, GY - 47, w + 2, 22);
        c.fillStyle = '#1e1440'; c.fillRect(bx - w, GY - 46, w, 20);
        c.fillStyle = PAL[cur.sec % 4][0]; c.fillRect(bx - w, GY - 46, w, 1);
        fillTri(c, bx - 9, GY - 42, bx - 3, GY - 36, bx - 9, GY - 30, PAL[cur.sec % 4][1]);
        G.text(c, cur.w, bx - w + 4, GY - 37, { valign: 'm', color: '#fff7a8' });
        G.num(c, secs.toFixed(1), bx - 11, GY - 37, { align: 'r', valign: 'm', color: '#9aa0d0', font: 'Galmuri9', size: 10 });
      }
    }
  }
  function drawShip(c, pal) {
    /* 배: 네모가 탄 작은 비행선 */
    c.fillStyle = '#05040f'; c.fillRect(-15, 1, 30, 9); c.fillRect(-12, 10, 22, 2);
    c.fillStyle = pal[2]; c.fillRect(-14, 2, 28, 7);
    c.fillStyle = pal[0]; c.fillRect(-14, 2, 28, 2); c.fillRect(10, 4, 5, 3);
    c.fillStyle = pal[1]; c.fillRect(-12, 3, 8, 1);
    c.fillStyle = '#05040f'; c.fillRect(-18, 3, 4, 5);
    c.fillStyle = Math.floor(S.t * 30) % 2 ? '#ffe14a' : '#ff8a1f'; c.fillRect(-20, 4, 3, 3);
  }
  function drawCube(c) {
    if (S.phase === 'crash') return;
    const pi = S.sec % 4;
    const pal = PAL[pi];
    const spr = cubeSprite(pi);
    const sx = CUBE_SX;
    const hop = S.hop > 0 ? -Math.round(Math.sin((S.hop / 0.12) * Math.PI) * 2) : 0;
    const ship = S.mode === 'ship';
    const sy = Math.round(cubeY() + (S.jump || ship ? 0 : (S.mode === 'grav' ? -hop : hop)));
    const onFloor = !S.jump && !ship && Math.abs(S.baseY - S.baseT) < 1;
    const fy = S.mode === 'grav' ? CEIL + 1 : GY - 1;
    if (onFloor && S.phase === 'run' && Math.random() < 0.6) G.P.add({ x: sx - 9, y: fy, vx: -S.px * 0.6 + rand(-10, 10), vy: (S.mode === 'grav' ? 1 : -1) * rand(5, 30), g: S.mode === 'grav' ? -80 : 80, life: 0.3, col: pal[1], s: 1 });
    if ((S.jump || ship) && Math.random() < 0.9) G.P.add({ x: sx - (ship ? 18 : 6) + rand(-2, 2), y: sy + rand(-3, 3) + (ship ? 5 : 0), vx: -S.px * 0.4, vy: 0, life: 0.35, col: ship ? (Math.random() < 0.5 ? '#ffe14a' : pal[0]) : pal[0], s: 2 });
    if (S.fever && S.phase === 'run') {
      const RB = ['#ff4a6a', '#ffcf3d', '#7dff3d', '#29e7ff', '#ff3df0'];
      for (let i = 0; i < 2; i++) G.P.add({ x: sx - 8, y: sy + rand(-6, 6), vx: -S.px * 0.9, vy: rand(-8, 8), life: 0.5, col: RB[Math.floor(S.t * 20 + i) % 5], s: 3 });
    }
    if (S.inv > 0 && Math.floor(S.t * 20) % 2) return;
    c.save();
    c.translate(sx, sy);
    if (ship) {
      const tilt = clamp(S.shipVy / 260, -0.5, 0.5);
      c.rotate(Math.round(tilt / (Math.PI / 16)) * (Math.PI / 16));
      drawShip(c, pal);
      c.drawImage(spr, 0, 0, 20, 20, -6, -9, 12, 12);
    } else {
      if (S.mode === 'grav') c.scale(1, -1);
      c.rotate(Math.round(S.rot / (Math.PI / 16)) * (Math.PI / 16));
      c.drawImage(spr, -10, -10);
    }
    c.restore();
    if (S.fever) G.ring(c, sx, sy, 14 + Math.round(Math.sin(S.t * 20) * 1), ['#ff4a6a', '#ffcf3d', '#7dff3d', '#29e7ff'][Math.floor(S.t * 12) % 4]);
  }
  function drawHud(c) {
    const pal = PAL[S.sec % 4];
    const prog = clamp((S.cx - CUBE_SX) / S.total, 0, 1);
    const bw = 160, bx = Math.round((G.W - bw) / 2);
    G.bar(c, bx, 7, bw, 5, prog, [pal[1], pal[0], pal[2]], { bg: '#100a20' });
    if (S.bestX > CUBE_SX) { const bp = clamp((S.bestX - CUBE_SX) / S.total, 0, 1); c.fillStyle = '#fff'; c.fillRect(Math.round(bx + bw * bp), 5, 1, 9); }
    G.num(c, `${Math.floor(prog * 100)}%`, bx + bw + 6, 10, { valign: 'm', color: '#fff' });
    for (let i = 0; i < 3; i++) shieldIcon(c, 8 + i * 14, 5, i < S.shields, pal);
    G.num(c, fmt(S.stats.score), G.W - 8, 10, { align: 'r', valign: 'm', color: '#fff7a8' });
    if (S.stats.combo >= 3) G.text(c, `${S.stats.combo} COMBO${S.fever ? ' ×2' : ''}`, G.W - 8, 24, { align: 'r', valign: 'm', color: S.fever ? ['#ff4a6a', '#ffcf3d', '#7dff3d', '#29e7ff'][Math.floor(S.t * 10) % 4] : pal[1] });
    for (let i = 0; i < S.coinMax; i++) G.text(c, '★', 52 + i * 10, 10, { valign: 'm', color: (S.coinBits >> i) & 1 ? '#ffe14a' : '#3a3858', size: 10, font: 'Galmuri9' });
    if (!S.fever && S.clean >= 3) G.bar(c, bx, 15, bw, 2, S.clean / 8, ['#fff', '#ff3df0', '#9a108c'], { bg: 'rgba(0,0,0,0)', frame: 'rgba(0,0,0,0)' });
  }

  function drawSelect(c) {
    G.tileMirror(c, G.img[LEVELS[S.level].bg], S.t * 18, 0, G.H);
    c.fillStyle = 'rgba(4,3,14,.55)'; c.fillRect(0, 0, G.W, G.H);
    G.big(c, '낱말 러너', 200, 30, { size: 24, color: 'blue' });
    G.text(c, '큐브 · 비행 · 거꾸로! 틀리지 않고 치면 별 코인과 피버', 200, 54, { align: 'c', valign: 'm', color: '#c4fbff' });
    G.text(c, '무대', 18, 78, { valign: 'm', color: '#9aa0d0' });
    LEVELS.forEach((lv, i) => {
      const x = 18 + i * 124, y = 88, w = 116, on = i === S.level;
      c.fillStyle = on ? '#29e7ff' : '#2a2850'; c.fillRect(x - 1, y - 1, w + 2, 30);
      c.fillStyle = '#0a0820'; c.fillRect(x, y, w, 28);
      const im = G.img[lv.bg]; if (im) c.drawImage(im, 0, 64, 448, 86, x + 1, y + 1, w - 2, 22);
      G.text(c, lv.name, x + w / 2, y + 22, { align: 'c', valign: 'm', color: on ? '#fff7a8' : '#c8c8e8' });
      const bk = LS.get(`rn_${Store.user ? Store.user.pid : 'x'}_${i}_${S.speed}`, null);
      if (bk) {
        c.fillStyle = 'rgba(5,4,15,.75)'; c.fillRect(x + 1, y + 1, w - 2, 11);
        G.text(c, `${bk.pct >= 100 ? 'CLEAR' : bk.pct + '%'}`, x + 4, y + 6, { valign: 'm', color: bk.pct >= 100 ? '#7dff3d' : '#fff', size: 10, font: 'Galmuri9' });
        for (let k = 0; k < 3; k++) G.text(c, '★', x + w - 30 + k * 9, y + 6, { valign: 'm', color: (bk.coins >> k) & 1 ? '#ffe14a' : '#4a4868', size: 10, font: 'Galmuri9' });
      }
      S.hit.push({ x, y, w, h: 28, f: () => { S.level = i; Sound.sfx.move(); } });
    });
    G.text(c, '속도 (목표 타수) · 처음이면 입문부터', 18, 132, { valign: 'm', color: '#9aa0d0' });
    SPEEDS.forEach((sp, i) => {
      const x = 18 + i * 74, y = 142, w = 68, on = i === S.speed, pal = PAL[spPal(i)];
      c.fillStyle = on ? pal[0] : '#2a2850'; c.fillRect(x - 1, y - 1, w + 2, 30);
      c.fillStyle = on ? pal[3] : '#0a0820'; c.fillRect(x, y, w, 28);
      c.drawImage(cubeSprite(spPal(i)), x + 4, y + 4);
      G.text(c, sp.name, x + 46, y + 9, { align: 'c', valign: 'm', color: on ? '#fff' : '#c8c8e8' });
      G.text(c, `${sp.kpm}타`, x + 46, y + 20, { align: 'c', valign: 'm', color: on ? pal[1] : '#8888b0' });
      S.hit.push({ x, y, w, h: 28, f: () => { S.speed = i; Sound.sfx.move(); } });
    });
    const blink = Math.floor(S.t * 2.5) % 2;
    if (blink) G.text(c, 'Enter 키로 출발!', 200, 196, { align: 'c', valign: 'm', color: '#fff7a8', bold: true });
    S.hit.push({ x: 140, y: 186, w: 120, h: 20, f: () => startRun() });
    if (S.best != null) G.text(c, `내 최고 ${S.best}타`, 200, 212, { align: 'c', valign: 'm', color: '#9aa0d0' });
  }

  function startRun() {
    Sound.ensure();
    if (S.opts) S.opts.last = { speed: S.speed, level: S.level };
    Settings.set('rspeed', S.speed);
    build();
    S.phase = 'ready';
    S.phaseT = 0;
    S.cx = CUBE_SX; S.cy = 0; S.rot = 0; S.jump = null; S.px = SPEEDS[S.speed].px;
    S.shields = 3; S.crashes = 0; S.perfects = 0; S.sec = 0; S.bestX = CUBE_SX; S.inv = 0;
    S.mode = modeOf(0); S.baseY = S.baseT = restY(S.mode); S.shipY = S.shipT = GY - 10; S.shipVy = 0;
    S.ceilH = S.mode === 'cube' ? 0 : CEIL;
    S.coins = 0; S.coinBits = 0; S.clean = 0; S.fever = false; S.fevers = 0; S.crashNew = false;
    S.attempt = 1; S.attemptX = CUBE_SX + 70;
    S.stats = new Stats();
    S.cam = S.cx - CUBE_SX;
    Sound.music.play(SONGS.runner, 0);
    Sound.sfx.select();
    renderPanel();
    setWord();
    Typer.lock(true);
    Typer.focus();
    G.fit();
  }

  /* 로비 카드 미리보기 */
  function preview(c, t, w, h) {
    const gy = h - 26, px = 60;
    const off = t * px;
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
    c.fillStyle = 'rgba(6,4,20,.3)'; c.fillRect(0, 0, w, gy);
    c.fillStyle = pal[3]; c.fillRect(0, gy, w, h - gy);
    for (let x = -(off % 32); x < w; x += 32) { c.fillStyle = 'rgba(255,255,255,.06)'; c.fillRect(Math.round(x), gy + 1, 1, h - gy); }
    c.fillStyle = pal[2]; c.fillRect(0, gy + 2, w, 1);
    c.fillStyle = pal[0]; c.fillRect(0, gy, w, 2); c.fillStyle = pal[1]; c.fillRect(0, gy, w, 1);
    const gap = 110, cubeX = 40;
    let jy = 0, rot = 0;
    const words = ['바람', '노을', '무지개', '반딧불'];
    for (let k = Math.floor((off - 60) / gap); k <= Math.floor((off + w) / gap) + 1; k++) {
      const ox = Math.round(k * gap + 120 - off);
      if (ox < -40 || ox > w + 10) continue;
      const dbl = ((k % 3) + 3) % 3 === 1;
      spike(c, ox, gy, 16, 16, pal);
      if (dbl) spike(c, ox + 16, gy, 16, 16, pal);
      const cx = ox + (dbl ? 16 : 8);
      const d = cubeX - cx;
      const passed = d > -46;
      G.text(c, (passed ? '✓' : '') + words[((k % 4) + 4) % 4], cx, gy - 34, { align: 'c', valign: 'm', color: passed ? '#b8ffb0' : '#fff7a8', outline: '#05040f' });
      const span = dbl ? 50 : 40;
      if (d > -span && d < span) { const tt = (d + span) / (span * 2); jy = -(dbl ? 42 : 36) * 4 * tt * (1 - tt); rot = tt * Math.PI * 2; }
    }
    if (Math.abs(jy) < 1) for (let i = 0; i < 3; i++) { c.fillStyle = pal[1]; c.fillRect(cubeX - 13 - i * 4 - Math.round((t * 40) % 4), gy - 2 - (i % 2), 2, 1); }
    else for (let i = 1; i < 5; i++) { c.fillStyle = pal[0]; c.fillRect(cubeX - 10 - i * 5, gy - 10 + Math.round(jy * (1 - i * 0.12)), 2, 2); }
    c.save();
    c.translate(cubeX, gy - 10 + Math.round(jy));
    c.rotate(Math.round(rot / (Math.PI / 8)) * (Math.PI / 8));
    c.drawImage(cubeSprite(pi), -10, -10);
    c.restore();
  }

  return {
    id: 'runner',
    preview,
    autoPause: true,
    init(o) {
      S = { phase: 'select', t: 0, speed: clamp(Settings.get('rspeed') ?? 1, 0, SPEEDS.length - 1), level: 0, hit: [], st: null, wrongT: 0, hop: 0, obs: [], portals: [], decor: [], cam: 0, sec: 0, best: null };
      Store.myBest('runner').then((b) => { if (S) S.best = b; });
      Sound.music.play(SONGS.lobby, 0);
      renderPanel();
      S.opts = o;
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
    update(dt) {
      S.t += dt;
      if (S.wrongT > 0) { S.wrongT -= dt; if (S.wrongT <= 0) renderPanel(); }
      if (S.hop > 0) S.hop -= dt;
      if (S.inv > 0) S.inv -= dt;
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
        S.cx += S.px * dt * Math.max(0, 1 - S.phaseT);
        S.cam = S.cx - CUBE_SX;
        if (S.phaseT > 2.6 && !S.done) { S.done = true; results(true); }
        return;
      }
      if (S.phase !== 'run') return;
      S.cx += S.px * dt;
      S.cam = S.cx - CUBE_SX;
      if (S.cx > S.bestX) S.bestX = S.cx;
      for (const p of S.portals) {
        if (!p.done && S.cx >= p.x) {
          p.done = true; S.sec = p.sec;
          if (p.mode !== S.mode) {
            const y = cubeY();
            S.jump = null; S.cy = 0; S.rot = 0;
            S.mode = p.mode;
            if (p.mode === 'ship') { S.shipY = y; S.shipT = GY - 62; S.shipVy = 0; }
            else { S.baseY = y; S.baseT = restY(p.mode); }
            G.P.num(200, 90, `${RMODE[p.mode].name} 모드!`, { big: true, size: 12, color: p.mode === 'ship' ? 'pink' : p.mode === 'grav' ? 'gold' : 'green', vy: -8, g: 0, life: 1.1, pop: true });
          }
          const o = S.obs.find((x) => x.sec === p.sec); if (o) S.px = o.px;
          Sound.music.intensity = Math.min(2, p.sec);
          Sound.sfx.whoosh(); G.flash(PAL[p.sec % 4][1], 0.35, 5);
          G.P.num(200, 70, ['', '속도 UP!', '더 빠르게!', '최고 속도!'][Math.min(3, p.sec)], { size: 10, color: '#fff7a8', vy: -10, g: 0, life: 1.0 });
        }
      }
      S.ceilH = lerp(S.ceilH, S.mode === 'cube' ? 0 : CEIL, Math.min(1, dt * 5));
      if (Math.abs(S.baseY - S.baseT) > 0.5) { S.baseY = lerp(S.baseY, S.baseT, Math.min(1, dt * 9)); S.rot += dt * 12; } else { S.baseY = S.baseT; if (!S.jump) S.rot = 0; }
      if (S.mode === 'ship') {
        const g = nextUnpassed();
        if (g && g.type === 'gate' && g.armed) S.shipT = g.gapY;
        const k = g && g.armed && g.x - S.cx < 30 ? 16 : 7;
        const ny = lerp(S.shipY, S.shipT, Math.min(1, dt * k));
        S.shipVy = (ny - S.shipY) / Math.max(dt, 1e-3);
        S.shipY = ny;
      }
      if (S.jump) {
        const j = S.jump;
        const t = clamp((S.cx - j.x0) / (j.x1 - j.x0), 0, 1);
        S.cy = (S.mode === 'grav' ? 1 : -1) * j.h * 4 * t * (1 - t);
        S.rot = t * Math.PI * 2;
        if (t >= 1) { S.jump = null; S.cy = 0; S.rot = 0; Sound.sfx.land(); G.P.burst(CUBE_SX, S.mode === 'grav' ? CEIL + 1 : GY - 1, { n: 6, cols: PAL[S.sec % 4].slice(0, 2), max: 60, dir: S.mode === 'grav' ? Math.PI / 2 : -Math.PI / 2, spread: 1.2 }); }
      }
      const o = nextUnpassed();
      if (o) {
        if (o.type !== 'gate' && o.armed && !S.jump && S.cx >= o.takeoff) { S.jump = { x0: o.takeoff, x1: o.land, h: o.jh }; Sound.sfx.jump(); }
        const front = o.x - 8;
        if (!o.armed && S.cx >= front && !S.jump && S.inv <= 0) { crash(o); return; }
        if (o.coin && !o.got && o.armed && o.clean && S.cx >= o.x + TYPES[o.type].w / 2) collectCoin(o);
        if (S.cx > o.x + TYPES[o.type].w + 6) o.passed = true;
      }
      if (S.cx >= S.finish) finish();
      if (Math.floor(S.t * 4) !== S.lastPanel) {
        S.lastPanel = Math.floor(S.t * 4);
        const k = $('#rn-kpm'), v = Math.round(S.stats.live());
        if (k) k.innerHTML = v ? v + '타' : '&nbsp;';
      }
    },
    render(c) {
      S.hit = [];
      if (S.phase === 'select') { drawSelect(c); return; }
      drawBg(c);
      drawGround(c);
      drawObs(c);
      drawCube(c);
      G.P.draw(c);
      drawHud(c);
      if (S.phase === 'ready') {
        const k = Math.floor(S.phaseT / BEAT);
        const f = (S.phaseT / BEAT) % 1;
        const txt = ['3', '2', '1', 'GO!'][Math.min(3, k)];
        G.big(c, txt, 200, 90, { size: 36, color: k === 3 ? 'green' : 'blue', scale: 1 + (1 - f) * 0.3 });
        if (k < 1) G.text(c, '첫 낱말을 미리 보세요', 200, 124, { align: 'c', valign: 'm', color: '#fff' });
      }
      if (S.phase === 'crash') {
        G.big(c, S.shields > 0 ? '쿵!' : 'GAME OVER', 200, 84, { size: 24, color: 'red' });
        if (S.shields > 0) G.text(c, `방패 ${S.shields}개 남음 · 조금 뒤에서 다시!`, 200, 112, { align: 'c', valign: 'm', color: '#fff' });
        G.big(c, `${S.crashPct}%`, 200, 140, { size: 24, color: S.crashNew ? 'gold' : 'white' });
        if (S.crashNew) G.text(c, '새 최고 진행!', 200, 162, { align: 'c', valign: 'm', color: '#ffe14a', bold: true });
      }
      if (S.phase === 'finish') G.big(c, 'LEVEL COMPLETE!', 200, 84, { size: 24, color: 'gold' });
    },
    destroy() { G.cv.onclick = null; S = null; },
  };
})();

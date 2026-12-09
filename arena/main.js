// @ts-check
// 타다닥! 낱말 격투 — 달밤의 궁궐 마당.
// 무대 그림은 pixelcore 엔진으로 빛까지 계산해 미리 구운 한 장(stage.png),
// 두 파이터는 pixelcore 인체 키트(createBiped)를 CPU에서 매 프레임 자세대로 그려 2D 캔버스에 찍는다.
// → 어떤 컴퓨터(웨일북·내장 그래픽)에서도 60fps. 섬광·불꽃·비·반사·흔들림은 실행 중에 계산.
// mountArena(canvas) → { attack, superArt, parry, enemyCombo, ko, lose, spawn, win, reset, pause, pos, hooks }
import { createBiped } from './engine/anim/body.js';
import { rampFrom } from './engine/gfx/palette.js';
import { setFrame } from './engine/core/scale.js';
import { MOVES, REACT, GUARD, sample, mix, blank, copy, pickMove } from './moves.js?v=9';

const W = 384, H = 216;
setFrame(W, H);
const FLOOR = 198;                    // 발이 닿는 줄 (px)
const FH = 92;                        // 파이터 키 (px)
const KEY = /** @type {[number, number]} */ ([-0.45, -0.85]);   // 몸의 명암 방향(달빛, 왼쪽 위)
const LANTERNS = [{ x: 38, y: 72 }, { x: 346, y: 72 }];
const STAGE_URL = new URL('./stage.png', import.meta.url).href;

// ---- 램프 (어두움 → 밝음) ----
const SKIN = rampFrom([0x2a160e, 0x6a3c28, 0xa8704e, 0xd8a47e, 0xf4d6b6], 6);
const HAIR = rampFrom([0x08070a, 0x1c1618, 0x332628, 0x4c3a36], 4);
const OUT = 0x07060a;
const GI = rampFrom([0x3a3e4c, 0x7c8494, 0xb8c0cc, 0xe6eaf0, 0xffffff], 6);
const RED = rampFrom([0x3a0a0c, 0x8a1a1c, 0xd8342c, 0xff7a5a], 5);
const FOES = [
  { name: 'blue', top: rampFrom([0x0c1430, 0x1c3474, 0x3060c0, 0x6c9cf0, 0xb4d0ff], 6), legs: rampFrom([0x0a0c14, 0x1a2034, 0x30384e], 5), build: 1.1 },
  { name: 'ninja', top: rampFrom([0x08080c, 0x16161e, 0x2a2a36, 0x46465a, 0x6a6a84], 6), legs: rampFrom([0x060608, 0x121218, 0x22222c], 5), build: 0.95, band: rampFrom([0x2a2000, 0x8a6a00, 0xe0b400, 0xfff070], 5) },
  { name: 'ssireum', top: SKIN, legs: rampFrom([0x24140c, 0x5a2a18, 0x8a4424], 5), build: 1.3, sleeve: 'short', band: rampFrom([0x0c2a10, 0x1a6a24, 0x2ca83c, 0x7ee08c], 5) },
  { name: 'steel', top: rampFrom([0x1c2024, 0x3c444c, 0x68747e, 0x9eaab4, 0xd8e2ea], 6), legs: rampFrom([0x101214, 0x262a30, 0x40464e], 5), build: 1.15 },
  { name: 'gold', top: rampFrom([0x3a2404, 0x8a5c0c, 0xd8a01c, 0xffd858, 0xfff4b0], 6), legs: rampFrom([0x1a0c04, 0x4a2008, 0x7a3a0c], 5), build: 1.1, band: RED },
];

// ---- 파이터 -------------------------------------------------------------------------------------------------------
const BLEND = 0.07;          // 동작이 바뀔 때 이어 붙이는 시간(초): 튀지 않게
const GRAV = 900;            // 공중 중력 px/s²
const LEFT = 30, RIGHT = W - 30;

function makeFighter(o) {
  const band = o.band;
  const R = createBiped({ H: FH, head: 0.23, build: o.build ?? 1, skin: SKIN, top: o.top, legs: o.legs, hair: HAIR, outline: OUT,
    belt: true, folds: 3, hem: 0.4, brow: HAIR[0], face: true, smooth: true, shadow: false, light: KEY, sleeve: o.sleeve,
    ...(band ? {
      parts: { band: { ramp: band, layer: 'head' } },
      add(fig, J, layer) {
        if (layer !== 'head') return;
        const v = J.headV + J.headR * 0.35, r = J.headR, sw = Math.sin(fighterClock * 14) * 1.6;
        fig.capsule(J.headU - r * 0.95, v, J.headU + r * 0.9, v, 1.4, 1.4, fig.part.band);
        fig.capsule(J.headU - r * 0.95, v, J.headU - r * 2, v - 2 + sw, 1.1, 0.8, fig.part.band);
      } } : {}) });
  return {
    R, name: o.name, x: o.x, home: o.x, dir: o.dir, y: 0, vy: 0, vx: 0,
    state: 'idle', clip: null, t: 0, hitDone: false, queue: [], from: blank(), pose: copy(GUARD, blank()), blendT: 1,
    downT: 0, ko: false, combo: 0, walk: 0, enter: 0,
  };
}
let fighterClock = 0;

/** 동작 하나 시작 (지금 자세에서 부드럽게 이어진다) */
function play(f, clip, state) {
  copy(f.pose, f.from); f.blendT = 0;
  f.clip = clip; f.t = 0; f.hitDone = false; f.state = state;
}

function stepFighter(f, dt, foe, world) {
  fighterClock += dt / 2;
  if (f.superOffWhenIdle && f.queue && f.queue.length === 0 && f.state === 'idle') { f.superOn = false; f.superOffWhenIdle = false; }
  const gap = Math.abs(foe.x - f.x);
  // ── 공중(띄워졌을 때) ──
  if (f.state === 'air' || f.y > 0 || f.vy > 0) {
    f.vy -= GRAV * dt; f.y = Math.max(0, f.y + f.vy * dt);
    if (f.state === 'air') mix(f.pose, REACT.air, Math.min(1, dt * 14), f.pose);
    if (f.y <= 0 && f.vy < 0) {
      f.y = 0; f.vy = 0;
      if (f.state === 'air') { f.state = 'down'; f.downT = 0; world.land(f); }
    }
  }
  // ── 쓰러짐 → 일어나기 ──
  if (f.state === 'down') {
    f.downT += dt;
    mix(f.pose, REACT.down, Math.min(1, dt * 16), f.pose);
    if (!f.ko && f.downT > 0.75) { play(f, { dur: 0.42, keys: [[0, REACT.down], [0.2, { ...GUARD, cr: 0.3, bow: 0.4 }, 'out'], [0.42, GUARD, 'io']] }, 'getup'); }
  }
  // ── 키프레임 동작 ──
  if (f.clip && (f.state === 'attack' || f.state === 'react' || f.state === 'getup' || f.state === 'win')) {
    f.t += dt;
    const target = sample(f.clip, f.t, blank());
    f.blendT = Math.min(1, f.blendT + dt / BLEND);
    mix(f.from, target, f.blendT, f.pose);
    // 앞으로 파고들기 (상대와 최소 간격 유지)
    if (f.state === 'attack' && f.clip.go && f.t < f.clip.dur * 0.5) {
      const step = (f.clip.go * FH / (f.clip.dur * 0.5)) * dt;
      if (gap - step > FH * 0.36) f.x += f.dir * step;
    }
    // 타격 순간
    const h = f.clip.hit;
    if (h && !f.hitDone && f.t >= h.t) { f.hitDone = true; world.hit(f, foe, h, f.clip); }
    if (!f.clip.loop && f.t >= f.clip.dur) {
      if (f.queue.length) startNext(f, foe);
      else { f.state = 'idle'; f.clip = null; }
    }
  }
  // ── 서 있기: 숨 쉬듯 출렁, 상대와 알맞은 간격으로 걷기 ──
  if (f.state === 'idle') {
    if (f.queue.length) startNext(f, foe);
    else {
      const ideal = FH * 0.8, d = gap - ideal;   // 공격 사거리 가까이 붙어 있어야 입력 즉시 때린다
      let mv = 0;
      if (f.enter <= 0 && Math.abs(d) > 3) mv = Math.sign(d) * 38;
      if (f.enter > 0) { f.x += f.dir * 70 * dt; if (Math.abs(f.x - f.home) < 4 || (f.dir < 0 ? f.x < f.home : f.x > f.home)) f.enter = 0; }
      else if (mv) f.x += f.dir * mv * dt;
      f.walk += (Math.abs(mv) > 0 || f.enter > 0 ? dt * 6 : 0);
      const bob = Math.sin(fighterClock * 9 + f.home) * 0.018;
      const tgt = { ...GUARD, cr: GUARD.cr + 0.02 + bob, h: [GUARD.h[0], GUARD.h[1] + bob * 0.6, GUARD.h[2], GUARD.h[3] + bob * 0.6] };
      if (f.walk && (Math.abs(mv) > 0 || f.enter > 0)) { const w = Math.sin(f.walk); tgt.f = [0.15 + w * 0.08, Math.max(0, w) * 0.05, -0.17 - w * 0.06, Math.max(0, -w) * 0.05]; }
      mix(f.pose, tgt, Math.min(1, dt * 12), f.pose);
    }
  }
  // 밀려남
  if (f.vx) { f.x += f.vx * dt; f.vx *= Math.pow(0.0008, dt); if (Math.abs(f.vx) < 2) f.vx = 0; }
  f.x = Math.max(LEFT, Math.min(RIGHT, f.x));
}

function startNext(f, foe) {
  const name = f.queue.shift();
  const clip = MOVES[name];
  // 너무 멀면 먼저 대시
  if (name !== 'dash' && name !== 'parry' && Math.abs(foe.x - f.x) > FH * (0.75 + (clip.go || 0))) { f.queue.unshift(name); play(f, MOVES.dash, 'attack'); return; }
  play(f, clip, 'attack');
}


// ---- 그리기: 인체 키트가 내놓는 사각형들을 캔버스에 ----
const hex = new Map();
const css = (c) => { let v = hex.get(c); if (!v) { v = '#' + (c >>> 0).toString(16).padStart(6, '0').slice(-6); hex.set(c, v); } return v; };
function figureCanvas() { const c = document.createElement('canvas'); c.width = 200; c.height = 200; return c; }
/** 파이터 한 명을 자기 캔버스(200×200, 발끝 (100,190))에 그린다 */
function paintFighter(f) {
  const p = f.R.pose, q = f.pose;
  p.legs = f.state === 'down' ? 'sit' : 'free';
  p.turn = f.dir;
  for (let i = 0; i < 4; i++) { p.hands[i] = q.h[i] * FH; p.feet[i] = f.state === 'down' ? NaN : q.f[i] * FH; }
  if (f.state !== 'down') { p.feet[1] = Math.max(0, p.feet[1]); p.feet[3] = Math.max(0, p.feet[3]); }
  p.bow = q.bow; p.lean = q.lean; p.nod = q.nod; p.crouch = q.cr * FH; p.air = q.air * FH;
  p.blink = f.state === 'react' || f.state === 'air' || f.state === 'down' ? 1 : 0;
  f.R.build();
  const g = f.cv.getContext('2d');
  g.clearRect(0, 0, 200, 200);
  const white = f.flashT > 0;
  const batch = { style() {}, rect(x, y, w, h, c) { g.fillStyle = white ? '#ffffff' : css(c); g.fillRect(x, y, w, h); } };
  f.R.draw({ batch, fx: null, time: 0 }, 100, 190);
  // 초롱불 쪽 테두리가 따뜻하게 (몸에만)
  g.globalCompositeOperation = 'source-atop';
  const side = f.x < W / 2 ? -1 : 1;
  const grad = g.createLinearGradient(100 + side * 40, 0, 100, 0);
  grad.addColorStop(0, 'rgba(255,140,60,0.32)'); grad.addColorStop(1, 'rgba(255,140,60,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 200, 200);
  g.globalCompositeOperation = 'source-over';
}

export async function mountArena(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = W; canvas.height = H;
  ctx.imageSmoothingEnabled = false;
  const bg = new Image(); bg.src = STAGE_URL;
  await bg.decode().catch(() => {});
  let me, foe, foeIdx = 0, freeze = 0, slow = 0, dim = 0, heat = 0, time = 0, raf = 0, last = 0, acc = 0, running = false;
  const hooks = { onHit: null, onLand: null };
  const parts = [], flashes = [], ghosts = [];
  const rain = Array.from({ length: 90 }, (_, i) => ({ x: (i * 97) % W, y: (i * 53) % H, v: 300 + (i % 7) * 25 }));
  const reset = () => {
    me = makeFighter({ x: 140, dir: 1, top: GI, legs: GI, name: 'me', band: RED });
    foe = makeFighter({ x: 244, dir: -1, ...FOES[foeIdx % FOES.length] });
    me.cv = figureCanvas(); foe.cv = figureCanvas();
    parts.length = 0; flashes.length = 0; ghosts.length = 0; slow = 0; dim = 0;
  };
  const flash = (x, y, color, i, r, life) => flashes.push({ x, y, color, i, r, life, max: life });
  const burst = (x, y, n, dir, kind) => {
    for (let k = 0; k < n; k++) {
      const a = (kind === 'dust' ? -Math.PI / 2 : (dir > 0 ? 0 : Math.PI)) + (Math.random() - 0.5) * (kind === 'dust' ? 2.6 : 1.4);
      const sp = kind === 'dust' ? 20 + Math.random() * 60 : 110 + Math.random() * 200;
      parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: kind === 'dust' ? 0.5 + Math.random() * 0.3 : 0.12 + Math.random() * 0.2, t: 0, kind });
    }
  };

  // 타격 판정 — 맞는 쪽 반응, 불꽃, 섬광, 멈춤
  const world = {
    hit(att, def, h, clip) {
      if (att === me && clip === MOVES.finisher && def.koOnFinisher) { def.koOnFinisher = false; def.koNext = true; }
      const hy = FLOOR - def.y - FH * (h.kind === 'low' ? 0.18 : h.kind === 'mid' ? 0.5 : 0.78);
      const hx = def.x - def.dir * FH * 0.12;
      const big = h.big || att.crit || def.koNext;
      if (def.koNext) {
        def.ko = true; def.koNext = false; def.state = 'air'; def.vy = 330; def.vx = att.dir * 150; slow = 1.1;
      } else if (h.kind === 'launch' || h.kind === 'down') {
        def.state = 'air'; def.vy = h.kind === 'launch' ? 300 : 200; def.vx = att.dir * (h.kind === 'down' ? 140 : 40);
      } else if (def.state === 'air' || def.y > 0) {
        def.state = 'air'; def.vy = 190; def.vx = att.dir * 30;
      } else {
        play(def, REACT[h.kind] || REACT.high, 'react'); def.vx = att.dir * (h.push || 0.08) * FH * 9;
      }
      if ((def.x <= LEFT + 2 || def.x >= RIGHT - 2) && def.vx) att.vx = -att.dir * 60;
      def.flashT = big ? 0.07 : 0.04;
      burst(hx, hy, big ? 40 : 18, att.dir, 'spark');
      flash(hx, hy, big ? '255,214,122' : '255,255,255', big ? 1 : 0.75, big ? 90 : 55, big ? 0.28 : 0.13);
      freeze = Math.max(freeze, big ? 0.13 : 0.06);
      if (hooks.onHit) hooks.onHit(att === me ? 'me' : 'foe', h, big);
    },
    land(f) {
      burst(f.x, FLOOR - 2, f.ko ? 26 : 14, 0, 'dust');
      if (hooks.onLand) hooks.onLand(f === me ? 'me' : 'foe', f.ko);
    },
  };

  function step(dt) {
    time += dt;
    for (const f of flashes) f.life -= dt;
    for (let i = flashes.length - 1; i >= 0; i--) if (flashes[i].life <= 0) flashes.splice(i, 1);
    for (const r of rain) { r.y += r.v * dt; r.x -= r.v * 0.12 * dt; if (r.y > H) { r.y -= H + 10; r.x = Math.random() * W; } if (r.x < 0) r.x += W; }
    if (freeze > 0) { freeze -= dt; return; }
    let d = dt;
    if (slow > 0) { slow -= dt; d = dt * 0.3; }
    stepFighter(me, d, foe, world); stepFighter(foe, d, me, world);
    for (const f of [me, foe]) if (f.flashT > 0) f.flashT -= d;
    for (const p of parts) { p.t += d; p.x += p.vx * d; p.y += p.vy * d; p.vy += (p.kind === 'dust' ? 60 : 300) * d; p.vx *= Math.pow(p.kind === 'dust' ? 0.05 : 0.02, d); }
    for (let i = parts.length - 1; i >= 0; i--) if (parts[i].t >= parts[i].life) parts.splice(i, 1);
    dim += ((me.superOn ? 1 : 0) - dim) * Math.min(1, d * 10);
    if (me.superOn && Math.random() < 0.5) ghosts.push({ img: snapshot(me), x: me.x, y: me.y, a: 0.45 });
    for (const g of ghosts) g.a -= d * 2.2;
    while (ghosts.length && ghosts[0].a <= 0) ghosts.shift();
  }
  function snapshot(f) { const c = figureCanvas(); c.getContext('2d').drawImage(f.cv, 0, 0); return c; }

  function draw() {
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    if (bg.complete && bg.naturalWidth) ctx.drawImage(bg, 0, 0, W, H); else { ctx.fillStyle = '#1c2244'; ctx.fillRect(0, 0, W, H); }
    // 초롱불 빛 (깜박임) — 더하기 합성
    const fl = 1 + Math.sin(time * 23) * 0.06 + Math.sin(time * 7.1) * 0.05;
    ctx.globalCompositeOperation = 'lighter';
    for (const L of LANTERNS) glow(L.x, L.y, 70 * fl, '255,130,50', 0.22 * fl * (1 - dim * 0.7) * (1 + heat * 0.5));
    ctx.globalCompositeOperation = 'source-over';
    paintFighter(me); paintFighter(foe);
    // 젖은 돌바닥에 비친 모습
    ctx.save(); ctx.beginPath(); ctx.rect(0, FLOOR, W, H - FLOOR); ctx.clip();
    for (const f of [foe, me]) { ctx.globalAlpha = 0.2; ctx.save(); ctx.translate(Math.round(f.x) - 100, FLOOR + 190 + Math.round(f.y)); ctx.scale(1, -1); ctx.drawImage(f.cv, 0, 0); ctx.restore(); }
    ctx.restore(); ctx.globalAlpha = 1;
    // 그림자
    for (const f of [me, foe]) { const k = Math.max(0.3, 1 - f.y / 120); ctx.fillStyle = `rgba(5,4,12,${0.45 * k})`; ctx.beginPath(); ctx.ellipse(Math.round(f.x), FLOOR, 26 * k, 4, 0, 0, Math.PI * 2); ctx.fill(); }
    // 잔상 (필살기)
    for (const g of ghosts) { ctx.globalAlpha = Math.max(0, g.a); ctx.drawImage(g.img, Math.round(g.x) - 100, FLOOR - 190 - Math.round(g.y)); }
    ctx.globalAlpha = 1;
    const order = me.state === 'attack' ? [foe, me] : [me, foe];
    for (const f of order) { if (f.gone) continue; ctx.drawImage(f.cv, Math.round(f.x) - 100, FLOOR - 190 - Math.round(f.y)); }
    // 비
    ctx.strokeStyle = 'rgba(170,184,235,0.35)'; ctx.lineWidth = 1; ctx.beginPath();
    for (const r of rain) { ctx.moveTo(Math.round(r.x) + 0.5, Math.round(r.y)); ctx.lineTo(Math.round(r.x - 1) + 0.5, Math.round(r.y + 5)); }
    ctx.stroke();
    // 불꽃·먼지
    for (const p of parts) {
      const k = 1 - p.t / p.life;
      if (p.kind === 'dust') { ctx.fillStyle = `rgba(150,148,165,${0.6 * k})`; ctx.fillRect(Math.round(p.x), Math.round(p.y), 3, 2); }
      else { ctx.fillStyle = k > 0.6 ? '#ffffff' : k > 0.3 ? '#ffe48a' : '#ff8a3a'; const len = 3; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.vx > 0 ? len : -len, 1); ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1); }
    }
    // 섬광
    ctx.globalCompositeOperation = 'lighter';
    for (const f of flashes) glow(f.x, f.y, f.r, f.color, f.i * (f.life / f.max));
    ctx.globalCompositeOperation = 'source-over';
    // 필살기: 어두워지고 나에게만 조명
    if (dim > 0.02) {
      ctx.fillStyle = `rgba(4,3,10,${0.62 * dim})`; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';
      glow(me.x, FLOOR - FH * 0.6 - me.y, 110, '255,190,110', 0.5 * dim);
      ctx.globalCompositeOperation = 'source-over';
      const order2 = [foe, me]; for (const f of order2) ctx.drawImage(f.cv, Math.round(f.x) - 100, FLOOR - 190 - Math.round(f.y));
    }
  }
  function glow(x, y, r, rgb, a) {
    if (a <= 0.01) return;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(0.35, `rgba(${rgb},${a * 0.45})`); g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function frame(t) {
    if (!running) return;
    const dt = Math.min(0.1, (t - (last || t)) / 1000); last = t; acc += dt;
    while (acc >= 1 / 60) { step(1 / 60); acc -= 1 / 60; }
    draw();
    raf = requestAnimationFrame(frame);
  }
  function fit() {
    const box = canvas.parentElement; if (!box) return;
    const k = Math.max(1, Math.floor(Math.min(box.clientWidth / W, box.clientHeight / H)));
    canvas.style.width = W * k + 'px'; canvas.style.height = H * k + 'px';
  }
  addEventListener('resize', fit);
  reset();

  const api = {
    hooks,
    attack(power = 1, crit = false) {
      if (foe.ko || me.ko) return null;
      me.combo++;
      const name = pickMove(me.combo, power, foe.state === 'air' || foe.y > 0);
      if (me.queue.length < 2) me.queue.push(name);
      me.crit = crit;
      return name;
    },
    superArt(ko = false) {
      me.queue.length = 0;
      me.queue.push('jab', 'straight', 'hook', 'body', 'jab', 'straight', 'finisher');
      me.superOn = true; me.crit = true;
      if (ko) foe.koOnFinisher = true;
      const f = me;   // 그 판의 파이터만 끈다
      setTimeout(() => { if (f === me && f.queue.length === 0) f.superOn = false; else if (f === me) f.superOffWhenIdle = true; }, 2300);
    },
    comboReset() { me.combo = 0; },
    parry() {
      me.queue.length = 0; play(me, MOVES.parry, 'attack');
      foe.queue.length = 0; play(foe, REACT.stagger, 'react'); foe.vx = foe.dir * -60;
      flash(me.x + me.dir * 30, FLOOR - FH * 0.9, '160,220,255', 1, 90, 0.25); freeze = 0.12;
      burst(me.x + me.dir * 30, FLOOR - FH * 0.9, 26, me.dir, 'spark');
    },
    enemyCombo(n = 2) {
      if (foe.ko) return;
      const pool = ['jab', 'straight', 'lowkick', 'hook', 'highkick'];
      foe.queue.length = 0;
      for (let i = 0; i < n; i++) foe.queue.push(pool[Math.floor(Math.random() * pool.length)]);
      me.combo = 0;
    },
    ko() { foe.koNext = true; if (!me.queue.length && me.state !== 'attack') me.queue.push('roundhouse'); },
    lose() { me.koNext = true; foe.queue.length = 0; foe.queue.push('roundhouse'); },
    spawn(i) {
      foeIdx = i;
      foe = makeFighter({ x: W + 30, dir: -1, ...FOES[i % FOES.length] }); foe.cv = figureCanvas();
      foe.home = 244; foe.enter = 1;
      me.queue.length = 0; me.combo = 0;
      if (me.state === 'win') { me.state = 'idle'; me.clip = null; }
    },
    win() { play(me, MOVES.win, 'win'); },
    hitstop(ms) { freeze = Math.max(freeze, ms / 1000); },
    setHeat(v) { heat = v; },
    reset() { foeIdx = 0; reset(); time = 0; running = true; last = 0; fit(); cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); },
    pause() { running = false; cancelAnimationFrame(raf); },
    fit,
    pos(who = 'foe') { const f = who === 'me' ? me : foe; return { x: f.x, y: FLOOR - FH * 0.75 - f.y, W, H }; },
    state(who = 'foe') { return (who === 'me' ? me : foe).state; },
  };
  return api;
}

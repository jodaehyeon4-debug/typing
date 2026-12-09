// @ts-check
// 보스 레이드 무대 — 무너진 산성의 밤, 불타는 화로 둘. 무대 그림은 pixelcore로 구운 raid.png,
// 골렘 보스와 영웅(전사·마법사·궁수·무도가)은 pixelcore 인체 키트를 CPU에서 매 프레임 그려 2D 캔버스에 찍는다.
// mountRaid(canvas, heroClass) → { basic, skill, bossAttack, dodge, setPhase, bossDie, heroDown, hurtBoss, reset, pause, pos, hooks }
import { createBiped } from './engine/anim/body.js';
import { rampFrom } from './engine/gfx/palette.js';
import { setFrame } from './engine/core/scale.js';
import { sample, mix, blank, copy, EASE } from './moves.js?v=9';

const W = 384, H = 216;
setFrame(W, H);
const FLOOR = 200;
const HH = 74;            // 영웅 키
const BH = 168;           // 보스 키
const HERO_X = 88, BOSS_X = 286;
const STAGE_URL = new URL('./raid.png', import.meta.url).href;
const KEY = /** @type {[number, number]} */ ([-0.5, -0.8]);
const FIRES = [{ x: 32, y: 100 }, { x: 350, y: 100 }];

const SKIN = rampFrom([0x2a160e, 0x6a3c28, 0xa8704e, 0xd8a47e, 0xf4d6b6], 6);
const HAIR = rampFrom([0x08070a, 0x1c1618, 0x332628, 0x4c3a36], 4);
const STEEL = rampFrom([0x1c2026, 0x3e4852, 0x7a8894, 0xbcc8d2, 0xf0f6fa], 6);
const GLOW_V = rampFrom([0x2a0a4a, 0x7a2ad8, 0xc070ff, 0xf0d8ff], 4);
const GLOW_R = rampFrom([0x4a0a0a, 0xd82a1a, 0xff7a3a, 0xffe0a0], 4);
const STONE = rampFrom([0x16161c, 0x34343e, 0x5a5a66, 0x86868e, 0xb4b2b4], 7);
const STONE_D = rampFrom([0x101014, 0x24242c, 0x3e3e48], 5);
const MOSS = rampFrom([0x0e1a0e, 0x24402a, 0x3e6a40], 4);

// ── 직업 ──
let lastFit = null;
export const CLASSES = {
  warrior: { name: '전사', desc: '검으로 베고, 한 줄을 끝내면 돌진 베기', hp: 150, dodgeBonus: 0.2, every: 8,
    top: STEEL, legs: rampFrom([0x14100c, 0x3a2a1c, 0x5e4630], 5), over: rampFrom([0x3a0a0c, 0x8a1a1c, 0xd8342c, 0xff7a5a], 5), prop: 'sword' },
  mage: { name: '마법사', desc: '마력탄을 쏘고, 한 줄을 끝내면 거대 화염구', hp: 100, dodgeBonus: 0.5, every: 8, shield: true,
    top: rampFrom([0x140a2a, 0x2e1a5e, 0x5434a0, 0x8a6ad8, 0xc8b4ff], 6), legs: rampFrom([0x0e0818, 0x24163e, 0x3a2862], 5), hem: 0.06, prop: 'staff', hat: true },
  archer: { name: '궁수', desc: '화살을 쏘고, 한 줄을 끝내면 화살비', hp: 110, dodgeBonus: 1.0, every: 7,
    top: rampFrom([0x0c1a0e, 0x1e3e24, 0x3a6a3e, 0x6ea06a, 0xb4d8a8], 6), legs: rampFrom([0x14100a, 0x3a2e1c, 0x5e4a2e], 5), prop: 'bow', hood: true },
  monk: { name: '무도가', desc: '장풍을 날리고, 한 줄을 끝내면 기공포', hp: 120, dodgeBonus: 0.4, every: 6,
    top: rampFrom([0x3a1a04, 0x8a4208, 0xe07a1a, 0xffb45a, 0xffe0b0], 6), legs: rampFrom([0x1a0c04, 0x4a2008, 0x7a3a0c], 5), sleeve: 'short', prop: 'wraps' },
};

const P = (o, base) => ({ ...base, ...o });
// 영웅 자세 (영웅 키 비율)
const HG = { h: [0.2, 0.62, 0.08, 0.66], f: [0.14, 0, -0.16, 0], bow: 0.06, lean: 0, cr: 0.04, air: 0, nod: 0 };
const HERO_MOVES = {
  idle: { dur: 1, loop: true, keys: [[0, HG], [0.5, P({ cr: 0.07, h: [0.2, 0.6, 0.08, 0.64] }, HG)], [1, HG]] },
  attack: { dur: 0.4, keys: [[0, HG], [0.1, P({ h: [-0.1, 0.9, 0.0, 0.7], bow: -0.1, cr: 0.08 }, HG), 'in'], [0.18, P({ h: [0.62, 0.62, 0.2, 0.6], bow: 0.22, f: [0.24, 0, -0.14, 0] }, HG), 'snap'], [0.4, HG, 'out']], fire: 0.18 },
  skill: { dur: 0.8, keys: [[0, HG], [0.25, P({ h: [0.1, 1.1, 0.0, 1.05], bow: -0.2, cr: 0.12 }, HG), 'out'], [0.42, P({ h: [0.7, 0.75, 0.55, 0.7], bow: 0.25, f: [0.3, 0, -0.2, 0], cr: 0.05 }, HG), 'snap'], [0.8, HG, 'out']], fire: 0.42 },
  dodge: { dur: 0.55, go: -1, keys: [[0, HG], [0.12, P({ cr: 0.36, bow: 0.7, h: [0.2, 0.3, 0.1, 0.3], f: [0.2, 0.1, -0.1, 0.1] }, HG), 'snap'], [0.38, P({ cr: 0.3, bow: 0.6, h: [0.2, 0.3, 0.1, 0.3] }, HG)], [0.55, HG, 'out']] },
  hurt: { dur: 0.45, keys: [[0, P({ bow: -0.4, lean: -0.1, nod: -0.4, h: [-0.1, 0.5, -0.2, 0.55], cr: 0.1 }, HG), 'snap'], [0.45, HG, 'out']] },
  down: { dur: 0.3, keys: [[0, P({ bow: -1.42, cr: 0.36, h: [-0.5, 0.2, -0.6, 0.2], f: [0.4, 0, 0.3, 0] }, HG)], [0.3, P({ bow: -1.42, cr: 0.36, h: [-0.5, 0.2, -0.6, 0.2], f: [0.4, 0, 0.3, 0] }, HG)]] },
  win: { dur: 1, loop: true, keys: [[0, P({ h: [0.15, 1.25, 0.0, 0.7], cr: 0 }, HG)], [0.5, P({ h: [0.15, 1.3, 0.0, 0.7], cr: 0, air: 0.05 }, HG), 'out'], [1, P({ h: [0.15, 1.25, 0.0, 0.7], cr: 0 }, HG), 'in']] },
};
// 보스 자세 (보스 키 비율)
const BG = { h: [0.24, 0.42, 0.12, 0.46], f: [0.12, 0, -0.14, 0], bow: 0.14, lean: 0, cr: 0.03, air: 0, nod: 0.1 };
const BOSS_MOVES = {
  idle: { dur: 2, loop: true, keys: [[0, BG], [1, P({ cr: 0.05, h: [0.24, 0.4, 0.12, 0.44], bow: 0.16 }, BG)], [2, BG]] },
  slam: { dur: 2.4, keys: [[0, BG], [0.5, P({ h: [0.05, 1.12, -0.05, 1.08], bow: -0.22, cr: 0, nod: -0.2 }, BG), 'out'], [1.7, P({ h: [0.07, 1.16, -0.03, 1.12], bow: -0.25, nod: -0.25 }, BG)], [1.85, P({ h: [0.55, 0.06, 0.48, 0.08], bow: 0.62, cr: 0.12, nod: 0.2 }, BG), 'snap'], [2.4, BG, 'out']], strike: 1.85 },
  sweep: { dur: 2.2, keys: [[0, BG], [0.5, P({ h: [-0.35, 0.62, -0.25, 0.55], bow: -0.05, lean: -0.05 }, BG), 'out'], [1.55, P({ h: [-0.38, 0.6, -0.27, 0.54], bow: -0.08 }, BG)], [1.68, P({ h: [0.95, 0.28, 0.4, 0.4], bow: 0.35, lean: 0.06, f: [0.26, 0, -0.1, 0] }, BG), 'snap'], [2.2, BG, 'out']], strike: 1.68 },
  stomp: { dur: 2.1, keys: [[0, BG], [0.5, P({ f: [0.2, 0.34, -0.14, 0], bow: -0.08, h: [0.3, 0.6, 0.0, 0.6] }, BG), 'out'], [1.45, P({ f: [0.2, 0.38, -0.14, 0], bow: -0.1, h: [0.3, 0.62, 0.0, 0.62] }, BG)], [1.55, P({ f: [0.24, 0, -0.14, 0], cr: 0.1, bow: 0.25 }, BG), 'snap'], [2.1, BG, 'out']], strike: 1.55 },
  laser: { dur: 2.6, keys: [[0, BG], [0.6, P({ h: [-0.1, 0.62, -0.18, 0.6], bow: -0.3, cr: 0.06, nod: -0.3 }, BG), 'out'], [1.4, P({ h: [-0.15, 0.66, -0.22, 0.62], bow: -0.32, nod: -0.32 }, BG)], [1.5, P({ h: [0.0, 0.7, -0.08, 0.66], bow: 0.05, cr: 0.08 }, BG), 'snap'], [2.6, BG, 'out']], strike: 1.5 },
  rocks: { dur: 2.2, keys: [[0, BG], [0.6, P({ h: [0.3, 1.15, -0.25, 1.1], bow: -0.3, nod: -0.4, cr: 0 }, BG), 'out'], [1.5, P({ h: [0.32, 1.18, -0.27, 1.12], bow: -0.32, nod: -0.4 }, BG)], [2.2, BG, 'out']], strike: 1.55 },
  hurt: { dur: 0.35, keys: [[0, P({ bow: -0.04, nod: -0.15, lean: -0.03 }, BG), 'snap'], [0.35, BG, 'out']] },
  stagger: { dur: 0.8, keys: [[0, P({ bow: -0.3, nod: -0.35, lean: -0.07, h: [0.05, 0.6, -0.1, 0.62], cr: 0.05 }, BG), 'snap'], [0.8, BG, 'out']] },
  roar: { dur: 1.6, keys: [[0, BG], [0.35, P({ h: [0.5, 1.0, -0.35, 1.0], bow: -0.4, nod: -0.5, cr: 0 }, BG), 'snap'], [1.2, P({ h: [0.52, 1.02, -0.37, 1.02], bow: -0.42, nod: -0.5 }, BG)], [1.6, BG, 'out']] },
  die: { dur: 2.2, keys: [[0, BG], [0.4, P({ bow: -0.3, nod: -0.4, h: [0.1, 0.9, -0.1, 0.9] }, BG), 'snap'], [1.2, P({ bow: 0.7, cr: 0.32, nod: 0.4, h: [0.4, 0.1, 0.3, 0.12] }, BG), 'in'], [2.2, P({ bow: 1.1, cr: 0.4, nod: 0.5, h: [0.45, 0.0, 0.35, 0.02] }, BG), 'out']] },
};

const hex = new Map();
const css = (c) => { let v = hex.get(c); if (!v) { v = '#' + (c >>> 0).toString(16).padStart(6, '0').slice(-6); hex.set(c, v); } return v; };

function makeHero(cls) {
  const C = CLASSES[cls] || CLASSES.warrior;
  const parts = {}, prop = C.prop;
  if (prop === 'sword') parts.blade = { ramp: STEEL, layer: 'front' };
  if (prop === 'staff') { parts.staff = { ramp: rampFrom([0x1a0c04, 0x4a2a10, 0x7a4a20], 4), layer: 'front' }; parts.orb = { ramp: GLOW_V, layer: 'front' }; }
  if (prop === 'bow') { parts.bow = { ramp: rampFrom([0x1a0c04, 0x5a3412, 0x9a6224], 4), layer: 'back' }; }
  if (prop === 'wraps') parts.wrap = { ramp: rampFrom([0x3a0a0c, 0x8a1a1c, 0xd8342c], 4), layer: 'front' };
  if (C.hat) parts.hat = { ramp: C.top, layer: 'head' };
  const R = createBiped({ H: HH, head: 0.27, skin: SKIN, top: C.top, legs: C.legs, hair: C.hood ? C.top : HAIR, outline: 0x07060a, belt: true, folds: 2,
    hem: C.hem ?? 0.36, brow: HAIR[0], face: true, smooth: true, shadow: false, light: KEY, sleeve: C.sleeve, over: C.over, overSpan: C.over ? [0.62, 0.2] : undefined,
    parts, add(fig, J, layer) {
      const hu = J.handU[0], hv = J.handV[0], eu = J.elU[0], ev = J.elV[0];
      if (layer === 'front' && prop === 'sword') {
        const du = hu - eu, dv = hv - ev, k = 1 / (Math.hypot(du, dv) || 1);
        fig.capsule(hu, hv, hu + du * k * HH * 0.5, hv + dv * k * HH * 0.5, 1.6, 1, fig.part.blade);
      }
      if (layer === 'front' && prop === 'staff') {
        fig.capsule(hu, hv - HH * 0.32, hu + 1, hv + HH * 0.4, 1.1, 1.1, fig.part.staff);
        fig.capsule(hu + 1, hv + HH * 0.44, hu + 1, hv + HH * 0.44, 3, 3, fig.part.orb);
      }
      if (layer === 'front' && prop === 'wraps') { fig.capsule(hu, hv, eu * 0.5 + hu * 0.5, ev * 0.5 + hv * 0.5, 1.8, 1.6, fig.part.wrap); }
      if (layer === 'back' && prop === 'bow') {
        const fu = J.handU[1], fv = J.handV[1], s = HH * 0.28;
        fig.capsule(fu + 4, fv, fu + 1, fv + s, 1, 1, fig.part.bow); fig.capsule(fu + 4, fv, fu + 1, fv - s, 1, 1, fig.part.bow);
      }
      if (layer === 'head' && C.hat) {
        const t = J.headV + J.headR, u = J.headU;
        fig.capsule(u - J.headR * 1.4, t - 1, u + J.headR * 1.4, t - 1, 1.4, 1.4, fig.part.hat);
        fig.capsule(u - 1, t, u - 4, t + J.headR * 1.8, J.headR * 0.9, 1, fig.part.hat);
      }
    } });
  return { R, C, x: HERO_X, home: HERO_X, dir: 1, y: 0, clip: HERO_MOVES.idle, name: 'idle', t: 0, from: copy(HG, blank()), pose: copy(HG, blank()), blendT: 1, fired: false, flashT: 0, cv: cvs(160, 200) };
}

function makeBoss() {
  const parts = { core: { ramp: GLOW_V, layer: 'body' }, eyes: { ramp: GLOW_V, layer: 'head' }, plate: { ramp: STONE, layer: 'body' }, crack: { ramp: GLOW_R, layer: 'body' }, moss: { ramp: MOSS, layer: 'head' } };
  const boss = { phase: 1 };
  const R = createBiped({ H: BH, head: 0.17, build: 1.75, skin: STONE, top: STONE, legs: STONE_D, hair: MOSS, hairLen: 0.05, outline: 0x08070c, belt: false, folds: 0,
    hem: 0.42, face: false, eyes: false, smooth: true, shadow: false, light: KEY, sleeve: 'short',
    parts, add(fig, J, layer) {
      if (layer === 'body') {
        // 어깨 바위
        for (let i = 0; i < 2; i++) fig.capsule(J.shU[i], J.shV[i] + 4, J.shU[i] + 2, J.shV[i] + 8, 11, 8, fig.part.plate);
        // 가슴의 핵
        const cu = J.chestU + 4, cv = J.chestV;
        const r = boss.phase >= 3 ? 9 : 6;
        fig.capsule(cu, cv, cu, cv, r, r, boss.phase >= 3 ? fig.part.crack : fig.part.core);
        if (boss.phase >= 2) {   // 갈라진 틈에서 용암빛
          fig.capsule(cu - 14, cv + 18, cu - 6, cv - 6, 1.2, 1, fig.part.crack);
          fig.capsule(cu + 10, cv - 20, cu + 2, cv - 34, 1.2, 1, fig.part.crack);
          fig.capsule(J.hipU - 6, J.hipV + 10, J.hipU + 8, J.hipV + 2, 1.2, 1, fig.part.crack);
        }
      }
      if (layer === 'head') {
        const u = J.headU + J.headR * 0.4, v = J.headV + 1;
        const eye = boss.phase >= 2 ? fig.part.crack : fig.part.eyes;
        fig.capsule(u - 5, v, u - 1, v - 1, 1.6, 1.4, eye); fig.capsule(u + 3, v - 1, u + 7, v, 1.6, 1.4, eye);
        fig.capsule(J.headU - J.headR, J.headV + J.headR * 0.8, J.headU + J.headR * 0.6, J.headV + J.headR * 0.95, 3, 2, fig.part.moss);
      }
    } });
  Object.assign(boss, { R, x: BOSS_X, dir: -1, y: 0, clip: BOSS_MOVES.idle, name: 'idle', t: 0, from: copy(BG, blank()), pose: copy(BG, blank()), blendT: 1, struck: false, flashT: 0, cv: cvs(300, 230), dead: false, fade: 1 });
  return boss;
}
function cvs(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

function playOn(a, set, name) { copy(a.pose, a.from); a.blendT = 0; a.clip = set[name]; a.name = name; a.t = 0; a.fired = false; a.struck = false; }

function paint(a, size, ox, oy, legsDown) {
  const p = a.R.pose, q = a.pose;
  p.legs = legsDown ? 'sit' : 'free'; p.turn = a.dir;
  for (let i = 0; i < 4; i++) { p.hands[i] = q.h[i] * size; p.feet[i] = legsDown ? NaN : q.f[i] * size; }
  if (!legsDown) { p.feet[1] = Math.max(0, p.feet[1]); p.feet[3] = Math.max(0, p.feet[3]); }
  p.bow = q.bow; p.lean = q.lean; p.nod = q.nod; p.crouch = q.cr * size; p.air = q.air * size;
  a.R.build();
  const g = a.cv.getContext('2d');
  g.clearRect(0, 0, a.cv.width, a.cv.height);
  const white = a.flashT > 0;
  a.R.draw({ batch: { style() {}, rect(x, y, w, h, c) { g.fillStyle = white ? '#ffffff' : css(c); g.fillRect(x, y, w, h); } }, fx: null, time: 0 }, ox, oy);
}

export async function mountRaid(canvas, heroClass = 'warrior') {
  const ctx = canvas.getContext('2d');
  canvas.width = W; canvas.height = H;
  ctx.imageSmoothingEnabled = false;
  const bg = new Image(); bg.src = STAGE_URL; await bg.decode().catch(() => {});
  let hero, boss, time = 0, raf = 0, last = 0, acc = 0, running = false, freeze = 0, phase = 1, shakeT = 0;
  const hooks = { onImpact: null, onBossStrike: null };
  const shots = [], parts = [], flashes = [], waves = [], rocks = [];
  let dodged = false, attack = null, rainHit = false;
  const embers = Array.from({ length: 40 }, (_, i) => ({ x: (i * 89) % W, y: (i * 41) % H, v: 8 + (i % 5) * 4 }));
  const timers = [];
  const later = (fn, ms) => { const id = setTimeout(() => { if (running) fn(); }, ms); timers.push(id); return id; };
  const clearTimers = () => { while (timers.length) clearTimeout(timers.pop()); };
  const reset = () => { hero = makeHero(heroClass); boss = makeBoss(); phase = 1; boss.phase = 1; shots.length = parts.length = flashes.length = waves.length = rocks.length = 0; dodged = false; attack = null; };

  const flash = (x, y, rgb, i, r, life) => flashes.push({ x, y, rgb, i, r, life, max: life });
  const burst = (x, y, n, rgb, sp = 160, up = 0, grav = 300, life = 0.4, size = 1) => {
    for (let k = 0; k < n; k++) { const a = Math.random() * Math.PI * 2, s = sp * (0.3 + Math.random()); parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - up, g: grav, t: 0, life: life * (0.5 + Math.random()), rgb, size }); }
  };
  const bossHitPoint = () => ({ x: boss.x - 26 + Math.random() * 16, y: FLOOR - BH * (0.45 + Math.random() * 0.35) });
  const C = () => hero.C;

  function fireShot(big) {
    const cls = heroClass, hx = hero.x + 18, hy = FLOOR - HH * 0.62;
    if (cls === 'warrior') {
      // 검기: 앞으로 돌진해서 베고 돌아온다 / 큰 기술은 초승달 검기를 날림
      if (big) shots.push({ kind: 'wave', x: hx, y: hy - 6, vx: 340, big, rgb: '255,236,200' });
      else { hero.lunge = 1; hooks.onImpact && hooks.onImpact(false); impact(false); slashFx(); }
    } else if (cls === 'mage') shots.push({ kind: 'orb', x: hx + 4, y: hy - 20, vx: big ? 200 : 300, big, rgb: big ? '255,140,40' : '200,140,255' });
    else if (cls === 'archer') {
      if (big) { rainHit = false; for (let k = 0; k < 9; k++) rocks.push({ kind: 'arrowRain', x: boss.x - 40 + k * 10 + Math.random() * 6, y: -20 - k * 14, vy: 360, hit: false }); }
      else shots.push({ kind: 'arrow', x: hx, y: hy - 4, vx: 420, big, rgb: '240,220,170' });
    } else shots.push({ kind: big ? 'beam' : 'ki', x: hx, y: hy - 2, vx: big ? 0 : 320, big, rgb: '140,220,255', t: 0 });
  }
  function slashFx() {
    const p = bossHitPoint();
    waves.push({ kind: 'slash', x: p.x, y: p.y, t: 0, life: 0.18 });
  }
  function impact(big) {
    const p = bossHitPoint();
    burst(p.x, p.y, big ? 50 : 18, big ? '255,200,120' : '255,255,255', big ? 220 : 150);
    flash(p.x, p.y, big ? '255,170,80' : '255,255,255', big ? 1 : 0.6, big ? 110 : 60, big ? 0.35 : 0.14);
    boss.flashT = big ? 0.08 : 0.04;
    if (!boss.dead && (boss.name === 'idle' || boss.name === 'hurt' || (big && boss.name === 'stagger'))) playOn(boss, BOSS_MOVES, big ? 'stagger' : 'hurt');
    if (big) { freeze = 0.1; shakeT = 0.25; }
  }

  function stepActor(a, set, dt) {
    a.t += dt * (a.speed && !a.struck && a.t < (a.clip.strike || 0) ? a.speed : 1);
    const target = sample(a.clip, a.t, blank());
    a.blendT = Math.min(1, a.blendT + dt / 0.08);
    mix(a.from, target, a.blendT, a.pose);
    if (!a.clip.loop && a.t >= a.clip.dur && a.name !== 'down' && a.name !== 'die') playOn(a, set, 'idle');
  }

  function step(dt) {
    time += dt;
    for (const e of embers) { e.y -= e.v * dt; e.x += Math.sin(time + e.v) * 6 * dt; if (e.y < -4) { e.y = H + 4; e.x = Math.random() * W; } }
    for (const f of flashes) f.life -= dt;
    for (let i = flashes.length - 1; i >= 0; i--) if (flashes[i].life <= 0) flashes.splice(i, 1);
    if (shakeT > 0) shakeT -= dt;
    if (freeze > 0) { freeze -= dt; return; }
    stepActor(hero, HERO_MOVES, dt);
    if (hero.name === 'dodge') hero.x = HERO_X - Math.sin(Math.min(1, hero.t / 0.55) * Math.PI) * 34;
    else if (hero.lunge > 0) { hero.lunge -= dt * 4; hero.x = HERO_X + Math.sin(Math.max(0, hero.lunge) * Math.PI) * 120; }
    else hero.x += (HERO_X - hero.x) * Math.min(1, dt * 10);
    if ((hero.name === 'attack' || hero.name === 'skill') && !hero.fired && hero.t >= hero.clip.fire) { hero.fired = true; fireShot(hero.name === 'skill'); }
    stepActor(boss, BOSS_MOVES, dt);
    // 보스 공격이 닿는 순간
    if (attack && !boss.struck && boss.t >= (boss.clip.strike || 99)) { boss.struck = true; bossStrike(attack); }
    if (boss.dead) boss.fade = Math.max(0, boss.fade - (boss.t > 1.6 ? dt * 0.8 : 0));
    // 투사체
    for (const s of shots) {
      s.t = (s.t || 0) + dt;
      if (s.kind === 'beam') { if (s.t > 0.55 && !s.done) { s.done = true; impact(true); hooks.onImpact && hooks.onImpact(true); } continue; }
      s.x += s.vx * dt;
      if (s.kind === 'orb' || s.kind === 'ki') burst(s.x - 4, s.y + (Math.random() - 0.5) * 4, 1, s.rgb, 20, 0, 0, 0.25);
      if (s.x >= boss.x - 34 && !s.done) { s.done = true; impact(s.big); hooks.onImpact && hooks.onImpact(s.big); }
    }
    for (let i = shots.length - 1; i >= 0; i--) if (shots[i].done && (shots[i].kind !== 'beam' || shots[i].t > 0.8)) shots.splice(i, 1);
    // 낙하물(바위·화살비)
    for (const r of rocks) {
      r.y += r.vy * dt; r.vy += (r.kind === 'rock' ? 500 : 0) * dt;
      if (!r.hit && r.y >= FLOOR - 6) {
        r.hit = true;
        if (r.kind === 'arrowRain') { burst(r.x, FLOOR - 40, 6, '240,220,170', 90); impact(false); if (!rainHit) { rainHit = true; hooks.onImpact && hooks.onImpact(true); } }
        else { burst(r.x, FLOOR - 4, 14, '140,130,140', 120, 60, 400, 0.6, 2); shakeT = 0.15; }
      }
    }
    for (let i = rocks.length - 1; i >= 0; i--) if (rocks[i].hit && rocks[i].y > FLOOR + 30) rocks.splice(i, 1); else if (rocks[i].hit) rocks[i].y += 400;
    for (const w of waves) w.t += dt;
    for (let i = waves.length - 1; i >= 0; i--) if (waves[i].t > waves[i].life) waves.splice(i, 1);
    for (const p of parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt; p.vx *= Math.pow(0.05, dt); }
    for (let i = parts.length - 1; i >= 0; i--) if (parts[i].t > parts[i].life) parts.splice(i, 1);
    if (hero.flashT > 0) hero.flashT -= dt;
    if (boss.flashT > 0) boss.flashT -= dt;
  }

  function bossStrike(kind) {
    const hit = !dodged;
    shakeT = 0.35;
    if (kind === 'slam' || kind === 'stomp') { waves.push({ kind: 'shock', x: boss.x - 40, y: FLOOR, t: 0, life: 0.5 }); burst(boss.x - 50, FLOOR - 2, 30, '150,140,150', 160, 80, 500, 0.6, 2); }
    if (kind === 'sweep') waves.push({ kind: 'swipe', x: hero.x, y: FLOOR - HH * 0.5, t: 0, life: 0.25 });
    if (kind === 'laser') waves.push({ kind: 'laser', x: boss.x - 20, y: FLOOR - BH * 0.55, t: 0, life: 0.7 });
    if (kind === 'stomp') waves.push({ kind: 'spikes', x: hero.home, y: FLOOR, t: 0, life: 0.6 });
    dodged = false; attack = null;
    // 화면 쪽이 막았다고(false) 알려 주면 맞는 연출 대신 푸른 방어막
    const took = hooks.onBossStrike ? hooks.onBossStrike(kind, hit) !== false : hit;
    if (hit && took) {
      playOn(hero, HERO_MOVES, 'hurt'); hero.flashT = 0.08; freeze = 0.08;
      burst(hero.x + 6, FLOOR - HH * 0.6, 26, '255,90,60', 150);
      flash(hero.x, FLOOR - HH * 0.6, '255,60,40', 0.8, 80, 0.25);
    } else if (hit) {
      burst(hero.x + 10, FLOOR - HH * 0.6, 30, '120,200,255', 140);
      flash(hero.x + 6, FLOOR - HH * 0.6, '90,170,255', 1, 90, 0.35);
    }
  }

  function draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const sh = shakeT > 0 ? shakeT * 14 : 0;
    ctx.translate(Math.round((Math.random() - 0.5) * sh), Math.round((Math.random() - 0.5) * sh));
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    if (bg.complete && bg.naturalWidth) ctx.drawImage(bg, 0, 0, W, H); else { ctx.fillStyle = '#2a1838'; ctx.fillRect(0, 0, W, H); }
    // 3페이즈: 붉은 하늘
    if (phase >= 3) { ctx.fillStyle = `rgba(160,20,10,${0.18 + Math.sin(time * 4) * 0.05})`; ctx.fillRect(0, 0, W, FLOOR - 70); }
    ctx.globalCompositeOperation = 'lighter';
    for (const f of FIRES) glow(f.x, f.y, 60 + Math.sin(time * 19 + f.x) * 4, '255,120,40', 0.28);
    if (!boss.dead) glow(boss.x + 4, FLOOR - BH * 0.62, 50, phase >= 3 ? '255,60,30' : '170,90,255', 0.2 + Math.sin(time * 3) * 0.05);
    ctx.globalCompositeOperation = 'source-over';
    for (const e of embers) { ctx.fillStyle = phase >= 2 ? 'rgba(255,140,60,0.8)' : 'rgba(255,170,90,0.6)'; ctx.fillRect(Math.round(e.x), Math.round(e.y), 1, 1); }
    // 그림자
    ctx.fillStyle = 'rgba(6,4,10,0.5)';
    ctx.beginPath(); ctx.ellipse(Math.round(hero.x), FLOOR, 18, 3, 0, 0, Math.PI * 2); ctx.fill();
    if (!boss.dead || boss.fade > 0) { ctx.beginPath(); ctx.ellipse(boss.x, FLOOR, 52, 6, 0, 0, Math.PI * 2); ctx.fill(); }
    // 보스·영웅
    paint(boss, BH, 150, 222, false);
    paint(hero, HH, 80, 192, hero.name === 'down');
    ctx.globalAlpha = boss.fade; ctx.drawImage(boss.cv, boss.x - 150, FLOOR - 222); ctx.globalAlpha = 1;
    ctx.drawImage(hero.cv, Math.round(hero.x) - 80, FLOOR - 192);
    // 낙하물
    for (const r of rocks) {
      if (r.kind === 'rock') { ctx.fillStyle = '#5a5a66'; ctx.fillRect(Math.round(r.x) - 5, Math.round(r.y) - 5, 10, 9); ctx.fillStyle = '#86868e'; ctx.fillRect(Math.round(r.x) - 4, Math.round(r.y) - 5, 5, 3); }
      else { ctx.fillStyle = '#f0dcaa'; ctx.fillRect(Math.round(r.x), Math.round(r.y) - 8, 1, 9); ctx.fillStyle = '#ffffff'; ctx.fillRect(Math.round(r.x) - 1, Math.round(r.y), 3, 2); }
    }
    // 투사체
    ctx.globalCompositeOperation = 'lighter';
    for (const s of shots) {
      if (s.kind === 'orb') { glow(s.x, s.y, s.big ? 30 : 14, s.rgb, 0.9); ctx.fillStyle = '#fff'; const r = s.big ? 5 : 2; ctx.fillRect(Math.round(s.x) - r, Math.round(s.y) - r, r * 2, r * 2); }
      else if (s.kind === 'ki') { glow(s.x, s.y, 16, s.rgb, 0.9); ctx.fillStyle = '#e8fbff'; ctx.fillRect(Math.round(s.x) - 3, Math.round(s.y) - 3, 6, 6); }
      else if (s.kind === 'arrow') { ctx.fillStyle = '#f0dcaa'; ctx.fillRect(Math.round(s.x) - 10, Math.round(s.y), 11, 1); ctx.fillStyle = '#fff'; ctx.fillRect(Math.round(s.x), Math.round(s.y) - 1, 2, 3); }
      else if (s.kind === 'wave') { glow(s.x, s.y, 26, s.rgb, 0.7); ctx.fillStyle = '#fff6e0'; for (let k = -10; k <= 10; k++) ctx.fillRect(Math.round(s.x + Math.abs(k) * -0.6), Math.round(s.y + k * 2), 3, 2); }
      else if (s.kind === 'beam') { const k = Math.min(1, s.t / 0.2) * (s.t > 0.6 ? Math.max(0, 1 - (s.t - 0.6) / 0.2) : 1); ctx.fillStyle = `rgba(140,220,255,${0.8 * k})`; ctx.fillRect(s.x, s.y - 8 * k, boss.x - s.x, 16 * k); ctx.fillStyle = `rgba(255,255,255,${k})`; ctx.fillRect(s.x, s.y - 3 * k, boss.x - s.x, 6 * k); }
    }
    for (const w of waves) {
      const k = 1 - w.t / w.life;
      if (w.kind === 'slash') { ctx.fillStyle = `rgba(255,250,230,${k})`; for (let i = 0; i < 26; i++) { const a = -1.1 + i * 0.09; ctx.fillRect(Math.round(w.x + Math.cos(a) * 26), Math.round(w.y + Math.sin(a) * 26), 2, 2); } }
      else if (w.kind === 'shock') { ctx.fillStyle = `rgba(255,200,140,${k})`; const r = (1 - k) * 220; ctx.fillRect(Math.round(w.x - r), w.y - 3, 4, 3); ctx.fillRect(Math.round(w.x - r * 0.7), w.y - 5, 3, 5); }
      else if (w.kind === 'laser') { ctx.fillStyle = `rgba(255,60,40,${0.8 * k})`; ctx.fillRect(0, w.y - 10 * k, w.x, 20 * k); ctx.fillStyle = `rgba(255,230,200,${k})`; ctx.fillRect(0, w.y - 3 * k, w.x, 6 * k); }
      else if (w.kind === 'swipe') { ctx.fillStyle = `rgba(255,255,255,${k * 0.8})`; ctx.fillRect(w.x - 30, Math.round(w.y), 60, 3); }
      else if (w.kind === 'spikes') { ctx.fillStyle = `rgba(150,140,160,${k})`; for (let i = -3; i <= 3; i++) { const hgt = 22 * Math.sin(Math.min(1, w.t * 8) * Math.PI / 2) * (1 - Math.abs(i) * 0.2); ctx.fillRect(Math.round(w.x + i * 7) - 2, Math.round(w.y - hgt), 4, Math.round(hgt)); } }
    }
    for (const f of flashes) glow(f.x, f.y, f.r, f.rgb, f.i * (f.life / f.max));
    for (const p of parts) { const k = 1 - p.t / p.life; ctx.fillStyle = `rgba(${p.rgb},${k})`; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size); }
    ctx.globalCompositeOperation = 'source-over';
    // 보스 공격 예고: 붉은 경고 영역
    if (attack && !boss.struck) {
      const k = Math.min(1, boss.t / (boss.clip.strike || 1));
      ctx.fillStyle = `rgba(255,40,30,${0.12 + 0.2 * k * (0.5 + 0.5 * Math.sin(time * 20))})`;
      if (attack === 'laser') ctx.fillRect(0, FLOOR - BH * 0.55 - 10, boss.x, 20);
      else if (attack === 'rocks' || attack === 'stomp') ctx.fillRect(HERO_X - 30, FLOOR - 4, 60, 4);
      else ctx.fillRect(0, FLOOR - 4, boss.x - 40, 4);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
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
  // 판마다 새로 붙이므로 앞 판의 크기 맞춤 리스너는 떼어 낸다
  if (lastFit) removeEventListener('resize', lastFit);
  lastFit = fit;
  addEventListener('resize', fit);
  reset();

  return {
    hooks, classes: CLASSES,
    get cls() { return hero.C; },
    /** 기본 공격 (몇 타씩 칠 때마다) */
    // 앞 공격이 아직 발사 전이면 덮어쓰지 않는다(빠르게 쳐도 공격이 사라지지 않게)
    basic() { if (hero.name === 'idle' || (hero.name === 'attack' && hero.fired)) playOn(hero, HERO_MOVES, 'attack'); },
    /** 한 줄 완성: 직업 기술 */
    skill() { if (hero.name !== 'down' && hero.name !== 'hurt') playOn(hero, HERO_MOVES, 'skill'); },
    /** 보스 공격 시작 — 예고 동작 길이는 기술마다 다르다. 반환: 닿을 때까지 남은 초 */
    bossAttack(kind, windup = 0) {
      if (boss.dead) return 0;
      attack = kind; dodged = false; playOn(boss, BOSS_MOVES, kind);
      const strike = BOSS_MOVES[kind].strike;
      boss.speed = windup > 0 ? strike / windup : 1;
      const fall = (windup > 0 ? windup : strike) - 0.75;
      if (kind === 'rocks') later(() => { for (let k = 0; k < 5; k++) rocks.push({ kind: 'rock', x: HERO_X - 20 + k * 10, y: -20 - k * 22, vy: 80, hit: false }); }, Math.max(0, fall * 1000));
      return windup > 0 ? windup : strike;
    },
    dodge() { dodged = true; playOn(hero, HERO_MOVES, 'dodge'); },
    // 공격 중이면 포효로 덮지 않는다(덮으면 내려찍기가 끝나지 않아 보스가 멈춤)
    setPhase(n) { phase = n; boss.phase = n; if (!attack && !boss.dead) playOn(boss, BOSS_MOVES, 'roar'); shakeT = 0.6; flash(boss.x, FLOOR - BH * 0.7, n >= 3 ? '255,60,30' : '190,110,255', 1, 160, 0.6); },
    bossDie() { boss.dead = true; attack = null; playOn(boss, BOSS_MOVES, 'die'); shakeT = 1; for (let k = 0; k < 6; k++) later(() => { const p = bossHitPoint(); burst(p.x, p.y, 40, '255,200,120', 220); flash(p.x, p.y, '255,180,90', 1, 120, 0.3); }, k * 220); },
    heroDown() { playOn(hero, HERO_MOVES, 'down'); playOn(boss, BOSS_MOVES, 'roar'); },
    heroWin() { playOn(hero, HERO_MOVES, 'win'); },
    reset() { clearTimers(); reset(); time = 0; running = true; last = 0; fit(); cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); },
    pause() { running = false; cancelAnimationFrame(raf); clearTimers(); },
    fit,
    pos(who = 'boss') { return who === 'boss' ? { x: boss.x - 20, y: FLOOR - BH * 0.6, W, H } : { x: hero.x, y: FLOOR - HH * 1.1, W, H }; },
    attacking: () => !!attack,
  };
}

/** 직업 고르기 화면용: 한 직업의 서 있는 모습을 작은 캔버스에 */
export function portrait(cls, canvas) {
  setFrame(W, H);
  const h = makeHero(cls);
  h.pose = copy(HG, blank());
  paint(h, HH, 80, 192, false);
  canvas.width = 120; canvas.height = 110;
  const g = canvas.getContext('2d'); g.imageSmoothingEnabled = false;
  g.drawImage(h.cv, 20, 92, 120, 110, 0, 0, 120, 110);
}

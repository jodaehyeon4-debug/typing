// @ts-check
// 타다닥! 낱말 격투 — 도트 스프라이트 격투장
// 캐릭터·무대는 미리 그린 원안을 1:1 도트로 다듬은 그림. 빛(초롱·노을·창문), 날씨, 섬광, 잔상, 흔들림은
// pixelcore 규칙대로 실행 중에 계산한다: 화면은 정수배로만 키우고, 움직임은 정수 px, 빛은 따로 더하기 합성.
// mountArena(canvas) → { attack, superArt, parry, enemyCombo, ko, lose, spawn, win, reset, pause, pos, state, hooks, setRoster }
import { SPR } from './sprites.js?v=17';

const W = 384, H = 216;
const BASE = new URL('../assets/px/', import.meta.url).href;
const GRAV = 900, LEFT = 26, RIGHT = W - 26;

import { drawCutin, CUT_LEN } from './cutin.js?v=17';
import { ROSTER } from './roster.js?v=17';
export { ROSTER };

// 무대: 바닥 높이, 빛(위치·색·세기), 날씨
const STAGES = [
  { bg: 'school', floor: 204, key: '255,170,110', keyX: 107, lights: [[107, 57, 120, '255,150,80', 0.16]], weather: 'petal', windows: true },
  { bg: 'pavilion', floor: 199, key: '255,140,70', keyX: 214, lights: [[214, 63, 140, '255,140,60', 0.2]], weather: 'firefly' },
  { bg: 'palace', floor: 202, key: '255,150,70', keyX: 0, lights: [[74, 95, 40, '255,150,60', 0.3], [140, 95, 36, '255,150,60', 0.26], [243, 95, 36, '255,150,60', 0.26], [310, 95, 40, '255,150,60', 0.3], [34, 131, 34, '255,170,90', 0.24], [352, 131, 34, '255,170,90', 0.24]], weather: 'rain', wet: true },
];

// 동작: 자세 그림 순서(초). go=앞으로 미끄러짐(px), hit=맞히는 순간, arc=발·주먹 궤적(높이 비율)
const F = (pose, t, o = {}) => ({ pose, t, ...o });
const MOVES = {
  // 상단
  jab: [F('jabwind', 0.04), F('jabhi', 0.09, { go: 5, hit: { kind: 'high', push: 0.5 } }), F('idle2', 0.05)],
  straight: [F('jabwind', 0.05), F('punch', 0.12, { go: 10, hit: { kind: 'high', push: 1 } }), F('idle', 0.05)],
  elbow: [F('idle2', 0.05), F('elbow', 0.11, { go: 9, hit: { kind: 'high', push: 0.8 } }), F('idle2', 0.06)],
  highkick: [F('kneeup', 0.07), F('kickhi', 0.15, { go: 6, arc: 0.8, hit: { kind: 'high', push: 1.2 } }), F('kneeup', 0.05), F('idle', 0.04)],
  axe: [F('kneeup', 0.05), F('axe', 0.13), F('kick', 0.13, { go: 8, arc: 0.95, hit: { kind: 'down', big: true } }), F('idle2', 0.08)],
  spin: [F('spin', 0.09, { go: 8 }), F('kick', 0.16, { go: 4, arc: 0.7, hit: { kind: 'high', big: true, push: 1.8 } }), F('idle2', 0.08)],
  uppercut: [F('crouch', 0.06), F('upper', 0.2, { go: 6, arc: 1.0, hit: { kind: 'launch', big: true } }), F('idle2', 0.1)],
  // 하단
  lowjab: [F('crouch', 0.04), F('lowpunch', 0.1, { go: 4, hit: { kind: 'low', push: 0.5 } }), F('crouch', 0.05)],
  lowkick: [F('crouch', 0.04), F('lowkick', 0.12, { go: 5, arc: 0.12, hit: { kind: 'low', push: 0.8 } }), F('crouch', 0.06)],
  gut: [F('jabwind', 0.05), F('gut', 0.12, { go: 8, hit: { kind: 'mid', push: 0.9 } }), F('idle2', 0.06)],
  knee: [F('kneeup', 0.05), F('knee', 0.12, { go: 10, hit: { kind: 'mid', push: 1 } }), F('idle2', 0.06)],
  sweep: [F('sweepwind', 0.08), F('sweep', 0.16, { go: 6, arc: 0.08, hit: { kind: 'down', big: true } }), F('crouch', 0.08)],
  slide: [F('crouch', 0.05), F('slide', 0.22, { go: 44, hit: { kind: 'down', big: true } }), F('getup', 0.1)],
  // 공중 · 필살 · 이동
  airpunch: [F('jump', 0.08, { jump: 150 }), F('upper', 0.14, { go: 6, hit: { kind: 'mid' } }), F('fall', 0.12)],
  finisher: [F('charge', 0.3), F('special', 0.4, { fire: true }), F('idle2', 0.25)],
  dash: [F('walk1', 0.045, { go: 16, dash: true }), F('walk2', 0.045, { go: 16, dash: true }), F('walk3', 0.045, { go: 16, dash: true })],
  parry: [F('guard', 0.28)],
};
const PICK = {
  high: [['jab', 'straight', 'elbow', 'jab'], ['highkick', 'straight', 'elbow'], ['spin', 'axe', 'uppercut']],
  low: [['lowjab', 'lowkick', 'gut'], ['knee', 'gut', 'lowkick'], ['sweep', 'slide']],
};
function pickMove(n, power, level, foeAir) {
  if (foeAir) return 'airpunch';
  if (level === 'low' && n % 8 === 0) return 'sweep';
  if (level !== 'low' && n % 6 === 0) return 'uppercut';
  const set = PICK[level === 'low' ? 'low' : 'high'][Math.min(3, Math.max(1, power)) - 1];
  return set[n % set.length];
}
// 그림이 없는 자세는 비슷한 자세로
const FALLBACK = { walk1: 'idle', walk2: 'idle2', walk3: 'idle', back: 'idle2', crouch: 'idle2', jump: 'idle2', fall: 'air', jabwind: 'idle2', jabhi: 'punch', kneeup: 'idle2',
  kickhi: 'kick', spin: 'kick', axe: 'kick', elbow: 'punch', lowpunch: 'sweep', lowkick: 'sweep', sweepwind: 'sweep', knee: 'kick', gut: 'punch', lowguard: 'guard', slide: 'sweep',
  hurthi: 'hurt', hurtlo: 'hurt', stumble: 'hurt', getup: 'idle2', dizzy: 'hurt', grab: 'punch', special: 'charge' };
// 오의(필살기) 기운 색
const AURA = { c1: '140,200,255', c2: '255,190,90', c3: '160,240,255', c4: '255,110,50', c5: '255,215,90', c6: '255,150,200', c7: '90,150,255', c8: '220,240,255', c9: '255,240,80', c10: '230,40,60' };
const FX_OF = { c1: 'fx1', c2: 'fx2', c3: 'fx3', c4: 'fx4', c5: 'fx5', c6: 'fx6', c7: 'fx7', c8: 'fx8', c9: 'fx9', c10: 'fx10' };

// ---- 그림 불러오기 ----
const cache = new Map();
function img(url) {
  let p = cache.get(url);
  if (!p) { const im = new Image(); im.src = url; p = im.decode().then(() => im).catch(() => null); cache.set(url, p); }
  return p;
}
async function loadFighter(id) {
  const meta = SPR.fighters[id];
  const set = {};
  await Promise.all(Object.keys(meta).map(async p => { set[p] = { im: await img(`${BASE}f/${id}/${p}.png`), ...meta[p] }; }));
  for (const [p, alt] of Object.entries(FALLBACK)) if (!set[p]) set[p] = set[alt] || set.idle;
  const fx = SPR.fx && SPR.fx[FX_OF[id]];
  if (fx) set.fx = await Promise.all(fx.map(async (m, i) => ({ im: await img(`${BASE}fx/${FX_OF[id]}/${i}.png`), ...m })));
  return set;
}
/** 흰 실루엣(맞는 순간 번쩍) */
const whiteCache = new WeakMap();
function white(im) {
  let c = whiteCache.get(im);
  if (!c) {
    c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
    g.drawImage(im, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    whiteCache.set(im, c);
  }
  return c;
}

function makeFighter(id, set, x, dir) {
  return { id, set, x, home: x, dir, y: 0, vx: 0, vy: 0, state: 'idle', move: null, mi: 0, mt: 0, queue: [], pose: 'idle', prev: null, prevT: 0,
    combo: 0, ko: false, koNext: false, downT: 0, reactT: 0, flashT: 0, enter: 0, walk: 0, crit: false, superOn: false };
}

export async function mountArena(canvas) {
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  canvas.width = W; canvas.height = H;
  ctx.imageSmoothingEnabled = false;
  const bgs = {};
  await Promise.all(STAGES.map(async s => { bgs[s.bg] = await img(`${BASE}bg/${s.bg}.png`); }));
  const sets = {};
  const getSet = async id => (sets[id] ||= await loadFighter(id));
  let myId = 'c1', foeIds = ROSTER.filter(r => r.id !== myId).map(r => r.id);
  await getSet(myId); await getSet(foeIds[0]);

  let me, foe, stage = STAGES[0], foeIdx = 0, freeze = 0, slow = 0, dim = 0, heat = 0, time = 0, raf = 0, last = 0, acc = 0, running = false, shakeT = 0;
  const hooks = { onHit: null, onLand: null };
  const parts = [], flashes = [], ghosts = [], arcs = [], shots = [], stars = [];
  let cut = null, zoomT = 0, zoomX = W / 2, zoomY = H / 2;
  // 오의 연출: 기 모으기 → 컷신 → 기술 이름 → 연타 → 마지막 한 방(반전 화면·하얗게·충격파)
  let ougi = null, negT = 0, whiteT = 0;
  const rings = [], aura = [];
  const cuts = {};
  const cutOf = id => (cuts[id] ||= img(`${BASE}cut/${id}.png`));
  /** 필살기: 캐릭터마다 다른 기술 그림이 날아가 맞힌다 */
  function fireSpecial(f, other) {
    const fx = f.set.fx;
    const y = FLOOR() - f.set.idle.h * 0.58 - f.y;
    let x = f.x + f.dir * (reach(f, 'special') - 4);
    if (f.dir * (x - other.x) > -bodyHalf(other)) x = other.x - f.dir * (bodyHalf(other) + 12);   // 너무 붙어 있으면 상대 앞에서 시작
    flash(x, y, '255,230,160', 1, 70, 0.25); shakeT = Math.max(shakeT, 0.2);
    shots.push({ fx, ground: f.id === 'c2' || f.id === 'c8', x, y, dir: f.dir, t: 0, att: f, def: other, ko: !!other.koOnFinisher, hit: false, boom: 0 });
  }
  const weather = Array.from({ length: 90 }, (_, i) => ({ x: (i * 97) % W, y: (i * 53) % H, v: 0.6 + (i % 7) / 10, p: i * 1.7 }));
  const flash = (x, y, color, i, r, life) => flashes.push({ x, y, color, i, r, life, max: life });
  const burst = (x, y, n, dir, kind) => {
    for (let k = 0; k < n; k++) {
      const a = (kind === 'dust' ? -Math.PI / 2 : (dir > 0 ? 0 : Math.PI)) + (Math.random() - 0.5) * (kind === 'dust' ? 2.6 : 1.4);
      const sp = kind === 'dust' ? 20 + Math.random() * 60 : 110 + Math.random() * 200;
      parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: kind === 'dust' ? 0.5 + Math.random() * 0.3 : 0.12 + Math.random() * 0.2, t: 0, kind });
    }
  };
  const reset = () => {
    me = makeFighter(myId, sets[myId], 140, 1);
    foe = makeFighter(foeIds[foeIdx % foeIds.length], sets[foeIds[foeIdx % foeIds.length]], 244, -1);
    stage = STAGES[foeIdx % STAGES.length];
    parts.length = 0; flashes.length = 0; ghosts.length = 0; slow = 0; dim = 0;
  };

  const spr = (f) => f.set[f.pose] || f.set.idle;
  const reach = (f, pose) => { const s = f.set[pose] || f.set.idle; return (s.w - s.ax); };
  const bodyHalf = (f) => { const s = f.set.idle; return Math.min(s.ax, s.w - s.ax) * 0.7; };

  function setPose(f, p) { if (f.pose !== p) { f.prev = f.pose; f.prevT = 0.06; f.pose = p; } }
  function startMove(f, name) {
    const mv = MOVES[typeof name === 'object' ? name.name : name];
    const hitFrame = (MOVES[typeof name === 'object' ? name.name : name] || mv).find(fr => fr.hit);
    const other = f === me ? foe : me;
    let blocked = false;
    if (typeof name === 'object') { blocked = name.blocked; name = name.name; }
    f.nextBlocked = blocked;
    if (name !== 'dash' && name !== 'parry' && hitFrame) {
      const r = reach(f, hitFrame.pose) + (hitFrame.go || 0) + bodyHalf(other);
      if (Math.abs(other.x - f.x) > r) { f.queue.unshift({ name, blocked }); name = 'dash'; }
    }
    f.state = 'attack'; f.move = MOVES[name]; f.moveName = name; f.blocked = f.nextBlocked; f.mi = 0; f.mt = 0; f.hitDone = false;
    setPose(f, f.move[0].pose);
  }

  const world = {
    hit(att, def, h) {
      if (h.ko || (att === me && att.moveName === 'finisher' && def.koOnFinisher)) { def.koOnFinisher = false; def.koNext = true; }
      const ds = def.set.idle.h;
      const hy = FLOOR() - def.y - ds * (h.kind === 'low' ? 0.18 : h.kind === 'mid' ? 0.5 : 0.8);
      const hx = def.x - def.dir * bodyHalf(def) * 0.6;
      const big = h.big || att.crit || def.koNext;
      // 막힘: 막는 자세로 버티며 조금 밀린다
      if (att.blocked && !def.koNext && def.state !== 'air') {
        def.state = 'block'; def.reactT = 0.2; def.move = null; setPose(def, h.kind === 'low' ? 'lowguard' : 'guard'); def.vx = att.dir * 70;
        burst(hx, hy, 14, att.dir, 'block'); flash(hx, hy, '120,190,255', 0.8, 50, 0.14); freeze = Math.max(freeze, 0.05);
        if (hooks.onHit) hooks.onHit(att === me ? 'me' : 'foe', h, false, true);
        return;
      }
      if (def.koNext) { def.ko = true; def.koNext = false; def.state = 'air'; def.vy = 330; def.vx = att.dir * 150; slow = 1.1; setPose(def, 'air'); }
      else if (h.kind === 'launch' || h.kind === 'down') { def.state = 'air'; def.vy = h.kind === 'launch' ? 300 : 200; def.vx = att.dir * (h.kind === 'down' ? 140 : 40); setPose(def, 'air'); }
      else if (def.state === 'air' || def.y > 0) { def.state = 'air'; def.vy = 190; def.vx = att.dir * 30; }
      else {
        def.state = 'react'; def.reactT = big || (h.push || 0) > 1.3 ? 0.34 : 0.24;
        setPose(def, big || (h.push || 0) > 1.3 ? 'stumble' : h.kind === 'high' ? 'hurthi' : 'hurtlo');
        def.vx = att.dir * (h.push || 0.8) * 90; def.move = null; if (def === foe) def.queue.length = 0;
      }
      if ((def.x <= LEFT + 2 || def.x >= RIGHT - 2) && def.vx) att.vx = -att.dir * 60;
      def.flashT = big ? 0.07 : 0.04;
      burst(hx, hy, big ? 40 : 18, att.dir, 'spark');
      flash(hx, hy, big ? '255,214,122' : '255,255,255', big ? 1 : 0.75, big ? 90 : 55, big ? 0.28 : 0.13);
      const cmb = att === me ? Math.min(me.combo, 25) : 0;
      if (att === me && ougi && ougi.phase === 'rush') { zoomT = Math.max(zoomT, 0.16); zoomX = def.x; zoomY = hy; freeze = Math.max(freeze, 0.1); shakeT = Math.max(shakeT, 0.3); flash(hx, hy, AURA[me.id] || '255,255,255', 1, 90, 0.2); }
      freeze = Math.max(freeze, (big ? 0.15 : 0.06) + cmb * 0.004);
      stars.push({ x: hx, y: hy, t: 0, r: (big ? 26 : 14) + cmb * 0.6, n: big ? 12 : 8, seed: Math.random() * 6 });
      if (big) shakeT = Math.max(shakeT, 0.25 + cmb * 0.01);
      else if (cmb && cmb % 5 === 0) { shakeT = Math.max(shakeT, 0.18); slow = Math.max(slow, 0.12); }
      if (def.vx && att === me) def.vx *= 1 + cmb * 0.03;
      if (h.kind === 'low' || h.kind === 'down') burst(hx, FLOOR() - 3, 10, 0, 'dust');
      if (hooks.onHit) hooks.onHit(att === me ? 'me' : 'foe', h, big, false);
    },
    land(f) {
      burst(f.x, FLOOR() - 2, f.ko ? 26 : 14, 0, 'dust');
      if (f.ko) shakeT = 0.3;
      if (hooks.onLand) hooks.onLand(f === me ? 'me' : 'foe', f.ko);
    },
  };
  const FLOOR = () => stage.floor;

  function stepFighter(f, dt, other) {
    const gap = Math.abs(other.x - f.x);
    if (f.prevT > 0) f.prevT -= dt;
    // 공중
    if (f.state === 'air' || f.y > 0 || f.vy > 0) {
      f.vy -= GRAV * dt; f.y = Math.max(0, f.y + f.vy * dt);
      if (f.y <= 0 && f.vy < 0) { f.y = 0; f.vy = 0; if (f.state === 'air') { f.state = 'down'; f.downT = 0; setPose(f, 'down'); world.land(f); } }
    }
    if (f.state === 'down') {
      f.downT += dt;
      if (!f.ko && f.downT > 0.55) { f.state = 'getup'; f.reactT = 0.26; setPose(f, 'getup'); }
    }
    if (f.state === 'dizzy') { f.reactT -= dt; setPose(f, 'dizzy'); if (f.reactT <= 0) { f.state = 'idle'; } }
    if (f.state === 'getup' || f.state === 'react' || f.state === 'block') {
      f.reactT -= dt;
      if (f.reactT <= 0) { f.state = 'idle'; setPose(f, 'idle'); }
    }
    if (f.state === 'attack' && f.move) {
      const fr = f.move[f.mi];
      f.mt += dt;
      if (fr.go) { const k = Math.min(1, dt / Math.max(0.05, fr.t)); f.x += f.dir * fr.go * k; if (fr.dash && Math.random() < 0.6) ghosts.push(ghostOf(f, 0.35)); }
      if (fr.jump && f.mt === dt) { f.vy = fr.jump; f.y = 0.1; }
      if (fr.fire && f.mt === dt) fireSpecial(f, other);
      if (fr.arc && f.mt === dt) arcs.push({ f, y: fr.arc, t: 0 });
      if (fr.hit && !f.hitDone) {
        f.hitDone = true;
        const r = reach(f, fr.pose) + (fr.go || 0) + bodyHalf(other) + 8;
        if (gap <= r && other.state !== 'down' && !other.gone) world.hit(f, other, fr.hit);
      }
      if (f.mt >= fr.t) {
        f.mt = 0; f.mi++; f.hitDone = false;
        if (f.mi >= f.move.length) { f.move = null; f.state = 'idle'; setPose(f, 'idle'); }
        else setPose(f, f.move[f.mi].pose);
      }
    }
    if (f.state === 'win') setPose(f, 'win');
    if (f.state === 'idle') {
      if (f.queue.length && !other.gone) startMove(f, f.queue.shift());
      else {
        const ideal = reach(f, 'punch') + bodyHalf(other) - 4;
        const d = gap - ideal;
        let mv = 0;
        if (f.enter > 0) { f.x += f.dir * 80 * dt; if (f.dir < 0 ? f.x <= f.home : f.x >= f.home) f.enter = 0; mv = 1; }
        else if (Math.abs(d) > 4) { mv = Math.sign(d) * 42; f.x += f.dir * mv * dt; }
        f.walk += mv ? dt : 0;
        if (f.guard && !mv) setPose(f, f.guard === 'low' ? 'lowguard' : 'guard');
        else if (mv) {
          // 걷기: 앞으로는 세 걸음 그림을 돌리고, 물러날 때는 뒷걸음 자세
          const fwd = mv > 0 || f.enter > 0;
          const cyc = ['walk1', 'walk2', 'walk3', 'walk2'];
          setPose(f, fwd ? cyc[Math.floor(f.walk / 0.1) % 4] : (Math.floor(f.walk / 0.16) % 2 ? 'back' : 'idle2'));
        } else {
          // 숨쉬기: 두 자세를 번갈아 (오락실 격투게임처럼 또박또박)
          const beat = Math.floor((time + (f.dir > 0 ? 0 : 0.17)) / 0.32) % 2;
          setPose(f, beat ? 'idle2' : 'idle');
        }
      }
    }
    if (f.vx) { f.x += f.vx * dt; f.vx *= Math.pow(0.0008, dt); if (Math.abs(f.vx) < 2) f.vx = 0; }
    f.x = Math.max(LEFT, Math.min(RIGHT, f.x));
    if (f.flashT > 0) f.flashT -= dt;
  }
  const ghostOf = (f, a) => ({ s: spr(f), x: f.x, y: f.y, dir: f.dir, a });

  function step(dt) {
    time += dt;
    for (const f of flashes) f.life -= dt;
    for (let i = flashes.length - 1; i >= 0; i--) if (flashes[i].life <= 0) flashes.splice(i, 1);
    stepWeather(dt);
    if (shakeT > 0) shakeT -= dt;
    if (cut) { cut.t += dt; if (cut.t >= CUT_LEN) cut = null; }
    if (negT > 0) negT -= dt;
    if (whiteT > 0) whiteT -= dt;
    for (const r of rings) r.t += dt;
    while (rings.length && rings[0].t > 0.7) rings.shift();
    if (ougi) {
      ougi.t += dt;
      // 기운 알갱이: 몸 쪽으로 빨려 들어간다
      if (ougi.phase === 'charge' || ougi.phase === 'rush') for (let k = 0; k < 3; k++) { const a = Math.random() * Math.PI * 2, r = 60 + Math.random() * 60; aura.push({ x: me.x + Math.cos(a) * r, y: FLOOR() - me.set.idle.h * 0.55 + Math.sin(a) * r * 0.7, t: 0 }); }
      for (const p of aura) { p.t += dt; const tx = me.x, ty = FLOOR() - me.set.idle.h * 0.55; p.x += (tx - p.x) * Math.min(1, dt * 6); p.y += (ty - p.y) * Math.min(1, dt * 6); }
      while (aura.length && aura[0].t > 0.45) aura.shift();
      if (ougi.phase === 'charge') {
        setPose(me, Math.floor(ougi.t / 0.12) % 2 ? 'charge' : 'special');
        shakeT = Math.max(shakeT, 0.05 + ougi.t * 0.25);
        if (ougi.t >= 0.95) { ougi.phase = 'cut'; ougi.t = 0; cut = { t: 0, img: ougi.cutImg }; flash(me.x, FLOOR() - 60, '255,255,255', 1, 200, 0.2); if (hooks.onOugi) hooks.onOugi('cut'); }
      } else if (ougi.phase === 'cut') {
        if (ougi.t >= CUT_LEN) { ougi.phase = 'title'; ougi.t = 0; if (hooks.onOugi) hooks.onOugi('title'); }
      } else if (ougi.phase === 'title') {
        if (ougi.t >= 0.6) { ougi.phase = 'rush'; ougi.t = 0; setPose(me, 'idle2'); me.state = 'idle'; }
      } else if (ougi.phase === 'rush' && !me.superOn && me.state === 'idle') { ougi = null; aura.length = 0; }
      if (ougi && ougi.phase !== 'rush') { dim += (1 - dim) * Math.min(1, dt * 8); for (const g of ghosts) g.a -= dt * 2.4; return; }
    }
    if (zoomT > 0) zoomT -= dt;
    for (const st of stars) st.t += dt;
    while (stars.length && stars[0].t > 0.12) stars.shift();
    if (freeze > 0) { freeze -= dt; return; }
    let d = dt;
    if (slow > 0) { slow -= dt; d = dt * 0.3; }
    stepFighter(me, d, foe); stepFighter(foe, d, me);
    for (const p of parts) { p.t += d; p.x += p.vx * d; p.y += p.vy * d; p.vy += (p.kind === 'dust' ? 60 : 300) * d; p.vx *= Math.pow(p.kind === 'dust' ? 0.05 : 0.02, d); }
    for (let i = parts.length - 1; i >= 0; i--) if (parts[i].t >= parts[i].life) parts.splice(i, 1);
    dim += ((me.superOn ? 1 : 0) - dim) * Math.min(1, d * 10);
    if (me.superOn && me.state === 'attack' && Math.random() < 0.5) ghosts.push(ghostOf(me, 0.45));
    if (me.superOn && me.state === 'idle' && !me.queue.length) me.superOn = false;
    for (const a of arcs) a.t += d;
    while (arcs.length && arcs[0].t > 0.14) arcs.shift();
    for (const sh of shots) {
      sh.t += d;
      if (!sh.hit) {
        sh.x += sh.dir * 380 * d;
        if (Math.random() < 0.7) burst(sh.x - sh.dir * 20, sh.y + (Math.random() - 0.5) * 30, 2, sh.dir, 'spark');
        if (sh.dir * (sh.x - sh.def.x) >= -(bodyHalf(sh.def) + 6)) {
          sh.hit = true; sh.boom = 0.5; sh.x = sh.def.x;
          sh.att.blocked = false;
          world.hit(sh.att, sh.def, { kind: 'launch', big: true, ko: sh.ko });
          // 마지막 한 방: 화면을 2배로 당겨(정수배라 도트가 그대로) 맞는 순간을 크게
          zoomT = 1.0; zoomX = sh.def.x; zoomY = FLOOR() - sh.def.set.idle.h * 0.6; slow = Math.max(slow, 1.1); shakeT = 0.9;
          negT = 0.18; whiteT = 0.28; freeze = Math.max(freeze, 0.12);
          const col = AURA[sh.att.id] || '255,220,140';
          for (let k = 0; k < 4; k++) rings.push({ x: sh.def.x, y: zoomY, t: -k * 0.07, col });
          for (let k = 0; k < 3; k++) burst(sh.def.x, zoomY, 50, sh.dir, 'spark');
          burst(sh.def.x, FLOOR() - 3, 40, 0, 'dust');
          if (hooks.onOugi) hooks.onOugi('impact');
        }
      } else sh.boom -= d;
    }
    for (let i = shots.length - 1; i >= 0; i--) if (shots[i].hit && shots[i].boom <= 0) shots.splice(i, 1);
    // 오의 막바지: 마지막 기술이 터지면 끝
    for (const g of ghosts) g.a -= d * 2.4;
    while (ghosts.length && ghosts[0].a <= 0) ghosts.shift();
  }
  function stepWeather(dt) {
    for (const r of weather) {
      if (stage.weather === 'rain') { r.y += 330 * r.v * dt; r.x -= 40 * r.v * dt; if (r.y > H) { r.y -= H + 10; r.x = Math.random() * W; } }
      else if (stage.weather === 'petal') { r.y += 18 * r.v * dt; r.x += (12 + Math.sin(time * 2 + r.p) * 14) * dt; if (r.y > H) { r.y = -4; r.x = Math.random() * W; } }
      else { r.x += Math.sin(time * 0.7 + r.p) * 6 * dt; r.y += Math.cos(time * 0.9 + r.p) * 5 * dt; }
      if (r.x < 0) r.x += W; if (r.x > W) r.x -= W;
    }
  }

  // ---- 그리기 ----
  function drawSprite(s, x, y, dir, alpha = 1, whiteOut = false) {
    if (!s || !s.im) return;
    const im = whiteOut ? white(s.im) : s.im;
    const dx = Math.round(dir > 0 ? x - s.ax : x - (s.w - s.ax));
    const dy = Math.round(FLOOR() - s.h - (s.lift || 0) - y);
    ctx.globalAlpha = alpha;
    if (dir > 0) ctx.drawImage(im, dx, dy);
    else { ctx.save(); ctx.translate(dx + s.w, dy); ctx.scale(-1, 1); ctx.drawImage(im, 0, 0); ctx.restore(); }
    ctx.globalAlpha = 1;
  }
  function drawFighter(f) {
    if (f.gone) return;
    const s = spr(f);
    const dy = f.move && f.move[f.mi] && f.move[f.mi].dy ? -f.move[f.mi].dy : 0;
    // 자세가 바뀐 직후 앞 자세를 살짝 겹쳐 움직임이 이어 보이게
    if (f.prev && f.prevT > 0 && f.state === 'attack') drawSprite(f.set[f.prev], f.x, f.y, f.dir, 0.35 * (f.prevT / 0.06));
    drawSprite(s, f.x, f.y + dy, f.dir, 1, f.flashT > 0);
  }

  function draw() {
    ctx.save();
    if (zoomT > 0) {
      const ox = Math.max(0, Math.min(W / 2, Math.round(zoomX - W / 4))), oy = Math.max(0, Math.min(H / 2, Math.round(zoomY - H / 4)));
      ctx.scale(2, 2); ctx.translate(-ox, -oy);
    }
    if (shakeT > 0) ctx.translate(Math.round((Math.random() - 0.5) * 6 * shakeT * 4), Math.round((Math.random() - 0.5) * 4 * shakeT * 4));
    ctx.globalCompositeOperation = 'source-over';
    const bg = bgs[stage.bg];
    if (bg) ctx.drawImage(bg, 0, 0, W, H); else { ctx.fillStyle = '#1c2244'; ctx.fillRect(0, 0, W, H); }
    // 무대 빛 (깜박임) — 더하기 합성
    const fl = 1 + Math.sin(time * 23) * 0.05 + Math.sin(time * 7.1) * 0.05;
    ctx.globalCompositeOperation = 'lighter';
    for (const [x, y, r, c, a] of stage.lights) glow(x, y, r * fl, c, a * fl * (1 - dim * 0.7) * (1 + heat * 0.4));
    ctx.globalCompositeOperation = 'source-over';
    // 젖은 바닥 반사
    if (stage.wet) {
      ctx.save(); ctx.beginPath(); ctx.rect(0, FLOOR(), W, H - FLOOR()); ctx.clip();
      for (const f of [foe, me]) {
        const s = spr(f); if (!s || f.gone) continue;
        ctx.globalAlpha = 0.18; ctx.save();
        ctx.translate(Math.round(f.dir > 0 ? f.x - s.ax : f.x + s.ax), FLOOR() * 2 + Math.round(f.y) - (s.lift || 0)); ctx.scale(f.dir, -1);
        ctx.drawImage(s.im, 0, 0); ctx.restore();
      }
      ctx.restore(); ctx.globalAlpha = 1;
    }
    // 그림자
    for (const f of [me, foe]) {
      if (f.gone) continue;
      const k = Math.max(0.3, 1 - f.y / 120), r = f.set.idle.w * 0.42;
      ctx.fillStyle = `rgba(5,4,12,${0.42 * k})`; ctx.beginPath(); ctx.ellipse(Math.round(f.x), FLOOR(), r * k, 3.5, 0, 0, Math.PI * 2); ctx.fill();
    }
    for (const g of ghosts) drawSprite(g.s, g.x, g.y, g.dir, Math.max(0, g.a) * 0.8);
    const order = me.state === 'attack' ? [foe, me] : [me, foe];
    for (const f of order) drawFighter(f);
    // 무대 빛이 몸에 닿는 쪽 (따뜻한 테두리) — 몸 위에만 살짝
    ctx.globalCompositeOperation = 'lighter';
    for (const f of [me, foe]) if (!f.gone) glow(f.x + (stage.keyX < f.x ? -12 : 12), FLOOR() - f.set.idle.h * 0.6 - f.y, 34, stage.key, 0.06);
    ctx.globalCompositeOperation = 'source-over';
    drawArcs(); drawShots(); drawStars();
    drawWeather();
    // 불꽃·먼지
    for (const p of parts) {
      const k = 1 - p.t / p.life;
      if (p.kind === 'dust') { ctx.fillStyle = `rgba(170,160,150,${0.6 * k})`; ctx.fillRect(Math.round(p.x), Math.round(p.y), 3, 2); }
      else if (p.kind === 'block') { ctx.fillStyle = k > 0.5 ? '#e8f6ff' : '#78bfff'; ctx.fillRect(Math.round(p.x), Math.round(p.y), 2, 1); }
      else { ctx.fillStyle = k > 0.6 ? '#ffffff' : k > 0.3 ? '#ffe48a' : '#ff8a3a'; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.vx > 0 ? 3 : -3, 1); ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1); }
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const f of flashes) glow(f.x, f.y, f.r, f.color, f.i * (f.life / f.max));
    ctx.globalCompositeOperation = 'source-over';
    // 필살기: 어두워지고 나에게만 조명
    if (dim > 0.02) {
      ctx.fillStyle = `rgba(4,3,10,${(ougi && ougi.phase !== 'rush' ? 0.86 : 0.62) * dim})`; ctx.fillRect(-8, -8, W + 16, H + 16);
      ctx.globalCompositeOperation = 'lighter';
      glow(me.x, FLOOR() - me.set.idle.h * 0.6 - me.y, 110, '255,190,110', 0.5 * dim);
      ctx.globalCompositeOperation = 'source-over';
      for (const g of ghosts) drawSprite(g.s, g.x, g.y, g.dir, Math.max(0, g.a) * 0.8);
      drawFighter(foe); drawFighter(me);
    }
    // 오의 기운: 몸에서 솟는 빛기둥과 빨려드는 알갱이
    if (ougi || aura.length) {
      const col = AURA[me.id] || '255,220,140';
      ctx.globalCompositeOperation = 'lighter';
      const k = ougi && ougi.phase === 'charge' ? Math.min(1, ougi.t / 0.6) : 0.6;
      const px = Math.round(me.x), hgt = me.set.idle.h;
      const g = ctx.createLinearGradient(px - 22, 0, px + 22, 0);
      g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(0.5, `rgba(${col},${0.55 * k})`); g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g; ctx.fillRect(px - 22, 0, 44, FLOOR());
      glow(px, FLOOR() - hgt * 0.55, 70 + 20 * Math.sin(time * 30), col, 0.5 * k);
      for (const p of aura) { ctx.fillStyle = `rgba(${col},${1 - p.t / 0.45})`; ctx.fillRect(Math.round(p.x), Math.round(p.y), 2, 2); }
      ctx.globalCompositeOperation = 'source-over';
      if (ougi && ougi.phase !== 'rush') drawFighter(me);
    }
    for (const r of rings) {
      if (r.t < 0) continue;
      const rr = 10 + r.t * 420, a = Math.max(0, 1 - r.t / 0.7);
      ctx.strokeStyle = `rgba(${r.col},${a})`; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(Math.round(r.x), Math.round(r.y), rr, rr * 0.6, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
    // 반전 화면: 검은 바탕에 하얀 실루엣 (맞는 찰나)
    if (negT > 0) {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
      for (const f of [me, foe]) { const s = spr(f); if (s && s.im) drawSprite(s, f.x, f.y, f.dir, 1, true); }
      for (const r of rings) if (r.t >= 0) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(Math.round(r.x), Math.round(r.y), 10 + r.t * 420, (10 + r.t * 420) * 0.6, 0, 0, Math.PI * 2); ctx.stroke(); }
    } else if (whiteT > 0) { ctx.fillStyle = `rgba(255,255,255,${Math.min(1, whiteT / 0.28)})`; ctx.fillRect(0, 0, W, H); }
    drawCutin(ctx, cut, W, H, AURA[me.id]);
  }
  function drawStars() {
    // 맞는 자리에 번쩍이는 별: 세 박자로 커졌다 사라짐
    ctx.globalCompositeOperation = 'lighter';
    for (const st of stars) {
      const k = st.t / 0.12, r = st.r * (0.5 + k);
      ctx.strokeStyle = `rgba(255,${k < 0.5 ? 255 : 220},${k < 0.5 ? 255 : 140},${1 - k})`; ctx.lineWidth = k < 0.4 ? 2 : 1;
      ctx.beginPath();
      for (let i = 0; i < st.n; i++) {
        const a = st.seed + i / st.n * Math.PI * 2, l = r * (i % 2 ? 0.55 : 1);
        ctx.moveTo(Math.round(st.x + Math.cos(a) * r * 0.25), Math.round(st.y + Math.sin(a) * r * 0.25));
        ctx.lineTo(Math.round(st.x + Math.cos(a) * l), Math.round(st.y + Math.sin(a) * l));
      }
      ctx.stroke();
      if (k < 0.34) { ctx.fillStyle = '#fff'; ctx.fillRect(Math.round(st.x) - 3, Math.round(st.y) - 3, 6, 6); }
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  function drawArcs() {
    ctx.globalCompositeOperation = 'lighter';
    for (const a of arcs) {
      const f = a.f, k = 1 - a.t / 0.14, s = f.set.idle;
      const cx = f.x + f.dir * s.w * 0.35, cy = FLOOR() - s.h * a.y - f.y, r = s.h * 0.42;
      ctx.strokeStyle = `rgba(255,255,255,${0.75 * k})`; ctx.lineWidth = 2;
      ctx.beginPath();
      if (f.dir > 0) ctx.arc(cx, cy, r, -1.1, 0.5); else ctx.arc(cx, cy, r, Math.PI - 0.5, Math.PI + 1.1);
      ctx.stroke();
      ctx.strokeStyle = `rgba(255,220,150,${0.4 * k})`; ctx.lineWidth = 4;
      ctx.beginPath();
      if (f.dir > 0) ctx.arc(cx, cy, r - 3, -0.7, 0.3); else ctx.arc(cx, cy, r - 3, Math.PI - 0.3, Math.PI + 0.7);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  function drawShots() {
    for (const sh of shots) {
      const fx = sh.fx;
      if (!fx || !fx.length) { ctx.globalCompositeOperation = 'lighter'; glow(sh.x, sh.y, sh.hit ? 60 : 26, '255,220,140', sh.hit ? sh.boom * 3 : 0.8); ctx.globalCompositeOperation = 'source-over'; continue; }
      // 앞 세 장은 날아가는 모습, 나머지는 터지는 모습
      const travel = fx.slice(0, Math.min(3, fx.length - 1)), boom = fx.slice(travel.length);
      const fr = sh.hit ? boom[Math.min(boom.length - 1, Math.floor((0.32 - sh.boom) / 0.32 * boom.length))] : travel[Math.min(travel.length - 1, Math.floor(sh.t / 0.08))];
      if (!fr || !fr.im) continue;
      const x = Math.round(sh.x - fr.w / 2), y = Math.round(sh.ground ? FLOOR() - fr.h + 2 : sh.y - fr.h / 2);
      // 오의 기술 그림은 2배(정수배)로, 뒤에 잔상 세 장
      const z = 2, ww = fr.w * z, hh = fr.h * z;
      const bx = Math.round(sh.x - ww / 2), by = Math.round(sh.ground ? FLOOR() - hh + 4 : sh.y - hh / 2);
      const blit = (xx, a) => { ctx.globalAlpha = a; if (sh.dir > 0) ctx.drawImage(fr.im, xx, by, ww, hh); else { ctx.save(); ctx.translate(xx + ww, by); ctx.scale(-1, 1); ctx.drawImage(fr.im, 0, 0, ww, hh); ctx.restore(); } };
      if (!sh.hit) for (let k = 3; k >= 1; k--) blit(bx - sh.dir * k * 18, 0.18 * (4 - k));
      blit(bx, sh.hit ? Math.min(1, sh.boom * 4) : 1);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'lighter'; glow(sh.x, sh.y, fr.h * 1.4, AURA[sh.att.id] || '255,230,170', 0.45); ctx.globalCompositeOperation = 'source-over';
    }
  }
  function drawWeather() {
    if (stage.weather === 'rain') {
      ctx.strokeStyle = 'rgba(170,184,235,0.35)'; ctx.lineWidth = 1; ctx.beginPath();
      for (const r of weather) { ctx.moveTo(Math.round(r.x) + 0.5, Math.round(r.y)); ctx.lineTo(Math.round(r.x - 1) + 0.5, Math.round(r.y + 5)); }
      ctx.stroke();
    } else if (stage.weather === 'petal') {
      for (let i = 0; i < 40; i++) { const r = weather[i]; ctx.fillStyle = i % 3 ? '#ffc0d4' : '#ff9ab8'; ctx.fillRect(Math.round(r.x), Math.round(r.y), 2, 1 + (Math.sin(time * 6 + r.p) > 0 ? 1 : 0)); }
    } else {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 22; i++) { const r = weather[i]; const a = 0.5 + Math.sin(time * 3 + r.p) * 0.5; if (r.y < 60 || r.y > 200) continue; ctx.fillStyle = `rgba(255,230,120,${a * 0.8})`; ctx.fillRect(Math.round(r.x), Math.round(r.y), 1, 1); glow(r.x, r.y, 5, '255,220,100', a * 0.25); }
      ctx.globalCompositeOperation = 'source-over';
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
    ROSTER,
    /** 내 캐릭터를 고르고 상대 순서를 정한다 (판 시작 전에) */
    async setRoster(id) {
      myId = SPR.fighters[id] ? id : 'c1';
      foeIds = ROSTER.filter(r => r.id !== myId).map(r => r.id);
      await getSet(myId); await getSet(foeIds[0]);
      getSet(foeIds[1]); getSet(foeIds[2]);
    },
    foeName(i) { const id = foeIds[i % foeIds.length]; return (ROSTER.find(r => r.id === id) || ROSTER[0]).name; },
    /** level: 'high' 상단 | 'low' 하단, blocked: 상대가 그 높이를 막고 있음 */
    attack(power = 1, crit = false, level = 'high', blocked = false) {
      if (foe.ko || me.ko) return null;
      me.combo++;
      const name = pickMove(me.combo, power, level, !blocked && (foe.state === 'air' || foe.y > 0));
      if (me.queue.length < 2) me.queue.push({ name, blocked });
      me.crit = crit;
      return name;
    },
    superArt(ko = false) {
      ougi = { phase: 'charge', t: 0, cutImg: null };
      cutOf(me.id).then(im => { if (ougi) ougi.cutImg = im; });
      me.queue.length = 0; me.move = null; me.state = 'idle';
      foe.queue.length = 0; foe.guard = null;
      me.queue.push('jab', 'gut', 'lowkick', 'elbow', 'knee', 'highkick', 'finisher');
      me.superOn = true; me.crit = true;
      if (ko) foe.koOnFinisher = true;
    },
    comboReset() { me.combo = 0; },
    parry() {
      me.queue.length = 0; me.state = 'attack'; me.move = MOVES.parry; me.moveName = 'parry'; me.mi = 0; me.mt = 0; setPose(me, 'guard');
      foe.queue.length = 0; foe.move = null; foe.state = 'react'; foe.reactT = 0.3; setPose(foe, 'hurt'); foe.vx = foe.dir * -60;
      flash(me.x + me.dir * 26, FLOOR() - me.set.idle.h * 0.8, '160,220,255', 1, 90, 0.25); freeze = 0.12;
      burst(me.x + me.dir * 26, FLOOR() - me.set.idle.h * 0.8, 26, me.dir, 'spark');
    },
    enemyCombo(n = 2, level = 'high') {
      if (foe.ko) return;
      const pool = level === 'low' ? ['lowjab', 'lowkick', 'gut', 'knee'] : ['jab', 'straight', 'elbow', 'highkick'];
      foe.queue.length = 0; foe.guard = null;
      for (let i = 0; i < n; i++) foe.queue.push(pool[Math.floor(Math.random() * pool.length)]);
      me.combo = 0;
    },
    /** 상대가 막는 높이 ('high' | 'low' | null) */
    setGuard(level) { foe.guard = level; },
    dizzy(sec = 1.2) { if (foe.state === 'idle' || foe.state === 'react') { foe.state = 'dizzy'; foe.reactT = sec; foe.queue.length = 0; foe.guard = null; } },
    ko() { foe.koNext = true; foe.guard = null; if (!me.queue.length && me.state !== 'attack') me.queue.push('spin'); },
    lose() { me.koNext = true; foe.queue.length = 0; foe.guard = null; foe.queue.push('spin'); },
    spawn(i) {
      foeIdx = i;
      const id = foeIds[i % foeIds.length];
      const go = () => {
        foe = makeFighter(id, sets[id], W + 40, -1); foe.home = 244; foe.enter = 1;
        stage = STAGES[i % STAGES.length];
        me.queue.length = 0; me.combo = 0; me.ko = false;
        if (me.state === 'win') { me.state = 'idle'; setPose(me, 'idle'); }
        me.x = 140;
      };
      if (sets[id]) go(); else getSet(id).then(go);
      getSet(foeIds[(i + 1) % foeIds.length]);
    },
    win() { me.state = 'win'; me.queue.length = 0; me.move = null; setPose(me, 'win'); },
    hitstop(ms) { freeze = Math.max(freeze, ms / 1000); },
    setHeat(v) { heat = v; },
    reset() { foeIdx = 0; reset(); time = 0; running = true; last = 0; fit(); cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); },
    pause() { running = false; cancelAnimationFrame(raf); },
    fit,
    pos(who = 'foe') { const f = who === 'me' ? me : foe; return { x: f.x, y: FLOOR() - f.set.idle.h * 0.75 - f.y, W, H }; },
    state(who = 'foe') { return (who === 'me' ? me : foe).state; },
  };
  return api;
}

/** 캐릭터 고르기 화면용: 대기 자세 그림 주소 */
export const portraitURL = (id) => `${BASE}f/${id}/idle.png`;

// @ts-check
// 타다닥! 낱말 격투 — 달밤의 궁궐 마당, 젖은 돌바닥, 붉은 초롱 둘, 두 파이터 (pixelcore, 빛은 엔진이 계산)
// mountArena(canvas) → { attack, enemyAttack, ko, spawn, hitstop, setHeat, ready }
// index.html(검사용 페이지)은 #view 캔버스에 바로 띄운다.
import plan from './plan.json' with { type: 'json' };
import {
  createApp, setFrame, withUrlEnv, STEP, bakeScene, blockoutScene, buildPalette, registerPalette, hexToLinear,
  createWind, createLife, createBiped, rampFrom, createParticles, createWeather,
  shapeOf, formOf, materialOf, paintSurface,
} from './engine/pixelcore.js?v=3';
import { MOVES, REACT, GUARD, sample, mix, blank, copy, pickMove } from './moves.js?v=3';

const [W, H] = plan.size;
setFrame(W, H);
const FLOOR = 198;                    // 발이 닿는 줄 (px)
const FH = 92;                        // 파이터 키 (px)

// ---- 램프 (어두움 → 밝음) ----------------------------------------------------------------------------------------
const SKIN = rampFrom([0x2a160e, 0x6a3c28, 0xa8704e, 0xd8a47e, 0xf4d6b6], 6);
const HAIR = rampFrom([0x08070a, 0x1c1618, 0x332628, 0x4c3a36], 4);
const OUT = 0x07060a;
// 나: 흰 도복 + 붉은 띠
const GI = rampFrom([0x3a3e4c, 0x7c8494, 0xb8c0cc, 0xe6eaf0, 0xffffff], 6);
const RED = rampFrom([0x3a0a0c, 0x8a1a1c, 0xd8342c, 0xff7a5a], 5);
// 상대 다섯 (라운드마다 바뀜)
const FOES = [
  { name: 'blue', top: rampFrom([0x0c1430, 0x1c3474, 0x3060c0, 0x6c9cf0, 0xb4d0ff], 6), legs: rampFrom([0x0a0c14, 0x1a2034, 0x30384e], 5), build: 1.1 },
  { name: 'ninja', top: rampFrom([0x08080c, 0x16161e, 0x2a2a36, 0x46465a, 0x6a6a84], 6), legs: rampFrom([0x060608, 0x121218, 0x22222c], 5), build: 0.95 },
  { name: 'ssireum', top: rampFrom([0x3a2414, 0x7a4c2c, 0xb88050, 0xe0b080, 0xf8dcb4], 6), legs: rampFrom([0x24140c, 0x5a2a18, 0x8a4424], 5), build: 1.3 },
  { name: 'steel', top: rampFrom([0x1c2024, 0x3c444c, 0x68747e, 0x9eaab4, 0xd8e2ea], 6), legs: rampFrom([0x101214, 0x262a30, 0x40464e], 5), build: 1.15 },
  { name: 'gold', top: rampFrom([0x3a2404, 0x8a5c0c, 0xd8a01c, 0xffd858, 0xfff4b0], 6), legs: rampFrom([0x1a0c04, 0x4a2008, 0x7a3a0c], 5), build: 1.1 }
];
const SPARK = rampFrom([0xff5a1a, 0xffb43c, 0xffec9a, 0xffffff], 4);
const B = blockoutScene(plan, { view: [W, H], figures: false, paint: { shapeOf, formOf, materialOf, paintSurface } });
registerPalette('plan', buildPalette({ colors: B.colors, ramps: [SKIN, HAIR, GI, RED, SPARK, ...FOES.flatMap((f) => [f.top, f.legs])] }));
const ENV = withUrlEnv(B.stack.apply({ ...B.env, palette: 'plan', bloom: { halo: 0 }, lights: { dither: 0.02 } }));
const LAMPS = B.lamps.map((l, i) => ({ name: `lamp${i + 1}`, ...l, color: hexToLinear(l.color), kind: 'point', important: i < 2 }));

// ---- 파이터 -------------------------------------------------------------------------------------------------------
const BLEND = 0.07;          // 동작이 바뀔 때 이어 붙이는 시간(초): 튀지 않게
const GRAV = 900;            // 공중 중력 px/s²
const LEFT = 30, RIGHT = W - 30;

function makeFighter(o) {
  const band = o.band;
  const R = createBiped({ H: FH, head: 0.23, build: o.build ?? 1, skin: SKIN, top: o.top, legs: o.legs, hair: HAIR, outline: OUT,
    belt: true, folds: 3, hem: 0.4, brow: HAIR[0], face: true, name: o.name, smooth: true,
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
      const ideal = FH * 0.95, d = gap - ideal;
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

function drawFighter(r, f) {
  if (f.gone) return;
  const p = f.R.pose, q = f.pose;
  p.legs = f.state === 'down' ? 'sit' : 'free';
  p.turn = f.dir;
  for (let i = 0; i < 4; i++) { p.hands[i] = q.h[i] * FH; p.feet[i] = q.f[i] * FH; }
  if (f.state === 'down') { p.feet[0] = p.feet[1] = p.feet[2] = p.feet[3] = NaN; }
  p.feet[1] = Math.max(0, p.feet[1]); p.feet[3] = Math.max(0, p.feet[3]);
  p.bow = q.bow; p.lean = q.lean; p.nod = q.nod; p.crouch = q.cr * FH; p.air = q.air * FH + f.y;
  p.blink = f.state === 'react' || f.state === 'air' || f.state === 'down' ? 1 : 0;
  f.R.build();
  f.R.draw(r, Math.round(f.x), FLOOR);
}

// ---- 장면 --------------------------------------------------------------------------------------------------------
/** @param {HTMLCanvasElement} canvas */
export async function mountArena(canvas, opts = {}) {
  let me, foe, foeIdx = 0, life, ps, SP, DUST, flashes = [], freeze = 0, time = 0, heat = 0, slow = 0, dim = 0;
  const hooks = { onHit: null };
  const reset = () => {
    me = makeFighter({ x: 140, dir: 1, top: GI, legs: GI, name: 'me', band: RED });
    foe = makeFighter({ x: 244, dir: -1, ...FOES[foeIdx % FOES.length] });
    flashes = []; slow = 0; dim = 0;
  };
  const flash = (x, y, color, i, rad, life) => flashes.push({ x, y, color: hexToLinear(color), i, r: rad, life, max: life });

  // 타격 판정 — 맞는 쪽 반응, 불꽃, 섬광, 멈춤
  const world = {
    hit(att, def, h, clip) {
      const hy = FLOOR - def.y - FH * (h.kind === 'low' ? 0.18 : h.kind === 'mid' ? 0.5 : 0.78);
      const hx = def.x - def.dir * FH * 0.12;
      const big = h.big || att.crit || def.koNext;
      if (def.blocking) {
        play(def, REACT.block, 'react'); def.vx = -def.dir * 90;
        ps.burst(SP, hx, hy, 8, att.dir > 0 ? 0 : 180); flash(hx, hy, 0x9fd8ff, 1, 60, 0.1); freeze = 0.05; return;
      }
      // 반응
      if (def.koNext) {
        def.ko = true; def.koNext = false; def.state = 'air'; def.vy = 330; def.vx = att.dir * 150; slow = 1.1;
      } else if (h.kind === 'launch' || h.kind === 'down') {
        def.state = 'air'; def.vy = h.kind === 'launch' ? 300 : 200; def.vx = att.dir * (h.kind === 'down' ? 140 : 40);
      } else if (def.state === 'air' || def.y > 0) {
        def.state = 'air'; def.vy = 190; def.vx = att.dir * 30;          // 공중 추가타: 다시 띄움
      } else {
        play(def, REACT[h.kind] || REACT.high, 'react'); def.vx = att.dir * (h.push || 0.08) * FH * 9;
      }
      // 벽에 몰리면 때린 쪽이 밀려남
      if ((def.x <= LEFT + 2 || def.x >= RIGHT - 2) && def.vx) { att.vx = -att.dir * 60; }
      const n = big ? 46 : 20;
      ps.burst(SP, hx, hy, n, att.dir > 0 ? 0 : 180);
      flash(hx, hy, big ? 0xffd27a : 0xffffff, big ? 3 : 1.6, big ? 150 : 90, big ? 0.3 : 0.14);
      freeze = Math.max(freeze, big ? 0.13 : 0.06);
      if (hooks.onHit) hooks.onHit(att === me ? 'me' : 'foe', h, big);
    },
    land(f) {
      ps.burst(DUST, f.x, FLOOR, f.ko ? 30 : 16);
      flash(f.x, FLOOR - 4, 0xbfc4e0, 0.6, 50, 0.12);
      if (hooks.onLand) hooks.onLand(f === me ? 'me' : 'foe', f.ko);
    },
  };

  const scene = (app) => {
    const sc = {
      camera: { x: 0, y: 0 },
      enter() {
        const baked = bakeScene({ layers: B.stack.layers, stages: B.stages, view: [W, H], size: B.size, seed: B.seed });
        app.renderer.setEnvironment(ENV);
        app.renderer.preloadPalette('plan');
        app.setLayers(baked);
        const wind = createWind({ x: 6, gust: 10, seed: B.seed });
        life = createLife({ wind, events: app.events, view: [W, H], seed: B.seed, layers: B.stack });
        ps = createParticles({ capacity: 1536, seed: B.seed });
        SP = ps.define({ burst: 16, angle: 0, spread: 70, speed: [110, 280], life: [0.1, 0.28], drag: 6, gravity: 160, size: [2, 1], colors: SPARK.slice().reverse(), alpha: [1, 0.3], emissive: [1, 0.3], blend: 'add' });
        DUST = ps.define({ burst: 10, angle: -90, spread: 160, speed: [24, 80], life: [0.3, 0.7], gravity: 90, drag: 4, size: [2.6, 1.2], colors: [0x8a8894, 0x5a5866], alpha: [0.8, 0] });
        if (!(typeof location !== 'undefined' && location.search.includes('norain'))) life.add(createWeather(ps, { kind: 'rain', density: 0.5, splash: false, colors: [0x9aa6d8, 0xc4ccf0], lit: true }));
        reset();
      },
      update() {
        time += STEP;
        for (const f of flashes) f.life -= STEP;
        flashes = flashes.filter((f) => f.life > 0);
        if (freeze > 0) { freeze -= STEP; return; }
        let dt = STEP;
        if (slow > 0) { slow -= STEP; dt = STEP * 0.3; }
        stepFighter(me, dt, foe, world); stepFighter(foe, dt, me, world);
        ps.update(dt);
        life.update(dt, sc.camera);
        dim += ((me.superOn ? 1 : 0) - dim) * 0.15;
      },
      time(t) { reset(); time = 0; for (let i = 0, n = Math.round(t / STEP); i < n; i++) sc.update(); },
      render(r) {
        life.draw(r.batch, 0, r.camera);
        // 공격하는 쪽이 앞에 그려지게
        if (me.state === 'attack') { drawFighter(r, foe); drawFighter(r, me); } else { drawFighter(r, me); drawFighter(r, foe); }
        life.draw(r.batch, 1);
        ps.drawInto(r.batch, r.fx, {});
        const fl = 1 + Math.sin(time * 23) * 0.06 + Math.sin(time * 7.1) * 0.05;   // 초롱불 깜박임
        const lampK = 1 - dim * 0.75;
        for (const l of LAMPS) r.addLight({ ...l, intensity: (l.intensity ?? 1) * lampK * (l.important ? fl * (1 + heat * 0.5) : 1) });
        if (dim > 0.05) r.addLight({ x: me.x, y: FLOOR - FH * 0.9 - me.y, color: hexToLinear(0xffc070), intensity: 2.4 * dim, radius: 120, kind: 'point', gi: 0, important: true });
        for (const f of flashes) r.addLight({ x: f.x, y: f.y, color: f.color, intensity: f.i * (f.life / f.max), radius: f.r, kind: 'spark', gi: 0 });
      },
      inspect: () => ({ me: me.state, foe: foe.state, flashes: flashes.length }),
      boxes: () => [
        { name: 'me', role: 'hero', x: Math.round(me.x) - 24, y: FLOOR - FH - 4, w: 48, h: FH + 4 },
        { name: 'foe', x: Math.round(foe.x) - 24, y: FLOOR - FH - 4, w: 48, h: FH + 4 }],
    };
    return sc;
  };

  const app = await createApp({ canvas, width: W, height: H, seed: B.seed, rendererOptions: { depth: B.stack.depth }, scenes: { main: scene }, initial: 'main' });
  const pg = /** @type {any} */ (globalThis).__px;
  if (pg) pg.lights = () => LAMPS;
  app.start();

  const busy = (f) => f.state === 'air' || f.state === 'down' || f.state === 'getup';
  const api = {
    hooks,
    /** 내가 때림. power 1~3(낱말 길이), crit: 빨리 쳤음. 고른 기술 이름을 돌려준다 */
    attack(power = 1, crit = false) {
      if (foe.ko || me.ko) return null;
      me.combo++;
      const name = pickMove(me.combo, power, foe.state === 'air' || foe.y > 0);
      if (me.queue.length < 2) me.queue.push(name);
      me.crit = crit;
      return name;
    },
    /** 필살기: 대시 → 연타 → 마무리 띄우기, 조명이 나에게 모인다 */
    superArt(ko = false) {
      me.queue.length = 0;
      me.queue.push('jab', 'straight', 'hook', 'body', 'jab', 'straight', 'finisher');
      me.superOn = true; me.crit = true;
      if (ko) foe.koOnFinisher = true;
      setTimeout(() => { me.superOn = false; }, 2300);
    },
    comboReset() { me.combo = 0; },
    /** 받아치기: 상대 공격 직전에 맞혔을 때 */
    parry() {
      me.queue.length = 0; play(me, MOVES.parry, 'attack');
      foe.queue.length = 0; play(foe, REACT.stagger, 'react'); foe.vx = foe.dir * -60;
      flash(me.x + me.dir * 30, FLOOR - FH * 0.9, 0x9fd8ff, 2.6, 130, 0.25); freeze = 0.12;
      ps.burst(SP, me.x + me.dir * 30, FLOOR - FH * 0.9, 30, me.dir > 0 ? 0 : 180);
    },
    /** 상대의 연속기 (n타) */
    enemyCombo(n = 2) {
      if (foe.ko || busy(foe)) return;
      const pool = ['jab', 'straight', 'lowkick', 'hook', 'highkick'];
      foe.queue.length = 0;
      for (let i = 0; i < n; i++) foe.queue.push(pool[Math.floor(Math.random() * pool.length)]);
      me.combo = 0;
    },
    setBlock(v) { me.blocking = v; },
    /** 다음 타격으로 K.O. */
    ko() {
      foe.koNext = true;
      if (!me.queue.length && me.state !== 'attack') me.queue.push('roundhouse');
    },
    lose() { me.koNext = true; foe.queue.length = 0; foe.queue.push('roundhouse'); },
    spawn(i) {
      foeIdx = i;
      foe = makeFighter({ x: W + 30, dir: -1, ...FOES[i % FOES.length] });
      foe.home = 244; foe.enter = 1;
      me.queue.length = 0; me.combo = 0;
      if (me.state === 'win') me.state = 'idle';
    },
    win() { play(me, MOVES.win, 'win'); },
    hitstop(ms) { freeze = Math.max(freeze, ms / 1000); },
    setHeat(v) { heat = v; },
    reset() { foeIdx = 0; reset(); time = 0; app.start(); },
    pause() { app.stop(); },
    /** 화면(프레임 px) 좌표: DOM 글자 띄우기용 */
    pos(who = 'foe') { const f = who === 'me' ? me : foe; return { x: f.x, y: FLOOR - FH * 0.75 - f.y, W, H }; },
    state(who = 'foe') { const f = who === 'me' ? me : foe; return f.state; },
  };
  // 필살기 마무리로 K.O.
  const origHit = world.hit;
  world.hit = (att, def, h, clip) => {
    if (att === me && clip === MOVES.finisher && def.koOnFinisher) { def.koOnFinisher = false; def.koNext = true; }
    origHit(att, def, h, clip);
  };
  return api;
}

// 검사용 페이지(index.html)에서는 바로 띄운다
const view = typeof document !== 'undefined' && /** @type {HTMLCanvasElement|null} */ (document.getElementById('view'));
if (view) {
  const a = await mountArena(view);
  /** @type {any} */ (globalThis).arena = a;
  const demo = new URLSearchParams(location.search).get('demo');
  if (demo) {
    let i = 0;
    setInterval(() => {
      i++;
      if (i % 9 === 0) a.enemyCombo(3); else if (i % 13 === 0) a.superArt(); else a.attack(1 + (i % 3), i % 4 === 0);
    }, 650);
  }
}

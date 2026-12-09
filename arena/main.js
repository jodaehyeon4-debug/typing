// @ts-check
// 타다닥! 낱말 격투 — 달밤의 궁궐 마당, 젖은 돌바닥, 붉은 초롱 둘, 두 파이터 (pixelcore, 빛은 엔진이 계산)
// mountArena(canvas) → { attack, enemyAttack, ko, spawn, hitstop, setHeat, ready }
// index.html(검사용 페이지)은 #view 캔버스에 바로 띄운다.
import plan from './plan.json' with { type: 'json' };
import {
  createApp, setFrame, withUrlEnv, STEP, bakeScene, blockoutScene, buildPalette, registerPalette, hexToLinear,
  createWind, createLife, createBiped, rampFrom, createParticles, createWeather,
  shapeOf, formOf, materialOf, paintSurface,
} from './engine/pixelcore.js';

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
const lerp = (a, b, k) => a + (b - a) * k;
const follow = (cur, to, rate, dt) => cur + (to - cur) * (1 - Math.exp(-rate * dt));

/** @param {any} o */
function makeFighter(o) {
  const R = createBiped({ H: FH, head: 0.23, build: o.build ?? 1, skin: SKIN, top: o.top, legs: o.legs, hair: HAIR, outline: OUT,
    belt: true, folds: 3, hem: 0.4, brow: HAIR[0], face: true, name: o.name });
  const f = {
    R, home: o.x, x: o.x, dir: o.dir, act: 'idle', t: 0, hit: 0, flash: 0, ko: 0, alpha: 1, lunge: 0,
    // 현재 자세 (부드럽게 따라감)
    h: new Float64Array(4), ft: new Float64Array(4), bow: 0, lean: 0, crouch: 0, air: 0, nod: 0,
  };
  return f;
}
/** 상태별 목표 자세. 손·발은 몸 높이 비율 (u 앞, v 위) */
function targets(f, time) {
  const g = { h: [0.2, 0.72, 0.12, 0.8], ft: [0.13, 0, -0.15, 0], bow: 0.06, lean: 0, crouch: 3 + Math.round(Math.sin(time * 9 + f.home) * 1.2), air: 0, nod: 0, fx: 0 };
  const k = f.t;
  switch (f.act) {
    case 'jab': g.h = [0.7, 0.8, 0.1, 0.8]; g.bow = 0.16; g.fx = 1; break;
    case 'cross': g.h = [0.16, 0.74, 0.72, 0.78]; g.bow = 0.22; g.lean = 0.06; g.fx = 1; break;
    case 'kick': g.ft = [0.62, 0.55, -0.16, 0]; g.bow = -0.22; g.h = [0.1, 0.8, -0.12, 0.7]; g.fx = 1; break;
    case 'super':
      if (k < 0.12) { g.crouch = 10; g.h = [0.2, 0.5, 0.1, 0.6]; g.bow = 0.3; }
      else { g.h = [0.45, 1.2, 0.08, 0.75]; g.air = 10; g.bow = -0.1; g.ft = [0.06, 0.12, -0.1, 0.02]; g.fx = 1.2; }
      break;
    case 'hit': g.h = [0.05, 0.6, -0.05, 0.62]; g.bow = -0.28; g.lean = -0.1; g.nod = -0.35; g.crouch = 6; break;
    case 'ko': g.h = [-0.25, 0.45, -0.3, 0.5]; g.bow = -0.9; g.nod = -0.5; g.crouch = 22; g.ft = [0.36, 0, 0.2, 0]; break;
    case 'win': g.h = [0.1, 1.25, -0.05, 0.75]; g.air = Math.max(0, Math.round(Math.sin(time * 10) * 3)); g.crouch = 0; break;
  }
  return g;
}
const ACT_LEN = { jab: 0.2, cross: 0.24, kick: 0.3, super: 0.55, hit: 0.32, win: 99, ko: 99, idle: 0 };

function stepFighter(f, dt, time, foe) {
  f.t += dt;
  if (!f.hold && ACT_LEN[f.act] && f.act !== 'ko' && f.act !== 'win' && f.t >= ACT_LEN[f.act]) { f.act = 'idle'; f.t = 0; }
  const g = targets(f, time);
  const snap = f.act === 'idle' ? 18 : 40;
  for (let i = 0; i < 4; i++) { f.h[i] = follow(f.h[i], g.h[i] * FH, snap, dt); f.ft[i] = follow(f.ft[i], g.ft[i] * FH, snap, dt); }
  f.bow = follow(f.bow, g.bow, snap * 0.6, dt); f.lean = follow(f.lean, g.lean, 20, dt); f.nod = follow(f.nod, g.nod, 20, dt);
  f.crouch = follow(f.crouch, g.crouch, 25, dt); f.air = follow(f.air, g.air, 30, dt);
  // 공격할 때는 상대 앞으로 파고들고, 끝나면 제자리로
  const reach = foe ? foe.x - f.dir * 58 : f.home;
  const goal = g.fx ? lerp(f.home, reach, Math.min(1, g.fx)) : f.home;
  f.x = follow(f.x, goal, g.fx ? 45 : 9, dt);
  if (f.act === 'ko') { f.x += f.dir * -40 * dt * Math.max(0, 1 - f.t * 1.5); f.alpha = f.t > 1.6 ? 0 : 1; }
  if (f.hit > 0) f.hit -= dt;
}
function drawFighter(r, f) {
  if (f.alpha <= 0) return;
  const p = f.R.pose;
  p.legs = f.act === 'ko' && f.t > 0.35 ? 'sit' : 'free';
  p.turn = f.dir;
  p.hands[0] = f.h[0]; p.hands[1] = f.h[1]; p.hands[2] = f.h[2]; p.hands[3] = f.h[3];
  p.feet[0] = f.ft[0]; p.feet[1] = Math.max(0, f.ft[1]); p.feet[2] = f.ft[2]; p.feet[3] = Math.max(0, f.ft[3]);
  p.bow = f.bow; p.lean = f.lean; p.nod = f.nod; p.crouch = Math.round(f.crouch); p.air = Math.round(f.air);
  p.blink = f.act === 'hit' || f.act === 'ko' ? 1 : 0;
  f.R.build();
  f.R.draw(r, Math.round(f.x), FLOOR);
}

// ---- 장면 --------------------------------------------------------------------------------------------------------
/** @param {HTMLCanvasElement} canvas */
export async function mountArena(canvas, opts = {}) {
  let me, foe, foeIdx = 0, life, ps, SP, DUST, flashes = [], freeze = 0, time = 0, heat = 0;
  const reset = () => {
    me = makeFighter({ x: 126, dir: 1, top: GI, legs: GI, name: 'me' });
    foe = makeFighter({ x: 258, dir: -1, ...FOES[foeIdx % FOES.length] });
    flashes = [];
    const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
    if (q && q.get('pose')) { me.act = q.get('pose'); me.hold = true; if (q.get('foe')) { foe.act = q.get('foe'); foe.hold = true; } }
  };
  const impactAt = (target, hi) => ({ x: target.x - target.dir * 6, y: FLOOR - FH * (hi ? 0.78 : 0.55) });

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
        ps = createParticles({ capacity: 1024, seed: B.seed });
        SP = ps.define({ burst: 16, angle: 0, spread: 80, speed: [90, 240], life: [0.12, 0.32], drag: 5, gravity: 200, size: [2, 1], colors: SPARK.slice().reverse(), alpha: [1, 0.3], emissive: [1, 0.3], blend: 'add' });
        DUST = ps.define({ burst: 10, angle: -90, spread: 150, speed: [20, 70], life: [0.3, 0.6], gravity: 120, drag: 4, size: [2.4, 1], colors: [0x8a8894, 0x5a5866], alpha: [0.8, 0] });
        if (!(typeof location !== 'undefined' && location.search.includes('norain'))) life.add(createWeather(ps, { kind: 'rain', density: 0.55, splash: false, colors: [0x9aa6d8, 0xc4ccf0], lit: true }));
        reset();
      },
      update() {
        time += STEP;
        if (freeze > 0) { freeze -= STEP; return; }
        stepFighter(me, STEP, time, foe); stepFighter(foe, STEP, time, me);
        ps.update(STEP);
        life.update(STEP, sc.camera);
        for (const f of flashes) f.life -= STEP;
        flashes = flashes.filter((f) => f.life > 0);
      },
      time(t) { reset(); time = 0; for (let i = 0, n = Math.round(t / STEP); i < n; i++) sc.update(); },
      render(r) {
        life.draw(r.batch, 0, r.camera);
        drawFighter(r, foe); drawFighter(r, me);
        life.draw(r.batch, 1);
        ps.drawInto(r.batch, r.fx, {});
        const fl = 1 + Math.sin(time * 23) * 0.06 + Math.sin(time * 7.1) * 0.05;   // 초롱불 깜박임
        for (const l of LAMPS) r.addLight({ ...l, intensity: (l.intensity ?? 1) * (l.important ? fl * (1 + heat * 0.6) : 1) });
        for (const f of flashes) r.addLight({ x: f.x, y: f.y, color: f.color, intensity: f.i * (f.life / f.max), radius: f.r, kind: 'spark', gi: 0 });
      },
      inspect: () => ({ me: me.act, foe: foe.act, flashes: flashes.length }),
      boxes: () => [
        { name: 'me', role: 'hero', x: Math.round(me.x) - 20, y: FLOOR - FH - 4, w: 40, h: FH + 4 },
        { name: 'foe', x: Math.round(foe.x) - 20, y: FLOOR - FH - 4, w: 40, h: FH + 4 }],
    };
    return sc;
  };

  const app = await createApp({ canvas, width: W, height: H, seed: B.seed, rendererOptions: { depth: B.stack.depth }, scenes: { main: scene }, initial: 'main' });
  const pg = /** @type {any} */ (globalThis).__px;
  if (pg) pg.lights = () => LAMPS;
  app.start();

  const flash = (x, y, color, i, rad, life) => flashes.push({ x, y, color: hexToLinear(color), i, r: rad, life, max: life });
  const api = {
    /** 내가 때림: kind 'jab'|'cross'|'kick'|'super' */
    attack(kind = 'jab', crit = false) {
      if (foe.act === 'ko') return null;
      me.act = kind; me.t = 0;
      const hi = kind !== 'kick';
      setTimeout(() => {
        foe.act = 'hit'; foe.t = 0; foe.x += foe.dir * -(kind === 'super' ? 14 : crit ? 8 : 5);
        const p = impactAt(foe, hi);
        ps.burst(SP, p.x, p.y, kind === 'super' ? 60 : crit ? 30 : 16, foe.dir > 0 ? 180 : 0);
        flash(p.x, p.y, kind === 'super' ? 0xffd27a : crit ? 0xfff0c0 : 0xffffff, kind === 'super' ? 3.5 : crit ? 2.2 : 1.4, kind === 'super' ? 160 : 90, kind === 'super' ? 0.4 : 0.16);
        freeze = kind === 'super' ? 0.22 : crit ? 0.08 : 0.05;
      }, kind === 'super' ? 120 : 45);
      return true;
    },
    enemyAttack() {
      if (foe.act === 'ko') return;
      foe.act = Math.random() < 0.5 ? 'jab' : 'kick'; foe.t = 0;
      setTimeout(() => {
        me.act = 'hit'; me.t = 0; me.x -= 6;
        const p = impactAt(me, true);
        ps.burst(SP, p.x, p.y, 20, 180);
        flash(p.x, p.y, 0xff4030, 1.8, 110, 0.2);
        freeze = 0.08;
      }, 60);
    },
    ko() {
      foe.act = 'ko'; foe.t = 0; me.act = 'win'; me.t = 0;
      const p = impactAt(foe, true);
      ps.burst(SP, p.x, p.y, 90, foe.dir > 0 ? 180 : 0);
      setTimeout(() => ps.burst(DUST, foe.x, FLOOR, 24), 380);
      flash(p.x, p.y, 0xffe08a, 4, 200, 0.6);
      freeze = 0.3;
    },
    spawn(i) {
      foeIdx = i; const keepMe = me;
      foe = makeFighter({ x: W + 40, dir: -1, ...FOES[i % FOES.length] });
      foe.home = 258;
      me = keepMe; me.act = 'idle'; me.t = 0; me.x = me.home;
    },
    lose() { me.act = 'ko'; me.t = 0; foe.act = 'win'; foe.t = 0; },
    hitstop(ms) { freeze = Math.max(freeze, ms / 1000); },
    setHeat(v) { heat = v; },
    /** 새 판: 첫 상대부터, 화면 다시 돌리기 */
    reset() { foeIdx = 0; reset(); time = 0; app.start(); },
    pause() { app.stop(); },
    /** 프레임 좌표(px): 상대·나의 가슴 높이 — DOM 글자 띄우기용 */
    pos(who = 'foe') { const f = who === 'me' ? me : foe; return { x: f.x, y: FLOOR - FH * 0.7, W, H }; },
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
    const seq = ['jab', 'cross', 'kick', 'jab', 'super'];
    let i = 0;
    setInterval(() => { a.attack(seq[i++ % seq.length], i % 3 === 0); if (i % 4 === 0) setTimeout(() => a.enemyAttack(), 400); }, 700);
  }
}

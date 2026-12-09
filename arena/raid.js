// @ts-check
// 보스 레이드 무대 — 산속 사당 동굴, 이번 주 보스와 고른 직업. 도트 그림 + 실행 중 빛·불꽃·기술 효과
// mountRaid(canvas, cls, bossIdx) → { hooks, basic, skill, bossAttack, dodge, setPhase, bossDie, heroDown, heroWin, reset, pause, fit, pos, attacking }
import { SPR } from './sprites.js?v=16';
import { BOSSES } from './bosses.js?v=16';
import { drawCutin, CUT_LEN } from './cutin.js?v=16';

const W = 384, H = 216, FLOOR = 200;
const BASE = new URL('../assets/px/', import.meta.url).href;
const HERO_X = 92, BOSS_X = 286;
const HERO_OF = { warrior: 'h1', mage: 'h2', archer: 'h3', monk: 'h4' };
// 직업별 기술 그림: a=기본 공격, b=기술. travel=날아감, target=보스 자리에서 터짐
const HFX = { warrior: { a: ['hx1a', 'travel'], b: ['hx1b', 'travel'] }, mage: { a: ['hx2a', 'travel'], b: ['hx2b', 'target'] },
  archer: { a: ['hx3a', 'travel'], b: ['hx3b', 'target'] }, monk: { a: ['hx4a', 'travel'], b: ['hx4b', 'travel'] } };
const SEQ = {
  basic: [['atk1', 0.07], ['atk2', 0.09, 'fire'], ['atk3', 0.1]],
  skill: [['sk1', 0.12], ['sk2', 0.14], ['sk3', 0.16, 'fire'], ['sk4', 0.18]],
};
const SHOT = {
  warrior: { basic: 'slash', skill: 'dash', color: '255,220,160' },
  mage: { basic: 'charm', skill: 'bigcharm', color: '255,210,90' },
  archer: { basic: 'arrow', skill: 'rain', color: '200,255,170' },
  monk: { basic: 'palm', skill: 'blast', color: '120,200,255' },
};
const FIRES = [[31, 104], [156, 84], [316, 86], [366, 104]];
const RUNE = [261, 41];

const cache = new Map();
function img(url) {
  let p = cache.get(url);
  if (!p) { const im = new Image(); im.src = url; p = im.decode().then(() => im).catch(() => null); cache.set(url, p); }
  return p;
}
async function loadSet(kind, id, poses) {
  const meta = SPR[kind][id]; const set = {};
  await Promise.all((poses || Object.keys(meta)).map(async p => { if (meta[p]) set[p] = { im: await img(`${BASE}${kind === 'heroes' ? 'h' : 'b'}/${id}/${p}.png`), ...meta[p] }; }));
  return set;
}
async function loadFx(key) {
  const m = SPR.fx && SPR.fx[key]; if (!m) return null;
  return Promise.all(m.map(async (f, i) => ({ im: await img(`${BASE}fx/${key}/${i}.png`), ...f })));
}
const whiteCache = new WeakMap();
function tinted(im, color) {
  let m = whiteCache.get(im); if (!m) { m = {}; whiteCache.set(im, m); }
  if (!m[color]) {
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
    g.drawImage(im, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
    m[color] = c;
  }
  return m[color];
}

export async function mountRaid(canvas, heroClass = 'warrior', bossIdx = 0) {
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  canvas.width = W; canvas.height = H; ctx.imageSmoothingEnabled = false;
  const B = BOSSES[bossIdx % BOSSES.length];
  const [bg, heroSet, bossSet] = await Promise.all([
    img(`${BASE}bg/shrine.png`),
    loadSet('heroes', HERO_OF[heroClass] || 'h1'),
    loadSet('bosses', B.id, ['idle', 'windup', 'strike', 'hurt', 'rage', 'dead']),
  ]);
  const S = SHOT[heroClass] || SHOT.warrior;
  const HX = HFX[heroClass] || HFX.warrior;
  const [fxA, fxB, cutImg] = await Promise.all([loadFx(HX.a[0]), loadFx(HX.b[0]), img(`${BASE}cut/${HERO_OF[heroClass] || 'h1'}.png`)]);
  for (const [p, alt] of Object.entries({ idle2: 'idle', atk1: 'attack', atk2: 'attack', atk3: 'attack', sk1: 'skill', sk2: 'skill', sk3: 'skill', sk4: 'skill', leap: 'idle', land: 'idle', block: 'idle', stumble: 'hurt', dizzy: 'hurt' })) if (!heroSet[p]) heroSet[p] = heroSet[alt] || heroSet.idle;
  const hooks = { onImpact: null, onBossStrike: null };
  let cut = null;
  let hero, boss, phase = 1, time = 0, raf = 0, last = 0, acc = 0, running = false, freeze = 0, shakeT = 0, attack = null, dodged = false;
  const shots = [], parts = [], flashes = [], waves = [], rocks = [], ghosts = [];
  const timers = [];
  const later = (fn, ms) => { const id = setTimeout(() => { if (running) fn(); }, ms); timers.push(id); };
  const clearTimers = () => { while (timers.length) clearTimeout(timers.pop()); };
  const reset = () => {
    hero = { x: HERO_X, y: 0, vy: 0, pose: 'idle', t: 0, hold: 0, flashT: 0, dash: 0 };
    boss = { x: BOSS_X, pose: 'idle', hold: 0, flashT: 0, dead: false, wind: 0, windMax: 0 };
    phase = 1; attack = null; dodged = false;
    shots.length = parts.length = flashes.length = waves.length = rocks.length = ghosts.length = 0;
  };
  const flash = (x, y, rgb, i, r, life) => flashes.push({ x, y, rgb, i, r, life, max: life });
  const burst = (x, y, n, rgb, sp = 160, up = 0) => {
    for (let k = 0; k < n; k++) { const a = Math.random() * Math.PI * 2, v = sp * (0.3 + Math.random() * 0.7); parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - up, t: 0, life: 0.3 + Math.random() * 0.4, rgb }); }
  };
  const bossHit = () => ({ x: boss.x - (bossSet.idle.w - bossSet.idle.ax) * 0.2, y: FLOOR - bossSet.idle.h * 0.55 });
  const heroMid = () => ({ x: hero.x, y: FLOOR - heroSet.idle.h * 0.55 - hero.y });

  function pose(o, p, hold = 0) { o.pose = p; o.hold = hold; }
  function impact(big) {
    const p = bossHit();
    burst(p.x, p.y, big ? 40 : 14, S.color, big ? 220 : 140);
    flash(p.x, p.y, S.color, big ? 1 : 0.7, big ? 90 : 46, big ? 0.3 : 0.14);
    boss.flashT = big ? 0.08 : 0.04;
    if (!attack && !boss.dead) pose(boss, 'hurt', big ? 0.25 : 0.12);
    if (big) { shakeT = 0.25; freeze = 0.08; }
    if (hooks.onImpact) hooks.onImpact(big);
  }
  /** 공격: 자세를 차례로 넘기다가 'fire' 자세에서 기술 그림을 쏜다 */
  function fire(big, ult = false) {
    hero.seq = SEQ[big ? 'skill' : 'basic'].map(([p, t, f]) => ({ p, t, f }));
    hero.si = 0; hero.st = 0; hero.big = big; hero.ult = ult;
    pose(hero, hero.seq[0].p, 1);
    if (heroClass === 'warrior' && big) hero.dash = 0.34;
  }
  function launch(big, ult) {
    const fx = big ? fxB : fxA, mode = big ? HX.b[1] : HX.a[1];
    const h = heroMid();
    if (!fx) { shots.push({ kind: big ? 'blast' : 'palm', x: h.x + 18, y: h.y, vx: 380, big }); return; }
    const travel = fx.slice(0, Math.min(3, fx.length - 1)), boom = fx.slice(travel.length);
    const b = bossHit();
    if (mode === 'target') shots.push({ kind: 'fx', travel, boom, x: b.x, y: b.y - 10, tx: b.x, t: 0, target: true, big, ult, life: 0.36 });
    else shots.push({ kind: 'fx', travel, boom, x: h.x + 16, y: h.y, vx: big ? 340 : 460, t: 0, big, ult });
    flash(h.x + 14, h.y, S.color, big ? 1 : 0.6, big ? 50 : 26, 0.12);
  }

  function bossStrike(kind) {
    const hit = !dodged;
    shakeT = 0.4; pose(boss, 'strike', 0.4);
    const fx = B.rgb;
    if (kind === 'slam' || kind === 'stomp') { waves.push({ kind: 'shock', x: boss.x - 50, y: FLOOR, t: 0, life: 0.55 }); burst(boss.x - 50, FLOOR - 2, 30, '170,160,150', 160, 80); }
    if (kind === 'sweep') waves.push({ kind: 'swipe', x: hero.x, y: FLOOR - 40, t: 0, life: 0.25 });
    if (kind === 'laser') waves.push({ kind: 'laser', x: boss.x - 30, y: FLOOR - bossSet.idle.h * 0.6, t: 0, life: 0.7 });
    dodged = false; attack = null;
    const took = hooks.onBossStrike ? hooks.onBossStrike(kind, hit) !== false : hit;
    const h = heroMid();
    if (hit && took) { hero.seq = null; pose(hero, kind === 'laser' || kind === 'slam' ? 'stumble' : 'hurt', 0.4); hero.flashT = 0.08; freeze = 0.08; burst(h.x, h.y, 26, '255,90,60', 150); flash(h.x, h.y, '255,60,40', 0.8, 80, 0.25); }
    else if (hit) { hero.seq = null; pose(hero, 'block', 0.35); burst(h.x + 10, h.y, 30, '120,200,255', 140); flash(h.x + 6, h.y, '90,170,255', 1, 90, 0.35); }
    void fx;
  }

  function step(dt) {
    time += dt;
    for (const f of flashes) f.life -= dt;
    for (let i = flashes.length - 1; i >= 0; i--) if (flashes[i].life <= 0) flashes.splice(i, 1);
    if (shakeT > 0) shakeT -= dt;
    if (cut) { cut.t += dt; if (cut.t >= CUT_LEN) cut = null; }
    if (freeze > 0) { freeze -= dt; return; }
    // 영웅
    if (hero.seq) {
      hero.st += dt;
      const fr = hero.seq[hero.si];
      if (fr.f && !fr.done) { fr.done = true; launch(hero.big, hero.ult); }
      if (hero.st >= fr.t) { hero.st = 0; hero.si++; if (hero.si >= hero.seq.length) { hero.seq = null; pose(hero, 'idle'); } else pose(hero, hero.seq[hero.si].p, 1); }
    } else if (hero.hold > 0) { hero.hold -= dt; if (hero.hold <= 0 && hero.pose !== 'down' && hero.pose !== 'win') hero.pose = hero.pose === 'leap' ? 'land' : 'idle'; if (hero.pose === 'land') hero.hold = 0.12; }
    if (hero.dash > 0) { hero.dash -= dt; const k = hero.dash > 0.16 ? 1 : -1; hero.x += k * 520 * dt; hero.x = Math.max(HERO_X, Math.min(boss.x - 70, hero.x)); if (Math.random() < 0.6) ghosts.push({ s: heroSet[hero.pose] || heroSet.idle, x: hero.x, y: hero.y, a: 0.4 }); }
    else hero.x += (HERO_X - hero.x) * Math.min(1, dt * 10);
    if (hero.y > 0 || hero.vy > 0) { hero.vy -= 900 * dt; hero.y = Math.max(0, hero.y + hero.vy * dt); if (hero.y === 0) hero.vy = 0; }
    if (hero.flashT > 0) hero.flashT -= dt;
    // 보스
    if (boss.hold > 0) { boss.hold -= dt; if (boss.hold <= 0 && !boss.dead && !attack) boss.pose = 'idle'; }
    if (boss.flashT > 0) boss.flashT -= dt;
    if (attack) {
      boss.wind -= dt;
      if (boss.wind <= 0) bossStrike(attack);
    }
    // 탄
    for (const s of shots) {
      if (s.kind === 'fx') {
        s.t += dt;
        if (s.target) { if (!s.hit && s.t > 0.3) { s.hit = true; s.bt = 0; impact(s.big); } }
        else if (!s.hit) { s.x += s.vx * dt; if (s.x >= bossHit().x - 10) { s.hit = true; s.bt = 0; impact(s.big); } }
        if (s.hit) { s.bt += dt; if (s.bt > 0.3) s.gone = true; }
        continue;
      }
      if (s.kind === 'drop') { s.y += s.vy * dt; if (s.y >= FLOOR - bossSet.idle.h * 0.5 && !s.hit) { s.hit = true; impact(s.big); } }
      else { s.x += s.vx * dt; if (!s.hit && s.x >= bossHit().x - 10) { s.hit = true; impact(s.big); } }
    }
    for (let i = shots.length - 1; i >= 0; i--) if (shots[i].kind === 'fx' ? shots[i].gone : shots[i].hit) shots.splice(i, 1);
    for (const w of waves) w.t += dt;
    for (let i = waves.length - 1; i >= 0; i--) if (waves[i].t >= waves[i].life) waves.splice(i, 1);
    for (const r of rocks) { r.vy += 600 * dt; r.y += r.vy * dt; if (!r.hit && r.y >= FLOOR - 4) { r.hit = true; burst(r.x, FLOOR - 2, 8, '170,160,150', 90, 60); } }
    for (let i = rocks.length - 1; i >= 0; i--) if (rocks[i].hit) rocks.splice(i, 1);
    for (const p of parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; }
    for (let i = parts.length - 1; i >= 0; i--) if (parts[i].t >= parts[i].life) parts.splice(i, 1);
    for (const g of ghosts) g.a -= dt * 2.4;
    while (ghosts.length && ghosts[0].a <= 0) ghosts.shift();
  }

  function drawSprite(s, x, y, flip, alpha = 1, tint = null) {
    if (!s || !s.im) return;
    const im = tint ? tinted(s.im, tint) : s.im;
    const dx = Math.round(flip ? x - (s.w - s.ax) : x - s.ax), dy = Math.round(FLOOR - s.h - (s.lift || 0) - y);
    ctx.globalAlpha = alpha;
    if (!flip) ctx.drawImage(im, dx, dy); else { ctx.save(); ctx.translate(dx + s.w, dy); ctx.scale(-1, 1); ctx.drawImage(im, 0, 0); ctx.restore(); }
    ctx.globalAlpha = 1;
  }
  function draw() {
    ctx.save();
    if (shakeT > 0) ctx.translate(Math.round((Math.random() - 0.5) * 16 * shakeT), Math.round((Math.random() - 0.5) * 10 * shakeT));
    if (bg) ctx.drawImage(bg, 0, 0, W, H); else { ctx.fillStyle = '#120a1a'; ctx.fillRect(0, 0, W, H); }
    ctx.globalCompositeOperation = 'lighter';
    const fl = 1 + Math.sin(time * 19) * 0.07 + Math.sin(time * 6.3) * 0.06;
    for (const [x, y] of FIRES) glow(x, y, 46 * fl, '255,140,50', 0.28 * fl);
    glow(RUNE[0], RUNE[1], 60, phase >= 3 ? B.rage : B.rgb, 0.12 + 0.06 * Math.sin(time * 2) + (phase - 1) * 0.06);
    ctx.globalCompositeOperation = 'source-over';
    // 예고: 영웅 발밑 붉은 구역
    if (attack) {
      const k = 1 - Math.max(0, boss.wind) / boss.windMax;
      ctx.fillStyle = `rgba(255,40,30,${0.12 + 0.2 * k + (Math.floor(time * 10) % 2) * 0.06})`;
      ctx.fillRect(HERO_X - 40, FLOOR - 4, 80, 8);
      ctx.fillStyle = `rgba(255,80,60,${0.5 * k})`; ctx.fillRect(HERO_X - 40, FLOOR - 4, Math.round(80 * k), 2);
    }
    // 그림자
    ctx.fillStyle = 'rgba(5,3,10,0.5)';
    ctx.beginPath(); ctx.ellipse(boss.x, FLOOR, bossSet.idle.w * 0.45, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(hero.x, FLOOR, 18 * Math.max(0.4, 1 - hero.y / 80), 3, 0, 0, Math.PI * 2); ctx.fill();
    // 보스 (페이즈가 오를수록 붉은 기운)
    const bpose = boss.dead ? 'dead' : boss.pose === 'idle' && phase >= 3 ? 'rage' : boss.pose;
    const bob = boss.pose === 'idle' && !boss.dead ? (Math.floor(time * 2.6) % 2) : 0;
    drawSprite(bossSet[bpose] || bossSet.idle, boss.x, bob, false, 1, boss.flashT > 0 ? '#ffffff' : null);
    if (phase >= 2 && !boss.dead) { ctx.globalCompositeOperation = 'lighter'; const m = bossHit(); glow(m.x, m.y, 70, phase >= 3 ? B.rage : B.rgb, 0.1 + 0.05 * Math.sin(time * 5)); ctx.globalCompositeOperation = 'source-over'; }
    if (attack && Math.floor(time * 12) % 2 === 0) drawSprite(bossSet.windup, boss.x, 0, false, 0.35, '#ff5040');
    // 영웅
    for (const g of ghosts) drawSprite(g.s, g.x, g.y, false, Math.max(0, g.a), S.color === '255,220,160' ? '#ffe0a0' : null);
    const hp = hero.pose === 'idle' && Math.floor(time / 0.34) % 2 ? 'idle2' : hero.pose;
    drawSprite(heroSet[hp] || heroSet.idle, hero.x, hero.y, false, 1, hero.flashT > 0 ? '#ffffff' : null);
    // 탄
    for (const s of shots) drawShot(s);
    for (const r of rocks) { ctx.fillStyle = '#6a6070'; ctx.fillRect(Math.round(r.x) - 3, Math.round(r.y) - 3, 6, 6); ctx.fillStyle = '#9a90a0'; ctx.fillRect(Math.round(r.x) - 3, Math.round(r.y) - 3, 6, 2); }
    for (const w of waves) drawWave(w);
    for (const p of parts) { const k = 1 - p.t / p.life; ctx.fillStyle = `rgba(${p.rgb},${k})`; ctx.fillRect(Math.round(p.x), Math.round(p.y), 2, 2); }
    ctx.globalCompositeOperation = 'lighter';
    for (const f of flashes) glow(f.x, f.y, f.r, f.rgb, f.i * (f.life / f.max));
    ctx.globalCompositeOperation = 'source-over';
    // 떠다니는 불티
    drawCutin(ctx, cut, W, H, S.color);
    for (let i = 0; i < 26; i++) { const x = (i * 71 + time * (8 + i % 5)) % W, y = H - ((i * 37 + time * (14 + i % 7) * 2) % H); ctx.fillStyle = `rgba(255,${150 + (i % 4) * 20},80,${0.4 + 0.4 * Math.sin(time * 4 + i)})`; ctx.fillRect(Math.round(x), Math.round(y), 1, 1); }
    ctx.restore();
  }
  function drawShot(s) {
    const x = Math.round(s.x), y = Math.round(s.y);
    if (s.kind === 'fx') {
      const fr = s.hit ? s.boom[Math.min(s.boom.length - 1, Math.floor(s.bt / 0.3 * s.boom.length))] : s.travel[Math.min(s.travel.length - 1, Math.floor(s.t / 0.1))];
      if (!fr || !fr.im) return;
      const ground = s.hit && s.target;
      ctx.drawImage(fr.im, Math.round(x - fr.w / 2), Math.round(ground ? FLOOR - fr.h + 4 : (s.target && !s.hit ? y - fr.h : y - fr.h / 2)));
      ctx.globalCompositeOperation = 'lighter'; glow(x, ground ? FLOOR - fr.h / 2 : y, fr.h * 0.6, S.color, s.hit ? 0.35 : 0.2); ctx.globalCompositeOperation = 'source-over';
      return;
    }
    ctx.globalCompositeOperation = 'lighter';
    if (s.kind === 'arrow') { ctx.fillStyle = '#e8ffd0'; ctx.fillRect(x - 12, y, 14, 1); glow(x, y, 8, S.color, 0.4); }
    else if (s.kind === 'drop') { ctx.fillStyle = '#e8ffd0'; ctx.fillRect(x, y - 10, 1, 12); glow(x, y, 6, S.color, 0.35); }
    else if (s.kind === 'charm' || s.kind === 'bigcharm') { const z = s.big ? 2 : 1; ctx.fillStyle = '#ffe9a0'; ctx.fillRect(x - 3 * z, y - 4 * z, 6 * z, 8 * z); ctx.fillStyle = '#c0302a'; ctx.fillRect(x - z, y - 2 * z, 2 * z, 4 * z); glow(x, y, s.big ? 34 : 16, S.color, s.big ? 0.7 : 0.45); }
    else if (s.kind === 'palm' || s.kind === 'blast') { const r = s.big ? 10 : 5; glow(x, y, r * 3, S.color, 0.7); ctx.fillStyle = '#e6f6ff'; ctx.fillRect(x - r / 2, y - r / 2, r, r); }
    else if (s.kind === 'wave') { ctx.fillStyle = 'rgba(255,240,210,0.9)'; ctx.fillRect(x, y - 10, 2, 20); ctx.fillRect(x - 3, y - 6, 2, 12); glow(x, y, 16, S.color, 0.4); }
    ctx.globalCompositeOperation = 'source-over';
  }
  function drawWave(w) {
    const k = w.t / w.life;
    if (w.kind === 'shock') { ctx.fillStyle = `rgba(${B.rgb},${0.6 * (1 - k)})`; const r = Math.round(30 + k * 220); ctx.fillRect(Math.round(w.x - r), FLOOR - 3, r, 3); }
    else if (w.kind === 'swipe') { ctx.strokeStyle = `rgba(255,255,255,${0.8 * (1 - k)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(w.x, w.y, 30, -1.2 + k, 1.2 + k); ctx.stroke(); }
    else if (w.kind === 'laser') { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(${B.rgb},${0.7 * (1 - k)})`; ctx.fillRect(HERO_X - 30, Math.round(w.y) - 4, Math.round(w.x - HERO_X + 30), 8); glow(HERO_X, w.y, 40, B.rgb, 0.6 * (1 - k)); ctx.globalCompositeOperation = 'source-over'; }
    else if (w.kind === 'slash') { ctx.strokeStyle = `rgba(255,240,200,${1 - k})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(w.x - 10, w.y, 22, -1, 1); ctx.stroke(); }
  }
  function glow(x, y, r, rgb, a) {
    if (a <= 0.01) return;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(0.4, `rgba(${rgb},${a * 0.4})`); g.addColorStop(1, `rgba(${rgb},0)`);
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
  if (lastFit) removeEventListener('resize', lastFit);
  lastFit = fit; addEventListener('resize', fit);
  reset();

  return {
    hooks,
    basic() { if (!hero.seq && (hero.pose === 'idle' || hero.pose === 'land')) fire(false); },
    skill() { fire(true); },
    /** 큰 기술: 컷신 뒤에 기술 (4줄마다) */
    ultimate() { cut = { t: 0, img: cutImg }; freeze = 1.15; later(() => fire(true, true), 1150); },
    bossAttack(kind, windup = 2) {
      if (boss.dead) return 0;
      attack = kind; dodged = false; boss.wind = windup; boss.windMax = windup; pose(boss, 'windup');
      if (kind === 'rocks') later(() => { for (let k = 0; k < 6; k++) rocks.push({ x: HERO_X - 24 + k * 10, y: -20 - k * 18, vy: 60, hit: false }); }, Math.max(0, (windup - 0.7) * 1000));
      return windup;
    },
    dodge() { dodged = true; hero.seq = null; hero.vy = 260; hero.y = 0.1; pose(hero, 'leap', 0.42); ghosts.push({ s: heroSet.idle, x: hero.x, y: 0, a: 0.6 }); },
    setPhase(n) { phase = n; if (!attack && !boss.dead) pose(boss, 'rage', 0.7); shakeT = 0.6; const m = bossHit(); flash(m.x, m.y, n >= 3 ? B.rage : B.rgb, 1, 160, 0.6); },
    bossDie() { boss.dead = true; attack = null; shakeT = 1; for (let k = 0; k < 6; k++) later(() => { const p = bossHit(); burst(p.x + (Math.random() - 0.5) * 60, p.y + (Math.random() - 0.5) * 60, 40, '255,200,120', 220); flash(p.x, p.y, '255,180,90', 1, 120, 0.3); }, k * 220); },
    heroDown() { pose(hero, 'down'); attack = null; pose(boss, 'rage', 9); },
    heroWin() { pose(hero, 'win'); },
    reset() { clearTimers(); reset(); time = 0; running = true; last = 0; fit(); cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); },
    pause() { running = false; cancelAnimationFrame(raf); clearTimers(); },
    fit,
    pos(who = 'boss') { return who === 'boss' ? { ...bossHit(), W, H } : { x: hero.x, y: FLOOR - heroSet.idle.h - hero.y, W, H }; },
    attacking: () => !!attack,
  };
}
let lastFit = null;

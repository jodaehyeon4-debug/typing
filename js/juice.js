/* =========================================================
   손맛: 격투가와 보스를 그리는 법(늘어나는 팔다리, 기울기, 테두리 빛),
   기술이 지나간 자리의 바람 자국, 순간 불빛, 타격 카메라
   ========================================================= */
'use strict';
const Juice = (() => {
  const TW = 280, TH = 216, TX = 140, TY = 190; /* 임시 판. (TX, TY)가 발 가운데 */
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  let ta, tb, xa, xb;
  const rgba = (h, a) => `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${a})`;

  /* ---------- 순간 불빛 ---------- */
  let lights = [];
  /* life가 없으면 이번 프레임에만 켜진다 (날아가는 기, 모으는 기처럼 자리가 계속 바뀌는 것) */
  function light(x, y, r, col, a = 1, life = 0) { if (lights.length < 12) lights.push({ x, y, r, col, a, life, t: 0 }); }
  const now = (l) => (l.life ? l.a * (1 - l.t / l.life) : l.a);
  function update(dt) {
    for (const l of lights) l.t += dt;
    lights = lights.filter((l) => !l.life || l.t < l.life);
    if (cam.k > 0) cam.k = Math.max(0, cam.k - dt / cam.len);
    for (let i = swooshes.length - 1; i >= 0; i--) if ((swooshes[i].t += dt) >= swooshes[i].life) swooshes.splice(i, 1);
  }
  /* 무대에 번지는 빛: 벽에는 둥글게, 바닥에는 납작하게 */
  function drawLights(c, floor) {
    if (!lights.length) return;
    c.save(); c.globalCompositeOperation = 'lighter';
    for (const l of lights) {
      const a = now(l); if (a <= 0.02) continue;
      const rgb = rgba(l.col, 1).slice(5, -3), h = Stage.halo(Math.round(l.r / 8) * 8, rgb), n = h.width;
      c.globalAlpha = Math.min(1, a);
      c.drawImage(h, Math.round(l.x - n / 2), Math.round(l.y - n / 2));
      if (floor) { const k = clamp(1.3 - (floor - l.y) / (l.r * 1.6), 0, 1); c.globalAlpha = Math.min(1, a * k); c.drawImage(h, Math.round(l.x - n * 0.75), floor - 4, Math.round(n * 1.5), Math.round(n * 0.2)); }
    }
    c.restore();
  }

  /* ---------- 사람과 보스 ---------- */
  /* 빛이 오는 쪽 가장자리만 밝힌다. xa에 그려 둔 그림에 덧칠 */
  function edge(lx, ly, col, a, w, x, y, bw, bh) {
    const sx = Math.round(lx * w), sy = Math.round(ly * w); if (!sx && !sy) return;
    xb.globalCompositeOperation = 'copy'; xb.globalAlpha = 1; xb.drawImage(ta, x, y, bw, bh, x, y, bw, bh);
    xb.globalCompositeOperation = 'source-in'; xb.fillStyle = col; xb.fillRect(x, y, bw, bh);
    xb.globalCompositeOperation = 'destination-out'; xb.drawImage(ta, x, y, bw, bh, x - sx, y - sy, bw, bh);
    xa.globalCompositeOperation = 'source-atop'; xa.globalAlpha = a; xa.drawImage(tb, x, y, bw, bh, x, y, bw, bh); xa.globalAlpha = 1;
  }
  /* 무대 바탕 빛은 늘 같으므로 동작 한 칸을 처음 그릴 때 한 번만 입혀 두고 다시 쓴다 */
  function rimmed(sh, f, qx, qy, cw, ch, rim, dirx) {
    const key = rim.join() + dirx, all = sh.rims || (sh.rims = {});
    let r = all[dirx]; if (!r || r.key !== key) { r = all[dirx] = { key, cv: mk(sh.img.width, sh.img.height), done: new Set() }; r.x = r.cv.getContext('2d'); }
    if (!r.done.has(f)) {
      r.done.add(f); xa.globalCompositeOperation = 'source-over'; xa.globalAlpha = 1; xa.clearRect(0, 0, TW, TH); xa.drawImage(sh.img, qx, qy, cw, ch, 1, 1, cw, ch);
      edge(rim[1] * dirx, rim[2], rim[0], rim[3], 1, 0, 0, cw + 2, ch + 2);
      r.x.drawImage(ta, 1, 1, cw, ch, qx, qy, cw, ch);
    }
    return r.cv;
  }
  /* o.flip, o.sil, o.alpha: G.frame과 같다.
     reach  팔다리가 뻗은 정도(1이 그림 그대로). 몸 앞쪽만 늘이거나 줄인다. up이면 위로 뻗는다
     sy     발을 붙인 채 위아래로 눌린 정도,  lean 머리가 앞으로(+) 기운 점 수
     rim    무대의 바탕 빛 [빛깔, 오는 쪽 x, y, 세기],  lit이 false면 불빛을 받지 않는다 */
  function actor(c, sh, f, x, y, o = {}) {
    if (sh && f > 31) { if (sh.idle && sh.idle.img) { sh = sh.idle; f = (f - 32) % (sh.cols * (sh.rows || 1)); } else f = F.IDLE[(f >> 1) % 4]; }
    else if (sh && f > 15) { if (sh.more && sh.more.img) { sh = sh.more; f -= 16; } else f = F_ALT[f - 16]; }
    if (!sh || !sh.img) return;
    const reach = o.reach || 1, sy = o.sy || 1, lean = Math.round(o.lean || 0);
    const near = [];
    if (!o.sil && o.lit !== false) for (const l of lights) {
      const dx = l.x - x, dy = l.y - (y - sh.ch * 0.5), d = Math.hypot(dx, dy), a = now(l) * clamp(1.5 - d / (l.r * 1.2), 0, 1);
      if (a > 0.06) near.push({ a, dx, dy, d: d || 1, col: l.col });
    }
    near.sort((p, q) => q.a - p.a);
    const rim = !o.sil && o.rim;
    if (reach === 1 && sy === 1 && !lean && !near.length && !rim) { G.frame(c, sh, f, x, y, o); return; }
    if (!ta) { ta = mk(TW, TH); tb = mk(TW, TH); xa = ta.getContext('2d'); xb = tb.getContext('2d'); xa.imageSmoothingEnabled = xb.imageSmoothingEnabled = false; }
    const cw = sh.cw, ch = sh.ch, ay = sh.ay == null ? ch - 1 : sh.ay, ax = cw >> 1, cols = sh.cols || 4;
    const dirx = o.flip ? -1 : 1;
    let qx = (f % cols) * cw, qy = Math.floor(f / cols) * ch, src = o.sil ? G.silhouette(sh, o.sil) : sh.img;
    if (rim) { src = rimmed(sh, f, qx, qy, cw, ch, rim, dirx); }
    const X0 = TX - ax, Y0 = TY - ay;
    const plain = reach === 1 && !near.length; /* 늘이지도 비추지도 않으면 임시 판을 거치지 않는다 */
    if (!plain) {
      /* 몸이 들어가는 네모만 지우고 칠한다 */
      const bw = Math.min(TW - X0, cw + (reach > 1 && !o.up ? Math.ceil((cw - ax) * (reach - 1)) : 0) + 1), by = Math.max(0, Y0 - (reach > 1 && o.up ? Math.ceil((ay - 62) * (reach - 1)) : 0) - 1), bh = Math.min(TH, Y0 + ch + 1) - by, bx = Math.max(0, X0);
      xa.globalCompositeOperation = 'source-over'; xa.globalAlpha = 1; xa.clearRect(0, 0, TW, TH);
      if (reach === 1) xa.drawImage(src, qx, qy, cw, ch, X0, Y0, cw, ch);
      else if (o.up) { const cut = ay - 62, h = Math.round(cut * reach); xa.drawImage(src, qx, qy + cut, cw, ch - cut, X0, Y0 + cut, cw, ch - cut); xa.drawImage(src, qx, qy, cw, cut, X0, Y0 + cut - h, cw, h); }
      else { const cut = ax + 14, w = Math.round((cw - cut) * reach); xa.drawImage(src, qx, qy, cut, ch, X0, Y0, cut, ch); xa.drawImage(src, qx + cut, qy, cw - cut, ch, X0 + cut, Y0, w, ch); }
      near.slice(0, 2).forEach((l, n) => {
        xa.globalCompositeOperation = 'source-atop'; xa.globalAlpha = 1; xa.fillStyle = rgba(l.col, (l.a * 0.16).toFixed(3)); xa.fillRect(bx, by, bw, bh);
        edge(l.dx / l.d * dirx, l.dy / l.d, l.col, Math.min(0.9, l.a), 3, bx, by, bw, bh);
        if (!n) edge(l.dx / l.d * dirx, l.dy / l.d, '#ffffff', Math.min(0.75, l.a * 0.8), 1, bx, by, bw, bh);
      });
    }
    const pic = plain ? src : ta, ox = plain ? qx - X0 : 0, oy = plain ? qy - Y0 : 0, px = plain ? X0 : 0, pw = plain ? cw : TW;
    c.save();
    if (o.alpha != null) c.globalAlpha = o.alpha;
    if (o.comp) c.globalCompositeOperation = o.comp;
    c.translate(Math.round(x), Math.round(y)); if (o.flip) c.scale(-1, 1);
    const top = Math.max(0, TY - ay - Math.round(reach > 1 && o.up ? (ay - 62) * (reach - 1) : 0)), bot = Math.min(TH, TY + ch - ay), H = TY - top;
    if (!lean) c.drawImage(pic, px + ox, top + oy, pw, bot - top, px - TX, -Math.round(H * sy), pw, Math.round((bot - top) * sy));
    else {
      /* 옆으로 밀린 만큼이 같은 줄끼리 한 번에 옮긴다. 발은 땅에 붙어 있다 */
      const n = Math.abs(lean) + 1, s = Math.sign(lean);
      for (let i = 0; i < n; i++) {
        const a = Math.round(top + (H * i) / n), b = i === n - 1 ? bot : Math.round(top + (H * (i + 1)) / n), ya = -Math.round((TY - a) * sy), yb = -Math.round((TY - b) * sy);
        c.drawImage(pic, px + ox, a + oy, pw, b - a, px - TX + s * (n - 1 - i), ya, pw, yb - ya);
      }
    }
    c.restore();
  }
  /* 바닥에 드리운 그림자: 발밑의 짙은 그늘과 몸 모양대로 눕힌 그림자 */
  function shadow(c, sh, f, x, floor, up, o = {}) {
    const k = clamp(1 - up / 90, 0.25, 1);
    c.save(); c.translate(Math.round(x), floor + 1); c.transform(1, 0, o.slant == null ? -0.5 : o.slant, -(o.len || 0.2), 0, 0); c.beginPath();
    actor(c, sh, f, 0, 0, { flip: o.flip, sil: '#08060e', alpha: 0.34 * k });
    c.restore();
    G.ellipse(c, x, floor, Math.max(9, (o.w || 22) - (up >> 2)), 3, `rgba(4,2,10,${(0.5 * k).toFixed(2)})`);
  }

  /* ---------- 바람 자국 ---------- */
  const swooshes = [], SW = 320, SH = 240, SB = 180; /* 자국 판. (가운데, SB)가 발 자리 */
  let sw, swx, swd, swp; const inks = {};
  const ink = (h) => inks[h] || (inks[h] = (0xff000000 | (parseInt(h.slice(5, 7), 16) << 16) | (parseInt(h.slice(3, 5), 16) << 8) | parseInt(h.slice(1, 3), 16)) >>> 0);
  /* kind: up 아래에서 위로, side 옆으로 휘두르기, low 바닥을 쓸기, over 위에서 아래로, jab 곧게 찌르기. (rx, h)는 손끝·발끝 자리 */
  function swoosh(p, kind, rx, h, cols, big) { if (kind) swooshes.push({ p, kind, rx, h, cols, big: big ? 1.35 : 1, t: 0, life: big ? 0.26 : 0.2 }); }
  function drawSwoosh(c, pos) {
    for (const s of swooshes) {
      const [px, py, dir] = pos(s.p), k = s.t / s.life, cols = s.cols;
      const dot = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(Math.round(dir > 0 ? px + x : px - x - w), Math.round(py + y), w, h); };
      if (s.kind === 'jab') {
        /* 주먹 뒤로 모이는 세 가닥 */
        const head = s.rx + 6, tail = lerp(-6, head, ease.outCubic(k));
        for (const [dy, th, a] of [[-5, 1, 0.7], [-1, 3, 1], [4, 1, 0.55]]) {
          const x0 = lerp(head, tail, a), n = head - x0; if (n < 2) continue;
          for (let i = 0; i < n; i += 2) { const u = i / n, t2 = Math.max(1, Math.round(th * s.big * u)); if (k > 0.55 && ((i >> 1) % 2)) continue; dot(x0 + i, -s.h + dy * (1.4 - u * 0.5), 2, t2, u > 0.75 ? '#ffffff' : u > 0.4 ? cols[0] : cols[1]); }
        }
        continue;
      }
      const flat = s.kind === 'side' || s.kind === 'low', cx = 2, cy = flat ? -s.h - 7 : -50, tx = s.rx + 3 - cx, ty = -s.h - cy;
      /* 타원 위를 달려와 손끝·발끝에서 멈춘다 */
      const R = Math.hypot(tx, ty) + 2, rx = flat ? R : Math.max(Math.abs(tx), R * 0.74), ry = flat ? 17 : R;
      const a1 = flat ? 0.35 : Math.atan2(ty / ry, tx / rx), a0 = a1 + (s.kind === 'over' ? -2.1 : flat ? 2.3 : 1.9);
      const hd = lerp(a0, a1, ease.outCubic(clamp(k / 0.3, 0, 1))), tl = lerp(a0, a1, clamp((k - 0.2) / 0.8, 0, 1) ** 1.5);
      const len = Math.abs(hd - tl) * R; if (len < 3) continue;
      const n = Math.ceil(len * 1.3), W = (flat ? 15 : 19) * s.big * (1 - k * 0.5);
      if (!sw) { sw = mk(SW, SH); swx = sw.getContext('2d'); swd = swx.createImageData(SW, SH); swp = new Uint32Array(swd.data.buffer); }
      swp.fill(0); const C0 = ink(cols[0]), C1 = ink(cols[1]), C2 = ink(cols[2]);
      for (let i = 0; i <= n; i++) {
        const u = i / n, a = lerp(tl, hd, u), w = W * Math.sin(Math.min(1, u * 1.12) * Math.PI * 0.9) * (0.25 + 0.75 * u), C = Math.cos(a), N = Math.sin(a);
        for (let d = 0; d < w; d++) {
          const v = d / w; if (((i + d) % 2) && v > 0.85 - k * 0.9) continue;
          const X = Math.round(cx + C * (rx - d)) + (SW >> 1), Y = Math.round(cy + N * (ry - d * (flat ? 0.55 : 1))) + SB; if (X < 0 || Y < 0 || X >= SW || Y >= SH) continue;
          swp[Y * SW + X] = v < 0.14 ? C2 : v < 0.3 ? C1 : v < 0.62 ? 0xffffffff : v < 0.82 ? C0 : C1;
        }
      }
      swx.putImageData(swd, 0, 0);
      c.save(); c.translate(Math.round(px), Math.round(py)); if (dir < 0) c.scale(-1, 1); c.drawImage(sw, -(SW >> 1), -SB); c.restore();
    }
  }

  /* ---------- 타격 카메라 ---------- */
  const cam = { k: 0, len: 0.2, z: 0, x: 200, y: 112, hold: 0 };
  /* z: 얼마나 다가가는지(0.05면 5%), len: 돌아오는 시간, hold: 다가간 채 머무는 비율 */
  function punch(x, y, z, len = 0.22, hold = 0) { if (!Settings.get('shake') || (cam.k > 0 && cam.z * cam.k > z)) return; Object.assign(cam, { k: 1, len, z, x, y, hold }); }
  function view() {
    if (cam.k <= 0) return null;
    const k = cam.hold && cam.k > 1 - cam.hold ? 1 : ease.outCubic(Math.min(1, cam.k / (1 - cam.hold))), z = 1 + cam.z * k, w = G.W / z, h = G.H / z;
    return [clamp(cam.x - w / 2, 0, G.W - w), clamp(cam.y - h / 2, 0, G.H - h), w, h];
  }
  /* 바짝 다가가 있는 동안에는 큰 글씨가 화면 밖으로 잘리므로, 물러난 뒤에 보여 준다 */
  const zoomed = () => cam.k > 0.12 && cam.z > 0.2;
  /* 한 번 쓰는 불빛은 켠 다음 장면까지 비추고 꺼진다 */
  function endFrame() { lights = lights.filter((l) => l.life || !l.old); for (const l of lights) l.old = true; }
  function clear() { lights = []; swooshes.length = 0; cam.k = 0; }
  return { light, drawLights, actor, shadow, swoosh, drawSwoosh, punch, view, zoomed, update, endFrame, clear };
})();

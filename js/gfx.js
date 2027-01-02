/* 그래픽: 400×224 실제 해상도 캔버스, 도트 그리기, 도트 글씨, 파티클, 화면 효과 */
'use strict';
const G = (() => {
  const W = 400, H = 224;
  let cv, ctx;
  const img = {};
  const sheets = {};
  const silCache = new Map();
  const textCache = new Map();
  const fx = { shake: 0, shakeT: 0, flash: 0, flashColor: '#fff', flashDecay: 6, stop: 0, slow: 1, slowT: 0 };

  /* 그림은 400×224 숨은 캔버스에 그리고, 화면 캔버스에는 정수 배율로 키워 옮긴다.
     배율이 정수가 아니면 한 단계 큰 정수 배율로 찍은 뒤 부드럽게 줄여 도트 굵기가 고르게 보이게 한다 */
  let off, dctx;
  function init(canvas) {
    cv = canvas;
    dctx = cv.getContext('2d', { alpha: false });
    off = document.createElement('canvas');
    off.width = W; off.height = H;
    ctx = off.getContext('2d', { alpha: false });
    ctx.imageSmoothingEnabled = false;
    window.addEventListener('resize', () => { if (cv.offsetParent) fit(); });
    /* 타자 칸 높이가 바뀌면(긴 줄이 두 줄이 될 때 등) 무대 크기를 다시 맞춘다 */
    const panel = $('#type-panel');
    if (panel && window.ResizeObserver) {
      let lastH = 0, pending = 0;
      new ResizeObserver(() => {
        const h = panel.offsetHeight;
        if (Math.abs(h - lastH) <= 1 || pending) return;
        lastH = h;
        pending = requestAnimationFrame(() => { pending = 0; if (cv.offsetParent) fit(true); });
      }).observe(panel);
    }
  }
  function present() {
    dctx.imageSmoothingEnabled = false;
    const v = typeof Juice !== 'undefined' && Juice.view(); /* 타격 카메라: 화면 점 크기로 키우므로 살짝만 다가가도 도트가 고르다 */
    if (v) dctx.drawImage(off, v[0], v[1], v[2], v[3], 0, 0, cv.width, cv.height); else dctx.drawImage(off, 0, 0, cv.width, cv.height);
  }

  /* 화면 크기에 맞춰 확대 */
  /* fromPanel: 타자 칸 높이가 바뀌어 다시 맞출 때. 이때는 글씨 배율(--fs)을 바꾸지 않는다.
     글씨가 작아지면 칸이 낮아지고, 무대가 커지면 글씨가 다시 커지는 되먹임을 막으려고 */
  function fit(fromPanel = false) {
    const box = $('#stage-box');
    const panel = $('#type-panel');
    if (!box || !cv) return;
    const vw = document.documentElement.clientWidth || window.innerWidth, vh = window.innerHeight;
    const z = uiZoom();
    const panelH = panel && panel.offsetHeight ? panel.offsetHeight * z + 22 : 200 * z;
    const availW = vw - 16, availH = vh - panelH - 16;
    let s = Math.min(availW / W, availH / H);
    const si = Math.floor(s);
    if (si >= 2 && si / s > 0.9) s = si;
    s = Math.max(1, s);
    const k = Math.max(1, Math.ceil(s - 0.001));
    if (cv.width !== W * k) { cv.width = W * k; cv.height = H * k; }
    const w = Math.round(W * s), hh = Math.round(H * s);
    cv.style.width = w + 'px';
    cv.style.height = hh + 'px';
    cv.style.imageRendering = Math.abs(s - k) < 0.001 ? 'pixelated' : 'auto';
    box.style.width = w + 'px';
    box.style.height = hh + 'px';
    document.documentElement.style.setProperty('--s', s);
    if (!fromPanel) document.documentElement.style.setProperty('--fs', s >= 2.9 && z === 1 ? 3 : 2);
    document.documentElement.style.setProperty('--stage-w', w + 'px');
    const hud = $('#stage-hud');
    if (hud) hud.style.transform = `scale(${s})`;
    present();
    window.dispatchEvent(new Event('stagefit')); /* 옆자리 도우미가 자리를 다시 잡는다 */
  }

  function load(list, onProgress) {
    const keys = Object.keys(list);
    let done = 0;
    return Promise.all(keys.map((k) => new Promise((res) => {
      const im = new Image();
      im.onload = () => { img[k] = im; done++; if (onProgress) onProgress(done / keys.length); res(); };
      im.onerror = () => { console.warn('그림을 못 불러옴', list[k]); done++; res(); };
      im.src = list[k];
    })));
  }
  function defSheet(name, meta) {
    sheets[name] = Object.assign({ cols: 4, rows: 4 }, meta, { img: img[meta.img || name] });
    return sheets[name];
  }

  function silhouette(sh, color) {
    const key = sh.img.src + '|' + color;
    let c = silCache.get(key);
    if (!c) {
      c = document.createElement('canvas');
      c.width = sh.img.width; c.height = sh.img.height;
      const x = c.getContext('2d');
      x.drawImage(sh.img, 0, 0);
      x.globalCompositeOperation = 'source-in';
      x.fillStyle = color;
      x.fillRect(0, 0, c.width, c.height);
      silCache.set(key, c);
    }
    return c;
  }

  /* 시트의 한 칸을 발 위치 기준으로 그린다 (y = 발이 닿는 땅 줄).
     격투가의 16~31번 칸은 둘째 장(sh.more)에서, 그 그림을 못 불러왔으면 첫째 장의 비슷한 칸(F_ALT)에서 가져온다 */
  function frame(c, sh, f, x, y, o = {}) {
    if (sh && f > 15) { if (sh.more && sh.more.img && f - 16 < (sh.more.n || 16)) { sh = sh.more; f -= 16; } else f = F_ALT[f - 16]; }
    if (!sh || !sh.img) return;
    const cols = sh.cols || 4;
    const sx = (f % cols) * sh.cw, sy = Math.floor(f / cols) * sh.ch;
    /* ay: 발이 닿는 줄. 땅에 퍼지는 불길·돌조각은 이 줄보다 아래로 내려간다 */
    const ax = Math.floor(sh.cw / 2), ay = sh.ay == null ? sh.ch - 1 : sh.ay;
    const src = o.sil ? silhouette(sh, o.sil) : sh.img;
    const a = o.alpha == null ? 1 : o.alpha;
    if (a <= 0) return;
    c.save();
    c.globalAlpha = a;
    if (o.comp) c.globalCompositeOperation = o.comp;
    const X = Math.round(x), Y = Math.round(y);
    if (o.flip) {
      c.translate(X, 0);
      c.scale(-1, 1);
      c.drawImage(src, sx, sy, sh.cw, sh.ch, -ax, Y - ay, sh.cw, sh.ch);
    } else {
      c.drawImage(src, sx, sy, sh.cw, sh.ch, X - ax, Y - ay, sh.cw, sh.ch);
    }
    c.restore();
  }

  /* ===== 도트 글씨 (갈무리 글꼴을 실제 해상도로 찍고 가장자리를 딱 끊는다) ===== */
  function textCanvas(str, o = {}) {
    const font = o.font || 'Galmuri11';
    const size = o.size || 12;
    const weight = (o.bold == null ? font === 'Galmuri11' && size <= 12 : o.bold) ? 'bold ' : ''; /* 작은 글씨는 굵게 찍어야 그림 위에서 읽힌다 */
    const color = o.color || '#fff';
    const outline = o.outline === undefined ? '#10101a' : o.outline;
    const ow = o.ow == null ? 1 : o.ow;
    const grad = o.grad || null;
    const shadow = o.shadow || null;
    const key = [str, font, size, weight, color, outline, ow, grad && grad.join(','), shadow, o.spacing || 0].join('|');
    let c = textCache.get(key);
    /* 오래 안 쓴 글씨부터 버린다 (한꺼번에 비우면 다음 화면에서 수백 개를 다시 찍느라 멈칫한다) */
    if (c) { textCache.delete(key); textCache.set(key, c); return c; }
    if (textCache.size > 600) {
      let n = 0;
      for (const k of textCache.keys()) { textCache.delete(k); if (++n >= 100) break; }
    }
    const m = document.createElement('canvas').getContext('2d');
    m.font = `${weight}${size}px "${font}"`;
    const sp = o.spacing || 0;
    const tw = Math.ceil(m.measureText(str).width + sp * Math.max(0, [...str].length - 1)) + 2;
    const th = Math.ceil(size * 1.25) + 2;
    const base = document.createElement('canvas');
    base.width = tw; base.height = th;
    const b = base.getContext('2d');
    b.font = m.font;
    b.textBaseline = 'top';
    b.fillStyle = '#fff';
    if (sp) { let x = 1; for (const ch of str) { b.fillText(ch, x, 1); x += b.measureText(ch).width + sp; } }
    else b.fillText(str, 1, 1);
    const id = b.getImageData(0, 0, tw, th);
    const d = id.data;
    let top = th, bottom = 0;
    for (let y = 0; y < th; y++) {
      for (let x = 0; x < tw; x++) {
        const k = (y * tw + x) * 4 + 3;
        if (d[k] > 110) { d[k] = 255; if (y < top) top = y; if (y > bottom) bottom = y; } else d[k] = 0;
      }
    }
    /* 글씨 색 (세로 띠 그라데이션 가능) */
    const span = Math.max(1, bottom - top + 1);
    for (let y = 0; y < th; y++) {
      let col = color;
      if (grad) col = grad[Math.min(grad.length - 1, Math.floor(((y - top) / span) * grad.length))] || color;
      const rgb = hexRgb(col);
      for (let x = 0; x < tw; x++) {
        const k = (y * tw + x) * 4;
        if (d[k + 3]) { d[k] = rgb[0]; d[k + 1] = rgb[1]; d[k + 2] = rgb[2]; }
      }
    }
    b.putImageData(id, 0, 0);
    const pad = ow + (shadow ? 1 : 0);
    c = document.createElement('canvas');
    c.width = tw + pad * 2; c.height = th + pad * 2;
    const x = c.getContext('2d');
    if (outline && ow) {
      const sil = document.createElement('canvas');
      sil.width = tw; sil.height = th;
      const s = sil.getContext('2d');
      s.drawImage(base, 0, 0);
      s.globalCompositeOperation = 'source-in';
      s.fillStyle = outline;
      s.fillRect(0, 0, tw, th);
      if (shadow) {
        const sh2 = document.createElement('canvas'); sh2.width = tw; sh2.height = th;
        const s2 = sh2.getContext('2d'); s2.drawImage(base, 0, 0); s2.globalCompositeOperation = 'source-in'; s2.fillStyle = shadow; s2.fillRect(0, 0, tw, th);
        for (let dy = -ow; dy <= ow; dy++) for (let dx = -ow; dx <= ow; dx++) x.drawImage(sh2, pad + dx + 1, pad + dy + 1);
      }
      for (let dy = -ow; dy <= ow; dy++) for (let dx = -ow; dx <= ow; dx++) if (dx || dy) x.drawImage(sil, pad + dx, pad + dy);
    }
    x.drawImage(base, pad, pad);
    c.ox = pad + 1; c.oy = pad + 1;
    textCache.set(key, c);
    return c;
  }
  function hexRgb(h) {
    if (h[0] !== '#') return [255, 255, 255];
    if (h.length === 4) return [parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16), parseInt(h[3] + h[3], 16)];
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  }
  /* align: l / c / r, valign: t / m / b */
  function text(c, str, x, y, o = {}) {
    const t = textCanvas(String(str), o);
    let X = x - t.ox, Y = y - t.oy;
    if (o.align === 'c') X = x - Math.floor(t.width / 2);
    else if (o.align === 'r') X = x - t.width + t.ox;
    if (o.valign === 'm') Y = y - Math.floor(t.height / 2);
    else if (o.valign === 'b') Y = y - t.height + t.oy;
    c.save();
    if (o.alpha != null) c.globalAlpha = o.alpha;
    if (o.scale && o.scale !== 1) {
      const w = t.width * o.scale, hh = t.height * o.scale;
      c.drawImage(t, Math.round(x - (o.align === 'c' ? w / 2 : 0)), Math.round(y - (o.valign === 'm' ? hh / 2 : 0)), Math.round(w), Math.round(hh));
    } else c.drawImage(t, Math.round(X), Math.round(Y));
    c.restore();
    return t;
  }
  /* 자주 바뀌는 숫자(남은 초·점수·체력): 글자마다 한 번만 찍어 두고 이어 붙인다.
     값이 바뀔 때마다 새 글씨를 찍으면(픽셀 읽기 포함) 크롬북에서 프레임이 끊긴다 */
  function num(c, str, x, y, o = {}) {
    const parts = [...String(str)].map((ch) => textCanvas(ch, o));
    if (!parts.length) return;
    const pad = parts[0].ox - 1;
    const adv = parts.map((t) => t.width - 2 - 2 * pad);
    const total = adv.reduce((a, b) => a + b, 0) + 2 + 2 * pad;
    let X = x - parts[0].ox, Y = y - parts[0].oy;
    if (o.align === 'c') X = x - Math.floor(total / 2);
    else if (o.align === 'r') X = x - total + parts[0].ox;
    if (o.valign === 'm') Y = y - Math.floor(parts[0].height / 2);
    else if (o.valign === 'b') Y = y - parts[0].height + parts[0].oy;
    c.save();
    if (o.alpha != null) c.globalAlpha = o.alpha;
    let cx = Math.round(X);
    for (let i = 0; i < parts.length; i++) { c.drawImage(parts[i], cx, Math.round(Y)); cx += adv[i]; }
    c.restore();
  }
  /* 글자마다 색이 다른 낱말: list = [[글자, 색], …]. 무대 위 말풍선에서 친 만큼 색을 바꿔 보여 준다 */
  function lettersWidth(list, o = {}) {
    let w = 0;
    for (const [ch] of list) { const t = textCanvas(ch, Object.assign({}, o, { color: '#fff' })); w += t.width - 2 - 2 * (t.ox - 1); }
    return w;
  }
  function letters(c, list, x, y, o = {}) {
    const total = lettersWidth(list, o);
    let cx = Math.round(o.align === 'c' ? x - total / 2 : o.align === 'r' ? x - total : x);
    const pos = [];
    for (const [ch, col] of list) {
      const t = textCanvas(ch, Object.assign({}, o, { color: col }));
      const adv = t.width - 2 - 2 * (t.ox - 1);
      c.drawImage(t, cx - t.ox + 1, Math.round(y - t.height / 2));
      pos.push([cx, adv]);
      cx += adv;
    }
    return pos;
  }
  /* 오락실 큰 글씨 */
  const BIG = {
    gold: ['#fff7c2', '#ffe14a', '#ffb000', '#ff7a00'],
    red: ['#ffd0c0', '#ff5a3c', '#e01e1e', '#8c0a1e'],
    blue: ['#e0fbff', '#5ee7ff', '#1f8bff', '#3a2bd6'],
    pink: ['#fff0f8', '#ff8fd0', '#ff3fa0', '#b0207a'],
    green: ['#f0ffe0', '#9dff6a', '#2fd65a', '#0f8a4a'],
    white: ['#ffffff', '#e8ecff', '#b8c0e8', '#8890c0'],
    purple: ['#f6e8ff', '#cf8bff', '#9a3dff', '#5a1ab0'],
  };
  function big(c, str, x, y, o = {}) {
    return text(c, str, x, y, Object.assign({ font: 'Galmuri11', bold: true, size: o.size || 24, grad: BIG[o.color || 'gold'], outline: o.outline || '#1a0a14', ow: o.ow || 2, shadow: o.shadow === false ? null : (o.shadowColor || '#000'), align: 'c', valign: 'm' }, o));
  }

  /* ===== 도트 도형 ===== */
  function px(c, x, y, col, s = 1) { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), s, s); }
  function line(c, x0, y0, x1, y1, col, s = 1) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    c.fillStyle = col;
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let e = dx + dy, n = 0;
    while (n++ < 600) {
      c.fillRect(x0, y0, s, s);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * e;
      if (e2 >= dy) { e += dy; x0 += sx; }
      if (e2 <= dx) { e += dx; y0 += sy; }
    }
  }
  function ring(c, cx, cy, r, col, s = 1) {
    c.fillStyle = col;
    const n = Math.max(12, Math.floor(r * 6));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      c.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), s, s);
    }
  }
  function disc(c, cx, cy, r, col) {
    c.fillStyle = col;
    for (let y = -r; y <= r; y++) {
      const w = Math.floor(Math.sqrt(r * r + r * 0.8 - y * y)); /* 위아래 끝에 점 하나가 삐져나오지 않게 조금 넉넉히 */
      c.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2 + 1, 1);
    }
  }
  function ellipse(c, cx, cy, rx, ry, col) {
    c.fillStyle = col;
    for (let y = -ry; y <= ry; y++) {
      const w = Math.floor(rx * Math.sqrt(1 - (y * y) / ((ry + 0.4) * (ry + 0.4))));
      c.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2 + 1, 1);
    }
  }
  /* 표시창: 까만 속을 쇠테가 두른다. (x, y, w, h)는 속의 자리이고 테는 바깥으로 3칸 나간다 */
  const RIM = { brass: ['#fff0b8', '#c8963a', '#6e4310'], steel: ['#e6e2ea', '#8b8691', '#3d3844'] };
  const panes = new Map();
  function pane(c, x, y, w, h, o = {}) {
    const key = [w, h, o.bg, o.rim].join();
    let f = panes.get(key);
    if (!f) {
      const r = RIM[o.rim || 'brass'], O = '#0c0a0f', W = w + 6, H = h + 6;
      f = document.createElement('canvas'); f.width = W; f.height = H;
      const q = f.getContext('2d'), R = (a, b, n, m, col) => { q.fillStyle = col; q.fillRect(a, b, n, m); };
      R(1, 0, W - 2, H, O); R(0, 1, W, H - 2, O);
      R(1, 1, W - 2, H - 2, r[1]); R(1, 1, W - 3, 1, r[0]); R(1, 1, 1, H - 3, r[0]); R(2, H - 2, W - 3, 1, r[2]); R(W - 2, 2, 1, H - 3, r[2]);
      R(2, 2, w + 2, h + 2, O); R(3, 3, w, h, o.bg || '#17131a');
      panes.set(key, f);
    }
    c.drawImage(f, x - 3, y - 3);
  }
  /* 체력 막대: hp는 지금, lag는 방금 깎인 자리. cols는 위에서 아래로 가는 색 */
  const HP = { ok: ['#fff9d8', '#ffe880', '#ffc93a', '#f0a01c', '#b8660c'], low: ['#ffe0c0', '#ffb070', '#ff7a35', '#d84a18', '#8a2208'], hit: ['#ffffff', '#ffb8a0', '#ee513c', '#b8281e', '#6e1010'], pow: ['#e8f8ff', '#9ad8ff', '#3f9cf0', '#2468c0', '#143a7c'], max: ['#ffffff', '#fff3a0', '#ffc93a', '#ff8a1f', '#b84a08'], foe: ['#ffe0d0', '#ff9a78', '#ee513c', '#b02a1c', '#661010'] };
  function life(c, x, y, w, h, hp, lag, cols, o = {}) {
    pane(c, x, y, w, h, { bg: o.bg || '#3a0d12', rim: o.rim });
    const run = (v, cs) => {
      const n = Math.round(w * clamp(v, 0, 1));
      if (!n) return;
      const X = o.rtl ? x + w - n : x;
      for (let i = 0; i < h; i++) { c.fillStyle = cs[Math.min(cs.length - 1, Math.floor((i / h) * cs.length))]; c.fillRect(X, y + i, n, 1); }
      if (n < w) { c.fillStyle = '#ffffff'; c.fillRect(o.rtl ? X : X + n - 1, y, 1, h); }
    };
    if (lag > hp) run(lag, HP.hit);
    run(hp, cols);
    if (o.marks) { c.fillStyle = '#0c0a0f'; for (const m of o.marks) c.fillRect(x + Math.round(w * m), y, 1, h); }
  }
  /* 이름표: 까만 판에 굵은 글씨. 돌려주는 값은 판의 너비 */
  function tag(c, str, x, y, o = {}) {
    const t = textCanvas(String(str), { bold: true, outline: null, color: o.color || '#f6ecd2' }), w = t.width + 8, h = 15, X = Math.round(o.align === 'r' ? x - w : o.align === 'c' ? x - w / 2 : x);
    c.fillStyle = '#0c0a0f'; c.fillRect(X, y, w, h);
    c.fillStyle = o.bg || '#2a2630'; c.fillRect(X + 1, y + 1, w - 2, h - 2);
    c.fillStyle = o.trim || '#c8963a'; c.fillRect(X + 1, y + h - 2, w - 2, 1);
    c.drawImage(t, X + 4, y + ((h - t.height) >> 1) + 1);
    return w;
  }
  /* 글쇠: 누를 수 있는 것은 무대 안에서도 모두 이 모양이다. down이면 눌린 채 */
  const KEYS = { plain: ['#e8dec4', '#fffdf2', '#a89a78'], red: ['#e0443a', '#ff9a80', '#8c1c1c'], gold: ['#ffcf4a', '#fff3b8', '#b8780f'], pink: ['#f07a9c', '#ffc4d4', '#9c3558'] };
  function key(c, x, y, w, h, pal, down) {
    const d = down ? 3 : 0, side = down ? 3 : 6, p = KEYS[pal] || pal;
    c.fillStyle = '#1d1612'; c.fillRect(x + 1, y + d, w - 2, h - d); c.fillRect(x, y + d + 1, w, h - d - 2);
    c.fillStyle = p[2]; c.fillRect(x + 1, y + d + 1, w - 2, h - d - 2);
    c.fillStyle = p[0]; c.fillRect(x + 3, y + d + 1, w - 6, h - d - side - 1);
    c.fillStyle = p[1]; c.fillRect(x + 3, y + d + 1, w - 6, 1); c.fillRect(x + 2, y + d + 2, 1, h - d - side - 3);
  }
  /* 화살표가 그려진 글쇠 (dir: -1 왼쪽, 1 오른쪽). x는 가운데 */
  function arrowKey(c, x, y, dir, down, pal = 'plain') {
    key(c, x - 10, y, 20, 21, pal, down);
    c.fillStyle = '#2a2019';
    for (let i = 0; i < 5; i++) c.fillRect(dir < 0 ? x + 2 - i : x - 3 + i, y + (down ? 3 : 0) + 3 + i, 1, 9 - i * 2);
  }
  /* 동그란 불: 켜짐·꺼짐 */
  function lamp(c, x, y, on) {
    disc(c, x, y, 5, '#0c0a0f'); disc(c, x, y, 4, '#8b6a2a'); disc(c, x, y, 3, on ? '#ffc93a' : '#2a1a14');
    if (on) { c.fillStyle = '#fff9d8'; c.fillRect(x - 2, y - 2, 2, 2); } else { c.fillStyle = '#5a4030'; c.fillRect(x - 2, y - 2, 1, 1); }
  }
  /* 도트 막대 (체력·게이지): 위쪽 밝은 줄, 아래 어두운 줄 */
  function bar(c, x, y, w, h, frac, cols, o = {}) {
    c.fillStyle = o.frame || '#0b0b14';
    c.fillRect(x - 1, y - 1, w + 2, h + 2);
    c.fillStyle = o.bg || '#2a1420';
    c.fillRect(x, y, w, h);
    const fw = Math.round(w * clamp(frac, 0, 1));
    if (fw <= 0) return;
    const fx0 = o.rtl ? x + w - fw : x;
    c.fillStyle = cols[1]; c.fillRect(fx0, y, fw, h);
    c.fillStyle = cols[0]; c.fillRect(fx0, y, fw, Math.max(1, Math.floor(h / 3)));
    c.fillStyle = cols[2]; c.fillRect(fx0, y + h - Math.max(1, Math.floor(h / 4)), fw, Math.max(1, Math.floor(h / 4)));
    if (o.ticks) { c.fillStyle = 'rgba(0,0,0,.35)'; for (let i = o.ticks; i < w; i += o.ticks) c.fillRect(x + i, y, 1, h); }
  }

  /* ===== 이펙트 시트 =====
     elem: 원소 폭발(128칸, 줄 = 바람·얼음·바위·번개)
     fx_*: 색마다 한 장(125칸, 줄 = 작은 불꽃·큰 불꽃·기운·땅울림) */
  const FXROW = { light: 0, heavy: 1, aura: 2, shock: 3, wind: 0, ice: 1, rock: 2, elec: 3 };
  /* 칸 안에서 기준이 되는 높이: 폭발은 가운데, 기운·땅울림·바위는 땅에 닿는 줄 */
  const FXBASE = { aura: 118, shock: 113, rock: 112 };
  function fxFrame(c, sheet, row, f, x, y, o = {}) {
    const im = img[sheet];
    if (!im) return;
    const n = sheet === 'elem' ? 128 : 125;
    const by = FXBASE[row] == null ? n >> 1 : FXBASE[row];
    const X = Math.round(x), Y = Math.round(y) - by;
    c.save();
    if (o.alpha != null) c.globalAlpha = o.alpha;
    if (o.comp) c.globalCompositeOperation = o.comp;
    if (o.flip) { c.translate(X, 0); c.scale(-1, 1); c.drawImage(im, f * n, FXROW[row] * n, n, n, -(n >> 1), Y, n, n); }
    else c.drawImage(im, f * n, FXROW[row] * n, n, n, X - (n >> 1), Y, n, n);
    c.restore();
  }

  /* ===== 파티클 ===== */
  const parts = [];
  const P = {
    add(p) { if (parts.length > 900) parts.shift(); parts.push(Object.assign({ t: 0, life: 0.5, vx: 0, vy: 0, g: 0, drag: 0, s: 1, col: '#fff', type: 'px' }, p)); },
    burst(x, y, o = {}) {
      const n = o.n || 14;
      const cols = o.cols || ['#fff', '#fff6a8', '#ffd23f', '#ff8a1f'];
      for (let i = 0; i < n; i++) {
        const a = (o.dir != null ? o.dir + rand(-o.spread || -1, o.spread || 1) : rand(0, Math.PI * 2));
        const sp = rand(o.min || 60, o.max || 220);
        P.add({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.18, o.life || 0.45), col: pick(cols), s: o.s || (Math.random() < 0.3 ? 2 : 1), g: o.g || 0, drag: o.drag == null ? 3 : o.drag, type: o.type || 'spark' });
      }
    },
    spark(x, y, power = 1, cols) {
      P.add({ x, y, type: 'star', life: 0.16 + power * 0.04, r: 8 + power * 5, col: '#fff' });
      P.add({ x, y, type: 'ringx', life: 0.22 + power * 0.05, r: 4, r2: 16 + power * 8, col: cols ? cols[1] : '#ffe14a' });
      P.burst(x, y, { n: 8 + power * 6, cols, max: 160 + power * 70 });
    },
    /* 이펙트 시트 한 줄을 네 장 차례로 */
    fx(sheet, row, x, y, o = {}) { P.add({ x, y, type: 'spr', sheet, row, life: o.life || 0.3, flip: o.flip, comp: o.comp, alpha: o.alpha, vx: o.vx || 0, vy: o.vy || 0 }); },
    num(x, y, str, o = {}) { P.add({ x, y, type: 'text', str: String(str), vy: o.vy || -40, g: o.g == null ? 60 : o.g, life: o.life || 0.9, o }); },
    clear() { parts.length = 0; },
    update(dt) {
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.t += dt;
        if (p.t >= p.life) { parts.splice(i, 1); continue; }
        p.vy += p.g * dt;
        if (p.drag) { const k = Math.max(0, 1 - p.drag * dt); p.vx *= k; p.vy *= k; }
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.floor != null && p.y > p.floor) { p.y = p.floor; p.vy *= -0.4; p.vx *= 0.7; }
      }
    },
    draw(c) {
      for (const p of parts) {
        const k = p.t / p.life;
        if (p.type === 'px') px(c, p.x, p.y, p.col, p.s);
        else if (p.type === 'spark') {
          const len = Math.max(1, Math.hypot(p.vx, p.vy) * 0.03);
          const a = Math.atan2(p.vy, p.vx);
          line(c, p.x, p.y, p.x - Math.cos(a) * len, p.y - Math.sin(a) * len, k < 0.5 ? p.col : '#ff8a1f', p.s);
        } else if (p.type === 'star') {
          const r = p.r * (1 - k * 0.6);
          c.fillStyle = p.col;
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2 + 0.2;
            const rr = i % 2 ? r * 0.45 : r;
            line(c, p.x, p.y, p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr, i % 2 ? '#ffe14a' : '#fff', i % 2 ? 1 : 2);
          }
          disc(c, p.x, p.y, Math.max(1, Math.round(r * 0.3)), '#fff');
        } else if (p.type === 'ringx') {
          ring(c, p.x, p.y, lerp(p.r, p.r2, ease.outCubic(k)), k < 0.6 ? '#fff' : p.col, k < 0.4 ? 2 : 1);
        } else if (p.type === 'text') {
          const o = Object.assign({ align: 'c', valign: 'm' }, p.o, { alpha: k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1 });
          const sc = p.o.pop ? (k < 0.12 ? lerp(1.8, 1, k / 0.12) : 1) : 1;
          if (p.o.big) big(c, p.str, p.x, p.y, Object.assign({}, o, { scale: sc }));
          else text(c, p.str, p.x, p.y, Object.assign({}, o, { scale: sc }));
        } else if (p.type === 'spr') fxFrame(c, p.sheet, p.row, Math.min(3, Math.floor(k * 4)), p.x, p.y, p);
        else if (p.type === 'fn') p.fn(c, p, k);
      }
    },
    get list() { return parts; },
  };

  /* ===== 화면 효과 ===== */
  function shake(a = 4, t = 0.25) { if (!Settings.get('shake')) return; fx.shake = Math.max(fx.shake, a); fx.shakeT = Math.max(fx.shakeT, t); }
  function flash(col = '#fff', a = 0.8, decay = 6) { if (!Settings.get('flash')) a *= 0.25; fx.flash = Math.max(fx.flash, a); fx.flashColor = col; fx.flashDecay = decay; }
  function hitstop(frames) { fx.stop = Math.max(fx.stop, frames); }
  function slowmo(k, t) { fx.slow = k; fx.slowT = t; }
  function stepFx(dt) {
    if (fx.shakeT > 0) { fx.shakeT -= dt; if (fx.shakeT <= 0) fx.shake = 0; }
    if (fx.flash > 0) fx.flash = Math.max(0, fx.flash - dt * fx.flashDecay);
    if (fx.slowT > 0) { fx.slowT -= dt; if (fx.slowT <= 0) fx.slow = 1; }
  }
  function shakeOffset() {
    if (fx.shake <= 0) return [0, 0];
    const a = fx.shake * Math.min(1, fx.shakeT * 4);
    return [Math.round(rand(-a, a)), Math.round(rand(-a, a))];
  }
  function drawFlash(c) {
    if (fx.flash > 0.01) { c.save(); c.globalAlpha = Math.min(1, fx.flash); c.fillStyle = fx.flashColor; c.fillRect(0, 0, W, H); c.restore(); }
  }
  /* 양끝이 이어지는 그림을 그대로 이어 붙인다 */
  function tileX(c, im, offX, y = 0) {
    if (!im) return;
    const w = im.width;
    for (let x = -Math.round(((offX % w) + w) % w); x < W; x += w) c.drawImage(im, x, y);
  }
  /* 배경을 좌우 뒤집어 이어 붙여 끝없이 흐르게 */
  function tileMirror(c, im, offX, y = 0, h) {
    if (!im) return;
    const w = im.width;
    const hh = h || im.height;
    let start = Math.floor(offX / w);
    const x0 = -(((offX % w) + w) % w);
    for (let i = 0, x = x0; x < W; i++, x += w) {
      const idx = start + i;
      if (idx % 2 === 0) c.drawImage(im, 0, 0, w, im.height, Math.round(x), y, w, hh);
      else { c.save(); c.translate(Math.round(x) + w, y); c.scale(-1, 1); c.drawImage(im, 0, 0, w, im.height, 0, 0, w, hh); c.restore(); }
    }
  }

  return {
    W, H, init, fit, present, load, img, sheets, defSheet, frame, silhouette, text, textCanvas, num, letters, lettersWidth, big, BIG, fxFrame,
    px, line, ring, disc, ellipse, pane, life, HP, tag, key, arrowKey, lamp, bar, P, shake, flash, hitstop, slowmo, stepFx, shakeOffset, drawFlash, fx, tileMirror, tileX,
    get ctx() { return ctx; }, get cv() { return cv; },
  };
})();

/* =========================================================
   무대 배경: 그림에서 오려 둔 조각(구경꾼, 등불, 종이)을 따로 움직이고
   불빛과 김, 번개를 더해 가만히 있는 그림을 살아 있게 만든다
   ========================================================= */
const Stage = (() => {
  const W = 448;
  /* o: t 시각, cam 화면이 밀린 만큼, beat 구경꾼이 까딱인 만큼, hot 구경꾼이 들썩이는 중, stir 보스가 힘을 모으는 중 */
  function draw(c, id, x, o = {}) {
    const st = STAGES[id], im = st && G.img[st.img], t = o.t || 0, cam = o.cam || 0;
    if (!im) return;
    /* 벽과 구경꾼은 천천히, 앞바닥은 빨리 밀려 깊이가 생긴다 */
    const far = Math.round(cam * 0.66), X = x - far;
    c.drawImage(im, X, 0);
    if (cam && st.floor) for (let y = st.floor; y < G.H; y += 4) c.drawImage(im, 0, y, W, 4, x - Math.round(lerp(far, cam, (y - st.floor) / (G.H - 4 - st.floor))), y, W, 4);
    if (st.bolts) bolts(c, st, X, t, o.stir);
    if (st.crowd) crowd(c, st, X, t, o);
    if (st.lamps) lamps(c, st, X, t);
    if (st.papers) papers(c, st, X, t, o.stir);
    if (st.glow) glows(c, st, X, t);
    if (st.flames) for (const [fx, fy, w] of st.flames) flame(c, X + fx, fy, w, t, st.flameCols, o.stir);
    if (st.steam) steam(c, st, X, t);
    if (st.birds) birds(c, X, t);
  }

  /* 구경꾼: 뒷줄 둘, 앞줄 둘이 엇갈려 까딱이고, 큰 기술이 터지면 들썩인다 */
  function crowd(c, st, X, t, o) {
    const cr = st.crowd, im = G.img[cr.img], P = o.beat || 0;
    if (!im) return;
    const up = (g) => { const w = Math.sin(P + g * 1.9); return REDUCED ? 0 : o.hot ? Math.round(Math.abs(w) * cr.hop) : w > 0.25 ? 1 : 0; };
    for (let g = 0; g < 4; g++) c.drawImage(im, 0, g * cr.h, W, cr.h, X, cr.y - up(g), W, cr.h);
    c.drawImage(im, 0, 4 * cr.h, W, cr.h, X + (REDUCED ? 0 : Math.round(Math.sin(P * 1.7) * (o.hot ? 1.4 : 0.9))), cr.y - up(cr.arm), W, cr.h);
    /* 구경꾼 사이에서 사진기가 번쩍인다 */
    if (cr.snap && o.hot && !REDUCED) for (let i = 0; i < 4; i++) {
      const n = t * 3.2 + i * 0.29, q = Math.floor(n) * 7 + i * 13;
      if (n % 1 > 0.16) continue;
      const fx = X + cr.snap[0] + ((q * 53) % cr.snap[1]), fy = cr.snap[2] + (q * 5) % 9;
      c.fillStyle = '#ffffff'; c.fillRect(fx - 3, fy, 7, 1); c.fillRect(fx, fy - 3, 1, 7); c.fillRect(fx - 1, fy - 1, 3, 3);
    }
  }
  /* 줄에 매달린 등불: 줄에서 멀어질수록 크게 흔들린다 */
  function lamps(c, st, X, t) {
    const im = G.img[st.crowd.img], y0 = st.crowd.h * 5;
    if (!im) return;
    for (const [x, y, w, h] of st.lamps) {
      const s = REDUCED ? 0 : Math.sin(t * 1.7 - x * 0.02) * 2 + Math.sin(t * 2.9 + x) * 0.6;
      for (let i = 0; i < 4; i++) {
        const a = Math.round((h * i) / 4), b = Math.round((h * (i + 1)) / 4);
        c.drawImage(im, x, y0 + y + a, w, b - a, X + x + Math.round((s * (i + 0.3)) / 3), y + a, w, b - a);
      }
    }
  }
  /* 도서관에 떠다니는 종이. 보스가 힘을 모으면 휘몰아친다 */
  function papers(c, st, X, t, stir) {
    const p = st.papers, im = G.img[p.img], a = stir ? 2.4 : 1, v = stir ? 2.2 : 1;
    if (!im) return;
    p.at.forEach(([x, y, w, h], i) => {
      const dx = REDUCED ? 0 : Math.round(Math.sin(t * 0.55 * v + i * 2.1) * 6 * a), dy = REDUCED ? 0 : Math.round(Math.sin(t * 0.9 * v + i * 1.3) * 4 * a);
      c.drawImage(im, x, y - p.y, w, h, X + x + dx, y + dy, w, h);
    });
  }
  /* 불빛 무리: 도트 무늬로 옅어지는 동그라미를 빛처럼 더한다 */
  const halos = {};
  function halo(r, col) {
    const key = r + col;
    if (halos[key]) return halos[key];
    const cv = document.createElement('canvas'), n = r * 2 + 1; cv.width = cv.height = n;
    const x = cv.getContext('2d');
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const v = Math.max(0, 1 - Math.hypot(i - r, j - r) / r) * 5, lv = Math.floor(v) + (v % 1 > ((i + j) % 2 ? 0.66 : 0.33) ? 1 : 0);
      if (lv > 0) { x.fillStyle = `rgba(${col},${(lv * 0.075).toFixed(3)})`; x.fillRect(i, j, 1, 1); }
    }
    return (halos[key] = cv);
  }
  /* 불빛 하나: [x, y, 반지름, 깜빡임(0 은은히, 1 불꽃처럼), 빛깔] */
  function glows(c, st, X, t) {
    const hang = (st.lamps || []).map(([x, y, w, h]) => [x + (w >> 1), y + Math.round(h * 0.42), 24, 0]);
    c.save();
    c.globalCompositeOperation = 'lighter';
    [...st.glow, ...hang].forEach(([x, y, r, fire, col], i) => {
      c.globalAlpha = REDUCED ? 0.6 : fire ? 0.6 + 0.4 * Math.abs(Math.sin(t * 9 + i) * Math.sin(t * 5.3)) : 0.62 + 0.24 * Math.sin(t * 2.1 + i * 1.7);
      c.drawImage(halo(r, col || '255,150,60'), X + x - r, y - r);
    });
    c.restore();
  }
  /* 화로 위로 날름거리는 불꽃 */
  function flame(c, x, y, w, t, cols, stir) {
    const n = stir ? 26 : 16, high = stir ? 1.7 : 1;
    for (let i = 0; i < n; i++) {
      const k = (t * 1.5 + i / n + ((i * 7) % 5) * 0.03) % 1, u = ((i * 37) % 19) / 18 - 0.5;
      const r = Math.max(0, Math.round((1 - k) * 4.4 * (1 - Math.abs(u)))), px = Math.round(x + u * w * (1 - k * 0.7) + Math.sin(t * 8 + i) * 1.6), py = Math.round(y - k * (18 + (i % 4) * 4) * high);
      c.globalAlpha = k < 0.75 ? 0.9 : (1 - k) * 3.6;
      G.disc(c, px, py, r, k < 0.28 ? cols[0] : k < 0.6 ? cols[1] : cols[2]);
    }
    c.globalAlpha = 1;
  }
  function steam(c, st, X, t) {
    for (const [x, y, w] of st.steam) for (let i = 0; i < 7; i++) {
      const k = (t * 0.34 + i / 7) % 1, r = 2 + Math.round(k * 5);
      c.globalAlpha = 0.34 * Math.sin(Math.min(1, k * 1.25) * Math.PI);
      G.disc(c, Math.round(X + x + Math.sin(k * 7 + i * 2) * (2 + k * 6) + ((i * 5) % w) - w / 2), Math.round(y - k * 58), r, i % 2 ? '#e8d2b4' : '#bfa8a0');
    }
    c.globalAlpha = 1;
  }
  /* 산 너머에서 나와 물탱크 뒤로 지나가는 새 몇 마리 */
  function birds(c, X, t) {
    c.fillStyle = '#26305e';
    for (let i = 0; i < 5; i++) {
      const x = 470 - ((t * 15 + i * 13 + (i > 2 ? 210 : 0)) % 520);
      if ((x > 30 && x < 92) || x > 322) continue;
      const px = Math.round(X + x), y = 43 + ((i * 11) % 14) + Math.round(Math.sin(t * 1.3 + i) * 2), f = Math.floor(t * 6 + i * 1.7) % 4, d = f === 0 ? -1 : f === 2 ? 1 : 0;
      c.fillRect(px, y, 2, 1); c.fillRect(px - 2, y + d, 2, 1); c.fillRect(px + 2, y + d, 2, 1);
    }
  }
  /* 번개: 평소에는 꺼진 하늘을 덮어 두었다가 걷어 낸다. 보스가 힘을 모으면 자주 친다 */
  function bolts(c, st, X, t, stir) {
    const b = st.bolts, im = G.img[b.img];
    if (!im || REDUCED) return;
    let lit = 0;
    for (const [x, w, every, off] of b.at) {
      const k = (t + off) % (stir ? every * 0.35 : every), dark = k < 0.07 || (k > 0.13 && k < 0.36) ? 0 : k >= 0.36 && k < 0.7 ? (k - 0.36) / 0.34 : 1;
      if (dark > 0) { c.globalAlpha = dark; c.drawImage(im, x, 0, w, b.h, X + x, 0, w, b.h); }
      if (dark < 0.5) lit++;
    }
    /* 번쩍이는 동안 온 마당이 환해진다 */
    if (lit) { c.globalAlpha = 0.09 + lit * 0.03; c.fillStyle = '#ffb0b0'; c.fillRect(0, 0, G.W, G.H); }
    c.globalAlpha = 1;
  }
  return { draw };
})();

/* 옆자리 도우미: 무대 양옆 빈 자리를 쓴다
   왼쪽  — 이렇게 해요(모드 설명) · 글쇠 도우미(다음에 누를 글쇠와 손가락)
   오른쪽 — 이번 주 TOP 5 · 속도계(지금 타수·정확도·내 최고 기록)
   그리고 친 글자가 무대로 날아가는 연출, 자주 틀린 글자 모으기를 맡는다 */
'use strict';
const Coach = (() => {
  const W = 256; /* 옆자리 칸 폭(px) */
  /* 두벌식 자판. [글쇠, e.code, 손가락] — 손가락: 왼손 새끼부터 0~3, 오른손 집게부터 4~7, 엄지 8 */
  const ROWS = [
    [['ㅂ', 'KeyQ', 0], ['ㅈ', 'KeyW', 1], ['ㄷ', 'KeyE', 2], ['ㄱ', 'KeyR', 3], ['ㅅ', 'KeyT', 3], ['ㅛ', 'KeyY', 4], ['ㅕ', 'KeyU', 4], ['ㅑ', 'KeyI', 5], ['ㅐ', 'KeyO', 6], ['ㅔ', 'KeyP', 7], ['지움', 'Backspace', 7, 'w']],
    [['ㅁ', 'KeyA', 0], ['ㄴ', 'KeyS', 1], ['ㅇ', 'KeyD', 2], ['ㄹ', 'KeyF', 3, 'home'], ['ㅎ', 'KeyG', 3], ['ㅗ', 'KeyH', 4], ['ㅓ', 'KeyJ', 4, 'home'], ['ㅏ', 'KeyK', 5], ['ㅣ', 'KeyL', 6], ['Enter', 'Enter', 7, 'w']],
    [['⇧', 'ShiftLeft', 0, 's'], ['ㅋ', 'KeyZ', 0], ['ㅌ', 'KeyX', 1], ['ㅊ', 'KeyC', 2], ['ㅍ', 'KeyV', 3], ['ㅠ', 'KeyB', 3], ['ㅜ', 'KeyN', 4], ['ㅡ', 'KeyM', 4], [',', 'Comma', 5], ['.', 'Period', 6], ['/', 'Slash', 7], ['⇧', 'ShiftRight', 7, 's']],
    [['Space', 'Space', 8, 'sp']],
  ];
  const FINGER = ['왼손 새끼손가락', '왼손 약손가락', '왼손 가운뎃손가락', '왼손 집게손가락', '오른손 집게손가락', '오른손 가운뎃손가락', '오른손 약손가락', '오른손 새끼손가락', '엄지손가락'];
  const SHIFT = { ㅃ: 'ㅂ', ㅉ: 'ㅈ', ㄸ: 'ㄷ', ㄲ: 'ㄱ', ㅆ: 'ㅅ', ㅒ: 'ㅐ', ㅖ: 'ㅔ', '?': '/' };
  const NAMED = { ' ': '띄어쓰기', '.': '마침표', ',': '쉼표', '?': '물음표', '!': '느낌표', '/': '빗금' };
  const byKey = {}, byCode = {};
  for (const r of ROWS) for (const k of r) { byCode[k[1]] = k; if (!byKey[k[0]]) byKey[k[0]] = k; }
  byKey[' '] = byCode.Space; byKey['⌫'] = byCode.Backspace; byKey['↵'] = byCode.Enter;

  let root = null, L, R, els = {}, mode = null, shown = false;
  let cur = null, best = null, gaugeT = 0, tickT = 0, lastKpm = 0, topReq = 0;
  let game = null; /* 이번 판에서 틀린 글자 { 글자: 번 } */

  /* ---------- 옆자리 만들기 ---------- */
  function build() {
    root = $('#scr-play');
    L = document.createElement('aside'); L.className = 'side left'; L.hidden = true; L.setAttribute('aria-hidden', 'true');
    R = document.createElement('aside'); R.className = 'side right'; R.hidden = true; R.setAttribute('aria-hidden', 'true');
    L.innerHTML = `<div class="sd-box sd-how"><h4>이렇게 해요</h4><ol id="sd-how"></ol></div>
      <div class="sd-box sd-kbd" id="sd-kbd"><h4>글쇠 도우미</h4>
        <div class="kb">${ROWS.map((r, i) => `<div class="kr r${i}">${r.map((k) => `<i class="k f${k[2]} ${k[3] || ''}" data-c="${k[1]}">${k[0]}</i>`).join('')}</div>`).join('')}</div>
        <div class="kh"><b id="kh-key"></b><span id="kh-f">글을 치기 시작하면 다음 글쇠를 알려 줘요</span></div>
      </div>`;
    R.innerHTML = `<div class="sd-box sd-top"><h4 id="sd-top-h">이번 주 TOP 5</h4><ol id="sd-top"></ol><p id="sd-gap"></p></div>
      <div class="sd-box sd-spd"><h4>속도계<small id="sd-best"></small></h4><canvas id="sd-g" width="112" height="92"></canvas>
        <div class="sg-row"><span>정확도<b id="sd-acc">—</b></span><span>틀린 글자<b id="sd-err">0</b></span></div></div>`;
    root.append(L, R);
    $$('.k', L).forEach((el) => { els[el.dataset.c] = el; });
    const g = $('#sd-g', R).getContext('2d'); g.imageSmoothingEnabled = false;
    window.addEventListener('stagefit', layout);
    document.addEventListener('keydown', (e) => { if (mode) press(e.code); }, { capture: true });
  }
  /* 무대 옆에 자리가 있을 때만 보여 준다 */
  function layout() {
    if (!root) return;
    const wrap = $('#play-wrap');
    if (!mode || !wrap || !wrap.offsetParent) { L.hidden = R.hidden = true; shown = false; return; }
    const w = wrap.getBoundingClientRect();
    const gap = w.left - 9;
    shown = gap >= W + 6;
    L.hidden = R.hidden = !shown;
    if (!shown) return;
    /* 큰 화면에서는 옆자리 칸도 함께 키운다(자리가 되는 만큼) */
    const z = clamp(Math.floor((gap - 6) / W * 20) / 20, 1, uiZoom()), cw = W * z;
    const x = Math.round(Math.max(4, Math.min(gap - cw - 12, (gap - cw) / 2)));
    for (const [el, s] of [[L, 'left'], [R, 'right']]) { el.style.zoom = z; el.style[s] = x / z + 'px'; el.style.top = (w.top - 8) / z + 'px'; el.style.height = (w.height + 8) / z + 'px'; /* 화면 틀이 위로 8px 나와 있다 */ }
    L.classList.toggle('no-kbd', Settings.get('kbd') === false);
  }

  /* ---------- 글쇠 도우미 ---------- */
  let hot = [], pressed = [];
  function press(code) {
    const el = els[code];
    if (!el || !shown) return;
    const ok = !cur || !Typer.active || Typer.locked || cur.code === code || (cur.shift && /^Shift/.test(code)) || code === 'Backspace';
    el.classList.remove('hit', 'miss'); void el.offsetWidth;
    el.classList.add(ok ? 'hit' : 'miss');
    pressed.push(el);
    setTimeout(() => { el.classList.remove('hit', 'miss'); }, 130);
  }
  /* 다음에 눌러야 할 글쇠 하나 */
  function nextKey(st, opts) {
    const t = Typer.target;
    if (!st || !t) return null;
    const n = st.v.length;
    let q = null;
    const last = n - 1;
    if (st.bad && !(opts.allowErrors && !(n <= t.length && st.chars[last] === 'bad' && st.composing))) q = '⌫';
    else if (st.composing && last < t.length && last >= 0) {
      const a = Hangul.isHangul(st.v[last]) ? Hangul.keySeq(st.v[last]) : [];
      const b = seq(t[last]).concat(t[last + 1] ? seq(t[last + 1]) : []);
      q = b[a.length];
      if (q == null) q = 'end';
    } else q = n < t.length ? seq(t[n])[0] : 'end';
    if (q === 'end') { const ks = opts.keys || ['Enter']; q = ks.includes(' ') ? ' ' : opts.submit === 'auto' && !st.composing ? null : opts.allowErrors ? ' ' : '↵'; }
    if (q == null) return null;
    if (q === '!') return { ch: '!', code: '', shift: true, f: 0, text: 'Shift를 누른 채 숫자 1' };
    const base = SHIFT[q] || q, k = byKey[base];
    if (!k) return null;
    const shift = !!SHIFT[q];
    const name = q === '⌫' ? '지우고 다시' : q === '↵' ? 'Enter로 넘기기' : q === ' ' && n >= t.length ? 'Space로 넘기기' : NAMED[q] || '';
    return { ch: q === '⌫' ? '←' : q === '↵' ? 'Enter' : q === ' ' ? 'Space' : q, code: k[1], shift, f: k[2], text: (name ? name + ' · ' : '') + (shift ? `${k[2] < 4 ? '오른쪽' : '왼쪽'} Shift + ` : '') + FINGER[k[2]] };
  }
  const seq = (c) => (Hangul.isHangul(c) ? Hangul.keySeq(c) : [c]);
  function showKey(k) {
    const same = cur && k && cur.ch === k.ch && cur.text === k.text;
    cur = k;
    if (!shown || same) return;
    for (const el of hot) el.classList.remove('on');
    hot = [];
    const kh = $('#kh-key'), kf = $('#kh-f');
    if (!k) { kh.textContent = ''; kh.className = ''; kf.textContent = '잘하고 있어요!'; return; }
    if (els[k.code]) hot.push(els[k.code]);
    if (k.shift) hot.push(els[k.f < 4 && k.code ? 'ShiftRight' : 'ShiftLeft']);
    for (const el of hot) el.classList.add('on');
    kh.textContent = k.ch; kh.className = `f${k.f}${k.ch.length > 1 ? ' wd' : ''}`;
    kf.textContent = k.text;
  }

  /* ---------- 속도계 ---------- */
  function liveStats() {
    const st = mode && mode.stats && mode.stats();
    if (!st) return null;
    let ek = 0, et = 0;
    if (Typer.active && Typer.startedAt && Typer.state) {
      const t = Typer.target;
      Typer.state.chars.forEach((x, i) => { if (x === 'ok') ek += Hangul.keysOf(t[i]); });
      et = Typer.elapsed();
    }
    return { kpm: st.live(ek, et), acc: st.chars > 0 ? st.acc : null, errors: st.errors + (Typer.active ? Typer.errors : 0) };
  }
  const DIAL = { cx: 56, cy: 45, from: 150, sweep: 240 };
  let dialFace = null;
  /* 눈금 숫자. 글꼴로 찍으면 서로 닿아서 너비 4, 높이 7인 작은 숫자를 따로 둔다 (한 줄이 16진수 한 글자) */
  const TINY = ['6999996', '4c4444e', '691248f', '6916196', '26aaf22', 'f8e1196', '688e996', 'f112244', '6996996', '6997116'];
  function tiny(c, n, x, y, col) {
    const adv = (d) => (d === '1' ? 4 : 5), s = [...String(n)];
    let X = Math.round(x - s.reduce((a, d) => a + adv(d), -1) / 2); const Y = Math.round(y - 3.5);
    c.fillStyle = col;
    for (const d of s) {
      [...TINY[d]].forEach((h, j) => { for (let i = 0; i < 4; i++) if (parseInt(h, 16) & (8 >> i)) c.fillRect(X + i, Y + j, 1, 1); });
      X += adv(d);
    }
  }
  /* 눈금판은 최고 눈금이 바뀔 때만 다시 그린다 */
  function face(max, mark) {
    const key = max + '/' + mark;
    if (dialFace && dialFace.key === key) return dialFace;
    const f = document.createElement('canvas'), { cx, cy, from, sweep } = DIAL; f.width = 112; f.height = 92; f.key = key;
    const c = f.getContext('2d'), at = (v) => ((from + sweep * v) * Math.PI) / 180;
    G.disc(c, cx, cy, 45, '#0c0a0f'); G.disc(c, cx, cy, 44, '#6b6475'); G.disc(c, cx - 1, cy - 1, 43, '#cdc9d2'); G.disc(c, cx, cy, 42, '#827d88'); G.disc(c, cx, cy, 40, '#0c0a0f');
    G.disc(c, cx, cy, 39, '#cdb987'); G.disc(c, cx - 1, cy - 1, 38, '#f6ecd2');
    /* 빛깔 띠: 점마다 각도를 재서 빈틈없이 칠한다 */
    for (let y = -38; y <= 38; y++) for (let x = -38; x <= 38; x++) {
      const d = Math.hypot(x, y), v = ((Math.atan2(y, x) * 180 / Math.PI - from + 720) % 360) / sweep;
      if (d >= 33.5 && d < 37.5 && v <= 1) G.px(c, cx + x, cy + y, v < 0.5 ? '#38a898' : v < 0.8 ? '#efb02a' : '#dc4030');
    }
    for (let i = 0; i <= 20; i++) {
      const a = at(i / 20), big = i % 5 === 0;
      G.line(c, cx + Math.cos(a) * 37, cy + Math.sin(a) * 37, cx + Math.cos(a) * (big ? 29 : 32), cy + Math.sin(a) * (big ? 29 : 32), '#2b2118');
    }
    for (const v of [0.25, 0.5, 0.75]) { const a = at(v), r = 21; tiny(c, Math.round(max * v), cx + Math.cos(a) * r, cy + Math.sin(a) * r, '#5e472c'); }
    if (mark) { const a = at(clamp(mark / max, 0, 1)); for (let r = 33; r <= 41; r++) { const w = Math.max(0, r - 37) >> 1; c.fillStyle = '#1f5aa8'; c.fillRect(Math.round(cx + Math.cos(a) * r) - w, Math.round(cy + Math.sin(a) * r) - w, w * 2 + 1, w * 2 + 1); } }
    return (dialFace = f);
  }
  function drawGauge(kpm) {
    const c = $('#sd-g', R).getContext('2d'), { cx, cy, from, sweep } = DIAL;
    const max = Math.max(200, Math.ceil((Math.max(best || 0, kpm) * 1.25) / 100) * 100), fast = best && kpm > best;
    c.clearRect(0, 0, 112, 92);
    c.drawImage(face(max, best || 0), 0, 0);
    /* 바늘: 빠를수록 살짝 떤다 */
    const a = ((from + sweep * clamp(kpm / max, 0, 1)) * Math.PI) / 180 + (kpm > 20 ? Math.sin(performance.now() / 45) * 0.014 : 0), ca = Math.cos(a), sa = Math.sin(a);
    for (const [d, col] of [[1, 'rgba(43,33,24,.3)'], [0, '#c41e1e']]) for (let r = -7; r <= 35; r++) { const w = r < 14 ? 1.4 : r < 28 ? 0.8 : 0; for (let q = -w; q <= w; q += 0.7) G.px(c, cx + d + ca * r - sa * q, cy + d + sa * r + ca * q, col); }
    G.disc(c, cx, cy, 5, '#0c0a0f'); G.disc(c, cx, cy, 4, '#47434c'); G.px(c, cx - 2, cy - 2, '#d3cfd8', 2);
    G.pane(c, cx - 25, 65, 50, 23, { rim: 'steel' });
    G.num(c, Math.round(kpm), cx + 1, 81, { align: 'c', valign: 'm', size: 24, bold: true, color: fast ? '#8fe06a' : '#ffc93a', outline: null });
    $('#sd-best').textContent = fast ? '신기록 속도!' : best ? `내 최고 ${best}타` : '1분에 치는 타수';
  }
  function tick() {
    if (!mode || !shown || Play.ended) return;
    if (!Typer.active && cur) showKey(null);
    const s = liveStats();
    const kpm = s ? s.kpm : 0;
    lastKpm += (kpm - lastKpm) * 0.35;
    drawGauge(lastKpm < 1 ? 0 : lastKpm);
    $('#sd-acc').textContent = s && s.acc != null ? Math.round(s.acc) + '%' : '—';
    $('#sd-err').textContent = s ? s.errors : 0;
  }

  /* ---------- 이번 주 TOP 5 ---------- */
  const topCache = {};
  async function top5() {
    const id = mode && mode.id, req = ++topReq;
    if (!id) return;
    const key = weekKey();
    let rows = topCache[id] && Date.now() - topCache[id].t < 90000 ? topCache[id].rows : null;
    if (!rows) { rows = await Store.board(id, key, 5); topCache[id] = { t: Date.now(), rows }; }
    if (req !== topReq || !mode) return;
    const me = Store.user && Store.user.pid;
    $('#sd-top-h').textContent = `이번 주 ${Store.mode === 'local' ? '이 기기' : '우리 반'} TOP 5`;
    const li = [];
    for (let i = 0; i < 5; i++) { const r = rows[i]; li.push(r ? `<li class="${Store.ownerOf(r) === me ? 'me' : ''}"><i>${i + 1}</i><span>${esc(r.name)}</span><b>${fmt(r.kpm)}</b></li>` : `<li class="no"><i>${i + 1}</i><span>비어 있어요</span><b>—</b></li>`); }
    $('#sd-top').innerHTML = li.join('');
    const i = rows.findIndex((r) => Store.ownerOf(r) === me);
    const goal = i > 0 ? rows[i - 1] : i < 0 && rows.length ? rows[rows.length - 1] : null;
    $('#sd-gap').innerHTML = i === 0 ? '지금 1등이에요. 자리를 지켜요!' : goal ? `<b>${goal.kpm + 1}타</b>면 ${i > 0 ? i : rows.length}등이 될 수 있어요` : '첫 기록의 주인공이 되어 봐요!';
  }

  /* ---------- 친 글자 날리기 ---------- */
  function fly(i, ch) {
    if (!mode || !mode.flyTo || ch === ' ' || !Settings.get('flash')) return;
    const src = $$('#type-panel .ch:not(.sp)')[[...Typer.target.slice(0, i)].filter((x) => x !== ' ').length];
    const to = mode.flyTo(i);
    if (!src || !to) return;
    const a = src.getBoundingClientRect(), v = G.cv.getBoundingClientRect(), k = v.width / G.W;
    const el = document.createElement('span');
    el.className = 'fly'; el.textContent = ch;
    el.style.left = a.left + a.width / 2 + 'px'; el.style.top = a.top + a.height / 2 + 'px';
    document.body.appendChild(el);
    const dx = v.left + to[0] * k - (a.left + a.width / 2), dy = v.top + to[1] * k - (a.top + a.height / 2);
    const an = el.animate([
      { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
      { transform: `translate(calc(-50% + ${dx * 0.35}px), calc(-50% + ${dy * 0.55 - 30}px)) scale(1.5)`, opacity: 1, offset: 0.45 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.5)`, opacity: 0.4 },
    ], { duration: 260, easing: 'cubic-bezier(.4,0,.7,1)' });
    an.onfinish = an.oncancel = () => { el.remove(); if (mode && mode.onFly) mode.onFly(ch, to); };
  }

  /* ---------- 자주 틀린 글자 ---------- */
  const weakKey = () => `weak_${Store.user ? Store.user.pid : 'x'}`;
  function miss(i) {
    const t = Typer.target, ch = t[i];
    if (!ch || !Hangul.isSyl(ch)) return;
    if (game) game[ch] = (game[ch] || 0) + 1;
  }
  /* 판이 끝나면 쌓아 둔다. 맞게 친 글자는 조금씩 지워 가며 최근 약점만 남긴다 */
  function saveWeak() {
    if (!game) return;
    const w = LS.get(weakKey(), {});
    for (const k of Object.keys(w)) if (!game[k]) { w[k] = w[k] * 0.8; if (w[k] < 0.4) delete w[k]; }
    for (const [k, v] of Object.entries(game)) w[k] = Math.min(9, (w[k] || 0) + v);
    const top = Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 30);
    LS.set(weakKey(), Object.fromEntries(top));
  }
  function weakWords(pool, n = 4) {
    const w = LS.get(weakKey(), {});
    if (!Object.keys(w).length) return [];
    /* 틀린 글자와 같은 글자가 들었거나, 같은 받침·모음을 쓰는 낱말에 점수를 준다 */
    const jam = {};
    for (const [ch, v] of Object.entries(w)) for (const j of Hangul.jamo(ch).slice(1)) jam[j] = (jam[j] || 0) + v * 0.15;
    return shuffle(pool).map((s) => [s, [...s].reduce((a, ch) => a + (w[ch] || 0) + Hangul.jamo(ch).slice(1).reduce((q, j) => q + (jam[j] || 0), 0), 0) / s.length])
      .filter((x) => x[1] > 0.12).sort((a, b) => b[1] - a[1]).slice(0, n).map((x) => x[0]);
  }
  /* 자주 틀린 글자 연습: 글자마다 돌아가며 그 글자가 든 말을 하나씩 꺼내 n개까지 모은다 */
  function weakRun(n, maxKeys) {
    const words = shuffle(wordBank()).filter((s) => Hangul.keysOf(s) <= maxKeys), out = [];
    const piles = weakList(8).map((w) => words.filter((s) => s.includes(w.ch)));
    for (let i = 0; out.length < n && piles.some((p) => p[i]); i++) for (const p of piles) if (p[i] && out.length < n && !out.includes(p[i])) out.push(p[i]);
    return out;
  }
  /* 요즘 가장 자주 틀린 글자와, 그 글자를 칠 때 누르는 글쇠 */
  function weakList(n = 6) {
    return Object.entries(LS.get(weakKey(), {})).sort((a, b) => b[1] - a[1]).slice(0, n).map(([ch]) => ({
      ch, keys: Hangul.keySeq(ch).map((q) => { const f = byKey[SHIFT[q] || q][2]; return { ch: q, f, text: (SHIFT[q] ? `${f < 4 ? '오른쪽' : '왼쪽'} Shift + ` : '') + FINGER[f] }; }),
    }));
  }
  function gameMiss() { return game ? Object.entries(game).sort((a, b) => b[1] - a[1]).slice(0, 6) : []; }

  /* ---------- 연결 ---------- */
  function attach(m) {
    if (!root) build();
    mode = m; cur = null; lastKpm = 0; best = null;
    game = {};
    $('#sd-how').innerHTML = (m.howto || []).map((x) => `<li>${x}</li>`).join('');
    showKey(null);
    $('#kh-f').textContent = '글을 치기 시작하면 다음 글쇠를 알려 줘요';
    layout();
    Store.myBest(m.id).then((b) => { if (mode === m) { best = b; tick(); } });
    top5().catch(() => {});
    clearInterval(tickT); tickT = setInterval(tick, 200);
  }
  function detach() { mode = null; game = null; clearInterval(tickT); if (root) layout(); }
  /* 새 판을 시작할 때 */
  function refresh() { game = {}; lastKpm = 0; cur = null; layout(); if (mode && Typer.active && !Typer.locked) showKey(nextKey(Typer.state, Typer.opts)); }

  /* 입력기 갈고리에 도우미를 끼운다 */
  function hook(h) {
    const wrap = (k, f) => { const old = h[k]; h[k] = function (...a) { f(...a); return old ? old.apply(this, a) : undefined; }; };
    wrap('progress', (st) => { if (shown) showKey(Typer.locked ? null : nextKey(st, Typer.opts)); });
    wrap('error', miss);
    wrap('char', fly);
    return h;
  }
  return { attach, detach, refresh, layout, hook, weakWords, weakRun, weakList, gameMiss, saveWeak, forget(id) { delete topCache[id]; }, top5, get best() { return best; }, get shown() { return shown; } };
})();

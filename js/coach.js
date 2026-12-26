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
      <div class="sd-box sd-spd"><h4>속도계</h4><canvas id="sd-g" width="120" height="66"></canvas>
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
    for (const [el, s] of [[L, 'left'], [R, 'right']]) { el.style.zoom = z; el.style[s] = x / z + 'px'; el.style.top = w.top / z + 'px'; el.style.height = w.height / z + 'px'; }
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
    return { ch: q === '⌫' ? '←' : q === '↵' ? '↵' : q === ' ' ? '␣' : q, code: k[1], shift, f: k[2], text: (name ? name + ' · ' : '') + (shift ? `${k[2] < 4 ? '오른쪽' : '왼쪽'} Shift + ` : '') + FINGER[k[2]] };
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
    kh.textContent = k.ch; kh.className = 'f' + k.f;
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
  function drawGauge(kpm) {
    const c = $('#sd-g', R).getContext('2d');
    const w = 120, h = 66, cx = 60, cy = 56, r1 = 50, r0 = 38;
    const max = Math.max(200, Math.ceil(Math.max(best || 0, kpm) * 1.25 / 100) * 100);
    c.clearRect(0, 0, w, h);
    const N = 25, on = Math.round(clamp(kpm / max, 0, 1) * N);
    for (let i = 0; i < N; i++) {
      const a = Math.PI + ((i + 0.5) / N) * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
      const lit = i < on, k = i / N;
      c.fillStyle = lit ? (k < 0.4 ? '#29e7ff' : k < 0.65 ? '#7dff3d' : k < 0.85 ? '#ffcf3d' : '#ff4a6a') : '#2a2650';
      for (let r = r0; r <= r1; r++) c.fillRect(Math.round(cx + ca * r) - 1, Math.round(cy + sa * r) - 1, 3, 2);
      if (lit) { c.fillStyle = '#ffffff'; c.fillRect(Math.round(cx + ca * r1) - 1, Math.round(cy + sa * r1) - 1, 2, 2); }
    }
    if (best) {
      const a = Math.PI + clamp(best / max, 0, 1) * Math.PI, x = Math.round(cx + Math.cos(a) * 55), y = Math.round(cy + Math.sin(a) * 55);
      c.fillStyle = '#ffe14a'; c.fillRect(x - 1, y - 1, 3, 3); G.line(c, cx + Math.cos(a) * 36, cy + Math.sin(a) * 36, x, y, '#ffe14a');
    }
    G.num(c, Math.round(kpm), cx, cy - 14, { align: 'c', valign: 'm', size: 24, bold: true, color: best && kpm > best ? '#ffe14a' : '#ffffff', ow: 2 });
    G.text(c, best ? (kpm > best ? '신기록 속도!' : `내 최고 ${best}타`) : '타 / 분', cx, cy + 3, { align: 'c', valign: 'm', color: best && kpm > best ? '#ffe14a' : '#a29ed0', outline: null });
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
    $('#sd-gap').innerHTML = i === 0 ? '👑 지금 1등이에요. 자리를 지켜요!' : goal ? `<b>${goal.kpm + 1}타</b>면 ${i > 0 ? i : rows.length}등이 될 수 있어요` : '첫 기록의 주인공이 되어 봐요!';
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

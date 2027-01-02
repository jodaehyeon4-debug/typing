/* 게임 화면 틀: 반복 루프, 멈춤, 카운트다운, 결과 화면, 기록 저장 */
'use strict';
class Stats {
  constructor() { this.keys = 0; this.time = 0; this.errors = 0; this.chars = 0; this.units = 0; this.combo = 0; this.maxCombo = 0; this.score = 0; }
  add(res) {
    this.keys += res.keys;
    this.time += res.time;
    /* 고치지 않고 넘긴 칸·덜 친 칸도 오타로 센다 */
    this.errors += Math.max(res.errors, res.chars - (res.okChars == null ? res.chars : res.okChars));
    this.chars += res.chars;
    this.units++;
  }
  hit() { this.combo++; if (this.combo > this.maxCombo) this.maxCombo = this.combo; }
  miss() { this.combo = 0; }
  get kpm() { return this.time > 0 ? (this.keys / (this.time / 60000)) : 0; }
  get acc() { return this.chars > 0 ? clamp(100 * (1 - this.errors / this.chars), 0, 100) : 0; }
  live(extraKeys = 0, extraTime = 0) { const t = this.time + extraTime; return t > 400 ? (this.keys + extraKeys) / (t / 60000) : 0; }
}

const Play = (() => {
  let mode = null, opts = null;
  let running = false, paused = false, ended = false;
  let last = 0, acc = 0, raf = 0;
  const STEP = 1 / 60;
  let lastOpts = null, lastMode = null;
  /* 결과 화면의 세 번째 단추: { key, label, last } — 한 단계 낮추기·올리기·다음 글처럼 도움말을 바로 따라 할 수 있게 */
  let alt = null;
  const ARROW = { ArrowUp: '↑', ArrowDown: '↓', ArrowRight: '→' };
  /* 게임 시간 타이머: 멈춤·멈칫·느린 화면을 따르고, 모드를 나가면 모두 사라진다 */
  let timers = [];
  function after(sec, fn) { timers.push({ t: sec, fn }); }
  function runTimers(d) {
    if (!timers.length) return;
    let due = null;
    for (const x of timers) { x.t -= d; if (x.t <= 0) (due || (due = [])).push(x); }
    if (!due) return;
    timers = timers.filter((x) => x.t > 0);
    for (const x of due) { try { x.fn(); } catch (err) { console.error(err); } }
  }

  function start(m, o = {}) {
    stop();
    timers = [];
    mode = m; opts = o;
    lastMode = m; lastOpts = o;
    ended = false; paused = false;
    App.show('play');
    const wrap = $('#play-wrap');
    wrap.dataset.mode = m.id;
    $('#scr-play').dataset.mode = m.id;
    $('#type-panel').innerHTML = '';
    $('#stage-hud').innerHTML = '';
    $('#overlay').hidden = true;
    $('#overlay').innerHTML = '';
    $('#ime-warn').hidden = true;
    $('#focus-warn').hidden = true;
    G.P.clear();
    G.fx.shake = 0; G.fx.flash = 0; G.fx.stop = 0; G.fx.slow = 1; Juice.clear();
    Typer.stop();
    Typer.lock(false);
    mode.init(o);
    Coach.attach(m);
    G.fit();
    requestAnimationFrame(() => G.fit());
    running = true;
    last = performance.now();
    acc = 0;
    raf = requestAnimationFrame(loop);
  }
  function stop() {
    running = false;
    timers = [];
    cancelAnimationFrame(raf);
    Typer.stop();
    Sound.music.stop();
    Sound.hush();
    if (mode && mode.destroy) mode.destroy();
    mode = null;
    G.cv.onclick = G.cv.onmousemove = spots = null; G.cv.style.cursor = '';
    Coach.detach();
  }
  function loop(ts) {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    if (spots && G.cv.style.cursor && !spots()) G.cv.style.cursor = ''; /* 고르기가 끝나면 손가락 모양을 푼다 */
    let dt = Math.min(0.1, (ts - last) / 1000);
    last = ts;
    if (!paused) {
      acc += dt;
      let n = 0;
      while (acc >= STEP && n < 6) {
        acc -= STEP; n++;
        G.stepFx(STEP);
        if (G.fx.stop > 0) { G.fx.stop--; continue; }
        const d = STEP * G.fx.slow;
        if (mode.update) mode.update(d);
        if (!mode) return;
        runTimers(d);
        if (!mode) return;
        G.P.update(d);
        Juice.update(d);
      }
    }
    const c = G.ctx;
    c.save();
    const [sx, sy] = G.shakeOffset();
    c.translate(sx, sy);
    mode.render(c);
    c.restore();
    if (mode.renderTop) mode.renderTop(c);
    G.drawFlash(c);
    if (paused) {
      c.fillStyle = 'rgba(6,6,16,.55)';
      c.fillRect(0, 0, G.W, G.H);
    }
    G.present();
    Juice.endFrame();
  }

  function pause(b = true) {
    if (!mode || ended || paused === b) return;
    if (mode.canPause && !mode.canPause()) return;
    paused = b;
    const ov = $('#overlay');
    if (b) {
      /* 치던 글은 그대로 두고 잠깐 멈춘다 */
      Typer.hold(true);
      $('#focus-warn').hidden = true;
      if (Sound.ctx) Sound.ctx.suspend();
      ov.innerHTML = `<div class="pause-card"><h3>잠깐 멈춤</h3>
        <button class="btn btn-hot" data-p="resume">계속하기 <kbd>Esc</kbd></button>
        <button class="btn" data-p="retry">처음부터 <kbd>R</kbd></button>
        <button class="btn btn-ghost" data-p="quit">모드 고르기 <kbd>Q</kbd></button></div>`;
      ov.hidden = false;
      ov.onclick = (e) => {
        const p = e.target.closest('[data-p]');
        if (!p) return;
        if (p.dataset.p === 'resume') pause(false);
        if (p.dataset.p === 'retry') retry();
        if (p.dataset.p === 'quit') quit();
      };
    } else {
      ov.hidden = true;
      if (Sound.ctx) Sound.ctx.resume();
      Typer.hold(false);
      last = performance.now();
      if (mode.onResume) mode.onResume();
      Typer.focus();
    }
  }
  /* 멈춘 채로 다시 시작·나가기: 멈춤을 풀면 옛 판의 입력이 한 번 더 판정되므로, 풀지 않고 stop()에서 입력기를 통째로 비운다 */
  /* change: 고른 것 가운데 바꿔서 다시 할 것 (상대 실력·빠르기·글) */
  function retry(change) {
    const o = Object.assign({}, lastOpts, { retry: true });
    if (change && o.last) o.last = Object.assign({}, o.last, change);
    paused = false;
    if (Sound.ctx) Sound.ctx.resume();
    start(lastMode, o);
  }
  function quit() { paused = false; if (Sound.ctx) Sound.ctx.resume(); stop(); App.lobby(); }

  /* 내 최고 기록과 견주는 막대 */
  function bestLine(kpm, best, noSave) {
    if (!kpm || noSave || !best) return '';
    const max = Math.max(best, kpm), d = kpm - best;
    return `<div class="res-best"><span>내 최고</span><div class="rb"><i style="width:${(kpm / max * 100).toFixed(1)}%"></i><u style="left:${(best / max * 100).toFixed(1)}%"></u></div>
      <b class="${d > 0 ? 'up' : ''}">${d > 0 ? `+${d}타 넘었어요!` : d === 0 ? '내 최고와 같아요!' : `${-d}타만 더!`}</b></div>`;
  }

  /* 결과 화면 */
  let endT = 0;
  async function end(r) {
    if (ended || !mode) return;
    ended = true;
    endT = performance.now();
    alt = r.alt || null;
    /* 저장하는 동안 나가거나 다시 시작해도 이 판의 모드로 저장·순위를 본다 */
    const mid = mode.id;
    Typer.stop();
    const ov = $('#overlay');
    const kpm = Math.round(r.kpm || 0), acc = Math.round(r.acc || 0);
    const miss = Coach.gameMiss(), first = !Coach.best;
    Coach.saveWeak();
    ov.innerHTML = `<div class="res-card" data-mode="${mid}">
      <div class="res-head${r.lose ? ' lose' : ''}">${esc(r.head || '결과')}</div>
      <div class="res-sub">${esc(r.sub || '')}</div>
      <div class="res-main">
        <div class="res-pic"><canvas id="res-photo" width="100" height="76"></canvas><span>${new Date().getMonth() + 1}월 ${new Date().getDate()}일</span>
          <div class="res-grade g-${(r.grade || 'C').toLowerCase()}">${esc(r.grade || 'C')}</div></div>
        <div class="res-stats">
          <div><span>타수</span><b class="count" data-to="${kpm}">0</b><i>타/분</i></div>
          <div><span>정확도</span><b class="count" data-to="${acc}">0</b><i>%</i></div>
          ${(r.extra || []).map((x) => `<div><span>${esc(x[0])}</span><b>${esc(x[1])}</b><i>${esc(x[2] || '')}</i></div>`).join('')}
        </div>
      </div>
      ${bestLine(kpm, Coach.best, r.noSave)}
      ${miss.length ? `<div class="res-miss"><span>자주 틀린 글자</span>${miss.map(([ch, n]) => `<b>${esc(ch)}<i>${n}번</i></b>`).join('')}<small>다음 판에 이 글자가 든 낱말을 섞어 줄게요</small></div>` : ''}
      ${r.tip ? `<div class="res-tip">${esc(r.tip)}</div>` : ''}
      <div class="res-save" id="res-save">기록 저장 중…</div>
      <div class="res-btns">
        <button class="btn btn-hot" data-r="retry">${esc(r.again || '다시 하기')} <kbd>Enter</kbd></button>
        ${alt ? `<button class="btn btn-alt" data-r="alt">${esc(alt.label)} <kbd>${ARROW[alt.key]}</kbd></button>` : ''}
        <button class="btn btn-ghost" data-r="quit">모드 고르기 <kbd>Esc</kbd></button>
      </div></div>`;
    ov.hidden = false;
    /* 끝난 장면을 사진 한 장으로 남긴다 */
    if (mode.photo) { const c = $('#res-photo').getContext('2d'); c.imageSmoothingEnabled = false; c.save(); try { mode.photo(c); } catch (e) { /* 사진이 없어도 결과는 그대로 */ } c.restore(); }
    Sound.announce({ S: 'g_s', A: 'g_a', B: 'g_b' }[r.grade] || 'g_c', 0.4);
    ov.onclick = (e) => {
      const b = e.target.closest('[data-r]');
      if (!b) return;
      if (b.dataset.r === 'retry') retry(); else if (b.dataset.r === 'alt') retry(alt.last); else quit();
    };
    $$('.count', ov).forEach((el) => {
      const to = +el.dataset.to;
      const t0 = performance.now();
      const step = () => {
        const k = Math.min(1, (performance.now() - t0) / 900);
        el.textContent = fmt(to * ease.outCubic(k));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    const saveEl = $('#res-save');
    if (r.noSave) { saveEl.textContent = r.noSaveMsg || ''; return; }
    try {
      const out = await Store.save({ mode: mid, kpm, acc, score: r.score || 0, keys: r.keys, tier: r.tier });
      Coach.forget(mid);
      if (r.raidDmg) await Store.addRaid(r.raidDmg);
      let msg = '';
      if (out.short) msg = `순위에는 맞게 친 타수가 ${MIN_KEYS}타 이상인 판만 올라가요. 조금 더 길게 도전해 봐요!`;
      else if (!out.counted) msg = kpm > 0 && acc < MIN_ACC ? `정확도 ${MIN_ACC}% 이상일 때 순위에 올라가요.` : '';
      else if (out.newBest.all) msg = first ? '첫 기록을 남겼어요!' : '내 최고 기록을 넘었어요!';
      else if (out.newBest[weekKey()]) msg = '이번 주 내 최고 기록!';
      else msg = '기록을 저장했어요.';
      if (out.counted) {
        const b = await Store.board(mid, weekKey(), 50);
        const me = Store.user && Store.user.pid;
        const i = me ? b.findIndex((x) => Store.ownerOf(x) === me) : -1;
        if (i >= 0) msg += ` · 이번 주 ${Store.mode === 'local' ? '이 기기' : '우리 반'} ${i + 1}위`;
      }
      if (out.counted && mode) Coach.top5().catch(() => {});
      if (out.error) msg = '인터넷 연결이 불안정해 기록을 저장하지 못했어요.';
      saveEl.textContent = msg;
      if (out.newBest.all) { saveEl.classList.add('new'); Sound.announce('rec', 1.2); }
      const got = await Store.award({ mode: mid, tier: r.tier, kpm, acc, keys: r.keys || 0, a: r.ach || {}, ok: !!out.counted });
      const qd = got.quest;
      if (qd && qd.done.length && ov.contains(saveEl)) {
        const box = document.createElement('div');
        box.className = 'res-titles res-quest';
        box.innerHTML = `<b>오늘의 도전 ${qd.all ? '모두 완료! 도장 1개를 받았어요' : '완료!'}</b> ` + qd.done.map((q) => `<span class="tt-chip rq">${esc(q.t)}</span>`).join(' ');
        saveEl.after(box);
        if (!got.length) { if (qd.all) Sound.sfx.fanfare(); else Sound.sfx.perfect(); }
      }
      if (got.length && ov.contains(saveEl)) {
        const box = document.createElement('div');
        box.className = 'res-titles';
        box.innerHTML = `<b>새 칭호!</b> ` + got.map((T) => `<span class="tt-chip r${T.r}" title="${esc(T.desc)}">${esc(T.name)}</span>`).join(' ');
        saveEl.after(box);
        Sound.sfx.fanfare();
      }
    } catch (e) {
      saveEl.textContent = '기록 저장에 실패했어요.';
    }
  }

  /* 키보드: 게임 중 Esc 멈춤, 결과 화면 Enter·Esc */
  document.addEventListener('keydown', (e) => {
    if (!running || !mode) return;
    if (ended) {
      /* 마지막 글자를 치던 손이 Enter를 눌러 결과를 건너뛰지 않도록 잠깐 기다린다 */
      if (performance.now() - endT < 1500) { e.preventDefault(); return; }
      if (e.key === 'Enter') { e.preventDefault(); retry(); }
      else if (alt && e.key === alt.key) { e.preventDefault(); retry(alt.last); }
      else if (e.key === 'Escape') { e.preventDefault(); quit(); }
      return;
    }
    if (paused) {
      if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); pause(false); }
      else if (e.key === 'r' || e.key === 'R' || e.key === 'ㄱ') retry();
      else if (e.key === 'q' || e.key === 'Q' || e.key === 'ㅂ') quit();
      return;
    }
    if (e.key === 'Escape' && !(Typer.isFocused() && Typer.active)) {
      e.preventDefault();
      /* 캐릭터·노래·글을 고르는 화면에서는 Esc로 모드 고르기로 돌아간다 */
      if (mode.canPause && !mode.canPause()) { if (!mode.isMenu || mode.isMenu()) quit(); return; }
      pause(true); return;
    }
    if (Typer.isFocused() && Typer.active) return;
    if (mode.onKey && mode.onKey(e) === true) { e.preventDefault(); return; }
    if (Typer.active && !Typer.locked && (e.key.length === 1 || e.key === 'Process')) Typer.focus();
  });
  /* 화면 아무 곳이나 누르면 다시 칠 수 있게 */
  document.addEventListener('DOMContentLoaded', () => {
    const scr = $('#scr-play');
    if (scr) scr.addEventListener('click', (e) => {
      if (!running || paused || ended || e.target.closest('#overlay, button')) return;
      if (Typer.active) Typer.focus();
    });
  });
  window.addEventListener('blur', () => { if (running && mode && !ended && mode.autoPause) pause(true); });

  function canvasPoint(e) {
    const r = G.cv.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * G.W, ((e.clientY - r.top) / r.height) * G.H];
  }

  /* 무대 안의 누를 수 있는 자리. list()가 지금 있는 자리들을 돌려주고, 고르기 화면이 아니면 null을 돌려준다.
     누르면 그 자리의 f를 부르고, 올리면 손가락 모양으로 바뀐다 */
  let spots = null;
  function touch(list) {
    spots = list;
    const find = (e) => {
      const hits = list();
      if (!hits) return null;
      const [x, y] = canvasPoint(e);
      return hits.find((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
    };
    G.cv.onclick = (e) => { const h = find(e); if (h) h.f(); else if (Typer.active) Typer.focus(); };
    G.cv.onmousemove = (e) => { G.cv.style.cursor = find(e) ? 'pointer' : ''; };
  }

  return {
    start, stop, end, pause, retry, quit, touch, after,
    get mode() { return mode; }, get paused() { return paused; }, get ended() { return ended; }, get running() { return running; },
  };
})();

/* 모드들이 함께 쓰는 입력 연결: 맞음/틀림 소리, 한/영 안내, 포커스 안내 */
function typerHooks(extra = {}) {
  return Coach.hook(Object.assign({
    keypress() { Sound.sfx.click(); },
    ime(on) { $('#ime-warn').hidden = !on; },
    blur() { if (!Play.ended && !Play.paused && !Typer.held) $('#focus-warn').hidden = false; },
    focus() { $('#focus-warn').hidden = true; },
    key(e) { if (e.key === 'Escape') { Play.pause(!Play.paused); return true; } if (extra.onKey) return extra.onKey(e); return false; },
  }, extra));
}

/* 등급 */
function gradeOf(score) { return score >= 95 ? 'S' : score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 50 ? 'C' : 'D'; }

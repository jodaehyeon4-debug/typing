/* 노래 무대: 짧은 글을 칠 때마다 가수가 한 음절씩 노래한다. 박자에 맞춰 칠수록 관객이 달아오른다 */
'use strict';
const Sing = (() => {
  const FLOOR = 191;
  const SX = 200;
  const LANE = { x: 40, y: 8, w: 320, h: 40 };
  let S = null;

  /* ---------- 고르기 ---------- */
  function renderPanel() {
    const p = $('#type-panel');
    if (!S) return;
    if (S.phase === 'select') {
      p.innerHTML = `<div class="sg-pick">
        <div class="sg-songs">${SING_SONGS.map((s, i) => `<button class="sg-song ${i === S.song ? 'on' : ''}" data-song="${i}" style="--sc:${s.color}">
          <span class="sg-sub">${esc(s.sub)} · ${{ pop: '팝', ballad: '발라드', hiphop: '랩', gugak: '국악' }[s.style]}</span><span class="sg-title">${esc(s.title)}</span></button>`).join('')}</div>
        <div class="sg-levels">${SING_LEVELS.map((l, i) => `<button class="sg-lv ${i === S.level ? 'on' : ''}" data-lv="${i}"><kbd>${i + 1}</kbd> ${l.name}<small>${l.kpm}타</small></button>`).join('')}</div>
      </div>
      <div class="tp-hint"><kbd>↑</kbd><kbd>↓</kbd> 노래 · <kbd>←</kbd><kbd>→</kbd> 가수 · <kbd>1</kbd>~<kbd>${SING_LEVELS.length}</kbd> 빠르기 · <kbd>Enter</kbd> 무대 시작 · <kbd>Esc</kbd> 나가기</div>`;
      p.onclick = (e) => {
        const a = e.target.closest('[data-song]'), b = e.target.closest('[data-lv]');
        if (a) { if (S.song === +a.dataset.song) start(); else { S.song = +a.dataset.song; Sound.sfx.move(); renderPanel(); } }
        if (b) { S.level = +b.dataset.lv; Settings.set('singLv', S.level); Sound.sfx.move(); renderPanel(); }
      };
      const on = $('.sg-song.on', p);
      if (on) on.scrollIntoView({ block: 'nearest' });
      return;
    }
    p.onclick = () => Typer.focus();
    const song = SING_SONGS[S.song];
    const line = song.lines[S.li];
    const next = song.lines[S.li + 1];
    p.innerHTML = `<div class="sg-play" style="--sc:${song.color}">
      <div class="sg-line ${S.wrongT > 0 ? 'shake' : ''}">${line ? charsHTML(line, S.st) : ''}</div>
      <div class="sg-typed">${line ? typedHTML(line, S.st) : ''}</div>
      <div class="sg-next"><span class="sg-count">${Math.min(S.li + 1, song.lines.length)}<small>/${song.lines.length}</small></span>${next ? '다음 ▸ ' + esc(next) : '마지막 소절이에요!'}</div>
    </div>
    <div class="tp-hint">노랫말을 끝까지 치면 다음 소절로 넘어가요 · 위쪽 음표 막대의 하얀 줄과 함께 치면 PERFECT · <kbd>Esc</kbd> 멈춤</div>`;
  }

  function start() {
    Sound.ensure();
    Sound.sfx.select();
    if (S.opts) S.opts.last = { singer: S.singer, song: S.song, level: S.level };
    const song = SING_SONGS[S.song];
    S.phase = 'intro';
    S.phaseT = 0;
    S.li = 0;
    S.stats = new Stats();
    S.crowd = 50; S.crowdMax = 50;
    S.counts = { PERFECT: 0, GREAT: 0, FAST: 0, GOOD: 0, LATE: 0 };
    S.syl = 0;
    S.fever = false;
    S.backing = Melody.backing(song);
    Sound.music.play({ bpm: S.backing.bpm, tracks: S.backing.tracks }, 0);
    S.unsub = Sound.music.onStep((st, at) => onStep(st, at));
    setLine();
    Typer.lock(true);
    renderPanel();
    G.fit();
  }

  function onStep(st, at) {
    if (!S) return;
    if (st % 4 === 0) S.beatAt = at;
  }

  function setLine() {
    const song = SING_SONGS[S.song];
    const line = song.lines[S.li];
    if (!line) return;
    const notes = Melody.line(song, line, S.li);
    S.notes = notes;
    S.sylOf = [];
    let k = 0;
    for (const ch of line) S.sylOf.push(Hangul.isSyl(ch) ? k++ : -1);
    /* 글자마다 누적 타수 (안내 줄 위치 계산) */
    S.cum = [];
    let acc = 0;
    for (const ch of line) { acc += Hangul.keysOf(ch); S.cum.push(acc); }
    S.totalKeys = acc;
    S.dur = acc / (SING_LEVELS[S.level].kpm / 60);
    S.wipeStart = S.t + 60 / song.bpm;
    S.lit = new Array(line.length).fill(0);
    S.lineErr = 0;
    S.lineRates = [];
    Typer.set(line, { submit: 'auto', keys: ['Enter'] }, typerHooks({
      progress(st) { S.st = st; renderPanel(); },
      char(i, ch) { sung(i, ch); },
      error() {
        Sound.sfx.error();
        S.wrongT = 0.3; S.lineErr++;
        S.stats.miss();
        S.fever = false;
        crowd(-3);
        if (S.notes.length) Sound.voice(S.notes[0] - 1, 0.12);
        S.pose = { f: 0, t: 0.2 };
      },
      complete(res) { lineDone(res); },
    }));
    S.st = Typer.state;
  }

  function crowd(d) { S.crowd = clamp(S.crowd + d, 0, 100); S.crowdMax = Math.max(S.crowdMax, S.crowd); }

  /* 안내 줄은 학생이 칠 다음 글자보다 1.5초 넘게 앞서 가지 않고 기다린다.
     느린 학생도 안내 줄을 따라 칠 수 있고, 줄이 멀리 달아나 모두 LATE가 되지 않는다 */
  const LEAD_MAX = 1.5;
  function catchUp() {
    if (!S.st || !S.totalKeys || S.t < S.wipeStart) return;
    const p = S.st.prog;
    if (p >= S.cum.length) return;
    const due = S.wipeStart + S.dur * (S.cum[p] / S.totalKeys);
    if (S.t - due > LEAD_MAX) S.wipeStart += S.t - due - LEAD_MAX;
  }

  function chordAt(t) {
    const m = Sound.music;
    if (!m.playing || !S.backing) return S.backing ? S.backing.chords[0] : [60, 64, 67];
    const bar = Math.floor((t - m.startT) / (m.stepDur * 16));
    return S.backing.chords[((bar % 4) + 4) % 4];
  }

  function sung(i, ch) {
    const si = S.sylOf[i];
    const te = S.wipeStart + S.dur * (S.cum[i] / S.totalKeys);
    const diff = S.t - te;
    let r;
    if (diff < -1.2) r = 'FAST';
    else if (diff <= 0.45) r = 'PERFECT';
    else if (diff <= 1.0) r = 'GREAT';
    else if (diff <= 2.0) r = 'GOOD';
    else r = 'LATE';
    S.lit[i] = 1;
    if (si < 0) return;
    S.syl++;
    S.counts[r]++;
    S.lineRates.push(r);
    if (r === 'LATE') { S.stats.miss(); crowd(-1); } else S.stats.hit();
    crowd(r === 'PERFECT' ? 2 : r === 'GREAT' || r === 'FAST' ? 1 : 0);
    if (!S.fever && S.stats.combo >= 30) { S.fever = true; Sound.sfx.cheer(1.2, 0.2); G.flash('#fff', 0.4, 4); G.P.num(SX, 70, 'FEVER!', { big: true, size: 24, color: 'pink', vy: -10, g: 0, life: 1.4, pop: true }); }
    Sound.music.intensity = S.fever ? 2 : S.crowd >= 70 ? 1 : 0;
    const pts = { PERFECT: 100, GREAT: 70, FAST: 70, GOOD: 40, LATE: 10 }[r];
    S.stats.score += Math.round(pts * (S.fever ? 2 : 1) * (1 + Math.min(1, S.stats.combo / 50)));
    /* 노래: 다음 16분음표에 맞춰, 지금 화음에 어울리게 */
    const m = Sound.music;
    const t = m.playing ? m.nextGrid(1) : Sound.now();
    let note = S.notes[si];
    note = Melody.fit(note, chordAt(t));
    const dur = Math.min(0.5, (m.stepDur || 0.15) * 3);
    Sound.voice(note, dur, t);
    const high = note >= S.notes.reduce((a, b) => Math.max(a, b), 0) - 1;
    S.pose = { f: high ? 3 : 2, t: high ? 0.35 : 0.22 };
    /* 음표가 마이크에서 날아오른다 */
    const nx = SX + 14, ny = FLOOR - 78;
    G.P.add({ type: 'fn', x: nx, y: ny, vx: rand(10, 40), vy: rand(-50, -30), life: 1.2, col: SING_SONGS[S.song].color, fn: drawNote });
    if (r === 'PERFECT') G.P.burst(nx, ny, { n: 4, cols: ['#fff', SING_SONGS[S.song].color], max: 60 });
    S.pop = { r, t: 0.5 };
  }

  function drawNote(c, p, k) {
    const a = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
    c.save();
    c.globalAlpha = a;
    const x = Math.round(p.x), y = Math.round(p.y);
    c.fillStyle = '#10101a';
    c.fillRect(x - 1, y + 3, 5, 4); c.fillRect(x + 2, y - 5, 3, 10); c.fillRect(x + 3, y - 6, 4, 3);
    c.fillStyle = p.col;
    c.fillRect(x, y + 4, 3, 2); c.fillRect(x + 3, y - 4, 1, 9); c.fillRect(x + 4, y - 5, 2, 1); c.fillRect(x + 5, y - 4, 1, 1);
    c.fillStyle = '#fff'; c.fillRect(x, y + 4, 1, 1);
    c.restore();
  }

  function lineDone(res) {
    S.stats.add(res);
    const song = SING_SONGS[S.song];
    const perfect = S.lineErr === 0 && S.lineRates.every((r) => r === 'PERFECT' || r === 'GREAT' || r === 'FAST');
    const word = S.lineErr === 0 ? (perfect ? 'BRAVO!' : 'NICE!') : S.lineErr <= 2 ? 'GOOD' : '힘내요!';
    G.P.num(SX, 96, word, { big: true, size: 24, color: perfect ? 'gold' : S.lineErr === 0 ? 'pink' : 'white', vy: -14, g: 0, life: 1.1, pop: true });
    if (S.lineErr === 0) { Sound.sfx.cheer(perfect ? 1.4 : 0.9, perfect ? 0.2 : 0.13); crowd(perfect ? 6 : 3); }
    S.pose = { f: S.li % 2 ? 5 : 4, t: 0.8 };
    for (let i = 0; i < (perfect ? 30 : 12); i++) confetti();
    S.li++;
    if (S.li >= song.lines.length) { outro(); return; }
    setLine();
    renderPanel();
  }

  function confetti() {
    const cols = ['#ff6fae', '#ffe14a', '#3fe0d0', '#ffffff', '#b06aff', '#7dff3d'];
    G.P.add({ x: rand(20, 380), y: rand(-20, 0), vx: rand(-20, 20), vy: rand(20, 60), g: 30, drag: 0.4, life: rand(1.6, 2.6), col: pick(cols), s: pick([1, 2, 2]), type: 'px' });
  }

  function outro() {
    S.phase = 'outro';
    S.phaseT = 0;
    Typer.stop();
    Sound.music.stop();
    Sound.sfx.fanfare();
    Sound.sfx.cheer(2.4, 0.22);
    S.pose = { f: 7, t: 99 };
    G.flash('#fff', 0.5, 3);
  }

  function results() {
    const st = S.stats;
    const n = Math.max(1, S.syl);
    const timing = ((S.counts.PERFECT + (S.counts.GREAT + S.counts.FAST) * 0.85 + S.counts.GOOD * 0.5 + S.counts.LATE * 0.2) / n) * 100;
    if (S.counts.FAST > n * 0.6) S.tip = '노래보다 훨씬 빨라요! 다음엔 한 단계 높은 빠르기로 도전해 보세요.';
    else if (S.level > 0 && S.counts.GOOD + S.counts.LATE > n * 0.6) S.tip = '노래가 조금 빨랐어요. 한 단계 낮은 빠르기로 하면 PERFECT가 늘어나요.';
    const score100 = st.acc * 0.5 + timing * 0.5;
    const song = SING_SONGS[S.song];
    Play.end({
      head: score100 >= 85 ? '앙코르!' : score100 >= 60 ? '멋진 무대!' : '무대 완주!',
      sub: `${song.title} · ${SING_SONGS[S.song].sub} · ${SING_LEVELS[S.level].name} (${SING_LEVELS[S.level].kpm}타)`,
      grade: gradeOf(score100),
      kpm: st.kpm, acc: st.acc, score: st.score, keys: st.keys,
      extra: [['PERFECT', S.counts.PERFECT, '번'], ['최고 콤보', st.maxCombo, ''], ['관객 열기', Math.round(S.crowdMax), '%'], ['점수', fmt(st.score), '']],
      tip: S.tip,
      tier: S.level,
      ach: { perfects: S.counts.PERFECT, syl: n, maxCombo: st.maxCombo, crowd: Math.round(S.crowdMax), score100, song: S.song, singer: S.singer, lv: S.level },
    });
  }

  /* ---------- 그리기 ---------- */
  function drawStage(c, t, w, h, oy = 0) {
    const im = G.img.concert;
    if (im) c.drawImage(im, Math.round(-24 + Math.sin(t * 0.2) * 8), oy);
    const col = S && S.phase !== 'select' ? SING_SONGS[S.song].color : '#ff6fae';
    const beat = Sound.music.playing ? Sound.music.beat() : { phase: (t * 2) % 1, n: Math.floor(t * 2) };
    const pulse = Math.max(0, 1 - beat.phase * 3);
    /* 조명 */
    c.save();
    c.globalCompositeOperation = 'lighter';
    const hot = S ? S.crowd / 100 : 0.5;
    const lights = [
      { x: 70, a: Math.sin(t * 0.9) * 0.5 + 0.3, col },
      { x: 330, a: Math.sin(t * 0.8 + 2) * 0.5 - 0.3, col: '#6ad7ff' },
      { x: 200, a: Math.sin(t * 1.3) * 0.15, col: '#ffffff' },
    ];
    for (const L of lights) {
      const tx = L.x + Math.sin(L.a) * 160, ty = FLOOR + oy;
      c.globalAlpha = (0.07 + pulse * 0.05) * (0.6 + hot * 0.6);
      c.fillStyle = L.col;
      c.beginPath();
      c.moveTo(L.x - 3, 22 + oy); c.lineTo(L.x + 3, 22 + oy); c.lineTo(tx + 26, ty); c.lineTo(tx - 26, ty);
      c.closePath(); c.fill();
      c.globalAlpha = 0.2 + pulse * 0.1;
      G.ellipse(c, tx, ty, 26, 4, L.col);
    }
    c.restore();
    return pulse;
  }
  function drawCrowd(c, t, pulse, oy = 0) {
    const hot = S ? S.crowd / 100 : 0.6;
    const col = S && S.phase !== 'select' ? SING_SONGS[S.song].color : '#ff6fae';
    const n = 28;
    for (let i = 0; i < n; i++) {
      const x = 8 + i * 14 + ((i * 37) % 7);
      const lift = hot > 0.25 ? Math.round(Math.max(0, Math.sin(t * 6 + i * 0.7)) * 4 * hot + pulse * 3 * hot) : 0;
      const y = 216 + oy - lift - ((i * 13) % 5);
      if (i % 3 === 0 || hot > 0.6) {
        const lc = i % 4 === 0 ? '#ffffff' : i % 2 ? col : '#ffe14a';
        const sway = Math.round(Math.sin(t * 4 + i) * 2 * hot);
        G.line(c, x, y, x + sway, y - 9, '#10101a', 2);
        G.line(c, x + sway, y - 9, x + sway * 1.6, y - 15, lc, 2);
        if (pulse > 0.5) G.px(c, x + sway * 1.6, y - 16, '#ffffff');
      }
    }
  }
  function drawSinger(c, t) {
    const id = S.singer;
    const sh = G.sheets[id];
    let f = Math.floor(t * (Sound.music.playing ? SING_SONGS[S.song].bpm / 60 : 2)) % 2;
    if (S.pose && S.pose.t > 0) f = S.pose.f;
    else if (S.fever) f = Math.floor(t * 2) % 4 === 0 ? 6 : f;
    const bob = f === 6 ? -6 : 0;
    /* 바닥 그림자와 발 조명 */
    G.ellipse(c, SX, FLOOR, 22, 3, 'rgba(0,0,0,.45)');
    G.frame(c, sh, f, SX, FLOOR + bob);
  }
  function drawLane(c) {
    const song = SING_SONGS[S.song];
    const line = song.lines[S.li];
    if (!line || S.phase === 'outro') return;
    const L = LANE;
    c.fillStyle = 'rgba(6,4,18,.72)';
    c.fillRect(L.x - 4, L.y - 3, L.w + 8, L.h + 6);
    c.fillStyle = song.color;
    c.fillRect(L.x - 4, L.y - 3, L.w + 8, 1);
    c.fillRect(L.x - 4, L.y + L.h + 2, L.w + 8, 1);
    const n = line.length;
    const lo = Math.min(...S.notes) - 1, hi = Math.max(...S.notes) + 1;
    const xOf = (i) => L.x + Math.round(((i === 0 ? 0 : S.cum[i - 1]) / S.totalKeys) * L.w);
    for (let i = 0; i < n; i++) {
      const si = S.sylOf[i];
      if (si < 0) continue;
      const x0 = xOf(i), x1 = Math.max(x0 + 3, xOf(i + 1) - 1);
      const y = L.y + L.h - 5 - Math.round(((S.notes[si] - lo) / Math.max(1, hi - lo)) * (L.h - 10));
      const lit = S.lit[i];
      const cur = S.st && S.st.prog === i;
      c.fillStyle = '#05040f';
      c.fillRect(x0 - 1, y - 1, x1 - x0 + 2, 5);
      c.fillStyle = lit ? song.color : cur ? (Math.floor(S.t * 8) % 2 ? '#ffffff' : '#8a86b8') : '#3a3670';
      c.fillRect(x0, y, x1 - x0, 3);
      if (lit) { c.fillStyle = '#ffffff'; c.fillRect(x0, y, x1 - x0, 1); }
    }
    const k = clamp((S.t - S.wipeStart) / S.dur, 0, 1);
    const wx = L.x + Math.round(k * L.w);
    c.fillStyle = 'rgba(255,255,255,.85)';
    c.fillRect(wx, L.y - 2, 1, L.h + 4);
    if (S.t < S.wipeStart) G.text(c, '준비…', L.x + L.w / 2, L.y + L.h / 2, { align: 'c', valign: 'm', color: '#fff', alpha: 0.8 });
  }
  function drawHud(c) {
    const song = SING_SONGS[S.song];
    /* 관객 열기 */
    G.text(c, '관객 열기', 8, 62, { color: '#ffd0e8', size: 12 });
    G.bar(c, 8, 76, 64, 6, S.crowd / 100, ['#ffd0e8', song.color, '#8a1050'], { bg: '#20102a' });
    if (S.fever) G.text(c, 'FEVER x2', 8, 92, { color: '#ffe14a', bold: true });
    G.text(c, fmt(S.stats.score), G.W - 8, 62, { align: 'r', color: '#fff7a8' });
    if (S.stats.combo >= 2) G.text(c, `${S.stats.combo} COMBO`, G.W - 8, 78, { align: 'r', color: song.color });
    if (S.pop && S.pop.t > 0) {
      const colr = { PERFECT: 'gold', GREAT: 'pink', FAST: 'green', GOOD: 'blue', LATE: 'white' }[S.pop.r];
      const word = { LATE: '늦어요', FAST: '빨라요' }[S.pop.r] || S.pop.r;
      G.big(c, word, SX + 70, FLOOR - 92 - Math.round((0.5 - S.pop.t) * 16), { size: 12, color: colr, alpha: Math.min(1, S.pop.t * 4) });
    }
  }
  function drawSelect(c) {
    const pulse = drawStage(c, S.t, G.W, G.H);
    const id = S.singer;
    G.ellipse(c, SX, FLOOR, 22, 3, 'rgba(0,0,0,.45)');
    G.frame(c, G.sheets[id], Math.floor(S.t * 2) % 2 === 0 ? 0 : 1, SX, FLOOR);
    drawCrowd(c, S.t, pulse);
    c.fillStyle = 'rgba(6,4,18,.55)'; c.fillRect(0, 0, G.W, 44);
    G.big(c, '노래 무대', 200, 16, { size: 24, color: 'pink' });
    G.text(c, '짧은 글을 치는 대로 가수가 노래해요', 200, 35, { align: 'c', valign: 'm', color: '#ffd0e8' });
    const s = SINGERS[id];
    const blink = Math.floor(S.t * 3) % 2;
    G.text(c, '◀', SX - 64 - (blink ? 1 : 0), FLOOR - 52, { align: 'c', valign: 'm', color: '#fff' });
    G.text(c, '▶', SX + 64 + (blink ? 1 : 0), FLOOR - 52, { align: 'c', valign: 'm', color: '#fff' });
    S.hit.push({ x: SX - 80, y: FLOOR - 70, w: 30, h: 36, f: () => swap(-1) });
    S.hit.push({ x: SX + 50, y: FLOOR - 70, w: 30, h: 36, f: () => swap(1) });
    S.hit.push({ x: SX - 40, y: FLOOR - 110, w: 80, h: 110, f: () => start() });
    /* 이름·소개 상자는 글 폭에 맞춘다 (긴 소개가 상자 밖으로 나가지 않게) */
    const nameO = { align: 'c', valign: 'm', color: s.color, bold: true };
    const descO = { align: 'c', valign: 'm', color: '#e8e0ff', font: 'Galmuri9', size: 10 };
    const dw = clamp(Math.max(G.textCanvas(s.name, nameO).width, G.textCanvas(s.desc, descO).width) + 14, 140, G.W - 12);
    c.fillStyle = 'rgba(6,4,18,.7)'; c.fillRect(Math.round(SX - dw / 2), FLOOR + 3, Math.round(dw), 22);
    G.text(c, s.name, SX, FLOOR + 10, nameO);
    G.text(c, s.desc, SX, FLOOR + 20, descO);
    const song = SING_SONGS[S.song];
    const lvTxt = `${SING_LEVELS[S.level].name} · ${SING_LEVELS[S.level].kpm}타`;
    /* 노래 제목 상자는 가수에 닿지 않는 데까지 넓히고, 그래도 길면 작은 글씨로 */
    const maxW = SX - 48;
    const titleO = { valign: 'm', color: '#fff' };
    if (G.textCanvas(song.title, titleO).width + 12 > maxW) Object.assign(titleO, { font: 'Galmuri9', size: 10 });
    const bw = Math.min(maxW, Math.max(G.textCanvas(song.title, titleO).width, G.textCanvas(lvTxt, { valign: 'm', color: song.color }).width) + 12);
    c.fillStyle = 'rgba(6,4,18,.7)'; c.fillRect(8, 52, bw, 40);
    c.fillStyle = song.color; c.fillRect(8, 52, 2, 40);
    G.text(c, song.title, 14, 62, titleO);
    G.text(c, lvTxt, 14, 78, { valign: 'm', color: song.color });
    if (S.best != null) G.text(c, `내 최고 ${S.best}타`, G.W - 8, 62, { align: 'r', valign: 'm', color: '#ffd0e8' });
  }
  function swap(d) {
    const ids = Object.keys(SINGERS);
    S.singer = ids[(ids.indexOf(S.singer) + d + ids.length) % ids.length];
    Sound.sfx.move();
  }

  /* 로비 카드 미리보기 */
  function preview(c, t, w, h) {
    const im = G.img.concert;
    const oy = Math.max(h - 224, -(FLOOR - 118));
    if (im) c.drawImage(im, Math.round((w - 448) / 2), oy);
    const beat = (t * 2) % 1, pulse = Math.max(0, 1 - beat * 3);
    c.save(); c.globalCompositeOperation = 'lighter';
    const cx = w / 2;
    for (const [lx, ph, col] of [[cx - 70, 0, '#ff6fae'], [cx + 70, 2, '#6ad7ff']]) {
      const tx = lx + Math.sin(t + ph) * 60;
      c.globalAlpha = 0.09 + pulse * 0.05; c.fillStyle = col;
      c.beginPath(); c.moveTo(lx - 2, oy + 22); c.lineTo(lx + 2, oy + 22); c.lineTo(tx + 22, oy + FLOOR); c.lineTo(tx - 22, oy + FLOOR); c.closePath(); c.fill();
    }
    c.restore();
    const sh = G.sheets.haram;
    const f = Math.floor(t * 4) % 8 < 2 ? 2 : Math.floor(t * 4) % 8 === 4 ? 3 : Math.floor(t * 2) % 2;
    G.ellipse(c, cx, oy + FLOOR, 20, 3, 'rgba(0,0,0,.45)');
    G.frame(c, sh, f, cx, oy + FLOOR);
    for (let i = 0; i < 4; i++) {
      const k = ((t * 0.7 + i * 0.25) % 1);
      const x = cx + 16 + k * 40 + Math.sin(k * 8 + i) * 4, y = oy + FLOOR - 80 - k * 50;
      drawNote(c, { x, y, col: i % 2 ? '#ffe14a' : '#ff6fae' }, k);
    }
    for (let i = 0; i < Math.ceil(w / 14); i++) {
      const x = 4 + i * 14, y = Math.min(h, oy + 222) - 6 - Math.round(Math.max(0, Math.sin(t * 6 + i)) * 3 + pulse * 2);
      const lc = i % 3 === 0 ? '#ffffff' : i % 2 ? '#ff6fae' : '#ffe14a';
      G.line(c, x, y, x, y - 7, '#10101a', 2);
      G.line(c, x, y - 7, x + Math.round(Math.sin(t * 4 + i) * 2), y - 12, lc, 2);
    }
  }

  return {
    id: 'sing',
    preview,
    autoPause: true,
    init(o) {
      S = { phase: 'select', t: 0, singer: 'haram', song: 0, level: clamp(Settings.get('singLv') ?? 1, 0, SING_LEVELS.length - 1), hit: [], st: null, wrongT: 0, li: 0, crowd: 60, best: null };
      S.opts = o;
      if (o.retry && o.last) { Object.assign(S, o.last); Play.after(0, () => { if (S && S.phase === 'select') start(); }); }
      Store.myBest('sing').then((b) => { if (S) S.best = b; });
      Sound.music.play(SONGS.lobby, 0);
      renderPanel();
      G.cv.onclick = (e) => {
        if (!S || S.phase !== 'select') { Typer.focus(); return; }
        const [x, y] = Play.canvasPoint(e);
        const h = S.hit.find((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
        if (h) h.f();
      };
    },
    onKey(e) {
      if (S.phase !== 'select') return false;
      if (e.key === 'ArrowUp') { S.song = (S.song + SING_SONGS.length - 1) % SING_SONGS.length; Sound.sfx.move(); renderPanel(); return true; }
      if (e.key === 'ArrowDown') { S.song = (S.song + 1) % SING_SONGS.length; Sound.sfx.move(); renderPanel(); return true; }
      if (e.key === 'ArrowLeft') { swap(-1); return true; }
      if (e.key === 'ArrowRight') { swap(1); return true; }
      const lv = +e.key;
      if (lv >= 1 && lv <= SING_LEVELS.length && e.key.length === 1) { S.level = lv - 1; Settings.set('singLv', S.level); Sound.sfx.move(); renderPanel(); return true; }
      if (e.key === 'Enter' || e.key === ' ') { start(); return true; }
      return false;
    },
    /* 노래하는 동안만 멈출 수 있다. 끝난 뒤 Esc는 아무 일도 하지 않는다(결과 저장 전에 나가지 않게) */
    canPause() { return S.phase === 'intro' || S.phase === 'sing'; },
    isMenu() { return S.phase === 'select'; },
    update(dt) {
      S.t += dt;
      if (S.wrongT > 0) { S.wrongT -= dt; if (S.wrongT <= 0) renderPanel(); }
      if (S.pose && S.pose.t > 0) S.pose.t -= dt;
      if (S.pop && S.pop.t > 0) S.pop.t -= dt;
      if (S.phase === 'select') return;
      S.phaseT += dt;
      if (S.phase === 'intro') {
        if (S.phaseT > 1.6) { S.phase = 'sing'; Typer.lock(false); Typer.focus(); S.wipeStart = S.t + 60 / SING_SONGS[S.song].bpm; }
        return;
      }
      if (S.phase === 'sing') catchUp();
      if (S.fever && Math.random() < 0.25) confetti();
      if (S.phase === 'outro') {
        if (Math.random() < 0.5) confetti();
        if (S.phaseT > 3 && !S.done) { S.done = true; results(); }
      }
    },
    render(c) {
      S.hit = [];
      if (S.phase === 'select') { drawSelect(c); return; }
      const pulse = drawStage(c, S.t, G.W, G.H);
      drawSinger(c, S.t);
      G.P.draw(c);
      drawCrowd(c, S.t, pulse);
      drawLane(c);
      drawHud(c);
      if (S.phase === 'intro') {
        const song = SING_SONGS[S.song];
        G.big(c, song.title, 200, 92, { size: 24, color: 'pink' });
        G.text(c, `노래 ${SINGERS[S.singer].name} · ${SING_LEVELS[S.level].name}`, 200, 116, { align: 'c', valign: 'm', color: '#fff' });
      }
      if (S.phase === 'outro') G.big(c, 'THANK YOU!', 200, 100, { size: 24, color: 'gold' });
    },
    destroy() {
      if (S && S.unsub) S.unsub();
      G.cv.onclick = null;
      $('#type-panel').onclick = null;
      S = null;
    },
  };
})();

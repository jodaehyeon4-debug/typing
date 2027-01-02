/* 노래 무대: 노랫말을 칠 때마다 가수가 한 음절씩 노래하고 춤춘다. 박자에 맞춰 칠수록 관객이 달아오른다
   위쪽 노래 막대의 하얀 줄(안내 줄)은 느린 학생은 기다려 주고, 빠른 학생은 따라간다
   후렴에서는 조명이 늘고 한 줄이 끝날 때마다 관객이 함께 외친다. 두 번째부터의 마지막 후렴은 한 음 높다
   15콤보에 백댄서가 나오고, 30콤보부터 피버(점수 2배). 노랫말이 짧은 입문은 10콤보와 20콤보 */
'use strict';
const Sing = (() => {
  const FLOOR = 171;
  const SX = 200;
  const INKB = '#140b08', STYLE = { pop: '팝', ballad: '발라드', hiphop: '랩', gugak: '국악' };
  const LANE = { x: 12, y: 5, w: 376, h: 54 };
  let S = null, knowAt = Math.floor(Math.random() * 12);
  const dancerAt = () => (S.level ? 15 : 10), feverAt = () => (S.level ? 30 : 20);

  /* 춤 동작 번호: 0~7은 노래 시트(haram), 8~15는 춤 시트(haram_b)
     0·1 서기, 2 노래, 3 높은음, 4·5 포즈, 6 점프, 7 인사 / 8 왼발 스텝, 9 오른발 스텝, 10 두 손 마이크, 11 윙크 브이, 12 턴, 13 마이크 내밀기, 14 머리 위 박수, 15 힘찬 고음 */
  const STEP = { pop: [8, 0, 9, 1, 8, 0, 9, 14], ballad: [0, 8, 0, 1, 9, 1, 10, 10], hiphop: [8, 1, 9, 0, 8, 1, 13, 13], gugak: [0, 10, 1, 10, 8, 0, 9, 1] };
  const SINGP = { pop: [2, 8, 2, 9], ballad: [2, 10, 2, 10], hiphop: [8, 2, 9, 2], gugak: [10, 2, 10, 2] };
  const ENDP = [11, 13, 14, 5, 15, 4];
  /* 이 노래를 이 빠르기로 부를 때의 줄들. 화면마다 여러 번 쓰므로 한 번만 편다 */
  const sheets = {};
  const songLines = () => sheets[S.song + '/' + S.level] || (sheets[S.song + '/' + S.level] = songSheet(SING_SONGS[S.song], S.level));
  const songMin = () => songLines().reduce((a, l) => a + Hangul.keysOf(l.text), 0) / SING_LEVELS[S.level].kpm;
  function pose(c, id, f, x, y, o) { Juice.actor(c, G.sheets[f < 8 ? id : id + '_b'], f % 8, x, y, o); }
  /* 박자를 타는 몸: 박이 떨어지면 무릎이 접혔다 펴지고, 두 박에 한 번씩 좌우로 기운다 */
  function groove(phase, n, soft) {
    const k = soft ? 0.5 : 1, dip = phase < 0.3 ? Math.sin((phase / 0.3) * Math.PI) : 0;
    return { sy: 1 - dip * 0.07 * k, lean: REDUCED ? 0 : Math.round(Math.sin(((n % 2) + phase) * Math.PI + 0.6) * 4.5 * k) };
  }
  function setPose(f, t, next) { S.pose = { f, t, next }; }
  /* 노랫말을 소리 나는 대로 적은 줄 (꽃이 → 꼬치). 글자 수는 노랫말과 같다 */
  const spoken = (song, part, k) => SING_VOICE.songs[song.id].say[part][k];

  /* ---------- 고르기 ---------- */
  /* 이 노래의 소절이 모두 한 줄에 들어가는 글씨 크기. 두 줄로 꺾이면 칸이 커져서 치는 도중에 무대가 줄었다 늘었다 한다 */
  let pxFor = { key: '', px: 24 };
  function linePx() {
    const p = $('#type-panel'), cs = getComputedStyle(p), base = 12 * (parseFloat(cs.getPropertyValue('--fs')) || 2);
    const w = p.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 4, top = base + (Settings.get('big') ? 12 : 0);
    const key = [S.song, S.level, w, top].join();
    if (pxFor.key !== key) {
      let px = top;
      while (px > 16 && !songLines().every((l) => lineWidth(l.text, px) + l.text.length <= w)) px--;
      pxFor = { key, px };
    }
    return pxFor.px;
  }
  function renderPanel() {
    const p = $('#type-panel');
    if (!S) return;
    if (S.phase === 'select') {
      p.innerHTML = `<div class="sg-levels">${SING_LEVELS.map((l, i) => `<button class="sg-lv ${i === S.level ? 'on' : ''}" data-lv="${i}"><kbd>${i + 1}</kbd> ${l.name}<small>${l.kpm}타 · ${S.cell < SING_SONGS.length && SING_SONGS[S.song].names ? '시조 ' + SING_SONGS[S.song].plan[i].length + '수' : l.part}</small>${i === recommended() ? '<em>추천</em>' : ''}</button>`).join('')}
          <button class="btn btn-hot" data-go>무대 시작 <kbd>Enter</kbd></button></div>
        <div class="tp-hint"><kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd> 노래 · <kbd>1</kbd>~<kbd>${SING_LEVELS.length}</kbd> 빠르기 · <kbd>Space</kbd> 가수 바꾸기 · <kbd>Esc</kbd> 나가기</div>`;
      p.onclick = (e) => {
        const b = e.target.closest('[data-lv]');
        if (b) setLevel(+b.dataset.lv);
        if (e.target.closest('[data-go]')) start();
      };
      return;
    }
    p.onclick = () => Typer.focus();
    const song = SING_SONGS[S.song];
    const lines = songLines(), cur = lines[S.li], line = cur && cur.text, next = lines[S.li + 1];
    const px = linePx();
    p.innerHTML = `<div class="sg-play" style="--sc:${song.color}">
      <div class="sg-line ${S.wrongT > 0 ? 'shake' : ''}" style="font-size:${px}px">${line ? charsHTML(line, S.st) : '&nbsp;'}</div>
      <div class="sg-typed" style="font-size:${px}px">${line ? typedHTML(line, S.st) : ''}</div>
      <div class="sg-next">${cur ? `<span class="sg-part${cur.part === 'ch' ? ' ch' : ''}">${esc(cur.name)}</span>` : ''}<span class="sg-count">${Math.min(S.li + 1, lines.length)}<small>/${lines.length}</small></span>${next ? '다음 ▸ ' + esc(next.text) : '마지막 소절이에요!'}</div>
    </div>
    <div class="tp-hint">노랫말을 끝까지 치면 다음 소절로 넘어가요 · 노래 막대의 하얀 줄과 함께 치면 PERFECT · <kbd>Esc</kbd> 멈춤</div>`;
  }
  /* 내 최고 기록에 맞는 빠르기 */
  function recommended() {
    let r = 0;
    if (S.best) SING_LEVELS.forEach((l, i) => { if (S.best >= l.kpm) r = i; });
    return r;
  }

  function start() {
    Sound.ensure();
    if (S.cell >= SING_SONGS.length) { S.song = (S.song + 1 + Math.floor(Math.random() * (SING_SONGS.length - 1))) % SING_SONGS.length; S.cell = S.song; }
    Sound.sfx.select();
    if (S.opts) S.opts.last = { singer: S.singer, song: S.song, level: S.level };
    Settings.set('singLv', S.level);
    const song = SING_SONGS[S.song];
    Sound.loadSinger(song.id, S.singer);
    S.phase = 'intro';
    S.phaseT = 0;
    S.li = 0;
    S.stats = new Stats();
    S.crowd = 50; S.crowdMax = 50;
    S.counts = { PERFECT: 0, GREAT: 0, FAST: 0, GOOD: 0, LATE: 0 };
    S.syl = 0;
    S.fever = false; S.dancers = 0; S.dancerOn = false; S.pose = null; S.led = [];
    S.part = null; S.up = 0; S.shouts = []; S.say = null; S.vox = [];
    S.demo = null;
    S.backing = Melody.backing(song);
    Sound.music.play(S.backing, 0);
    setLine();
    Typer.lock(true);
    renderPanel();
    G.fit();
    Coach.refresh();
  }

  /* ---------- 고르기 화면의 미리 듣기 ---------- */
  /* 진열대의 칸: 0~10은 노래, 마지막 칸은 '아무거나' */
  const CELLS = SING_SONGS.length + 1, COLS = 4;
  function pickCell(i) {
    S.cell = i; S.cellT = S.t;
    if (i < SING_SONGS.length) S.song = i;
    Sound.sfx.move();
    renderPanel();
    demo(0.35);
  }
  function setLevel(i) { S.level = i; Settings.set('singLv', i); Sound.sfx.move(); renderPanel(); }
  /* 고른 노래의 후렴을 가수가 한 번 불러 준다. 화살표로 휙휙 넘길 때마다 새로 틀지 않게 잠깐 기다린다 */
  function demo(wait) {
    const at = (S.demoAt = S.t + wait);
    S.demo = S.sung = null;
    if (S.cell >= SING_SONGS.length) return; /* '아무거나' 칸에서는 앞 노래가 그대로 흐른다 */
    Sound.loadSinger(SING_SONGS[S.song].id, S.singer);
    Play.after(wait, function go() {
      if (!S || S.phase !== 'select' || S.demoAt !== at) return;
      if (Sound.waiting() && S.t < at + 1.5) { Play.after(0.1, go); return; } /* 가수의 녹음이 오는 중이면 조금 기다린다 */
      S.demo = Melody.preview(SING_SONGS[S.song]);
      Sound.music.play(S.demo.song, 1);
    });
  }
  function onStep(st, at) {
    if (!S || S.phase !== 'select' || !S.demo) return;
    const e = S.demo.ev[st % S.demo.len];
    if (!e) return;
    const song = SING_SONGS[S.song], say = spoken(song, song.names ? 's1' : 'ch', e.li);
    Sound.voice(e.n, e.len * Sound.music.stepDur * 0.9, at, say[e.ci], S.singer === 'doyun', 0.8, song.style, /[가-힣]/.test(say[e.ci - 1] || ''));
    /* 소리가 실제로 나는 때에 맞춰 글자와 입을 움직인다 */
    Play.after(Math.max(0, at - Sound.now()), () => {
      if (!S || S.phase !== 'select' || !S.demo) return;
      S.sung = e; S.syl = (S.syl || 0) + 1;
      setPose(e.len > 5 ? (S.syl % 2 ? 15 : 3) : SINGP[SING_SONGS[S.song].style][S.syl % 4], 0.3);
    });
  }

  /* ---------- 노래 부르기 ---------- */
  /* 관객석 위에 뜨는 큰 글씨. 가수 얼굴을 가리지 않게 무대 아래에, 겹치지 않게 차례로 보여 준다 */
  function shout(txt, o = {}) {
    if (S.shouts.length > 1) S.shouts.splice(1, S.shouts.length - 1);
    if (S.shouts[0]) S.shouts[0].life = Math.min(S.shouts[0].life, S.shouts[0].t + 0.55);
    S.shouts.push(Object.assign({ txt, t: 0, life: 1.15, size: 24, color: 'gold' }, o));
  }
  /* 절이 바뀔 때: 후렴이면 심벌과 불기둥, 마지막 후렴이면 한 음 높인다 */
  function enterPart(l) {
    S.part = l.part;
    const first = S.li === 0;
    if (l.up !== S.up) {
      S.up = l.up;
      S.backing = Melody.backing(SING_SONGS[S.song], l.up);
      Sound.music.swap(S.backing);
    }
    if (l.part === 'ch') {
      Sound.sfx.cymbal(first ? 0 : Sound.music.nextGrid(4));
      if (!first) pyro();
      shout(l.up ? '마지막 후렴, 한 음 높게!' : '후렴! 다 같이', { color: l.up ? 'pink' : 'gold', life: 1.4 });
    } else shout(l.name, { size: 12, color: 'white', life: 1.4 });
    mood();
  }
  /* 반주에 악기를 더하는 정도: 후렴과 달아오른 관객이 한 단계씩, 피버는 모두 */
  function mood() { Sound.music.intensity = S.fever ? 2 : Math.min(2, (S.part === 'ch' ? 1 : 0) + (S.crowd >= 70 ? 1 : 0)); }
  /* 후렴 한 줄이 끝나면 관객이 한목소리로 외친다 (응원 판에도 뜬다) */
  function chant(txt, say) {
    if (!txt) return;
    const m = Sound.music, step = m.playing ? m.stepDur : 0.14, n = S.notes[S.notes.length - 1].n;
    let t = m.playing ? m.nextGrid(2) : Sound.now();
    S.say = { txt, t: 0 };
    for (const ch of say) {
      if (!Hangul.isSyl(ch)) continue;
      Sound.chant(n, step * 1.8, t, ch, S.singer === 'doyun');
      t += step * 2;
    }
  }

  function setLine() {
    const song = SING_SONGS[S.song], l = songLines()[S.li];
    if (!l) return;
    const line = l.text, notes = Melody.line(song, l);
    S.notes = notes; S.sayAs = spoken(song, l.part, l.k);
    if (S.phase === 'sing' && l.k === 0) enterPart(l);
    S.sylOf = [];
    let k = 0;
    for (const ch of line) S.sylOf.push(Hangul.isSyl(ch) ? k++ : -1);
    /* 글자마다 누적 타수 (안내 줄 위치 계산) */
    S.cum = [];
    let acc = 0;
    for (const ch of line) { acc += Hangul.keysOf(ch); S.cum.push(acc); }
    S.totalKeys = acc;
    /* 노래 막대에서 글자마다 차지하는 자리: 음절은 한 칸, 띄어쓰기·문장 부호는 반 칸 */
    const wt = [...line].map((ch) => (Hangul.isSyl(ch) ? 1 : 0.45));
    const sum = wt.reduce((a, b) => a + b, 0), cw = Math.min(24, (LANE.w - 12) / sum);
    let lx = LANE.x + (LANE.w - cw * sum) / 2;
    S.cell = wt.map((w) => { const q = [lx, w * cw]; lx += w * cw; return q; });
    S.lo = Math.min(...notes.map((q) => q.n)) - 1; S.hi = Math.max(...notes.map((q) => q.n)) + 1;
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
        crowd(-3); mood();
        hush();
        Sound.voice(S.notes[0].n - 1, 0.12);
        setPose(0, 0.2);
      },
      complete(res) { lineDone(res); },
    }));
    S.st = Typer.state;
  }

  function crowd(d) { S.crowd = clamp(S.crowd + d, 0, 100); S.crowdMax = Math.max(S.crowdMax, S.crowd); }

  /* 안내 줄은 학생이 칠 다음 글자보다 1.5초(입문 0.9초, 쉬움 1.3초) 넘게 앞서 가지 않고 기다린다.
     반대로 학생이 1.1초 넘게 앞서면 안내 줄이 따라온다. 느려도 빨라도 노래와 함께 칠 수 있다 */
  const LEAD_MAX = [0.9, 1.3, 1.5, 1.5, 1.5], AHEAD_MAX = 1.1;
  function catchUp() {
    if (!S.st || !S.totalKeys || S.t < S.wipeStart) return;
    const p = S.st.prog;
    if (p >= S.cum.length) return;
    const due = S.wipeStart + S.dur * (S.cum[p] / S.totalKeys), lead = LEAD_MAX[S.level];
    if (S.t - due > lead) S.wipeStart += S.t - due - lead;
    else if (due - S.t > AHEAD_MAX) S.wipeStart -= (due - S.t - AHEAD_MAX) * 0.2;
  }
  /* 안내 줄이 지금 노래 막대의 어디에 있는지 */
  function guideX() {
    const k = clamp((S.t - S.wipeStart) / S.dur, 0, 1) * S.totalKeys;
    let i = 0;
    while (i < S.cum.length - 1 && S.cum[i] < k) i++;
    const a = i ? S.cum[i - 1] : 0, [x, w] = S.cell[i];
    return x + w * clamp((k - a) / Math.max(1, S.cum[i] - a), 0, 1);
  }
  const barY = (si) => LANE.y + LANE.h - 9 - Math.round(((S.notes[si].n - S.lo) / Math.max(1, S.hi - S.lo)) * (LANE.h - 25));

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
    if (diff < -1.6) r = 'FAST';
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
    crowd(r === 'PERFECT' || r === 'FAST' ? 2 : r === 'GREAT' ? 1 : 0);
    if (!S.dancerOn && S.stats.combo >= dancerAt()) {
      S.dancerOn = true; Sound.sfx.whoosh(); Sound.crowd('wow', 0.5);
      shout('백댄서 등장!', { color: 'blue' });
    }
    if (!S.fever && S.stats.combo >= feverAt()) {
      S.fever = true; Sound.crowd('roar', 0.6); G.flash('#fff', 0.4, 4); pyro();
      shout('FEVER! 점수 2배', { color: 'pink', life: 1.4 });
    }
    mood();
    const pts = { PERFECT: 100, GREAT: 70, FAST: 90, GOOD: 40, LATE: 10 }[r];
    S.stats.score += Math.round(pts * (S.fever ? 2 : 1) * (1 + Math.min(1, S.stats.combo / 50)) * (1 + S.level * 0.25));
    /* 노래: 다음 16분음표에 맞춰 부른다. 낱말의 첫 음절과 줄의 끝 음절만 지금 화음에 맞추고 나머지는 가락 그대로 둔다 */
    const m = Sound.music, q = S.notes[si], last = si === S.notes.length - 1;
    const t = m.playing ? m.nextGrid(1) : Sound.now(), chord = chordAt(t);
    const note = q.head ? Melody.fit(q.n, chord) : q.n;
    const song = SING_SONGS[S.song], hold = last ? HOLD[song.style] * 1.4 + 0.1 : HOLD[song.style], say = S.sayAs[i], low = S.singer === 'doyun';
    hush(t - Sound.lead(say, !q.head));
    S.vox = [Sound.voice(note, hold, t, say, low, 1, song.style, !q.head)];
    if (S.part === 'ch' && song.style !== 'hiphop') S.vox.push(Sound.voice(q.head ? Melody.fit(q.h, chord) : q.h, hold, t, say, low, 0.4, song.style, !q.head));
    const high = note >= S.hi - 2;
    setPose(high ? (S.syl % 2 ? 15 : 3) : SINGP[song.style][S.syl % 4], high ? 0.42 : 0.3);
    /* 음표가 마이크에서 노래 막대의 제자리로 날아가 꽂힌다 */
    const [bx, bw] = S.cell[i], nx = SX + 10, ny = FLOOR - 76, tx = bx + bw / 2, ty = barY(si) + 2;
    G.P.add({ type: 'fn', x: nx, y: ny, life: 0.34, col: song.color, fn(c, p, k) { drawNote(c, { x: lerp(nx, tx, k) + Math.sin(k * Math.PI) * 14, y: lerp(ny, ty, k * k), col: song.color }, 0); } });
    Play.after(0.32, () => { if (S) G.P.burst(tx, ty, { n: r === 'PERFECT' ? 6 : 3, cols: ['#fff', song.color], max: 60, life: 0.3 }); });
    /* 무대 전광판에 친 음절이 크게 뜬다 (왼쪽·오른쪽 번갈아) */
    if (r === 'PERFECT' || S.fever) Juice.light(SX + (S.syl % 2 ? 34 : -34), FLOOR - 84, S.fever ? 90 : 64, S.fever ? '#ffe14a' : song.color, 0.8, 0.28);
    S.led.push({ ch, t: 0, side: S.syl % 2 ? 1 : -1, r });
    if (S.led.length > 4) S.led.shift();
    S.pop = { r, t: 0.5 };
  }
  /* 한 음절을 끄는 길이(초). 느리게 치는 학생의 노래도 뚝뚝 끊기지 않게, 다음 음절이 나올 때까지 여리게 이어 부른다 */
  const HOLD = { pop: 0.8, ballad: 1.2, gugak: 1.3, hiphop: 0.2 };
  function hush(t) { for (const v of S.vox) if (v) v.end(t == null ? Sound.now() : t); S.vox = []; }
  /* 무대 양옆 불기둥 */
  function pyro() {
    for (const x of [58, 342]) { G.P.fx('elem', 'rock', x, FLOOR - 2, { life: 0.5 }); G.P.fx('fx_rock', 'light', x, FLOOR - 40, { life: 0.35 }); }
    Sound.noise({ ft: 'lowpass', f: 1800, f2: 200, dur: 0.5, vol: 0.2, rev: 0.4 });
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
    const perfect = S.lineErr === 0 && S.lineRates.every((r) => r === 'PERFECT' || r === 'GREAT' || r === 'FAST');
    const word = S.lineErr === 0 ? (perfect ? 'BRAVO!' : 'NICE!') : S.lineErr <= 2 ? 'GOOD' : '힘내요!';
    const done = songLines()[S.li];
    shout(word, { color: perfect ? 'gold' : S.lineErr === 0 ? 'pink' : 'white', life: 1 });
    if (S.lineErr === 0) { Sound.crowd(perfect ? 'wow' : 'ooh', 0.4); crowd(perfect ? 6 : 3); }
    if (perfect && done.part === 'ch') pyro();
    chant(done.call, spoken(SING_SONGS[S.song], 'call', done.k));
    /* 한 바퀴 돌고 포즈 */
    setPose(12, 0.17, { f: ENDP[S.li % ENDP.length], t: 0.9 });
    for (let i = 0; i < (perfect ? 24 : 8); i++) confetti();
    S.li++;
    if (S.li >= songLines().length) { outro(); return; }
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
    hush();
    Sound.music.stop();
    Sound.sfx.fanfare();
    Sound.crowd('roar', 0.9);
    setPose(11, 1.3, { f: 7, t: 99 });
    pyro(); Play.after(0.7, pyro);
    G.flash('#fff', 0.5, 3);
  }

  function results() {
    const st = S.stats;
    const n = Math.max(1, S.syl);
    const timing = ((S.counts.PERFECT + (S.counts.GREAT + S.counts.FAST) * 0.85 + S.counts.GOOD * 0.5 + S.counts.LATE * 0.2) / n) * 100;
    const up = SING_LEVELS[S.level + 1];
    const nextSong = (S.song + 1) % SING_SONGS.length;
    let alt = { key: 'ArrowRight', label: `다음 노래 「${SING_SONGS[nextSong].title}」`, last: { song: nextSong } };
    if (up && st.kpm >= up.kpm * 0.9 && st.acc >= 90) {
      S.tip = `손이 노래보다 빨라요! 다음에는 '${up.name}'(${up.kpm}타) 빠르기로 도전해 봐요.`;
      alt = { key: 'ArrowUp', label: `${up.name} 빠르기로`, last: { level: S.level + 1 } };
    } else if (S.level > 0 && S.counts.GOOD + S.counts.LATE > n * 0.6) {
      S.tip = '노래가 조금 빨랐어요. 한 단계 낮은 빠르기로 하면 PERFECT가 늘어나요.';
      alt = { key: 'ArrowDown', label: `${SING_LEVELS[S.level - 1].name} 빠르기로`, last: { level: S.level - 1 } };
    }
    const score100 = st.acc * 0.5 + timing * 0.5;
    const song = SING_SONGS[S.song];
    Play.end({
      head: score100 >= 85 ? '앙코르!' : score100 >= 60 ? '멋진 무대!' : '무대 완주!',
      sub: `${song.title} · ${SING_SONGS[S.song].sub} · ${SING_LEVELS[S.level].name} (${SING_LEVELS[S.level].kpm}타)`,
      grade: gradeOf(score100),
      kpm: st.kpm, acc: st.acc, score: st.score, keys: st.keys,
      extra: [['PERFECT', S.counts.PERFECT, '번'], ['최고 콤보', st.maxCombo, ''], ['관객 열기', Math.round(S.crowdMax), '%'], ['점수', fmt(st.score), '']],
      tip: S.tip || song.know[knowAt++ % song.know.length], alt,
      tier: S.level,
      ach: { perfects: S.counts.PERFECT, syl: n, maxCombo: st.maxCombo, crowd: Math.round(S.crowdMax), score100, song: S.song, singer: S.singer, lv: S.level },
    });
  }

  /* ---------- 그리기 ---------- */
  /* 무대: 전광판(막대·친 음절), 조명 */
  function drawStage(c, t, oy = 0) {
    const im = G.img.concert;
    const ox = Math.round(-24 + Math.sin(t * 0.2) * 8);
    if (im) c.drawImage(im, ox, oy);
    const playing = S && S.phase !== 'select';
    const col = playing ? SING_SONGS[S.song].color : '#ff6fae';
    const beat = Sound.music.playing ? Sound.music.beat() : { phase: (t * 2) % 1, n: Math.floor(t * 2) };
    const pulse = Math.max(0, 1 - beat.phase * 3);
    /* 전광판 (그림 속 큰 화면 자리) */
    const lx = ox + 134, ly = oy + 58, lw = 183, lh = 55;
    c.fillStyle = 'rgba(10,6,34,.62)'; c.fillRect(lx, ly, lw, lh);
    for (let i = 0; i < 23; i++) {
      const sd = ((i * 37 + 13) % 23) / 23;
      const h = Math.round(5 + (12 + 26 * sd) * (0.35 + 0.65 * pulse) + Math.sin(t * 6 + i) * 3);
      c.globalAlpha = 0.5; c.fillStyle = i % 2 ? col : '#8a5cff'; c.fillRect(lx + 1 + i * 8, ly + lh - h, 6, h);
      c.globalAlpha = 1; c.fillStyle = '#ffffff'; c.fillRect(lx + 1 + i * 8, ly + lh - h, 6, 1);
    }
    if (S && S.led) for (const q of S.led) {
      if (q.t > 0.8) continue;
      c.save(); c.globalAlpha = q.t < 0.5 ? 1 : 1 - (q.t - 0.5) / 0.3;
      G.big(c, q.ch, lx + lw / 2 + q.side * 50, ly + 27, { size: 36, color: q.r === 'PERFECT' ? 'gold' : q.r === 'LATE' ? 'white' : 'pink', scale: q.t < 0.1 ? 1.5 - q.t * 5 : 1, alpha: c.globalAlpha });
      c.restore();
    }
    /* 전광판 격자 */
    c.fillStyle = 'rgba(6,4,20,.28)';
    for (let y = ly; y < ly + lh; y += 3) c.fillRect(lx, y, lw, 1);
    /* 조명 */
    c.save();
    c.globalCompositeOperation = 'lighter';
    const hot = S ? S.crowd / 100 : 0.5, fast = S && S.fever ? 2.2 : 1;
    const lights = [
      { x: 70, a: Math.sin(t * 0.9 * fast) * 0.5 + 0.3, col },
      { x: 330, a: Math.sin(t * 0.8 * fast + 2) * 0.5 - 0.3, col: '#6ad7ff' },
      { x: 200, a: Math.sin(t * 1.3 * fast) * 0.15, col: '#ffffff' },
    ];
    if (S && (S.fever || S.part === 'ch')) lights.push({ x: 130, a: Math.sin(t * 2.6) * 0.6, col: '#ffe14a' }, { x: 270, a: Math.sin(t * 2.4 + 1) * 0.6, col: '#b06aff' });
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
  function drawCrowd(c, t, pulse) {
    const hot = S ? S.crowd / 100 : 0.6;
    const col = S && S.phase !== 'select' ? SING_SONGS[S.song].color : '#ff6fae';
    const on = S && S.phase !== 'select', chorus = on && S.part === 'ch';
    /* 응원 판: 관객이 외치는 동안에는 두 판이 번쩍 올라와 외치는 말을 보여 준다 */
    const say = on && S.say && S.say.t < 1.5 ? S.say : null;
    if (say || (hot > 0.55 && on)) {
      const nm = SINGERS[S.singer].name;
      for (const [x, ph, txt] of [[66, 0, nm + '♥'], [334, 1.4, '최고!'], [120, 2.6, '앙코르']]) {
        if (txt === '앙코르' && (say || hot < 0.85)) continue;
        const up = say ? Math.round(8 * ease.outBack(Math.min(1, say.t * 6))) + Math.round(Math.abs(Math.sin(say.t * 9)) * 3) : 0;
        const y = 200 - up - (say ? 0 : Math.round(Math.abs(Math.sin(t * 3.4 + ph)) * 6 * hot));
        const word = say ? say.txt : txt, w = G.textCanvas(word, { size: 12 }).width + 6;
        c.fillStyle = '#10101a'; c.fillRect(x - 1, y + 7, 3, 16 + up); c.fillRect(Math.round(x - w / 2) - 1, y - 9, w + 2, 18);
        c.fillStyle = say ? '#ffffff' : ph ? '#fff7c2' : '#ffd0e8'; c.fillRect(Math.round(x - w / 2), y - 8, w, 16);
        if (say) { c.fillStyle = col; c.fillRect(Math.round(x - w / 2), y - 8, w, 2); c.fillRect(Math.round(x - w / 2), y + 6, w, 2); }
        G.text(c, word, x, y + 1, { align: 'c', valign: 'm', color: say ? '#3a1050' : ph ? '#a83200' : '#c8104a', outline: null });
      }
    }
    for (let i = 0; i < 28; i++) {
      const x = 8 + i * 14 + ((i * 37) % 7);
      /* 후렴에서는 저마다 흔들던 응원봉이 한쪽에서 다른 쪽으로 물결친다 */
      const lift = chorus ? Math.round(Math.max(0, Math.sin(t * 5 - i * 0.28)) * 7 + pulse * 2) : hot > 0.25 ? Math.round(Math.max(0, Math.sin(t * 6 + i * 0.7)) * 4 * hot + pulse * 3 * hot) : 0;
      const y = 217 - lift - ((i * 13) % 5);
      if (i % 3 === 0 || hot > 0.6 || chorus) {
        const lc = i % 4 === 0 ? '#ffffff' : i % 2 ? col : '#ffe14a';
        const sway = Math.round(chorus ? Math.sin(t * 5 - i * 0.28 + 1) * 3 : Math.sin(t * 4 + i) * 2 * hot);
        G.line(c, x, y, x + sway, y - 9, '#10101a', 2);
        G.line(c, x + sway, y - 9, x + sway * 1.6, y - 15, lc, 2);
        if (pulse > 0.5) G.px(c, x + sway * 1.6, y - 16, '#ffffff');
      }
    }
  }
  function drawSinger(c, t, pulse) {
    const song = SING_SONGS[S.song], id = S.singer;
    const b = Sound.music.playing ? Sound.music.beat() : { n: Math.floor(t * 2), phase: 0 };
    let f = STEP[song.style][((b.n % 8) + 8) % 8];
    if (S.pose && S.pose.t > 0) f = S.pose.f;
    else if (S.fever && b.n % 8 === 7) f = 6;
    const bob = f === 6 ? -7 : -Math.round(pulse * (song.style === 'ballad' ? 1 : 2));
    /* 발을 내딛는 쪽으로 조금씩 움직인다 */
    S.sx = lerp(S.sx || 0, f === 8 ? 9 : f === 9 ? -9 : 0, 0.1);
    const sx = SX + Math.round(S.sx), g = f === 6 ? { lean: 2 } : groove(b.phase, b.n, song.style === 'ballad'), rim = [song.color, 0, -1, 0.35 + pulse * 0.45];
    /* 백댄서: 다른 가수가 조명을 등지고 한 박 늦게 따라 춘다 */
    if (S.dancers > 0.02) {
      const other = Object.keys(SINGERS).find((x) => x !== id);
      S.hist = S.hist || []; const df = S.hist[0] == null ? f : S.hist[0];
      for (const d of [-1, 1]) {
        const x = sx + d * Math.round(98 + (1 - S.dancers) * 150), y = FLOOR - 6;
        Juice.shadow(c, G.sheets[df < 8 ? other : other + '_b'], df % 8, x, y, 0, { flip: d > 0, w: 18 });
        for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1]]) pose(c, other, df, x + ox, y + bob + oy, { ...g, lean: -g.lean, sil: song.color, flip: d > 0, alpha: 0.9 });
        pose(c, other, df, x, y + bob, { ...g, lean: -g.lean, flip: d > 0 });
        pose(c, other, df, x, y + bob, { ...g, lean: -g.lean, sil: '#1c1140', flip: d > 0, alpha: 0.42 });
      }
    }
    if (S.fever) G.fxFrame(c, 'fx_red', 'aura', Math.floor(t * 10) % 4, sx, FLOOR + 1, { comp: 'lighter', alpha: 0.8 });
    Juice.shadow(c, G.sheets[f < 8 ? id : id + '_b'], f % 8, sx, FLOOR, -bob, { w: 24 });
    pose(c, id, f, sx, FLOOR + bob, { ...g, rim });
    if (b.n !== S.lastBeat) { S.lastBeat = b.n; S.hist = [S.lastF == null ? f : S.lastF]; }
    S.lastF = f;
  }
  function drawLane(c) {
    const song = SING_SONGS[S.song];
    const cur = songLines()[S.li], line = cur && cur.text;
    if (!line || S.phase !== 'sing') return;
    const L = LANE;
    c.fillStyle = 'rgba(8,5,26,.84)'; c.fillRect(L.x - 6, L.y - 3, L.w + 12, L.h + 6);
    c.fillStyle = song.color; c.fillRect(L.x - 6, L.y - 3, L.w + 12, 1); c.fillRect(L.x - 6, L.y + L.h + 2, L.w + 12, 1);
    c.fillStyle = 'rgba(255,255,255,.07)'; for (let i = 0; i < 4; i++) c.fillRect(L.x - 5, L.y + 13 + i * 11, L.w + 10, 1);
    const p = S.st ? S.st.prog : 0, gx = Math.round(guideX()), started = S.t >= S.wipeStart;
    /* 안내 줄이 지나간 자리는 은은하게 */
    if (started) { c.fillStyle = 'rgba(255,255,255,.06)'; c.fillRect(L.x - 5, L.y - 2, gx - L.x + 5, L.h + 4); }
    for (let i = 0; i < line.length; i++) {
      const si = S.sylOf[i];
      if (si < 0) continue;
      const [x, w] = S.cell[i], x0 = Math.round(x), x1 = Math.max(x0 + 4, Math.round(x + w) - 1), y = barY(si);
      const lit = S.lit[i], now = p === i, bad = S.st && S.st.chars[i] === 'bad';
      c.fillStyle = '#05040f'; c.fillRect(x0 - 1, y - 1, x1 - x0 + 2, 7);
      c.fillStyle = bad ? '#ff4a6a' : lit ? song.color : now ? (Math.floor(S.t * 8) % 2 ? '#ffffff' : '#b8b4e8') : '#4a4488';
      c.fillRect(x0, y, x1 - x0, 5);
      c.fillStyle = lit ? '#ffffff' : 'rgba(255,255,255,.25)'; c.fillRect(x0, y, x1 - x0, 1);
      G.text(c, line[i], (x0 + x1) / 2 + 1, y - 8, { align: 'c', valign: 'm', color: bad ? '#ff8aa0' : lit ? song.color : now ? '#ffffff' : '#b0acd8', outline: '#05040f' });
    }
    /* 안내 줄. 새 소절이 나오고 한 박 동안은 첫 글자 앞에서 깜빡이며 기다린다 */
    if (started || Math.floor(S.t * 10) % 2) {
      c.fillStyle = started ? '#ffffff' : '#fff7a8'; c.fillRect(gx, L.y - 2, 1, L.h + 4);
      c.globalAlpha = 0.35; c.fillRect(gx - 1, L.y - 2, 3, L.h + 4); c.globalAlpha = 1;
      c.fillRect(gx - 2, L.y - 3, 5, 2); c.fillRect(gx - 1, L.y - 1, 3, 1);
    }
  }
  function drawHud(c) {
    const song = SING_SONGS[S.song];
    G.life(c, 9, 85, 74, 8, S.crowd / 100, 0, ['#ffffff', '#ffc4d2', song.color, song.color, '#8c2448'], { bg: '#26101a' });
    G.tag(c, '관객 열기', 6, 66, { trim: song.color });
    if (S.fever) G.big(c, 'FEVER ×2', 6, 106, { align: 'l', size: 12, ow: 1, color: Math.floor(S.t * 8) % 2 ? 'gold' : 'pink' });
    else if (S.stats.combo > 0) {
      const d = dancerAt() - S.stats.combo;
      G.text(c, d > 0 ? `백댄서까지 ${d}` : `피버까지 ${feverAt() - S.stats.combo}`, 8, 106, { valign: 'm', color: '#ffe4ea' });
    }
    G.num(c, fmt(S.stats.score), G.W - 8, 74, { align: 'r', valign: 'm', color: '#ffc93a' });
    if (S.stats.combo >= 2) {
      G.num(c, S.stats.combo, G.W - 36, 96, { align: 'r', valign: 'm', size: 24, bold: true, ow: 2, color: S.fever ? '#ffe14a' : '#ffffff' });
      G.text(c, '콤보', G.W - 8, 99, { align: 'r', valign: 'm', color: '#ffe4ea' });
    }
    if (S.pop && S.pop.t > 0) {
      const colr = { PERFECT: 'gold', GREAT: 'pink', FAST: 'green', GOOD: 'blue', LATE: 'white' }[S.pop.r];
      const word = { LATE: '조금 늦어요', FAST: '앞서 나가요!' }[S.pop.r] || S.pop.r;
      const k = 0.5 - S.pop.t;
      G.big(c, word, SX + 84, FLOOR - 40 - Math.round(k * 16), { size: 12, color: colr, alpha: Math.min(1, S.pop.t * 4), scale: k < 0.08 ? 1.6 - k * 7 : 1 });
    }
  }
  function drawShout(c) {
    const q = S.shouts[0];
    if (!q) return;
    const k = q.t, a = Math.min(1, (q.life - k) * 5);
    G.big(c, q.txt, SX, 192 - Math.round(k * 4), { size: q.size, color: q.color, alpha: a, scale: k < 0.12 ? 1.7 - k * 5.8 : 1 });
  }
  /* 음반 진열대: 왼쪽에 재킷 열두 장, 오른쪽 무대에 가수, 아래에 노래방 화면 */
  const SHELF = { x: 5, y: 22, w: 64, h: 48, dx: 67, dy: 55, R: 276 }, STAND = 338;
  const jacket = (c, i, x, y) => { if (G.img.sg_jackets) c.drawImage(G.img.sg_jackets, (i % 4) * 64, (i >> 2) * 48, 64, 48, x, y, 64, 48); };
  function drawSelect(c) {
    const id = S.singer, s = SINGERS[id], pulse = Math.max(0, 1 - Sound.music.beat().phase * 3);
    /* 오른쪽 무대: 박자에 맞춰 여러 춤 동작을 보여 준다 */
    c.save(); c.beginPath(); c.rect(SHELF.R, 0, G.W - SHELF.R, G.H); c.clip(); c.translate(STAND - SX, 0);
    drawStage(c, S.t);
    const show = [8, 0, 9, 1, 8, 2, 9, 12, 11, 11, 13, 13, 8, 0, 9, 1, 10, 10, 2, 2, 14, 0, 14, 12, 15, 15, 5, 5];
    const f = S.demo && S.pose && S.pose.t > 0 ? S.pose.f : show[Math.floor(S.t * 2.4) % show.length];
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.16 + pulse * 0.06; c.fillStyle = '#fff0d8';
    for (let y = 0; y < FLOOR + 3; y++) { const w = Math.round(8 + y * 0.17); c.fillRect(SX - w, y, w * 2, 1); }
    c.restore();
    G.ellipse(c, SX, FLOOR, 30, 4, 'rgba(255,236,200,.28)'); G.ellipse(c, SX, FLOOR, 22, 3, 'rgba(0,0,0,.5)');
    const bt = Sound.music.beat(); pose(c, id, f, SX, FLOOR - Math.round(pulse * 2), { ...groove(bt.phase, bt.n, true), rim: [s.color, 0, -1, 0.5] });
    c.restore();
    /* 가수 이름표와 좌우 글쇠 */
    G.tag(c, s.name, STAND, 11, { align: 'c', trim: s.color });
    const blink = Math.floor(S.t * 2.5) % 2;
    for (const d of [-1, 1]) { const x = STAND + d * 44; G.arrowKey(c, x, 8, d, blink); S.hit.push({ x: x - 16, y: 0, w: 32, h: 36, f: () => swap(d) }); }
    S.hit.push({ x: STAND - 34, y: 50, w: 68, h: 124, f: () => swap(1) });
    /* 진열대 */
    if (G.img.sg_shelf) c.drawImage(G.img.sg_shelf, 0, 0);
    G.text(c, '듣고 싶은 노래를 골라요', 136, 8, { align: 'c', valign: 'm', color: '#fff0c0', outline: '#3a0d12', bold: true });
    const at = (i) => [SHELF.x + (i % COLS) * SHELF.dx, SHELF.y + Math.floor(i / COLS) * SHELF.dy];
    for (let i = 0; i < CELLS; i++) {
      const [x, y] = at(i);
      if (i !== S.cell) { jacket(c, i, x, y); c.fillStyle = 'rgba(28,14,10,.22)'; c.fillRect(x, y, SHELF.w, SHELF.h); }
      S.hit.push({ x: x - 1, y: y - 1, w: SHELF.w + 2, h: SHELF.h + 4, f: () => { if (S.cell === i) start(); else pickCell(i); } });
    }
    /* 고른 음반: 앞으로 나오고, 재킷에서 판이 미끄러져 나와 돈다 */
    const q = clamp((S.t - S.cellT) * 4, 0, 1), out = 1 - (1 - q) * (1 - q), [x, y0] = at(S.cell), y = y0 - 2;
    c.fillStyle = 'rgba(16,6,4,.5)'; c.fillRect(x + 3, y + 5, SHELF.w + 2, SHELF.h + 1);
    if (S.cell < SING_SONGS.length && G.img.sg_jackets) c.drawImage(G.img.sg_jackets, (Math.floor(S.t * 9) % 5) * 46, 144, 44, 44, x + 20 + Math.round(out * 11), y + 2, 44, 44);
    c.fillStyle = INKB; c.fillRect(x - 3, y - 3, SHELF.w + 6, SHELF.h + 6);
    c.fillStyle = Math.floor(S.t * 5) % 2 ? '#fff3b8' : '#ffcf4a'; c.fillRect(x - 2, y - 2, SHELF.w + 4, SHELF.h + 4);
    c.fillStyle = INKB; c.fillRect(x - 1, y - 1, SHELF.w + 2, SHELF.h + 2);
    jacket(c, S.cell, x, y);
    /* 노래방 화면: 고른 노래와, 미리 듣는 줄 */
    const song = SING_SONGS[S.song], any = S.cell >= SING_SONGS.length, col = song.color;
    G.pane(c, 5, 189, G.W - 10, 31, { bg: '#120e18' });
    G.text(c, any ? '아무거나' : song.title, 11, 198, { valign: 'm', color: any ? '#ffcf4a' : col, bold: true });
    G.text(c, any ? '무슨 노래가 나올지 몰라요' : `${song.sub} · ${STYLE[song.style]} · 소절 ${songLines().length}개 · 약 ${Math.max(1, Math.round(songMin()))}분`, 200, 198, { align: 'c', valign: 'm', color: '#b9b0a6' });
    G.text(c, S.best ? `내 최고 ${S.best}타` : '첫 무대예요', G.W - 11, 198, { align: 'r', valign: 'm', color: '#ffcf4a' });
    if (S.demo && S.sung) G.letters(c, [...S.demo.lines[S.sung.li]].map((ch, i) => [ch, i <= S.sung.ci ? col : '#f6ecd2']), 200, 213, { align: 'c' });
    else G.text(c, s.desc, 200, 213, { align: 'c', valign: 'm', color: '#f6ecd2' });
  }
  function swap(d) {
    const ids = Object.keys(SINGERS);
    S.singer = ids[(ids.indexOf(S.singer) + d + ids.length) % ids.length];
    Sound.sfx.move();
    S.pose = null;
    demo(0.35);
  }

  /* 로비 카드 미리보기 */
  function preview(c, t, w, h) {
    const im = G.img.concert;
    const oy = Math.max(h - 224, -(FLOOR - 116));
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
    const SEQ = [8, 2, 9, 2, 8, 3, 9, 12, 11, 11, 13, 13, 8, 2, 9, 15, 14, 10, 14, 12, 5, 5];
    const f = SEQ[Math.floor(t * 2.6) % SEQ.length], who = Math.floor(t * 2.6 / SEQ.length) % 2 ? 'doyun' : 'haram';
    G.ellipse(c, cx, oy + FLOOR, 22, 3, 'rgba(0,0,0,.45)');
    pose(c, who, f, cx, oy + FLOOR - Math.round(pulse * 2));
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
    howto: ['노랫말을 치는 대로 가수가 <b>노래하고 춤춰요</b>', '노래 막대의 <b>하얀 줄</b>과 함께 치면 PERFECT!', '<b>후렴</b>에서는 관객이 함께 외쳐요', '안 틀리고 이어 치면 백댄서와 <b>피버</b>(점수 2배)!'],
    playing() { return !!S && S.phase !== 'select'; },
    stats() { return S ? S.stats : null; },
    photo(c) { c.translate(50 - SX, 118 - FLOOR); drawStage(c, S.t); drawSinger(c, S.t, 0); },
    flyTo() { return S && S.phase === 'sing' ? [SX + 8, FLOOR - 74] : null; },
    init(o) {
      S = { phase: 'select', t: 0, singer: 'haram', song: 0, cell: 0, cellT: -9, level: clamp(Settings.get('singLv') ?? 0, 0, SING_LEVELS.length - 1), hit: [], st: null, wrongT: 0, li: 0, crowd: 60, best: null };
      S.opts = o;
      Sound.loadVoice('crowd');
      if (o.last) { Object.assign(S, o.last); S.cell = S.song; }
      if (o.retry && o.last) { Play.after(0, () => { if (S && S.phase === 'select') start(); }); }
      Store.myBest('sing').then((b) => { if (!S) return; S.best = b; if (Settings.get('singLv') == null) S.level = recommended(); if (S.phase === 'select') renderPanel(); });
      Sound.music.play(SONGS.lobby, 0);
      S.unsub = Sound.music.onStep(onStep);
      if (!o.retry) demo(0.9);
      renderPanel();
      Play.touch(() => (S && S.phase === 'select' ? S.hit : null));
    },
    onKey(e) {
      if (S.phase !== 'select') return false;
      const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLS, ArrowDown: COLS }[e.key];
      if (d) { pickCell((S.cell + d + CELLS) % CELLS); return true; }
      if (e.key === ' ' || e.key === 'Tab') { swap(1); return true; }
      const lv = +e.key;
      if (lv >= 1 && lv <= SING_LEVELS.length && e.key.length === 1) { setLevel(lv - 1); return true; }
      if (e.key === 'Enter') { start(); return true; }
      return false;
    },
    /* 노래하는 동안만 멈출 수 있다. 끝난 뒤 Esc는 아무 일도 하지 않는다(결과 저장 전에 나가지 않게) */
    canPause() { return S.phase === 'intro' || S.phase === 'sing'; },
    isMenu() { return S.phase === 'select'; },
    update(dt) {
      S.t += dt;
      if (S.wrongT > 0) { S.wrongT -= dt; if (S.wrongT <= 0) renderPanel(); }
      if (S.pose && S.pose.t > 0) { S.pose.t -= dt; if (S.pose.t <= 0 && S.pose.next) S.pose = S.pose.next; }
      if (S.led) for (const q of S.led) q.t += dt;
      if (S.dancerOn && S.dancers < 1) S.dancers = Math.min(1, S.dancers + dt * 1.6);
      if (S.pop && S.pop.t > 0) S.pop.t -= dt;
      if (S.say) S.say.t += dt;
      if (S.shouts && S.shouts[0]) { S.shouts[0].t += dt; if (S.shouts[0].t >= S.shouts[0].life) S.shouts.shift(); }
      if (S.phase === 'select') return;
      S.phaseT += dt;
      if (S.phase === 'intro') {
        if (S.phaseT > 1.6) {
          S.phase = 'sing'; Typer.lock(false); Typer.focus();
          S.wipeStart = S.t + 60 / SING_SONGS[S.song].bpm;
          enterPart(songLines()[0]);
        }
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
      const pulse = drawStage(c, S.t);
      Juice.drawLights(c, FLOOR);
      drawSinger(c, S.t, pulse);
      G.P.draw(c);
      drawCrowd(c, S.t, pulse);
      drawLane(c);
      drawHud(c);
      drawShout(c);
      /* 노래 제목은 노래 막대가 나올 자리에 */
      if (S.phase === 'intro') {
        const song = SING_SONGS[S.song], k = clamp(S.phaseT * 5, 0, 1);
        c.fillStyle = 'rgba(8,5,26,.84)'; c.fillRect(LANE.x - 6, LANE.y - 3, LANE.w + 12, LANE.h + 6);
        c.fillStyle = song.color; c.fillRect(200 - 194 * k, LANE.y - 3, 388 * k, 1); c.fillRect(200 - 194 * k, LANE.y + LANE.h + 2, 388 * k, 1);
        G.big(c, song.title, 200, 25, { size: 24, color: 'pink', scale: k < 1 ? 1.6 - 0.6 * k : 1 });
        G.text(c, `노래 ${SINGERS[S.singer].name} · ${SING_LEVELS[S.level].name} · 소절 ${songLines().length}개`, 200, 49, { align: 'c', valign: 'm', color: '#fff' });
      }
      if (S.phase === 'outro') G.big(c, 'THANK YOU!', 200, 34, { size: 24, color: 'gold' });
    },
    destroy() {
      if (S && S.unsub) S.unsub();
      $('#type-panel').onclick = null;
      S = null;
    },
  };
})();

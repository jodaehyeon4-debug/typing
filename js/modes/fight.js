/* 타자 격투: 낱말(약공격) → 짧은글(필살기) → 긴글(초필살기)을 이어 치는 1:1 대전. 3판 2선승 */
'use strict';
const Fight = (() => {
  const FLOOR = 206;
  const HOME = [128, 272];
  const ROUND_T = 90;
  const CPU_LV = [
    { name: '초급', interval: [6.0, 7.6], windup: 1.6, dmg: 6, guard: 0.05, powRate: 3.5, words: 1 },
    { name: '중급', interval: [4.6, 6.0], windup: 1.3, dmg: 7.5, guard: 0.12, powRate: 5, words: 2 },
    { name: '고급', interval: [3.4, 4.6], windup: 1.05, dmg: 9, guard: 0.2, powRate: 7, words: 3 },
  ];
  let S = null;

  /* ---------- 글 고르기 ---------- */
  function superTexts() {
    const out = [];
    for (const x of TEXTS.long) {
      for (const s of splitSentences(x.t)) if (s.length >= 10 && s.length <= 34) out.push(s);
    }
    return out;
  }
  /* 초필살기 글: 이 학생 빠르기로 20초 남짓에 칠 수 있는 길이에서 고른다 (느린 학생은 짧은 글) */
  function pickSuper() {
    const pace = S.stats.live() || 60;
    const budget = (pace / 60) * 22;
    const fit = S.supers.filter((t) => { const k = Hangul.keysOf(t); return k >= budget * 0.6 && k <= budget * 1.3; });
    if (fit.length) return pick(fit);
    const byGap = S.supers.slice().sort((a, b) => Math.abs(Hangul.keysOf(a) - budget) - Math.abs(Hangul.keysOf(b) - budget));
    return pick(byGap.slice(0, 6));
  }
  function nextWord() {
    const pool = S.words;
    let w;
    do { w = pick(pool); } while (w === S.lastWord && pool.length > 1);
    S.lastWord = w;
    return w;
  }

  /* ---------- 선수 ---------- */
  function mkF(id, side) {
    return { id, side, x: HOME[side], hp: 100, shownHp: 100, pow: 0, f: F.IDLE[0], anim: null, dx: 0, push: 0, wins: 0, flash: 0 };
  }
  const def = (p) => FIGHTERS[p.id];
  const foe = (p) => (p.side === 0 ? S.cpu : S.p1);

  function setAnim(p, seq) { p.anim = { seq, i: 0, t: seq[0].t }; p.f = seq[0].f; }
  function stepAnim(p, dt) {
    if (!p.anim) return;
    p.anim.t -= dt;
    while (p.anim && p.anim.t <= 0) {
      p.anim.i++;
      if (p.anim.i >= p.anim.seq.length) { p.anim = null; break; }
      const s = p.anim.seq[p.anim.i];
      p.f = s.f; p.anim.t += s.t;
      if (s.fn) s.fn();
    }
  }

  /* ---------- 입력 ---------- */
  function setTarget(kind) {
    S.kind = kind;
    let t, o;
    if (kind === 'word') { t = nextWord(); o = { submit: 'keys', keys: [' ', 'Enter'] }; }
    else if (kind === 'special') { t = pick(S.specialTexts); o = { submit: 'auto', keys: ['Enter'], allowErrors: true }; }
    else { t = pickSuper(); o = { submit: 'auto', keys: ['Enter'], allowErrors: true }; }
    S.target = t;
    S.errs = 0;
    Typer.set(t, o, typerHooks({
      progress(st) { S.st = st; renderPanel(); },
      char(i, ch) { if (S.kind === 'super') superHit(ch); else if (ch !== ' ') S.tick = 0.06; },
      error() { S.errs++; Sound.sfx.error(); S.wrongT = 0.3; S.stats.miss(); if (S.kind === 'word') S.chain = 0; },
      reject() { Sound.sfx.error(); S.wrongT = 0.3; },
      complete(res) { done(res); },
      onKey(e) {
        if (e.key === 'ArrowUp' || e.key === 'Tab') { trySuper(); return true; }
        return false;
      },
    }));
    S.st = Typer.state;
    renderPanel();
  }

  function done(res) {
    S.stats.add(res);
    if (S.phase !== 'fight') return;
    const f = def(S.p1);
    if (S.kind === 'word') {
      const clean = res.errors === 0;
      if (clean) { S.chain++; S.stats.hit(); }
      p1Attack('word', (2 + res.keys * 0.6) * f.dmg * (clean ? 1 : 0.5), res.keys);
      S.p1.pow = Math.min(100, S.p1.pow + res.keys * 1.5 * f.pow);
      if (S.chain >= f.chain) { S.chain = 0; setTarget('special'); S.banner = { t: 1.2, txt: '필살기 찬스!', sub: f.special }; Sound.sfx.charge(); return; }
      setTarget('word');
    } else if (S.kind === 'special') {
      const acc = res.okChars / Math.max(1, res.chars);
      const ok = acc >= 0.7;
      p1Attack(ok ? 'special' : 'word', ok ? (10 + res.keys * 0.22) * f.dmg * acc : 4, res.keys);
      S.p1.pow = Math.min(100, S.p1.pow + 25 * f.pow);
      if (ok) S.specialsN++;
      setTarget('word');
    } else {
      superFinish(true, res);
    }
  }

  function trySuper() {
    if (S.phase !== 'fight' || S.kind === 'super' || S.p1.pow < 100) { if (S.p1.pow < 100) Sound.sfx.back(); return; }
    S.p1.pow = 0;
    S.kind = 'super';
    S.superN++;
    S.cut = { t: 1.1, who: S.p1 };
    S.freeze = true;
    S.cpuAtk = null;
    S.cpu.anim = null;
    Typer.lock(true);
    Sound.sfx.superFlash();
    Sound.announce(def(S.p1).en + '!', { rate: 1.0 });
    setAnim(S.p1, [{ f: F.UA, t: 1.1 }]);
    S.hits = 0;
  }
  function startSuperTyping() {
    setTarget('super');
    S.superT = 0;
    S.superHits = 0;
    /* 아직 빠르기를 모르면 분당 60타로 보고, 평소 빠르기의 75%로도 끝낼 수 있게 시간을 준다 */
    const kps = (S.stats.live() || 60) / 60;
    S.superMax = clamp(Hangul.keysOf(S.target) / Math.max(0.5, kps * 0.75), 10, 90);
    Typer.lock(false);
    Typer.focus();
  }
  function superHit(ch) {
    if (ch === ' ') return;
    const f = def(S.p1);
    S.hits++;
    S.superHits = (S.superHits || 0) + 1;
    S.stats.hit();
    const d = 0.5 * Hangul.keysOf(ch) * f.dmg;
    const p = S.cpu;
    p.hp = Math.max(0.5, p.hp - d);
    p.flash = 0.08;
    setAnim(S.p1, [{ f: [F.PB, F.KA, F.KB, F.SB][S.hits % 4], t: 0.12 }, { f: F.UA, t: 99 }]);
    setAnim(p, [{ f: F.HIT, t: 0.15 }, { f: F.HIT, t: 99 }]);
    const hx = p.x - 24 + rand(-8, 8), hy = FLOOR - 60 + rand(-24, 16);
    G.P.spark(hx, hy, 1, FX[f.fx]);
    Sound.sfx.hit(0.7);
    G.shake(2, 0.08);
    S.dmgDone += d;
  }
  function superFinish(completed, res) {
    const f = def(S.p1);
    S.freeze = false;
    S.kind = 'word';
    Typer.stop();
    if (completed) {
      const acc = res ? res.okChars / Math.max(1, res.chars) : 1;
      setAnim(S.p1, [{ f: F.UB, t: 0.6 }]);
      Sound.sfx.special();
      Play.after(0.38, () => {
        if (!S || S.phase !== 'fight') return;
        G.flash('#ffffff', 0.9, 3);
        G.shake(9, 0.5);
        G.hitstop(10);
        Sound.sfx.boom();
        for (let i = 0; i < 4; i++) G.P.spark(S.cpu.x - 20 + rand(-20, 20), FLOOR - 60 + rand(-40, 20), 3, FX[f.fx]);
        hurt(S.cpu, 18 * f.dmg * acc, { heavy: true, noGuard: true, label: f.super });
        if (f.fx === 'ice') chill(4);
        if (S.phase === 'fight') setTarget('word');
      });
    } else {
      /* 시간이 다 돼도 친 만큼(30% 넘게)은 마무리 일격이 들어간다 */
      const total = Math.max(1, S.target.replace(/ /g, '').length);
      const ratio = clamp((S.superHits || 0) / total, 0, 1);
      if (ratio >= 0.3) {
        setAnim(S.p1, [{ f: F.UB, t: 0.5 }]);
        Sound.sfx.special();
        Play.after(0.3, () => {
          if (!S || S.phase !== 'fight') return;
          G.flash('#ffffff', 0.6, 3);
          G.shake(6, 0.35);
          G.hitstop(6);
          Sound.sfx.boom();
          hurt(S.cpu, 18 * f.dmg * ratio * 0.7, { heavy: true, noGuard: true, label: `${f.super} ${Math.round(ratio * 100)}%` });
          if (S.phase === 'fight') setTarget('word');
        });
      } else {
        G.P.num(200, 80, '초필살기 시간 끝!', { big: true, size: 12, color: 'white', vy: -10, g: 0, life: 1, pop: true });
        setAnim(S.cpu, [{ f: F.IDLE[0], t: 0.1 }]);
        setTarget('word');
      }
    }
    S.cpuNext = S.cpuClock + 2.5;
  }

  /* 서리의 얼음: 얼린 상대는 잠깐 느려진다 (상대 시계가 반 빠르기로) */
  function chill(sec) {
    if (S.phase !== 'fight') return;
    S.chill = Math.max(S.chill || 0, sec);
    G.P.num(S.cpu.x - 4, FLOOR - 136, '얼음!', { big: true, size: 12, color: 'blue', vy: -16, g: 0, life: 0.9, pop: true });
    G.P.burst(S.cpu.x - 10, FLOOR - 60, { n: 14, cols: ['#ffffff', '#c8f4ff', '#6ae0ff'], max: 110 });
  }

  /* ---------- 공격 ---------- */
  function p1Attack(kind, dmg, keys) {
    const p = S.p1, f = def(p);
    const countered = S.cpuAtk && S.cpuAtk.st === 'windup';
    if (kind === 'word') {
      const seq = keys >= 7 ? [{ f: F.WALK, t: 0.06 }, { f: F.KA, t: 0.06 }, { f: F.KB, t: 0.16 }] : [{ f: F.WALK, t: 0.06 }, { f: F.PA, t: 0.04 }, { f: F.PB, t: 0.14 }];
      setAnim(p, seq);
      p.lunge = 0.24;
      Sound.sfx.swing();
      Play.after(0.11, () => { if (S && S.phase === 'fight') hurt(S.cpu, dmg * (countered ? 1.5 : 1), { counter: countered }); });
    } else {
      setAnim(p, [{ f: F.SA, t: 0.22 }, { f: F.SB, t: 0.42 }]);
      Sound.sfx.special();
      S.banner = { t: 1.0, txt: f.special, sub: '' };
      const fx = f.fx;
      Play.after(0.22, () => {
        if (!S || S.phase !== 'fight') return;
        G.P.add({
          type: 'fn', x: p.x + 40, y: FLOOR - 62, vx: 360, vy: 0, life: 0.9, fn: (c, q, k) => {
            if (q.x >= S.cpu.x - 30 && !q.done) {
              q.done = true; q.life = q.t + 0.01;
              G.P.spark(S.cpu.x - 26, FLOOR - 64, 3, FX[fx]);
              G.hitstop(6);
              hurt(S.cpu, dmg * (countered ? 1.3 : 1), { heavy: true, noGuard: true, counter: countered });
              if (fx === 'ice') chill(3);
              return;
            }
            drawProj(c, q.x, q.y, fx, k);
          },
        });
      });
    }
  }

  function hurt(p, dmg, o = {}) {
    if (S.phase !== 'fight') return;
    const isCpu = p.side === 1;
    if (isCpu && !o.noGuard && !o.counter && S.cpuAtk == null && Math.random() < S.lv.guard) {
      Sound.sfx.guard();
      setAnim(p, [{ f: F.PA, t: 0.25 }]);
      G.P.burst(p.x - 22, FLOOR - 60, { n: 8, cols: ['#ffffff', '#c8e8ff', '#6ab0ff'], max: 120 });
      G.P.num(p.x - 10, FLOOR - 110, 'GUARD', { size: 12, color: '#c8e8ff', vy: -30, g: 0, life: 0.6 });
      dmg *= 0.3;
      p.hp = Math.max(0, p.hp - dmg);
      S.dmgDone += dmg;
      if (p.hp <= 0) ko(p);
      return;
    }
    p.hp = Math.max(0, p.hp - dmg);
    p.flash = 0.1;
    p.push = o.heavy ? 22 : 9;
    if (isCpu) {
      S.dmgDone += dmg;
      S.hits = o.keepHits ? S.hits : S.hits + 1;
      S.hitT = 1.2;
      S.cpu.pow = Math.min(100, S.cpu.pow + 6);
      if (o.counter) {
        S.counters++;
        S.cpuAtk = null;
        S.cpuNext = S.cpuClock + rand(...S.lv.interval);
        G.P.num(p.x - 4, FLOOR - 128, 'COUNTER!', { big: true, size: 12, color: 'blue', vy: -20, g: 0, life: 0.9, pop: true });
        G.flash('#ffffff', 0.35, 6);
      }
    } else {
      S.hitsTaken++;
      S.p1.pow = Math.min(100, S.p1.pow + 8);
      S.hits = 0;
    }
    setAnim(p, o.heavy ? [{ f: F.HEAVY, t: 0.5 }] : [{ f: F.HIT, t: 0.3 }]);
    const fxCols = isCpu ? FX[def(S.p1).fx] : FX[def(S.cpu).fx];
    G.P.spark(p.x + (isCpu ? -22 : 22), FLOOR - 62 + rand(-14, 10), o.heavy ? 3 : 1, fxCols);
    G.shake(o.heavy ? 6 : 3, o.heavy ? 0.3 : 0.12);
    G.hitstop(o.heavy ? 7 : 3);
    Sound.sfx.hit(o.heavy ? 2.5 : 1);
    G.P.num(p.x + rand(-6, 6), FLOOR - 120, Math.round(dmg * 10), { size: 12, color: isCpu ? '#fff7a8' : '#ff8a8a', vy: -40, g: 60, life: 0.7 });
    if (o.label) S.banner = { t: 1.4, txt: o.label, sub: '' };
    if (p.hp <= 0) ko(p);
  }

  /* CPU */
  function cpuThink() {
    if (S.freeze || S.phase !== 'fight') return;
    const lv = S.lv;
    if (!S.cpuAtk && S.cpuClock >= S.cpuNext) {
      const special = S.cpu.pow >= 100;
      S.cpuAtk = { st: 'windup', t: 0, dur: special ? lv.windup + 0.7 : lv.windup, special };
      if (special) S.cpu.pow = 0;
      setAnim(S.cpu, [{ f: special ? F.SA : F.PA, t: 99 }]);
      Sound.sfx.charge();
    }
  }
  function cpuStrike() {
    const a = S.cpuAtk;
    S.cpuAtk = { st: 'strike', t: 0 };
    const c = S.cpu, f = def(c);
    if (a.special) {
      setAnim(c, [{ f: F.SB, t: 0.5 }]);
      Sound.sfx.special();
      S.banner = { t: 1.0, txt: f.special, sub: f.name, cpu: true };
      G.P.add({
        type: 'fn', x: c.x - 40, y: FLOOR - 62, vx: -360, vy: 0, life: 0.9, fn: (cx, q, k) => {
          if (q.x <= S.p1.x + 30 && !q.done) { q.done = true; q.life = q.t + 0.01; hurt(S.p1, S.lv.dmg * 2.1, { heavy: true }); return; }
          cx.save(); cx.translate(q.x * 2, 0); cx.scale(-1, 1); drawProj(cx, q.x, q.y, f.fx, k); cx.restore();
        },
      });
    } else {
      setAnim(c, [{ f: F.WALK, t: 0.06 }, { f: Math.random() < 0.5 ? F.PB : F.KB, t: 0.18 }]);
      c.lunge = 0.24;
      Sound.sfx.swing();
      Play.after(0.11, () => { if (S && S.phase === 'fight' && !S.freeze) hurt(S.p1, S.lv.dmg * rand(0.85, 1.15)); });
    }
    S.cpuNext = S.cpuClock + rand(...S.lv.interval);
  }

  function drawProj(c, x, y, kind, k) {
    const fx = FX[kind];
    x = Math.round(x); y = Math.round(y);
    if (kind === 'wind') {
      for (let i = 0; i < 3; i++) { const r = 16 - i * 3; for (let a = -1.2; a <= 1.2; a += 0.07) G.px(c, x - i * 6 + Math.cos(a) * r, y + Math.sin(a) * r * 1.5, fx[i], 2); }
      for (let i = 1; i < 6; i++) G.px(c, x - 14 - i * 6, y + Math.sin(k * 30 + i) * 6, fx[1], 1);
    } else if (kind === 'ice') {
      for (let j = 0; j < 3; j++) {
        const ox = x - j * 12, oy = y + (j - 1) * 9;
        for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + k * 9 + j; G.line(c, ox, oy, ox + Math.cos(a) * (7 - j), oy + Math.sin(a) * (7 - j), i % 2 ? fx[1] : fx[0]); }
        G.px(c, ox, oy, '#ffffff', 2);
      }
    } else if (kind === 'rock') {
      for (let i = 0; i < 5; i++) {
        const rx = x - i * 8, h = 16 - i * 3;
        c.fillStyle = fx[3]; c.fillRect(rx - 3, FLOOR - h, 7, h);
        c.fillStyle = fx[1]; c.fillRect(rx - 3, FLOOR - h, 7, 2);
        c.fillStyle = fx[0]; c.fillRect(rx - 2, FLOOR - h, 2, 1);
      }
      G.ellipse(c, x, FLOOR - 1, 16, 3, fx[2]);
    } else {
      let px0 = x - 30, py0 = y;
      for (let i = 1; i <= 7; i++) { const nx = x - 30 + i * 5, ny = y + (i % 2 ? -7 : 7) * (1 - i / 8); G.line(c, px0, py0, nx, ny, i % 2 ? fx[0] : fx[2], 2); px0 = nx; py0 = ny; }
      G.disc(c, x + 5, y, 5, fx[1]); G.disc(c, x + 5, y, 2, '#ffffff');
    }
  }

  /* ---------- 판 흐름 ---------- */
  function newRound() {
    S.round++;
    S.p1.hp = S.cpu.hp = 100; S.p1.shownHp = S.cpu.shownHp = 100;
    S.p1.x = HOME[0]; S.cpu.x = HOME[1];
    S.p1.anim = S.cpu.anim = null;
    S.time = ROUND_T;
    S.cpuAtk = null;
    S.cpuClock = 0;
    S.cpuNext = 2.5 + rand(0, 1.5);
    S.chill = 0;
    S.timeover = false;
    S.chain = 0;
    S.kind = 'word';
    S.freeze = false;
    S.cut = null; S.banner = null;
    S.phase = 'round';
    S.phaseT = 0;
    S.hitsTaken = 0;
    S.roundDmgTaken = 0;
    Typer.lock(true);
    setTarget('word');
    Typer.lock(true);
    Sound.announce(S.round >= 3 ? 'Final round' : `Round ${S.round}`);
  }
  function ko(p) {
    if (S.phase !== 'fight') return;
    S.phase = 'ko';
    S.phaseT = 0;
    S.loser = p;
    Typer.lock(true);
    if (S.kind === 'super') { S.kind = 'word'; S.freeze = false; }
    S.cut = null; S.banner = null;
    G.slowmo(0.25, 1.4);
    G.flash('#ffffff', 0.9, 2);
    G.shake(8, 0.8);
    Sound.sfx.ko();
    Sound.announce('K.O.', { rate: 0.8 });
    setAnim(p, [{ f: F.HEAVY, t: 0.5 }, { f: F.DOWN, t: 99 }]);
    p.push = 40;
    S.cpuAtk = null;
  }
  function timeUp() {
    S.phase = 'ko';
    S.phaseT = 0;
    Typer.lock(true);
    S.cut = null; S.banner = null;
    S.loser = S.p1.hp > S.cpu.hp ? S.cpu : S.cpu.hp > S.p1.hp ? S.p1 : null;
    S.timeover = true;
    Sound.announce('Time over');
    if (S.loser) setAnim(S.loser, [{ f: F.HIT, t: 99 }]);
  }
  function roundEnd() {
    S.phase = 'roundEnd';
    S.phaseT = 0;
    const w = S.loser ? foe(S.loser) : null;
    if (w) {
      w.wins++;
      setAnim(w, [{ f: F.WIN, t: 99 }]);
      if (w === S.p1) { S.perfect = S.p1.hp >= 99.5; Sound.announce(S.perfect ? 'Perfect!' : 'You win'); if (S.perfect) Sound.sfx.fanfare(); else Sound.sfx.cheer(1, 0.14); }
      else { Sound.announce('You lose'); }
    }
  }
  function afterRound() {
    if (S.p1.wins >= 2 || S.cpu.wins >= 2 || S.round >= 5) { matchEnd(); return; }
    newRound();
  }
  function matchEnd() {
    S.phase = 'match';
    S.phaseT = 0;
    Typer.stop();
    Sound.music.stop();
    const win = S.p1.wins > S.cpu.wins;
    if (win) { Sound.music.play(SONGS.victory, 0); } else Sound.sfx.lose();
    S.matchWin = win;
  }
  function results() {
    const st = S.stats;
    const win = S.matchWin;
    const score100 = (win ? 50 : 20) + st.acc * 0.35 + Math.min(15, S.counters * 3);
    Play.end({
      head: win ? 'YOU WIN!' : 'YOU LOSE',
      sub: `${def(S.p1).name} vs ${def(S.cpu).name} · ${S.lv.name} · ${S.p1.wins} : ${S.cpu.wins}`,
      grade: gradeOf(score100),
      kpm: st.kpm, acc: st.acc, keys: st.keys, score: Math.round(S.dmgDone * 10) + (win ? 5000 : 0),
      extra: [['결과', `${S.p1.wins}:${S.cpu.wins}`, win ? '승' : '패'], ['카운터', S.counters, '번'], ['필살기', S.specialsN, '번'], ['초필살기', S.superN, '번']],
    });
  }

  /* ---------- 패널 ---------- */
  function renderPanel() {
    const p = $('#type-panel');
    if (!S) return;
    if (S.phase === 'select' || S.phase === 'vs') {
      p.innerHTML = `<div class="tp-guide"><b>타자 격투</b> — <kbd>←</kbd><kbd>→</kbd> 캐릭터 · <kbd>↑</kbd><kbd>↓</kbd> 상대 실력 · <kbd>Enter</kbd> 결정 · <kbd>Esc</kbd> 나가기<br>
        낱말을 치고 <kbd>Space</kbd> = 공격 · 깨끗한 낱말을 이어 치면 <b class="y">짧은글 필살기</b> · POW가 차면 <kbd>↑</kbd>나 <kbd>Tab</kbd>으로 <b class="y">긴글 초필살기</b></div>`;
      return;
    }
    p.onclick = () => Typer.focus();
    const f = def(S.p1);
    const kind = S.kind;
    const chainDots = Array.from({ length: f.chain }, (_, i) => `<i class="${i < S.chain ? 'on' : ''}"></i>`).join('');
    const powFull = S.p1.pow >= 100;
    if (kind !== 'word') {
      const right = kind === 'super'
        ? `남은 시간 <b id="ft-time">${Math.max(0, S.superMax - S.superT).toFixed(1)}</b>초`
        : powFull ? '<span class="ft-maxs">MAX! <kbd>↑</kbd> 또는 <kbd>Tab</kbd> 초필살기</span>'
          : `POW <span class="ft-pow sm"><i style="width:${S.p1.pow}%"></i></span>`;
      p.innerHTML = `<div class="ft-panel sent ${kind}">
        <div class="ft-head"><span class="ft-tag">${kind === 'special' ? '필살기 · ' + esc(f.special) : '초필살기 · ' + esc(f.super)}</span><span class="ft-headr">${right}</span></div>
        <div class="ft-line ${S.wrongT > 0 ? 'shake' : ''}">${charsHTML(S.target, S.st)}</div>
        <div class="ft-typed">${typedHTML(S.target, S.st)}</div>
      </div>
      <div class="tp-hint">다 치면 저절로 발동 · 틀린 글자는 그냥 두고 계속 쳐도 돼요 · <kbd>Enter</kbd>로 바로 발동 · <kbd>Esc</kbd> 멈춤</div>`;
      return;
    }
    const center = `<div class="ft-word ${S.wrongT > 0 ? 'shake' : ''}">${charsHTML(S.target, S.st, true)}</div>`;
    p.innerHTML = `<div class="ft-panel">
      <div class="ft-side"><div class="ft-l">필살기까지</div><div class="ft-chain">${kind === 'word' ? chainDots : kind === 'special' ? '<b>지금!</b>' : '<b>초필살!</b>'}</div>
        <div class="ft-l">POW</div><div class="ft-pow ${powFull ? 'max' : ''}"><i style="width:${S.p1.pow}%"></i></div></div>
      ${center}
      <div class="ft-side right">${powFull ? '<div class="ft-max">MAX!<br><kbd>↑</kbd> 또는 <kbd>Tab</kbd></div>' : '<div class="ft-l">상대가 <b class="r">!</b> 할 때<br>낱말을 끝내면 카운터</div>'}</div>
    </div>
    <div class="tp-hint">낱말 + <kbd>Space</kbd> 공격 · 필살기·초필살기는 다 치면 자동 발동 (틀려도 <kbd>Enter</kbd>로 발동) · <kbd>Esc</kbd> 멈춤</div>`;
  }

  /* ---------- 그리기 ---------- */
  function face(c, id, x, y, flip, sil) {
    drawFace(c, id, x, y, 52, flip);
    if (sil) { c.fillStyle = sil; c.fillRect(x, y, 52, 52); }
  }
  const stripeCache = {};
  function stripes(c, t, col1, col2) {
    const key = col1 + col2;
    let pat = stripeCache[key];
    if (!pat) {
      const tile = document.createElement('canvas');
      tile.width = 16; tile.height = 16;
      const x = tile.getContext('2d');
      x.fillStyle = col1; x.fillRect(0, 0, 16, 16);
      x.fillStyle = col2;
      for (let y = 0; y < 16; y += 2) for (const x0 of [-16, 0]) x.fillRect(x0 + y, y, 6, 2);
      pat = stripeCache[key] = c.createPattern(tile, 'repeat');
    }
    const off = Math.round((t * 30) % 16);
    c.save();
    c.translate(off, 0);
    c.fillStyle = pat;
    c.fillRect(-16, 0, G.W + 32, G.H);
    c.restore();
  }
  function drawSelect(c) {
    stripes(c, S.t, '#14060c', '#200a14');
    const idx = FIGHTER_IDS.indexOf(S.pick);
    const f = FIGHTERS[S.pick];
    /* 내 초상화 (왼쪽 큰 그림) */
    const slide = Math.round(Math.max(0, 1 - S.pickT * 6) * -40);
    drawPortrait(c, f.portrait, slide, 0, 112, 224);
    c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(0, 196, 112, 28);
    G.text(c, f.name, 6 + slide, 204, { valign: 'm', color: f.color, bold: true });
    G.text(c, f.en, 6 + slide, 216, { valign: 'm', color: '#fff', font: 'Galmuri9', size: 10 });
    /* 상대 (오른쪽) */
    if (S.cpuPick) {
      drawPortrait(c, FIGHTERS[S.cpuPick].portrait, 288, 0, 112, 224, { flip: true });
    } else {
      c.save(); c.globalAlpha = 0.9;
      drawPortrait(c, FIGHTERS[FIGHTER_IDS[Math.floor(S.t * 8) % 4]].portrait, 288, 0, 112, 224, { flip: true });
      c.restore();
      c.fillStyle = 'rgba(20,6,12,.82)'; c.fillRect(288, 0, 112, 224);
      G.big(c, '?', 344, 100, { size: 36, color: 'red' });
      G.text(c, 'CPU', 344, 130, { align: 'c', valign: 'm', color: '#ff8a8a' });
    }
    G.big(c, 'SELECT YOUR FIGHTER', 200, 12, { size: 12, color: 'gold' });
    /* 얼굴 칸 2×2 */
    const gx = 146, gy = 24;
    FIGHTER_IDS.forEach((id, i) => {
      const x = gx + (i % 2) * 56, y = gy + Math.floor(i / 2) * 56;
      const on = id === S.pick;
      c.fillStyle = on ? (Math.floor(S.t * 6) % 2 ? '#ff2e63' : '#ffe14a') : '#3a1a28';
      c.fillRect(x - 2, y - 2, 56, 56);
      face(c, id, x, y, false, on ? null : 'rgba(10,0,8,.45)');
      if (on) G.text(c, '1P', x + 2, y + 2, { color: '#ff2e63', font: 'Galmuri9', size: 10, outline: '#000' });
      S.hit.push({ x: x - 2, y: y - 2, w: 56, h: 56, f: () => { if (S.pick === id) confirm(); else { S.pick = id; S.pickT = 0; Sound.sfx.move(); } } });
    });
    /* 정보 */
    const iy = 138;
    G.text(c, `${f.style}`, 200, iy, { align: 'c', valign: 'm', color: f.color });
    const st = Object.entries(f.stats);
    st.forEach(([k, v], i) => {
      const y = iy + 12 + i * 10;
      G.text(c, k, 150, y, { valign: 'm', color: '#e8d8e0', font: 'Galmuri9', size: 10 });
      for (let j = 0; j < 5; j++) { c.fillStyle = j < v ? f.color : '#3a1a28'; c.fillRect(176 + j * 15, y - 3, 13, 6); }
    });
    G.text(c, `필살 ${f.special}`, 200, iy + 46, { align: 'c', valign: 'm', color: '#fff', font: 'Galmuri9', size: 10 });
    G.text(c, `낱말 ${f.chain}개마다 필살기`, 200, iy + 57, { align: 'c', valign: 'm', color: '#ffd0a0', font: 'Galmuri9', size: 10 });
    /* 상대 실력 */
    CPU_LV.forEach((lv, i) => {
      const x = 134 + i * 45, y = 206, on = i === S.lvI;
      c.fillStyle = on ? '#ff2e63' : '#3a1a28'; c.fillRect(x, y, 42, 14);
      G.text(c, lv.name, x + 21, y + 7, { align: 'c', valign: 'm', color: on ? '#fff' : '#c8a8b8', font: 'Galmuri9', size: 10 });
      S.hit.push({ x, y, w: 42, h: 14, f: () => { S.lvI = i; Sound.sfx.move(); } });
    });
  }
  function confirm() {
    if (S.phase !== 'select') return;
    Sound.sfx.select();
    Sound.announce(FIGHTERS[S.pick].en);
    const others = FIGHTER_IDS.filter((x) => x !== S.pick);
    S.cpuPick = pick(others);
    S.stageId = FIGHTERS[S.cpuPick].stage;
    S.phase = 'vs';
    S.phaseT = 0;
    Settings.set('fightLv', S.lvI);
    if (S.opts) S.opts.last = { pick: S.pick, lvI: S.lvI };
    renderPanel();
  }
  function drawVs(c) {
    const k = S.phaseT;
    stripes(c, S.t * 3, '#0a0408', '#1a0610');
    const a = ease.outCubic(clamp(k / 0.45, 0, 1));
    const f1 = FIGHTERS[S.pick], f2 = FIGHTERS[S.cpuPick];
    drawPortrait(c, f1.portrait, Math.round(-112 + a * 150), 0, 112, 224);
    drawPortrait(c, f2.portrait, Math.round(400 - a * 150), 0, 112, 224, { flip: true });
    c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(0, 186, G.W, 30);
    G.text(c, f1.name, 92, 200, { align: 'c', valign: 'm', color: f1.color, bold: true });
    G.text(c, f2.name, 308, 200, { align: 'c', valign: 'm', color: f2.color, bold: true });
    if (k > 0.45) G.big(c, 'VS', 200, 104, { size: 36, color: 'red', scale: 1 + Math.max(0, 0.7 - k) * 2 });
    G.text(c, STAGES[S.stageId].name, 200, 212, { align: 'c', valign: 'm', color: '#ffd0a0', font: 'Galmuri9', size: 10 });
  }
  function drawStage(c) {
    const st = STAGES[S.stageId];
    const im = G.img[st.img];
    const mid = (S.p1.x + S.cpu.x) / 2;
    const cam = clamp(Math.round(mid - 200), -24, 24);
    if (im) c.drawImage(im, -24 - cam, 0);
    if (S.cut && S.cut.t > 0) { c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(0, 0, G.W, G.H); }
  }
  function drawFighters(c) {
    const ps = [S.p1, S.cpu];
    for (const p of ps) G.ellipse(c, p.x + p.dx, FLOOR, 22, 4, 'rgba(0,0,0,.45)');
    const order = S.cpuAtk && S.cpuAtk.st === 'strike' ? [S.p1, S.cpu] : [S.cpu, S.p1];
    for (const p of order) {
      const sh = G.sheets[p.id];
      const f = p.anim ? p.f : F.IDLE[Math.floor(S.t * 5 + p.side * 2) % 4];
      const flip = p.side === 1;
      const x = p.x + p.dx;
      if (S.kind === 'super' && p === S.p1 && !S.cut) {
        for (let i = 1; i <= 2; i++) G.frame(c, sh, f, x - i * 6, FLOOR, { flip, sil: def(p).color, alpha: 0.3 / i });
      }
      G.frame(c, sh, f, x, FLOOR, { flip });
      if (p === S.cpu && S.chill > 0) G.frame(c, sh, f, x, FLOOR, { flip, sil: '#a8ecff', alpha: 0.32 + 0.08 * Math.sin(S.t * 10) });
      if (p.flash > 0) G.frame(c, sh, f, x, FLOOR, { flip, sil: '#ffffff', alpha: 0.6 });
    }
    if (S.cpuAtk && S.cpuAtk.st === 'windup') {
      const k = S.cpuAtk.t / S.cpuAtk.dur;
      if (Math.floor(S.t * (8 + k * 12)) % 2) G.big(c, '!', S.cpu.x - 4, FLOOR - 128, { size: 24, color: S.cpuAtk.special ? 'purple' : 'red' });
      G.bar(c, S.cpu.x - 24, FLOOR + 6, 48, 3, k, ['#ffd0c0', '#ff4a4a', '#8a0a1e'], { bg: '#200a10' });
    }
  }
  function drawHud(c) {
    const p1 = S.p1, p2 = S.cpu;
    p1.shownHp = lerp(p1.shownHp, p1.hp, 0.06);
    p2.shownHp = lerp(p2.shownHp, p2.hp, 0.06);
    const bw = 150, by = 14;
    const hpCols = (v) => (v > 30 ? ['#fff7c2', '#ffd23f', '#d08a00'] : ['#ffd0c0', '#ff4a3c', '#a0101e']);
    G.bar(c, 20, by, bw, 9, p1.shownHp / 100, ['#ffffff', '#ff8a6a', '#c03020'], { bg: '#30080c' });
    G.bar(c, 20, by, bw, 9, p1.hp / 100, hpCols(p1.hp), { bg: 'rgba(0,0,0,0)', frame: 'rgba(0,0,0,0)' });
    G.bar(c, G.W - 20 - bw, by, bw, 9, p2.shownHp / 100, ['#ffffff', '#ff8a6a', '#c03020'], { bg: '#30080c', rtl: true });
    G.bar(c, G.W - 20 - bw, by, bw, 9, p2.hp / 100, hpCols(p2.hp), { bg: 'rgba(0,0,0,0)', frame: 'rgba(0,0,0,0)', rtl: true });
    G.text(c, def(p1).en, 20, 31, { valign: 'm', color: '#fff', font: 'Galmuri9', size: 10 });
    G.text(c, def(p2).en, G.W - 20, 31, { align: 'r', valign: 'm', color: '#fff', font: 'Galmuri9', size: 10 });
    for (let i = 0; i < 2; i++) {
      G.disc(c, 166 - i * 9, 31, 3, i < p1.wins ? '#ffe14a' : '#3a2030');
      G.disc(c, G.W - 166 + i * 9, 31, 3, i < p2.wins ? '#ffe14a' : '#3a2030');
    }
    c.fillStyle = '#05040f'; c.fillRect(184, 6, 32, 24);
    c.fillStyle = '#2a1018'; c.fillRect(185, 7, 30, 22);
    G.text(c, Math.ceil(S.time), 200, 18, { align: 'c', valign: 'm', color: S.time <= 10 ? '#ff6a5a' : '#fff7c2', bold: true, size: 12 });
    /* POW */
    const pw = 90;
    const full1 = p1.pow >= 100;
    G.bar(c, 20, G.H - 12, pw, 5, p1.pow / 100, full1 ? ['#ffffff', Math.floor(S.t * 8) % 2 ? '#ffe14a' : '#ff8a1f', '#c05000'] : ['#d0f0ff', '#3ab0ff', '#1a50c0'], { bg: '#0a1020' });
    G.text(c, full1 ? 'MAXIMUM ↑' : 'POW', 20, G.H - 20, { valign: 'm', color: full1 ? '#ffe14a' : '#a0c8ff', font: 'Galmuri9', size: 10 });
    S.hit.push({ x: 16, y: G.H - 28, w: pw + 8, h: 26, f: () => trySuper() });
    G.bar(c, G.W - 20 - pw, G.H - 12, pw, 5, p2.pow / 100, ['#ffd0c0', '#ff6a3a', '#a02010'], { bg: '#200a08', rtl: true });
    if (S.hitT > 0 && S.hits >= 2) {
      G.big(c, `${S.hits} HIT`, 22, 92, { size: 12, color: 'gold', align: 'l' });
      G.text(c, 'COMBO', 24, 104, { color: '#ffd0a0', font: 'Galmuri9', size: 10 });
    }
    if (S.banner && S.banner.t > 0) {
      const a = Math.min(1, S.banner.t * 3);
      const y = 52;
      c.save(); c.globalAlpha = a * 0.8;
      c.fillStyle = S.banner.cpu ? '#400810' : '#081840';
      c.fillRect(0, y - 11, G.W, 22);
      c.restore();
      G.big(c, S.banner.txt, 200, y, { size: 12, color: S.banner.cpu ? 'red' : 'gold', alpha: a });
      if (S.banner.sub) G.text(c, S.banner.sub, 200, y + 16, { align: 'c', valign: 'm', color: '#fff', alpha: a, font: 'Galmuri9', size: 10 });
    }
    if (S.kind === 'super' && !S.cut) {
      const k = clamp(1 - S.superT / S.superMax, 0, 1);
      G.bar(c, 120, 40, 160, 4, k, ['#fff', '#ffe14a', '#ff8a1f'], { bg: '#201008' });
    }
  }
  function drawCut(c) {
    const k = 1 - S.cut.t / 1.1;
    const f = def(S.cut.who);
    const y = 64, h = 84;
    c.fillStyle = f.color;
    c.fillRect(0, y - 3, G.W, h + 6);
    c.fillStyle = '#05040f';
    c.fillRect(0, y, G.W, h);
    for (let i = 0; i < 26; i++) { const lx = ((i * 53 + k * 900) % 460) - 30; c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(Math.round(lx), y + ((i * 17) % h), 30, 1); }
    const px = Math.round(-60 + ease.outCubic(Math.min(1, k * 3)) * 100);
    c.save(); c.beginPath(); c.rect(0, y, G.W, h); c.clip();
    drawPortrait(c, f.portrait, px, y - 20, 112, 224);
    c.restore();
    G.big(c, f.super, 260, y + 34, { size: 24, color: 'gold', scale: 1 + Math.max(0, 0.3 - k) * 2 });
    G.text(c, '초필살기 · 긴 글을 끝까지 쳐라!', 260, y + 62, { align: 'c', valign: 'm', color: '#fff' });
  }

  /* 로비 카드 미리보기: 두 선수가 번갈아 치고받는다 */
  let pv = null;
  function preview(c, t, w, h) {
    if (!pv) pv = { k: -1 };
    const im = G.img.st_rooftop;
    const fl = Math.max(h - 14, 126);
    const oy = fl - 210;
    if (im) c.drawImage(im, Math.round((w - 448) / 2), oy);
    const a = G.sheets.hanbit, b = G.sheets.musoe;
    const cyc = t % 2.4;
    const ax = Math.round(w / 2 - 38), bx = Math.round(w / 2 + 38);
    let fa = F.IDLE[Math.floor(t * 5) % 4], fb = F.IDLE[Math.floor(t * 5 + 2) % 4], la = 0, lb = 0;
    if (cyc < 0.3) { fa = cyc < 0.1 ? F.WALK : F.KB; la = 10; fb = cyc > 0.12 ? F.HIT : fb; }
    else if (cyc > 1.2 && cyc < 1.5) { fb = cyc < 1.3 ? F.WALK : F.PB; lb = -10; fa = cyc > 1.32 ? F.HIT : fa; }
    G.ellipse(c, ax, fl, 18, 3, 'rgba(0,0,0,.45)'); G.ellipse(c, bx, fl, 18, 3, 'rgba(0,0,0,.45)');
    G.frame(c, b, fb, bx + lb, fl, { flip: true });
    G.frame(c, a, fa, ax + la, fl);
    const k = Math.floor(t / 1.2);
    if (k !== pv.k) pv.k = k;
    if ((cyc > 0.12 && cyc < 0.24) || (cyc > 1.32 && cyc < 1.44)) {
      const hx = cyc < 1 ? bx - 20 : ax + 20, hy = fl - 60;
      const r = 6 + Math.round((cyc % 1.2) * 20);
      for (let i = 0; i < 8; i++) { const an = (i / 8) * Math.PI * 2; G.line(c, hx, hy, hx + Math.cos(an) * r, hy + Math.sin(an) * r, i % 2 ? '#ffe14a' : '#ffffff'); }
    }
    G.bar(c, 6, 6, Math.floor(w / 2) - 12, 4, 0.7, ['#fff7c2', '#ffd23f', '#d08a00'], { bg: '#30080c' });
    G.bar(c, Math.ceil(w / 2) + 6, 6, Math.floor(w / 2) - 12, 4, 0.45, ['#fff7c2', '#ffd23f', '#d08a00'], { bg: '#30080c', rtl: true });
  }

  return {
    id: 'fight',
    preview,
    autoPause: true,
    init(o) {
      S = { phase: 'select', t: 0, phaseT: 0, pick: 'hanbit', pickT: 1, lvI: clamp(Settings.get('fightLv') ?? 1, 0, 2), hit: [], cpuPick: null, st: null, wrongT: 0, banner: null, hits: 0, hitT: 0 };
      S.opts = o;
      if (o.retry && o.last) { Object.assign(S, o.last); Play.after(0, () => { if (S && S.phase === 'select') confirm(); }); }
      Sound.music.play(SONGS.lobby, 0);
      renderPanel();
      G.cv.onclick = (e) => {
        if (!S) return;
        const [x, y] = Play.canvasPoint(e);
        const h = S.hit.find((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
        if (h) h.f(); else if (S.phase === 'fight') Typer.focus();
      };
    },
    onKey(e) {
      if (S.phase === 'select') {
        const i = FIGHTER_IDS.indexOf(S.pick);
        if (e.key === 'ArrowLeft') { S.pick = FIGHTER_IDS[(i + 3) % 4]; S.pickT = 0; Sound.sfx.move(); return true; }
        if (e.key === 'ArrowRight') { S.pick = FIGHTER_IDS[(i + 1) % 4]; S.pickT = 0; Sound.sfx.move(); return true; }
        if (e.key === 'ArrowUp') { S.lvI = (S.lvI + 2) % 3; Sound.sfx.move(); return true; }
        if (e.key === 'ArrowDown') { S.lvI = (S.lvI + 1) % 3; Sound.sfx.move(); return true; }
        if (e.key === 'Enter' || e.key === ' ') { confirm(); return true; }
        return false;
      }
      if (S.phase === 'fight' && (e.key === 'ArrowUp' || e.key === 'Tab')) { trySuper(); return true; }
      return false;
    },
    /* 라운드를 시작하거나 싸우는 동안만 멈출 수 있다 */
    canPause() { return S.phase === 'round' || S.phase === 'fight'; },
    isMenu() { return S.phase === 'select'; },
    update(dt) {
      S.t += dt;
      S.pickT += dt;
      if (S.wrongT > 0) { S.wrongT -= dt; if (S.wrongT <= 0) renderPanel(); }
      if (S.banner && S.banner.t > 0) S.banner.t -= dt;
      if (S.hitT > 0) { S.hitT -= dt; if (S.hitT <= 0) S.hits = 0; }
      if (S.phase === 'select') return;
      S.phaseT += dt;
      if (S.phase === 'vs') {
        if (S.phaseT > 0.5 && !S.vsBoom) { S.vsBoom = true; Sound.sfx.boom(); G.shake(5, 0.3); G.flash('#ffffff', 0.6, 4); }
        if (S.phaseT > 2.6) start();
        return;
      }
      for (const p of [S.p1, S.cpu]) {
        stepAnim(p, dt);
        if (p.flash > 0) p.flash -= dt;
        if (p.lunge > 0) { p.lunge -= dt; const k = p.lunge / 0.24; p.dx = Math.round(Math.sin(k * Math.PI) * 40) * (p.side === 0 ? 1 : -1); } else p.dx = 0;
        if (p.push > 0) { const d = Math.min(p.push, dt * 160); p.x += (p.side === 0 ? -d : d); p.push -= d; }
        else if (S.phase === 'fight') p.x = lerp(p.x, HOME[p.side], 0.05);
        p.x = clamp(p.x, 40, 360);
      }
      if (S.cut) { S.cut.t -= dt; if (S.cut.t <= 0) { S.cut = null; if (S.phase === 'fight' && S.kind === 'super') startSuperTyping(); } }
      if (S.phase === 'round') {
        if (S.phaseT > 2.0) { S.phase = 'fight'; Typer.lock(false); Typer.focus(); Sound.sfx.go(); Sound.announce('Fight!'); }
        return;
      }
      if (S.phase === 'ko') {
        if (S.phaseT > 2.4) roundEnd();
        return;
      }
      if (S.phase === 'roundEnd') { if (S.phaseT > 2.4) afterRound(); return; }
      if (S.phase === 'match') { if (S.phaseT > 3 && !S.done) { S.done = true; results(); } return; }
      if (S.phase !== 'fight') return;
      if (S.kind === 'super' && !S.cut) {
        S.superT += dt;
        if (S.superT >= S.superMax) { superFinish(false); return; }
        if (Math.floor(S.superT * 10) !== S.lastSp) {
          S.lastSp = Math.floor(S.superT * 10);
          const el = $('#ft-time');
          if (el) el.textContent = Math.max(0, S.superMax - S.superT).toFixed(1);
        }
        return;
      }
      if (S.freeze) return;
      S.time -= dt;
      if (S.time <= 0) { S.time = 0; timeUp(); return; }
      /* 상대 시계: 얼어 있으면 반 빠르기 */
      const cdt = S.chill > 0 ? dt * 0.5 : dt;
      if (S.chill > 0) S.chill -= dt;
      S.cpuClock += cdt;
      S.cpu.pow = Math.min(100, S.cpu.pow + S.lv.powRate * cdt);
      cpuThink();
      if (S.cpuAtk) {
        S.cpuAtk.t += cdt;
        if (S.cpuAtk.st === 'windup' && S.cpuAtk.t >= S.cpuAtk.dur) cpuStrike();
        else if (S.cpuAtk.st === 'strike' && S.cpuAtk.t >= 0.5) S.cpuAtk = null;
      }
    },
    render(c) {
      S.hit = [];
      if (S.phase === 'select') { drawSelect(c); return; }
      if (S.phase === 'vs') { drawVs(c); return; }
      drawStage(c);
      drawFighters(c);
      G.P.draw(c);
      drawHud(c);
      if (S.cut && S.cut.t > 0) drawCut(c);
      if (S.phase === 'round') {
        if (S.phaseT < 1.3) G.big(c, S.round >= 3 ? 'FINAL ROUND' : `ROUND ${S.round}`, 200, 96, { size: 24, color: 'gold', scale: 1 + Math.max(0, 0.25 - S.phaseT) * 3 });
        else G.big(c, 'FIGHT!', 200, 96, { size: 36, color: 'red', scale: 1 + Math.max(0, 1.5 - S.phaseT) * 2 });
      }
      if (S.phase === 'ko') G.big(c, S.timeover ? 'TIME OVER' : 'K.O.', 200, 96, { size: 36, color: 'red', scale: 1 + Math.max(0, 0.3 - S.phaseT) * 3 });
      if (S.phase === 'roundEnd') {
        const w = S.loser ? foe(S.loser) : null;
        G.big(c, !w ? 'DRAW' : w === S.p1 ? (S.perfect ? 'PERFECT!' : 'YOU WIN') : 'YOU LOSE', 200, 96, { size: 24, color: !w ? 'white' : w === S.p1 ? 'gold' : 'blue' });
      }
      if (S.phase === 'match') G.big(c, S.matchWin ? 'VICTORY!' : 'GAME OVER', 200, 96, { size: 36, color: S.matchWin ? 'gold' : 'blue' });
    },
    destroy() {
      G.cv.onclick = null;
      $('#type-panel').onclick = null;
      S = null;
    },
  };

  function start() {
    S.p1 = mkF(S.pick, 0);
    S.cpu = mkF(S.cpuPick, 1);
    S.lv = CPU_LV[S.lvI];
    S.stageId = FIGHTERS[S.cpuPick].stage;
    S.words = wordsFor(S.lv.words);
    S.specialTexts = TEXTS.proverbs.filter((x) => x.length <= 22);
    S.supers = superTexts();
    S.stats = new Stats();
    S.round = 0;
    S.counters = 0; S.specialsN = 0; S.superN = 0; S.dmgDone = 0;
    Sound.music.play(SONGS[STAGES[S.stageId].song], 0);
    newRound();
    G.fit();
  }
})();

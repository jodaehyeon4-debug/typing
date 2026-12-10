/* 보스 레이드: 긴 글을 한 줄씩 치며 이번 주 우리 반 공동 보스와 싸운다 */
'use strict';
const Raid = (() => {
  const FLOOR = 204;
  const PX = 104, BX = 296;
  let S = null;

  /* 한 줄에 쓸 수 있는 폭(px)과 글씨 크기: 타자 칸 너비와 글씨 크기에 맞춰 (큰 글씨면 줄이 짧아진다) */
  function lineBox() {
    const el = $('.rd-lines');
    if (el && el.clientWidth) return { w: el.clientWidth, px: parseFloat(getComputedStyle(el).fontSize) || 24 };
    const fs = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fs')) || 2;
    const px = 12 * fs + (Settings.get('big') ? 12 : 0);
    const p = $('#type-panel');
    if (!p || !p.clientWidth) return { w: 26 * px, px };
    const cs = getComputedStyle(p);
    const inner = p.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
    return { w: inner - 110, px };
  }
  /* 줄 글씨(Galmuri11)로 실제 폭을 잰다. 띄어쓰기 칸은 화면에서 최소 0.5em이다 */
  let mctx = null;
  function textW(str, px) {
    if (!mctx) mctx = document.createElement('canvas').getContext('2d');
    mctx.font = `${px}px Galmuri11`;
    const spaces = (str.match(/ /g) || []).length;
    const spW = Math.max(mctx.measureText('\u00a0').width, px * 0.5);
    return mctx.measureText(str.replace(/ /g, '')).width + spaces * spW;
  }
  /* 글을 줄로 나누고 줄에 딸린 값을 다시 센다 */
  function layoutLines() {
    const b = lineBox();
    S.box = `${Math.round(b.w)}/${b.px}`;
    const avail = b.w * 0.96;
    S.lines = wrap(TEXTS.long[S.text].t, (line) => line.length <= 32 && textW(line, b.px) <= avail);
    S.totalChars = S.lines.reduce((a, l) => a + l.length, 0);
    S.totalKeys = S.lines.reduce((a, l) => a + Hangul.keysOf(l), 0);
    /* 띄어쓰기를 뺀 한 글자에 드는 글쇠 수 (보스 공격 막기 글자 수를 정할 때 쓴다) */
    const nonSp = S.lines.join('').replace(/ /g, '');
    S.kpg = nonSp.length ? Hangul.keysOf(nonSp) / nonSp.length : 2.5;
  }

  function wrap(t, fits) {
    const out = [];
    for (const s of splitSentences(t)) {
      let cur = '';
      for (const w of s.split(' ')) {
        if (cur && !fits(cur + ' ' + w)) { out.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w;
      }
      if (cur) out.push(cur);
    }
    return out;
  }

  /* ---------- 패널 ---------- */
  function renderPanel() {
    const p = $('#type-panel');
    if (!S) return;
    if (S.phase === 'select') {
      p.innerHTML = `<div class="rd-pick">${TEXTS.long.map((x, i) => `<button class="rd-text ${i === S.text ? 'on' : ''}" data-t="${i}">
        <span class="rd-tt">${esc(x.title)}</span><span class="rd-len">${x.t.length}자</span></button>`).join('')}</div>
        <div class="tp-hint"><kbd>↑</kbd><kbd>↓</kbd> 글 고르기 · <kbd>←</kbd><kbd>→</kbd> 캐릭터 · <kbd>Enter</kbd> 레이드 시작 · <kbd>Esc</kbd> 나가기</div>`;
      p.onclick = (e) => {
        const a = e.target.closest('[data-t]');
        if (!a) return;
        if (S.text === +a.dataset.t) start(); else { S.text = +a.dataset.t; Sound.sfx.move(); renderPanel(); }
      };
      const on = $('.rd-text.on', p);
      if (on) on.scrollIntoView({ block: 'nearest' });
      return;
    }
    p.onclick = () => Typer.focus();
    const L = S.lines;
    const i = S.li;
    const pct = Math.floor((S.doneChars / S.totalChars) * 100);
    const rows = [];
    const big = !!Settings.get('big');
    if (i > 0 && !big) rows.push(`<div class="rd-line done">${esc(L[i - 1])}</div>`);
    if (L[i] != null) {
      rows.push(`<div class="rd-line cur ${S.wrongT > 0 ? 'shake' : ''}">${charsHTML(L[i], S.st)}</div>`);
      rows.push(`<div class="rd-typed">${typedHTML(L[i], S.st)}</div>`);
    }
    for (let k = i + 1; k < Math.min(L.length, i + (big ? 2 : 3)); k++) rows.push(`<div class="rd-line next">${esc(L[k])}</div>`);
    p.innerHTML = `<div class="rd-play">
      <div class="rd-side"><div class="rd-pct">${pct}<small>%</small></div><div class="rd-l">${Math.min(i + 1, L.length)} / ${L.length}줄</div><div class="rd-l" id="rd-kpm">${liveKpm()}타</div></div>
      <div class="rd-lines">${rows.join('')}</div>
    </div>
    <div class="tp-hint">틀린 글자는 두고 계속 쳐도 돼요 · 줄 끝에서 <kbd>Space</kbd>나 <kbd>Enter</kbd> = <b>문장 강타</b> · 보스가 기를 모으면 <b>틀리지 말고 이어 쳐서</b> 막기</div>`;
  }

  function liveKpm() {
    const line = S.lines[S.li];
    const k = line && S.st ? Hangul.keysOf(line.slice(0, S.st.prog)) : 0;
    return Math.round(S.stats.live(k, Typer.elapsed())) || 0;
  }

  /* ---------- 시작 ---------- */
  async function loadBoss() {
    const cur = S;
    const r = await Store.raid();
    /* 기다리는 동안 나가거나 다시 시작했으면 옛 판에 쓰지 않는다 */
    if (!S || S !== cur) return;
    S.week = r;
    S.boss = r.boss;
  }

  function start() {
    if (!S || !S.boss || S.phase !== 'select') return;
    Sound.ensure();
    Sound.sfx.select();
    if (S.opts) S.opts.last = { fighter: S.fighter, text: S.text };
    layoutLines();
    S.rewrapped = false;
    S.doneChars = 0;
    S.li = 0;
    S.phase = 'intro';
    S.phaseT = 0;
    S.stats = new Stats();
    S.maxHp = Math.round(S.totalKeys * 15);
    S.hp = S.maxHp; S.shownHp = S.hp;
    S.php = 100; S.shownPhp = 100;
    S.dmg = 0;
    S.enrage = 0;
    /* 보스 공격 빠르기는 이 학생의 타자 빠르기에 맞춘다 (처음엔 분당 90타로 보고, 첫 줄은 지금 빠르기로, 그 뒤로는 줄마다 고친다) */
    S.paceKpm = 90;
    S.atk = { st: 'wait', t: 0, next: 12 };
    S.guard = 0;
    S.counters = 0; S.hits = 0; S.strikes = 0;
    S.anim = { f: F.IDLE[0], t: 0 };
    S.banim = { f: 0, t: 0 };
    Sound.music.play(SONGS.raid, 0);
    setLine();
    Typer.lock(true);
    renderPanel();
    G.fit();
  }

  function setLine() {
    const line = S.lines[S.li];
    if (line == null) return;
    S.lineErr = 0;
    Typer.set(line, { submit: 'auto', keys: ['Enter'], allowErrors: true }, typerHooks({
      progress(st) { S.st = st; renderPanel(); },
      char(i, ch) { hitChar(ch); },
      error() { miss(); },
      complete(res) { lineDone(res); },
      /* 줄 끝까지 치지 않고 Enter를 누르면 */
      reject() {
        if (S.phase !== 'fight') return;
        Sound.sfx.error();
        S.wrongT = 0.3;
        S.banner = { t: 1.1, txt: '줄 끝까지 친 다음 Space나 Enter!', col: 'blue' };
        renderPanel();
      },
    }));
    S.st = Typer.state;
  }

  /* ---------- 싸움 ---------- */
  const fighter = () => FIGHTERS[S.fighter];
  const bossDef = () => BOSSES[S.boss];
  const bossSheet = () => G.sheets[S.boss];
  const ATK_FRAMES = [F.PB, F.KA, F.KB, F.PA];

  function damage(n, x, y, o = {}) {
    if (S.hp <= 0) return;
    n = Math.round(n);
    S.hp = Math.max(0, S.hp - n);
    S.dmg += n;
    S.stats.score += n;
    if (o.big) G.P.num(x + rand(-6, 6), y, n, { size: 24, big: true, color: 'gold', vy: -40, g: 60, life: 0.9, pop: true });
    else G.P.num(x + rand(-22, 22), y + rand(-14, 10), n, { font: 'Galmuri9', size: 10, color: '#fff7a8', vy: -46, g: 80, life: 0.6 });
    if (!o.quiet && (!S.banim || S.banim.t <= 0 || S.banim.f === 4)) S.banim = { f: 4, t: 0.08 };
    checkPhase();
    if (S.hp <= 0) bossDown();
  }

  function hitChar(ch) {
    if (S.phase !== 'fight') return;
    S.stats.hit();
    const k = Hangul.keysOf(ch);
    if (ch === ' ') return;
    const mult = 1 + Math.min(S.stats.combo, 100) / 100;
    S.anim = { f: ATK_FRAMES[S.hits++ % 4], t: 0.13 };
    const hx = BX - 30 + rand(-8, 8), hy = FLOOR - 70 + rand(-20, 16);
    G.P.spark(hx, hy, 0, FX[fighter().fx]);
    Sound.sfx.hit(0.4);
    damage(k * 10 * mult * fighter().dmg, hx, hy - 10);
    if (S.atk.st === 'windup') {
      S.guard++;
      if (S.guard >= S.atk.need) counter();
    }
  }

  function miss() {
    Sound.sfx.error();
    S.wrongT = 0.3;
    S.lineErr++;
    S.stats.miss();
    S.guard = 0;
    if (S.hp > 0 && S.phase === 'fight') {
      const heal = 20 + S.enrage * 10;
      S.hp = Math.min(S.maxHp, S.hp + heal);
      const col = bossDef().fx[2];
      G.P.add({ type: 'fn', x: PX + 10, y: FLOOR - 60, vx: 220, vy: -60, g: 90, life: 0.8, fn: (c, p) => { G.disc(c, p.x, p.y, 2, col); G.px(c, p.x - 1, p.y - 1, '#fff'); } });
      G.P.num(BX + 10, FLOOR - 120, '+' + heal, { color: '#b8ffb0', size: 12, vy: -30, g: 0, life: 0.7 });
    }
  }

  function lineDone(res) {
    S.stats.add(res);
    S.doneChars += S.lines[S.li].length;
    if (res.time > 0) {
      const kpm = clamp(res.keys / (res.time / 60000), 30, 600);
      S.paceKpm = S.li === 0 ? kpm : S.paceKpm * 0.4 + kpm * 0.6;
    }
    if (S.phase === 'fight' && S.hp > 0) {
      const lineKeys = res.keys;
      const pure = res.errors === 0;
      const dmg = lineKeys * 6 * (pure ? 1.5 : 1) * fighter().dmg;
      special(dmg, pure);
    }
    S.li++;
    if (S.li >= S.lines.length) { if (S.hp > 0) Play.after(0.6, survived); renderPanel(); return; }
    setLine();
    renderPanel();
  }

  function special(dmg, pure) {
    const fx = FX[fighter().fx];
    S.anim = { f: F.SA, t: 0.18, then: { f: F.SB, t: 0.35 } };
    Sound.sfx.special();
    G.P.add({
      type: 'fn', x: PX + 40, y: FLOOR - 62, vx: 380, vy: 0, life: 0.5, fn: (c, p, k) => {
        if (p.x >= BX - 34 && !p.done) {
          p.done = true; p.life = p.t + 0.01;
          G.P.spark(BX - 30, FLOOR - 70, 3, fx);
          G.shake(5, 0.25); G.hitstop(5);
          Sound.sfx.hit(2);
          damage(dmg, BX - 20, FLOOR - 100, { big: true });
          S.banim = { f: 6, t: 0.4 };
          if (S.atk.st === 'windup') counter(true);
          return;
        }
        drawProj(c, p.x, p.y, fighter().fx, k);
      },
    });
    G.P.num(PX + 10, FLOOR - 140, pure ? '완벽한 문장 강타!' : '문장 강타!', { big: true, size: 12, color: pure ? 'gold' : 'white', vy: -14, g: 0, life: 1, pop: true });
  }

  function drawProj(c, x, y, kind, k) {
    const fx = FX[kind];
    x = Math.round(x); y = Math.round(y);
    if (kind === 'wind') {
      for (let i = 0; i < 3; i++) {
        const r = 14 - i * 3;
        for (let a = -1.2; a <= 1.2; a += 0.08) G.px(c, x - i * 6 + Math.cos(a) * r, y + Math.sin(a) * r * 1.4, fx[i], 2);
      }
    } else if (kind === 'ice') {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + k * 8;
        G.line(c, x, y, x + Math.cos(a) * 9, y + Math.sin(a) * 9, i % 2 ? fx[1] : fx[0]);
      }
      G.disc(c, x, y, 3, fx[0]);
      for (let i = 1; i < 5; i++) G.px(c, x - i * 7, y + Math.sin(k * 20 + i) * 4, fx[2], 2);
    } else if (kind === 'rock') {
      for (let i = 0; i < 4; i++) {
        const rx = x - i * 9, ry = FLOOR - 4 - ((i * 7) % 9);
        G.disc(c, rx, ry, 5 - i, i % 2 ? fx[2] : fx[3]);
        G.px(c, rx - 1, ry - 2, fx[0], 2);
      }
      G.ellipse(c, x, FLOOR - 1, 14, 3, fx[1]);
    } else {
      let px0 = x - 26, py0 = y;
      for (let i = 1; i <= 6; i++) {
        const nx = x - 26 + i * 5, ny = y + (i % 2 ? -6 : 6) * (1 - i / 7);
        G.line(c, px0, py0, nx, ny, i % 2 ? fx[0] : fx[2], 2);
        px0 = nx; py0 = ny;
      }
      G.disc(c, x + 4, y, 4, fx[1]);
      G.disc(c, x + 4, y, 2, '#ffffff');
    }
  }

  function checkPhase() {
    const r = S.hp / S.maxHp;
    const want = r <= 0.33 ? 2 : r <= 0.66 ? 1 : 0;
    if (want > S.enrage && S.hp > 0) {
      S.enrage = want;
      S.banim = { f: 5, t: 1.2 };
      Sound.sfx.roar();
      G.shake(6, 0.6);
      G.flash(bossDef().fx[2], 0.4, 3);
      Sound.music.intensity = Math.min(2, want);
      S.banner = { t: 1.6, txt: want === 1 ? '보스가 화났다! 공격이 빨라져요' : '보스 폭주! 조금만 더!', col: 'red' };
    }
  }

  function counter(bySpecial) {
    if (S.atk.st !== 'windup') return;
    S.atk = { st: 'stagger', t: 0, next: 0 };
    S.guard = 0;
    S.counters++;
    S.banim = { f: 6, t: 1.0 };
    Sound.sfx.guard();
    G.flash('#ffffff', 0.5, 6);
    G.hitstop(6);
    S.banner = { t: 1.2, txt: bySpecial ? '문장 강타로 공격 끊기!' : '막고 반격!', col: 'blue' };
    damage(120 + S.enrage * 60, BX - 20, FLOOR - 110, { big: true });
  }

  function bossStrike() {
    S.atk = { st: 'strike', t: 0 };
    S.banim = { f: 3, t: 0.5 };
    S.strikes++;
    Sound.sfx.boom();
    const isOtar = S.boss === 'otar';
    const col = bossDef().fx;
    G.P.add({
      type: 'fn', x: BX - 50, y: isOtar ? FLOOR - 4 : FLOOR - 74, vx: -330, vy: isOtar ? 0 : 40, life: 0.7, fn: (c, p) => {
        if (p.x <= PX + 18 && !p.done) {
          p.done = true; p.life = p.t + 0.01;
          playerHit();
          return;
        }
        if (isOtar) {
          for (let i = 0; i < 5; i++) { const rx = p.x + i * 8, h = 10 - i * 2; c.fillStyle = col[3]; c.fillRect(Math.round(rx), FLOOR - h, 5, h); c.fillStyle = col[1]; c.fillRect(Math.round(rx), FLOOR - h, 5, 1); }
          G.ellipse(c, p.x, FLOOR - 1, 12, 2, col[2]);
        } else {
          G.disc(c, p.x, p.y, 7, '#10060a'); G.disc(c, p.x - 2, p.y - 2, 3, col[2]);
          for (let i = 1; i < 6; i++) G.px(c, p.x + i * 6, p.y - i * 1.5 + Math.sin(i + p.t * 30) * 2, i % 2 ? '#10060a' : col[3], 2);
        }
      },
    });
  }

  function playerHit() {
    if (S.phase !== 'fight') return;
    if (S.atk.blocked) return;
    const d = 10 + S.enrage * 3;
    S.php = Math.max(0, S.php - d);
    S.anim = { f: F.HIT, t: 0.4 };
    S.stats.miss();
    G.shake(7, 0.35);
    G.flash('#ff2040', 0.35, 4);
    G.hitstop(4);
    Sound.sfx.hit(2.5);
    G.P.spark(PX + 6, FLOOR - 60, 2, ['#ffffff', '#ffd0c0', '#ff4a4a', '#8a0a1e']);
    G.P.num(PX, FLOOR - 120, '-' + d, { big: true, size: 12, color: 'red', vy: -30, g: 40, life: 0.9 });
    if (S.php <= 0) playerDown();
  }

  function bossDown() {
    S.phase = 'win';
    S.phaseT = 0;
    Typer.stop();
    Sound.music.stop();
    Sound.sfx.ko();
    G.slowmo(0.3, 1.2);
    G.flash('#ffffff', 0.9, 2);
    G.shake(9, 1.0);
    S.banim = { f: 7, t: 99 };
    S.anim = { f: F.WIN, t: 99 };
    for (let i = 0; i < 6; i++) Play.after(i * 0.16, () => { if (S) G.P.spark(BX - 20 + rand(-40, 40), FLOOR - 70 + rand(-50, 30), 3, bossDef().fx); });
    Play.after(0.9, () => { if (S) Sound.sfx.fanfare(); });
  }
  function playerDown() {
    S.phase = 'lose';
    S.phaseT = 0;
    Typer.stop();
    Sound.music.stop();
    Sound.sfx.lose();
    S.anim = { f: F.DOWN, t: 99 };
    S.banim = { f: 5, t: 99 };
  }
  function survived() {
    if (!S || S.phase !== 'fight') return;
    S.phase = 'timeup';
    S.phaseT = 0;
    Typer.stop();
    Sound.music.stop();
    Sound.sfx.fanfare();
    S.anim = { f: F.WIN, t: 99 };
  }

  function results() {
    const st = S.stats;
    const win = S.phase === 'win';
    const prog = S.doneChars / S.totalChars;
    const hpLeft = S.php / 100;
    const score100 = win ? 55 + st.acc * 0.35 + hpLeft * 10 : prog * 50 + st.acc * 0.3;
    Play.end({
      head: win ? 'BOSS DOWN!' : S.phase === 'lose' ? '쓰러졌다…' : '끝까지 버텼다!',
      sub: `${bossDef().name} · 「${TEXTS.long[S.text].title}」 · ${fighter().name}`,
      grade: gradeOf(score100),
      kpm: st.kpm, acc: st.acc, score: S.dmg, keys: st.keys,
      raidDmg: S.dmg,
      extra: [['보스 피해', fmt(S.dmg), ''], ['글 진행', Math.round(prog * 100), '%'], ['막고 반격', S.counters, '번'], ['최고 콤보', st.maxCombo, '']],
      ach: { win, lose: S.phase === 'lose', dmg: S.dmg, prog: Math.round(prog * 100), counters: S.counters, maxCombo: st.maxCombo, hp: Math.round(S.php), boss: S.boss || '', fighter: S.cls || S.fighter || '' },
    });
  }

  /* ---------- 그리기 ---------- */
  function drawBg(c) {
    const im = G.img[bossDef().stage];
    if (im) c.drawImage(im, -24, 0);
    if (S.enrage > 0 && S.phase === 'fight') {
      c.save();
      c.globalAlpha = (S.enrage === 2 ? 0.18 : 0.08) * (0.6 + 0.4 * Math.sin(S.t * 4));
      c.fillStyle = bossDef().fx[2];
      c.fillRect(0, 0, G.W, G.H);
      c.restore();
    }
  }
  function drawFighter(c) {
    const sh = G.sheets[S.fighter];
    let f = F.IDLE[Math.floor(S.t * 5) % 4];
    if (S.anim && S.anim.t > 0) f = S.anim.f;
    G.ellipse(c, PX, FLOOR, 24, 4, 'rgba(0,0,0,.45)');
    const dx = S.anim && S.anim.t > 0 && [F.PB, F.KB, F.SB].includes(S.anim.f) ? 6 : S.anim && S.anim.f === F.HIT && S.anim.t > 0 ? -6 : 0;
    G.frame(c, sh, f, PX + dx, FLOOR);
  }
  function drawBoss(c) {
    const sh = bossSheet();
    let f = Math.floor(S.t * 2.2) % 2;
    if (S.atk.st === 'windup') f = 2;
    if (S.atk.st === 'stagger') f = 6;
    if (S.banim && S.banim.t > 0) f = S.banim.f;
    G.ellipse(c, BX, FLOOR, 58, 6, 'rgba(0,0,0,.5)');
    const shake = S.banim && S.banim.t > 0 && S.banim.f === 4 ? Math.round(rand(-2, 2)) : 0;
    G.frame(c, sh, f, BX + shake, FLOOR);
    if (S.banim && S.banim.t > 0.04 && S.banim.f === 4) G.frame(c, sh, f, BX + shake, FLOOR, { sil: '#ffffff', alpha: 0.35 });
    /* 기 모으기 경고 */
    if (S.atk.st === 'windup') {
      const k = clamp(S.atk.t / S.atk.dur, 0, 1);
      const blink = Math.floor(S.t * (6 + k * 10)) % 2;
      if (blink) G.big(c, '!', BX - 10, FLOOR - sh.ch + 6, { size: 24, color: 'red' });
      G.bar(c, BX - 40, FLOOR + 6, 80, 4, k, ['#ffd0c0', '#ff4a4a', '#8a0a1e'], { bg: '#200a10' });
      /* 막기 칸 */
      const need = S.atk.need || 6, gx = PX - Math.round((need * 9) / 2);
      for (let i = 0; i < need; i++) {
        const on = i < S.guard;
        c.fillStyle = '#05040f'; c.fillRect(gx + i * 9, FLOOR + 5, 8, 7);
        c.fillStyle = on ? '#5ee7ff' : '#2a2850'; c.fillRect(gx + 1 + i * 9, FLOOR + 6, 6, 5);
        if (on) { c.fillStyle = '#e0fbff'; c.fillRect(gx + 1 + i * 9, FLOOR + 6, 6, 1); }
      }
      G.text(c, `틀리지 말고 ${need}글자!`, PX, FLOOR - 128, { align: 'c', valign: 'm', color: '#e0fbff', alpha: blink ? 1 : 0.7 });
    }
  }
  function drawHud(c) {
    const b = bossDef();
    S.shownHp = lerp(S.shownHp, S.hp, 0.08);
    S.shownPhp = lerp(S.shownPhp, S.php, 0.1);
    /* 보스 체력 */
    const bx = 112, bw = 280;
    G.text(c, b.name, bx, 9, { valign: 'm', color: '#fff', bold: true });
    G.bar(c, bx, 17, bw, 8, S.shownHp / S.maxHp, ['#ffffff', '#ffd0a0', '#c06030'], { bg: '#300a14' });
    G.bar(c, bx, 17, bw, 8, S.hp / S.maxHp, [b.fx[1], b.fx[2], b.fx[3]], { bg: 'rgba(0,0,0,0)', frame: 'rgba(0,0,0,0)' });
    c.fillStyle = '#05040f';
    c.fillRect(bx + Math.round(bw * 0.66), 16, 1, 10); c.fillRect(bx + Math.round(bw * 0.33), 16, 1, 10);
    G.num(c, `${fmt(S.hp)} / ${fmt(S.maxHp)}`, bx + bw, 9, { align: 'r', valign: 'm', color: '#e0d8ff', font: 'Galmuri9', size: 10 });
    /* 내 체력 */
    c.fillStyle = '#05040f'; c.fillRect(6, 5, 34, 34);
    c.fillStyle = fighter().color; c.fillRect(6, 38, 34, 1);
    drawFace(c, S.fighter, 7, 6, 32);
    G.text(c, fighter().name, 44, 9, { valign: 'm', color: '#fff' });
    G.bar(c, 44, 17, 60, 6, S.shownPhp / 100, ['#e0ffd0', '#5ad65a', '#1a7a2a'], { bg: '#102010' });
    G.num(c, fmt(S.dmg), 44, 31, { valign: 'm', color: '#fff7a8', font: 'Galmuri9', size: 10 });
    if (S.stats.combo >= 5) G.text(c, `${S.stats.combo} COMBO`, 8, 50, { valign: 'm', color: '#ffe14a' });
    if (S.banner && S.banner.t > 0) {
      const a = Math.min(1, S.banner.t * 3);
      c.save(); c.globalAlpha = a * 0.8; c.fillStyle = S.banner.col === 'red' ? '#40081a' : '#081a40'; c.fillRect(0, 60, G.W, 22); c.restore();
      G.big(c, S.banner.txt, 200, 71, { size: 12, color: S.banner.col, alpha: a });
    }
  }

  function drawSelect(c) {
    if (!S.boss) { c.fillStyle = '#0a0918'; c.fillRect(0, 0, G.W, G.H); G.text(c, '보스를 불러오는 중…', 200, 112, { align: 'c', valign: 'm' }); return; }
    drawBg(c);
    c.fillStyle = 'rgba(6,4,18,.35)'; c.fillRect(0, 0, G.W, G.H);
    const sh = bossSheet();
    G.ellipse(c, BX, FLOOR, 58, 6, 'rgba(0,0,0,.5)');
    G.frame(c, sh, Math.floor(S.t * 2) % 2, BX, FLOOR);
    const fsh = G.sheets[S.fighter];
    G.ellipse(c, PX, FLOOR, 24, 4, 'rgba(0,0,0,.45)');
    G.frame(c, fsh, F.IDLE[Math.floor(S.t * 5) % 4], PX, FLOOR);
    c.fillStyle = 'rgba(6,4,18,.7)'; c.fillRect(0, 0, G.W, 46);
    G.big(c, '보스 레이드', 200, 14, { size: 24, color: 'purple' });
    const w = S.week;
    const left = Math.max(0, 1 - w.dmg / w.max);
    G.text(c, `이번 주 공동 보스 · ${bossDef().name}`, 200, 33, { align: 'c', valign: 'm', color: '#e6c8ff' });
    G.bar(c, 100, 41, 200, 3, left, ['#fff', bossDef().fx[2], bossDef().fx[3]], { bg: '#200a20' });
    const blink = Math.floor(S.t * 3) % 2;
    G.text(c, '◀', PX - 46 - blink, FLOOR - 56, { align: 'c', valign: 'm', color: '#fff' });
    G.text(c, '▶', PX + 46 + blink, FLOOR - 56, { align: 'c', valign: 'm', color: '#fff' });
    S.hit.push({ x: PX - 60, y: FLOOR - 74, w: 28, h: 36, f: () => swap(-1) });
    S.hit.push({ x: PX + 32, y: FLOOR - 74, w: 28, h: 36, f: () => swap(1) });
    const f = fighter();
    c.fillStyle = 'rgba(6,4,18,.75)'; c.fillRect(6, 54, 132, 50);
    c.fillStyle = f.color; c.fillRect(6, 54, 2, 50);
    G.text(c, `${f.name} · ${f.style}`, 12, 63, { valign: 'm', color: f.color, bold: true });
    G.text(c, `공격력 ×${f.dmg.toFixed(2)}`, 12, 77, { valign: 'm', color: '#fff' });
    G.text(c, `문장 강타: ${f.special}`, 12, 91, { valign: 'm', color: '#c8c0e8', font: 'Galmuri9', size: 10 });
    c.fillStyle = 'rgba(6,4,18,.75)'; c.fillRect(G.W - 150, 54, 144, 34);
    G.text(c, `「${TEXTS.long[S.text].title}」`, G.W - 12, 63, { align: 'r', valign: 'm', color: '#fff' });
    G.text(c, `${TEXTS.long[S.text].t.length}자 · Enter로 시작`, G.W - 12, 78, { align: 'r', valign: 'm', color: '#e6c8ff' });
    G.text(c, bossDef().desc, 200, 216, { align: 'c', valign: 'm', color: '#e0d8ff', font: 'Galmuri9', size: 10 });
  }
  function swap(d) {
    const i = FIGHTER_IDS.indexOf(S.fighter);
    S.fighter = FIGHTER_IDS[(i + d + 4) % 4];
    Sound.sfx.move();
  }

  /* 로비 카드 미리보기 */
  let pv = null;
  function preview(c, t, w, h) {
    if (!pv) pv = { nums: [], last: 0, hits: 0 };
    const im = G.img.library;
    const fl = Math.max(h - 18, 176);
    const oy = fl - 206;
    if (im) c.drawImage(im, Math.round((w - 448) / 2) - 10, oy);
    c.fillStyle = 'rgba(10,0,20,.15)'; c.fillRect(0, 0, w, h);
    const sh = G.sheets.otar, fs = G.sheets.hanbit;
    const bx = w - 50, px = 30;
    const beat = Math.floor(t * 4);
    const hurt = beat !== pv.last;
    if (hurt) { pv.last = beat; pv.hits++; pv.nums.push({ x: bx - 30 + (pv.hits * 13) % 30, y: fl - 80, t: 0, n: 20 + (pv.hits * 37) % 60 }); }
    G.ellipse(c, bx, fl, 50, 5, 'rgba(0,0,0,.5)');
    G.frame(c, sh, (t * 4) % 1 < 0.25 ? 4 : Math.floor(t * 2) % 2, bx, fl);
    G.ellipse(c, px, fl, 20, 3, 'rgba(0,0,0,.45)');
    G.frame(c, fs, [F.PB, F.KA, F.KB, F.PA][pv.hits % 4], px, fl);
    pv.nums = pv.nums.filter((n) => n.t < 0.8);
    for (const n of pv.nums) {
      n.t += 1 / 60;
      G.text(c, n.n, n.x, n.y - n.t * 30, { align: 'c', valign: 'm', color: '#fff7a8', alpha: 1 - n.t / 0.8 });
    }
    G.bar(c, 10, 8, w - 20, 5, 0.62 + Math.sin(t * 0.3) * 0.05, ['#e6c8ff', '#b06aff', '#6a2ad0'], { bg: '#200a20' });
  }

  return {
    id: 'raid',
    preview,
    autoPause: true,
    init(o) {
      S = { phase: 'select', t: 0, fighter: 'hanbit', text: 0, hit: [], st: null, wrongT: 0, boss: null, week: null, anim: null, banim: null, atk: { st: 'wait' } };
      S.opts = o;
      if (o.retry && o.last) Object.assign(S, o.last);
      const cur = S;
      loadBoss().then(() => { if (S === cur && o.retry && o.last && S.phase === 'select') start(); });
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
      if (S.phase !== 'select' || !S.boss) return false;
      if (e.key === 'ArrowUp') { S.text = (S.text + TEXTS.long.length - 1) % TEXTS.long.length; Sound.sfx.move(); renderPanel(); return true; }
      if (e.key === 'ArrowDown') { S.text = (S.text + 1) % TEXTS.long.length; Sound.sfx.move(); renderPanel(); return true; }
      if (e.key === 'ArrowLeft') { swap(-1); return true; }
      if (e.key === 'ArrowRight') { swap(1); return true; }
      if (e.key === 'Enter' || e.key === ' ') { start(); return true; }
      return false;
    },
    /* 싸우는 동안만 멈출 수 있다. 끝난 뒤 Esc는 아무 일도 하지 않는다(결과 저장 전에 나가지 않게) */
    canPause() { return S.phase === 'intro' || S.phase === 'fight'; },
    isMenu() { return S.phase === 'select'; },
    update(dt) {
      S.t += dt;
      if (S.wrongT > 0) { S.wrongT -= dt; if (S.wrongT <= 0) renderPanel(); }
      if (S.anim && S.anim.t > 0) { S.anim.t -= dt; if (S.anim.t <= 0 && S.anim.then) S.anim = S.anim.then; }
      if (S.banim && S.banim.t > 0) S.banim.t -= dt;
      if (S.banner && S.banner.t > 0) S.banner.t -= dt;
      if (S.phase === 'select') return;
      S.phaseT += dt;
      if (S.phase === 'intro') {
        if (!S.rewrapped && S.phaseT > 0.1) {
          S.rewrapped = true;
          const b = lineBox();
          if (`${Math.round(b.w)}/${b.px}` !== S.box) { layoutLines(); S.maxHp = Math.round(S.totalKeys * 15); S.hp = S.shownHp = S.maxHp; setLine(); Typer.lock(true); renderPanel(); G.fit(); }
        }
        if (S.phaseT > 2.2) { S.phase = 'fight'; Typer.lock(false); Typer.focus(); Sound.sfx.go(); }
        return;
      }
      if (S.phase === 'win' || S.phase === 'lose' || S.phase === 'timeup') {
        if (S.phase === 'win' && Math.random() < 0.3) G.P.burst(BX + rand(-40, 30), FLOOR - rand(20, 120), { n: 4, cols: bossDef().fx, max: 120 });
        if (S.phaseT > 3.2 && !S.done) { S.done = true; results(); }
        return;
      }
      /* 보스 공격 주기 */
      const a = S.atk;
      a.t += dt;
      /* 느리게 치는 학생에게는 공격을 드물고 길게, 막기 글자 수도 그만큼 적게.
         첫 줄을 마치기 전에는 지금 줄의 빠르기를 쓴다 */
      const live = S.li === 0 && a.st === 'wait' && a.t >= a.next ? liveKpm() : 0;
      const pace = clamp(live > 0 ? live : S.paceKpm, 45, 400), k = 150 / pace;
      if (a.st === 'wait' && a.t >= a.next) {
        const dur = [3.4, 3.0, 2.6][S.enrage] * clamp(k, 0.6, 2.5);
        /* 기를 모으는 동안 평소 빠르기의 75%로 칠 수 있는 글자 수 (이 글의 한 글자당 글쇠 수로 센다) */
        const need = clamp(Math.floor((pace / 60) * dur / (S.kpg || 2.5) * 0.75), 2, 5);
        S.atk = { st: 'windup', t: 0, dur, need };
        S.guard = 0;
        Sound.sfx.charge();
      } else if (a.st === 'windup' && a.t >= a.dur) bossStrike();
      else if (a.st === 'strike' && a.t >= 0.8) S.atk = { st: 'wait', t: 0, next: [14, 12, 10][S.enrage] * k + rand(-1, 1) };
      else if (a.st === 'stagger' && a.t >= 1.2) S.atk = { st: 'wait', t: 0, next: [14, 12, 10][S.enrage] * k + rand(0, 2) };
      if (Math.floor(S.t * 2) !== S.lastPanel) {
        S.lastPanel = Math.floor(S.t * 2);
        const el = $('#rd-kpm');
        if (el) el.textContent = liveKpm() + '타';
      }
    },
    render(c) {
      S.hit = [];
      if (S.phase === 'select') { drawSelect(c); return; }
      drawBg(c);
      drawBoss(c);
      drawFighter(c);
      G.P.draw(c);
      drawHud(c);
      if (S.phase === 'intro') {
        G.big(c, bossDef().name, 200, 86, { size: 24, color: 'purple' });
        G.text(c, `「${TEXTS.long[S.text].title}」 ${S.lines.length}줄을 끝까지!`, 200, 110, { align: 'c', valign: 'm', color: '#fff' });
        if (S.phaseT > 1.4) G.big(c, 'FIGHT!', 200, 140, { size: 24, color: 'red' });
      }
      if (S.phase === 'win') G.big(c, 'BOSS DOWN!', 200, 90, { size: 36, color: 'gold', scale: 1 + Math.max(0, 0.4 - S.phaseT) });
      if (S.phase === 'lose') G.big(c, 'K.O.', 200, 90, { size: 36, color: 'red' });
      if (S.phase === 'timeup') G.big(c, '끝까지 버텼다!', 200, 90, { size: 24, color: 'blue' });
    },
    destroy() {
      G.cv.onclick = null;
      $('#type-panel').onclick = null;
      S = null;
    },
  };
})();

/* 보스 레이드: 긴 글을 한 줄씩 치며 이번 주 우리 반 공동 보스와 싸운다
   글자마다 한 대 · 금색 낱말을 안 틀리고 치면 급소 공격 · 줄을 끝내면 문장 강타
   보스가 기를 모으면 파랗게 빛나는 글자를 안 틀리고 쳐서 막는다. 막으면 약점 시간(피해 2배) */
'use strict';
const Raid = (() => {
  const FLOOR = 204;
  const PX = 96, BX = 296, NEAR = 182; /* 물러난 자리, 보스 자리, 달려들어 때리는 자리 */
  const HP_PER_KEY = 21;
  const LONGEST = 4;       /* 천천히 치는 학생도 이쯤(분)이면 보스를 쓰러뜨리게 */
  const DMG_PER_KEY = 38;  /* 콤보·급소·문장 강타까지 더해 한 타에 들어가는 보통 피해 */
  const WAIT = [8.5, 7.2, 6], SLACK = [1.3, 1.18, 1.1];   /* 화가 난 정도마다: 다음 공격까지 쉬는 시간, 막을 때 남는 여유 */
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
  /* 글을 줄로 나누고 줄에 딸린 값을 다시 센다 */
  function layoutLines() {
    const b = lineBox();
    S.box = `${Math.round(b.w)}/${b.px}`;
    const avail = b.w * 0.96;
    S.lines = wrap(TEXTS.long[S.text].t, (line, k) => line.length <= 32 * k && lineWidth(line, b.px) <= avail * k);
    S.totalChars = S.lines.reduce((a, l) => a + l.length, 0);
    S.totalKeys = S.lines.reduce((a, l) => a + Hangul.keysOf(l), 0);
    /* 띄어쓰기를 뺀 한 글자에 드는 글쇠 수 (보스 공격 막기 글자 수를 정할 때 쓴다) */
    const nonSp = S.lines.join('').replace(/ /g, '');
    S.kpg = nonSp.length ? Hangul.keysOf(nonSp) / nonSp.length : 2.5;
  }

  /* 줄 수를 늘리지 않는 데까지 폭을 좁혀, 한 문장의 줄 길이를 고르게 한다(낱말 하나만 남는 줄을 없앤다) */
  function wrap(t, fits) {
    const cut = (s, k) => {
      const out = [];
      let cur = '';
      for (const w of s.split(' ')) {
        if (cur && !fits(cur + ' ' + w, k)) { out.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w;
      }
      if (cur) out.push(cur);
      return out;
    };
    const all = [];
    for (const s of splitSentences(t)) {
      let best = cut(s, 1);
      if (best.length > 1) for (let k = 0.96; k > 0.45; k -= 0.04) { const c = cut(s, k); if (c.length > best.length) break; best = c; }
      all.push(...best);
    }
    return all;
  }

  /* 내 빠르기로 이 글을 치는 데 걸리는 시간(분) */
  const minutes = (x) => {
    const keys = Hangul.keysOf(x.t), kpm = Math.max(30, (S.best || 110) * 0.9);
    return Math.max(1, Math.round(Math.min(keys, hpFor(kpm, keys) / 34) / kpm));
  };

  /* ---------- 패널 ---------- */
  /* 금색 낱말과 지금 막아야 할 글자 */
  function mark(i) {
    if (S.phase !== 'fight') return '';
    if (S.atk.st === 'windup' && i >= S.atk.from && i < S.atk.to) return 'gd';
    if (S.gold && !S.gold.done && i >= S.gold.a && i < S.gold.b) return 'gw';
    return '';
  }
  function renderPanel() {
    const p = $('#type-panel');
    if (!S) return;
    if (S.phase === 'select') {
      const x = TEXTS.long[S.text];
      p.innerHTML = `<div class="rd-peek"><div class="rd-pt"><b>${esc(x.title)}</b><span>${esc(x.subj)} · ${x.t.length}자 · 약 ${minutes(x)}분</span></div>
          <p>${esc(x.t)}</p><button class="btn btn-hot" data-go>레이드 시작 <kbd>Enter</kbd></button></div>
        <div class="tp-hint"><kbd>←</kbd><kbd>→</kbd> 글 고르기 · <kbd>Space</kbd> 캐릭터 바꾸기 · <kbd>Esc</kbd> 나가기</div>`;
      p.onclick = (e) => { if (e.target.closest('[data-go]') && S.boss) start(); };
      return;
    }
    p.onclick = () => Typer.focus();
    const L = S.lines;
    const i = S.li;
    const pct = Math.floor((S.doneChars / S.totalChars) * 100);
    const rows = [];
    const big = !!Settings.get('big');
    /* 줄 수를 늘 같게 두어(없으면 빈 줄) 판 도중에 무대 크기가 바뀌지 않게 한다. 둘째 다음 줄은 작게 보여 준다:
       칸이 171px을 넘지 않아야 크롬북 창에서 무대가 딱 2배(또렷한 도트)로 나온다 */
    if (L[i] != null) {
      rows.push(`<div class="rd-line cur ${S.wrongT > 0 ? 'shake' : ''}">${charsHTML(L[i], S.st, false, mark)}</div>`);
      rows.push(`<div class="rd-typed">${typedHTML(L[i], S.st)}</div>`);
    } else rows.push('<div class="rd-line cur">\u00a0</div>', '<div class="rd-typed"></div>');
    for (let k = i + 1; k < i + (big ? 2 : 3); k++) rows.push(`<div class="rd-line next">${esc(L[k] || '\u00a0')}</div>`);
    const mode = S.phase === 'fight' ? (S.atk.st === 'windup' ? 'guard' : S.atk.st === 'stagger' ? 'weak' : '') : '';
    p.innerHTML = `<div class="rd-play ${mode}">
      <div class="rd-side"><div class="rd-pct">${pct}<small>%</small></div><div class="rd-l">${Math.min(i + 1, L.length)} / ${L.length}줄</div><div class="rd-l" id="rd-kpm">${liveKpm()}타</div></div>
      <div class="rd-lines">${rows.join('')}</div>
    </div>
    <div class="tp-hint">${mode === 'guard' ? '<b class="c-b">파랗게 빛나는 글자를 안 틀리고 치면 막을 수 있어요!</b>' : mode === 'weak' ? '<b class="c-y">약점 시간! 지금 치면 피해가 2배예요</b>' : '틀린 글자는 두고 계속 쳐도 돼요 · <b class="c-y">금색 낱말</b>은 급소 공격 · 줄 끝에서 <kbd>Space</kbd>나 <kbd>Enter</kbd> = <b>문장 강타</b>'}</div>`;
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
    Sound.loadVoice('ann', S.boss);
  }

  function start() {
    if (!S || !S.boss || S.phase !== 'select') return;
    Sound.loadVoice(S.fighter);
    Sound.sfx.select();
    if (S.opts) S.opts.last = { fighter: S.fighter, text: S.text };
    layoutLines();
    S.rewrapped = S.called = false;
    S.doneChars = 0;
    S.li = 0;
    S.phase = 'intro';
    S.phaseT = 0;
    S.stats = new Stats();
    S.x = -40; S.tx = PX; S.hop = 0; S.hopT = 0; S.brace = 0; S.cock = 0; S.trail = []; S.crits = 0; S.pures = 0; S.gold = null; S.say = null; S.numT = 0;
    fillHp();
    S.php = 100; S.shownPhp = 100;
    S.dmg = 0;
    S.enrage = 0;
    /* 보스 공격 빠르기는 이 학생의 타자 빠르기에 맞춘다 (처음엔 분당 90타로 보고, 첫 줄은 지금 빠르기로, 그 뒤로는 줄마다 고친다) */
    S.paceKpm = 90;
    S.atk = { st: 'wait', t: 0, next: 12 };
    S.guard = 0;
    S.counters = 0; S.hits = 0; S.strikes = 0;
    S.anim = null;
    S.banim = { f: 0, t: 0 };
    Sound.music.play(SONGS.raid, 0);
    setLine();
    Typer.lock(true);
    renderPanel();
    G.fit();
    Coach.refresh();
    Sound.announce(S.boss);
  }
  /* 보스 체력: 글 길이만큼. 천천히 치는 학생은 LONGEST분쯤에 끝나게 줄인다. 기록이 없는 학생은 첫 줄을 쳐 본 뒤에 맞춘다 */
  const hpFor = (kpm, keys = S.totalKeys) => Math.round(Math.min(keys * HP_PER_KEY, Math.max(4500, kpm * LONGEST * DMG_PER_KEY)));
  function fillHp() {
    S.fitHp = !S.best;
    S.hp = S.shownHp = S.maxHp = hpFor(S.best ? S.best * 0.9 : 999);
  }
  /* 보스의 한마디 (체력 막대 아래) */
  function say(k) {
    if (S.say && S.say.t > 1.4 && k === 'miss') return;
    S.say = { txt: bossDef().say[k], t: 2.6, a: 0 };
    const low = k === 'miss', at = k[0] === 'p' ? 0.8 : 0; /* 화났을 때(p1·p2)는 울부짖고 나서 말한다 */
    Sound.say(S.boss, k, { at, pan: 0.3, vol: 1.7, echo: 0.4, duck: true, pri: low ? 0 : 1, gap: low ? 6 : 0 });
  }
  /* 격투가의 목소리 (왼쪽에서) */
  const speak = (line, o) => Sound.say(S.fighter, line, Object.assign({ pan: -0.4 }, o));
  /* 줄마다 금색 낱말 하나: 두 글자 이상인 낱말 가운데 고르되, 줄의 첫 낱말은 되도록 피한다(미리 보고 준비할 수 있게) */
  function pickGold(line) {
    const list = [];
    let i = 0;
    for (const w of line.split(' ')) { if (Hangul.keysOf(w) >= 4) list.push({ a: i, b: i + w.length }); i += w.length + 1; }
    const later = list.filter((g) => g.a > 3);
    const g = pick(later.length ? later : list);
    return g ? { a: g.a, b: g.b, done: false } : null;
  }

  function setLine() {
    const line = S.lines[S.li];
    if (line == null) return;
    S.lineErr = 0;
    S.gold = pickGold(line);
    Typer.set(line, { submit: 'auto', keys: ['Enter'], allowErrors: true }, typerHooks({
      progress(st) { S.st = st; S.cock = 0.5; renderPanel(); },
      char(i, ch) { hitChar(ch, i); },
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
  const perk = (k) => fighter().raid[k] || 1; /* 격투가마다 하나씩 다른 특기. 합친 힘은 비슷하다 */
  const bossDef = () => BOSSES[S.boss];
  const bossSheet = () => G.sheets[S.boss];
  /* 때리기: 준비 칸을 스치고 때리는 칸으로. mv = [준비 칸, 때리는 칸, 높이, 뛰는 높이] (roster.js의 combo·fin) */
  const HOP = 0.36;
  function strike(mv, t, pre) {
    const hit = { f: mv[1], t, hit: true };
    S.anim = pre ? { f: mv[0], t: pre, then: hit } : hit;
    if (mv[3]) { S.hop = mv[3]; S.hopT = HOP; }
  }
  /* 다음 글자를 기다리는 자세: 다음 기술의 준비 칸 */
  function ready() { const f = fighter(), a = f.combo[S.hits % f.combo.length][0]; return a === f.spin ? F.PA : a; }

  function damage(n, x, y, o = {}) {
    if (S.hp <= 0) return;
    const weak = S.atk.st === 'stagger';
    n = Math.round(n * (weak ? 2 : 1));
    S.hp = Math.max(0, S.hp - n);
    S.dmg += n;
    S.stats.score += n;
    if (o.big) G.P.num(x + rand(-6, 6), y, n, { size: 24, big: true, color: o.color || 'gold', vy: -40, g: 60, life: 0.9, pop: true });
    else G.P.num(x + rand(-22, 22), y + rand(-14, 10), n, { size: 12, color: weak ? '#ffe14a' : '#ffffff', vy: -46, g: 80, life: 0.6 });
    if (!o.quiet && (!S.banim || S.banim.t <= 0 || S.banim.f === 4)) S.banim = { f: 4, t: 0.08 };
    checkPhase();
    if (S.hp <= 0) bossDown();
  }
  const fxs = () => 'fx_' + fighter().fx;
  /* 보스 몸에서 맞는 자리 (y: 기술이 닿는 높이) */
  const hitAt = (y) => [BX - 56 + rand(-10, 10), FLOOR - y + rand(-7, 7)];

  function hitChar(ch, i) {
    if (S.phase !== 'fight') return;
    S.stats.hit();
    const k = Hangul.keysOf(ch);
    if (ch !== ' ') {
      const mult = 1 + Math.min(S.stats.combo, 100) / 100;
      const list = fighter().combo, mv = list[S.hits++ % list.length], [hx, hy] = hitAt(mv[2]);
      if (S.atk.st !== 'windup') {
        strike(mv, 0.24, mv[0] === fighter().spin ? 0.04 : 0); /* 준비 자세는 글쇠를 누르는 동안 이미 잡고 있다 */
        S.tx = NEAR + (S.hits % 2 ? 0 : 5) + stepIn(S.fighter, mv[1]);
        G.P.fx(fxs(), 'light', hx, hy, { life: 0.2, flip: S.hits % 2 === 0 });
        Juice.light(hx, hy, 46, FX[fighter().fx][1], 0.55, 0.1);
        Sound.sfx.hit(0.4);
      } else { S.brace = 0.12; G.P.spark(S.x + 24, FLOOR - 62 + rand(-16, 16), 0, FX[fighter().fx]); Sound.sfx.hit(0.25); } /* 막는 동안은 팔을 올리고 버틴다 */
      damage(k * 10 * mult * perk('hit'), hx, hy - 10);
      if (S.stats.combo === 50 || S.stats.combo === 100) { S.banner = { t: 1.3, txt: S.stats.combo === 50 ? '50콤보! 힘이 솟는다!' : '100콤보! 최고 위력!', col: 'gold' }; Sound.sfx.combo(9); }
    }
    if (S.phase !== 'fight') return;
    /* 금색 낱말을 다 맞게 쳤으면 급소 공격 */
    const g = S.gold, line = S.lines[S.li];
    if (g && !g.done && i === g.b - 1 && Typer.state.chars.slice(g.a, g.b).every((x) => x === 'ok')) { g.done = true; critical(Hangul.keysOf(line.slice(g.a, g.b))); }
    if (S.atk.st === 'windup' && i >= S.atk.from) {
      if (ch !== ' ') S.guard++;
      if (i >= S.atk.to - 1 || S.guard >= S.atk.need) counter();
    }
  }

  function critical(keys) {
    if (S.phase !== 'fight') return;
    S.crits++;
    const mv = fighter().fin.s, [hx, hy] = hitAt(mv[2]);
    strike(mv, 0.34, 0.04);
    G.P.fx(fxs(), 'heavy', hx, hy, { life: 0.36 });
    /* 높이 차면 글씨가 보스의 말풍선까지 올라가므로 그 아래에 멈춘다 */
    G.P.num(hx - 8, Math.max(hy - 56, 64), '급소!', { big: true, size: 24, color: 'gold', vy: -8, g: 0, life: 0.8, pop: true });
    Juice.light(hx, hy, 90, '#ffd23f', 1, 0.28); Juice.punch(hx, hy, 0.05, 0.26);
    G.shake(5, 0.22); G.hitstop(6);
    Sound.sfx.hit(1.8); Sound.sfx.coin();
    speak(Sound.SHOUT, { gap: 0.4 });
    if (S.crits % 4 === 1) say('crit');
    damage(keys * 26 * perk('crit'), hx + 6, Math.max(hy - 14, 94), { big: true });
  }

  function miss() {
    Sound.sfx.error();
    S.wrongT = 0.3;
    S.lineErr++;
    S.stats.miss();
    S.tx = PX + 26;
    if (S.atk.st === 'windup') aimGuard();
    if (S.hp > 0 && S.phase === 'fight') {
      const heal = 20 + S.enrage * 10;
      S.hp = Math.min(S.maxHp, S.hp + heal);
      const col = bossDef().fx[2];
      G.P.add({ type: 'fn', x: S.x + 10, y: FLOOR - 60, vx: 220, vy: -60, g: 90, life: 0.6, fn: (c, p) => { G.disc(c, p.x, p.y, 2, col); G.px(c, p.x - 1, p.y - 1, '#fff'); } });
      G.P.num(BX + 10, FLOOR - 120, '보스 회복 +' + heal, { color: '#b8ffb0', size: 12, vy: -30, g: 0, life: 0.8 });
      if (S.stats.errors % 3 === 1 || S.lineErr === 1) say('miss');
    }
  }

  function lineDone(res) {
    S.stats.add(res);
    S.doneChars += S.lines[S.li].length;
    if (res.time > 0) {
      const kpm = clamp(res.keys / (res.time / 60000), 30, 600);
      S.paceKpm = S.li === 0 ? kpm : S.paceKpm * 0.4 + kpm * 0.6;
      if (S.fitHp) {
        S.fitHp = false;
        const k = hpFor(kpm) / S.maxHp;
        S.maxHp = Math.round(S.maxHp * k); S.hp = Math.round(S.hp * k); S.shownHp *= k;
      }
    }
    if (S.phase === 'fight' && S.hp > 0) {
      const lineKeys = res.keys;
      const pure = res.errors === 0;
      const dmg = lineKeys * 6 * (pure ? 1.5 : 1) * perk('line');
      if (pure && S.php < 100) { S.php = Math.min(100, S.php + 4); G.P.num(S.x, FLOOR - 126, '체력 +4', { color: '#9dff6a', size: 12, vy: -20, g: 0, life: 0.9 }); }
      special(dmg, pure);
    }
    S.li++;
    if (S.li >= S.lines.length) { S.gold = null; if (S.hp > 0) Play.after(0.9, lastBlow); renderPanel(); return; }
    setLine();
    renderPanel();
  }

  function special(dmg, pure) {
    const kind = fighter().fx, fx = FX[kind];
    S.anim = { f: F.SA, t: 0.18, then: { f: F.SB, t: 0.35 } };
    Sound.sfx.special();
    if (pure && S.pures++ % 3 === 0) speak('sp', { pri: 2, vol: 1.15, echo: 0.35 }); else speak(Sound.SHOUT);
    const x0 = S.x + 34, x1 = BX - 48;
    G.P.fx(fxs(), 'shock', S.x, FLOOR + 1, { life: 0.4 });
    G.P.add({
      type: 'fn', x: x0, y: FLOOR - 62, vx: (x1 - x0) / 0.3, vy: 0, life: 0.6, fn: (c, p, k) => {
        if (p.x >= x1 && !p.done) {
          p.done = true; p.life = p.t + 0.01;
          G.P.fx('elem', kind, BX - 44, kind === 'rock' ? FLOOR : FLOOR - 66, { life: 0.5 });
          G.P.spark(BX - 34, FLOOR - 70, 2, fx);
          Juice.light(BX - 44, FLOOR - 66, 120, fx[1], 1, 0.45); Juice.punch(BX - 40, FLOOR - 66, 0.08, 0.36, 0.2);
          G.shake(6, 0.3); G.hitstop(7);
          Sound.sfx.hit(2);
          if (!S || S.phase !== 'fight') return;
          damage(dmg, BX - 20, FLOOR - 100, { big: true });
          if (S.phase !== 'fight') return;
          S.banim = { f: 6, t: 0.4 };
          if (S.atk.st === 'windup') counter(true);
          return;
        }
        Juice.light(p.x, p.y, 80, fx[1], 0.85);
        for (let i = 1; i < 4; i++) G.disc(c, p.x - i * 11, p.y + Math.sin(k * 30 + i) * 4, 5 - i, fx[i % 3]);
        G.fxFrame(c, 'elem', kind, 0, p.x, kind === 'rock' ? FLOOR - 30 : p.y);
      },
    });
    G.P.num(S.x, FLOOR - 138, pure ? '완벽한 문장 강타!' : '문장 강타!', { big: true, size: 12, color: pure ? 'gold' : 'white', vy: -14, g: 0, life: 1, pop: true });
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
      say(want === 1 ? 'p1' : 'p2');
      S.tx = PX;
      G.P.fx(bossFx(), 'shock', BX - 10, FLOOR + 2, { life: 0.6 });
    }
  }

  const bossFx = () => bossDef().sheet;
  /* 보스 공격 막기: 지금 칠 글자부터 몇 글자를 파랗게 표시한다. 틀리면 그 자리부터 다시 */
  function aimGuard() {
    const line = S.lines[S.li] || '', a = S.atk;
    S.guard = 0;
    a.from = S.st ? Math.min(S.st.prog, line.length) : 0;
    let n = 0, i = a.from;
    while (i < line.length && n < a.need) { if (line[i] !== ' ') n++; i++; }
    a.to = i; a.left = n;
    renderPanel();
  }
  /* 막으면 보스가 비틀거리고 그동안 약점 시간(피해 2배)이 된다 */
  function counter(bySpecial) {
    if (S.atk.st !== 'windup') return;
    const dur = clamp(4.2 * (150 / clamp(S.paceKpm, 60, 300)), 3.4, 7) * perk('weak');
    S.atk = { st: 'stagger', t: 0, dur, next: 0 };
    S.guard = 0;
    S.counters++;
    S.banim = { f: 6, t: dur };
    Sound.sfx.guard(); Sound.sfx.perfect();
    G.P.fx('fx_wind', 'heavy', S.x + 26, FLOOR - 62, { life: 0.4 });
    G.flash('#ffffff', 0.5, 6);
    G.hitstop(4);
    /* 막아 낸 힘으로 달려들어, 닿는 순간에 터진다 */
    const mv = fighter().fin.b, d = 120 + S.enrage * 60;
    S.tx = NEAR + stepIn(S.fighter, mv[1]); strike(mv, 0.4, 0.16);
    speak(Sound.SHOUT, { pri: 1 });
    S.banner = { t: 1.3, txt: bySpecial ? '문장 강타로 공격을 끊었다! 약점 시간!' : '막고 반격! 약점 시간!', col: 'blue' };
    say('guard');
    Play.after(0.24, () => {
      if (!S || S.phase !== 'fight') return;
      G.P.fx(fxs(), 'heavy', BX - 50, FLOOR - mv[2], { life: 0.4 });
      Juice.light(BX - 50, FLOOR - mv[2], 110, '#8fd8ff', 1, 0.4); Juice.punch(BX - 50, FLOOR - mv[2], 0.08, 0.36, 0.2);
      G.shake(5, 0.2); G.hitstop(8); Sound.sfx.hit(2);
      damage(d, BX - 20, FLOOR - 110, { big: true, color: 'blue' });
    });
    renderPanel();
  }

  function bossStrike() {
    S.atk = { st: 'strike', t: 0 };
    S.banim = { f: 3, t: 0.6 };
    S.strikes++;
    Sound.sfx.boom();
    G.P.fx(bossFx(), 'shock', BX - 78, FLOOR + 2, { life: 0.5 });
    Juice.light(BX - 70, FLOOR - 30, 110, bossDef().fx[2], 1, 0.4); Juice.punch(BX - 60, FLOOR - 40, 0.04, 0.3);
    G.shake(4, 0.25);
    /* 골렘은 땅울림, 이무기는 먹물 덩이, 여우는 여우불을 날린다 */
    const col = bossDef().fx, how = bossDef().shot, quake = how === 'quake', x1 = S.x + 16;
    G.P.add({
      type: 'fn', x: BX - 70, y: quake ? FLOOR : FLOOR - 74, vx: -330, vy: quake ? 0 : 26, life: 0.9, n: 0, fn: (c, p) => {
        if (p.x <= x1 && !p.done) {
          p.done = true; p.life = p.t + 0.01;
          playerHit();
          return;
        }
        Juice.light(p.x, p.y - 10, 70, col[2], 0.8);
        if (quake) { if (p.t > p.n) { p.n = p.t + 0.07; G.P.fx(bossFx(), 'shock', p.x, FLOOR + 2, { life: 0.32 }); } } else if (how === 'wisp') {
          /* 여우불 세 개가 서로 감돌며 날아온다 */
          for (let i = 0; i < 3; i++) {
            const a = p.t * 13 + (i / 3) * Math.PI * 2, x = p.x + Math.cos(a) * 11, y = p.y + Math.sin(a) * 9;
            for (let j = 5; j >= 1; j--) G.disc(c, x + j * 7, y - j * 2 + Math.sin(p.t * 30 + j + i) * 2, 5 - j * 0.8, col[j > 2 ? 3 : 2]);
            G.disc(c, x, y, 7, col[3]); G.disc(c, x, y, 5, col[2]); G.disc(c, x - 1, y + 1, 3, col[1]); G.disc(c, x - 1, y + 1, 1, '#fff');
          }
        } else {
          G.disc(c, p.x, p.y, 8, '#10060a'); G.disc(c, p.x - 2, p.y - 2, 4, col[2]); G.disc(c, p.x - 3, p.y - 3, 1, '#fff');
          for (let i = 1; i < 8; i++) G.px(c, p.x + i * 6, p.y - i * 1.5 + Math.sin(i + p.t * 30) * 3, i % 2 ? '#10060a' : col[3], 3);
        }
      },
    });
    renderPanel();
  }

  function playerHit() {
    if (!S || S.phase !== 'fight') return;
    const d = 18 + S.enrage * 6;
    S.php = Math.max(0, S.php - d);
    S.anim = { f: F.HEAVY, t: 0.34, then: { f: F.RISE, t: 0.22 } };
    S.tx = PX - 14;
    S.stats.miss();
    G.shake(7, 0.35);
    Juice.light(S.x + 4, FLOOR - 58, 100, bossDef().fx[2], 1, 0.35); Juice.punch(S.x + 10, FLOOR - 60, 0.07, 0.34, 0.2);
    G.flash('#ff2040', 0.35, 4);
    G.hitstop(7);
    Sound.sfx.hit(2.5);
    G.P.fx(bossFx(), 'heavy', S.x + 4, FLOOR - 58, { life: 0.4 });
    G.P.num(S.x, FLOOR - 120, '-' + d, { big: true, size: 24, color: 'red', vy: -30, g: 40, life: 0.9, pop: true });
    say('hit');
    if (S.php <= 0) playerDown(); else speak(Sound.CRY, { pri: 2 });
  }

  function bossDown() {
    S.phase = 'win';
    S.phaseT = 0;
    Typer.stop();
    Sound.music.stop();
    Sound.sfx.ko();
    G.slowmo(0.3, 1.2); G.hitstop(14); Juice.punch(BX - 30, FLOOR - 70, 0.28, 0.9, 0.55); Juice.light(BX - 30, FLOOR - 70, 140, '#ffffff', 1, 0.6);
    G.flash('#ffffff', 0.9, 2);
    G.shake(9, 1.0);
    S.banim = { f: 7, t: 99 };
    S.banner = null;
    /* 마지막으로 때린 자세를 느린 화면으로 잠깐 보여 준 뒤 두 팔을 든다 */
    const a = S.anim && S.anim.t > 0 ? S.anim.then || S.anim : null;
    S.anim = { f: a && (a.hit || a.f === F.SB) ? a.f : F.KB, t: 0.28, hit: true, then: { f: F.WIN, t: 1.6, then: { f: F.POSE, t: 99 } } };
    S.tx = PX + 30; S.atk = { st: 'wait', t: 0, next: 999 };
    say('down');
    for (let i = 0; i < 7; i++) Play.after(i * 0.15, () => { if (S) { G.P.fx(i % 2 ? bossFx() : fxs(), 'heavy', BX - 10 + rand(-60, 40), FLOOR - 60 + rand(-50, 30), { life: 0.36 }); Sound.sfx.hit(1.2); } });
    Play.after(0.9, () => { if (S) Sound.sfx.fanfare(); });
    Play.after(1.2, () => { if (S) speak('win', { duck: true }); });
  }
  function playerDown() {
    S.phase = 'lose';
    S.phaseT = 0;
    Typer.stop();
    Sound.music.stop();
    Sound.sfx.lose();
    speak('ko', { pri: 3, vol: 1.2, echo: 0.6 });
    S.banner = null;
    S.anim = { f: F.HEAVY, t: 0.5, then: { f: F.DOWN, t: 99 } };
    S.banim = { f: 5, t: 99 };
    S.tx = PX; S.atk = { st: 'wait', t: 0, next: 999 };
  }
  /* 글을 끝까지 쳤는데 보스가 조금만 남았으면 마지막 일격으로 쓰러뜨린다 */
  function lastBlow() {
    if (!S || S.phase !== 'fight') return;
    if (S.hp > S.maxHp * 0.15) { survived(); return; }
    S.tx = NEAR + stepIn(S.fighter, fighter().fin.b[1]); strike(fighter().fin.b, 0.8, 0.2);
    S.atk = { st: 'wait', t: 0, next: 999 };
    S.banner = { t: 1.2, txt: '글을 다 쳤다! 마지막 일격!', col: 'gold' };
    Sound.sfx.swing();
    speak('su', { pri: 2, vol: 1.15, echo: 0.35 });
    Play.after(0.32, () => {
      if (!S || S.phase !== 'fight') return;
      G.P.fx('elem', fighter().fx, BX - 44, fighter().fx === 'rock' ? FLOOR : FLOOR - 66, { life: 0.5 });
      Sound.sfx.special(); G.hitstop(6);
      damage(S.hp, BX - 20, FLOOR - 100, { big: true });
    });
  }
  function survived() {
    if (!S || S.phase !== 'fight') return;
    S.phase = 'timeup';
    S.phaseT = 0;
    S.banner = null;
    Typer.stop();
    Sound.music.stop();
    Sound.sfx.fanfare();
    S.anim = { f: F.WIN, t: 1.6, then: { f: F.POSE, t: 99 } };
    S.tx = PX; S.atk = { st: 'wait', t: 0, next: 999 };
  }

  function results() {
    const st = S.stats;
    const win = S.phase === 'win';
    const prog = S.doneChars / S.totalChars;
    const hpLeft = S.php / 100;
    const score100 = win ? 55 + st.acc * 0.35 + hpLeft * 10 : prog * 50 + st.acc * 0.3;
    /* 다음 판에 도움이 되는 한마디: 가장 아쉬운 것 하나만 */
    const tip = !win && st.acc < 92 ? '틀리면 보스가 체력을 되찾아요. 조금 천천히, 정확하게 치면 훨씬 빨리 쓰러져요.'
      : S.strikes > S.counters ? '보스가 기를 모을 때 파란 글자를 먼저 보세요. 막으면 4초쯤 피해가 2배가 돼요.'
        : !win ? '금색 낱말을 안 틀리고 치면 급소 공격이 나가요. 다음에는 꼭 쓰러뜨려 봐요!' : null;
    const nextText = (S.text + 1) % TEXTS.long.length;
    Play.end({
      head: win ? 'BOSS DOWN!' : S.phase === 'lose' ? '쓰러졌다…' : '끝까지 버텼다!',
      lose: S.phase === 'lose',
      alt: { key: 'ArrowRight', label: `다음 글 「${TEXTS.long[nextText].title}」`, last: { text: nextText } },
      sub: `${bossDef().name} · 「${TEXTS.long[S.text].title}」 · ${fighter().name}`,
      grade: gradeOf(score100),
      kpm: st.kpm, acc: st.acc, score: S.dmg, keys: st.keys,
      raidDmg: S.dmg,
      extra: [['보스 피해', fmt(S.dmg), ''], ['글 진행', Math.round(prog * 100), '%'], ['막고 반격', S.counters, '번'], ['급소 공격', S.crits, '번']],
      tip,
      ach: { win, lose: S.phase === 'lose', dmg: S.dmg, prog: Math.round(prog * 100), counters: S.counters, maxCombo: st.maxCombo, hp: Math.round(S.php), boss: S.boss || '', fighter: S.cls || S.fighter || '' },
    });
  }

  /* ---------- 그리기 ---------- */
  function drawBg(c) {
    Stage.draw(c, bossDef().stage, -24, { t: S.t, stir: !!S.atk && S.atk.st === 'windup' });
    if (S.enrage > 0 && S.phase === 'fight') {
      c.save();
      c.globalAlpha = (S.enrage === 2 ? 0.18 : 0.08) * (0.6 + 0.4 * Math.sin(S.t * 4));
      c.fillStyle = bossDef().fx[2];
      c.fillRect(0, 0, G.W, G.H);
      c.restore();
    }
  }
  /* 시작할 때 보스 뒤로 미끄러져 들어오는 이름 띠 */
  function drawName(c) {
    const b = bossDef(), k = ease.outCubic(clamp(S.phaseT / 0.35, 0, 1)), y = 57, h = 42, x = Math.round(104 - (1 - k) * 220);
    c.fillStyle = 'rgba(6,4,18,.72)'; c.fillRect(0, y, Math.round(G.W * k), h);
    c.fillStyle = b.fx[2]; c.fillRect(0, y, Math.round(G.W * k), 1); c.fillRect(0, y + h - 1, Math.round(G.W * k), 1);
    G.text(c, b.name.slice(0, -b.short.length).trim(), x, y + 10, { align: 'c', valign: 'm', color: b.fx[1] });
    G.big(c, b.short, x, y + 28, { size: 24, color: b.big });
  }
  /* 떠다니는 빛가루: 도서관은 보랏빛, 궁궐은 불티, 대숲은 여우불 */
  function drawMotes(c, t) {
    const col = bossDef().fx;
    for (let i = 0; i < 18; i++) {
      const sp = 7 + (i * 5) % 9, y = 210 - ((t * sp + i * 37) % 190), x = (i * 71) % 400 + Math.sin(t * 0.8 + i) * 8;
      c.globalAlpha = 0.25 + 0.45 * Math.abs(Math.sin(t * 1.7 + i * 1.3));
      G.px(c, x, y, i % 3 ? col[1] : col[2], i % 4 ? 1 : 2);
    }
    c.globalAlpha = 1;
  }
  function drawFighter(c) {
    const sh = G.sheets[S.fighter], gap = S.tx - S.x, live = S.anim && S.anim.t > 0, guard = S.atk.st === 'windup';
    const up = S.hopT > 0 ? Math.round(Math.sin((S.hopT / HOP) * Math.PI) * S.hop) : 0, Y = FLOOR - up;
    const x = Math.round(S.x) - (S.brace > 0 ? 2 : 0);
    let f = idleF(S.fighter, S.t);
    if (live) f = S.anim.f;
    else if (Math.abs(gap) > 10) f = gap > 0 ? F.RUN[Math.floor(S.t * 15) % 4] : F.WALK;
    else if (guard) f = F.GUARD;
    else if (S.cock > 0 && S.phase === 'fight' && S.st && S.st.v) f = ready();
    /* 잔상 */
    if (S.phase === 'fight') for (const q of S.trail) G.frame(c, sh, q.f, q.x, FLOOR, { sil: fighter().color, alpha: 0.3 * (1 - q.t / 0.16) });
    if (S.stats.combo >= 50 && S.phase === 'fight') G.fxFrame(c, fxs(), 'aura', Math.floor(S.t * 10) % 4, x, FLOOR + 1, { comp: 'lighter', alpha: S.stats.combo >= 100 ? 0.95 : 0.55 });
    Juice.shadow(c, sh, f, x, FLOOR, up, { w: 24 });
    const dx = live && (S.anim.hit || S.anim.f === F.SB) ? 6 : live && S.anim.f === F.HEAVY ? -6 : 0;
    /* 때리는 순간 팔다리가 튀어 나가고, 맞으면 허리가 꺾인다 */
    const ft = live ? S.t - (S.anim.at == null ? (S.anim.at = S.t) : S.anim.at) : 0, w = live && S.anim.hit && fighter().sw[f], o = { rim: STAGES[bossDef().stage].rim, reach: 1, lean: 0, sy: 1 };
    if (w) { o.up = w[0] === 'up' && w[1] < 40; o.reach = ft < 0.02 ? 0.7 : ft < 0.055 ? 1.13 : ft < 0.09 ? 1.05 : 1; if (!o.up) o.lean = ft < 0.07 ? 3 : 1; if (!S.anim.sw) { S.anim.sw = true; Juice.swoosh('me', w[0], w[1], w[2], FX[fighter().fx], S.anim.t > 0.28); } }
    else if (live && S.anim.f === F.HEAVY) o.lean = -Math.round(7 * Math.max(0, 1 - ft / 0.17));
    else if (guard && S.brace > 0) { o.lean = -2; o.sy = 0.97; }
    if (S.hopT > 0) { const u = 1 - S.hopT / HOP; o.sy = u < 0.12 ? 0.93 : u < 0.5 ? 1.05 : 1; }
    Juice.actor(c, sh, f, x + dx, Y, o);
    Juice.drawSwoosh(c, () => [x + dx, Y, 1]);
    /* 막는 중: 친 만큼 두꺼워지는 방패 */
    if (guard) {
      const k = S.guard / Math.max(1, S.atk.left || S.atk.need), cx = x + 8, cy = FLOOR - 56;
      for (let i = 0; i < 130; i++) {
        const u = i / 129, a = 1.25 - u * 2.5, on = k > 0 && u <= k;
        if (!on && i % 4 > 1) continue;
        for (let r = 0; r < (on ? 4 : 1); r++) G.px(c, cx + Math.cos(a) * (38 + r), cy + Math.sin(a) * (50 + r), on ? (r === 0 ? '#1f8bff' : r === 3 ? '#ffffff' : '#5ee7ff') : '#8ac8ff');
      }
    }
  }
  function drawBoss(c) {
    const sh = bossSheet();
    let f = 32 + Math.floor(S.t * (6.5 + S.enrage * 1.5)) % 8;
    if (S.atk.st === 'windup') f = 40 + Math.floor(S.t * 11) % 8;
    if (S.atk.st === 'stagger') f = 6;
    if (S.banim && S.banim.t > 0) f = S.banim.f;
    const wind = S.atk.st === 'windup' ? clamp(S.atk.t / S.atk.dur, 0, 1) : 0;
    const rim = STAGES[bossDef().stage].rim, bt = S.banim && S.banim.t > 0 ? S.t - (S.banim.at == null ? (S.banim.at = S.t) : S.banim.at) : 1;
    /* 내리치는 순간 앞으로 쏠리고, 크게 맞으면 뒤로 꺾였다 돌아온다 */
    const o = { rim, lean: f === 3 ? -Math.round(9 * Math.max(0, 1 - bt / 0.2)) : f === 6 ? Math.round(7 * Math.max(0, 1 - bt / 0.25)) : f === 4 ? 2 : 0, sy: f === 3 && bt < 0.06 ? 1.05 : f === 7 && bt < 0.12 ? 0.9 : 1 };
    Juice.shadow(c, sh, f, BX, FLOOR, 0, { w: 58, len: 0.13 });
    if (wind) Juice.light(BX - 40, FLOOR - 80, 70 + wind * 60, bossDef().fx[2], 0.25 + wind * 0.6);
    if (S.phase === 'fight' && (wind || S.enrage === 2)) for (const d of [-34, 34]) G.fxFrame(c, bossFx(), 'aura', (Math.floor(S.t * 10) + (d > 0 ? 2 : 0)) % 4, BX + d, FLOOR + 3, { alpha: wind ? 0.45 + wind * 0.55 : 0.5, flip: d > 0 });
    const shake = (S.banim && S.banim.t > 0 && S.banim.f === 4) || wind > 0.6 ? Math.round(rand(-2, 2)) : 0;
    /* 맞으면 뒤로 살짝 밀린다 */
    Juice.actor(c, sh, f, BX + shake + (f === 4 ? 3 : 0) + (G.fx.stop > 0 && (f === 6 || f === 4) ? (G.fx.stop & 2 ? 2 : -2) : 0), FLOOR, o);
    if (S.banim && S.banim.t > 0.04 && S.banim.f === 4) Juice.actor(c, sh, f, BX + shake + 3, FLOOR, { ...o, sil: '#ffffff', alpha: 0.35 });
    if (wind && Math.floor(S.t * (6 + wind * 12)) % 2) Juice.actor(c, sh, f, BX + shake, FLOOR, { ...o, sil: bossDef().fx[2], alpha: 0.22 });
    if (S.atk.st === 'stagger' && S.phase === 'fight') {
      if (Math.floor(S.t * 8) % 2) Juice.actor(c, sh, f, BX, FLOOR, { ...o, sil: '#ffe14a', alpha: 0.22 });
      /* 머리 위 별 */
      for (let i = 0; i < 4; i++) { const a = S.t * 5 + (i / 4) * Math.PI * 2; const x = BX - 26 + Math.cos(a) * 26, y = 74 + Math.sin(a) * 6; G.px(c, x - 1, y, '#ffe14a', 3); G.px(c, x, y - 1, '#ffffff'); G.px(c, x, y + 3, '#ffb000'); }
    }
  }
  /* 화면 가운데 띠: 막기 안내 > 약점 시간 > 알림 */
  function drawBand(c) {
    const a = S.atk, y = 58, h = 28;
    if (S.phase !== 'fight' && !(S.banner && S.banner.t > 0)) return;
    if (a.st === 'windup' && S.phase === 'fight') {
      const k = clamp(1 - a.t / a.dur, 0, 1), blink = Math.floor(S.t * (k < 0.35 ? 12 : 5)) % 2, n = a.left || a.need;
      c.fillStyle = 'rgba(4,16,48,.86)'; c.fillRect(0, y, G.W, h);
      c.fillStyle = blink ? '#5ee7ff' : '#1f8bff'; c.fillRect(0, y, G.W, 1); c.fillRect(0, y + h, G.W, 1);
      G.big(c, '막아라!', 40, y + 12, { size: 12, color: blink ? 'blue' : 'white' });
      G.text(c, '파란 글자를 안 틀리고 치기', 78, y + 12, { valign: 'm', color: '#e0fbff' });
      const w = Math.min(15, Math.floor(130 / n)), gx = 392 - n * w;
      for (let i = 0; i < n; i++) {
        const on = i < S.guard;
        c.fillStyle = '#05040f'; c.fillRect(gx + i * w, y + 6, w - 1, 13);
        c.fillStyle = on ? '#5ee7ff' : '#24305e'; c.fillRect(gx + 1 + i * w, y + 7, w - 3, 11);
        if (on) { c.fillStyle = '#ffffff'; c.fillRect(gx + 1 + i * w, y + 7, w - 3, 2); }
      }
      G.bar(c, 8, y + 23, 384, 3, k, k < 0.35 ? ['#ffd0c0', '#ff4a4a', '#8a0a1e'] : ['#ffffff', '#ffe14a', '#e08a00'], { bg: '#0a1230' });
      return;
    }
    if (a.st === 'stagger' && S.phase === 'fight' && a.t > 1.1) {
      const k = clamp(1 - a.t / a.dur, 0, 1);
      c.fillStyle = 'rgba(48,32,0,.82)'; c.fillRect(100, y, 200, h - 4);
      G.big(c, '약점 시간! 피해 2배', 200, y + 10, { size: 12, color: Math.floor(S.t * 8) % 2 ? 'gold' : 'white' });
      G.bar(c, 108, y + 19, 184, 3, k, ['#ffffff', '#ffe14a', '#e08a00'], { bg: '#2a1c00' });
      return;
    }
    if (S.banner && S.banner.t > 0) {
      const al = Math.min(1, S.banner.t * 3);
      c.save(); c.globalAlpha = al * 0.86; c.fillStyle = { red: '#40081a', gold: '#3a2600' }[S.banner.col] || '#081a40'; c.fillRect(0, y + 2, G.W, 22); c.restore();
      G.big(c, S.banner.txt, 200, y + 13, { size: 12, color: S.banner.col, alpha: al });
    }
  }
  function drawHud(c) {
    const b = bossDef();
    S.shownHp = lerp(S.shownHp, S.hp, 0.08);
    S.shownPhp = lerp(S.shownPhp, S.php, 0.1);
    /* 보스 체력 */
    const bx = 128, bw = 264, blink = Math.floor(S.t * 6) % 2;
    G.life(c, bx, 24, bw, 11, S.hp / S.maxHp, S.shownHp / S.maxHp, ['#ffffff', b.fx[1], b.fx[2], b.fx[2], b.fx[3]], { bg: '#240a14', marks: [0.33, 0.66] });
    G.tag(c, b.name, bx - 3, 4, { trim: b.fx[2] });
    G.num(c, fmt(S.hp), bx + bw, 12, { align: 'r', valign: 'm', color: '#f6ecd2' });
    if (S.say && S.say.t > 0) {
      const txt = S.say.txt.slice(0, Math.floor(S.say.a * 26));
      if (txt) G.text(c, '“' + txt + (txt.length === S.say.txt.length ? '”' : ''), bx - 2, 47, { valign: 'm', color: b.fx[1], alpha: Math.min(1, S.say.t * 4) });
    }
    /* 내 체력 */
    const low = S.php <= 30;
    G.pane(c, 6, 6, 30, 30, { rim: low && blink ? 'steel' : 'brass' });
    drawFace(c, S.fighter, 6, 6, 30);
    G.life(c, 45, 24, 68, 11, S.php / 100, S.shownPhp / 100, low ? (blink ? G.HP.hit : G.HP.low) : ['#f0ffe0', '#a8ec7a', '#5cc450', '#2f8f3a', '#1a5a28'], { bg: '#142416' });
    G.tag(c, fighter().name, 42, 4, { trim: fighter().color });
    G.text(c, '피해', 6, 47, { valign: 'm', color: '#e6d6ac' });
    G.num(c, fmt(S.dmg), 32, 47, { valign: 'm', color: '#ffc93a' });
    if (S.stats.combo >= 3 && S.atk.st !== 'windup') {
      const hot = S.stats.combo >= 50, y = S.atk.st === 'stagger' || (S.banner && S.banner.t > 0) ? 100 : 70;
      G.num(c, S.stats.combo, 8, y, { valign: 'm', size: 24, bold: true, ow: 2, color: hot ? '#ffe14a' : '#ffffff' });
      G.tag(c, `콤보 · 위력 +${Math.min(100, S.stats.combo)}%`, 6, y + 13, { color: hot ? '#ffc93a' : '#f6ecd2' });
    }
    drawBand(c);
  }
  /* 끝난 뒤: 이번 판이 공동 보스에게 준 피해 */
  function drawShare(c) {
    const w = S.week, t = S.phaseT - 1.1;
    if (!w || t <= 0) return;
    const a = clamp(1 - w.dmg / w.max, 0, 1), b = clamp(1 - (w.dmg + S.dmg) / w.max, 0, 1), k = clamp((t - 0.3) / 0.8, 0, 1), now = lerp(a, b, k);
    const y = S.phase === 'lose' ? 116 : 178; /* 이긴 사람의 자세도, 쓰러진 사람도 가리지 않는 자리 */
    c.save(); c.globalAlpha = Math.min(1, t * 5);
    c.fillStyle = 'rgba(6,4,18,.88)'; c.fillRect(70, y, 260, 42);
    c.fillStyle = bossDef().fx[2]; c.fillRect(70, y, 260, 1); c.fillRect(70, y + 41, 260, 1);
    G.text(c, '이번 주 공동 보스의 남은 체력', 80, y + 11, { valign: 'm', color: '#e6c8ff' });
    G.num(c, (now * 100).toFixed(1) + '%', 320, y + 11, { align: 'r', valign: 'm', color: '#fff7a8' });
    G.bar(c, 80, y + 22, 240, 6, a, ['#fff', '#ffd0a0', '#c06030'], { bg: '#200a20' });
    G.bar(c, 80, y + 22, 240, 6, now, [bossDef().fx[1], bossDef().fx[2], bossDef().fx[3]], { bg: 'rgba(0,0,0,0)', frame: 'rgba(0,0,0,0)' });
    G.text(c, b <= 0 ? '우리가 공동 보스를 쓰러뜨렸어요!' : `내가 ${fmt(S.dmg)}만큼 깎았어요!`, 200, y + 35, { align: 'c', valign: 'm', color: '#9dff6a' });
    c.restore();
  }

  function drawSelect(c) {
    if (!S.boss) { c.fillStyle = '#0a0918'; c.fillRect(0, 0, G.W, G.H); G.text(c, '보스를 불러오는 중…', 200, 112, { align: 'c', valign: 'm' }); return; }
    /* 위: 책꽂이 뒤에서 내려다보는 보스와, 책꽂이 위에 선 격투가 */
    drawBg(c);
    c.fillStyle = 'rgba(6,4,18,.34)'; c.fillRect(0, 0, G.W, G.H);
    drawMotes(c, S.t);
    const TOP = 118, SF = 190 + Math.round(Math.sin(S.t * 1.6) * 2), X = 56, f = fighter(), B = bossDef();
    for (const d of [-40, 40]) G.fxFrame(c, bossFx(), 'aura', (Math.floor(S.t * 9) + (d > 0 ? 2 : 0)) % 4, BX + 8 + d, TOP + 14, { alpha: 0.5, flip: d > 0 });
    G.frame(c, bossSheet(), Math.floor(S.t * 2) % 2, BX + 8, SF - (bossDef().lift || 0)); /* 키가 작은 보스는 얼굴이 책꽂이에 가리지 않게 올린다 */
    /* 공동 보스의 체력 */
    const w = S.week, left = Math.max(0, 1 - w.dmg / w.max);
    G.tag(c, `이번 주 공동 보스 ${B.name}`, 393, 4, { align: 'r', trim: B.fx[2] });
    G.life(c, 232, 24, 158, 8, left, 0, [B.fx[0], B.fx[1], B.fx[2], B.fx[2], B.fx[3]], { bg: '#1c0f26', marks: [1 / 3, 2 / 3] });
    G.text(c, left <= 0 ? '물리쳤어요!' : `남은 체력 ${left >= 0.1 ? Math.round(left * 100) : (left * 100).toFixed(1)}%`, 226, 29, { align: 'r', valign: 'm', color: '#fff7a8' });
    /* 고른 격투가가 몸을 푸는 모습: 숨 고르기 네 칸 뒤에 배운 기술을 차례로 */
    const seq = [...F.IDLE, ...f.combo.flatMap((mv) => [mv[0], mv[1]]), F.IDLE[0], ...f.fin.b.slice(0, 2), F.POSE, F.POSE, F.POSE];
    if (G.img.rd_case) c.drawImage(G.img.rd_case, 0, G.H - 108);
    G.ellipse(c, X, TOP, 24, 2, 'rgba(0,0,0,.45)');
    G.frame(c, G.sheets[S.fighter], seq[Math.floor(S.t * 5) % seq.length], X, TOP);
    const down = Math.floor(S.t * 2.5) % 2;
    for (const [d, x] of [[-1, 15], [1, 107]]) { G.arrowKey(c, x, 70, d, down); S.hit.push({ x: x - 15, y: 62, w: 30, h: 38, f: () => swap(d) }); }
    S.hit.push({ x: X - 30, y: 6, w: 60, h: 110, f: () => swap(1) });
    /* 이름과 특기 */
    G.pane(c, 124, 57, 96, 49);
    G.text(c, f.name, 129, 66, { valign: 'm', color: f.color, bold: true });
    G.text(c, f.style, 216, 66, { align: 'r', valign: 'm', color: '#f6ecd2' });
    c.fillStyle = '#3a3540'; c.fillRect(127, 74, 90, 1);
    G.text(c, '특기', 129, 83, { valign: 'm', color: '#b9b0a6' });
    G.text(c, f.raid.n, 216, 83, { align: 'r', valign: 'm', color: '#ffcf4a', bold: true });
    G.text(c, f.raid.t, 129, 98, { valign: 'm', color: '#f6ecd2' });
    /* 책꽂이의 책: 고른 책은 앞으로 뽑혀 나온다 */
    const im = G.img.rd_books, at = (i) => 11 + i * 27, y = G.H - 7 - 96;
    TEXTS.long.forEach((_, i) => {
      if (im && i !== S.text) { c.drawImage(im, i * 26, 0, 26, 96, at(i), y, 26, 96); c.fillStyle = 'rgba(14,8,7,.14)'; c.fillRect(at(i), y, 26, 96); }
      S.hit.push({ x: at(i), y, w: 27, h: 100, f: () => { if (S.text === i) start(); else takeBook(i); } });
    });
    if (im) {
      const q = clamp((S.t - (S.pickT || 0)) * 6, 0, 1), up = Math.round(9 * (1 - (1 - q) * (1 - q))), x = at(S.text);
      c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(x + 4, y - up + 6, 28, 95 + up - 5);
      /* 책의 진짜 윗선을 따라 금테를 두른다 */
      const h = BOOK_H[S.text] || 96, ty = y + 96 - h - up;
      c.fillStyle = '#140b08'; c.fillRect(x - 3, ty - 3, 32, h + 6);
      c.fillStyle = Math.floor(S.t * 5) % 2 ? '#fff3b8' : '#ffcf4a'; c.fillRect(x - 2, ty - 2, 30, h + 4);
      c.fillStyle = '#140b08'; c.fillRect(x - 1, ty - 1, 28, h + 2);
      c.drawImage(im, S.text * 26, 96 - h, 26, h, x, ty, 26, h);
    }
  }
  /* 책등의 높이 (assets/raid/books.png, 아래를 맞추어 꽂는다) */
  const BOOK_H = [96, 96, 96, 85, 96, 85, 96, 96, 96, 96, 93, 93, 86, 81];
  function takeBook(i) { S.text = i; S.pickT = S.t; Sound.sfx.move(); renderPanel(); }
  function swap(d) {
    const i = FIGHTER_IDS.indexOf(S.fighter);
    S.fighter = FIGHTER_IDS[(i + d + 4) % 4];
    Sound.sfx.move();
  }

  /* 로비 카드 미리보기 */
  let pv = null;
  function preview(c, t, w, h) {
    if (!pv) pv = { nums: [], last: 0, hits: 0 };
    const fl = Math.max(h - 18, 158); /* 작은 화면에서는 허리 위만 보인다 */
    c.save(); c.translate(0, fl - 206); Stage.draw(c, 'library', Math.round((w - 448) / 2) - 10, { t }); c.restore();
    c.fillStyle = 'rgba(10,0,20,.15)'; c.fillRect(0, 0, w, h);
    const sh = G.sheets.otar, fs = G.sheets.hanbit;
    const bx = w - 32, px = Math.max(33, w - 142);
    const beat = Math.floor(t * 4);
    const hurt = beat !== pv.last;
    if (hurt) { pv.last = beat; pv.hits++; pv.nums.push({ x: bx - 22 + (pv.hits * 13) % 30, y: fl - 84, t: 0, n: 20 + (pv.hits * 37) % 60 }); }
    const rim = STAGES.library.rim, bf = (t * 4) % 1 < 0.2 ? 4 : 32 + Math.floor(t * 7) % 8;
    Juice.shadow(c, sh, bf, bx, fl, 0, { w: 50, len: 0.13 });
    Juice.actor(c, sh, bf, bx, fl, { rim });
    const list = FIGHTERS.hanbit.combo.filter((m) => m[2] > 70), mv = list[pv.hits % list.length], u = (t * 4) % 1; /* 화면에 다 보이는 높은 기술만 */
    Juice.shadow(c, fs, u < 0.22 ? mv[0] : mv[1], px, fl, 0, { w: 20 });
    Juice.actor(c, fs, u < 0.22 ? mv[0] : mv[1], px + (u < 0.22 ? 0 : stepIn('hanbit', mv[1]) >> 1), fl, { rim, reach: u < 0.22 ? 1 : u < 0.3 ? 0.75 : u < 0.42 ? 1.12 : 1 });
    G.fxFrame(c, 'fx_wind', pv.hits % 5 === 4 ? 'heavy' : 'light', Math.min(3, Math.floor(u * 4.5)), bx - 36 + (pv.hits % 3) * 6, fl - mv[2]);
    pv.nums = pv.nums.filter((n) => n.t < 0.5);
    for (const n of pv.nums) {
      n.t += 1 / 60;
      G.text(c, n.n, n.x, n.y - n.t * 30, { align: 'c', valign: 'm', color: '#fff7a8', alpha: 1 - n.t / 0.5 });
    }
    G.bar(c, 26, 8, w - 36, 5, 0.62 + Math.sin(t * 0.3) * 0.05, ['#e6c8ff', '#b06aff', '#6a2ad0'], { bg: '#200a20' });
  }

  return {
    id: 'raid',
    preview,
    autoPause: true,
    howto: ['글을 치면 <b>글자마다 보스를 때려요</b>', '<b>금색 낱말</b>을 안 틀리고 치면 급소 공격!', '보스가 기를 모으면 <b class="b">파란 글자</b>를 안 틀리고 쳐서 막아요', '막으면 <b>약점 시간</b>, 피해가 2배예요'],
    playing() { return !!S && S.phase !== 'select'; },
    stats() { return S ? S.stats : null; },
    photo(c) { const up = S.phase !== 'lose'; c.translate((up ? 40 : 34) - Math.round(S.x), (up ? 118 : 70) - FLOOR); drawBg(c); drawBoss(c); drawFighter(c); },
    flyTo() { return S && S.phase === 'fight' ? (S.atk.st === 'windup' ? [S.x + 34, FLOOR - 62] : [BX - 54, FLOOR - 66]) : null; },
    init(o) {
      S = { phase: 'select', t: 0, fighter: 'hanbit', text: 0, hit: [], st: null, wrongT: 0, boss: null, week: null, anim: null, banim: null, atk: { st: 'wait' } };
      S.opts = o;
      if (o.retry && o.last) Object.assign(S, o.last);
      const cur = S;
      Store.myBest('raid').then((b) => { if (S === cur) { S.best = b; if (S.phase === 'select') renderPanel(); } });
      loadBoss().then(() => { if (S === cur && o.retry && o.last && S.phase === 'select') start(); });
      Sound.music.play(SONGS.lobby, 0);
      renderPanel();
      Play.touch(() => (S && S.phase === 'select' ? S.hit : null));
    },
    onKey(e) {
      if (S.phase !== 'select' || !S.boss) return false;
      const n = TEXTS.long.length, d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (d) { takeBook((S.text + d + n) % n); return true; }
      if (e.key === ' ' || e.key === 'Tab' || e.key === 'ArrowDown') { swap(1); return true; }
      if (e.key === 'ArrowUp') { swap(-1); return true; }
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
      if (S.say && S.say.t > 0) { S.say.t -= dt; S.say.a += dt; }
      if (S.hopT > 0) S.hopT -= dt;
      if (S.brace > 0) S.brace -= dt;
      if (S.cock > 0) S.cock -= dt;
      if (S.trail) {
        /* 달려들고 물러나기 (시작할 때는 화면 밖에서 뛰어 들어온다) */
        const d = S.tx - S.x, v = (S.phase === 'intro' ? 190 : 420) * dt;
        if (Math.abs(d) > v) { S.x += Math.sign(d) * v; if (S.phase === 'fight') S.trail.push({ x: Math.round(S.x), f: d > 0 ? F.RUN[Math.floor(S.t * 15) % 4] : F.WALK, t: 0 }); }
        else if (S.x !== S.tx) { S.x = S.tx; if (S.phase === 'intro') S.anim = { f: F.POSE, t: 0.66 }; }
        for (const q of S.trail) q.t += dt;
        S.trail = S.trail.filter((q) => q.t < 0.16);
      }
      if (S.phase === 'select') return;
      S.phaseT += dt;
      if (S.phase === 'intro') {
        if (!S.rewrapped && S.phaseT > 0.1) {
          S.rewrapped = true;
          const b = lineBox();
          if (`${Math.round(b.w)}/${b.px}` !== S.box) { layoutLines(); fillHp(); setLine(); Typer.lock(true); renderPanel(); G.fit(); }
        }
        if (S.phaseT > 1.45 && !S.called) { S.called = true; Sound.announce('fight'); }
        if (S.phaseT > 2.2) { S.phase = 'fight'; Typer.lock(false); Typer.focus(); Sound.sfx.go(); say('start'); }
        return;
      }
      if (S.phase === 'win' || S.phase === 'lose' || S.phase === 'timeup') {
        if (S.phase === 'win' && Math.random() < 0.3) G.P.burst(BX + rand(-40, 30), FLOOR - rand(20, 120), { n: 4, cols: bossDef().fx, max: 120 });
        if (S.phaseT > 3.8 && !S.done) { S.done = true; results(); }
        return;
      }
      /* 보스 공격 주기 */
      const a = S.atk;
      a.t += dt;
      /* 느리게 치는 학생에게는 공격을 드물고 길게, 막기 글자 수도 그만큼 적게.
         첫 줄을 마치기 전에는 지금 줄의 빠르기를 쓴다 */
      const live = S.li === 0 && a.st === 'wait' && a.t >= a.next ? liveKpm() : 0;
      const pace = clamp(live > 0 ? live : S.paceKpm, 28, 400), k = 150 / pace;
      if (a.st === 'wait' && a.t >= a.next) {
        /* 평소 빠르기로 치면 slack배만큼 여유가 남는 글자 수와 시간. 화가 날수록 여유가 줄어든다 */
        const per = (S.kpg || 2.5) / (pace / 60), slack = SLACK[S.enrage], base = [7.2, 7, 6.6][S.enrage];
        const need = clamp(Math.round(base / (per * slack)), 3, 11), line = S.lines[S.li] || '';
        const rest = [...line.slice(S.st ? S.st.prog : 0)].filter((x) => x !== ' ').length;
        /* 줄이 거의 끝났으면 다음 줄에서 시작한다 */
        if (rest >= Math.min(need, 4) || a.t > a.next + 6) {
          S.atk = { st: 'windup', t: 0, dur: clamp(Math.min(need, Math.max(rest, 1)) * per * slack, 3, 18), need };
          aimGuard();
          Sound.sfx.charge(); Sound.sfx.roar();
          S.tx = PX + 22;
        }
      } else if (a.st === 'windup' && a.t >= a.dur) bossStrike();
      else if (a.st === 'strike' && a.t >= 0.9) S.atk = { st: 'wait', t: 0, next: WAIT[S.enrage] * clamp(k, 0.7, 2) + rand(-1, 1) };
      else if (a.st === 'stagger' && a.t >= a.dur) { S.atk = { st: 'wait', t: 0, next: WAIT[S.enrage] * clamp(k, 0.7, 2) + rand(0, 2) }; renderPanel(); }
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
      drawMotes(c, S.t);
      Juice.drawLights(c, FLOOR);
      if (S.phase === 'intro') drawName(c);
      drawBoss(c);
      drawFighter(c);
      G.P.draw(c);
      drawHud(c);
      if (S.phase === 'intro') {
        c.fillStyle = 'rgba(6,4,18,.8)'; c.fillRect(0, 208, G.W, 16);
        G.text(c, `「${TEXTS.long[S.text].title}」 ${S.lines.length}줄을 끝까지!`, 200, 216, { align: 'c', valign: 'm', color: '#fff' });
        if (S.phaseT > 1.4) G.big(c, 'FIGHT!', 168, 112, { size: 24, color: 'red', scale: 1 + Math.max(0, 1.55 - S.phaseT) * 5 });
      }
      if (S.phase === 'win' && !Juice.zoomed()) { if (S.downT == null) S.downT = S.t; G.big(c, 'BOSS DOWN!', 200, 84, { size: 36, color: 'gold', scale: 1 + Math.max(0, 0.3 - S.t + S.downT) * 2 }); }
      if (S.phase === 'lose') G.big(c, 'K.O.', 200, 84, { size: 36, color: 'red' });
      if (S.phase === 'timeup') G.big(c, '끝까지 버텼다!', 200, 84, { size: 24, color: 'blue' });
      if (['win', 'lose', 'timeup'].includes(S.phase)) drawShare(c);
    },
    destroy() {
      $('#type-panel').onclick = null;
      S = null;
    },
  };
})();

/* 타자 격투: 낱말(공격) → 짧은글(필살기) → 긴글(초필살기)을 이어 치는 1:1 대전. 3판 2선승
   필살기 글을 치는 동안 손끝에 기가 모이고(그동안 맞아도 절반만 아프다), 다 치면 날아간다 */
'use strict';
const Fight = (() => {
  const FLOOR = 206;
  const HOME = [142, 258];
  const BACK = 112;     /* 필살기를 모을 때 물러나는 자리 */
  const CUT = 1.5;      /* 초필살기 컷신 길이 */
  const CHARGE = 0.9;   /* 기 모으기 길이 */
  const ROUND_T = 90;
  /* 순위표가 번호로 묶이므로 '입문'은 뒤에 붙이고, 화면에는 쉬운 차례(LV_ORDER)로 보여 준다
     atk: 내 공격이 먹히는 정도. 천천히 치는 학생의 대결이 너무 길어지지 않게 쉬운 상대일수록 크다
     need: 상대가 초필살기에서 풀려나기 전에 글을 다 치려면 필요한 빠르기(타/분). 센 상대일수록 빨리 풀려난다 */
  const CPU_LV = [
    { name: '초급', interval: [3.8, 5.0], windup: 1.7, dmg: 16, atk: 1.12, guard: 0.05, powRate: 3.5, words: 1, need: 60 },
    { name: '중급', interval: [2.8, 3.8], windup: 1.3, dmg: 18, atk: 1, guard: 0.12, powRate: 5, words: 2, need: 95 },
    { name: '고급', interval: [2.0, 2.8], windup: 1.05, dmg: 22, atk: 1, guard: 0.2, powRate: 7, words: 3, need: 150 },
    { name: '입문', interval: [6.6, 8.4], windup: 2.8, dmg: 10, atk: 1.35, guard: 0, powRate: 2, words: 0, need: 0 },
  ];
  const LV_ORDER = [3, 0, 1, 2], LV_NEED = { 3: 0, 0: 70, 1: 130, 2: 210 };
  /* 내 최고 기록에 맞는 상대 */
  function recommended() {
    let r = 3;
    if (S.best) for (const i of LV_ORDER) if (S.best * 0.85 >= LV_NEED[i]) r = i;
    return r;
  }
  let S = null;
  /* 체력과 이긴 판으로 본 형세(-1 밀림 ~ 1 앞섬). 내가 앞서면 상대가 매서워지고 밀리면 느슨해져서, 마지막까지 팽팽하다 */
  const lead = () => clamp((S.p1.wins - S.cpu.wins) * 0.4 + (S.p1.hp - S.cpu.hp) / 100, -1, 1);
  const cpuGap = () => rand(...S.lv.interval) * (1 - 0.25 * lead()) * (S.rage ? 0.8 : 1);
  const cpuDmg = () => S.lv.dmg * (1 + 0.2 * lead());
  const might = () => def(S.p1).dmg * S.lv.atk;

  /* ---------- 글 고르기 ---------- */
  function superTexts() {
    const out = TEXTS.finish.slice();
    for (const x of TEXTS.long) {
      for (const s of splitSentences(x.t)) if (s.length >= 10 && s.length <= 34) out.push(s);
    }
    return out;
  }
  /* 초필살기 글: 이 학생 빠르기로 17초쯤에 칠 수 있는 길이에서 고른다 (느린 학생은 짧은 글).
     한 대결에서 같은 글은 되도록 다시 내지 않는다 */
  function pickSuper() {
    const budget = Math.max(20, ((S.stats.live() || 60) / 60) * 17);
    const far = (t) => Math.abs(Hangul.keysOf(t) - budget);
    /* 두 줄이 되면 칸이 커지면서 무대가 줄어든다. 창과 글씨 크기에 맞춰 한 줄에 들어가는 글만 고른다 */
    const p = $('#type-panel'), cs = getComputedStyle(p), w = p.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 4;
    const px = 12 * (parseFloat(getComputedStyle(p).getPropertyValue('--fs')) || 2) + (Settings.get('big') ? 12 : 0);
    const fresh = S.supers.filter((t) => !S.usedSupers.includes(t)), one = fresh.filter((t) => lineWidth(t, px) <= w);
    const left = (one.length > 5 ? one : fresh).sort((a, b) => far(a) - far(b));
    const t = pick(left.slice(0, 7));
    S.usedSupers.push(t);
    return t;
  }
  /* 낱말은 미리 줄을 세워 다음 낱말을 보여 준다. 자주 틀린 글자가 든 낱말을 사이사이에 끼운다 */
  function nextWord() {
    if (S.queue.length < 3) {
      const q = shuffle(S.words).filter((w) => !S.queue.includes(w) && w !== S.lastWord).slice(0, 12);
      Coach.weakWords(S.words, 3).forEach((w, i) => { if (!q.includes(w) && !S.queue.includes(w)) q.splice(2 + i * 4, 0, w); });
      S.queue.push(...q);
    }
    S.lastWord = S.queue.shift();
    return S.lastWord;
  }
  /* 필살기 글: 이 학생 빠르기로 11초쯤에 칠 수 있는 것. 천천히 치면 네 글자 사자성어, 빨라질수록 긴 속담이 나온다.
     길이가 비슷한 것끼리는 섞고, 한 대결에서 같은 글은 되도록 다시 내지 않는다 */
  function pickSpecial() {
    const budget = clamp(((S.stats.live() || 60) / 60) * 11, 9, 47);
    const far = (t) => Math.round(Math.abs(Hangul.keysOf(t) - budget) / 3);
    const fresh = S.specialTexts.filter((t) => !S.usedSpecials.includes(t));
    const t = pick(shuffle(fresh.length > 9 ? fresh : S.specialTexts).sort((a, b) => far(a) - far(b)).slice(0, 9));
    S.usedSpecials.push(t);
    return t;
  }

  /* ---------- 선수 ---------- */
  function mkF(id, side) {
    return { id, side, x: HOME[side], hp: 100, shownHp: 100, pow: 0, f: F.IDLE[0], anim: null, dx: 0, push: 0, wins: 0, flash: 0, sm: 0, hop: 0, hopT: 0, held: null };
  }
  const def = (p) => p.alt || FIGHTERS[p.id];
  const look = (p) => skinSheet(p.id, p.skin);
  /* ---------- 도장 깨기 ----------
     선수마다 다른 세 사람을 차례로 꺾고 나면 자기 그림자와 겨룬다. n은 지금 몇 번째 상대인지, c는 끝까지 간 횟수.
     끝까지 가면 이야기의 끝을 보고 새 옷을 얻는다 (한 번이면 다른 색 옷, 두 번이면 그림자 옷). 이 기기에만 적어 둔다 */
  const tourKey = () => `ftt_${Store.user ? Store.user.pid : 'x'}`;
  const tourOf = (id) => Object.assign({ n: 0, c: 0, skin: 0 }, (LS.get(tourKey(), {}) || {})[id]);
  function setTour(id, o) { const all = LS.get(tourKey(), {}) || {}; all[id] = Object.assign(tourOf(id), o); LS.set(tourKey(), all); }
  const ladder = (id) => { const i = FIGHTER_IDS.indexOf(id); return [1, 2, 3].map((k) => FIGHTER_IDS[(i + k) % 4]).concat('shadow'); };
  const nextFoe = (id) => { const x = ladder(id)[tourOf(id).n]; return x === 'shadow' ? `그림자 ${FIGHTERS[id].name}` : FIGHTERS[x].name; };
  const wear = (id) => Math.min(tourOf(id).skin, Math.min(2, tourOf(id).c));
  const foe = (p) => (p.side === 0 ? S.cpu : S.p1);

  /* sm: 이 칸으로 바뀔 때 뒤로 색 잔상을 남긴다 (칸 사이가 이어져 보이게) */
  function setAnim(p, seq) { p.anim = { seq, i: 0, t: seq[0].t }; p.f = seq[0].f; p.ft = 0; p.sm = seq[0].sm ? SM : 0; if (seq[0].fn) seq[0].fn(); }
  function stepAnim(p, dt) {
    if (!p.anim) return;
    p.anim.t -= dt; p.ft += dt;
    while (p.anim && p.anim.t <= 0) {
      p.anim.i++;
      if (p.anim.i >= p.anim.seq.length) { p.anim = null; break; }
      const s = p.anim.seq[p.anim.i];
      p.f = s.f; p.ft = 0; p.anim.t += s.t; p.sm = s.sm ? SM : 0;
      if (s.fn) s.fn();
    }
  }

  /* 때리기: 준비 칸을 스치듯 보여 주고 때리는 칸으로. mv = [준비 칸, 때리는 칸, 높이, 뛰는 높이]. pre가 0이면 곧바로 때린다 */
  const SM = 0.08, HOP = 0.32;
  function strike(p, mv, t, pre, big) {
    const w = (def(p).sw || {})[mv[1]];
    setAnim(p, [...(pre ? [{ f: mv[0], t: pre }] : []), { f: mv[1], t, sm: 1, hit: 1, fn: () => { if (w) Juice.swoosh(p, w[0], w[1], w[2], FX[def(p).fx], big); } }, ...(big ? [{ f: mv[0], t: 0.07 }] : [])]);
    if (mv[3]) { p.hop = mv[3]; p.hopT = HOP; }
    p.step = stepIn(p.id, mv[1]); p.stepT = (pre || 0) + t;
  }
  /* 다음 글자를 기다리는 자세: 다음 기술의 준비 칸 (빙글 도는 순간에 멈춰 서지는 않게) */
  function ready(p, n) { const f = def(p), a = f.combo[n % f.combo.length][0]; return a === f.spin ? F.PA : a; }
  /* 몸의 탄력: 때리는 순간 팔다리가 튀어 나갔다 되돌아오고, 맞으면 허리가 꺾이고, 뛰고 내릴 때 눌린다 */
  function spring(p) {
    const s = p.anim && p.anim.seq[p.anim.i], t = p.ft || 0, o = { reach: 1, sy: 1, lean: 0 };
    if (s && s.hit) {
      const w = (def(p).sw || {})[p.f];
      o.up = !!w && w[0] === 'up' && w[1] < 40;
      o.reach = t < 0.02 ? 0.7 : t < 0.055 ? 1.13 : t < 0.09 ? 1.05 : 1;
      if (!o.up) o.lean = t < 0.02 ? -3 : t < 0.07 ? 3 : 1;
    } else if (p.anim && (p.f === F.HIT || p.f === F.GUT || p.f === F.HEAVY)) { o.lean = -Math.round(7 * Math.max(0, 1 - t / 0.17)); if (t < 0.035) o.sy = 0.96; }
    else if (p.anim && p.f === F.GUARD) o.lean = -Math.round(4 * Math.max(0, 1 - t / 0.14));
    else if (p.anim && p.f === F.DOWN && !p.held) o.sy = t < 0.04 ? 0.8 : t < 0.09 ? 1.1 : 1;
    if (p.hopT > 0) { const u = 1 - p.hopT / HOP; o.sy *= u < 0.12 ? 0.93 : u < 0.5 ? 1.05 : 1; }
    if (p.land > 0) o.sy *= p.land > 0.06 ? 0.9 : 0.95;
    return o;
  }
  /* 맞은 자세: 센 공격은 넘어졌다가 일어나고, 낮은 공격은 배를, 높은 공격은 얼굴을 맞는다 */
  const lying = (p) => !!p.anim && p.f === F.DOWN;
  function reel(p, y, o = {}) {
    if (o.slam) return [{ f: F.DOWN, t: 0.4 }, { f: F.RISE, t: 0.2 }];
    if (o.heavy) return [{ f: F.HEAVY, t: 0.4 }, { f: F.DOWN, t: 0.42 }, { f: F.RISE, t: 0.22 }];
    if (o.big) return [{ f: F.HEAVY, t: 0.34 }, { f: F.RISE, t: 0.16 }];
    return [...(lying(p) ? [{ f: F.RISE, t: 0.08 }] : []), { f: y < 66 ? F.GUT : F.HIT, t: o.t || 0.3 }];
  }

  /* 씨름 들배지기: 상대를 머리 위로 번쩍 들었다가 앞으로 메친다. 들린 동안은 무엇을 하고 있었든 들린 모습이 먼저다 */
  const TOSS = [0.1, 0.24, 0.34]; /* 다 들어 올린 때, 메치기 시작, 바닥에 닿는 때(초) */
  function toss(a, d) {
    const mv = def(a).fin.l;
    d.held = { t: 0, by: a };
    setAnim(a, [{ f: mv[0], t: 0.05 }, { f: mv[1], t: 0.21, sm: 1 }, { f: def(a).fin.s[1], t: 0.26, sm: 1 }]);
  }
  /* 들린 사람의 자리: [x, 바닥에서 뜬 높이] */
  function carried(p) {
    const { t, by } = p.held, x0 = p.x + p.dx, x1 = by.x + by.dx + (by.side === 0 ? 6 : -6);
    if (t < TOSS[1]) { const u = ease.outCubic(clamp(t / TOSS[0], 0, 1)); return [Math.round(lerp(x0, x1, u)), Math.round(u * 98)]; }
    const u = clamp((t - TOSS[1]) / (TOSS[2] - TOSS[1]), 0, 1);
    return [Math.round(lerp(x1, x0, u)), Math.round((1 - u * u) * 98)];
  }

  /* ---------- 입력 ---------- */
  function setTarget(kind) {
    S.kind = kind;
    let t, o;
    if (kind === 'word') { t = nextWord(); o = { submit: 'keys', keys: [' ', 'Enter'] }; }
    else if (kind === 'special') { t = pickSpecial(); S.chargeV = 0; o = { submit: 'auto', keys: ['Enter'], allowErrors: true }; }
    else { t = pickSuper(); o = { submit: 'auto', keys: ['Enter'], allowErrors: true }; }
    S.target = t;
    S.errs = 0;
    Typer.set(t, o, typerHooks({
      progress(st) { S.st = st; S.cock = 0.6; renderPanel(); },
      char(i, ch) { if (S.kind === 'super') superHit(ch); else if (S.kind === 'special') gather(ch, i); else jab(ch); },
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
      const rush = 1 + Math.min(10, S.stats.combo) * 0.04;
      p1Attack('word', (2 + res.keys * 0.45) * might() * (clean ? rush : 0.5), res.keys);
      S.p1.pow = Math.min(100, S.p1.pow + res.keys * 1.5 * f.pow);
      if (S.chain >= f.chain) { S.chain = 0; setTarget('special'); S.banner = { t: 1.2, wait: afterCounter(), txt: '필살기 찬스!', sub: f.special }; Sound.sfx.charge(); return; }
      setTarget('word');
    } else if (S.kind === 'special') {
      const acc = res.okChars / Math.max(1, res.chars);
      const ok = acc >= 0.7;
      p1Attack(ok ? 'special' : 'word', ok ? (10 + res.keys * 0.55) * might() * f.sp * acc : 4, res.keys, acc);
      S.p1.pow = Math.min(100, S.p1.pow + 25 * f.pow);
      if (ok) S.specialsN++;
      setTarget('word');
    } else {
      superFinish(true, res);
    }
  }

  /* 낱말은 한 글자마다 바짝 붙어 가벼운 한 대. 글자마다 다른 기술이 차례로 나가고, 마지막 한 방은 Space에서 터진다 */
  function jab(ch) {
    if (S.phase !== 'fight' || S.freeze) return;
    const f = def(S.p1), p = S.cpu, n = S.jabs++, mv = f.combo[n % f.combo.length], y = mv[2];
    S.near = 1.1;
    /* 글쇠를 누르는 동안 이미 준비 자세를 잡고 있으므로 바로 때린다. 빙글 도는 기술만 도는 칸을 스친다 */
    strike(S.p1, mv, 0.17, mv[0] === f.spin ? 0.04 : 0);
    Juice.light(p.x + p.dx - 18, FLOOR - y, 40, FX[f.fx][1], 0.55, 0.1);
    const d = 0.15 * Hangul.keysOf(ch) * might();
    p.hp = Math.max(0.5, p.hp - d);
    S.dmgDone += d;
    p.flash = 0.05;
    if (!S.cpuAtk) { setAnim(p, reel(p, y, { t: 0.16 })); p.push = Math.max(p.push, 2); }
    S.hits++; S.hitT = 2.4;
    G.P.fx('fx_' + f.fx, 'light', p.x + p.dx - 20 + rand(-4, 4), FLOOR - y + rand(-5, 5), { life: 0.18, flip: n % 2 === 0 });
    G.shake(1, 0.06);
    Sound.sfx.jab(S.hits);
  }
  /* 필살기 글을 한 글자 칠 때마다 손끝의 기가 자란다 */
  const orbAt = () => [S.p1.x + S.p1.dx + 30, FLOOR - 64];
  function gather(ch, i) {
    if (ch === ' ') return;
    const [x, y] = orbAt(), col = FX[def(S.p1).fx];
    Sound.sfx.letter(i);
    G.P.burst(x, y, { n: 5, cols: [col[0], col[1], '#ffffff'], max: 90, life: 0.25 });
    S.tick = 0.1;
  }

  function trySuper() {
    if (S.phase !== 'fight' || S.kind === 'super' || S.p1.pow < 100) { if (S.p1.pow < 100) Sound.sfx.back(); return; }
    S.p1.pow = 0;
    S.kind = 'super';
    S.superN++;
    S.superT = 0; S.superMax = 1; S.superK = 0; S.superStage = 0;
    S.freeze = true;
    S.cpuAtk = null;
    S.cpu.anim = null;
    S.p1.held = S.cpu.held = null;
    S.banner = null;
    Typer.lock(true);
    /* 1) 기 모으기: 화면이 어두워지고 빛기둥이 솟는다 → 2) 컷신 → 3) 긴 글 치기 → 4) 연타·기술 이름·마무리 일격 */
    S.ougi = { ph: 'charge', t: 0 };
    Sound.sfx.charge();
    G.slowmo(1, 0);
    setAnim(S.p1, [{ f: F.SA, t: 0.5 }, { f: F.UA, t: 99 }]);
    S.hits = 0;
  }
  function startSuperTyping() {
    setTarget('super');
    S.superT = 0;
    S.superHits = 0;
    S.superK = 0;
    S.superStage = 0;
    /* 입문·초급은 이 학생 평소 빠르기보다 느려도 끝낼 수 있게, 중급·고급은 그 실력에 맞는 빠르기라야 끝낼 수 있게 시간을 준다.
       아직 빠르기를 모르면 분당 60타로 본다 */
    const own = S.stats.live() || 60, lv = S.lv.need;
    const need = lv === 0 ? own * 0.6 : lv <= 60 ? Math.min(own * 0.75, lv) : lv;
    S.superMax = clamp(Hangul.keysOf(S.target) / (Math.max(25, need) / 60), 10, 60);
    Typer.lock(false);
    Typer.focus();
  }
  function superHit(ch) {
    if (ch === ' ') return;
    const f = def(S.p1);
    S.hits++;
    S.superHits = (S.superHits || 0) + 1;
    S.stats.hit();
    const d = 0.5 * Hangul.keysOf(ch) * might();
    const p = S.cpu;
    p.hp = Math.max(0.5, p.hp - d);
    p.flash = 0.08;
    const mv = f.combo[S.hits % f.combo.length], h = clamp(mv[2], 40, 96);
    setAnim(S.p1, [{ f: mv[1], t: 0.14, sm: 1 }, { f: F.UA, t: 99 }]);
    /* 맞고 나면 이를 악물고 버틴다. 글이 3분의 2를 넘어가면 더는 자세를 잡지 못한다 */
    setAnim(p, [{ f: S.superStage >= 2 ? F.HEAVY : h < 66 ? F.GUT : F.HIT, t: 0.22 }, { f: S.superStage >= 2 ? F.HIT : S.superStage === 1 ? F.GUARD : F.IDLE[0], t: 99 }]);
    const hx = p.x - 24 + rand(-8, 8), hy = FLOOR - h + rand(-8, 8);
    bolt(S.p1.x + 30, FLOOR - h, hx, hy, FX[f.fx]);
    G.P.fx('fx_' + f.fx, S.hits % 5 === 0 ? 'heavy' : 'light', hx, hy, { life: S.hits % 5 === 0 ? 0.34 : 0.2, flip: S.hits % 2 === 0 });
    if (S.hits % 5 === 0) { G.P.add({ x: p.x - 20, y: FLOOR - 60, type: 'ringx', life: 0.3, r: 6, r2: 40, col: FX[f.fx][2] }); G.hitstop(2); }
    Sound.sfx.hit(0.8);
    if (S.hits % 6 === 1) shout(S.p1); else if (S.hits % 6 === 4) cry(p);
    G.shake(3, 0.1);
    S.dmgDone += d;
  }
  /* 손끝에서 상대에게 꽂히는 기 한 줄기 */
  function bolt(x0, y0, x1, y1, col) {
    const w = 2 + S.superStage;
    G.P.add({ x: x0, y: y0, type: 'fn', life: 0.13, fn: (c, p, k) => {
      const a = lerp(0, 1, Math.min(1, k * 1.6)), b = clamp(k * 2 - 0.9, 0, 1), n = 12;
      for (let i = 0; i <= n; i++) {
        const u = lerp(b, a, i / n), x = Math.round(lerp(x0, x1, u)), y = Math.round(lerp(y0, y1, u) - Math.sin(u * Math.PI) * 7);
        const h = Math.max(1, Math.round(w * (0.5 + i / n)));
        c.fillStyle = col[2]; c.fillRect(x - 5, y - h, 10, h * 2);
        c.fillStyle = i > n - 4 ? '#ffffff' : col[1]; c.fillRect(x - 4, y - Math.ceil(h / 2), 9, h);
      }
    } });
  }
  /* 글의 3분의 1, 3분의 2를 넘을 때마다 기가 한 단계 솟는다 */
  function superStage(n) {
    const f = def(S.p1), col = FX[f.fx], x = S.p1.x, y = FLOOR - 56;
    S.superStage = n;
    G.flash(f.color, 0.35, 5);
    G.shake(5 + n * 2, 0.3);
    for (let i = 0; i <= n; i++) G.P.add({ x, y, type: 'ringx', life: 0.4 + i * 0.12, r: 10, r2: 70 + i * 40, col: col[i % 2 ? 1 : 2] });
    G.P.burst(x, FLOOR - 4, { n: 16 + n * 8, cols: ['#ffffff', col[1], col[2]], max: 200, g: 260, dir: -Math.PI / 2, spread: 1.1, type: 'px', drag: 1 });
    G.P.num(x, FLOOR - 122, n === 1 ? '기가 솟는다!' : '조금만 더!', { big: true, size: 12, color: n === 1 ? 'gold' : 'red', vy: -12, g: 0, life: 0.9, pop: true });
    Sound.sfx.surge(n);
    if (n === 1) chant(0.3); else Sound.crowd('wow', 0.6);
  }
  function superFinish(completed, res) {
    const f = def(S.p1);
    S.kind = 'word';
    Typer.stop();
    let mult = 0, label = f.super;
    if (completed) mult = res ? res.okChars / Math.max(1, res.chars) : 1;
    else {
      /* 시간이 다 돼도 친 만큼(30% 넘게)은 오의가 나간다 */
      const total = Math.max(1, S.target.replace(/ /g, '').length);
      const ratio = clamp((S.superHits || 0) / total, 0, 1);
      if (ratio < 0.3) {
        S.freeze = false;
        G.P.num(200, 80, '초필살기 시간 끝!', { big: true, size: 12, color: 'white', vy: -10, g: 0, life: 1, pop: true });
        setAnim(S.cpu, [{ f: F.IDLE[0], t: 0.1 }]);
        setTarget('word');
        S.cpuNext = S.cpuClock + 2.5;
        return;
      }
      S.superCut++;
      mult = ratio * 0.7;
      label = `${f.super} ${Math.round(ratio * 100)}%`;
    }
    S.freeze = true;
    S.ougi = { ph: 'rush', t: 0, dmg: 26 * might() * mult, label, full: completed, n: 0 };
    Sound.sfx.special();
  }

  /* ---------- 오의 연출 ---------- */
  function ougiStep(dt) {
    const o = S.ougi, p1 = S.p1, cpu = S.cpu, f = def(p1), col = FX[f.fx];
    o.t += dt;
    if (o.ph === 'charge') {
      const k = clamp(o.t / CHARGE, 0, 1);
      G.shake(1 + k * 4, 0.08);
      for (let i = 0; i < 3; i++) {
        const a = rand(0, Math.PI * 2), r = rand(60, 110);
        const tx = p1.x, ty = FLOOR - 56;
        G.P.add({ x: tx + Math.cos(a) * r, y: ty + Math.sin(a) * r * 0.8, vx: -Math.cos(a) * r * 2.6, vy: -Math.sin(a) * r * 2.1, life: 0.36, col: pick([col[0], col[1], col[2], '#ffffff']), s: 2 });
      }
      if (Math.random() < 0.5) G.P.add({ x: p1.x + rand(-14, 14), y: FLOOR - rand(0, 8), vy: -rand(140, 260), life: 0.5, col: pick([col[1], '#ffffff']), s: 1 });
      if (o.t >= CHARGE) {
        S.ougi = null;
        S.cut = { t: CUT, who: p1, s1: false, s2: false };
        G.flash('#ffffff', 1, 4);
        G.shake(8, 0.3);
        Sound.sfx.superFlash();
        speak(p1, 'go', NAME);
        setAnim(p1, [{ f: F.UA, t: 99 }]);
      }
      return;
    }
    if (o.ph === 'rush') {
      /* 순식간에 붙어서 여덟 대 몰아치기 (2배 확대). 배운 기술이 모두 나온다 */
      const tx = cpu.x - 46;
      p1.x = lerp(p1.x, tx, 0.45);
      S.zoom = { x: Math.round((p1.x + cpu.x) / 2), y: FLOOR - 54 };
      const due = Math.floor((o.t - 0.12) / 0.085);
      if (o.t >= 0.12 && o.n < 8 && due >= o.n) {
        const mv = [f.fin.s, f.fin.l, f.fin.b][o.n - 5] || f.combo[o.n % f.combo.length];
        o.n++;
        setAnim(p1, [{ f: mv[1], t: 0.12, sm: 1 }, { f: F.UA, t: 99 }]);
        if (mv[3]) { p1.hop = mv[3]; p1.hopT = HOP; }
        setAnim(cpu, [{ f: o.n >= 7 ? F.HEAVY : mv[2] < 66 ? F.GUT : F.HIT, t: 99 }]);
        const d = o.dmg * 0.0375;
        cpu.hp = Math.max(1, cpu.hp - d); S.dmgDone += d;
        cpu.flash = 0.06; cpu.push = 4;
        S.hits++; S.hitT = 1.2;
        G.P.fx('fx_' + f.fx, 'heavy', cpu.x - 22 + rand(-6, 6), FLOOR - mv[2] + rand(-8, 8), { life: 0.3, flip: o.n % 2 === 0 });
        G.hitstop(2); G.shake(5, 0.12);
        Sound.sfx.hit(1);
        if (o.n === 1 || o.n === 5) speak(p1, Sound.SHOUT, { pri: 1 });
      }
      if (o.t >= 0.86) {
        S.zoom = null;
        o.ph = 'title'; o.t = 0;
        setAnim(p1, [{ f: F.SA, t: 99 }]);
        G.flash(f.color, 0.7, 4);
        G.shake(6, 0.2);
        Sound.sfx.superFlash();
        speak(p1, 'su', NAME);
      }
      return;
    }
    if (o.ph === 'title') {
      if (o.t >= 0.85) {
        o.ph = 'final'; o.t = 0; o.hit = false;
        setAnim(p1, [{ f: F.UB, t: 99 }]);
        Sound.sfx.special();
      }
      return;
    }
    if (o.ph === 'final') {
      if (!o.hit && o.t >= 0.12) {
        o.hit = true;
        S.neg = 0.16;
        G.hitstop(9);
        G.shake(14, 0.8);
        Sound.sfx.boom();
        const hx = cpu.x - 20, hy = FLOOR - 62;
        for (let i = 0; i < 4; i++) G.P.add({ x: hx, y: hy, type: 'ringx', life: 0.45 + i * 0.12, r: 6 + i * 4, r2: 90 + i * 50, col: i % 2 ? col[1] : '#ffffff' });
        G.P.fx('fx_' + f.fx, 'shock', cpu.x, FLOOR + 2, { life: 0.6 });
        for (let i = 0; i < 5; i++) Play.after(i * 0.09, () => { if (S) G.P.fx('elem', f.fx, hx + [0, -34, 30, -12, 40][i], (f.fx === 'rock' ? FLOOR : hy) + [0, -26, 18, 24, -30][i], { life: 0.5, flip: i % 2 === 1 }); });
        G.P.burst(hx, FLOOR - 4, { n: 30, cols: ['#ffffff', col[1], col[2], '#5a4030'], max: 260, g: 380, dir: -Math.PI / 2, spread: 1.3, type: 'px', drag: 1 });
        hurt(cpu, o.dmg * 0.7, { heavy: true, noGuard: true, label: o.label });
        cpu.push = 40;
        if (f.fx === 'ice' && S.phase === 'fight') chill(4);
      }
      if (o.hit && S.neg <= 0 && !o.white) { o.white = true; G.flash('#ffffff', 1, 2.2); }
      if (o.t >= 0.95) {
        S.ougi = null;
        S.freeze = false;
        if (S.phase === 'fight') {
          setAnim(p1, [{ f: F.POSE, t: 0.45 }]);
          setTarget('word');
        }
        S.cpuNext = S.cpuClock + 2.5;
      }
    }
  }
  /* 빛기둥 (도트 단계로 굵어진다) */
  function drawPillar(c, x, k, col) {
    const fl = Math.floor(S.t * 30) % 2;
    const w = Math.round(6 + k * 34) + fl * 2;
    x = Math.round(x);
    c.save();
    c.globalAlpha = 0.35 * k; c.fillStyle = col[3] || col[2]; c.fillRect(x - w, 0, w * 2, FLOOR + 4);
    c.globalAlpha = 0.6 * k; c.fillStyle = col[2]; c.fillRect(x - Math.round(w * 0.6), 0, Math.round(w * 1.2), FLOOR + 4);
    c.globalAlpha = 0.85; c.fillStyle = col[0]; c.fillRect(x - Math.round(w * 0.25), 0, Math.max(2, Math.round(w * 0.5)), FLOOR + 4);
    c.restore();
  }
  function drawOugiTitle(c, o) {
    const f = def(S.p1), k = o.t;
    c.fillStyle = 'rgba(4,2,10,.82)'; c.fillRect(0, 0, G.W, G.H);
    const y = 70, h = 64;
    c.fillStyle = f.color; c.fillRect(0, y - 4, G.W, h + 8);
    c.fillStyle = '#fff'; c.fillRect(0, y - 1, G.W, 1); c.fillRect(0, y + h, G.W, 1);
    c.fillStyle = '#0a0410'; c.fillRect(0, y, G.W, h);
    for (let i = 0; i < 30; i++) { const lx = ((i * 71 + k * 1400) % 480) - 40; c.fillStyle = i % 3 ? 'rgba(255,255,255,.12)' : f.color; c.fillRect(Math.round(400 - lx), y + 2 + ((i * 23) % (h - 4)), 34, 1); }
    /* 붉은 '오의' 낙관 */
    const ss = k < 0.1 ? 2 - k * 10 : 1, sw = Math.round(30 * ss);
    const sx = 52 - Math.round(sw / 2), sy = y + 32 - Math.round(sw / 2);
    c.fillStyle = '#7a0a10'; c.fillRect(sx - 1, sy - 1, sw + 2, sw + 2);
    c.fillStyle = '#d8202a'; c.fillRect(sx, sy, sw, sw);
    c.fillStyle = '#ff6a5a'; c.fillRect(sx + 2, sy + 2, sw - 4, 1);
    G.text(c, '오의', 52, y + 32, { align: 'c', valign: 'm', color: '#fff', bold: true, size: 12, scale: ss });
    const ns = k < 0.18 ? 1 + (0.18 - k) * 9 : 1;
    G.big(c, o.label, 222, y + 30, { size: 24, color: 'gold', scale: ns, alpha: k < 0.06 ? k / 0.06 : 1 });
    if (k > 0.3) G.text(c, def(S.p1).name + '의 마지막 일격', 222, y + 53, { align: 'c', valign: 'm', color: '#ffd0a0' });
  }
  function drawBeam(c, o) {
    const f = def(S.p1), col = FX[f.fx];
    const k = o.t;
    const x0 = Math.round(S.p1.x + 24), y = FLOOR - 62;
    const grow = clamp(k / 0.12, 0, 1), fade = k > 0.5 ? clamp(1 - (k - 0.5) / 0.45, 0, 1) : 1;
    const th = Math.round((6 + grow * 26) * fade);
    if (th <= 0) return;
    const x1 = Math.round(lerp(x0, G.W + 10, grow));
    const fl = Math.floor(S.t * 40) % 2;
    c.fillStyle = col[3] || col[2]; c.fillRect(x0, y - th - fl, x1 - x0, th * 2 + fl * 2);
    c.fillStyle = col[2]; c.fillRect(x0, y - Math.round(th * 0.7), x1 - x0, Math.round(th * 1.4));
    c.fillStyle = col[1]; c.fillRect(x0, y - Math.round(th * 0.4), x1 - x0, Math.round(th * 0.8));
    c.fillStyle = '#ffffff'; c.fillRect(x0, y - Math.max(1, Math.round(th * 0.18)), x1 - x0, Math.max(2, Math.round(th * 0.36)));
    G.disc(c, x0, y, Math.round(th * 0.9), col[1]);
    G.disc(c, x0, y, Math.round(th * 0.55), '#ffffff');
  }

  /* 서리의 얼음: 얼린 상대는 잠깐 느려진다 (상대 시계가 반 빠르기로) */
  function chill(sec) {
    if (S.phase !== 'fight') return;
    S.chill = Math.max(S.chill || 0, sec);
    G.P.num(S.cpu.x - 4, FLOOR - 136, '얼음!', { big: true, size: 12, color: 'blue', vy: -16, g: 0, life: 0.9, pop: true });
    G.P.burst(S.cpu.x - 10, FLOOR - 60, { n: 14, cols: ['#ffffff', '#c8f4ff', '#6ae0ff'], max: 110 });
  }

  /* ---------- 목소리 ---------- */
  /* 내 격투가는 왼쪽, 상대는 오른쪽에서 들린다. 기합과 맞는 소리는 너무 잦지 않게 쉬어 가며 낸다 */
  const speak = (p, line, o) => Sound.say(def(p).id, line, Object.assign({ pan: p.side ? 0.4 : -0.4 }, o));
  const shout = (p, chance = 1) => { if (Math.random() < chance) speak(p, Sound.SHOUT, { gap: 0.7 }); };
  const cry = (p, strong) => { if (strong || Math.random() < 0.4) speak(p, Sound.CRY, { pri: 1, gap: strong ? 0.3 : 1.2 }); };
  const NAME = { pri: 2, vol: 1.15, echo: 0.35, duck: true }; /* 기술 이름을 외칠 때 */

  /* ---------- 공격 ---------- */
  /* 날아가는 기: 원소 그림 + 꼬리 */
  function drawShot(c, q, kind, dir, big) {
    const fx = FX[kind], rock = kind === 'rock', y = rock ? FLOOR - 26 : q.y;
    for (let i = 5; i >= 1; i--) G.disc(c, q.x - dir * i * 12, y + Math.sin(S.t * 34 + i) * 5, 8 - i, fx[Math.min(3, i - 1)]);
    if (kind === 'dark') { G.fxFrame(c, 'fx_dark', 'heavy', Math.floor(S.t * 18) % 2, q.x, y, { flip: dir < 0 }); return; }
    G.fxFrame(c, 'elem', kind, big && Math.floor(S.t * 18) % 3 ? 1 : 0, q.x, rock ? FLOOR + 2 : y, { flip: dir < 0 });
  }
  /* 원소가 터진다 */
  /* 바닥에서 튀어 오르는 돌조각과 먼지 */
  function rubble(x, n) {
    for (let i = 0; i < n; i++) G.P.add({ x: x + rand(-14, 14), y: FLOOR - 2, vx: rand(-130, 130), vy: rand(-230, -70), g: 620, drag: 0.4, floor: FLOOR + rand(0, 12), life: rand(0.5, 1), col: pick(['#4a4048', '#8d7a80', '#c8b8a8', '#2a2430']), s: i % 3 ? 2 : 3 });
    dust(x, n >> 1);
  }
  function dust(x, n = 6) {
    for (let i = 0; i < n; i++) { const d = i % 2 ? 1 : -1, r0 = rand(2, 4), v = rand(20, 70); G.P.add({ type: 'fn', x: x + d * rand(2, 14), y: FLOOR + 1, vx: d * v, vy: rand(-14, -3), drag: 3, life: rand(0.25, 0.5), fn: (c, q, k) => { c.globalAlpha = 0.5 * (1 - k); G.disc(c, q.x, q.y, Math.round(r0 + k * 3), '#d8c8b4'); c.globalAlpha = 1; } }); }
  }
  function blast(kind, x, y) {
    if (kind === 'dark') G.P.fx('fx_dark', 'heavy', x, y, { life: 0.5 }); else G.P.fx('elem', kind, x, kind === 'rock' ? FLOOR + 2 : y, { life: 0.5 });
    G.P.fx('fx_' + kind, 'shock', x, FLOOR + 2, { life: 0.45 });
    Juice.light(x, y, 120, FX[kind][1], 1, 0.5); Juice.punch(x, y, 0.1, 0.45, 0.3); rubble(x, 16);
    G.P.add({ x, y, type: 'ringx', life: 0.35, r: 6, r2: 70, col: FX[kind][1] });
    G.P.add({ x, y, type: 'ringx', life: 0.5, r: 10, r2: 110, col: '#ffffff' });
  }
  /* '카운터!' 글씨가 떠 있는 동안은 알림 띠를 잠깐 미뤄서 두 글이 겹치지 않게 한다 */
  const afterCounter = () => (S.counterT > 0 ? 0.8 : 0), showing = () => S.banner && S.banner.t > 0 && !(S.banner.wait > 0);
  function p1Attack(kind, dmg, keys, acc = 1) {
    const p = S.p1, f = def(p);
    const countered = S.cpuAtk && S.cpuAtk.st === 'windup';
    if (countered) S.counterT = 1;
    if (kind === 'word') {
      /* 낱말을 끝내는 한 방: 낱말이 길수록 큰 기술이 나간다 (뛰어오르거나 들어 메친다) */
      const mv = keys >= 10 ? f.fin.b : keys >= 7 ? f.fin.l : f.fin.s, d = dmg * (countered ? 1.5 : 1);
      const o = { counter: countered, big: keys >= 10, y: mv[2] };
      o.block = guards(S.cpu, d, o);
      const lift = mv[4] === 'lift' && !o.block;
      if (lift) { toss(p, S.cpu); o.slam = true; } else strike(p, mv, 0.24, 0.09, true);
      p.lunge = 0.26;
      Sound.sfx.swing();
      shout(p, keys >= 10 ? 1 : keys >= 7 ? 0.7 : 0.4);
      Play.after(lift ? TOSS[2] : 0.11, () => { if (S && S.phase === 'fight') hurt(S.cpu, d, o); });
    } else {
      /* 모은 기를 한 번 움켜쥐었다가(멈춤) 날린다 */
      setAnim(p, [{ f: F.SA, t: 0.2 }, { f: F.SB, t: 0.5 }]);
      S.banner = { t: 1.2, txt: f.special, sub: acc >= 0.99 ? '하나도 안 틀렸다! 최대 위력' : '필살기' };
      speak(p, 'sp', NAME);
      S.hold = 0.2;
      G.flash(f.color, 0.35, 5);
      G.shake(3, 0.2);
      const fx = f.fx, full = acc >= 0.99;
      Play.after(0.2, () => {
        if (!S || S.phase !== 'fight') return;
        Sound.sfx.special();
        G.shake(4, 0.15);
        G.P.fx('fx_' + fx, 'shock', p.x, FLOOR + 2, { life: 0.4 });
        const [ox, oy] = orbAt();
        G.P.add({
          type: 'fn', x: ox, y: oy, vx: 460, vy: 0, life: 0.9, fn: (c, q) => {
            if (q.x >= S.cpu.x - 30 && !q.done) {
              q.done = true; q.life = q.t + 0.01;
              blast(fx, S.cpu.x - 22, FLOOR - 64);
              G.hitstop(9);
              G.shake(8, 0.35);
              G.flash('#ffffff', 0.55, 5);
              Sound.sfx.boom();
              hurt(S.cpu, dmg * (countered ? 1.3 : 1), { heavy: true, noGuard: true, counter: countered });
              if (fx === 'ice') chill(3);
              return;
            }
            Juice.light(q.x, q.y, 90, FX[fx][1], 0.9); drawShot(c, q, fx, 1, full);
          },
        });
      });
    }
  }

  /* 상대가 이번 공격을 막아 내는지 (공격을 준비하던 중이거나 쓰러질 공격이면 못 막는다) */
  const guards = (p, dmg, o) => p.side === 1 && !o.noGuard && !o.counter && S.cpuAtk == null && p.hp > dmg && Math.random() < S.lv.guard;
  function hurt(p, dmg, o = {}) {
    if (S.phase !== 'fight') return;
    const isCpu = p.side === 1;
    if ((o.block ?? guards(p, dmg, o)) && !S.cpuAtk) {
      Sound.sfx.guard();
      setAnim(p, [{ f: F.GUARD, t: 0.3 }]);
      G.P.burst(p.x - 22, FLOOR - 60, { n: 8, cols: ['#ffffff', '#c8e8ff', '#6ab0ff'], max: 120 });
      G.P.num(p.x - 10, FLOOR - 110, 'GUARD', { size: 12, color: '#c8e8ff', vy: -30, g: 0, life: 0.6 });
      dmg *= 0.3;
      p.hp = Math.max(0, p.hp - dmg);
      S.dmgDone += dmg;
      if (p.hp <= 0) ko(p);
      return;
    }
    /* 기를 모으는 동안에는 버틴다: 피해 절반, 자세도 흐트러지지 않는다 */
    const armor = !isCpu && S.kind === 'special';
    if (armor) { dmg *= 0.5; G.P.num(p.x, FLOOR - 134, '버티기!', { big: true, size: 12, color: 'blue', vy: -14, g: 0, life: 0.8, pop: true }); }
    p.hp = Math.max(0, p.hp - dmg);
    p.flash = 0.1;
    p.push = armor ? 3 : o.heavy ? 22 : 9;
    if (isCpu) {
      S.dmgDone += dmg;
      S.hits = o.keepHits ? S.hits : S.hits + 1;
      S.hitT = 2.4;
      S.cpu.pow = Math.min(100, S.cpu.pow + 6);
      if (o.counter) {
        S.counters++;
        S.cpuAtk = null;
        S.cpuNext = S.cpuClock + cpuGap();
        G.P.num(p.x - 14, FLOOR - 147, '카운터!', { big: true, size: 24, color: 'blue', vy: -16, g: 0, life: 0.9, pop: true });
        Sound.sfx.perfect();
        G.flash('#ffffff', 0.35, 6);
      }
    } else {
      S.hitsTaken++;
      S.p1.pow = Math.min(100, S.p1.pow + 8);
      S.hits = 0;
    }
    const at = o.slam ? 14 : o.y || 62;
    if (!armor) setAnim(p, reel(p, at, o));
    const fxk = def(isCpu ? S.p1 : S.cpu).fx, hx = p.x + (isCpu ? -20 : 20), hy = FLOOR - at + rand(-6, 6), strong = o.heavy || o.big || o.counter;
    G.P.fx('fx_' + fxk, strong ? 'heavy' : 'light', hx, hy, { life: strong ? 0.34 : 0.22, flip: !isCpu });
    G.P.burst(hx, hy, { n: strong ? 18 : 9, cols: FX[fxk], max: strong ? 260 : 170 });
    if (o.heavy || o.slam) G.P.fx('fx_' + fxk, 'shock', p.x, FLOOR + 2, { life: 0.4 });
    Juice.light(hx, hy, strong ? 90 : 60, FX[fxk][1], strong ? 1 : 0.7, strong ? 0.26 : 0.16);
    if (strong || o.slam) Juice.punch(hx, hy, o.heavy ? 0.1 : 0.05, o.heavy ? 0.4 : 0.24);
    if (o.slam || o.heavy) rubble(p.x, o.slam ? 14 : 8);
    p.vib = strong || o.slam ? 2 : 1;
    if (o.heavy) cheer(1.5, 'wow', 0.5); else if (strong || o.slam) cheer(1, 'ooh', 0.5);
    G.shake(o.heavy ? 6 : o.slam ? 5 : 3, o.heavy ? 0.3 : o.slam ? 0.22 : 0.12);
    G.hitstop(o.heavy ? 9 : strong || o.slam ? 7 : 4);
    Sound.sfx.hit(o.heavy ? 2.5 : 1);
    if (p.hp > 0) cry(p, strong || o.slam);
    G.P.num(p.x + rand(-6, 6), FLOOR - 116, Math.round(dmg * 10), strong ? { big: true, size: 24, color: isCpu ? 'gold' : 'red', vy: -40, g: 60, life: 0.8, pop: true } : { size: 12, color: isCpu ? '#fff7a8' : '#ff8a8a', vy: -40, g: 60, life: 0.7 });
    if (o.label) S.banner = { t: 1.4, txt: o.label, sub: '' };
    if (p.hp <= 0) ko(p, o.slam); else if (!isCpu) clutch();
  }
  /* 상대 체력이 얼마 안 남으면 마지막 힘을 낸다 (입문 상대는 얌전하다) */
  function enrage() {
    S.rage = true;
    S.cpuNext = Math.min(S.cpuNext, S.cpuClock + 1.4);
    S.banner = { t: 1.3, wait: afterCounter(), txt: `${def(S.cpu).name}의 마지막 힘!`, sub: '공격이 빨라져요. 카운터를 노려요', cpu: true };
    speak(S.cpu, 'go', NAME);
    G.P.fx('fx_red', 'shock', S.cpu.x, FLOOR + 2, { life: 0.5 });
    G.P.add({ x: S.cpu.x, y: FLOOR - 56, type: 'ringx', life: 0.5, r: 8, r2: 90, col: '#ff4a4a' });
    Sound.sfx.charge();
  }
  /* 내 체력이 얼마 안 남으면 POW가 솟아 역전을 노릴 수 있다 (판마다 한 번) */
  function clutch() {
    if (S.clutch || S.p1.hp > 30) return;
    S.clutch = true;
    S.p1.pow = Math.min(100, S.p1.pow + 45);
    S.banner = { t: 1.6, wait: afterCounter(), txt: '역전 찬스!', sub: S.p1.pow >= 100 ? '↑ 키로 초필살기를 써요' : 'POW가 솟아올라요' };
    G.P.add({ x: S.p1.x, y: FLOOR - 56, type: 'ringx', life: 0.5, r: 8, r2: 90, col: '#ffe14a' });
    Sound.sfx.coin();
    chant(0.4);
    if (S.kind === 'word' || S.kind === 'special') renderPanel();
  }

  /* CPU */
  function cpuThink() {
    if (S.freeze || S.phase !== 'fight') return;
    const lv = S.lv;
    if (!S.cpuAtk && S.cpuClock >= S.cpuNext) {
      const special = S.cpu.pow >= 100;
      const c = S.cpu, k = def(c), mv = pick([...k.combo, k.fin.s, k.fin.l, k.fin.b]);
      S.cpuAtk = { st: 'windup', t: 0, dur: special ? lv.windup + 0.7 : lv.windup, special, mv };
      if (special) c.pow = 0;
      setAnim(c, [...(lying(c) ? [{ f: F.RISE, t: 0.16 }] : []), { f: special ? F.SA : mv[0] === k.spin ? F.PA : mv[0], t: 99 }]);
      Sound.sfx.charge();
      renderPanel();
    }
  }
  function cpuStrike() {
    const a = S.cpuAtk;
    S.cpuAtk = { st: 'strike', t: 0 };
    const c = S.cpu, f = def(c);
    renderPanel();
    if (a.special) {
      setAnim(c, [{ f: F.SB, t: 0.5 }]);
      Sound.sfx.special();
      S.banner = { t: 1.0, txt: f.special, sub: f.name, cpu: true };
      speak(c, 'sp', NAME);
      G.P.add({
        type: 'fn', x: c.x - 40, y: FLOOR - 62, vx: -360, vy: 0, life: 0.9, fn: (cx, q) => {
          if (q.x <= S.p1.x + 30 && !q.done) { q.done = true; q.life = q.t + 0.01; blast(f.fx, S.p1.x + 20, FLOOR - 62); hurt(S.p1, cpuDmg() * 1.8, { heavy: true }); return; }
          Juice.light(q.x, q.y, 80, FX[f.fx][1], 0.85); drawShot(cx, q, f.fx, -1, false);
        },
      });
    } else {
      /* 기를 모으며 버티는 사람은 들어 올리지 못한다 */
      const mv = a.mv, lift = mv[4] === 'lift' && S.kind !== 'special';
      if (lift) toss(c, S.p1); else strike(c, mv, 0.22, 0.08, true);
      c.lunge = 0.26;
      Sound.sfx.swing();
      shout(c, 0.6);
      Play.after(lift ? TOSS[2] : 0.11, () => { if (S && S.phase === 'fight' && !S.freeze) hurt(S.p1, cpuDmg() * rand(0.85, 1.15), { y: mv[2], slam: lift }); });
    }
    S.cpuNext = S.cpuClock + cpuGap();
  }

  /* ---------- 판 흐름 ---------- */
  const ENTER = 0.75; /* 첫 판에 달려 들어오는 시간 */
  function newRound() {
    S.round++;
    S.p1.hp = S.cpu.hp = 100; S.p1.shownHp = S.cpu.shownHp = 100;
    S.p1.x = HOME[0]; S.cpu.x = HOME[1];
    S.p1.anim = S.cpu.anim = null;
    for (const p of [S.p1, S.cpu]) {
      p.hopT = 0; p.sm = 0; p.held = null;
      if (S.round === 1) { p.enter = ENTER; p.dx = p.side === 0 ? -190 : 190; }
      else if (p === S.loser) setAnim(p, [{ f: F.DOWN, t: 0.4 }, { f: F.RISE, t: 0.4 }]);
      else setAnim(p, [{ f: F.POSE, t: 1 }]);
    }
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
    S.ougi = null; S.zoom = null; S.neg = 0; S.hold = 0;
    S.phase = 'round';
    S.phaseT = 0;
    S.hitsTaken = 0;
    S.rage = false; S.clutch = false;
    S.near = 0; S.nx = 0; S.jabs = 0;
    S.chargeV = 0;
    Typer.lock(true);
    setTarget('word');
    Typer.lock(true);
    Sound.announce(S.round >= 3 ? 'rf' : 'r' + S.round, 0.3);
    if (S.round >= 3) chant(1.1);
  }
  function ko(p, slam) {
    if (S.phase !== 'fight') return;
    S.phase = 'ko';
    S.phaseT = 0; S.koT = null;
    S.loser = p;
    Typer.lock(true);
    if (S.kind === 'super') { S.kind = 'word'; S.freeze = false; }
    S.cut = null; S.banner = null; S.hold = 0;
    if (S.ougi && S.ougi.ph !== 'final') { S.ougi = null; S.zoom = null; }
    G.slowmo(0.25, 1.4); G.hitstop(14); p.vib = 3; S.neg = 0.05;
    Juice.light(p.x, FLOOR - 60, 130, '#ffffff', 1, 0.5); Juice.punch(p.x, FLOOR - 62, 0.3, 0.9, 0.55);
    G.flash('#ffffff', 0.9, 2);
    G.shake(8, 0.8);
    cheer(4, 'roar', 0.9, 1.2); /* 쓰러지는 소리, K.O., 함성 차례로 */
    Sound.sfx.ko();
    speak(p, 'ko', { pri: 3, vol: 1.2, echo: 0.6 });
    Sound.announce('ko', 0.75);
    setAnim(p, [...(slam ? [] : [{ f: F.HEAVY, t: 0.5 }]), { f: F.DOWN, t: 99 }]);
    p.push = slam ? 10 : 40;
    S.cpuAtk = null;
  }
  function timeUp() {
    S.phase = 'ko';
    S.phaseT = 0;
    Typer.lock(true);
    S.cut = null; S.banner = null;
    S.loser = S.p1.hp > S.cpu.hp ? S.cpu : S.cpu.hp > S.p1.hp ? S.p1 : null;
    S.timeover = true;
    Sound.announce('time');
    if (S.loser) setAnim(S.loser, [{ f: F.HIT, t: 99 }]);
  }
  function roundEnd() {
    S.phase = 'roundEnd';
    S.phaseT = 0;
    const w = S.loser ? foe(S.loser) : null;
    if (w) {
      w.wins++;
      cheer(3, w === S.p1 ? 'wow' : 'ooh', 0.7);
      setAnim(w, [{ f: F.WIN, t: 1.3 }, { f: F.POSE, t: 99 }]);
      if (w === S.p1) { S.perfect = S.p1.hp >= 99.5; Sound.announce(S.perfect ? 'perfect' : 'win'); if (S.perfect) Sound.sfx.fanfare(); }
      else Sound.announce('lose');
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
    Play.after(0.7, () => { if (S) speak(win ? S.p1 : S.cpu, win ? 'win' : 'cheer', { duck: true }); });
    if (win) {
      const t = tourOf(S.pick), n = t.n + 1;
      S.cleared = n >= 4;
      if (S.cleared) { S.gain = t.c < 2 ? t.c + 1 : 0; setTour(S.pick, { n: 0, c: t.c + 1, skin: S.gain || t.skin }); } else setTour(S.pick, { n });
    }
    /* 연승은 이 기기에만 적어 둔다 */
    S.streak = win ? (LS.get(streakKey(), 0) || 0) + 1 : 0;
    LS.set(streakKey(), S.streak);
  }
  const streakKey = () => `ftw_${Store.user ? Store.user.pid : 'x'}`;
  function results() {
    const st = S.stats;
    const win = S.matchWin;
    const score100 = (win ? 50 : 20) + st.acc * 0.35 + Math.min(15, S.counters * 3);
    const at = LV_ORDER.indexOf(S.lvI), up = LV_ORDER[at + 1], down = LV_ORDER[at - 1];
    const tip = !win && down != null ? `상대 실력을 '${CPU_LV[down].name}'으로 바꾸면 ${S.superCut ? '초필살기 글을 끝까지 칠' : '기술을 익힐'} 시간이 넉넉해져요.`
      : S.counters === 0 ? '상대 머리 위에 !가 뜰 때 낱말을 끝내 보세요. 카운터가 터지면 피해가 1.5배예요.'
        : S.superN === 0 ? 'POW가 다 차면 ↑ 키를 눌러 긴 글 초필살기를 써 보세요. 가장 센 한 방이에요.'
          : win && up != null && st.kpm * 0.95 >= LV_NEED[up] ? `잘했어요! 다음에는 '${CPU_LV[up].name}' 상대에게 도전해 봐요.` : null;
    const alt = !win && down != null ? { key: 'ArrowDown', label: `${CPU_LV[down].name} 상대와 대결`, last: { lvI: down } }
      : win && up != null && st.kpm * 0.95 >= LV_NEED[up] ? { key: 'ArrowUp', label: `${CPU_LV[up].name} 상대에게 도전`, last: { lvI: up } } : null;
    const left = 4 - tourOf(S.pick).n;
    Play.end({
      head: S.cleared ? '도장 깨기 성공!' : win ? 'YOU WIN!' : 'YOU LOSE',
      again: S.cleared ? '처음부터 다시' : win ? `다음 상대 ${nextFoe(S.pick)}` : '다시 겨루기',
      lose: !win, alt,
      sub: `${def(S.p1).name} vs ${def(S.cpu).name} · ${S.lv.name} · ${S.p1.wins} : ${S.cpu.wins}${S.streak >= 2 ? ` · ${S.streak}연승!` : ''}`,
      grade: gradeOf(score100),
      kpm: st.kpm, acc: st.acc, keys: st.keys, score: Math.round(S.dmgDone * 10) + (win ? 5000 : 0),
      extra: [['결과', `${S.p1.wins}:${S.cpu.wins}`, win ? '승' : '패'], ['카운터', S.counters, '번'], ['필살기', S.specialsN, '번'], ['초필살기', S.superN, '번']],
      tip: S.gain ? `${FIGHTERS[S.pick].name}의 ${S.gain === 2 ? '그림자 옷' : '새 옷'}을 얻었어요! 선수를 고를 때 Tab 키로 갈아입어요.` : win && !S.cleared && !tip ? `마지막 상대까지 ${left}명 남았어요.` : tip,
      tier: S.lvI,
      ach: { win, tour: !!S.cleared, perfect: win && S.cpu.wins === 0, counters: S.counters, specials: S.specialsN, supers: S.superN, fighter: S.pick, lv: S.lvI, maxCombo: st.maxCombo },
    });
  }

  /* ---------- 패널 ---------- */
  function renderPanel() {
    const p = $('#type-panel');
    if (!S) return;
    if (S.phase === 'select' || S.phase === 'vs') {
      const f = FIGHTERS[S.pick];
      p.innerHTML = `<div class="ft-pick"><p class="ft-desc"><b class="ft-nm" style="--c:${f.color}">${f.name}</b> ${esc(f.desc)}</p>
        <div class="sg-levels">${LV_ORDER.map((i) => `<button class="sg-lv ${i === S.lvI ? 'on' : ''}" data-lv="${i}">${CPU_LV[i].name} 상대${i === recommended() ? '<em>추천</em>' : ''}</button>`).join('')}<button class="ft-go" data-go="1">대결 시작 <kbd>Enter</kbd></button></div></div>
      <div class="tp-hint"><kbd>←</kbd><kbd>→</kbd> 캐릭터 · <kbd>↑</kbd><kbd>↓</kbd> 상대 실력 · ${tourOf(S.pick).c ? '<kbd>Tab</kbd> 옷 갈아입기 · ' : ''}<kbd>Enter</kbd> 결정 · <kbd>Esc</kbd> 나가기</div>`;
      p.onclick = (e) => {
        if (S.phase !== 'select') return;
        const b = e.target.closest('[data-lv]');
        if (b) { S.lvI = +b.dataset.lv; Sound.sfx.move(); renderPanel(); } else if (e.target.closest('[data-go]')) confirm();
      };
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
      const mean = kind === 'special' && TEXTS.idioms[S.target]; /* 사자성어는 치는 동안 뜻을 보여 준다 */
      p.innerHTML = `<div class="ft-panel sent ${kind}">
        <div class="ft-head"><span class="ft-tag">${kind === 'special' ? '필살기 · ' + esc(f.special) + ` <span class="ft-pow gather"><i style="width:${Math.round(prog() * 100)}%"></i></span> 기 모으는 중` : '초필살기 · ' + esc(f.super)}</span><span class="ft-headr">${right}</span></div>
        <div class="ft-line ${S.wrongT > 0 ? 'shake' : ''}">${charsHTML(S.target, S.st)}</div>
        <div class="ft-typed">${typedHTML(S.target, S.st)}</div>
      </div>
      <div class="tp-hint">${mean ? `<b class="c-y">${esc(S.target)}</b> ${esc(mean)} · 다 치면 저절로 발동` : kind === 'special' ? '다 치면 저절로 발동 · 하나도 안 틀리면 최대 위력 · 모으는 동안은 맞아도 절반만 아파요' : '한 글자마다 한 대! 상대가 풀려나기 전에 다 치면 마지막 일격이 가장 세요'} · <kbd>Esc</kbd> 멈춤</div>`;
      return;
    }
    const last = S.chain >= f.chain - 1;
    const center = `<div class="ft-mid"><div class="ft-word ${S.wrongT > 0 ? 'shake' : ''}">${charsHTML(S.target, S.st, true)}</div>
      <div class="ft-next">다음 ▸ ${last ? '<b class="y">짧은 글 필살기!</b>' : esc(S.queue[0] || '')}</div></div>`;
    const dg = S.cpuAtk && S.cpuAtk.st === 'windup' && S.phase === 'fight';
    const right = dg ? `<div class="ft-dg"><b>지금!</b>낱말을 끝내면 카운터<span class="ft-pow dg"><i style="animation-duration:${S.cpuAtk.dur}s;animation-delay:-${S.cpuAtk.t.toFixed(2)}s"></i></span></div>`
      : powFull ? '<div class="ft-max">MAX!<br><kbd>↑</kbd> 또는 <kbd>Tab</kbd></div>' : '<div class="ft-l">상대가 <b class="r">!</b> 할 때<br>낱말을 끝내면 카운터</div>';
    p.innerHTML = `<div class="ft-panel ${dg ? 'danger' : ''}">
      <div class="ft-side"><div class="ft-l">필살기까지</div><div class="ft-chain">${chainDots}</div>
        <div class="ft-l">POW</div><div class="ft-pow ${powFull ? 'max' : ''}"><i style="width:${S.p1.pow}%"></i></div></div>
      ${center}
      <div class="ft-side right">${right}</div>
    </div>
    <div class="tp-hint">낱말 + <kbd>Space</kbd> 공격 · 안 틀리고 이어 치면 <b class="c-y">짧은 글 필살기</b> · POW가 차면 <kbd>↑</kbd> <b class="c-y">긴 글 초필살기</b> · <kbd>Esc</kbd> 멈춤</div>`;
  }
  /* 지금 글을 얼마나 쳤나 (0~1) */
  const prog = () => (S.st && S.target ? clamp(S.st.prog / S.target.length, 0, 1) : 0);

  /* ---------- 그리기 ---------- */
  /* 색을 k배로 어둡게·밝게 */
  const shadeCache = {};
  function shade(hex, k) {
    const key = hex + k;
    if (!shadeCache[key]) shadeCache[key] = 'rgb(' + [1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))).join(',') + ')';
    return shadeCache[key];
  }
  /* 선수 색으로 칠한 배경과 흐르는 빛줄기. edge(y): 그 줄의 [왼쪽, 오른쪽] 끝 */
  function rushBg(c, col, t, dir, edge) {
    for (let y = 0; y < 224; y += 4) {
      const [a, b] = edge(y), k = 0.2 + 0.42 * Math.round((1 - Math.abs(y - 100) / 124) * 6) / 6;
      c.fillStyle = shade(col, Math.round(k * 100) / 100); c.fillRect(a, y, b - a, 4);
    }
    for (let i = 0; i < 34; i++) {
      const y = (i * 53 + 11) % 224, [a, b] = edge(y), w = 26 + (i * 17) % 50, span = b - a + w * 2;
      let x = ((i * 97 + t * (240 + (i * 31) % 260)) % span) - w;
      if (dir < 0) x = b - a - x - w;
      const x0 = Math.max(a, a + x), x1 = Math.min(b, a + x + w);
      if (x1 <= x0) continue;
      c.fillStyle = i % 4 ? shade(col, 0.95) : '#ffffff'; c.globalAlpha = i % 4 ? 0.55 : 0.5; c.fillRect(Math.round(x0), y, Math.round(x1 - x0), i % 3 ? 1 : 2);
    }
    c.globalAlpha = 1;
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
  /* 고르기 화면 오른쪽: 고른 선수가 배운 기술을 차례로 보여 준다 [동작, 길이(초), 이펙트, 높이, 뛰는 높이] */
  const demos = {};
  function demoOf(id) {
    if (demos[id]) return demos[id];
    const f = FIGHTERS[id], list = [[-1, 0.5]];
    const hit = (mv, big) => list.push([mv[0], 0.09], [mv[1], big ? 0.36 : 0.24, big ? 'heavy' : 'light', mv[2], mv[3] || 0]);
    f.combo.slice(0, 3).forEach((mv) => hit(mv));
    list.push([-1, 0.3]);
    f.combo.slice(3).forEach((mv) => hit(mv));
    list.push([-1, 0.25]);
    if (f.fin.l[4] !== 'lift') hit(f.fin.l, true); /* 혼자서는 들어 메칠 상대가 없다 */
    hit(f.fin.b, true);
    list.push([-1, 0.4], [F.SA, 0.9, 'gather'], [F.SB, 0.7, 'elem'], [-1, 0.3], [F.POSE, 1.2]);
    demos[id] = { list, len: list.reduce((a, d) => a + d[1], 0) };
    return demos[id];
  }
  function drawDemo(c, x0) {
    const f = FIGHTERS[S.pick], fl = 176, x = x0 + 38;
    c.save(); c.beginPath(); c.rect(x0, 0, 112, 224); c.clip();
    c.save(); c.translate(0, -30); Stage.draw(c, f.stage, x0 - 170, { t: S.t, beat: S.crowdP }); c.restore();
    c.fillStyle = 'rgba(10,4,16,.25)'; c.fillRect(x0, 0, 112, 224);
    const { list, len: all } = demoOf(S.pick);
    let t = S.pickT % all, i = 0;
    while (t >= list[i][1]) { t -= list[i][1]; i++; }
    const [fr, len, fx, y, hop] = list[i], k = t / len, hit = fx === 'light' || fx === 'heavy';
    const up = hop ? Math.round(Math.sin(k * Math.PI) * hop) : 0;
    if (fx === 'gather' || fx === 'elem') G.fxFrame(c, 'fx_' + f.fx, 'aura', Math.floor(S.t * 10) % 4, x, fl + 1, { alpha: fx === 'elem' ? 1 - k : k });
    G.ellipse(c, x, fl, 22 - (up >> 2), 4, 'rgba(0,0,0,.45)');
    const sh = skinSheet(S.pick, wear(S.pick)), w = hit && f.sw[fr], X = x + (hit || fx === 'elem' ? 4 : 0), rim = STAGES[f.stage].rim;
    if (w && S.demoI !== i) Juice.swoosh('demo', w[0], w[1], w[2], FX[f.fx], fx === 'heavy');
    S.demoI = i;
    if (hit && t < SM) Juice.actor(c, sh, fr, x - 5, fl - up, { sil: FX[f.fx][1], alpha: 0.5 });
    Juice.actor(c, sh, fr < 0 ? idleF(S.pick, S.t) : fr, X, fl - up, { rim, reach: hit ? (t < 0.03 ? 0.7 : t < 0.07 ? 1.13 : 1) : 1, up: !!w && w[0] === 'up' && w[1] < 40 });
    Juice.drawSwoosh(c, () => [X, fl - up, 1]);
    if (hit) G.fxFrame(c, 'fx_' + f.fx, fx, Math.min(3, Math.floor(k * 4)), x + 46, fl - y);
    if (fx === 'elem') G.fxFrame(c, 'elem', f.fx, Math.min(3, Math.floor(k * 4.5)), x + 50, f.fx === 'rock' ? fl + 2 : fl - 60);
    if (fx === 'gather') orb(c, x + 30, fl - 62, f.fx, k, fl);
    c.restore();
    c.fillStyle = f.color; c.fillRect(x0 - 2, 0, 2, 224);
    c.fillStyle = 'rgba(6,2,10,.86)'; c.fillRect(x0, 186, 112, 38);
    G.text(c, '필살기', x0 + 56, 196, { align: 'c', valign: 'm', color: '#ffd0a0' });
    G.text(c, f.special, x0 + 56, 212, { align: 'c', valign: 'm', color: '#fff' });
  }
  /* 손끝에 모이는 기 (k: 0~1) */
  function orb(c, x, y, kind, k, fl) {
    const col = FX[kind], r = Math.round(4 + k * 13 + Math.sin(S.t * 16) * 1.4);
    if (kind === 'rock' && k > 0.4) G.fxFrame(c, 'elem', 'rock', 0, x, fl + 2, { alpha: k });
    for (let i = 0; i < 8; i++) { const a = S.t * 7 + (i / 8) * Math.PI * 2, rr = r + 5 + Math.sin(S.t * 9 + i) * 4; G.px(c, x + Math.cos(a) * rr, y + Math.sin(a) * rr, i % 2 ? col[1] : '#ffffff', k > 0.5 ? 2 : 1); }
    G.disc(c, x, y, r + 1, col[3]); G.disc(c, x, y, r, col[2]); G.disc(c, x, y, Math.round(r * 0.72), col[1]); G.disc(c, x - 1, y - 1, Math.round(r * 0.4), '#ffffff');
    if (kind !== 'rock' && k > 0.5) G.fxFrame(c, 'elem', kind, 0, x, y, { alpha: (k - 0.5) * 1.8 });
  }
  function drawSelect(c) {
    stripes(c, S.t, '#14060c', '#200a14');
    const f = FIGHTERS[S.pick];
    const slide = Math.round(Math.max(0, 1 - S.pickT * 6) * -40);
    rushBg(c, f.color, S.t, 1, () => [0, 112]);
    drawPortrait(c, f.portrait, slide, 0, 112, 224, { cut: true, skin: wear(S.pick) });
    c.fillStyle = 'rgba(6,2,10,.86)'; c.fillRect(0, 186, 112, 38);
    c.fillStyle = f.color; c.fillRect(0, 186, 112, 1);
    G.big(c, f.name, 56 + slide, 200, { size: 12, color: 'gold' });
    G.text(c, f.style, 56 + slide, 215, { align: 'c', valign: 'm', color: f.color });
    drawDemo(c, 288);
    G.big(c, '선수를 골라라!', 200, 14, { size: 12, color: 'gold' });
    /* 얼굴 네 칸: 고른 칸은 금테가 번쩍인다 */
    FIGHTER_IDS.forEach((id, i) => {
      const x = 119 + i * 42, y = 28, on = id === S.pick;
      G.pane(c, x, y, 36, 36, { rim: on ? 'brass' : 'steel' });
      drawFace(c, id, x, y, 36, false, wear(id));
      if (!on) { c.fillStyle = 'rgba(12,6,14,.5)'; c.fillRect(x, y, 36, 36); }
      else { c.fillStyle = Math.floor(S.t * 6) % 2 ? '#ee513c' : '#ffcf4a'; for (const q of [[x - 5, y - 5, 46, 2], [x - 5, y + 39, 46, 2], [x - 5, y - 5, 2, 46], [x + 39, y - 5, 2, 46]]) c.fillRect(...q); }
      S.hit.push({ x: x - 3, y: y - 3, w: 42, h: 42, f: () => { if (S.pick === id) confirm(); else choose(id); } });
    });
    /* 다섯 칸짜리 눈금: 찬 칸은 위가 밝고 아래가 짙다 */
    const cells = (x, y, w, n, v, cols) => {
      G.pane(c, x, y, w, 7, { bg: '#241318' });
      for (let j = 0; j < n; j++) { const a = Math.round((w + 1) * j / n), b = Math.round((w + 1) * (j + 1) / n) - 1; if (j < v) for (let q = 0; q < 7; q++) { c.fillStyle = cols[Math.min(4, Math.floor(q * 5 / 7))]; c.fillRect(x + a, y + q, b - a, 1); } if (j) { c.fillStyle = '#0c0a0f'; c.fillRect(x + a - 1, y, 1, 7); } }
    };
    Object.entries(f.stats).forEach(([k, v], i) => {
      const y = 85 + i * 15;
      G.text(c, k, 119, y, { valign: 'm', color: '#f6ecd2' });
      cells(152, y - 3, 126, 5, v, G.HP.ok);
    });
    G.text(c, '초필살기', 119, 134, { valign: 'm', color: '#ff9a78' });
    G.text(c, f.super, 281, 134, { align: 'r', valign: 'm', color: '#fff' });
    G.text(c, '필살기까지', 119, 150, { valign: 'm', color: '#ffc93a' });
    G.text(c, `낱말 ${f.chain}개`, 281, 150, { align: 'r', valign: 'm', color: '#fff' });
    /* 상대 */
    c.fillStyle = '#0c0a0f'; c.fillRect(115, 161, 170, 60); c.fillStyle = '#c8963a'; c.fillRect(115, 161, 170, 1);
    G.text(c, '상대 실력', 121, 173, { valign: 'm', color: '#ffb8a0' });
    G.text(c, `${CPU_LV[S.lvI].name}`, 279, 173, { align: 'r', valign: 'm', color: '#ffc93a', bold: true });
    cells(121, 184, 158, 4, LV_ORDER.indexOf(S.lvI) + 1, [['#f4ffe0', '#b9df76', '#86c046', '#57952f', '#1f3d14'], G.HP.ok, G.HP.low, G.HP.hit][LV_ORDER.indexOf(S.lvI)]);
    LV_ORDER.forEach((lv, i) => S.hit.push({ x: 120 + i * 40, y: 164, w: 40, h: 30, f: () => { S.lvI = lv; Sound.sfx.move(); renderPanel(); } }));
    /* 도장 깨기 길: 꺾은 상대는 도장이 찍히고, 지금 만날 상대는 테가 번쩍인다 */
    const tour = tourOf(S.pick);
    G.text(c, '도장 깨기', 121, 208, { valign: 'm', color: '#ffb8a0' });
    ladder(S.pick).forEach((id, i) => {
      const x = 186 + i * 25, y = 198, dark = id === 'shadow', past = i < tour.n, now = i === tour.n;
      c.fillStyle = now ? (Math.floor(S.t * 4) % 2 ? '#ffcf4a' : '#ee513c') : past ? '#8b8691' : '#3d3844'; c.fillRect(x - 1, y - 1, 22, 22);
      miniFace(c, dark ? S.pick : id, x, y, 20, dark ? 2 : 0);
      if (past) { c.fillStyle = 'rgba(12,6,14,.62)'; c.fillRect(x, y, 20, 20); c.fillStyle = '#ee513c'; for (const [a, b] of [[4, 10], [5, 11], [6, 12], [7, 13], [8, 12], [9, 11], [10, 10], [11, 9], [12, 8], [13, 7], [14, 6]]) c.fillRect(x + a, y + b - 1, 2, 3); }
      else if (!now) { c.fillStyle = 'rgba(12,6,14,.5)'; c.fillRect(x, y, 20, 20); }
    });
    /* 얻은 옷: 얼굴 아래 작은 단추로도 갈아입는다 */
    for (let i = 0; i <= Math.min(2, tour.c) && tour.c; i++) {
      const x = 6 + i * 20, y = 6; G.pane(c, x + 3, y + 3, 12, 12, { rim: wear(S.pick) === i ? 'brass' : 'steel' });
      c.fillStyle = CLOTH[S.pick][i]; c.fillRect(x + 3, y + 3, 12, 12); c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(x + 3, y + 3, 12, 2); c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(x + 3, y + 12, 12, 3);
      S.hit.push({ x, y, w: 18, h: 18, f: () => dress(i) });
    }
  }
  const CLOTH = { hanbit: ['#f0eef4', '#33407a', '#8a63cf'], seori: ['#1f5a5e', '#8a2a3c', '#563a94'], musoe: ['#c8302a', '#2f7ad0', '#8a63cf'], beongae: ['#7a2a9a', '#1f7a68', '#563a94'] };
  function dress(i) { setTour(S.pick, { skin: i }); S.pickT = 0; Sound.sfx.select(); }
  function choose(id) { S.pick = id; S.pickT = 0; Sound.sfx.move(); renderPanel(); }
  function confirm() {
    if (S.phase !== 'select') return;
    Sound.sfx.select();
    Sound.announce(S.pick);
    Sound.say(S.pick, 'in', { at: 0.75, pan: -0.3, echo: 0.3 });
    const x = ladder(S.pick)[tourOf(S.pick).n];
    S.shadow = x === 'shadow'; S.cpuPick = S.shadow ? S.pick : x;
    S.stageId = S.shadow ? 'palace' : FIGHTERS[S.cpuPick].stage;
    S.phase = 'vs';
    S.phaseT = 0;
    Settings.set('fightLv', S.lvI);
    if (S.opts) S.opts.last = { pick: S.pick, lvI: S.lvI };
    renderPanel();
  }
  const shadowOf = (id) => Object.assign(Object.create(FIGHTERS[id]), { name: `그림자 ${FIGHTERS[id].name}`, style: '마지막 상대', color: '#b48aff', fx: 'dark' });
  /* 그림자와 겨룰 때는 헷갈리지 않게 그림자 옷을 벗는다 */
  const mySkin = () => (S.shadow && wear(S.pick) === 2 ? 0 : wear(S.pick));
  /* 작은 얼굴: 얼굴 전체가 들어오게 부드럽게 줄여 한 번만 그려 둔다 */
  const minis = {};
  function miniFace(c, id, x, y, n, skin) {
    const key = id + skin; let m = minis[key];
    if (!m) { m = document.createElement('canvas'); m.width = m.height = n; const q = m.getContext('2d'); q.imageSmoothingQuality = 'high'; const im = (skin && G.img['portraits_' + skin]) || G.img.portraits; if (!im) return; const [fx, fy] = FACE[id]; q.drawImage(im, FIGHTERS[id].portrait * 112 + fx - 8, fy - 12, 62, 62, 0, 0, n, n); if (!skin || G.img['portraits_' + skin]) minis[key] = m; }
    c.drawImage(m, x, y);
  }
  function drawVs(c) {
    const k = S.phaseT, f1 = FIGHTERS[S.pick], f2 = S.shadow ? shadowOf(S.cpuPick) : FIGHTERS[S.cpuPick], s1 = mySkin(), s2 = S.shadow ? 2 : 0;
    const cut = (y) => Math.round(232 - y * 0.29);
    rushBg(c, f1.color, S.t, 1, (y) => [0, cut(y)]);
    rushBg(c, f2.color, S.t, -1, (y) => [cut(y), 400]);
    const a = ease.outCubic(clamp(k / 0.4, 0, 1)), x1 = Math.round(-112 + a * 138), x2 = Math.round(400 - a * 138);
    if (a < 1) { c.globalAlpha = 0.35; drawPortrait(c, f1.portrait, x1 - 26, 0, 112, 224, { cut: true, skin: s1 }); drawPortrait(c, f2.portrait, x2 + 26, 0, 112, 224, { cut: true, flip: true, skin: s2 }); c.globalAlpha = 1; }
    drawPortrait(c, f1.portrait, x1, 0, 112, 224, { cut: true, skin: s1 });
    drawPortrait(c, f2.portrait, x2, 0, 112, 224, { cut: true, flip: true, skin: s2 });
    /* 가르는 빛줄 */
    for (let y = 0; y < 224; y += 2) { const x = cut(y); c.fillStyle = '#ffe9a0'; c.fillRect(x - 3, y, 7, 2); c.fillStyle = '#ffffff'; c.fillRect(x - 1, y, 3, 2); }
    /* 이름표 */
    c.fillStyle = 'rgba(6,2,10,.86)'; c.fillRect(0, 178, 400, 34);
    c.fillStyle = f1.color; c.fillRect(0, 176, 186, 2); c.fillStyle = f2.color; c.fillRect(186, 176, 214, 2);
    G.big(c, f1.name, 82, 197, { size: 24, color: 'gold' });
    G.big(c, f2.name, S.shadow ? 300 : 318, 197, { size: 24, color: S.shadow ? 'purple' : 'gold' });
    G.text(c, f1.style, 142, 201, { align: 'c', valign: 'm', color: '#ffffff' });
    if (!S.shadow) G.text(c, f2.style, 258, 201, { align: 'c', valign: 'm', color: '#ffffff' });
    if (k > 0.45) {
      const t = k - 0.45;
      if (t < 0.4) G.fxFrame(c, 'fx_red', 'heavy', Math.min(3, Math.floor(t * 10)), 200, 92, {});
      G.big(c, 'VS', 200, 92, { size: 36, color: 'red', scale: 1 + Math.max(0, 0.22 - t) * 6 });
      const nm = STAGES[S.stageId].name, nw = G.textCanvas(nm, {}).width + 14;
      c.fillStyle = 'rgba(6,2,10,.86)'; c.fillRect(200 - (nw >> 1), 152, nw, 18);
      G.text(c, nm, 200, 162, { align: 'c', valign: 'm', color: '#ffd0a0' });
    }
  }
  /* 구경꾼이 들썩이며 함성을 지른다 */
  function cheer(sec, line, vol, at) {
    Sound.crowd(line, vol, at);
    S.cheer = Math.max(S.cheer || 0, sec);
  }
  /* 구경꾼이 손뼉을 치며 내 격투가의 이름을 부른다 */
  const chant = (at) => Sound.crowd('n_' + def(S.p1).id, 0.75, at);
  function drawStage(c) {
    const cam = clamp(Math.round((S.p1.x + S.cpu.x) / 2 - 200), -24, 24);
    Stage.draw(c, S.stageId, -24, { t: S.t, cam, beat: S.crowdP, hot: S.cheer > 0 });
    const o = S.ougi;
    let dark = 0;
    if (o && o.ph === 'charge') dark = clamp(o.t / CHARGE, 0, 1) * 0.85;
    else if (o) dark = 0.6;
    else if (S.kind === 'super') dark = 0.6;
    else if (S.hold > 0) dark = 0.55;
    if (dark > 0) { c.fillStyle = `rgba(4,2,12,${dark.toFixed(2)})`; c.fillRect(-60, -60, G.W + 120, G.H + 120); }
    if (!dark) drawAmbient(c);
    Juice.drawLights(c, FLOOR);
    if (o && o.ph === 'charge') drawPillar(c, S.p1.x, clamp(o.t / CHARGE, 0, 1), FX[def(S.p1).fx]);
    else if (S.kind === 'super' && !S.cut) {
      drawPillar(c, S.p1.x, 0.2 + 0.5 * (S.superK || 0) + 0.05 * Math.sin(S.t * 12), FX[def(S.p1).fx]);
      drawRise(c, S.superK || 0);
    }
  }
  /* 기에 밀려 떠오르는 바닥 돌조각: 칠수록 많아지고 빨라진다 */
  function drawRise(c, k) {
    const col = FX[def(S.p1).fx], n = Math.round(6 + k * 26);
    for (let i = 0; i < n; i++) {
      const h = 90 + (i * 29) % 70, y = (S.t * (26 + (i * 17) % 34) * (0.7 + k) + i * 47) % h;
      const x = Math.round(S.p1.x + ((i * 61) % 170) - 85 + Math.sin(S.t * 3 + i) * 2), s = 3 + (i % 3);
      const Y = Math.round(FLOOR + 2 - y);
      c.globalAlpha = clamp(1.4 - y / h, 0, 1);
      c.fillStyle = '#15101f'; c.fillRect(x - 1, Y - 1, s + 2, s + 2);
      c.fillStyle = i % 2 ? '#8d7a80' : '#6f667c'; c.fillRect(x, Y, s, s);
      c.fillStyle = col[1]; c.fillRect(x, Y, s, 1);
      c.fillStyle = '#ffffff'; c.fillRect(x, Y, 1, 1);
    }
    c.globalAlpha = 1;
  }
  /* 무대마다 흩날리는 것: 한옥 꽃잎, 장터 불티, 옥상 나뭇잎, 체육관 불빛 속 먼지 */
  function drawAmbient(c) {
    const t = S.t, id = S.stageId;
    for (let i = 0; i < 16; i++) {
      const sp = 9 + (i * 7) % 11, h = 200;
      if (id === 'palace') {
        const y = 210 - ((t * sp * 1.3 + i * 41) % h), x = (i * 83) % 400 + Math.sin(t + i) * 8;
        c.globalAlpha = 0.3 + 0.5 * Math.abs(Math.sin(t * 2 + i)); G.px(c, x, y, i % 3 ? '#8a4ae0' : '#d8b0ff', i % 4 ? 1 : 2);
      } else if (id === 'market') {
        const y = 205 - ((t * sp + i * 41) % h), x = (i * 83) % 400 + Math.sin(t + i) * 10;
        c.globalAlpha = 0.35 + 0.5 * Math.abs(Math.sin(t * 2 + i)); G.px(c, x, y, i % 3 ? '#ffb04a' : '#ffe9a0', i % 5 ? 1 : 2);
      } else if (id === 'gym') {
        const y = 24 + ((t * (2 + i % 4) + i * 29) % 150), x = ((i * 61) % 400) + Math.sin(t * 0.5 + i * 2) * 9;
        c.globalAlpha = 0.2 + 0.4 * Math.abs(Math.sin(t * 0.8 + i)); G.px(c, x, y, i % 3 ? '#e8c890' : '#fff0c8', 1);
      } else {
        const y = (t * sp * 1.4 + i * 37) % h, x = ((i * 67 + t * (id === 'hanok' ? 14 : 34) + Math.sin(t * 1.6 + i) * 12) % 430) - 15, f = Math.floor(t * 5 + i) % 2;
        c.globalAlpha = 0.85; const col = id === 'hanok' ? (i % 3 ? '#ffb7d0' : '#fff0f6') : (i % 3 ? '#8ad06a' : '#e0e86a');
        c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), f ? 3 : 2, f ? 1 : 2);
      }
    }
    c.globalAlpha = 1;
  }
  function drawFighters(c) {
    const ps = [S.p1, S.cpu];
    const upOf = (p) => (p.hopT > 0 ? Math.round(Math.sin((p.hopT / HOP) * Math.PI) * p.hop) : 0);
    const at = (p) => (p.held ? carried(p) : [p.x + p.dx, upOf(p)]);
    /* 글쇠를 누르면 다음 기술의 자세를 잡고, 필살기 글을 치는 동안은 기를 모은다 */
    const gathers = (p) => p === S.p1 && S.kind === 'special' && S.phase === 'fight', cocks = (p) => p === S.p1 && S.kind === 'word' && S.phase === 'fight' && S.cock > 0 && S.st && S.st.v;
    const poseOf = (p) => (p.held ? F.DOWN : p.anim ? p.f : p.enter > 0 ? F.RUN[Math.floor(S.t * 13) % 4] : gathers(p) ? F.SA : cocks(p) ? ready(p, S.jabs) : p.walk && Math.floor(S.t * 9) % 2 ? F.WALK : idleF(p.id, S.t + p.side * 0.37));
    for (const p of ps) { const [x, up] = at(p); Juice.shadow(c, look(p), poseOf(p), x, FLOOR, up, { flip: p.side === 1 }); }
    const rim = STAGES[S.stageId].rim;
    const order = S.cpuAtk && S.cpuAtk.st === 'strike' ? [S.p1, S.cpu] : [S.cpu, S.p1];
    for (const p of order) {
      const sh = look(p);
      const gatherP = gathers(p), f = poseOf(p), sp = spring(p);
      const flip = p.side === 1, [X, up] = at(p), Y = FLOOR - up;
      if (gatherP) G.fxFrame(c, 'fx_' + def(p).fx, 'aura', Math.floor(S.t * 10) % 4, p.x + p.dx, FLOOR + 1, { alpha: 0.35 + S.chargeV * 0.65 });
      if (p === S.p1 && S.kind === 'super' && !S.cut && !S.ougi) {
        const fr = Math.floor(S.t * 12);
        if (S.superStage >= 1) G.fxFrame(c, 'fx_' + def(p).fx, 'aura', (fr + 2) % 4, p.x + p.dx - 9, FLOOR + 1, { alpha: 0.55, flip: true });
        if (S.superStage >= 2) G.fxFrame(c, 'fx_' + def(p).fx, 'aura', (fr + 1) % 4, p.x + p.dx + 9, FLOOR + 1, { alpha: 0.55 });
        G.fxFrame(c, 'fx_' + def(p).fx, 'aura', fr % 4, p.x + p.dx, FLOOR + 1, {});
      }
      if (p === S.cpu && S.rage && S.phase === 'fight') G.fxFrame(c, 'fx_red', 'aura', Math.floor(S.t * 10) % 4, p.x + p.dx, FLOOR + 1, { flip: true, alpha: 0.55 });
      if (p === S.cpu && S.cpuAtk && S.cpuAtk.st === 'windup' && S.cpuAtk.special) G.fxFrame(c, 'fx_' + def(p).fx, 'aura', Math.floor(S.t * 12) % 4, p.x + p.dx, FLOOR + 1, { flip: true, alpha: 0.9 });
      /* 초필살기에 묶인 상대는 부들부들 버틴다 */
      const held = p === S.cpu && S.kind === 'super' && !S.cut && !S.ougi && S.phase === 'fight';
      const x = X + (held ? (Math.floor(S.t * 22) % 2 ? 1 : -1) * (S.superStage >= 2 ? 2 : 1) : 0) + (G.fx.stop > 0 && p.vib ? (G.fx.stop & 2 ? p.vib : -p.vib) : 0); /* 맞고 멈춘 동안 부르르 떤다 */
      if (!G.fx.stop) p.vib = 0;
      if (p === S.p1 && ((S.kind === 'super' && !S.cut) || (S.ougi && S.ougi.ph !== 'title') || S.hold > 0)) {
        const fl = Math.floor(S.t * 20) % 2;
        Juice.actor(c, sh, f, x - 1, Y - 1 - fl, { ...sp, flip, sil: def(p).color, alpha: 0.85 });
        Juice.actor(c, sh, f, x + 1, Y - 1 - fl, { ...sp, flip, sil: def(p).color, alpha: 0.85 });
        Juice.actor(c, sh, f, x, Y - 2 - fl, { ...sp, flip, sil: '#ffffff', alpha: 0.6 });
        const rushing = S.ougi && S.ougi.ph === 'rush';
        for (let i = 1; i <= (rushing ? 3 : 2); i++) Juice.actor(c, sh, f, x - i * (rushing ? 12 : 6), Y, { ...sp, flip, sil: def(p).color, alpha: 0.32 / i });
      } else if (p.sm > 0) {
        const k = p.sm / SM, d = flip ? 1 : -1;
        for (let i = 2; i >= 1; i--) Juice.actor(c, sh, f, x + d * Math.round(i * 7 * k), Y, { ...sp, flip, sil: FX[def(p).fx][i], alpha: 0.5 * k });
      }
      Juice.actor(c, sh, f, x, Y, { ...sp, flip, rim });
      if (p === S.cpu && S.chill > 0) Juice.actor(c, sh, f, x, Y, { ...sp, flip, sil: '#a8ecff', alpha: 0.32 + 0.08 * Math.sin(S.t * 10) });
      if (p.flash > 0) Juice.actor(c, sh, f, x, Y, { ...sp, flip, sil: '#ffffff', alpha: 0.6 });
    }
    Juice.drawSwoosh(c, (p) => { const [x, up] = at(p); return [x, FLOOR - up, p.side === 0 ? 1 : -1]; });
    if (S.kind === 'super' && !S.cut) Juice.light(S.p1.x, FLOOR - 50, 110, FX[def(S.p1).fx][1], 0.5 + 0.4 * (S.superK || 0));
    if (S.ougi && S.ougi.ph === 'final') Juice.light(S.p1.x + 90, FLOOR - 62, 180, FX[def(S.p1).fx][1], 1);
    if (S.kind === 'special' && S.phase === 'fight' && !S.ougi) {
      const [ox, oy] = orbAt();
      Juice.light(ox, oy, 50 + S.chargeV * 50, FX[def(S.p1).fx][1], 0.35 + S.chargeV * 0.6);
      orb(c, ox, oy, def(S.p1).fx, clamp(S.chargeV + (S.tick > 0 ? 0.12 : 0), 0, 1), FLOOR);
    }
    if (S.cpuAtk && S.cpuAtk.st === 'windup') {
      const k = S.cpuAtk.t / S.cpuAtk.dur;
      if (Math.floor(S.t * 10) % 2) G.frame(c, look(S.cpu), S.cpu.f, S.cpu.x + S.cpu.dx, FLOOR, { flip: true, sil: '#ff3a4a', alpha: 0.25 + k * 0.3 });
      if (Math.floor(S.t * (8 + k * 12)) % 2) G.big(c, '!', S.cpu.x - 4, FLOOR - 128, { size: 24, color: S.cpuAtk.special ? 'purple' : 'red' });
      G.bar(c, S.cpu.x - 24, FLOOR + 6, 48, 3, k, ['#ffd0c0', '#ff4a4a', '#8a0a1e'], { bg: '#200a10' });
    }
  }
  function drawHud(c) {
    const p1 = S.p1, p2 = S.cpu;
    p1.shownHp = lerp(p1.shownHp, p1.hp, 0.06);
    p2.shownHp = lerp(p2.shownHp, p2.hp, 0.06);
    const bw = 132, by = 8, bh = 10, blink = Math.floor(S.t * 6) % 2;
    for (const p of [p1, p2]) {
      const L = p.side === 0, x = L ? 44 : G.W - 44 - bw, fx = L ? 5 : G.W - 35, f = def(p), low = p.hp <= 30;
      G.life(c, x, by, bw, bh, p.hp / 100, p.shownHp / 100, low ? (blink ? G.HP.hit : G.HP.low) : G.HP.ok, { rtl: L });
      G.pane(c, fx, 5, 30, 30, { rim: low && blink ? 'steel' : 'brass' });
      drawFace(c, p.id, fx, 5, 30, !L, p.skin);
      if (p.flash > 0) { c.fillStyle = 'rgba(255,40,40,.45)'; c.fillRect(fx, 5, 30, 30); }
      G.tag(c, L ? f.name : `${S.shadow ? '그림자' : f.name} · ${S.lv.name}`, L ? 42 : G.W - 42, 23, { align: L ? 'l' : 'r', trim: f.color });
      for (let i = 0; i < 2; i++) G.lamp(c, L ? 172 - i * 12 : G.W - 172 + i * 12, 29, i < p.wins);
    }
    const last = S.time <= 10 && S.phase === 'fight';
    G.pane(c, 183, 6, 34, 23, { bg: last && Math.floor(S.t * 4) % 2 ? '#6e1010' : '#17131a' });
    G.num(c, Math.ceil(S.time), 201, 22, { align: 'c', valign: 'm', color: last ? '#ff9a78' : '#ffc93a', bold: true, size: 24, ow: 0, outline: null });
    /* POW */
    const pw = 96, full1 = p1.pow >= 100, py = G.H - 12, hot = Math.floor(S.t * 8) % 2;
    G.life(c, 8, py, pw, 7, p1.pow / 100, 0, full1 ? (hot ? G.HP.max : G.HP.hit) : G.HP.pow, { bg: '#0e1626' });
    G.big(c, full1 ? '초필살기 ↑' : 'POW', 6, py - 11, { align: 'l', size: 12, ow: 1, color: full1 ? (hot ? 'gold' : 'red') : 'blue' });
    S.hit.push({ x: 4, y: G.H - 32, w: pw + 12, h: 32, f: () => trySuper() });
    G.life(c, G.W - 8 - pw, py, pw, 7, p2.pow / 100, 0, G.HP.foe, { bg: '#26100e', rtl: true });
    G.big(c, 'POW', G.W - 6, py - 11, { align: 'r', size: 12, ow: 1, color: 'red' });
    if (S.hitT > 0 && S.hits >= 2) {
      const pop = S.hitT > 2.3 ? 1.25 : 1, y = showing() ? 30 : 0; /* 알림 띠가 떠 있으면 그 아래로 비킨다 */
      G.big(c, `${S.hits}`, 24, 66 + y, { size: 24, color: S.hits >= 10 ? 'red' : 'gold', scale: pop });
      G.big(c, '연속 타격', 6, 85 + y, { align: 'l', size: 12, ow: 1, color: 'white' });
      if (S.stats.combo >= 2) G.tag(c, `위력 +${Math.min(10, S.stats.combo) * 4}%`, 6, 94 + y, { color: '#ffc93a' });
    }
    if (showing()) {
      const a = Math.min(1, S.banner.t * 3), y = 54;
      c.save(); c.globalAlpha = a * 0.84;
      c.fillStyle = S.banner.cpu ? '#400810' : '#081840';
      c.fillRect(0, y - 11, G.W, S.banner.sub ? 34 : 22);
      c.restore();
      G.big(c, S.banner.txt, 200, y, { size: 12, color: S.banner.cpu ? 'red' : 'gold', alpha: a });
      if (S.banner.sub) G.text(c, S.banner.sub, 200, y + 14, { align: 'c', valign: 'm', color: '#fff', alpha: a });
    }
    if (S.kind === 'super' && !S.cut) {
      const k = clamp(1 - S.superT / S.superMax, 0, 1);
      const hurry = k < 0.3 && Math.floor(S.t * 8) % 2;
      G.life(c, 122, 45, 156, 6, k, 0, hurry ? G.HP.hit : G.HP.max, { bg: '#26140a' });
    }
  }
  function drawCut(c) {
    const k = 1 - S.cut.t / CUT;
    const f = def(S.cut.who), col = FX[f.fx];
    c.fillStyle = '#05030c'; c.fillRect(-20, -20, G.W + 40, G.H + 40);
    const y = 36, h = 132;
    /* 위아래 테 */
    c.fillStyle = f.color; c.fillRect(0, y - 5, G.W, h + 10);
    c.fillStyle = '#ffffff'; c.fillRect(0, y - 2, G.W, 1); c.fillRect(0, y + h + 1, G.W, 1);
    for (let i = 0; i < h; i += 4) { c.fillStyle = shade(f.color, Math.round((0.1 + 0.32 * (1 - Math.abs(i - h / 2) / (h / 2))) * 20) / 20); c.fillRect(0, y + i, G.W, 4); }
    /* 집중선 */
    for (let i = 0; i < 40; i++) {
      const lx = ((i * 53 + k * 1600) % 520) - 60;
      c.fillStyle = i % 4 === 0 ? col[1] : 'rgba(255,255,255,.16)';
      c.fillRect(Math.round(G.W - lx), y + 2 + ((i * 29) % (h - 4)), 24 + (i % 3) * 14, 1);
    }
    /* 초상: 잔상 두 겹과 함께 미끄러져 들어온다 */
    const px = Math.round(-80 + ease.outCubic(Math.min(1, k * 3.2)) * 100);
    c.save(); c.beginPath(); c.rect(0, y, G.W, h); c.clip();
    G.fxFrame(c, 'elem', f.fx, k < 0.12 ? 0 : 1, px + 60, f.fx === 'rock' ? y + h : y + 62, { alpha: 0.9 });
    c.globalAlpha = 0.25; drawPortrait(c, f.portrait, px - 22, y - 26, 112, 224, { cut: true, skin: S.p1.skin });
    c.globalAlpha = 0.45; drawPortrait(c, f.portrait, px - 10, y - 26, 112, 224, { cut: true, skin: S.p1.skin });
    c.globalAlpha = 1; drawPortrait(c, f.portrait, px, y - 26, 112, 224, { cut: true, skin: S.p1.skin });
    c.restore();
    /* 붉은 '오의' 낙관 */
    if (k > 0.28) {
      const t = k - 0.28, ss = t < 0.06 ? 2.4 - t / 0.06 * 1.4 : 1, sw = Math.round(36 * ss);
      const cx = 172, cy = y + 34;
      c.fillStyle = '#6a0810'; c.fillRect(cx - (sw >> 1) - 1, cy - (sw >> 1) - 1, sw + 2, sw + 2);
      c.fillStyle = '#d8202a'; c.fillRect(cx - (sw >> 1), cy - (sw >> 1), sw, sw);
      c.fillStyle = '#ff7060'; c.fillRect(cx - (sw >> 1) + 2, cy - (sw >> 1) + 2, sw - 4, 1);
      G.text(c, '오의', cx, cy, { align: 'c', valign: 'm', color: '#fff', bold: true, size: 12, scale: ss });
    }
    /* 기술 이름이 쾅 */
    if (k > 0.42) {
      const t = k - 0.42, ns = t < 0.08 ? 3 - t / 0.08 * 2 : 1;
      G.big(c, f.super, 286, y + 70, { size: 24, color: 'gold', scale: ns });
    }
    if (k > 0.6) G.text(c, '초필살기 · 긴 글을 끝까지 쳐라!', 286, y + 106, { align: 'c', valign: 'm', color: '#fff' });
    if (k < 0.07) { c.fillStyle = `rgba(255,255,255,${(1 - k / 0.07).toFixed(2)})`; c.fillRect(0, 0, G.W, G.H); }
  }

  /* 이긴 선수(졌을 때는 상대)의 한마디 */
  /* 도장 깨기의 끝: 겨뤘던 셋이 뒤에 나란히 서고, 꽃종이가 날리는 가운데 이야기가 한 줄씩 나온다 */
  function drawEnding(c) {
    const t = S.phaseT, me = S.p1, cam = Math.round(lerp(18, 0, ease.outCubic(clamp(t / 5, 0, 1)))), rim = STAGES[S.stageId].rim;
    Stage.draw(c, S.stageId, -24, { t: S.t, cam, beat: S.t * 7, hot: t < 6 });
    c.fillStyle = 'rgba(20,6,30,.28)'; c.fillRect(0, 0, G.W, G.H);
    const pals = ladder(me.id).slice(0, 3), spot = [[108, -1], [302, 1], [46, -1]];
    pals.forEach((id, i) => {
      const k = ease.outCubic(clamp((t - 0.5 - i * 0.35) / 0.9, 0, 1)), [x, d] = spot[i], X = Math.round(x + d * (1 - k) * 160) - cam, f = k < 1 ? F.RUN[Math.floor(S.t * 12) % 4] : t > 3 + i * 0.3 && t < 5.5 ? F.POSE : idleF(id, S.t + i * 0.4);
      Juice.shadow(c, G.sheets[id], f, X, 176, 0, { flip: d > 0 }); Juice.actor(c, G.sheets[id], f, X, 176, { flip: d > 0, rim });
    });
    const f = t < 1.4 ? idleF(me.id, S.t) : t > 9 ? idleF(me.id, S.t) : F.WIN;
    Juice.shadow(c, look(me), f, 200 - cam, 184, 0); Juice.actor(c, look(me), f, 200 - cam, 184, { rim });
    if (!REDUCED) for (let i = 0; i < 70; i++) {
      const y = (t * (26 + (i * 13) % 30) + i * 53) % 236 - 8, x = (i * 71) % 410 + Math.sin(t * 1.8 + i) * 9, w = Math.abs(Math.sin(t * 5 + i * 1.3));
      c.fillStyle = ['#ffcf4a', '#ee513c', '#5ee7ff', '#ff8fd0', '#9dff6a', '#fffdf2'][i % 6]; c.fillRect(Math.round(x), Math.round(y), 1 + Math.round(w * 3), 2);
    }
    c.fillStyle = '#000'; c.fillRect(0, 0, G.W, 14); c.fillRect(0, 190, G.W, 34);
    const ln = ENDINGS[me.id], i = Math.min(2, Math.floor((t - 1) / 3.6)), q = (t - 1) - i * 3.6;
    if (t > 1) G.text(c, ln[i].slice(0, Math.floor(q * 18)), 200 - (G.textCanvas(ln[i], {}).width >> 1), 207, { valign: 'm', color: i === 2 ? '#ffe9a0' : '#ffffff' });
    if (t < 3) G.big(c, '도장 깨기 성공!', 200, 46, { size: 24, color: 'gold', scale: 1 + Math.max(0, 0.3 - t) * 3 });
    if (t > 2) G.text(c, 'Enter', 392, 7, { align: 'r', valign: 'm', color: '#8b8691' });
  }
  function drawQuote(c) {
    const t = S.phaseT - 0.7;
    if (t <= 0) return;
    const f = def(S.matchWin ? S.p1 : S.cpu), txt = S.matchWin ? f.win : f.cheer, y = 142;
    c.save(); c.globalAlpha = Math.min(1, t * 5);
    c.fillStyle = 'rgba(6,2,10,.9)'; c.fillRect(30, y, 340, 58);
    c.fillStyle = f.color; c.fillRect(30, y, 340, 2); c.fillRect(30, y + 56, 340, 2);
    drawFace(c, f.id, 34, y + 3, 52, false, (S.matchWin ? S.p1 : S.cpu).skin);
    G.text(c, f.name, 96, y + 15, { valign: 'm', color: f.color, bold: true });
    const cut = Math.floor(t * 24), brk = txt.length > 21 ? txt.lastIndexOf(' ', 22) : -1;
    const rows = brk > 0 ? [txt.slice(0, brk), txt.slice(brk + 1)] : [txt];
    let left = cut;
    rows.forEach((r, i) => { if (left > 0) G.text(c, (i ? '' : '“') + r.slice(0, left) + (i === rows.length - 1 && left >= r.length ? '”' : ''), 96, y + 31 + i * 15, { valign: 'm', color: '#fff' }); left -= r.length; });
    c.restore();
  }

  /* 로비 카드 미리보기: 두 선수가 번갈아 치고받는다 */
  function preview(c, t, w, h) {
    const fl = Math.max(h - 14, 126);
    c.save(); c.translate(0, fl - 210); Stage.draw(c, 'rooftop', Math.round((w - 448) / 2), { t, beat: t * 5 }); c.restore();
    const a = G.sheets.hanbit, b = G.sheets.musoe;
    /* 2.4초마다 한빛이 세 대, 무쇠가 두 대. 판이 돌 때마다 다른 기술이 나온다 */
    const cyc = t % 2.4, n = Math.floor(t / 2.4), turn = cyc < 1.2 ? 0 : 1, at = cyc - turn * 1.2, i = Math.floor(at / 0.3), u = at - i * 0.3;
    const ax = Math.round(w / 2 - 38), bx = Math.round(w / 2 + 38);
    let fa = null, fb = null, la = 0, lb = 0, mv = null;
    if (i < (turn ? 2 : 3)) {
      const list = (turn ? FIGHTERS.musoe : FIGHTERS.hanbit).combo;
      mv = list[(n * 3 + i) % list.length];
      const me = u < 0.07 ? mv[0] : mv[1], you = u < 0.07 ? null : turn && !i ? F.GUARD : mv[2] < 66 ? F.GUT : F.HIT;
      if (turn) { fb = me; lb = -10; if (you) fa = you; } else { fa = me; la = 10; if (you) fb = you; }
    }
    if (fa == null) fa = idleF('hanbit', t); if (fb == null) fb = idleF('musoe', t + 0.4);
    const rim = STAGES.rooftop.rim, snap = mv && u >= 0.07 ? (u < 0.1 ? 0.75 : u < 0.14 ? 1.12 : 1) : 1;
    Juice.shadow(c, a, fa, ax + la, fl, 0, { w: 18 }); Juice.shadow(c, b, fb, bx + lb, fl, 0, { w: 18, flip: true });
    Juice.actor(c, b, fb, bx + lb, fl, { flip: true, rim, reach: turn ? snap : 1 });
    Juice.actor(c, a, fa, ax + la, fl, { rim, reach: turn ? 1 : snap });
    if (mv && u >= 0.07) G.fxFrame(c, turn ? 'fx_rock' : 'fx_wind', !turn && i === 2 ? 'heavy' : 'light', Math.min(3, Math.floor(((u - 0.07) / 0.23) * 4)), turn ? ax + 18 : bx - 18, fl - mv[2], { flip: !!turn });
    G.bar(c, 25, 6, Math.floor(w / 2) - 30, 4, 0.7, ['#fff7c2', '#ffd23f', '#d08a00'], { bg: '#30080c' });
    G.bar(c, Math.ceil(w / 2) + 6, 6, Math.floor(w / 2) - 12, 4, 0.45, ['#fff7c2', '#ffd23f', '#d08a00'], { bg: '#30080c', rtl: true });
  }

  return {
    id: 'fight',
    preview,
    autoPause: true,
    howto: ['낱말을 치고 <b>Space</b>를 누르면 공격!', '안 틀리고 이어 치면 <b>짧은 글 필살기</b>', '상대에게 <b class="r">!</b>가 뜰 때 낱말을 끝내면 <b>카운터</b>', 'POW가 다 차면 <b>↑</b> 키로 <b>긴 글 초필살기</b>'],
    playing() { return !!S && S.phase !== 'select'; },
    stats() { return S ? S.stats : null; },
    photo(c) { const p = S.p1, lying = p.f === F.DOWN; c.translate(50 - Math.round(p.x + p.dx) - (lying ? 14 : 0), (lying ? 70 : 118) - FLOOR); drawStage(c); drawFighters(c); },
    flyTo() {
      if (!S || S.phase !== 'fight') return null;
      return S.kind === 'special' ? orbAt() : [S.cpu.x - 22, FLOOR - 64];
    },
    init(o) {
      S = { phase: 'select', t: 0, phaseT: 0, pick: 'hanbit', pickT: 1, lvI: clamp(Settings.get('fightLv') ?? 3, 0, 3), best: 0, queue: [], chargeV: 0, hit: [], cpuPick: null, st: null, wrongT: 0, banner: null, hits: 0, hitT: 0 };
      S.opts = o;
      Sound.loadVoice('ann', 'crowd', ...FIGHTER_IDS);
      loadSkins();
      if (o.retry && o.last) { Object.assign(S, o.last); Play.after(0, () => { if (S && S.phase === 'select') confirm(); }); }
      /* 다른 모드에서 세운 기록까지 보고 알맞은 상대를 추천한다 */
      const cur = S;
      Promise.all(['fight', 'runner', 'sing', 'raid'].map((m) => Store.myBest(m))).then((b) => {
        if (S !== cur) return;
        S.best = Math.max(0, ...b.map((x) => x || 0));
        if (S.phase !== 'select') return;
        if (Settings.get('fightLv') == null) S.lvI = recommended();
        renderPanel();
      }).catch(() => {});
      Sound.music.play(SONGS.lobby, 0);
      renderPanel();
      Play.touch(() => S && S.hit);
    },
    onKey(e) {
      if (S.phase === 'select') {
        const i = FIGHTER_IDS.indexOf(S.pick);
        const lv = (d) => { S.lvI = LV_ORDER[(LV_ORDER.indexOf(S.lvI) + d + 4) % 4]; Sound.sfx.move(); renderPanel(); };
        if (e.key === 'ArrowLeft') { choose(FIGHTER_IDS[(i + 3) % 4]); return true; }
        if (e.key === 'ArrowRight') { choose(FIGHTER_IDS[(i + 1) % 4]); return true; }
        if (e.key === 'ArrowUp') { lv(-1); return true; }
        if (e.key === 'ArrowDown') { lv(1); return true; }
        if (e.key === 'Tab') { const n = Math.min(2, tourOf(S.pick).c) + 1; if (n > 1) dress((wear(S.pick) + 1) % n); return true; }
        if (e.key === 'Enter' || e.key === ' ') { confirm(); return true; }
        return false;
      }
      if (S.phase === 'ending' && S.phaseT > 1 && (e.key === 'Enter' || e.key === ' ')) { S.phaseT = 99; return true; }
      if (S.phase === 'fight' && (e.key === 'ArrowUp' || e.key === 'Tab')) { trySuper(); return true; }
      return false;
    },
    /* 라운드를 시작하거나 싸우는 동안만 멈출 수 있다 */
    canPause() { return S.phase === 'round' || S.phase === 'fight'; },
    isMenu() { return S.phase === 'select'; },
    update(dt) {
      S.t += dt;
      S.pickT += dt;
      if (S.cheer > 0) S.cheer -= dt;
      S.crowdP = (S.crowdP || 0) + dt * (S.cheer > 0 ? 12 : (STAGES[S.stageId || FIGHTERS[S.pick].stage].crowd || {}).sp || 4);
      if (S.wrongT > 0) { S.wrongT -= dt; if (S.wrongT <= 0) renderPanel(); }
      if (S.counterT > 0) S.counterT -= dt;
      if (S.banner && S.banner.wait > 0) S.banner.wait -= dt; else if (S.banner && S.banner.t > 0) S.banner.t -= dt;
      if (S.hitT > 0) { S.hitT -= dt; if (S.hitT <= 0) S.hits = 0; }
      if (S.phase === 'select') return;
      S.phaseT += dt;
      if (S.phase === 'vs') {
        if (S.phaseT > 0.5 && !S.vsBoom) { S.vsBoom = true; Sound.sfx.boom(); G.shake(5, 0.3); G.flash('#ffffff', 0.6, 4); }
        if (S.phaseT > 2.6) start();
        return;
      }
      if (S.near > 0) S.near -= dt;
      S.nx = lerp(S.nx, S.near > 0 && S.kind === 'word' && S.phase === 'fight' && !S.freeze ? 38 : 0, 0.3);
      if (S.nx < 0.5) S.nx = 0;
      for (const p of [S.p1, S.cpu]) {
        stepAnim(p, dt);
        if (p.flash > 0) p.flash -= dt;
        if (p.sm > 0) p.sm -= dt;
        if (p.hopT > 0) { p.hopT -= dt; if (p.hopT <= 0) { p.land = 0.1; dust(p.x + p.dx, 6); } } else if (p.land > 0) p.land -= dt;
        if (p.held) { p.held.t += dt; if (p.held.t >= TOSS[2]) p.held = null; }
        /* 내가 바짝 붙어 있는 만큼(S.nx) 서로 달려드는 거리는 줄인다 */
        const base = p.side === 0 ? S.nx : 0;
        if (p.lunge > 0) { p.lunge -= dt; const k = p.lunge / 0.26; p.dx = Math.round(base + Math.sin(k * Math.PI) * (46 - S.nx)) * (p.side === 0 ? 1 : -1); } else p.dx = Math.round(base);
        if (p.stepT > 0) p.stepT -= dt;
        p.stepX = lerp(p.stepX || 0, p.stepT > 0 ? p.step : 0, 0.5);
        p.dx += Math.round(p.stepX) * (p.side === 0 ? 1 : -1);
        if (p.enter > 0) {
          p.enter = Math.max(0, p.enter - dt);
          p.dx += Math.round((p.enter / ENTER) * 190) * (p.side === 0 ? -1 : 1);
          if (!p.enter) { setAnim(p, [{ f: F.POSE, t: 0.52 }]); G.P.burst(p.x, FLOOR, { n: 8, cols: ['#e8dcc8', '#b0a090'], max: 90, g: 120, dir: -Math.PI / 2, spread: 1.4, type: 'px' }); Sound.sfx.swing(); }
        }
        p.walk = false;
        if (p.push > 0) { const d = Math.min(p.push, dt * 160); p.x += (p.side === 0 ? -d : d); p.push -= d; }
        else if (S.phase === 'fight') { const to = p.side === 0 && S.kind === 'special' ? BACK : HOME[p.side]; p.walk = Math.abs(to - p.x) > 3; p.x = lerp(p.x, to, 0.07); }
        p.x = clamp(p.x, 40, 360);
      }
      if (S.neg > 0) S.neg -= dt;
      if (S.tick > 0) S.tick -= dt;
      if (S.cock > 0) S.cock -= dt;
      S.chargeV = S.kind === 'special' ? lerp(S.chargeV, prog(), 0.2) : 0;
      if (S.ougi) ougiStep(dt);
      if (S.cut) {
        S.cut.t -= dt;
        const ck = 1 - S.cut.t / CUT;
        if (!S.cut.s1 && ck > 0.28) { S.cut.s1 = true; G.shake(5, 0.15); Sound.sfx.hit(1); }
        if (!S.cut.s2 && ck > 0.42) { S.cut.s2 = true; G.shake(9, 0.3); G.flash('#ffffff', 0.5, 6); Sound.sfx.boom(); }
        if (S.cut.t <= 0) { S.cut = null; if (S.phase === 'fight' && S.kind === 'super') startSuperTyping(); }
      }
      if (S.phase === 'round') {
        if (S.phaseT > 2.0) { S.phase = 'fight'; Typer.lock(false); Typer.focus(); Sound.sfx.go(); Sound.announce('fight'); }
        return;
      }
      if (S.phase === 'ko') {
        if (S.phaseT > 2.4) roundEnd();
        return;
      }
      if (S.phase === 'roundEnd') { if (S.phaseT > 2.4) afterRound(); return; }
      if (S.phase === 'match') {
        if (S.phaseT > 4.2 && S.cleared) { S.phase = 'ending'; S.phaseT = 0; S.p1.anim = null; { const q = $('#type-panel .ft-panel'); if (q) q.classList.add('rest'); } /* 더 칠 글이 없다 */ G.flash('#ffffff', 1, 1.6); S.stageId = def(S.p1).stage; Sound.music.play(SONGS.lobby, 0); return; }
        if (S.phaseT > 4.2 && !S.done) { S.done = true; results(); } return;
      }
      if (S.phase === 'ending') { if (S.phaseT > 12.5 && !S.done) { S.done = true; results(); } return; }
      if (S.phase !== 'fight') return;
      /* 글 치는 시간은 기 모으기(S.ougi)와 컷신이 끝난 뒤부터 센다 */
      if (S.kind === 'super' && !S.cut && !S.ougi) {
        S.superT += dt;
        S.superK = lerp(S.superK, prog(), 0.14);
        const sg = Math.min(2, Math.floor(prog() * 3));
        if (sg > S.superStage) superStage(sg);
        /* 둘레의 기가 빨려 들어온다. 칠수록 거세진다 */
        if (Math.random() < 0.25 + S.superK * 0.75) {
          const a = rand(0, Math.PI * 2), r = rand(60, 100), col = FX[def(S.p1).fx];
          G.P.add({ x: S.p1.x + Math.cos(a) * r, y: FLOOR - 56 + Math.sin(a) * r * 0.8, vx: -Math.cos(a) * r * 2.4, vy: -Math.sin(a) * r * 1.9, life: 0.38, col: pick([col[0], col[1], col[2]]), s: 1 + (S.superK > 0.5) });
        }
        if (S.superT >= S.superMax) { superFinish(false); return; }
        if (Math.floor(S.superT * 10) !== S.lastSp) {
          S.lastSp = Math.floor(S.superT * 10);
          const el = $('#ft-time');
          if (el) el.textContent = Math.max(0, S.superMax - S.superT).toFixed(1);
        }
        return;
      }
      if (S.freeze) return;
      if (S.hold > 0) { S.hold -= dt; return; }
      S.time -= dt;
      if (S.time <= 0) { S.time = 0; timeUp(); return; }
      /* 상대 시계: 얼어 있으면 반 빠르기 */
      const cdt = S.chill > 0 ? dt * 0.5 : dt;
      if (S.chill > 0) S.chill -= dt;
      S.cpuClock += cdt;
      S.cpu.pow = Math.min(100, S.cpu.pow + S.lv.powRate * cdt);
      if (!S.rage && S.lvI !== 3 && S.cpu.hp <= 34) enrage();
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
      if (S.phase === 'ending') { drawEnding(c); return; }
      if (S.neg > 0) {
        /* 반전 한 컷: 검은 바탕에 흰 그림자 */
        c.fillStyle = '#000'; c.fillRect(-40, -40, G.W + 80, G.H + 80);
        for (const p of [S.p1, S.cpu]) G.frame(c, look(p), p.anim ? p.f : F.IDLE[0], p.x + p.dx, FLOOR, { flip: p.side === 1, sil: '#ffffff' });
        if (S.ougi && S.ougi.ph === 'final') { const y = FLOOR - 62; c.fillStyle = '#fff'; c.fillRect(Math.round(S.p1.x + 24), y - 14, G.W, 28); }
        return;
      }
      const z = S.zoom;
      if (z) { c.save(); c.translate(200 - z.x * 2, 112 - z.y * 2); c.scale(2, 2); }
      drawStage(c);
      drawFighters(c);
      if (S.ougi && S.ougi.ph === 'final') drawBeam(c, S.ougi);
      G.P.draw(c);
      if (z) c.restore();
      if (S.ougi && S.ougi.ph === 'title') drawOugiTitle(c, S.ougi);
      else drawHud(c);
      if (S.cut && S.cut.t > 0) drawCut(c);
      if (S.phase === 'round') {
        if (S.phaseT < 1.3) G.big(c, S.round >= 3 ? 'FINAL ROUND' : `ROUND ${S.round}`, 200, 96, { size: 24, color: 'gold', scale: 1 + Math.max(0, 0.25 - S.phaseT) * 3 });
        else G.big(c, 'FIGHT!', 200, 96, { size: 36, color: 'red', scale: 1 + Math.max(0, 1.5 - S.phaseT) * 2 });
      }
      if (S.phase === 'ko' && !Juice.zoomed()) { if (S.koT == null) S.koT = S.t; G.big(c, S.timeover ? 'TIME OVER' : 'K.O.', 200, 96, { size: 36, color: 'red', scale: 1 + Math.max(0, 0.25 - S.t + S.koT) * 4 }); }
      if (S.phase === 'roundEnd') {
        const w = S.loser ? foe(S.loser) : null;
        G.big(c, !w ? 'DRAW' : w === S.p1 ? (S.perfect ? 'PERFECT!' : 'YOU WIN') : 'YOU LOSE', 200, 96, { size: 24, color: !w ? 'white' : w === S.p1 ? 'gold' : 'blue' });
      }
      if (S.phase === 'match') { G.big(c, S.matchWin ? 'VICTORY!' : 'GAME OVER', 200, 84, { size: 36, color: S.matchWin ? 'gold' : 'blue' }); drawQuote(c); }
    },
    destroy() {
      $('#type-panel').onclick = null;
      S = null;
    },
  };

  function start() {
    S.p1 = mkF(S.pick, 0);
    S.cpu = mkF(S.cpuPick, 1);
    S.lv = CPU_LV[S.lvI];
    S.p1.skin = mySkin(); S.cpu.skin = S.shadow ? 2 : 0;
    if (S.shadow) S.cpu.alt = shadowOf(S.cpuPick);
    S.cleared = false; S.gain = 0;
    S.words = wordsFor(S.lv.words);
    S.queue = [];
    S.specialTexts = [...Object.keys(TEXTS.idioms), ...TEXTS.proverbs.filter((x) => x.length <= 22)];
    S.usedSpecials = [];
    S.supers = superTexts();
    S.usedSupers = [];
    S.superCut = 0;
    S.stats = new Stats();
    S.round = 0;
    S.counters = 0; S.specialsN = 0; S.superN = 0; S.dmgDone = 0;
    Sound.music.play(SONGS[STAGES[S.stageId].song || 'raid'], 0);
    Coach.refresh();
    newRound();
    G.fit();
  }
})();

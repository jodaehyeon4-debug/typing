// 낱말 격투 — 낱말 하나 = 주먹 한 방, 콤보·필살기·K.O.
import { el, renderTarget, paintTarget, Stats, compare, strokes } from './common.js?v=17';
import { TypingInput } from '../input.js?v=17';
import { wordsOf, shuffle } from '../texts.js?v=17';
import { sfx, bgmPlay, bgmIntensity, bgmStop } from '../sfx.js?v=17';
import { shake, hitstop, isStopped, flash, floatText, banner } from '../fx.js?v=17';

import { ROSTER } from '../../arena/roster.js?v=17';
const COMBO_WORDS = [[3, '좋아'], [5, '잘한다'], [10, '굉장해'], [15, '엄청나'], [20, '멈출 수 없어'], [30, '전설의 손가락'], [50, '타자의 신']];
const ROUND_SEC = 60;

// 픽셀 격투장(pixelcore) — 캔버스와 엔진은 한 번만 만들고 판마다 다시 쓴다
let arenaCanvas = null, arenaP = null;
export function preloadArena() {
  if (!arenaP) {
    arenaCanvas = document.createElement('canvas');
    arenaCanvas.className = 'f-canvas';
    arenaP = import('../../arena/main.js?v=17').then(m => m.mountArena(arenaCanvas)).catch(e => { console.warn('격투장 로딩 실패', e); return null; });
  }
  return arenaP;
}

export class Fight {
  constructor(ctx) {
    this.ctx = ctx; this.level = ctx.opts.level || 1;
    this.fighter = ctx.opts.fighter || 'c1';
    this.foes = ROSTER.filter(r => r.id !== this.fighter);
    const me = ROSTER.find(r => r.id === this.fighter) || ROSTER[0];
    this.myName = me.name; this.special = me.special || '필살기';
    this.guard = null; this.guardT = 2;
  }

  start() {
    const { stage } = this.ctx;
    stage.className = 'stage mode-fight';
    stage.innerHTML = `
      <div class="f-view" id="f-view"></div>
      <div class="f-dim" id="f-dim"></div>
      <div class="f-hud">
        <div class="hp-box me"><div class="hp"><i id="f-php"></i><b id="f-php-lag"></b></div><div class="hp-name">${esc(this.ctx.student.name)} <small>${esc(this.myName)}</small></div></div>
        <div class="f-timer" id="f-timer">${ROUND_SEC}</div>
        <div class="hp-box foe"><div class="hp"><i id="f-ehp"></i><b id="f-ehp-lag"></b></div><div class="hp-name" id="f-ename"></div>
          <div class="f-atk" id="f-atk-box"><span id="f-atk-lbl">공격 준비</span><div class="f-atk-bar"><i id="f-atk"></i></div></div>
          <div class="f-guard" id="f-guard"></div></div>
      </div>
      <div class="f-round" id="f-round">1라운드</div>
      <div class="f-combo" id="f-combo"><span class="num">0</span><span class="lbl">연타</span><span class="cw"></span></div>
      <div class="f-type">
        <div class="f-pick hi" id="f-pick-hi"><span class="f-lv">▲ 상단</span><div class="f-word" id="f-word"></div></div>
        <div class="f-pick lo" id="f-pick-lo"><span class="f-lv">▼ 하단</span><div class="f-word" id="f-word2"></div></div>
        <div class="f-slot" id="f-slot"></div>
      </div>
      <div class="f-power"><span>필살기</span><div class="f-super-bar"><i id="f-super"></i></div><b id="f-super-lbl"></b></div>
      <div class="f-help">위 낱말 = 상단 공격 · 아래 낱말 = 하단 공격 · 상대가 막는 쪽 반대로 치면 빈틈 · 게이지가 붉을 때 맞히면 받아치기</div>`;
    const q = id => stage.querySelector('#' + id);
    this.$ = { php: q('f-php'), plag: q('f-php-lag'), dim: q('f-dim'), ehp: q('f-ehp'), lag: q('f-ehp-lag'), ename: q('f-ename'), timer: q('f-timer'), round: q('f-round'),
      combo: q('f-combo'), view: q('f-view'), atk: q('f-atk'), sup: q('f-super'), supLbl: q('f-super-lbl'),
      word: q('f-word'), word2: q('f-word2'), pickHi: q('f-pick-hi'), pickLo: q('f-pick-lo'), guard: q('f-guard'), atkLbl: q('f-atk-lbl'), slot: q('f-slot'), heat: stage.querySelector('.f-heat') };
    this.$.slot.appendChild(this.ctx.input);
    this.ctx.input.className = 'type-input fight-input';
    this.ctx.input.placeholder = '';

    this.stats = new Stats();
    this.php = 100; this.combo = 0; this.maxCombo = 0; this.superG = 0; this.kos = 0; this.round = 1;
    this.words = []; this.wordIdx = 0; this.crits = 0; this.hits = 0; this.misses = 0;
    this.time = ROUND_SEC; this.over = false; this.lastT = performance.now();
    this.pendingHits = []; this.enemyHitsLeft = 0; this.enemyDmg = 0;
    this.arena = null;
    preloadArena().then(a => {
      if (this.over || !a) { if (!a) this.$.view.classList.add('fallback'); return; }
      this.$.view.appendChild(arenaCanvas);
      this.arena = a;
      a.setRoster(this.fighter).then(() => { if (this.over) return; a.reset(); });
      a.hooks.onHit = (who, h, big, blocked) => this.onArenaHit(who, h, big, blocked);
      a.hooks.onLand = (who, ko) => this.onArenaLand(who, ko);
      a.hooks.onOugi = phase => this.onOugi(phase);
    });
    this.spawnEnemy();
    this.nextWord();

    this.ti = new TypingInput(this.ctx.input, {
      spaceSubmits: true,
      onChange: v => this.onChange(v),
      onSubmit: v => this.onSubmit(v),
      onKey: () => this.stats.start()
    });
    bgmPlay('fight');
    this.ctx.fxLayer.dataset.mode = 'fight';
    banner(this.ctx.fxLayer, '싸워라', 'b-fight', 900);
    sfx.count(true);
    this.raf = requestAnimationFrame(t => this.loop(t));
  }

  deck() {
    // 단계별 낱말 섞기 — 라운드가 오르면 더 어려운 낱말이 섞인다
    const lv = Math.min(3, this.level + Math.floor((this.round - 1) / 2));
    let pool = wordsOf(lv);
    if (lv > 1) pool = pool.concat(shuffle(wordsOf(lv - 1)).slice(0, Math.floor(pool.length / 3)));
    return shuffle(pool);
  }

  spawnEnemy() {
    const e = this.foes[(this.round - 1) % this.foes.length];
    this.enemy = { ...e, max: 420 + (this.round - 1) * 140 };
    this.enemy.hp = this.enemy.max;
    this.$.ename.textContent = e.name;
    this.$.lag.style.width = '100%';
    if (this.arena && this.round > 1) this.arena.spawn(this.round - 1);
    this.$.round.textContent = this.round + '라운드';
    if (this.$.guard) this.setGuard(null, 2.5);
    this.$.round.classList.remove('pop'); void this.$.round.offsetWidth; this.$.round.classList.add('pop');
    this.updateBars();
  }

  nextWord(isSuper = false) {
    if (!this.words.length || this.wordIdx >= this.words.length) { this.words = this.deck(); this.wordIdx = 0; }
    let w = this.words[this.wordIdx++];
    if (isSuper) {
      const hard = shuffle(wordsOf(3)).filter(x => x.length >= 4);
      w = hard[0] || w;
    }
    // 하단 낱말: 첫 글자가 다른 것으로 (치는 도중에 어느 쪽인지 갈리게)
    let w2 = null;
    if (!isSuper) {
      for (let k = 0; k < 12 && !w2; k++) {
        if (this.wordIdx >= this.words.length) { this.words = this.deck(); this.wordIdx = 0; }
        const c = this.words[this.wordIdx++];
        const cho = x => { const k = x.charCodeAt(0) - 0xAC00; return k >= 0 && k < 11172 ? Math.floor(k / 588) : x[0]; };
        if (c !== w && cho(c) !== cho(w)) w2 = c;   // 첫 자음부터 달라야 치는 순간 어느 쪽인지 갈린다
      }
    }
    this.target = w; this.target2 = w2;
    this.isSuper = isSuper;
    this.wordT0 = performance.now();
    // 적 공격까지 남은 시간: 낱말 길이 + 단계 + 라운드에 따라
    const base = (2.2 + strokes(w) * 0.32) * [1.35, 1.1, 0.95][this.level - 1];
    this.atkMax = Math.max(1.6, base * Math.pow(0.93, this.round - 1)) * (isSuper ? 1.6 : 1);
    this.atkT = 0;
    renderTarget(this.$.word, w);
    if (w2) renderTarget(this.$.word2, w2);
    this.$.pickLo.style.display = w2 ? '' : 'none';
    this.$.pickHi.querySelector('.f-lv').textContent = isSuper ? '★ 필살기' : '▲ 상단';
    this.$.pickHi.classList.remove('on'); this.$.pickLo.classList.remove('on');
    this.$.word.classList.toggle('super', isSuper);
    this.atkLevel = Math.random() < 0.5 ? 'high' : 'low';
    this.$.atkLbl.textContent = this.atkLevel === 'low' ? '하단 공격 준비' : '상단 공격 준비';
    this.$.word.classList.remove('pop'); void this.$.word.offsetWidth; this.$.word.classList.add('pop');
  }

  onChange(v) {
    this.stats.start();
    const r = compare(v, this.target);
    // 두 낱말 중 지금 치는 쪽만 칠하고 다른 쪽은 흐리게
    const r2 = this.target2 ? compare(v, this.target2) : null;
    const lowSide = r2 && v && r2.badCount < r.badCount;
    paintTarget(this.$.word, lowSide ? compare('', this.target).states : r.states);
    this.$.word.classList.toggle('err', !lowSide && r.badCount > 0);
    if (r2) { paintTarget(this.$.word2, lowSide ? r2.states : compare('', this.target2).states); this.$.word2.classList.toggle('err', lowSide && r2.badCount > 0); }
    this.$.pickHi.classList.toggle('on', !!v && !lowSide);
    this.$.pickLo.classList.toggle('on', !!lowSide);
  }

  onSubmit(v) {
    if (this.over) return;
    v = v.trim();
    this.ti.clear();
    if (!v || this.koLock) return;     // K.O. 연출 중에는 입력을 받지 않는다
    if (this.cineUntil && performance.now() < this.cineUntil) return;   // 오의 연출 중에도
    this.stats.start();
    if (v === this.target) this.hit('high');
    else if (this.target2 && v === this.target2) this.hit('low');
    else this.miss(v);
  }

  hit(level = 'high') {
    // 상대 공격 직전에 맞히면 받아치기
    if (!this.isSuper && this.atkT / this.atkMax > 0.72 && !this.pauseAtk) { this.parry(); return; }
    const word = level === 'low' ? this.target2 : this.target;
    const st = strokes(word);
    // 막는 쪽으로 치면 막힘, 반대쪽이면 빈틈
    const blocked = !this.isSuper && this.guard === level;
    const opened = !this.isSuper && this.guard && this.guard !== level;
    const dt = (performance.now() - this.wordT0) / 1000;
    const crit = dt < 0.45 + st * 0.22;
    this.stats.okStrokes += st; this.stats.okChars += word.length;
    if (blocked) this.combo = 0;
    this.combo++; this.hits++; this.maxCombo = Math.max(this.maxCombo, this.combo);
    if (crit) this.crits++;
    let dmg = Math.round(st * 4 * (1 + Math.min(this.combo, 40) * 0.05) * (crit ? 1.5 : 1));
    const wasSuper = this.isSuper;
    if (wasSuper) dmg *= 4;
    if (blocked) dmg = Math.max(1, Math.round(dmg * 0.25));
    if (opened) dmg = Math.round(dmg * 1.4);
    this.enemy.hp = Math.max(0, this.enemy.hp - dmg);
    if (blocked) { const fp = this.foeScreen(); floatText(this.ctx.fxLayer, fp.x, fp.y - 50, '막힘', 'ft-miss'); }
    else if (opened) { const fp = this.foeScreen(); floatText(this.ctx.fxLayer, fp.x, fp.y - 50, '빈틈!', 'ft-crit'); this.setGuard(null, 0.6); }

    // 낱말 = 공격 입력. 실제 맞는 순간(엔진이 알려 줌)에 소리·흔들림·숫자가 나온다
    const power = st <= 5 ? 1 : st <= 9 ? 2 : 3;
    const willKO = this.enemy.hp <= 0;
    if (wasSuper) {
      // 필살기는 여섯 번 치고 마지막 기술이 날아간다 — 피해를 나눠 숫자가 맞는 순간마다 뜨게
      const parts = [0.06, 0.06, 0.08, 0.08, 0.1, 0.12, 0.5];
      for (const k of parts) this.pendingHits.push({ dmg: Math.round(dmg * k), crit: true, big: k === 0.5 });
    } else this.pendingHits.push({ dmg, crit, big: this.combo % 10 === 0, blocked });
    if (wasSuper) {
      sfx.charge(); this.superG = 0;
      // 오의 연출 중(약 4초)에는 시계·상대 공격이 멈춘다
      this.cineUntil = performance.now() + 4200;
      if (this.arena) this.arena.superArt(willKO); else this.onArenaHit('me', { kind: 'high' }, true);
    } else {
      this.superG = Math.min(100, this.superG + (crit ? 8 : 5) + Math.min(this.combo, 5));
      if (this.arena) { if (willKO) this.arena.ko(); this.arena.attack(power, crit, level, blocked && !willKO); } else this.onArenaHit('me', { kind: level }, crit);
      if (this.combo > 0 && this.combo % 12 === 0 && this.arena) { this.arena.dizzy(1.4); this.setGuard(null, 1.6); banner(this.ctx.fxLayer, '어질어질', 'b-combo', 900); }
    }
    this.showCombo();
    this.updateBars();
    if (willKO) { this.isSuperKO = wasSuper; this.ko(); return; }
    const goSuper = this.superG >= 100;
    if (goSuper) { banner(this.ctx.fxLayer, '필살기 준비!', 'b-ready', 900); sfx.charge(); }
    this.nextWord(goSuper);
  }

  /** 엔진에서 실제로 주먹·발이 닿은 순간 */
  onArenaHit(who, h, big, blocked) {
    if (who === 'me') {
      const d = this.pendingHits.shift() || { dmg: 0, crit: false, big };
      if (blocked || d.blocked) {
        sfx.line(); shake(0.12);
        const p = this.foeScreen(); if (d.dmg) floatText(this.ctx.fxLayer, p.x, p.y - 20, String(d.dmg), 'ft-dmg');
        this.lagBars(); return;
      }
      const { x, y } = this.foeScreen();
      sfx.punch(Math.min(this.combo, 20) / 20);
      if (d.crit || big) sfx.combo(this.combo);
      shake(big ? 0.75 : d.crit ? 0.42 : 0.26);
      hitstop(big ? 110 : 50);
      if (d.dmg) {
        // 연타가 쌓일수록 숫자가 커지고 흔들림이 세진다
        const ft = floatText(this.ctx.fxLayer, x + (Math.random() - 0.5) * 30, y - 20, (d.crit ? '치명타 ' : '') + d.dmg, big ? 'ft-super' : d.crit ? 'ft-crit' : 'ft-dmg');
        if (ft) ft.style.setProperty('--cs', (1 + Math.min(this.combo, 30) * 0.03).toFixed(2));
      }
      if (this.combo >= 5) shake(Math.min(0.6, 0.2 + this.combo * 0.012));
      this.lagBars();
    } else {
      sfx.hurt(); shake(0.5); hitstop(80);
      flash(this.ctx.flashEl, '#ff2a2a', 120);
      const n = this.enemyHitsLeft > 0 ? this.enemyDmg : 4;
      this.enemyHitsLeft--;
      this.damagePlayer(n, '');
    }
  }

  onArenaLand(who, ko) {
    if (who === 'foe' && ko) this.koBanner();
  }

  parry() {
    this.parries = (this.parries || 0) + 1;
    this.stats.okStrokes += strokes(this.target); this.stats.okChars += this.target.length;
    this.atkT = 0;
    this.superG = Math.min(100, this.superG + 22);
    // 받아치기는 손해가 아니라 이득: 콤보가 이어지고 반격 피해가 들어간다
    this.combo++; this.hits++; this.maxCombo = Math.max(this.maxCombo, this.combo);
    const dmg = Math.round(strokes(this.target) * 6);
    this.enemy.hp = Math.max(1, this.enemy.hp - dmg);
    { const fp = this.foeScreen(); floatText(this.ctx.fxLayer, fp.x, fp.y - 30, '반격 ' + dmg, 'ft-crit'); }
    this.showCombo && this.showCombo();
    sfx.super(); shake(0.4); hitstop(120);
    banner(this.ctx.fxLayer, '받아치기', 'b-ready', 800);
    if (this.arena) this.arena.parry();
    this.updateBars(); this.lagBars();
    this.nextWord(this.superG >= 100);
  }

  /** 상대 파이터의 화면 좌표 (엔진은 정수 배율로 가운데 맞춰 그린다) */
  foeScreen(who = 'foe') {
    const c = this.$.view.getBoundingClientRect();
    if (!this.arena) return { x: c.left + c.width * 0.66, y: c.top + c.height * 0.55 };
    const p = this.arena.pos(who), k = Math.max(1, Math.floor(Math.min(c.width / p.W, c.height / p.H)));
    return { x: c.left + (c.width - p.W * k) / 2 + p.x * k, y: c.top + (c.height - p.H * k) / 2 + p.y * k };
  }

  impact(x, y, kind) {
    const e = el('div', 'impact ' + kind);
    e.style.left = x + 'px'; e.style.top = y + 'px';
    this.ctx.fxLayer.appendChild(e);
    setTimeout(() => e.remove(), 420);
  }

  miss(v) {
    this.misses++;
    this.stats.badChars += Math.max(v.length, this.target.length);
    sfx.miss();
    if (this.combo >= 5) floatText(this.ctx.fxLayer, innerWidth * 0.2, innerHeight * 0.35, `${this.combo} 콤보 끊김!`, 'ft-miss');
    this.combo = 0; this.showCombo();
    shake(0.25);
    this.$.word.classList.remove('shake-x'); void this.$.word.offsetWidth; this.$.word.classList.add('shake-x');
    if (this.arena) this.arena.comboReset();
    floatText(this.ctx.fxLayer, innerWidth * 0.5, innerHeight * 0.36, '빗나감', 'ft-miss');
  }

  enemyAttack() {
    const n = 2 + (this.round > 2 ? 1 : 0);
    this.enemyHitsLeft = n; this.enemyDmg = Math.round((12 + this.round * 2) / n);
    this.setGuard(null, 1.2);
    if (this.arena) this.arena.enemyCombo(n, this.atkLevel); else this.onArenaHit('foe', { kind: 'high' }, false);
    this.combo = 0; this.showCombo(); this.pendingHits.length = 0;
    this.ti.clear();   // 치던 낱말은 버리고 새 낱말로
    this.nextWord(this.isSuper);
  }

  damagePlayer(n, text) {
    this.php = Math.max(0, this.php - n);
    this.ctx.vignetteEl.classList.remove('hit'); void this.ctx.vignetteEl.offsetWidth; this.ctx.vignetteEl.classList.add('hit');
    if (text) floatText(this.ctx.fxLayer, innerWidth * 0.18, innerHeight * 0.2, text, 'ft-miss');
    this.updateBars(); this.lagBars();
    if (this.php <= 0) { if (this.arena) this.arena.lose(); this.finish('체력이 바닥났다'); }
  }

  ko() {
    this.kos++;
    this.pauseAtk = true; this.koShown = false; this.koLock = true;
    this.$.word.innerHTML = '';
    this.php = Math.min(100, this.php + 20);
    if (!this.arena) this.koBanner();
    clearTimeout(this.koT);
    this.koT = setTimeout(() => this.koBanner(), this.isSuperKO ? 8500 : 2600);   // 엔진이 늦으면 그래도 띄운다
  }

  koBanner() {
    if (this.koShown || this.over) return;
    this.koShown = true; clearTimeout(this.koT);
    sfx.ko(); shake(1); flash(this.ctx.flashEl, '#fff', 260);
    banner(this.ctx.fxLayer, 'K.O.', 'b-ko', 1500);
    if (this.arena) setTimeout(() => !this.dead && this.arena && this.arena.win(), 300);
    setTimeout(() => {
      if (this.over) return;
      this.round++; this.pauseAtk = false; this.koLock = false;
      bgmIntensity(Math.min(1, (this.round - 1) * 0.25));
      this.spawnEnemy(); this.nextWord(this.superG >= 100);
    }, 1900);
  }

  lagBars() {
    setTimeout(() => { if (!this.$) return; this.$.lag.style.width = (this.enemy.hp / this.enemy.max * 100) + '%'; this.$.plag.style.width = this.php + '%'; }, 380);
  }

  showCombo() {
    const c = this.$.combo;
    c.querySelector('.num').textContent = this.combo;
    c.style.setProperty('--cs', (1 + Math.min(this.combo, 40) * 0.015).toFixed(2));
    c.classList.toggle('hot', this.combo >= 10); c.classList.toggle('fire', this.combo >= 20);
    c.classList.toggle('show', this.combo >= 2);
    c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump');
    const cw = COMBO_WORDS.filter(([n]) => this.combo === n).map(x => x[1])[0];
    if (cw) { c.querySelector('.cw').textContent = cw; banner(this.ctx.fxLayer, cw, 'b-combo', 800); sfx.combo(this.combo + 5); }
    else if (this.combo < 3) c.querySelector('.cw').textContent = '';
    const heat = Math.min(1, this.combo / 25);
    this.ctx.stage.style.setProperty('--heat', heat.toFixed(2));
  }

  onOugi(phase) {
    if (this.dead) return;
    if (phase === 'cut') { sfx.super ? sfx.super() : sfx.nitro(); shake(0.5); }
    if (phase === 'title') {
      // 화면 가운데에 붓글씨처럼 기술 이름이 쾅 찍힌다
      const el = document.createElement('div');
      el.className = 'ougi-title';
      el.innerHTML = `<span class="seal">오의</span><b>${this.special}</b>`;
      this.ctx.fxLayer.appendChild(el);
      setTimeout(() => el.remove(), 900);
      sfx.ko(); shake(0.7); flash(this.ctx.flashEl, '#fff', 90);
    }
    if (phase === 'impact') { sfx.ko(); shake(1); flash(this.ctx.flashEl, '#fff', 260); }
  }

  setGuard(level, sec = 2.5) {
    this.guard = level; this.guardT = sec;
    if (this.arena) this.arena.setGuard(level);
    const g = this.$.guard;
    g.textContent = level === 'high' ? '▲ 상단을 막는 중 → 하단으로!' : level === 'low' ? '▼ 하단을 막는 중 → 상단으로!' : '';
    g.className = 'f-guard' + (level ? ' on ' + level : '');
    this.$.pickHi.classList.toggle('blocked', level === 'high');
    this.$.pickLo.classList.toggle('blocked', level === 'low');
  }

  updateBars() {
    this.$.php.style.width = this.php + '%';
    this.$.php.classList.toggle('low', this.php < 30);
    const p = this.enemy.hp / this.enemy.max * 100;
    this.$.ehp.style.width = p + '%';
    this.$.sup.style.width = this.superG + '%';
    this.$.sup.parentElement.classList.toggle('full', this.superG >= 100);
    this.$.supLbl.textContent = this.superG >= 100 ? '가득' : '';
  }

  loop(t) {
    if (this.over) return;
    const dt = Math.min(0.1, (t - this.lastT) / 1000); this.lastT = t;
    if (!isStopped() && this.stats.t0) {
      // K.O. 연출 동안은 시계도, 타수 재는 시간도 멈춘다
      const cine = this.cineUntil && performance.now() < this.cineUntil;
      if (this.koLock || cine) this.stats.t0 += dt * 1000; else this.time -= dt;
      if (cine) { this.raf = requestAnimationFrame(tt => this.loop(tt)); return; }
      if (!this.pauseAtk && !this.koLock) {
        this.guardT -= dt;
        if (this.guardT <= 0) {
          const r = Math.random(), none = [0.5, 0.3, 0.2][this.level - 1];
          this.setGuard(r < none ? null : r < none + (1 - none) / 2 ? 'high' : 'low', 2.2 + Math.random() * 1.6);
        }
      }
      if (!this.pauseAtk) {
        this.atkT += dt;
        if (this.atkT >= this.atkMax) this.enemyAttack();
      }
      const left = Math.max(0, Math.ceil(this.time));
      if (left !== this._left) {
        this._left = left; this.$.timer.textContent = left;
        this.$.timer.classList.toggle('hurry', left <= 10);
        if (left <= 5 && left > 0) sfx.count();
      }
      if (this.time <= 0) { this.finish('시간 끝'); return; }
    }
    this.$.atk.style.width = Math.min(100, this.atkT / this.atkMax * 100) + '%';
    this.$.atk.parentElement.parentElement.classList.toggle('danger', this.atkT / this.atkMax > 0.72);
    this.raf = requestAnimationFrame(tt => this.loop(tt));
  }

  finish(reason) {
    if (this.over) return;
    this.over = true;
    cancelAnimationFrame(this.raf);
    this.ti.destroy();
    banner(this.ctx.fxLayer, reason, 'b-ko', 1400);
    sfx.win(); bgmStop();
    const cpm = this.stats.t0 ? this.stats.cpm() : 0;
    setTimeout(() => !this.dead && this.arena && this.arena.pause(), 1500);
    setTimeout(() => this.ctx.onEnd({
      mode: 'fight', cpm, acc: this.stats.acc(), strokes: this.stats.okStrokes,
      head: reason,
      stats: [['K.O.', this.kos + '명'], ['받아치기', (this.parries || 0) + '번'], ['최대 콤보', this.maxCombo], ['맞힌 낱말', this.hits + '개'], ['치명타', this.crits + '번'], ['실수', this.misses + '번'], ['정확도', this.stats.acc() + '%']]
    }), 1500);
  }

  destroy() {
    this.over = true; this.dead = true; delete this.ctx.fxLayer.dataset.mode; cancelAnimationFrame(this.raf); this.ti && this.ti.destroy(); bgmStop();
    if (this.arena) this.arena.pause();
  }
}

function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

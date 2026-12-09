// 낱말 격투 — 낱말 하나 = 주먹 한 방, 콤보·필살기·K.O.
import { el, renderTarget, paintTarget, Stats, compare, strokes } from './common.js?v=11';
import { TypingInput } from '../input.js?v=11';
import { wordsOf, shuffle } from '../texts.js?v=11';
import { sfx, bgmPlay, bgmIntensity, bgmStop } from '../sfx.js?v=11';
import { shake, hitstop, isStopped, flash, floatText, banner } from '../fx.js?v=11';

import { ROSTER } from '../../arena/roster.js?v=11';
const COMBO_WORDS = [[3, '좋아'], [5, '잘한다'], [10, '굉장해'], [15, '엄청나'], [20, '멈출 수 없어'], [30, '전설의 손가락'], [50, '타자의 신']];
const ROUND_SEC = 60;

// 픽셀 격투장(pixelcore) — 캔버스와 엔진은 한 번만 만들고 판마다 다시 쓴다
let arenaCanvas = null, arenaP = null;
export function preloadArena() {
  if (!arenaP) {
    arenaCanvas = document.createElement('canvas');
    arenaCanvas.className = 'f-canvas';
    arenaP = import('../../arena/main.js?v=11').then(m => m.mountArena(arenaCanvas)).catch(e => { console.warn('격투장 로딩 실패', e); return null; });
  }
  return arenaP;
}

export class Fight {
  constructor(ctx) {
    this.ctx = ctx; this.level = ctx.opts.level || 1;
    this.fighter = ctx.opts.fighter || 'c1';
    this.foes = ROSTER.filter(r => r.id !== this.fighter);
    this.myName = (ROSTER.find(r => r.id === this.fighter) || ROSTER[0]).name;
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
          <div class="f-atk" id="f-atk-box"><span>공격 준비</span><div class="f-atk-bar"><i id="f-atk"></i></div></div></div>
      </div>
      <div class="f-round" id="f-round">1라운드</div>
      <div class="f-combo" id="f-combo"><span class="num">0</span><span class="lbl">연타</span><span class="cw"></span></div>
      <div class="f-type">
        <div class="f-word" id="f-word"></div>
        <div class="f-slot" id="f-slot"></div>
      </div>
      <div class="f-power"><span>필살기</span><div class="f-super-bar"><i id="f-super"></i></div><b id="f-super-lbl"></b></div>
      <div class="f-help">낱말 = 공격 입력 · <kbd>Enter</kbd>나 <kbd>띄어쓰기</kbd> · 긴 낱말은 강공격 · 상대 게이지가 붉을 때 맞히면 받아치기</div>`;
    const q = id => stage.querySelector('#' + id);
    this.$ = { php: q('f-php'), plag: q('f-php-lag'), dim: q('f-dim'), ehp: q('f-ehp'), lag: q('f-ehp-lag'), ename: q('f-ename'), timer: q('f-timer'), round: q('f-round'),
      combo: q('f-combo'), view: q('f-view'), atk: q('f-atk'), sup: q('f-super'), supLbl: q('f-super-lbl'),
      word: q('f-word'), slot: q('f-slot'), heat: stage.querySelector('.f-heat') };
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
      a.hooks.onHit = (who, h, big) => this.onArenaHit(who, h, big);
      a.hooks.onLand = (who, ko) => this.onArenaLand(who, ko);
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
    this.target = w;
    this.isSuper = isSuper;
    this.wordT0 = performance.now();
    // 적 공격까지 남은 시간: 낱말 길이 + 단계 + 라운드에 따라
    const base = (2.2 + strokes(w) * 0.32) * [1.35, 1.1, 0.95][this.level - 1];
    this.atkMax = Math.max(1.6, base * Math.pow(0.93, this.round - 1)) * (isSuper ? 1.6 : 1);
    this.atkT = 0;
    renderTarget(this.$.word, w);
    this.$.word.classList.toggle('super', isSuper);
    this.$.word.classList.remove('pop'); void this.$.word.offsetWidth; this.$.word.classList.add('pop');
  }

  onChange(v) {
    this.stats.start();
    const r = compare(v, this.target);
    paintTarget(this.$.word, r.states);
    this.$.word.classList.toggle('err', r.badCount > 0);
  }

  onSubmit(v) {
    if (this.over) return;
    v = v.trim();
    this.ti.clear();
    if (!v || this.koLock) return;     // K.O. 연출 중에는 입력을 받지 않는다
    this.stats.start();
    const ok = v === this.target;
    if (ok) this.hit(); else this.miss(v);
  }

  hit() {
    // 상대 공격 직전에 맞히면 받아치기
    if (!this.isSuper && this.atkT / this.atkMax > 0.72 && !this.pauseAtk) { this.parry(); return; }
    const st = strokes(this.target);
    const dt = (performance.now() - this.wordT0) / 1000;
    const crit = dt < 0.45 + st * 0.22;
    this.stats.okStrokes += st; this.stats.okChars += this.target.length;
    this.combo++; this.hits++; this.maxCombo = Math.max(this.maxCombo, this.combo);
    if (crit) this.crits++;
    let dmg = Math.round(st * 4 * (1 + Math.min(this.combo, 40) * 0.05) * (crit ? 1.5 : 1));
    const wasSuper = this.isSuper;
    if (wasSuper) dmg *= 4;
    this.enemy.hp = Math.max(0, this.enemy.hp - dmg);

    // 낱말 = 공격 입력. 실제 맞는 순간(엔진이 알려 줌)에 소리·흔들림·숫자가 나온다
    const power = st <= 5 ? 1 : st <= 9 ? 2 : 3;
    const willKO = this.enemy.hp <= 0;
    this.pendingHits.push({ dmg, crit, big: wasSuper || this.combo % 10 === 0 });
    if (wasSuper) {
      sfx.charge(); this.superG = 0;
      banner(this.ctx.fxLayer, '필살 · 키보드 폭풍권', 'b-super', 1500);
      this.$.dim.classList.add('on'); setTimeout(() => this.$.dim.classList.remove('on'), 2200);
      if (this.arena) this.arena.superArt(willKO); else this.onArenaHit('me', { kind: 'high' }, true);
    } else {
      this.superG = Math.min(100, this.superG + (crit ? 8 : 5) + Math.min(this.combo, 5));
      if (this.arena) { if (willKO) this.arena.ko(); this.arena.attack(power, crit); } else this.onArenaHit('me', { kind: 'high' }, crit);
    }
    this.showCombo();
    this.updateBars();
    if (willKO) { this.isSuperKO = wasSuper; this.ko(); return; }
    const goSuper = this.superG >= 100;
    if (goSuper) { banner(this.ctx.fxLayer, '필살기 준비!', 'b-ready', 900); sfx.charge(); }
    this.nextWord(goSuper);
  }

  /** 엔진에서 실제로 주먹·발이 닿은 순간 */
  onArenaHit(who, h, big) {
    if (who === 'me') {
      const d = this.pendingHits.shift() || { dmg: 0, crit: false, big };
      const { x, y } = this.foeScreen();
      sfx.punch(Math.min(this.combo, 20) / 20);
      if (d.crit || big) sfx.combo(this.combo);
      shake(big ? 0.75 : d.crit ? 0.42 : 0.26);
      hitstop(big ? 110 : 50);
      if (d.dmg) floatText(this.ctx.fxLayer, x, y - 20, (d.crit ? '치명타 ' : '') + d.dmg, big ? 'ft-super' : d.crit ? 'ft-crit' : 'ft-dmg');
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
    if (this.arena) this.arena.enemyCombo(n); else this.onArenaHit('foe', { kind: 'high' }, false);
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
    this.koT = setTimeout(() => this.koBanner(), this.isSuperKO ? 5500 : 2600);   // 엔진이 늦으면 그래도 띄운다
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
    c.classList.toggle('show', this.combo >= 2);
    c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump');
    const cw = COMBO_WORDS.filter(([n]) => this.combo === n).map(x => x[1])[0];
    if (cw) { c.querySelector('.cw').textContent = cw; banner(this.ctx.fxLayer, cw, 'b-combo', 800); sfx.combo(this.combo + 5); }
    else if (this.combo < 3) c.querySelector('.cw').textContent = '';
    const heat = Math.min(1, this.combo / 25);
    this.ctx.stage.style.setProperty('--heat', heat.toFixed(2));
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
      if (this.koLock) this.stats.t0 += dt * 1000; else this.time -= dt;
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

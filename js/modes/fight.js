// 낱말 격투 — 낱말 하나 = 주먹 한 방, 콤보·필살기·K.O.
import { el, renderTarget, paintTarget, Stats, compare, strokes } from './common.js';
import { TypingInput } from '../input.js';
import { wordsOf, shuffle } from '../texts.js';
import { sfx, bgmPlay, bgmIntensity, bgmStop } from '../sfx.js';
import { shake, hitstop, isStopped, flash, floatText, banner } from '../fx.js';

// 상대 이름 — arena/main.js의 FOES 순서와 같다
const ENEMIES = [
  { name: '청룡 권법가' },
  { name: '그림자 닌자' },
  { name: '천하장사 씨름꾼' },
  { name: '강철 무사' },
  { name: '황금 챔피언' }
];
const COMBO_WORDS = [[3, 'NICE!'], [5, 'GREAT!'], [10, 'AWESOME!'], [15, 'INCREDIBLE!'], [20, 'UNSTOPPABLE!!'], [30, 'GODLIKE!!!'], [50, 'LEGENDARY!!!!']];
const ROUND_SEC = 60;
const MOVES = ['jab', 'cross', 'jab', 'kick'];

// 픽셀 격투장(pixelcore) — 캔버스와 엔진은 한 번만 만들고 판마다 다시 쓴다
let arenaCanvas = null, arenaP = null;
export function preloadArena() {
  if (!arenaP) {
    arenaCanvas = document.createElement('canvas');
    arenaCanvas.className = 'f-canvas';
    arenaP = import('../../arena/main.js').then(m => m.mountArena(arenaCanvas)).catch(e => { console.warn('격투장 로딩 실패', e); return null; });
  }
  return arenaP;
}

export class Fight {
  constructor(ctx) { this.ctx = ctx; this.level = ctx.opts.level || 1; }

  start() {
    const { stage } = this.ctx;
    stage.className = 'stage mode-fight';
    stage.innerHTML = `
      <div class="f-view" id="f-view"></div>
      <div class="f-hud">
        <div class="hp-box me"><div class="hp-name">${esc(this.ctx.student.name)}</div><div class="hp"><i id="f-php"></i></div></div>
        <div class="f-timer" id="f-timer">${ROUND_SEC}</div>
        <div class="hp-box foe"><div class="hp-name" id="f-ename"></div><div class="hp"><i id="f-ehp"></i><b id="f-ehp-lag"></b></div></div>
      </div>
      <div class="f-round" id="f-round">ROUND 1</div>
      <div class="f-combo" id="f-combo"><span class="num">0</span><span class="lbl">HIT</span><span class="cw"></span></div>
      <div class="f-arena">
        <div class="f-atk"><i id="f-atk"></i><span>상대 공격까지</span></div>
      </div>
      <div class="f-bottom">
        <div class="f-super"><div class="f-super-bar"><i id="f-super"></i></div><span id="f-super-lbl">필살 게이지</span></div>
        <div class="f-word" id="f-word"></div>
        <div class="f-slot" id="f-slot"></div>
        <div class="f-help">낱말을 치고 <kbd>Enter</kbd> 또는 <kbd>띄어쓰기</kbd>! 빨리 칠수록 크리티컬</div>
      </div>`;
    const q = id => stage.querySelector('#' + id);
    this.$ = { php: q('f-php'), ehp: q('f-ehp'), lag: q('f-ehp-lag'), ename: q('f-ename'), timer: q('f-timer'), round: q('f-round'),
      combo: q('f-combo'), view: q('f-view'), atk: q('f-atk'), sup: q('f-super'), supLbl: q('f-super-lbl'),
      word: q('f-word'), slot: q('f-slot'), heat: stage.querySelector('.f-heat') };
    this.$.slot.appendChild(this.ctx.input);
    this.ctx.input.className = 'type-input fight-input';
    this.ctx.input.placeholder = '여기에 낱말!';

    this.stats = new Stats();
    this.php = 100; this.combo = 0; this.maxCombo = 0; this.superG = 0; this.kos = 0; this.round = 1;
    this.words = []; this.wordIdx = 0; this.crits = 0; this.hits = 0; this.misses = 0;
    this.time = ROUND_SEC; this.over = false; this.lastT = performance.now();
    this.arena = null;
    preloadArena().then(a => {
      if (this.over || !a) { if (!a) this.$.view.classList.add('fallback'); return; }
      this.$.view.appendChild(arenaCanvas);
      this.arena = a; a.reset();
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
    banner(this.ctx.fxLayer, 'FIGHT!', 'b-fight', 900);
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
    const e = ENEMIES[(this.round - 1) % ENEMIES.length];
    this.enemy = { ...e, max: 200 + (this.round - 1) * 90 };
    this.enemy.hp = this.enemy.max;
    this.$.ename.textContent = e.name;
    if (this.arena && this.round > 1) this.arena.spawn(this.round - 1);
    this.$.round.textContent = 'ROUND ' + this.round;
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
    if (!v) return;
    this.stats.start();
    const ok = v === this.target;
    if (ok) this.hit(); else this.miss(v);
  }

  hit() {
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

    // 타격 연출
    const { x, y } = this.foeScreen();
    const big = wasSuper || this.combo % 10 === 0;
    if (this.arena) this.arena.attack(wasSuper ? 'super' : MOVES[this.hits % MOVES.length], crit || big);
    if (wasSuper) {
      sfx.super(); hitstop(260); shake(1); flash(this.ctx.flashEl, '#fff', 220);
      this.ctx.particles.burst(x, y, { n: 120, speed: 22, size: 9, colors: ['#fff', '#ffe14d', '#ff4fd8', '#4ff0ff', '#ff3b3b'] });
      this.ctx.particles.ring(x, y, '#ffe14d', 420); this.ctx.particles.ring(x, y, '#ff4fd8', 300);
      banner(this.ctx.fxLayer, '필살! 키보드 폭풍권', 'b-super', 1300);
      this.superG = 0;
    } else {
      sfx.punch(Math.min(this.combo, 20) / 20);
      if (crit) sfx.combo(this.combo);
      hitstop(big ? 130 : crit ? 75 : 50);
      shake(big ? 0.7 : crit ? 0.42 : 0.28);
      flash(this.ctx.flashEl, crit ? '#fff6c2' : '#ffffff', 60);
      this.ctx.particles.burst(x, y, { n: crit ? 40 : 24, speed: crit ? 14 : 10 });
      this.ctx.particles.ring(x, y, crit ? '#ffe14d' : '#fff', crit ? 200 : 120);
      this.superG = Math.min(100, this.superG + (crit ? 14 : 9) + Math.min(this.combo, 10));
    }
    this.impact(x, y, wasSuper ? 'huge' : crit ? 'crit' : '');
    floatText(this.ctx.fxLayer, x, y - 30, (crit ? 'CRITICAL ' : '') + dmg, wasSuper ? 'ft-super' : crit ? 'ft-crit' : 'ft-dmg');

    this.showCombo();
    this.updateBars();
    if (this.enemy.hp <= 0) { this.ko(); return; }
    const goSuper = this.superG >= 100;
    if (goSuper) { banner(this.ctx.fxLayer, '필살기 준비!', 'b-ready', 900); sfx.charge(); }
    this.nextWord(goSuper);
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
    if (this.arena) this.arena.enemyAttack();
    this.damagePlayer(6, 'MISS');
  }

  enemyAttack() {
    sfx.hurt();
    if (this.arena) this.arena.enemyAttack();
    shake(0.55); hitstop(90);
    flash(this.ctx.flashEl, '#ff2a2a', 140);
    this.combo = 0; this.showCombo();
    this.damagePlayer(14, '앗! 맞았다');
    this.nextWord(this.isSuper);
  }

  damagePlayer(n, text) {
    this.php = Math.max(0, this.php - n);
    this.ctx.vignetteEl.classList.remove('hit'); void this.ctx.vignetteEl.offsetWidth; this.ctx.vignetteEl.classList.add('hit');
    floatText(this.ctx.fxLayer, innerWidth * 0.18, innerHeight * 0.2, text, 'ft-miss');
    this.updateBars();
    if (this.php <= 0) { if (this.arena) this.arena.lose(); this.finish('체력이 바닥났다'); }
  }

  ko() {
    this.kos++;
    sfx.ko(); hitstop(420); shake(1);
    flash(this.ctx.flashEl, '#fff', 300);
    const p = this.foeScreen();
    this.ctx.particles.burst(p.x, p.y, { n: 160, speed: 20, size: 8 });
    if (this.arena) this.arena.ko();
    banner(this.ctx.fxLayer, 'K.O.!', 'b-ko', 1400);
    this.php = Math.min(100, this.php + 20);
    this.pauseAtk = true;
    setTimeout(() => {
      if (this.over) return;
      this.round++; this.pauseAtk = false;
      bgmIntensity(Math.min(1, (this.round - 1) * 0.25));
      this.spawnEnemy(); this.nextWord(this.superG >= 100);
    }, 1300);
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
    setTimeout(() => { if (this.$) this.$.lag.style.width = p + '%'; }, 350);
    this.$.sup.style.width = this.superG + '%';
    this.$.sup.parentElement.classList.toggle('full', this.superG >= 100);
  }

  loop(t) {
    if (this.over) return;
    const dt = Math.min(0.1, (t - this.lastT) / 1000); this.lastT = t;
    if (!isStopped() && this.stats.t0) {
      this.time -= dt;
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
      if (this.time <= 0) { this.finish('TIME UP!'); return; }
    }
    this.$.atk.style.width = Math.min(100, this.atkT / this.atkMax * 100) + '%';
    this.$.atk.parentElement.classList.toggle('danger', this.atkT / this.atkMax > 0.7);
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
    setTimeout(() => this.arena && this.arena.pause(), 1500);
    setTimeout(() => this.ctx.onEnd({
      mode: 'fight', cpm, acc: this.stats.acc(), strokes: this.stats.okStrokes,
      head: reason,
      stats: [['K.O.', this.kos + '명'], ['최대 콤보', this.maxCombo], ['맞힌 낱말', this.hits + '개'], ['크리티컬', this.crits + '번'], ['실수', this.misses + '번'], ['정확도', this.stats.acc() + '%']]
    }), 1500);
  }

  destroy() {
    this.over = true; cancelAnimationFrame(this.raf); this.ti && this.ti.destroy(); bgmStop();
    if (this.arena) this.arena.pause();
  }
}

function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// 문장 레이싱 — 빨리 칠수록 가속, 틀림없이 끝내면 니트로
import { el, renderTarget, paintTarget, Stats, compare, strokes } from './common.js?v=16';
import { TypingInput } from '../input.js?v=16';
import { shortDeck, driftDeck } from '../texts.js?v=16';
import { sfx, bgmPlay, bgmStop, engineStart, engineSpeed, engineStop } from '../sfx.js?v=16';
import { shake, flash, floatText, banner, isStopped } from '../fx.js?v=16';

// 코스: 직선 2문장 → 드리프트 구간 3문장(20초 안에 연속으로!) → 직선 2문장
const DRIFT_SEC = 20, DRIFT_N = 3;
let LAPS = 7;

export class Race {
  constructor(ctx) { this.ctx = ctx; }

  start() {
    const { stage, opts } = this.ctx;
    const straight = shortDeck(opts.source || 'mix', 4);
    const drift = driftDeck(DRIFT_N, straight.map(l => l.t));
    this.lines = [straight[0], straight[1], ...drift.map(d => ({ ...d, drift: true })), straight[2], straight[3]];
    LAPS = this.lines.length;
    this.zone = { start: 2, end: 2 + drift.length, t: 0, on: false, fails: 0, base: 0 };
    this.total = this.lines.reduce((a, l) => a + strokes(l.t), 0);
    const myBest = opts.myBest || 0;
    this.rivals = [
      { name: opts.bot.name, cpm: opts.bot.cpm, hue: 'hue-rotate(120deg)', cls: 'bot' },
      ...(myBest ? [{ name: '내 최고 기록', cpm: myBest, hue: 'grayscale(1) brightness(1.6)', cls: 'ghost' }] : [])
    ];
    stage.className = 'stage mode-race';
    stage.innerHTML = `
      <div class="r-sky" id="r-sky"></div>
      <div class="r-road"><div class="r-lanes" id="r-lanes"></div><div class="r-flag" id="r-flag"></div></div>
      <div class="r-speedlines" id="r-lines"></div>
      <div class="r-track"><div class="r-track-bar" id="r-track"></div></div>
      <div class="r-cars" id="r-cars"></div>
      <div class="r-meter"><div class="r-num" id="r-num">0</div><div class="r-unit">타/분</div><div class="r-needle"><i id="r-needle"></i></div></div>
      <div class="r-lap" id="r-lap">1 / ${LAPS} 문장</div>
      <div class="r-panel">
        <div class="r-src" id="r-src"></div>
        <div class="r-text" id="r-text"></div>
        <div class="r-slot" id="r-slot"></div>
        <div class="r-help">문장을 다 치고 <kbd>Enter</kbd>를 누르면 다음 문장</div>
      </div>
      <div class="r-count" id="r-count"></div>
      <div class="r-drift" id="r-drift"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44"/><circle id="r-drift-ring" cx="50" cy="50" r="44"/></svg><b id="r-drift-sec">20</b><span>드리프트</span></div>`;
    const q = id => stage.querySelector('#' + id);
    this.$ = { sky: q('r-sky'), lanes: q('r-lanes'), flag: q('r-flag'), lines: q('r-lines'), track: q('r-track'), cars: q('r-cars'),
      num: q('r-num'), needle: q('r-needle'), lap: q('r-lap'), src: q('r-src'), text: q('r-text'), slot: q('r-slot'), count: q('r-count'), drift: q('r-drift'), ring: q('r-drift-ring'), dsec: q('r-drift-sec') };

    // 차 배치
    this.cars = [];
    // 차 그림: 0 빨간 해치백(나) 1 흰 쿠페 2 노란 트럭 3 초록 승합차 4 파란 경차
    const mk = (name, filter, cls, car = 0) => {
      const c = el('div', 'r-car ' + cls, `<img src="assets/px/cars/car${car}.png" alt="" draggable="false" style="filter:${filter}"><span>${name}</span><b class="flame"></b>`);
      this.$.cars.appendChild(c); return c;
    };
    const botCar = [2, 3, 4, 1][Math.max(0, ['거북이 봇', '토끼 봇', '치타 봇', '번개 봇'].indexOf(opts.bot.name))] ?? 1;
    this.rivals.forEach((r, i) => { r.el = mk(r.name, r.cls === 'ghost' ? 'grayscale(1) brightness(1.5)' : '', r.cls + ' lane' + i, r.cls === 'ghost' ? 0 : botCar); r.prog = 0; });
    this.me = mk('나', '', 'me lane' + this.rivals.length, 0);
    // 배경: 강변 노을길 또는 밤 읍내 길
    this.$.sky.style.backgroundImage = `url(assets/px/bg/${Math.random() < 0.5 ? 'river' : 'town'}.png)`;
    // 진행 막대 표시
    this.marks = [...this.rivals.map(r => ({ r, m: el('i', 'mk ' + r.cls) })), { r: null, m: el('i', 'mk me') }];
    this.marks.forEach(x => this.$.track.appendChild(x.m));

    this.$.slot.appendChild(this.ctx.input);
    this.ctx.input.className = 'type-input race-input';
    this.ctx.input.placeholder = '';
    this.ctx.input.disabled = true;

    this.stats = new Stats();
    this.idx = 0; this.done = 0; this.live = 0; this.lastLive = 0; this.over = false;
    this.scroll = 0; this.speed = 0; this.nitro = 0; this.finished = [];
    this.showLine();
    bgmPlay('race');
    this.countdown();
  }

  countdown() {
    let n = 3;
    const step = () => {
      if (this.over) return;
      this.$.count.textContent = n > 0 ? n : '출발';
      this.$.count.className = 'r-count show' + (n > 0 ? '' : ' go');
      sfx.count(n === 0);
      if (n === 0) {
        shake(0.4);
        this.ctx.input.disabled = false;
        this.ti = new TypingInput(this.ctx.input, {
          onChange: v => this.onChange(v), onSubmit: v => this.submit(v), onKey: () => this.stats.start()
        });
        this.stats.start(); this.raceT0 = performance.now();
        engineStart();
        setTimeout(() => this.$.count.className = 'r-count', 600);
        this.lastT = performance.now();
        this.raf = requestAnimationFrame(t => this.loop(t));
        return;
      }
      n--; setTimeout(step, 750);
    };
    step();
  }

  showLine() {
    const l = this.lines[this.idx];
    const z = this.zone;
    if (this.idx === z.start && !z.on) this.enterDrift();
    this.$.src.textContent = (l.drift ? `드리프트 ${this.idx - z.start + 1}/${DRIFT_N} · ` : '') + l.src + (l.by ? ' · ' + l.by : '');
    this.ctx.stage.classList.toggle('drifting', !!l.drift);
    renderTarget(this.$.text, l.t);
    this.$.lap.textContent = `${this.idx + 1} / ${LAPS} 문장`;
  }

  onChange(v) {
    this.stats.start();
    if (this.crashing) return;
    if (this.zone.on) this.zone.armed = true;
    // 줄 끝에서 띄어쓰기를 치면 다음 줄로 (한컴 타자연습처럼)
    if (v.endsWith(' ') && v.trimEnd() === this.lines[this.idx].t) { this.submit(v.trimEnd()); return; }
    const t = this.lines[this.idx].t;
    const r = compare(v, t);
    paintTarget(this.$.text, r.states);
    this.$.text.classList.toggle('err', r.badCount > 0);
    this.live = r.okStrokes;
    // 받침이 다음 글자로 넘어가는 순간 잠깐 줄었다 늘어나는 타수를 두 번 세지 않게, 이 줄 최고치를 넘는 만큼만 센다
    const d = this.live - this.lastLive;
    if (d > 0) this.stats.mark(d);
    if (this.live < this.lastLive - 4) this.lastLive = this.live;   // 크게 지웠을 때만 기준을 내린다
    else this.lastLive = Math.max(this.lastLive, this.live);
    // 마지막 글자가 문장부호면 다 치는 순간 바로 다음 문장
    if (r.done && !/[가-힣]$/.test(t)) this.submit(v);
  }

  submit(v) {
    if (this.over || !this.ti || this.crashing) return;
    const t = this.lines[this.idx].t;
    if (!v.trim()) return;
    const isDrift = this.zone.on && this.lines[this.idx].drift;
    if (isDrift) {
      // 드리프트 문장은 틀린 글자가 2개 넘으면 인정하지 않는다(대충 치고 넘기기 막기)
      const chk = compare(v, t, true);
      if (chk.badCount > 2 || chk.okCount < t.length * 0.7) {
        this.ti.clear(); this.live = 0; this.lastLive = 0;
        renderTarget(this.$.text, t);
        sfx.miss(); floatText(this.ctx.fxLayer, innerWidth / 2, innerHeight * 0.22, '다시 정확하게!', 'ft-miss');
        return;
      }
    }
    const r = this.stats.addLine(v, t);
    this.done += r.okStrokes; this.live = 0; this.lastLive = 0;
    this.ti.clear();
    const lastDrift = this.zone.on && this.idx + 1 >= this.zone.end;
    if (r.badCount === 0 && !lastDrift) {
      this.nitro = 1.4; sfx.nitro(); shake(0.45);
      flash(this.ctx.flashEl, '#7df9ff', 80);
      banner(this.ctx.fxLayer, '니트로', 'b-nitro', 900);
      this.me.classList.add('boost');
    } else if (r.badCount > 0) {
      sfx.line();
      floatText(this.ctx.fxLayer, innerWidth / 2, innerHeight * 0.55, `틀린 글자 ${r.badCount}개`, 'ft-miss');
    }
    this.idx++;
    if (this.zone.on && this.idx >= this.zone.end) this.driftClear();
    if (this.idx >= LAPS) { this.finishLine(); return; }
    this.showLine();
  }

  enterDrift() {
    const z = this.zone;
    // 전복할 때마다 5초씩 더 주고, 세 번 넘어지면 시간 제한을 없앤다 — 느린 친구도 결국 통과하게
    z.max = DRIFT_SEC + z.fails * 5;
    z.free = z.fails >= 3;
    z.on = true; z.t = z.max; z.armed = false; z.base = this.done;
    const S = this.stats;
    z.snap = { okStrokes: S.okStrokes, okChars: S.okChars, badChars: S.badChars, lines: S.lines, cleanLines: S.cleanLines };
    this.$.drift.classList.add('show');
    banner(this.ctx.fxLayer, z.free ? '시간 제한 없이 천천히' : z.fails ? `다시 도전 · ${z.max}초` : '드리프트 구간', 'b-drift', 1100);
    sfx.charge(); shake(0.3);
  }

  driftClear() {
    const z = this.zone;
    z.on = false; z.done = true;
    this.$.drift.classList.remove('show');
    this.ctx.stage.classList.remove('drifting');
    banner(this.ctx.fxLayer, `드리프트 성공 ${(z.max - z.t).toFixed(1)}초`, 'b-nitro', 1200);
    sfx.win(); this.nitro = 1.8; this.me.classList.add('boost'); shake(0.5);
    this.ctx.particles.burst(innerWidth * 0.4, innerHeight * 0.62, { n: 60, speed: 14, colors: ['#7df9ff', '#ffffff', '#ffe14d'] });
  }

  crash() {
    const z = this.zone;
    z.on = false; z.fails++;
    this.crashing = true;
    this.ti.clear(); this.ctx.input.disabled = true;
    this.$.drift.classList.remove('show');
    this.me.classList.remove('boost'); this.me.classList.add('flip');
    sfx.ko(); shake(1); flash(this.ctx.flashEl, '#ff5a2a', 240);
    const r = this.me.getBoundingClientRect();
    this.ctx.particles.burst(r.left + r.width / 2, r.top + r.height / 2, { n: 110, speed: 18, size: 7, colors: ['#ff7b3b', '#ffd36b', '#555', '#999'] });
    banner(this.ctx.fxLayer, '전복!', 'b-ko', 1400);
    this.speed = 0;
    setTimeout(() => {
      if (this.over || this.dead) return;
      this.me.classList.remove('flip');
      this.done = z.base; this.live = 0; this.lastLive = 0;
      if (z.snap) Object.assign(this.stats, z.snap);
      this.idx = z.start;
      this.crashing = false; this.ctx.input.disabled = false; this.ctx.input.focus();
      this.showLine();
    }, 1800);
  }

  loop(t) {
    if (this.over) return;
    const real = Math.min(1, (t - this.lastT) / 1000);   // 드리프트 시계는 실제 시간 (느린 기기에서도 20초는 20초)
    const dt = Math.min(0.1, real); this.lastT = t;
    const z = this.zone;
    if (z.on && !this.crashing) {
      if (z.armed && !z.free) z.t -= real;
      this.$.dsec.textContent = Math.max(0, Math.ceil(z.t));
      this.$.ring.style.strokeDashoffset = String(276.5 * (1 - Math.max(0, z.t) / z.max));
      this.$.drift.classList.toggle('hurry', z.t <= 5);
      if (z.t <= 0) this.crash();
    }
    const inst = this.crashing ? 0 : this.stats.instant();
    const target = Math.min(1, inst / 500) + (this.nitro > 0 ? 0.35 : 0);
    this.speed += (target - this.speed) * Math.min(1, dt * 3);
    if (this.nitro > 0) { this.nitro -= dt; if (this.nitro <= 0) this.me.classList.remove('boost'); }
    if (!isStopped()) this.scroll += this.speed * dt * 1400;
    this.$.sky.style.backgroundPositionX = -(this.scroll * 0.15) + 'px';
    this.$.lanes.style.backgroundPositionX = -this.scroll + 'px';
    this.$.lines.style.opacity = Math.max(0, (this.speed - 0.45) * 2).toFixed(2);
    this.$.num.textContent = inst;
    this.$.needle.style.transform = `scaleX(${Math.min(1, inst / 600).toFixed(3)})`;
    engineSpeed(Math.min(1, this.speed));

    // 진행률
    const myP = Math.min(1, (this.done + this.live) / this.total);
    const mins = (performance.now() - this.raceT0) / 60000;
    for (const r of this.rivals) {
      r.prog = Math.min(1, r.cpm * mins / this.total);
      if (r.prog >= 1 && !r.fin) { r.fin = true; this.finished.push(r.name); floatText(this.ctx.fxLayer, innerWidth * 0.8, innerHeight * 0.6, `${r.name} 도착!`, 'ft-miss'); }
    }
    // 화면 배치 — 카메라가 나를 따라간다
    const W = this.$.cars.clientWidth;
    const meX = W * 0.32 + myP * W * 0.1;
    this.me.style.transform = `translateX(${meX}px)`;
    for (const r of this.rivals) {
      const x = meX + (r.prog - myP) * W * 2.2;
      r.el.style.transform = `translateX(${Math.max(-140, Math.min(W + 20, x))}px)`;
      r.el.classList.toggle('off', x < -100 || x > W);
    }
    this.marks.forEach(({ r, m }) => { m.style.left = ((r ? r.prog : myP) * 100) + '%'; });
    this.$.flag.style.opacity = myP > 0.85 ? 1 : 0;
    this.raf = requestAnimationFrame(tt => this.loop(tt));
  }

  finishLine() {
    this.over = true;
    cancelAnimationFrame(this.raf);
    this.ti.destroy(); engineStop();
    const place = this.finished.length + 1;
    sfx.win(); shake(0.6);
    flash(this.ctx.flashEl, '#fff', 200);
    this.ctx.particles.burst(innerWidth / 2, innerHeight * 0.35, { n: 140, speed: 18, colors: ['#ff9f43', '#ffe14d', '#ff4fd8', '#fff'] });
    banner(this.ctx.fxLayer, place === 1 ? '1등 골인!' : `${place}등으로 골인!`, 'b-ko', 1500);
    bgmStop();
    const cpm = this.stats.cpm();
    setTimeout(() => this.ctx.onEnd({
      mode: 'race', cpm, acc: this.stats.acc(), strokes: this.stats.okStrokes,
      head: place === 1 ? '우승' : `${place}등 골인`,
      stats: [['순위', `${place}등 / ${this.rivals.length + 1}대`], ['틀림없는 문장', `${this.stats.cleanLines}개`], ['전복', `${this.zone.fails}번`], ['정확도', this.stats.acc() + '%'], ['걸린 시간', Math.round(this.stats.elapsedMin() * 60) + '초']]
    }), 1600);
  }

  destroy() { this.over = true; this.dead = true; cancelAnimationFrame(this.raf); this.ti && this.ti.destroy(); engineStop(); bgmStop(); this.ctx.input.disabled = false; }
}

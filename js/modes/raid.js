// 보스 레이드 — 긴 글 한 편 = 보스 한 마리. 글자마다 체력이 깎이고 줄마다 강타
import { el, renderTarget, paintTarget, Stats, compare, strokes } from './common.js?v=3';
import { TypingInput } from '../input.js?v=3';
import { splitLines } from '../texts.js?v=3';
import { sfx, bgmPlay, bgmIntensity, bgmStop } from '../sfx.js?v=3';
import { shake, hitstop, flash, floatText, banner } from '../fx.js?v=3';

export class Raid {
  constructor(ctx) { this.ctx = ctx; }

  start() {
    const { stage, opts } = this.ctx;
    this.passage = opts.passage;
    this.lines = splitLines(this.passage.t, innerWidth < 900 ? 22 : 30);
    this.maxHp = this.lines.reduce((a, l) => a + strokes(l), 0);
    this.hp = this.maxHp;
    stage.className = 'stage mode-raid';
    stage.innerHTML = `
      <div class="d-bg"></div>
      <div class="d-embers"></div>
      <div class="d-hud">
        <div class="d-bossname">고대 골렘 <b>오타르</b> <small id="d-phase">· 1단계</small></div>
        <div class="d-hp"><i id="d-hp"></i><b id="d-lag"></b><span class="seg s1"></span><span class="seg s2"></span><em id="d-hptext"></em></div>
      </div>
      <div class="d-side">
        <div class="d-title">${esc(this.passage.title)}</div>
        <div class="d-prog" id="d-prog">0 / ${this.lines.length}줄</div>
        <div class="d-live"><span id="d-cpm">0</span> 타/분</div>
        <div class="d-class">우리 반 공동 보스에<br><b id="d-mydmg">0</b> 피해 보탬</div>
      </div>
      <div class="d-arena"><div class="d-boss-wrap" id="d-wrap"><img class="d-boss" id="d-boss" src="https://d8j0ntlcm91z4.cloudfront.net/user_3MlNwCOz1ZnAWmZRczjmse5F8by/hf_20261209_001031_1bcc5be7-56fa-4e5a-9993-fe18e628e8f1.png" alt="" draggable="false"><div class="d-core"></div></div></div>
      <div class="d-panel">
        <div class="d-prev" id="d-prev"></div>
        <div class="d-cur" id="d-cur"></div>
        <div class="d-slot" id="d-slot"></div>
        <div class="d-next" id="d-next"></div>
        <div class="d-help">줄 끝에서는 <kbd>띄어쓰기</kbd>나 <kbd>Enter</kbd> · 맞게 친 글자마다 보스 체력이 깎여요</div>
      </div>`;
    const q = id => stage.querySelector('#' + id);
    this.$ = { hp: q('d-hp'), lag: q('d-lag'), hptext: q('d-hptext'), phase: q('d-phase'), prog: q('d-prog'), cpm: q('d-cpm'),
      mydmg: q('d-mydmg'), wrap: q('d-wrap'), boss: q('d-boss'), prev: q('d-prev'), cur: q('d-cur'), slot: q('d-slot'), next: q('d-next') };
    this.$.slot.appendChild(this.ctx.input);
    this.ctx.input.className = 'type-input raid-input';
    this.ctx.input.placeholder = '';

    this.stats = new Stats();
    this.idx = 0; this.live = 0; this.lastLive = 0; this.phase = 1; this.over = false; this.lastBad = 0;
    this.showLine();
    this.ti = new TypingInput(this.ctx.input, {
      onChange: v => this.onChange(v), onSubmit: v => this.submit(v), onKey: () => this.stats.start()
    });
    bgmPlay('raid');
    sfx.roar(); shake(0.5);
    banner(this.ctx.fxLayer, '보스 출현!', 'b-raid', 1300);
    this.tick = setInterval(() => this.$.cpm.textContent = this.stats.t0 ? this.stats.cpm(this.live) : 0, 300);
    this.updateHp();
  }

  showLine() {
    this.$.prev.textContent = this.lines[this.idx - 1] || '';
    renderTarget(this.$.cur, this.lines[this.idx]);
    this.$.next.textContent = this.lines[this.idx + 1] || '— 마지막 줄 —';
    this.$.prog.textContent = `${this.idx} / ${this.lines.length}줄`;
    this.$.cur.classList.remove('slide'); void this.$.cur.offsetWidth; this.$.cur.classList.add('slide');
  }

  onChange(v) {
    this.stats.start();
    // 줄 끝에서 띄어쓰기를 치면 다음 줄로 (한컴 타자연습처럼)
    if (v.endsWith(' ') && v.trimEnd() === this.lines[this.idx]) { this.submit(v.trimEnd()); return; }
    const t = this.lines[this.idx];
    const r = compare(v, t);
    paintTarget(this.$.cur, r.states);
    this.$.cur.classList.toggle('err', r.badCount > 0);
    const d = r.okStrokes - this.lastLive;
    if (d > 0) { this.chip(d); this.stats.mark(d); }
    if (r.badCount > this.lastBad) this.counter();
    this.lastBad = r.badCount;
    this.lastLive = r.okStrokes; this.live = r.okStrokes;
    this.updateHp();
    if (r.done && !/[가-힣]$/.test(t)) this.submit(v);
  }

  chip(d) {
    sfx.bossHit();
    const b = this.$.boss.getBoundingClientRect();
    const x = b.left + b.width * (0.25 + Math.random() * 0.5), y = b.top + b.height * (0.2 + Math.random() * 0.5);
    this.ctx.particles.burst(x, y, { n: 8, speed: 6, size: 4, colors: ['#ffd36b', '#fff', '#c58bff'] });
    floatText(this.ctx.fxLayer, x, y, '-' + d, 'ft-chip');
    shake(0.08);
    this.$.wrap.classList.remove('tick'); void this.$.wrap.offsetWidth; this.$.wrap.classList.add('tick');
  }

  counter() {
    sfx.miss();
    this.ctx.vignetteEl.classList.remove('hit'); void this.ctx.vignetteEl.offsetWidth; this.ctx.vignetteEl.classList.add('hit');
    this.$.cur.classList.remove('shake-x'); void this.$.cur.offsetWidth; this.$.cur.classList.add('shake-x');
  }

  submit(v) {
    if (this.over) return;
    if (!v.trim()) return;
    const t = this.lines[this.idx];
    const r = this.stats.addLine(v, t);
    this.live = 0; this.lastLive = 0; this.lastBad = 0;
    this.ti.clear();
    this.dealt = (this.dealt || 0) + r.okStrokes;
    const clean = r.badCount === 0;
    // 줄 마무리 강타
    const b = this.$.boss.getBoundingClientRect();
    const x = b.left + b.width / 2, y = b.top + b.height * 0.45;
    sfx.heavy(); hitstop(clean ? 160 : 90); shake(clean ? 0.6 : 0.35);
    flash(this.ctx.flashEl, clean ? '#ffe9a8' : '#fff', 90);
    this.ctx.particles.burst(x, y, { n: clean ? 70 : 35, speed: clean ? 16 : 11, size: 7, colors: ['#ffd36b', '#ff7b3b', '#fff', '#c58bff'] });
    this.ctx.particles.ring(x, y, clean ? '#ffd36b' : '#fff', clean ? 300 : 180);
    floatText(this.ctx.fxLayer, x, y - 60, clean ? `크리티컬 강타! ${r.okStrokes}` : `강타 ${r.okStrokes}`, clean ? 'ft-super' : 'ft-dmg');
    this.$.wrap.classList.remove('hurt', 'tick'); void this.$.wrap.offsetWidth; this.$.wrap.classList.add('hurt');
    if (!clean) floatText(this.ctx.fxLayer, innerWidth / 2, innerHeight * 0.62, `틀린 글자 ${r.badCount}개`, 'ft-miss');

    this.idx++;
    this.updateHp();
    this.checkPhase();
    if (this.idx >= this.lines.length) { this.defeat(); return; }
    this.showLine();
  }

  updateHp() {
    const dealt = (this.dealt || 0) + this.live;
    this.hp = Math.max(0, this.maxHp - dealt);
    const p = this.hp / this.maxHp * 100;
    this.$.hp.style.width = p + '%';
    clearTimeout(this._lagT);
    this._lagT = setTimeout(() => { if (this.$) this.$.lag.style.width = p + '%'; }, 400);
    this.$.hptext.textContent = `${this.hp} / ${this.maxHp}`;
    this.$.mydmg.textContent = dealt;
  }

  checkPhase() {
    const p = this.hp / this.maxHp;
    const want = p <= 0.33 ? 3 : p <= 0.66 ? 2 : 1;
    if (want > this.phase) {
      this.phase = want;
      this.ctx.stage.dataset.phase = want;
      this.$.phase.textContent = `· ${want}단계`;
      sfx.roar(); shake(0.8); hitstop(200);
      flash(this.ctx.flashEl, want === 3 ? '#ff2a2a' : '#b44bff', 200);
      banner(this.ctx.fxLayer, want === 3 ? '최후의 광폭화!' : '광폭화!', 'b-raid', 1300);
      bgmIntensity(want === 3 ? 1 : 0.5);
    }
  }

  defeat() {
    this.over = true;
    clearInterval(this.tick);
    this.ti.destroy();
    sfx.ko(); hitstop(500); shake(1);
    flash(this.ctx.flashEl, '#fff', 400);
    const b = this.$.boss.getBoundingClientRect();
    for (let i = 0; i < 4; i++) setTimeout(() => {
      this.ctx.particles.burst(b.left + b.width * Math.random(), b.top + b.height * Math.random(), { n: 80, speed: 18, size: 9, colors: ['#ffd36b', '#ff7b3b', '#fff', '#c58bff'] });
      sfx.heavy(); shake(0.7);
    }, i * 220);
    this.$.wrap.classList.add('dead');
    banner(this.ctx.fxLayer, '보스 격파!', 'b-ko', 1800);
    bgmStop();
    setTimeout(() => sfx.win(), 900);
    const cpm = this.stats.cpm();
    setTimeout(() => this.ctx.onEnd({
      mode: 'raid', cpm, acc: this.stats.acc(), strokes: this.stats.okStrokes, raidDmg: this.stats.okStrokes,
      head: '보스 격파',
      stats: [['글', this.passage.title], ['크리티컬 강타', `${this.stats.cleanLines} / ${this.lines.length}줄`], ['정확도', this.stats.acc() + '%'], ['반 보스에 준 피해', this.stats.okStrokes], ['걸린 시간', Math.round(this.stats.elapsedMin() * 60) + '초']]
    }), 2200);
  }

  destroy() { this.over = true; clearInterval(this.tick); this.ti && this.ti.destroy(); bgmStop(); delete this.ctx.stage.dataset.phase; }
}

function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// 보스 레이드 — 긴 글 한 편 = 골렘 한 마리. 직업을 골라 싸운다.
// 맞게 친 글자만큼 보스 체력이 깎이고(기록은 공정하게 타수 그대로), 몇 타마다 기본 공격, 한 줄을 끝내면 직업 기술.
// 보스는 1·2·3페이즈로 바뀌며 공격을 예고한다. 화면에 뜬 회피 낱말을 제때 치면 피하고, 못 치면 영웅이 맞는다.
import { renderTarget, paintTarget, Stats, compare, strokes } from './common.js?v=14';
import { TypingInput } from '../input.js?v=14';
import { splitLines, wordsOf, shuffle } from '../texts.js?v=14';
import { sfx, bgmPlay, bgmIntensity, bgmStop } from '../sfx.js?v=14';
import { shake, hitstop, flash, floatText, banner } from '../fx.js?v=14';
import { BOSSES } from '../../arena/bosses.js?v=14';

let raidCanvas = null, raidP = null;
export function preloadRaid() {
  if (!raidP) {
    raidCanvas = document.createElement('canvas');
    raidCanvas.className = 'f-canvas';
    raidP = import('../../arena/raid.js?v=14').catch(e => { console.warn('레이드 무대 로딩 실패', e); return null; });
  }
  return raidP;
}

const STATS = {
  warrior: { name: '전사', hp: 150, dodgeBonus: 0.2, every: 8 },
  mage: { name: '도사', hp: 100, dodgeBonus: 0.5, every: 8, shield: true },
  archer: { name: '궁수', hp: 110, dodgeBonus: 1.0, every: 7 },
  monk: { name: '무도가', hp: 120, dodgeBonus: 0.4, every: 6 }
};
const PHASE = {
  1: { every: 13, windup: 5.0, dmg: 12, kinds: ['slam', 'sweep'] },
  2: { every: 11, windup: 4.6, dmg: 15, kinds: ['slam', 'sweep', 'rocks', 'stomp'] },
  3: { every: 9, windup: 4.2, dmg: 20, kinds: ['laser', 'slam', 'rocks', 'stomp'] },
};
const ATTACK_NAME = { slam: '내려찍기', sweep: '휩쓸기', rocks: '바위 비', stomp: '땅 울리기', laser: '코어 광선' };

export class Raid {
  constructor(ctx) { this.ctx = ctx; }

  start() {
    const { stage, opts } = this.ctx;
    this.passage = opts.passage;
    this.cls = opts.cls || 'warrior';
    this.bossIdx = opts.boss || 0; this.B = BOSSES[this.bossIdx % BOSSES.length];
    this.lines = splitLines(this.passage.t, innerWidth < 900 ? 22 : 26);
    this.maxHp = this.lines.reduce((a, l) => a + strokes(l), 0);
    this.hp = this.maxHp;
    stage.className = 'stage mode-raid';
    stage.innerHTML = `
      <div class="f-view d-view" id="d-view"></div>
      <div class="d-hud">
        <div class="d-bossname"><b>${this.B.name}</b> <small id="d-phase">1페이즈</small></div>
        <div class="d-hp"><i id="d-hp"></i><b id="d-lag"></b><span class="seg s1"></span><span class="seg s2"></span><em id="d-hptext"></em></div>
      </div>
      <div class="d-hero">
        <div class="d-hero-name" id="d-hero-name"></div>
        <div class="d-hero-hp"><i id="d-hhp"></i></div>
        <div class="d-hero-sub"><span id="d-cpm">0</span> 타/분 · 반 공동 보스에 <b id="d-mydmg">0</b></div>
      </div>
      <div class="d-dodge" id="d-dodge">
        <div class="d-dodge-what" id="d-dodge-what"></div>
        <div class="d-dodge-word" id="d-dodge-word"></div>
        <div class="d-dodge-bar"><i id="d-dodge-bar"></i></div>
      </div>
      <div class="d-panel">
        <div class="d-title"><span id="d-title"></span><span id="d-prog"></span></div>
        <div class="d-prev" id="d-prev"></div>
        <div class="d-cur" id="d-cur"></div>
        <div class="d-slot" id="d-slot"></div>
        <div class="d-next" id="d-next"></div>
      </div>`;
    const q = id => stage.querySelector('#' + id);
    this.$ = { view: q('d-view'), hp: q('d-hp'), lag: q('d-lag'), hptext: q('d-hptext'), phase: q('d-phase'), prog: q('d-prog'), title: q('d-title'),
      cpm: q('d-cpm'), mydmg: q('d-mydmg'), hhp: q('d-hhp'), heroName: q('d-hero-name'), prev: q('d-prev'), cur: q('d-cur'), slot: q('d-slot'), next: q('d-next'),
      dodge: q('d-dodge'), dWhat: q('d-dodge-what'), dWord: q('d-dodge-word'), dBar: q('d-dodge-bar') };
    this.$.title.textContent = this.passage.title;
    this.$.slot.appendChild(this.ctx.input);
    this.ctx.input.className = 'type-input raid-input';
    this.ctx.input.placeholder = '';

    this.stats = new Stats();
    this.idx = 0; this.live = 0; this.lastLive = 0; this.phase = 1; this.over = false; this.lastBad = 0; this.dealt = 0;
    this.sinceBasic = 0; this.nextAtk = 0; this.dodgeState = null; this.dodges = 0; this.hitsTaken = 0;
    this.arena = null;
    // 직업 능력치는 그림이 늦게 오거나 실패해도 바로 쓴다
    this.C = { ...(STATS[this.cls] || STATS.warrior) };
    this.heroMax = this.C.hp; this.heroHp = this.C.hp;
    this.$.heroName.textContent = this.C.name;
    this.updateHero();
    preloadRaid().then(m => {
      if (this.over) return;
      if (!m) { this.$.view.classList.add('fallback'); return; }
      m.mountRaid(raidCanvas, this.cls, this.bossIdx).then(a => {
        if (this.over) return;
        this.$.view.appendChild(raidCanvas);
        this.arena = a; a.reset();

        a.hooks.onImpact = big => this.onImpact(big);
        a.hooks.onBossStrike = (kind, hit) => this.onStrike(kind, hit);
        this.updateHero();
      });
    });
    this.showLine();
    this.ti = new TypingInput(this.ctx.input, {
      onChange: v => this.onChange(v), onSubmit: v => this.submit(v), onKey: () => this.stats.start()
    });
    bgmPlay('raid');
    sfx.roar(); shake(0.5);
    banner(this.ctx.fxLayer, '보스 출현', 'b-raid', 1300);
    this.lastT = performance.now();
    this.raf = requestAnimationFrame(t => this.loop(t));
    this.updateHp();
  }

  showLine() {
    this.$.prev.textContent = this.lines[this.idx - 1] || '';
    renderTarget(this.$.cur, this.lines[this.idx]);
    this.$.next.textContent = this.lines[this.idx + 1] || '마지막 줄';
    this.$.prog.textContent = `${this.idx} / ${this.lines.length}줄`;
    this.$.cur.classList.remove('slide'); void this.$.cur.offsetWidth; this.$.cur.classList.add('slide');
  }

  onChange(v) {
    this.stats.start();
    if (this.dodgeState && !this.dodgeState.waitingStrike) { this.dodgeType(v); return; }
    if (v.endsWith(' ') && v.trimEnd() === this.lines[this.idx]) { this.submit(v.trimEnd()); return; }
    const t = this.lines[this.idx];
    const r = compare(v, t);
    paintTarget(this.$.cur, r.states);
    this.$.cur.classList.toggle('err', r.badCount > 0);
    const d = r.okStrokes - this.lastLive;
    if (d > 0) {
      this.stats.mark(d); sfx.bossHit();
      this.sinceBasic += d;
      const every = this.C.every || 8;
      if (this.sinceBasic >= every) { this.sinceBasic -= every; this.arena && this.arena.basic(); }
    }
    if (r.badCount > this.lastBad) { sfx.miss(); this.$.cur.classList.remove('shake-x'); void this.$.cur.offsetWidth; this.$.cur.classList.add('shake-x'); }
    this.lastBad = r.badCount;
    // 받침이 넘어가며 잠깐(몇 타) 줄어드는 건 무시하고, 크게 지운 경우만 기준을 내린다
    if (r.okStrokes < this.lastLive - 4) this.lastLive = r.okStrokes;
    else this.lastLive = Math.max(this.lastLive, r.okStrokes);
    this.live = r.okStrokes;
    this.updateHp();
    if (r.done && !/[가-힣]$/.test(t)) this.submit(v);
  }

  submit(v) {
    if (this.over) return;
    if (this.dodgeState && !this.dodgeState.waitingStrike) { this.dodgeType(v, true); return; }
    if (!v.trim()) return;
    if (this.dodgeCool && performance.now() < this.dodgeCool) return;
    const t = this.lines[this.idx];
    if (v.trim().length < t.length * 0.5) return;   // 반도 안 친 줄은 제출하지 않는다
    const r = this.stats.addLine(v, t);
    this.live = 0; this.lastLive = 0; this.lastBad = 0;
    this.ti.clear();
    this.dealt += r.okStrokes;
    this.lineDmg = r.okStrokes; this.lineClean = r.badCount === 0;
    const ULT = { warrior: '천근 쌍참', mage: '뇌전 부적진', archer: '빛살 화살비', monk: '천수 장풍' };
    if (this.idx % 4 === 3 && this.arena && this.arena.ultimate) {
      // 네 줄마다 큰 기술: 컷신이 먼저 나오고 기술이 터진다
      this.arena.ultimate(); sfx.charge();
      setTimeout(() => { if (!this.dead) banner(this.ctx.fxLayer, '기술 · ' + ULT[this.cls], 'b-super', 1200); }, 1100);
    } else if (this.arena) this.arena.skill(); else this.onImpact(true);
    if (!this.lineClean) floatText(this.ctx.fxLayer, innerWidth / 2, innerHeight * 0.62, `틀린 글자 ${r.badCount}개`, 'ft-miss');
    this.idx++;
    this.updateHp();
    this.checkPhase();
    if (this.idx >= this.lines.length) { this.victory(); return; }
    this.showLine();
  }

  /** 기술·공격이 보스에게 닿은 순간 */
  onImpact(big) {
    const p = this.screenOf('boss');
    if (big) {
      sfx.heavy(); shake(0.5); hitstop(90);
      const txt = this.lineDmg ? (this.lineClean ? `완벽한 한 줄 ${this.lineDmg}` : `${this.lineDmg}`) : '';
      if (txt) floatText(this.ctx.fxLayer, p.x, p.y, txt, this.lineClean ? 'ft-super' : 'ft-dmg');
      this.lineDmg = 0;
    } else { sfx.punch(0.4); shake(0.12); }
  }

  screenOf(who) {
    const c = this.$.view.getBoundingClientRect();
    if (!this.arena) return { x: c.left + c.width * 0.7, y: c.top + c.height * 0.45 };
    const p = this.arena.pos(who), k = Math.max(1, Math.floor(Math.min(c.width / p.W, c.height / p.H)));
    return { x: c.left + (c.width - p.W * k) / 2 + p.x * k, y: c.top + (c.height - p.H * k) / 2 + p.y * k };
  }

  updateHp() {
    const dealt = this.dealt + this.live;
    this.hp = Math.max(0, this.maxHp - dealt);
    const p = this.hp / this.maxHp * 100;
    this.$.hp.style.width = p + '%';
    clearTimeout(this._lagT);
    this._lagT = setTimeout(() => { if (this.$) this.$.lag.style.width = p + '%'; }, 400);
    this.$.hptext.textContent = `${this.hp} / ${this.maxHp}`;
    this.$.mydmg.textContent = dealt;
  }
  updateHero() {
    this.$.hhp.style.width = (this.heroHp / this.heroMax * 100) + '%';
    this.$.hhp.classList.toggle('low', this.heroHp / this.heroMax < 0.3);
  }

  checkPhase() {
    if (this.dodgeState) { this.phaseDue = true; return; }   // 보스 공격이 끝난 뒤에 바꾼다
    const p = this.hp / this.maxHp;
    const want = p <= 0.33 ? 3 : p <= 0.66 ? 2 : 1;
    if (want > this.phase && this.idx < this.lines.length) {
      this.phase = want;
      this.ctx.stage.dataset.phase = want;
      this.$.phase.textContent = `${want}페이즈`;
      sfx.roar(); shake(0.8); hitstop(200);
      flash(this.ctx.flashEl, want === 3 ? '#ff2a2a' : '#b44bff', 200);
      banner(this.ctx.fxLayer, want === 3 ? '3페이즈 · 폭주' : '2페이즈 · 분노', 'b-raid', 1500);
      bgmIntensity(want === 3 ? 1 : 0.5);
      if (this.arena) this.arena.setPhase(want);
      if (!this.dodgeState) this.nextAtk = Math.min(this.nextAtk || 99, 3);
    }
  }

  // ── 보스 공격과 회피 ──
  bossAttack() {
    const P = PHASE[this.phase];
    const kind = P.kinds[Math.floor(Math.random() * P.kinds.length)];
    const windup = P.windup + (this.C.dodgeBonus || 0);
    if (this.arena) this.arena.bossAttack(kind, windup);
    const pool = shuffle(wordsOf(1)).filter(w => w.length === 2);
    this.dodgeState = { kind, word: pool[0] || '피해', t: 0, max: windup, saved: this.ctx.input.value, done: false };
    this.ti.clear();
    this.$.dWhat.textContent = `${this.B.attacks[kind] || ATTACK_NAME[kind]} — 피하려면 치세요`;
    renderTarget(this.$.dWord, this.dodgeState.word);
    this.$.dodge.classList.add('show');
    this.$.cur.classList.add('paused');
    sfx.charge();
    if (!this.arena) setTimeout(() => this.onStrike(kind, !(this.dodgeState && this.dodgeState.done)), windup * 1000);
  }

  dodgeType(v, submitted = false) {
    const D = this.dodgeState;
    if (!D || D.done) return;
    const w = v.trim();
    paintTarget(this.$.dWord, compare(w, D.word).states);
    if (w === D.word) {
      D.done = true;
      this.dodges++;
      this.stats.okStrokes += strokes(D.word); this.stats.okChars += D.word.length;
      sfx.nitro(); banner(this.ctx.fxLayer, '회피', 'b-nitro', 800);
      if (this.arena) this.arena.dodge();
      this.dodgeCool = performance.now() + 450;   // 회피 직후 습관처럼 누른 Enter가 본문 줄을 제출하지 않게
      this.endDodge();
    } else if (submitted && w) { sfx.miss(); this.ti.clear(); renderTarget(this.$.dWord, D.word); }
  }

  endDodge() {
    const D = this.dodgeState;
    this.$.dodge.classList.remove('show');
    this.$.cur.classList.remove('paused');
    // 회피 낱말을 비운 뒤 하던 줄의 입력을 되살린다(비우기가 끝나는 즉시)
    this.ti.clear(() => {
      if (this.over) return;
      // 조합 중이던 낱자(ㄱ, ㅏ 같은)만 떼고 되살린다 — 띄어쓰기는 그대로
      const back = (D && D.saved || '').replace(/[\u3131-\u3163]$/, '');
      if (back) { this.ctx.input.value = back; this.onChange(back); }
    });
    this.nextAtk = PHASE[this.phase].every;
    this.dodgeState = D && D.done ? { ...D, waitingStrike: true } : null;
  }

  onStrike(kind, hit) {
    const D = this.dodgeState;
    if (D && !D.waitingStrike) this.endDodge();
    this.dodgeState = null;
    const r = this.takeStrike(hit);
    // 페이즈 전환은 이 공격(지금 페이즈 기준)을 다 처리한 다음에
    if (this.phaseDue && !this.over) { this.phaseDue = false; this.checkPhase(); }
    return r;
  }

  takeStrike(hit) {
    if (!hit || this.over || this.dead) return true;
    if (this.C.shield && this.shieldUsed !== this.phase) {
      // 마법사: 페이즈마다 첫 공격 한 번을 보호막이 막는다
      this.shieldUsed = this.phase;
      sfx.line(); banner(this.ctx.fxLayer, '보호막', 'b-nitro', 800);
      return false;
    }
    const dmg = PHASE[this.phase].dmg;
    this.hitsTaken++;
    this.heroHp = Math.max(0, this.heroHp - dmg);
    this.updateHero();
    sfx.hurt(); shake(0.7); hitstop(100);
    flash(this.ctx.flashEl, '#ff2a2a', 160);
    this.ctx.vignetteEl.classList.remove('hit'); void this.ctx.vignetteEl.offsetWidth; this.ctx.vignetteEl.classList.add('hit');
    const p = this.screenOf('hero');
    floatText(this.ctx.fxLayer, p.x, p.y, `-${dmg}`, 'ft-miss');
    if (this.heroHp <= 0) this.defeat();
  }

  loop(t) {
    if (this.over) return;
    const dt = Math.min(0.1, (t - this.lastT) / 1000); this.lastT = t;
    if (this.stats.t0) {
      this.$.cpm.textContent = this.stats.cpm(this.live);
      const D = this.dodgeState;
      if (D && !D.waitingStrike) {
        D.t += dt;
        this.$.dBar.style.width = Math.max(0, 100 - D.t / D.max * 100) + '%';
      } else if (!D) {
        if (!this.nextAtk) this.nextAtk = PHASE[this.phase].every;
        this.nextAtk -= dt;
        if (this.nextAtk <= 0) this.bossAttack();
      }
    }
    this.raf = requestAnimationFrame(tt => this.loop(tt));
  }

  victory() {
    this.over = true;
    cancelAnimationFrame(this.raf);
    this.ti.destroy();
    this.$.dodge.classList.remove('show');
    sfx.ko(); hitstop(500); shake(1);
    flash(this.ctx.flashEl, '#fff', 400);
    if (this.arena) { this.arena.bossDie(); setTimeout(() => !this.dead && this.arena && this.arena.heroWin(), 900); }
    banner(this.ctx.fxLayer, '보스 격파', 'b-ko', 1800);
    bgmStop();
    setTimeout(() => !this.dead && sfx.win(), 900);
    this.finish('보스 격파');
  }

  defeat() {
    this.over = true;
    cancelAnimationFrame(this.raf);
    this.ti.destroy();
    this.$.dodge.classList.remove('show');
    if (this.arena) this.arena.heroDown();
    banner(this.ctx.fxLayer, '쓰러졌다', 'b-ko', 1800);
    bgmStop();
    this.finish('패배 · 다시 도전');
  }

  finish(head) {
    const cpm = this.stats.t0 ? this.stats.cpm() : 0;
    setTimeout(() => !this.dead && this.arena && this.arena.pause(), 2600);
    setTimeout(() => this.ctx.onEnd({
      mode: 'raid', cpm, acc: this.stats.acc(), strokes: this.stats.okStrokes, raidDmg: this.dealt,
      head,
      stats: [['직업', this.C.name || '-'], ['글', this.passage.title], ['완료한 줄', `${this.idx} / ${this.lines.length}`], ['회피', `${this.dodges}번`], ['맞은 횟수', `${this.hitsTaken}번`], ['정확도', this.stats.acc() + '%'], ['반 보스에 준 피해', this.dealt]]
    }), 2600);
  }

  destroy() {
    this.over = true; this.dead = true; cancelAnimationFrame(this.raf); this.ti && this.ti.destroy(); bgmStop();
    if (this.arena) this.arena.pause();
    delete this.ctx.stage.dataset.phase;
  }
}

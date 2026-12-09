// 모드 공통 도우미
import { compare, strokes } from '../hangul.js?v=14';

export function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}

/** 목표 글을 글자 단위 span으로 그리고, 상태 색을 입힌다 */
export function renderTarget(box, target) {
  box.innerHTML = '';
  for (const ch of target) {
    const s = el('span', 'ch todo');
    s.textContent = ch === ' ' ? ' ' : ch;
    if (ch === ' ') s.classList.add('sp');
    box.appendChild(s);
  }
}
export function paintTarget(box, states) {
  const kids = box.children;
  for (let i = 0; i < kids.length; i++) {
    const st = states[i] || 'todo';
    kids[i].className = 'ch ' + st + (kids[i].classList.contains('sp') ? ' sp' : '');
  }
  // 다음에 칠 글자 표시
  const cur = states.findIndex(s => s === 'todo' || s === 'pending');
  if (cur >= 0 && kids[cur]) kids[cur].classList.add('cursor');
}

/** 판 전체 통계 */
export class Stats {
  constructor() { this.okStrokes = 0; this.okChars = 0; this.badChars = 0; this.t0 = 0; this.lines = 0; this.cleanLines = 0; this.recent = []; }
  start() { if (!this.t0) this.t0 = performance.now(); }
  elapsedMin(now = performance.now()) { return this.t0 ? Math.max(1 / 60, (now - this.t0) / 60000) : 1 / 60; }
  addLine(typed, target) {
    const r = compare(typed, target, true);
    this.okStrokes += r.okStrokes; this.okChars += r.okCount; this.badChars += r.badCount;
    this.lines++; if (r.badCount === 0) this.cleanLines++;
    return r;
  }
  mark(st) { this.recent.push([performance.now(), st]); }
  cpm(liveStrokes = 0) { return Math.round((this.okStrokes + liveStrokes) / this.elapsedMin()); }
  /** 최근 3초 속도(순간 타수) */
  instant(liveDelta = 0) {
    const now = performance.now();
    this.recent = this.recent.filter(r => now - r[0] < 3000);
    const s = this.recent.reduce((a, r) => a + r[1], 0) + liveDelta;
    return Math.round(s * 20);
  }
  acc() {
    const t = this.okChars + this.badChars;
    return t ? Math.round(this.okChars / t * 1000) / 10 : 0;
  }
}

export { compare, strokes };

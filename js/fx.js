// 타격감 연출 — 화면 흔들림, 히트스톱, 번쩍임, 파편, 떠오르는 글자
const reduce = () => localStorage.getItem('tdd_calm') === '1' ||
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export function isCalm() { return reduce(); }
export function setCalm(v) { localStorage.setItem('tdd_calm', v ? '1' : '0'); }

let shakeEl = null, trauma = 0, raf = 0;
export function bindShake(el) { shakeEl = el; }
export function shake(amount = 0.4) {
  if (!shakeEl) return;
  trauma = Math.min(1, trauma + amount * (reduce() ? 0.25 : 1));
  if (!raf) raf = requestAnimationFrame(shakeLoop);
}
function shakeLoop() {
  const s = trauma * trauma;
  const max = 28;
  const x = (Math.random() * 2 - 1) * max * s;
  const y = (Math.random() * 2 - 1) * max * s;
  const r = (Math.random() * 2 - 1) * 3 * s;
  shakeEl.style.transform = `translate(${x}px,${y}px) rotate(${r}deg)`;
  trauma = Math.max(0, trauma - 0.045);
  if (trauma > 0) raf = requestAnimationFrame(shakeLoop);
  else { shakeEl.style.transform = ''; raf = 0; }
}

// 히트스톱 — 게임 시계가 잠깐 멈춘다
let stopUntil = 0;
export function hitstop(ms) { stopUntil = Math.max(stopUntil, performance.now() + (reduce() ? ms * 0.4 : ms)); }
export function isStopped() { return performance.now() < stopUntil; }

export function flash(layer, color = '#fff', ms = 90) {
  if (!layer) return;
  layer.style.transition = 'none';
  layer.style.background = color;
  layer.style.opacity = reduce() ? '0.25' : '0.85';
  requestAnimationFrame(() => {
    layer.style.transition = `opacity ${ms * 2}ms ease-out`;
    layer.style.opacity = '0';
  });
}

// 파편 캔버스
export class Particles {
  constructor(canvas) {
    this.c = canvas; this.g = canvas.getContext('2d'); this.list = [];
    this.resize(); window.addEventListener('resize', () => this.resize());
    const loop = () => { this.step(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  resize() {
    const r = this.c.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
    this.c.width = r.width * d; this.c.height = r.height * d; this.g.setTransform(d, 0, 0, d, 0, 0);
  }
  burst(x, y, opt = {}) {
    const n = Math.round((opt.n || 24) * (reduce() ? 0.4 : 1));
    const colors = opt.colors || ['#fff', '#ffe14d', '#ff4fd8', '#4ff0ff'];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = (opt.speed || 9) * (0.4 + Math.random());
      this.list.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (opt.up || 2),
        life: 1, decay: 0.02 + Math.random() * 0.03, size: (opt.size || 5) * (0.5 + Math.random()),
        color: colors[i % colors.length], kind: opt.kind || (i % 3 ? 'spark' : 'chunk'), rot: Math.random() * 6
      });
    }
  }
  ring(x, y, color = '#fff', r = 140) { this.list.push({ x, y, ring: true, r: 10, max: r, life: 1, color }); }
  step() {
    const g = this.g, w = this.c.width, h = this.c.height;
    g.clearRect(0, 0, w, h);
    if (isStopped()) { this.draw(); return; }
    for (const p of this.list) {
      if (p.ring) { p.r += (p.max - p.r) * 0.2; p.life -= 0.05; continue; }
      p.x += p.vx; p.y += p.vy; p.vy += 0.35; p.vx *= 0.97; p.life -= p.decay; p.rot += 0.2;
    }
    this.list = this.list.filter(p => p.life > 0);
    this.draw();
  }
  draw() {
    const g = this.g;
    for (const p of this.list) {
      g.globalAlpha = Math.max(0, p.life);
      if (p.ring) { g.strokeStyle = p.color; g.lineWidth = 6 * p.life; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.stroke(); continue; }
      g.fillStyle = p.color;
      if (p.kind === 'spark') {
        g.save(); g.translate(p.x, p.y); g.rotate(Math.atan2(p.vy, p.vx));
        g.fillRect(-p.size * 2, -p.size / 4, p.size * 4, p.size / 2); g.restore();
      } else {
        g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.fillRect(-p.size / 2, -p.size / 2, p.size, p.size); g.restore();
      }
    }
    g.globalAlpha = 1;
  }
}

// 떠오르는 글자 (데미지, PERFECT 등)
export function floatText(container, x, y, text, cls = '') {
  const el = document.createElement('div');
  el.className = 'float-text ' + cls;
  el.textContent = text;
  el.style.left = x + 'px'; el.style.top = y + 'px';
  container.appendChild(el);
  setTimeout(() => el.remove(), 1100);
  return el;
}

// 큰 알림 (K.O.!, 필살기!, NITRO!)
export function banner(container, text, cls = '', ms = 1100) {
  const el = document.createElement('div');
  el.className = 'banner ' + cls;
  el.textContent = text;
  container.appendChild(el);
  setTimeout(() => el.remove(), ms);
}

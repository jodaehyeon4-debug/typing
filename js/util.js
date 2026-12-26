/* 공통 도우미 */
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const shuffle = (arr) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const ease = {
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inCubic: (t) => t * t * t,
  outBack: (t) => { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
  outElastic: (t) => (t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI) / 3) + 1),
  inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
};

/* 시드가 있는 난수 (노래 멜로디처럼 매번 같아야 하는 곳) */
function seeded(seed) {
  let s = 0;
  for (const ch of String(seed)) s = (s * 31 + ch.charCodeAt(0)) | 0;
  s = s >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

/* 날짜 키: 주(ISO, 월요일 시작)·월. 기기 시간대와 상관없이 한국 시각(UTC+9)으로 센다.
   firestore.rules의 weekOf·monthOf와 같아야 순위표에 쓸 수 있다 */
function kstDate(d) { return new Date(d.getTime() + 9 * 3600000); }
function weekKey(d = new Date()) {
  const k = kstDate(d);
  const t = new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const wk = Math.ceil(((t - y0) / 86400000 + 1) / 7);
  return `w${t.getUTCFullYear()}-${String(wk).padStart(2, '0')}`;
}
/* 한국 시각으로 오늘 (YYYYMMDD) */
function dayKey(d = new Date()) { const k = kstDate(d); return `${k.getUTCFullYear()}${String(k.getUTCMonth() + 1).padStart(2, '0')}${String(k.getUTCDate()).padStart(2, '0')}`; }
function prevWeekKey() { return weekKey(new Date(Date.now() - 7 * 86400000)); }
/* n주 전 월요일과 일요일 (한국 시각). 화면에 적을 때만 쓴다 */
function weekSpan(n = 0) {
  const k = kstDate(new Date(Date.now() - n * 7 * 86400000));
  const mon = new Date(k.getTime() - ((k.getUTCDay() || 7) - 1) * 86400000);
  return [mon, new Date(mon.getTime() + 6 * 86400000)].map((x) => `${x.getUTCMonth() + 1}월 ${x.getUTCDate()}일`);
}
function monthKey(d = new Date()) { const k = kstDate(d); return `m${k.getUTCFullYear()}-${String(k.getUTCMonth() + 1).padStart(2, '0')}`; }

/* 주마다 돌아가며 나오는 공동 보스 [번호, 이름]. 학생 화면과 선생님 화면이 같은 값을 쓴다 */
const WEEK_BOSS = [['serpent', '먹물 이무기 먹구름'], ['otar', '석판 골렘 오타르'], ['fox', '붓꼬리 여우 말꼬리']];
function weekBoss(wk = weekKey()) { return WEEK_BOSS[parseInt(wk.slice(-2), 10) % WEEK_BOSS.length]; }

const LS = {
  get(k, def) { try { const v = localStorage.getItem('tdd.' + k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } },
  set(k, v) { try { localStorage.setItem('tdd.' + k, JSON.stringify(v)); } catch (e) { /* 저장 공간 부족 */ } },
  del(k) { try { localStorage.removeItem('tdd.' + k); } catch (e) { /* */ } },
};
/* 창을 닫으면 사라지는 저장소 (막힌 환경에서도 게임은 돌아가게) */
const SS = {
  get(k) { try { return sessionStorage.getItem('tdd.' + k); } catch (e) { return null; } },
  set(k, v) { try { sessionStorage.setItem('tdd.' + k, v); } catch (e) { /* */ } },
  del(k) { try { sessionStorage.removeItem('tdd.' + k); } catch (e) { /* */ } },
};

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const NUM = new Intl.NumberFormat('ko-KR'); /* 매 프레임 쓰므로 한 번만 만들어 둔다 */
function fmt(n) { return NUM.format(Math.round(n)); }

/* 짧은 알림 */
let toastTimer = 0;
function toast(msg, ms = 2200) {
  const t = $('#toast');
  if (!t) return;
  t.textContent = msg;
  t.hidden = false;
  t.classList.remove('show');
  void t.offsetWidth;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.remove('show'); t.hidden = true; }, ms);
}

/* 설정 */
const REDUCED = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const Settings = {
  d: Object.assign({ music: 0.6, sfx: 0.8, shake: !REDUCED, flash: !REDUCED, big: false, voice: true, level: 1 }, LS.get('settings', {})),
  get(k) { return this.d[k]; },
  set(k, v) { this.d[k] = v; LS.set('settings', this.d); document.body.classList.toggle('big-text', !!this.d.big); },
};

/* 교실 TV·큰 모니터에서는 글씨와 칸을 통째로 키운다. 크롬북 창(1366×657)을 1로 본다.
   스타일은 --z, 무대와 옆자리 도우미는 uiZoom()으로 같은 값을 쓴다 */
function uiZoom() {
  const m = Math.min(window.innerWidth / 1366, window.innerHeight / 657);
  return m >= 1.3 ? Math.min(2.5, Math.floor(m * 20) / 20) : 1;
}
{
  const set = () => document.documentElement.style.setProperty('--z', uiZoom());
  set();
  window.addEventListener('resize', set);
}

// 한글 자모 분해 · 타수 계산 · 조합 중 글자 판정
const CHO = ['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
const JUNG = ['ㅏ','ㅐ','ㅑ','ㅒ','ㅓ','ㅔ','ㅕ','ㅖ','ㅗ','ㅘ','ㅙ','ㅚ','ㅛ','ㅜ','ㅝ','ㅞ','ㅟ','ㅠ','ㅡ','ㅢ','ㅣ'];
const JONG = ['','ㄱ','ㄲ','ㄳ','ㄴ','ㄵ','ㄶ','ㄷ','ㄹ','ㄺ','ㄻ','ㄼ','ㄽ','ㄾ','ㄿ','ㅀ','ㅁ','ㅂ','ㅄ','ㅅ','ㅆ','ㅇ','ㅈ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
// 두 번 눌러 만드는 모음·겹받침 (쌍자음·ㅒ·ㅖ는 Shift 한 번이라 1타)
const SPLIT = {
  'ㅘ':'ㅗㅏ','ㅙ':'ㅗㅐ','ㅚ':'ㅗㅣ','ㅝ':'ㅜㅓ','ㅞ':'ㅜㅔ','ㅟ':'ㅜㅣ','ㅢ':'ㅡㅣ',
  'ㄳ':'ㄱㅅ','ㄵ':'ㄴㅈ','ㄶ':'ㄴㅎ','ㄺ':'ㄹㄱ','ㄻ':'ㄹㅁ','ㄼ':'ㄹㅂ','ㄽ':'ㄹㅅ',
  'ㄾ':'ㄹㅌ','ㄿ':'ㄹㅍ','ㅀ':'ㄹㅎ','ㅄ':'ㅂㅅ'
};
const BASE = 0xAC00, LAST = 0xD7A3;

export function isSyllable(ch) {
  if (!ch) return false;
  const c = ch.charCodeAt(0);
  return c >= BASE && c <= LAST;
}

function splitJamo(j) { return SPLIT[j] ? SPLIT[j].split('') : [j]; }

/** 한 글자를 실제로 누르는 자판 순서(자모 배열)로 바꾼다 */
export function keys(ch) {
  if (!ch) return [];
  if (isSyllable(ch)) {
    const n = ch.charCodeAt(0) - BASE;
    const cho = CHO[Math.floor(n / 588)];
    const jung = JUNG[Math.floor((n % 588) / 28)];
    const jong = JONG[n % 28];
    return [cho, ...splitJamo(jung), ...(jong ? splitJamo(jong) : [])];
  }
  return splitJamo(ch);
}

/** 문자열 타수(자판 누른 수) */
export function strokes(str) {
  let s = 0;
  for (const ch of str) s += keys(ch).length;
  return s;
}

/** 입력 중인 마지막 글자가 목표의 앞부분(조합 중)인지 — 받침이 다음 글자로 넘어가는 경우까지 */
export function isPartial(typedCh, target, i) {
  const p = keys(typedCh);
  const seq = [...keys(target[i] || '')];
  if (isSyllable(target[i + 1])) seq.push(...keys(target[i + 1]));
  if (!p.length || p.length > seq.length) return false;
  return p.every((k, j) => k === seq[j]);
}

/**
 * 입력과 목표를 비교한다.
 * states: 각 목표 글자 'ok' | 'bad' | 'pending' | 'todo'
 * okStrokes: 맞게 친 글자의 타수 합, badCount: 틀린 글자 수
 */
export function compare(typed, target, final = false) {
  const t = [...typed], g = [...target];
  const states = [];
  let okStrokes = 0, badCount = 0, okCount = 0;
  for (let i = 0; i < g.length; i++) {
    if (i >= t.length) { states.push(final ? 'bad' : 'todo'); if (final) badCount++; continue; }
    if (t[i] === g[i]) { states.push('ok'); okStrokes += keys(g[i]).length; okCount++; }
    else if (!final && i === t.length - 1 && isPartial(t[i], g, i)) states.push('pending');
    else { states.push('bad'); badCount++; }
  }
  const extra = Math.max(0, t.length - g.length);
  badCount += extra;
  return { states, okStrokes, badCount, okCount, extra, done: typed === target };
}

/** 오늘 기준 시즌 키 (한국 시간) */
export function seasonKeys(date = new Date()) {
  const kst = new Date(date.getTime() + 9 * 3600e3);
  const y = kst.getUTCFullYear(), m = kst.getUTCMonth() + 1;
  // ISO 주차
  const d = new Date(Date.UTC(y, kst.getUTCMonth(), kst.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const wy = d.getUTCFullYear();
  const week = Math.ceil(((d - Date.UTC(wy, 0, 1)) / 86400e3 + 1) / 7);
  return {
    week: `W${wy}-${String(week).padStart(2, '0')}`,
    month: `M${y}-${String(m).padStart(2, '0')}`,
    all: 'ALL'
  };
}

export function prevWeekKey(date = new Date()) {
  return seasonKeys(new Date(date.getTime() - 7 * 86400e3)).week;
}
export function prevMonthKey(date = new Date()) {
  const kst = new Date(date.getTime() + 9 * 3600e3);
  const y = kst.getUTCFullYear(), m = kst.getUTCMonth(); // 0-based → 지난달
  const py = m === 0 ? y - 1 : y, pm = m === 0 ? 12 : m;
  return `M${py}-${String(pm).padStart(2, '0')}`;
}

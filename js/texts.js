// 글 소재 묶음 — 모드별로 뽑아 쓰기
import { PROVERBS, QUOTES, CLASSIC_LONG, BASE_WORDS } from './texts-classic.js?v=11';
import { CREATIVE } from './texts-creative.js?v=11';

export function shuffle(a) {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function wordsOf(level) {
  const set = new Set(BASE_WORDS[level] || []);
  for (const w of CREATIVE.words) if (w.lv === level && w.w && !/\s/.test(w.w)) set.add(w.w);
  return [...set];
}

const quoteObjs = QUOTES.map(q => {
  const m = q.match(/^(.*[.?!])\s+([^.?!]+)$/);
  return m ? { t: m[1].trim(), by: m[2].trim(), src: '명언' } : { t: q.trim(), by: '', src: '명언' };
}).filter(o => o.t);

export const SHORT_SOURCES = [
  { id: 'mix', name: '섞어서' },
  { id: 'proverb', name: '속담' },
  { id: 'quote', name: '명언' },
  { id: 'subject', name: '교과 지식' }
];

export function shortDeck(source, n = 5) {
  const prov = PROVERBS.map(t => ({ t, src: '속담' }));
  const subj = CREATIVE.short.map(s => ({ t: s.t, src: s.subj || '교과' }));
  let pool;
  if (source === 'proverb') pool = prov;
  else if (source === 'quote') pool = quoteObjs;
  else if (source === 'subject') pool = subj.length ? subj : prov;
  else pool = [...prov, ...quoteObjs, ...subj];
  const out = shuffle(pool).slice(0, n);
  // 고른 묶음이 모자라면 전체에서 채운다
  if (out.length < n) out.push(...shuffle([...prov, ...quoteObjs, ...subj].filter(o => !out.includes(o))).slice(0, n - out.length));
  return out;
}

/** 드리프트 구간용 짧은 문장 (16자 이하) — 이미 고른 문장은 빼고 */
export function driftDeck(n, exclude = []) {
  const all = [...PROVERBS, ...CREATIVE.short.map(s => s.t)].filter(t => !exclude.includes(t));
  // 짧은 것(12자 이하)부터 — 모자라면 16자까지
  let pool = shuffle(all.filter(t => t.length <= 12));
  if (pool.length < n) pool = pool.concat(shuffle(all.filter(t => t.length > 12 && t.length <= 16)));
  return pool.slice(0, n).map(t => ({ t, src: PROVERBS.includes(t) ? '속담' : '교과' }));
}

export function longList() {
  return [...CLASSIC_LONG, ...CREATIVE.long.map(l => ({ ...l }))];
}

/** 긴 글을 화면 한 줄(최대 maxLen자) 단위로 쪼갠다 — 낱말 중간에서 끊지 않음 */
export function splitLines(text, maxLen = 30) {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const lines = []; let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if ((cur + ' ' + w).length <= maxLen) cur += ' ' + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}

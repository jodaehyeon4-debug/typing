// 칭호 · 등급 계산
import { getBests, getPlays } from './store.js?v=11';

export const MODES = {
  fight: { name: '낱말 격투', icon: '격', king: '격투왕' },
  race: { name: '문장 레이싱', icon: '레', king: '레이싱 챔피언' },
  raid: { name: '보스 레이드', icon: '보', king: '보스 슬레이어' }
};

const LEVELS = [
  [0, '견습 타자', '#9aa4b8'],
  [80, '새싹 타자', '#7ee081'],
  [150, '날쌘 타자', '#4ff0ff'],
  [220, '번개 타자', '#ffe14d'],
  [300, '타자 기사', '#ff9f43'],
  [400, '타자 마스터', '#ff4fd8'],
  [550, '전설의 손가락', '#ff3b3b']
];
export function levelOf(cpm) {
  let r = LEVELS[0], next = null;
  for (let i = 0; i < LEVELS.length; i++) if (cpm >= LEVELS[i][0]) { r = LEVELS[i]; next = LEVELS[i + 1] || null; }
  return { name: r[1], color: r[2], next: next ? { name: next[1], at: next[0] } : null };
}

/** 시즌 칭호 목록: [{icon,title,name,code,value}] */
export async function computeAwards(period, prevPeriod) {
  const out = [];
  const cur = {}, prev = {};
  const ms = Object.keys(MODES);
  // 한꺼번에 불러오기(차례로 부르면 교실 와이파이에서 느림)
  const [curs, prevs, plays] = await Promise.all([
    Promise.all(ms.map(m => getBests(period, m))),
    Promise.all(ms.map(m => prevPeriod ? getBests(prevPeriod, m) : [])),
    period !== 'ALL' ? getPlays(period) : []
  ]);
  ms.forEach((m, i) => { cur[m] = curs[i]; prev[m] = prevs[i]; });
  for (const m of ms) {
    const top = cur[m][0];
    if (top) out.push({ icon: MODES[m].icon, title: MODES[m].king, name: top.name, code: top.code, value: `${top.cpm}타` });
  }
  // 성장왕 — 지난 시즌보다 가장 많이 오른 사람 (모드별 오른 폭 합)
  if (prevPeriod) {
    const grow = {};
    for (const m of Object.keys(MODES)) {
      const pm = Object.fromEntries(prev[m].map(b => [b.code, b.cpm]));
      for (const b of cur[m]) {
        if (pm[b.code] != null && b.cpm > pm[b.code]) {
          grow[b.code] = grow[b.code] || { name: b.name, code: b.code, v: 0 };
          grow[b.code].v += b.cpm - pm[b.code];
        }
      }
    }
    const g = Object.values(grow).sort((a, b) => b.v - a.v)[0];
    if (g) out.push({ icon: '성', title: '성장왕', name: g.name, code: g.code, value: `+${g.v}타` });
  }
  // 꾸준왕 — 가장 많이 연습한 사람
  if (period !== 'ALL') {
    if (plays[0]) out.push({ icon: '꾸', title: '꾸준왕', name: plays[0].name, code: plays[0].code, value: `${plays[0].plays}판` });
  }
  // 정확왕 — 60타 이상 기록 중 정확도 최고
  const accs = Object.values(cur).flat().filter(b => b.cpm >= 60).sort((a, b) => b.acc - a.acc || b.cpm - a.cpm);
  if (accs[0]) out.push({ icon: '정', title: '정확왕', name: accs[0].name, code: accs[0].code, value: `${accs[0].acc}%` });
  return out;
}

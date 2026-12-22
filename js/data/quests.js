/* 오늘의 도전: 날짜마다 세 가지(가볍게·꾸준히·솜씨)가 정해지고, 반 친구 모두 같은 도전을 받는다.
   쌓인 기록 t에 적는다 — t.dq = { d: 날짜, v: [진행, 진행, 진행] }, t.st = 세 가지를 모두 마친 날 수(도장)
   c는 titles.js와 같은 '이번 판' 기록이다 */
'use strict';
const QUESTS = {
  easy: [
    { m: 'runner', t: '낱말 러너 한 판 마치기', n: 1, f: (c) => +(c.mode === 'runner') },
    { m: 'sing', t: '노래 한 곡 부르기', n: 1, f: (c) => +(c.mode === 'sing') },
    { m: 'raid', t: '보스 레이드 한 판 하기', n: 1, f: (c) => +(c.mode === 'raid') },
    { m: 'fight', t: '타자 격투 한 판 하기', n: 1, f: (c) => +(c.mode === 'fight') },
  ],
  steady: [
    { t: '맞게 친 타수 600타 모으기', n: 600, f: (c) => (c.keys * c.acc) / 100 },
    { t: '맞게 친 타수 900타 모으기', n: 900, f: (c) => (c.keys * c.acc) / 100 },
    { t: '아무 모드나 세 판 하기', n: 3, f: () => 1 },
    { t: '정확도 95%로 한 판 마치기', n: 1, f: (c) => +(c.acc >= 95 && c.keys >= 60) },
    { t: '서로 다른 모드 두 가지 하기', n: 2, mask: true, f: (c) => 1 << Math.max(0, ['runner', 'sing', 'raid', 'fight'].indexOf(c.mode)) },
  ],
  skill: [
    { m: 'runner', t: '러너에서 PERFECT 10번', n: 10, f: (c) => (c.mode === 'runner' ? c.a.perfects : 0) },
    { m: 'runner', t: '안 부딪히고 결승선 통과', n: 1, f: (c) => +(c.mode === 'runner' && !!c.a.clear && c.a.crashes === 0) },
    { m: 'sing', t: '노래에서 PERFECT 40번', n: 40, f: (c) => (c.mode === 'sing' ? c.a.perfects : 0) },
    { m: 'sing', t: '노래에서 30콤보 만들기', n: 1, f: (c) => +(c.mode === 'sing' && c.a.maxCombo >= 30) },
    { m: 'raid', t: '보스 공격 3번 막기', n: 3, f: (c) => (c.mode === 'raid' ? c.a.counters : 0) },
    { m: 'raid', t: '보스에게 피해 5,000 주기', n: 5000, f: (c) => (c.mode === 'raid' ? c.a.dmg : 0) },
    { m: 'fight', t: '격투에서 카운터 3번', n: 3, f: (c) => (c.mode === 'fight' ? c.a.counters : 0) },
    { m: 'fight', t: '격투에서 초필살기 쓰기', n: 1, f: (c) => (c.mode === 'fight' ? c.a.supers : 0) },
  ],
};
/* 그날의 도전 세 가지. 가볍게와 솜씨는 서로 다른 모드에서 나온다 */
function questsOf(day = dayKey()) {
  const rnd = seeded('quest' + day), at = (l) => l[Math.floor(rnd() * l.length)];
  rnd(); rnd();
  const a = at(QUESTS.easy);
  return [a, at(QUESTS.steady), at(QUESTS.skill.filter((q) => q.m !== a.m))];
}
const questVal = (q, x) => Math.min(q.n, q.mask ? bits(x) : x);
/* 오늘 얼마나 했나 */
function questNow(t) {
  const d = dayKey(), v = t && t.dq && t.dq.d === d && Array.isArray(t.dq.v) ? t.dq.v : [0, 0, 0];
  return questsOf(d).map((q, i) => ({ q, v: questVal(q, v[i] || 0), done: questVal(q, v[i] || 0) >= q.n }));
}
/* 한 판을 마칠 때마다: t를 고치고 이번에 끝낸 도전을 돌려준다 */
function questTally(t, c) {
  const d = dayKey(), qs = questsOf(d), before = questNow(t);
  const v = qs.map((q, i) => {
    const x = t.dq && t.dq.d === d ? t.dq.v[i] || 0 : 0;
    let add = 0;
    try { add = Math.max(0, Math.round(q.f(c)) || 0); } catch (e) { add = 0; }
    return q.mask ? x | add : Math.min(q.n, x + add);
  });
  t.dq = { d, v };
  const after = questNow(t);
  const all = after.every((x) => x.done) && !before.every((x) => x.done);
  if (all) t.st = (t.st || 0) + 1;
  return { done: qs.filter((q, i) => after[i].done && !before[i].done), all };
}

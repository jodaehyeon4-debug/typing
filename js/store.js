/* 기록 저장: Firebase(학급 순위) 또는 이 기기(연습 모드) */
'use strict';
const MODES = {
  runner: { name: '낱말 러너', title: '리듬 러너 왕', icon: '◆' },
  sing: { name: '노래 무대', title: '무대의 주인공', icon: '♪' },
  raid: { name: '보스 레이드', title: '보스 슬레이어', icon: '⚔' },
  fight: { name: '타자 격투', title: '격투왕', icon: '✊' },
};
const MIN_ACC = 80;

const Store = (() => {
  let fb = null;
  let mode = 'local';
  let user = null;
  const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';

  async function init() {
    const c = window.CONFIG && CONFIG.firebase;
    if (!c || !c.apiKey || !c.projectId) { mode = 'local'; return mode; }
    try {
      const [app, fs] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-firestore.js')]);
      const a = app.initializeApp(c);
      fb = Object.assign({ db: fs.getFirestore(a) }, fs);
      mode = 'firebase';
    } catch (e) {
      console.warn('Firebase를 못 불러와 연습 모드로 전환', e);
      mode = 'local';
    }
    return mode;
  }

  /* ---------- 이 기기 저장 ---------- */
  const local = {
    db() { return LS.get('db', { boards: {}, plays: {}, raid: {} }); },
    put(d) { LS.set('db', d); },
  };

  function periods() { return [weekKey(), monthKey(), 'all']; }

  async function login(code) {
    if (!/^\d{4}$/.test(code)) throw new Error('네 자리 숫자를 입력하세요.');
    if (mode === 'local') {
      user = { code, name: code === '0000' ? '연습생' : `학생 ${code}`, local: true };
      return user;
    }
    const { doc, getDoc, db } = fb;
    const s = await getDoc(doc(db, 'students', code));
    if (!s.exists()) throw new Error('없는 코드예요. 선생님께 받은 코드를 다시 확인해 주세요.');
    user = { code, name: s.data().name };
    return user;
  }

  /* 한 판 기록 저장 → 새 기록 여부 */
  async function save(rec) {
    if (!user) return {};
    const r = {
      code: user.code, name: user.name,
      kpm: Math.round(rec.kpm || 0), acc: Math.round(rec.acc || 0), score: Math.round(rec.score || 0),
      ts: Date.now(),
    };
    const out = { newBest: {}, counted: r.acc >= MIN_ACC && r.kpm > 0 };
    const wk = weekKey();
    if (mode === 'local') {
      const d = local.db();
      if (out.counted) {
        for (const p of periods()) {
          const k = `${rec.mode}_${p}`;
          d.boards[k] = d.boards[k] || {};
          const old = d.boards[k][user.code];
          if (!old || r.kpm > old.kpm) { d.boards[k][user.code] = r; out.newBest[p] = true; }
        }
      }
      const pk = `${wk}_${user.code}`;
      const pl = d.plays[pk] || { code: user.code, name: user.name, plays: 0, accSum: 0, best: {} };
      pl.plays++; pl.accSum += r.acc; pl.best[rec.mode] = Math.max(pl.best[rec.mode] || 0, out.counted ? r.kpm : 0);
      d.plays[pk] = pl;
      local.put(d);
      return out;
    }
    const { db, doc, getDoc, setDoc, increment } = fb;
    try {
      if (out.counted) {
        for (const p of periods()) {
          const ref = doc(db, 'boards', `${rec.mode}_${p}`, 'entries', user.code);
          const old = await getDoc(ref);
          if (!old.exists() || r.kpm > (old.data().kpm || 0)) { await setDoc(ref, r); out.newBest[p] = true; }
        }
      }
      const pref = doc(db, 'plays', wk, 'students', user.code);
      const best = {};
      best[rec.mode] = r.kpm;
      const old = await getDoc(pref);
      const ob = old.exists() ? old.data().best || {} : {};
      const nb = Object.assign({}, ob);
      if (out.counted && r.kpm > (ob[rec.mode] || 0)) nb[rec.mode] = r.kpm;
      await setDoc(pref, { code: user.code, name: user.name, plays: increment(1), accSum: increment(r.acc), best: nb }, { merge: true });
    } catch (e) {
      console.warn('기록 저장 실패', e);
      out.error = true;
    }
    return out;
  }

  async function board(m, period, n = 30) {
    if (mode === 'local') {
      const d = local.db();
      return Object.values(d.boards[`${m}_${period}`] || {}).sort((a, b) => b.kpm - a.kpm).slice(0, n);
    }
    const { db, collection, query, orderBy, limit, getDocs } = fb;
    try {
      const q = query(collection(db, 'boards', `${m}_${period}`, 'entries'), orderBy('kpm', 'desc'), limit(n));
      const s = await getDocs(q);
      return s.docs.map((x) => x.data());
    } catch (e) { console.warn(e); return []; }
  }

  async function myBest(m) {
    if (!user) return null;
    if (mode === 'local') {
      const d = local.db();
      const e = (d.boards[`${m}_all`] || {})[user.code];
      return e ? e.kpm : null;
    }
    try {
      const { db, doc, getDoc } = fb;
      const s = await getDoc(doc(db, 'boards', `${m}_all`, 'entries', user.code));
      return s.exists() ? s.data().kpm : null;
    } catch (e) { return null; }
  }

  async function plays(week) {
    if (mode === 'local') {
      const d = local.db();
      return Object.entries(d.plays).filter(([k]) => k.startsWith(week + '_')).map(([, v]) => v);
    }
    try {
      const { db, collection, getDocs } = fb;
      const s = await getDocs(collection(db, 'plays', week, 'students'));
      return s.docs.map((x) => x.data());
    } catch (e) { return []; }
  }

  /* 이번 주 칭호 */
  async function titles() {
    const wk = weekKey(), pw = prevWeekKey();
    const out = [];
    for (const m of Object.keys(MODES)) {
      const b = await board(m, wk, 1);
      if (b[0]) out.push({ title: MODES[m].title, name: b[0].name, code: b[0].code, val: `${b[0].kpm}타` });
    }
    const now = await plays(wk), prev = await plays(pw);
    const prevMap = Object.fromEntries(prev.map((p) => [p.code, p]));
    let grow = null;
    for (const p of now) {
      const q = prevMap[p.code];
      if (!q) continue;
      for (const m of Object.keys(p.best || {})) {
        const g = (p.best[m] || 0) - ((q.best || {})[m] || 0);
        if (q.best && q.best[m] && g > 0 && (!grow || g > grow.g)) grow = { g, p, m };
      }
    }
    if (grow) out.push({ title: '성장왕', name: grow.p.name, code: grow.p.code, val: `+${grow.g}타 (${MODES[grow.m].name})` });
    const steady = now.slice().sort((a, b) => b.plays - a.plays)[0];
    if (steady && steady.plays >= 3) out.push({ title: '꾸준왕', name: steady.name, code: steady.code, val: `${steady.plays}판` });
    const acc = now.filter((p) => p.plays >= 5).map((p) => Object.assign({ avg: p.accSum / p.plays }, p)).sort((a, b) => b.avg - a.avg)[0];
    if (acc) out.push({ title: '정확왕', name: acc.name, code: acc.code, val: `평균 ${acc.avg.toFixed(1)}%` });
    return out;
  }

  /* 주간 공동 보스 */
  async function raid() {
    const wk = weekKey();
    const max = (window.CONFIG && CONFIG.RAID_HP) || (mode === 'local' ? 60000 : 400000);
    const boss = parseInt(wk.slice(-2), 10) % 2 ? 'serpent' : 'otar';
    if (mode === 'local') {
      const d = local.db();
      const r = d.raid[wk] || { dmg: 0 };
      return { wk, max, boss, dmg: r.dmg, top: r.top || [] };
    }
    try {
      const { db, doc, getDoc, collection, getDocs, query, orderBy, limit } = fb;
      const s = await getDoc(doc(db, 'raid', wk));
      const t = await getDocs(query(collection(db, 'raid', wk, 'students'), orderBy('dmg', 'desc'), limit(5)));
      return { wk, max, boss, dmg: s.exists() ? s.data().dmg || 0 : 0, top: t.docs.map((x) => x.data()) };
    } catch (e) { return { wk, max, boss, dmg: 0, top: [] }; }
  }
  async function addRaid(dmg) {
    if (!user || dmg <= 0) return;
    const wk = weekKey();
    dmg = Math.round(dmg);
    if (mode === 'local') {
      const d = local.db();
      const r = d.raid[wk] || { dmg: 0, top: [] };
      r.dmg += dmg;
      const me = r.top.find((x) => x.code === user.code);
      if (me) me.dmg += dmg; else r.top.push({ code: user.code, name: user.name, dmg });
      r.top.sort((a, b) => b.dmg - a.dmg);
      d.raid[wk] = r;
      local.put(d);
      return;
    }
    try {
      const { db, doc, setDoc, increment } = fb;
      await setDoc(doc(db, 'raid', wk), { dmg: increment(dmg) }, { merge: true });
      await setDoc(doc(db, 'raid', wk, 'students', user.code), { code: user.code, name: user.name, dmg: increment(dmg) }, { merge: true });
    } catch (e) { console.warn(e); }
  }

  return {
    init, login, save, board, myBest, titles, raid, addRaid,
    get mode() { return mode; }, get user() { return user; }, logout() { user = null; },
  };
})();

/* 기록 저장: Firebase(학급 순위) 또는 이 기기(연습 모드) */
'use strict';
const MODES = {
  runner: { name: '낱말 러너', title: '리듬 러너 왕', icon: '◆' },
  sing: { name: '노래 무대', title: '무대의 주인공', icon: '♪' },
  raid: { name: '보스 레이드', title: '보스 슬레이어', icon: '⚔' },
  fight: { name: '타자 격투', title: '격투왕', icon: '✊' },
};
/* 난이도별 순위표 (레이드는 하나) */
const TIERS = {
  runner: ['입문', '1단', '2단', '3단', '4단'],
  sing: ['입문', '쉬움', '보통', '어려움', '프로'],
  fight: ['초급', '중급', '고급', '입문'],
};
/* 화면에 늘어놓는 차례 (번호는 순위표 이름에 쓰여 바꿀 수 없다) */
const TIER_ORDER = { fight: [3, 0, 1, 2] };
const boardId = (m, period, tier) => (tier == null || !TIERS[m] ? `${m}_${period}` : `${m}-${tier}_${period}`);
const MIN_ACC = 80;
/* 순위·칭호에 넣는 최소 분량(맞게 친 타수). 낱말 하나만 빨리 치고 끝내는 기록을 막는다 */
const MIN_KEYS = 60;
/* 공동 보스에 한 판에 넣을 수 있는 최대 피해(보안 규칙과 같아야 한다) */
const RAID_STEP = 30000;

const Store = (() => {
  let fb = null;
  let mode = 'local';
  let user = null;
  const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';

  async function init() {
    const c = window.CONFIG && CONFIG.firebase;
    if (!c || !c.apiKey || !c.projectId) { mode = 'local'; return mode; }
    try {
      const [app, fs, au] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-firestore.js'), import(SDK + 'firebase-auth.js')]);
      const a = app.initializeApp(c);
      fb = Object.assign({ db: fs.getFirestore(a), auth: au.getAuth(a), au }, fs);
      /* 개발용: 이 컴퓨터의 Firebase 에뮬레이터로 시험할 때만 config에 emulator: true */
      if (c.emulator) {
        fs.connectFirestoreEmulator(fb.db, '127.0.0.1', 8080);
        au.connectAuthEmulator(fb.auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      }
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

  /* 로그인·로그아웃·기록 쓰기를 차례로 한다. 저장이 끝나기 전에 로그아웃하거나 순위를 읽으면
     기록이 빠지거나 옛 값이 보이기 때문이다. 네트워크가 멈춰도 앞 일은 6초까지만 기다린다 */
  let chain = Promise.resolve();
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  function queue(fn) {
    const p = Promise.race([chain, wait(6000)]).then(fn);
    chain = p.then(() => {}, () => {});
    return p;
  }
  function idle(ms = 6000) { return Promise.race([chain, wait(ms)]); }

  /* 로그인 코드는 비밀이라 공개 기록에는 쓰지 않고, 선생님이 코드와 함께 만든 공개 번호(pid)로 기록한다 */
  function login(code) {
    if (!/^\d{4}$/.test(code)) return Promise.reject(new Error('네 자리 숫자를 입력하세요.'));
    return queue(() => signIn(code));
  }
  async function signIn(code) {
    if (mode === 'local') {
      user = { code, pid: code, name: code === '0000' ? '연습생' : `학생 ${code}`, local: true };
      return user;
    }
    const { doc, getDoc, setDoc, db, auth, au } = fb;
    try {
      /* 저장된 익명 계정을 먼저 되살려야 들어올 때마다 새 계정이 생기지 않는다 */
      if (auth.authStateReady) await auth.authStateReady();
      /* 이 창에 선생님 계정이 남아 있으면 내보낸다. 학생 화면이 선생님 권한으로 돌면 안 된다 */
      if (auth.currentUser && !auth.currentUser.isAnonymous) await au.signOut(auth);
      if (!auth.currentUser) await au.signInAnonymously(auth);
    } catch (e) {
      console.warn(e);
      throw new Error('반 순위 서버에 들어가지 못했어요. 선생님께 알려 주세요(익명 로그인 설정).');
    }
    const s = await getDoc(doc(db, 'students', code));
    if (!s.exists()) throw new Error('없는 코드예요. 선생님께 받은 코드를 다시 확인해 주세요.');
    const d = s.data();
    if (!d.pid) throw new Error('아직 준비되지 않은 코드예요. 선생님께 코드를 다시 만들어 달라고 해 주세요.');
    await setDoc(doc(db, 'sessions', auth.currentUser.uid), { code, pid: d.pid, name: d.name, ts: Date.now() });
    user = { code, pid: d.pid, name: d.name };
    return user;
  }
  /* 로그아웃하면 이 기기의 로그인 기록(sessions/{uid})을 지운다. 그래야 다음 사람이 앞 학생 이름으로 기록을 남기지 못한다.
     익명 계정 자체는 그대로 둔다: 학교는 인터넷 주소(IP)를 함께 써서 새 계정을 시간당 100개까지만 만들 수 있다 */
  function logout() {
    const had = user;
    user = null; titlesCache = null; achMine = null;
    if (!had || had.local) return Promise.resolve();
    return queue(dropSession);
  }
  /* 이 창에서 아직 로그인하지 않았는데 남아 있는 로그인 기록(창을 그냥 닫은 경우)도 지운다 */
  function forget() {
    if (mode !== 'firebase' || user) return Promise.resolve();
    return queue(() => (user ? null : dropSession()));
  }
  async function dropSession() {
    if (mode !== 'firebase') return;
    const { doc, deleteDoc, db, auth } = fb;
    try {
      if (auth.authStateReady) await auth.authStateReady();
      const u = auth.currentUser;
      if (u && u.isAnonymous) await deleteDoc(doc(db, 'sessions', u.uid));
    } catch (e) { console.warn('로그인 기록 지우기 실패', e); }
  }
  /* 기록의 주인 번호(옛 기기 기록은 code만 있다) */
  const ownerOf = (x) => (x && (x.pid || x.code)) || null;

  /* 한 판 기록 저장 → 새 기록 여부 */
  function save(rec) {
    const me = user;
    if (!me) return Promise.resolve({});
    return queue(() => saveAs(me, rec));
  }
  async function saveAs(user, rec) {
    const r = {
      pid: user.pid, name: user.name,
      kpm: Math.min(1500, Math.round(rec.kpm || 0)), acc: Math.round(rec.acc || 0), score: Math.round(rec.score || 0),
      ts: Date.now(),
    };
    /* 너무 짧은 판은 판 수·평균 정확도·순위 어디에도 넣지 않는다 */
    const valid = r.kpm > 0 && (rec.keys == null || rec.keys >= MIN_KEYS);
    const out = { newBest: {}, counted: valid && r.acc >= MIN_ACC, short: r.kpm > 0 && !valid };
    if (!valid) return out;
    const wk = weekKey();
    const ids = [];
    for (const p of periods()) {
      ids.push(boardId(rec.mode, p));
      if (rec.tier != null && TIERS[rec.mode]) ids.push(boardId(rec.mode, p, rec.tier));
    }
    if (mode === 'local') {
      const d = local.db();
      if (out.counted) {
        for (const k of ids) {
          const p = k.split('_')[1];
          d.boards[k] = d.boards[k] || {};
          const old = d.boards[k][user.pid];
          if (!old || r.kpm > old.kpm) { d.boards[k][user.pid] = r; if (!k.includes('-')) out.newBest[p] = true; else out.newTier = true; }
        }
      }
      const pk = `${wk}_${user.pid}`;
      const pl = d.plays[pk] || { pid: user.pid, name: user.name, plays: 0, accSum: 0, best: {} };
      pl.plays++; pl.accSum += r.acc; pl.best[rec.mode] = Math.max(pl.best[rec.mode] || 0, out.counted ? r.kpm : 0);
      d.plays[pk] = pl;
      local.put(d);
      titlesCache = null;
      return out;
    }
    const { db, doc, getDoc, setDoc, increment, serverTimestamp } = fb;
    if (out.counted) {
      const put = async (k) => {
        const p = k.split('_')[1];
        const ref = doc(db, 'boards', k, 'entries', user.pid);
        const old = await getDoc(ref);
        if (!old.exists() || r.kpm > (old.data().kpm || 0)) { await setDoc(ref, r); if (!k.includes('-')) out.newBest[p] = true; else out.newTier = true; }
      };
      /* 전체 순위를 먼저 쓴다. 난이도별 순위는 새 규칙을 게시하기 전이면 막히는데, 그래도 전체 순위는 남아야 한다 */
      try { for (const k of ids.filter((x) => !x.includes('-'))) await put(k); } catch (e) { console.warn('순위 저장 실패', e); out.error = true; }
      if (!out.error) try { for (const k of ids.filter((x) => x.includes('-'))) await put(k); } catch (e) { console.warn('난이도별 순위 저장 실패(firestore.rules를 새로 게시해야 할 수 있음)', e); }
    }
    /* 판 수·평균 정확도(칭호용)는 10초에 한 번만 쓸 수 있다. 막혀도 순위 기록에는 영향이 없으니 알리지 않는다 */
    try {
      const pref = doc(db, 'plays', wk, 'students', user.pid);
      const old = await getDoc(pref);
      const ob = old.exists() ? old.data().best || {} : {};
      const nb = Object.assign({}, ob);
      if (out.counted && r.kpm > (ob[rec.mode] || 0)) nb[rec.mode] = r.kpm;
      await setDoc(pref, { pid: user.pid, name: user.name, plays: increment(1), accSum: increment(r.acc), best: nb, ts: serverTimestamp() }, { merge: true });
    } catch (e) {
      console.warn('판 수 저장 실패', e);
    }
    titlesCache = null;
    return out;
  }

  async function board(m, period, n = 30, tier = null) {
    await idle();
    const bid = boardId(m, period, tier);
    if (mode === 'local') {
      const d = local.db();
      return Object.values(d.boards[bid] || {}).sort((a, b) => b.kpm - a.kpm).slice(0, n);
    }
    const { db, collection, query, orderBy, limit, getDocs } = fb;
    try {
      const q = query(collection(db, 'boards', bid, 'entries'), orderBy('kpm', 'desc'), limit(n));
      const s = await getDocs(q);
      return s.docs.map((x) => x.data());
    } catch (e) { console.warn(e); return []; }
  }

  async function myBest(m) {
    await idle();
    if (!user) return null;
    if (mode === 'local') {
      const d = local.db();
      const e = (d.boards[`${m}_all`] || {})[user.pid];
      return e ? e.kpm : null;
    }
    try {
      const { db, doc, getDoc } = fb;
      const s = await getDoc(doc(db, 'boards', `${m}_all`, 'entries', user.pid));
      return s.exists() ? s.data().kpm : null;
    } catch (e) { return null; }
  }

  async function plays(week) {
    await idle();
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

  /* 내 지난 n주: 주마다 판 수·평균 정확도·모드별 가장 빠른 타수. 오래된 주부터 이번 주까지 차례로 돌려준다.
     지난 주의 기록은 더 바뀌지 않으니 한 번 읽으면 기억해 둔다 */
  const growCache = {};
  async function growth(n) {
    await idle();
    const me = user;
    if (!me) return [];
    const read = async (k, wk) => {
      if (mode === 'local') return local.db().plays[k] || null;
      const s = await fb.getDoc(fb.doc(fb.db, 'plays', wk, 'students', me.pid));
      return s.exists() ? s.data() : null;
    };
    return Promise.all(Array.from({ length: n }, async (_, i) => {
      const ago = n - 1 - i, wk = weekKey(new Date(Date.now() - ago * 7 * 86400000)), k = `${wk}_${me.pid}`;
      const p = growCache[k] !== undefined ? growCache[k] : await read(k, wk);
      if (ago) growCache[k] = p;
      return { ago, wk, plays: p ? p.plays : 0, acc: p && p.plays ? p.accSum / p.plays : null, best: (p && p.best) || {} };
    }));
  }

  /* 이번 주 칭호 */
  async function titles() {
    const wk = weekKey(), pw = prevWeekKey();
    const out = [];
    for (const m of Object.keys(MODES)) {
      const b = await board(m, wk, 1);
      if (b[0]) out.push({ title: MODES[m].title, name: b[0].name, pid: ownerOf(b[0]), val: `${b[0].kpm}타` });
    }
    const now = await plays(wk), prev = await plays(pw);
    const prevMap = Object.fromEntries(prev.map((p) => [ownerOf(p), p]));
    let grow = null;
    for (const p of now) {
      const q = prevMap[ownerOf(p)];
      if (!q) continue;
      for (const m of Object.keys(p.best || {})) {
        const g = (p.best[m] || 0) - ((q.best || {})[m] || 0);
        if (q.best && q.best[m] && g > 0 && (!grow || g > grow.g)) grow = { g, p, m };
      }
    }
    if (grow) out.push({ title: '성장왕', name: grow.p.name, pid: ownerOf(grow.p), val: `+${grow.g}타 (${MODES[grow.m].name})` });
    const steady = now.slice().sort((a, b) => b.plays - a.plays)[0];
    if (steady && steady.plays >= 3) out.push({ title: '꾸준왕', name: steady.name, pid: ownerOf(steady), val: `${steady.plays}판` });
    const acc = now.filter((p) => p.plays >= 5).map((p) => Object.assign({ avg: p.accSum / p.plays }, p)).sort((a, b) => b.avg - a.avg)[0];
    if (acc) out.push({ title: '정확왕', name: acc.name, pid: ownerOf(acc), val: `평균 ${acc.avg.toFixed(1)}%` });
    return out;
  }
  /* 칭호는 여러 번 읽어야 해서 잠깐 기억해 둔다 */
  let titlesCache = null;
  function titlesCached(maxAge = 30000) {
    if (titlesCache && Date.now() - titlesCache.t < maxAge) return titlesCache.p;
    const p = titles().catch(() => []);
    titlesCache = { t: Date.now(), p };
    return p;
  }

  /* 주간 공동 보스 */
  async function raid() {
    await idle();
    const wk = weekKey();
    const max = (window.CONFIG && CONFIG.RAID_HP) || (mode === 'local' ? 60000 : 400000);
    /* 주소 뒤에 ?boss=serpent처럼 붙이면 그 보스를 미리 볼 수 있다 (피해는 똑같이 이번 주 공동 보스에게 쌓인다) */
    const peek = new URLSearchParams(location.search).get('boss'), boss = WEEK_BOSS.some((b) => b[0] === peek) ? peek : weekBoss(wk)[0];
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
  function addRaid(dmg) {
    /* 한 판 피해는 글 길이로 정해져 RAID_STEP보다 작다. 넘으면 잘라서 한 번에 쓴다 */
    dmg = Math.min(RAID_STEP, Math.round(dmg || 0));
    const me = user;
    if (!me || dmg <= 0) return Promise.resolve();
    return queue(() => raidAs(me, dmg));
  }
  async function raidAs(user, dmg) {
    const wk = weekKey();
    if (mode === 'local') {
      const d = local.db();
      const r = d.raid[wk] || { dmg: 0, top: [] };
      r.dmg += dmg;
      const me = r.top.find((x) => ownerOf(x) === user.pid);
      if (me) me.dmg += dmg; else r.top.push({ pid: user.pid, name: user.name, dmg });
      r.top.sort((a, b) => b.dmg - a.dmg);
      d.raid[wk] = r;
      local.put(d);
      return;
    }
    try {
      /* 반 전체 피해와 내 피해를 한 묶음으로 써서, 규칙이 둘이 같은지 확인할 수 있게 한다 */
      const { db, doc, writeBatch, increment, serverTimestamp } = fb;
      const b = writeBatch(db);
      b.set(doc(db, 'raid', wk), { dmg: increment(dmg) }, { merge: true });
      b.set(doc(db, 'raid', wk, 'students', user.pid), { pid: user.pid, name: user.name, dmg: increment(dmg), ts: serverTimestamp() }, { merge: true });
      await b.commit();
    } catch (e) { console.warn(e); }
  }

  /* ---------- 모으는 칭호 ---------- */
  let achMine = null, achAllCache = null;
  async function achLoad() {
    if (!user) return null;
    if (achMine && achMine.pid === user.pid) return achMine;
    let d = null;
    if (mode === 'local') d = (local.db().achv || {})[user.pid] || null;
    else {
      try { const s = await fb.getDoc(fb.doc(fb.db, 'achv', user.pid)); d = s.exists() ? s.data() : null; } catch (e) { console.warn(e); }
    }
    achMine = Object.assign({ pid: user.pid, name: user.name, ids: [], sel: '', tot: null }, d || {});
    return achMine;
  }
  async function achWrite(me, a) {
    const data = { pid: me.pid, name: me.name, ids: a.ids.slice(0, 80), sel: a.sel || '', tot: a.tot || {}, ts: Date.now() };
    if (mode === 'local') { const d = local.db(); d.achv = d.achv || {}; d.achv[me.pid] = data; local.put(d); return; }
    try { await fb.setDoc(fb.doc(fb.db, 'achv', me.pid), data); } catch (e) { console.warn('칭호 저장 실패', e); }
  }
  /* 한 판이 끝나면 쌓인 기록을 고치고 새로 얻은 칭호를 돌려준다 */
  function award(c) {
    const me = user;
    if (!me || !c || c.keys < 10) return Promise.resolve([]);
    return queue(async () => {
      const a = await achLoad();
      if (!a || a.pid !== me.pid) return [];
      a.tot = titleTally(a.tot, c);
      const got = [];
      got.quest = questTally(a.tot, c);
      for (const T of TITLES) {
        if (a.ids.includes(T.id)) continue;
        let ok = false;
        try { ok = T.ok(c, a.tot); } catch (e) { ok = false; }
        if (ok) { a.ids.push(T.id); got.push(T); }
      }
      if (!a.sel && got.length) a.sel = got[got.length - 1].id;
      await achWrite(me, a);
      achAllCache = null;
      return got;
    });
  }
  function equip(id) {
    const me = user;
    if (!me) return Promise.resolve();
    return queue(async () => {
      const a = await achLoad();
      if (!a || (id && !a.ids.includes(id))) return;
      a.sel = id || '';
      await achWrite(me, a);
      achAllCache = null;
    });
  }
  /* 반 전체가 단 칭호 (순위표 이름 옆에) */
  async function achAll() {
    if (achAllCache && Date.now() - achAllCache.t < 30000) return achAllCache.v;
    let v = {};
    if (mode === 'local') v = Object.assign({}, local.db().achv || {});
    else {
      try { const s = await fb.getDocs(fb.collection(fb.db, 'achv')); s.docs.forEach((x) => { v[x.id] = x.data(); }); } catch (e) { console.warn(e); }
    }
    achAllCache = { t: Date.now(), v };
    return v;
  }

  return {
    init, login, logout, forget, idle, save, board, myBest, growth, titles, titlesCached, raid, addRaid, ownerOf,
    achLoad, award, equip, achAll,
    get mode() { return mode; }, get user() { return user; },
  };
})();

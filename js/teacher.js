/* 선생님 화면: 학생 코드 발급·인쇄, 명단, 기록 지우기, 공동 보스 */
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
const cfg = window.CONFIG || {};
const MODE_NAMES = { runner: '낱말 러너', sing: '노래 무대', raid: '보스 레이드', fight: '타자 격투' };
let fb = null, db = null, roster = [], byPid = {};

const show = (id, b = true) => { document.getElementById(id).hidden = !b; };
const el = (id) => document.getElementById(id);
const failRow = (cols, text) => `<tr><td colspan="${cols}" class="msg">${text}</td></tr>`;

/* 공개 번호: 순위표에 코드 대신 남는, 짐작할 수 없는 번호 */
function newPid() {
  const a = crypto.getRandomValues(new Uint8Array(9));
  return 'p' + Array.from(a, (x) => x.toString(36).padStart(2, '0')).join('').slice(0, 14);
}
function newCode(used) {
  let code;
  do { code = String(crypto.getRandomValues(new Uint16Array(1))[0] % 10000).padStart(4, '0'); } while (used.has(code) || /^(\d)\1{3}$/.test(code));
  used.add(code);
  return code;
}
const codeOf = (r) => { const s = byPid[r.pid || r.id]; return s ? s.code : '(명단에 없음)'; };

async function boot() {
  if (!cfg.firebase || !cfg.firebase.apiKey) { show('setup-card'); return; }
  const [app, auth, fs] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js')]);
  const a = app.initializeApp(cfg.firebase);
  fb = Object.assign({}, auth, fs);
  db = fs.getFirestore(a);
  const au = auth.getAuth(a);
  if (cfg.firebase.emulator) {
    fs.connectFirestoreEmulator(db, '127.0.0.1', 8080);
    auth.connectAuthEmulator(au, 'http://127.0.0.1:9099', { disableWarnings: true });
  }
  auth.onAuthStateChanged(au, (u) => {
    if (u && !u.isAnonymous && (!cfg.TEACHER_EMAIL || u.email === cfg.TEACHER_EMAIL)) {
      el('who').textContent = u.email + ' ';
      const out = document.createElement('a'); out.href = '#'; out.textContent = '로그아웃';
      out.onclick = (e) => { e.preventDefault(); auth.signOut(au); };
      el('who').appendChild(out);
      show('login-card', false); show('panel');
      loadAll();
    } else {
      /* 같은 컴퓨터에서 게임을 했다면 학생용 익명 계정이 남아 있다. 그때는 안내 없이 로그인 창만 보인다 */
      if (u && !u.isAnonymous) { el('login-msg').textContent = '선생님 계정이 아니에요. config.js의 TEACHER_EMAIL을 확인하세요.'; auth.signOut(au); }
      el('who').textContent = '';
      show('panel', false); show('login-card');
    }
  });
  el('g-login').addEventListener('click', async () => {
    el('login-msg').textContent = '로그인 중…';
    try {
      await auth.setPersistence(au, auth.browserSessionPersistence);
      const pv = new auth.GoogleAuthProvider();
      pv.setCustomParameters({ prompt: 'select_account' });
      await auth.signInWithPopup(au, pv);
      el('login-msg').textContent = '';
    } catch (err) { console.warn(err); el('login-msg').textContent = '로그인하지 못했어요. 팝업이 막혔으면 허용한 뒤 다시 눌러 주세요.'; }
  });
  el('login').addEventListener('submit', async (e) => {
    e.preventDefault();
    el('login-msg').textContent = '로그인 중…';
    try {
      /* 선생님 로그인은 이 탭을 닫으면 풀린다. 같은 컴퓨터를 학생이 쓸 때 선생님 권한이 남지 않게 */
      await auth.setPersistence(au, auth.browserSessionPersistence);
      await auth.signInWithEmailAndPassword(au, el('email').value.trim(), el('pw').value);
      el('login-msg').textContent = '';
    }
    catch (err) { el('login-msg').textContent = '로그인하지 못했어요: 이메일과 비밀번호를 확인하세요.'; }
  });
}

async function loadAll() { await loadRoster(); loadGrowth(); loadRecords(); loadRaid(); }

/* ---------- 명단 ---------- */
async function loadRoster() {
  const { collection, getDocs, doc, setDoc } = fb;
  try {
    const s = await getDocs(collection(db, 'students'));
    roster = s.docs.map((d) => Object.assign({ code: d.id }, d.data())).sort((a, b) => (a.no || 0) - (b.no || 0) || a.name.localeCompare(b.name, 'ko'));
    /* 공개 번호가 없는 학생(옛 버전에서 만든 코드)은 지금 만들어 준다 */
    for (const r of roster) {
      if (!r.pid) { r.pid = newPid(); await setDoc(doc(db, 'students', r.code), { pid: r.pid }, { merge: true }); }
    }
    byPid = Object.fromEntries(roster.map((r) => [r.pid, r]));
  } catch (err) {
    console.warn(err);
    el('count').textContent = '';
    el('roster').innerHTML = failRow(5, '명단을 불러오지 못했어요. 인터넷 연결과, Firestore 규칙에 적은 선생님 이메일을 확인하세요.');
    return;
  }
  let plays = {};
  try {
    const playsSnap = await getDocs(collection(db, 'plays', weekKey(), 'students'));
    plays = Object.fromEntries(playsSnap.docs.map((d) => [d.id, d.data().plays || 0]));
  } catch (err) { console.warn(err); }
  el('count').textContent = `${roster.length}명`;
  el('roster').innerHTML = roster.map((r, i) => `<tr><td>${r.no || i + 1}</td><td>${esc(r.name)}</td><td class="code"><span>${r.code}</span></td><td>${plays[r.pid] || 0}판</td>
    <td class="acts">${plays[r.pid] ? `<button class="sm" data-resetplays="${r.code}">판 수 비우기</button> ` : ''}<button class="sm" data-nick="${r.code}">별명 바꾸기</button> <button class="sm" data-recode="${r.code}">코드 바꾸기</button> <button class="del" data-del="${r.code}">지우기</button></td></tr>`).join('')
    || '<tr><td colspan="5">아직 학생이 없어요. 위에서 코드를 만들어 주세요.</td></tr>';
  el('cards').innerHTML = roster.map((r, i) => `<div class="slip"><div class="t">타다닥! 키보드 파이터즈 · ${esc(cfg.CLASS_NAME || '우리 반')}</div>
    <div class="n">${r.no || i + 1}번 ${esc(r.name)}</div><div class="c">${[...r.code].map((x) => `<b>${x}</b>`).join('')}</div><div class="h">게임 첫 화면에 이 네 자리 코드를 넣으세요</div></div>`).join('');
  drawGrowth();
}
el('roster').addEventListener('click', async (e) => {
  /* 이번 주 판 수·평균 정확도·칭호용 최고 기록만 비운다 (순위표 기록은 '기록 지우기'에서) */
  const rp = e.target.closest('[data-resetplays]');
  if (rp) {
    const r = roster.find((x) => x.code === rp.dataset.resetplays);
    if (!r || !confirm(`${r.name} 학생의 이번 주 판 수와 평균 정확도를 비울까요?\n꾸준왕·정확왕·성장왕 계산에서 이번 주 기록이 빠지고, 순위표 기록은 그대로 남습니다.`)) return;
    try { await fb.deleteDoc(fb.doc(db, 'plays', weekKey(), 'students', r.pid)); }
    catch (err) { console.warn(err); alert('비우지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.'); }
    loadRoster();
    loadGrowth();
    return;
  }
  const rc = e.target.closest('[data-recode]');
  if (rc) {
    const r = roster.find((x) => x.code === rc.dataset.recode);
    if (!r || !confirm(`${r.name} 학생의 코드(${r.code})를 새 코드로 바꿀까요?\n옛 코드로는 더 이상 들어올 수 없고, 기록은 그대로 이어집니다. 코드가 친구에게 알려졌을 때 쓰세요.`)) return;
    try {
      const used = new Set(roster.map((x) => x.code));
      used.add('0000');
      const nc = newCode(used);
      const { code, ...rest } = r;
      const bt = fb.writeBatch(db);
      bt.set(fb.doc(db, 'students', nc), Object.assign(rest, { createdAt: Date.now() }));
      bt.delete(fb.doc(db, 'students', code));
      await bt.commit();
      alert(`${r.name} 학생의 새 코드: ${nc}\n코드 쪽지를 다시 인쇄해서 나눠 주세요.`);
    } catch (err) { console.warn(err); alert('코드를 바꾸지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.'); }
    loadRoster();
    return;
  }
  const b = e.target.closest('[data-del]');
  if (!b) return;
  const r = roster.find((x) => x.code === b.dataset.del);
  if (!r || !confirm(`${r.name} (${r.code}) 학생을 명단에서 지울까요?\n이 코드로는 더 이상 들어올 수 없고, 순위·판 수·칭호 기록도 모두 지웁니다. 되돌릴 수 없습니다.`)) return;
  try {
    const recs = await recordDocs(r.pid);
    await eachBatch(recs, (bt, d) => bt.delete(d.ref));
    await fb.deleteDoc(fb.doc(db, 'students', r.code));
  }
  catch (err) { console.warn(err); alert('지우지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.'); }
  await loadRoster(); loadGrowth(); loadRecords(); loadRaid();
});

/* ---------- 별명 바꾸기와 기록 지우기 ---------- */
/* 한 학생(pid)의 기록, pid가 없으면 반 전체의 기록. 명단 문서는 넣지 않는다 */
async function recordDocs(pid) {
  const { collectionGroup, collection, getDocs } = fb;
  const [a, b, c] = await Promise.all([getDocs(collectionGroup(db, 'entries')), getDocs(collectionGroup(db, 'students')), getDocs(collection(db, 'achv'))]);
  return [...a.docs, ...b.docs.filter((d) => d.ref.parent.parent), ...c.docs].filter((d) => !pid || d.id === pid);
}
async function eachBatch(docs, fn) {
  for (let i = 0; i < docs.length; i += 400) {
    const bt = fb.writeBatch(db);
    docs.slice(i, i + 400).forEach((d) => fn(bt, d));
    await bt.commit();
  }
}
/* 명단과 지난 기록에 적힌 별명을 함께 바꾼다. names: { pid: 새 별명 } */
async function renameAll(names) {
  const recs = (await recordDocs()).filter((d) => names[d.id]);
  await eachBatch(recs, (bt, d) => bt.update(d.ref, { name: names[d.id] }));
  await eachBatch(roster.filter((r) => names[r.pid]), (bt, r) => bt.update(fb.doc(db, 'students', r.code), { name: names[r.pid] }));
}
async function manage(msg, work) {
  el('m-msg').className = 'msg'; el('m-msg').textContent = '바꾸는 중…';
  try { await work(); el('m-msg').className = 'msg ok'; el('m-msg').textContent = msg; }
  catch (err) { console.warn(err); el('m-msg').textContent = '끝까지 하지 못했어요. Firestore 규칙이 새것인지와 인터넷 연결을 확인하고 다시 눌러 주세요.'; }
  await loadRoster(); loadGrowth(); loadRecords(); loadRaid();
}
el('roster').addEventListener('click', (e) => {
  const b = e.target.closest('[data-nick]');
  const r = b && roster.find((x) => x.code === b.dataset.nick);
  if (!r) return;
  const n = (prompt('순위표에 보일 별명을 적어 주세요. 진짜 이름은 쓰지 않습니다.', r.name) || '').trim().slice(0, 20);
  if (n && n !== r.name) manage('별명을 바꿨어요.', () => renameAll({ [r.pid]: n }));
});
el('m-number').addEventListener('click', () => {
  if (!roster.length || !confirm(`명단과 지난 기록에 적힌 ${roster.length}명의 이름을 모두 '1번 선수', '2번 선수'처럼 번호로 바꿀까요?\n원래 이름은 이 화면에서 사라지니, 번호와 이름을 적은 종이를 먼저 만들어 두세요. 학생 코드는 그대로입니다.`)) return;
  manage('모두 번호로 바꿨어요.', () => renameAll(Object.fromEntries(roster.map((r, i) => [r.pid, `${r.no || i + 1}번 선수`]))));
});
el('m-wipe').addEventListener('click', () => {
  if (prompt('순위, 판 수, 칭호, 공동 보스 기록을 모두 지웁니다. 되돌릴 수 없습니다.\n계속하려면 지우기 라고 적어 주세요.') !== '지우기') return;
  manage('기록을 모두 지웠어요. 명단과 코드는 남아 있어요.', async () => {
    await eachBatch(await recordDocs(), (bt, d) => bt.delete(d.ref));
    await eachBatch((await fb.getDocs(fb.collection(db, 'raid'))).docs, (bt, d) => bt.delete(d.ref));
  });
});

el('add').addEventListener('click', async () => {
  const names = el('names').value.split('\n').map((x) => x.trim()).filter(Boolean);
  if (!names.length) { el('add-msg').textContent = '별명을 적어 주세요.'; return; }
  el('add').disabled = true;
  el('add-msg').textContent = '만드는 중…';
  const used = new Set(roster.map((r) => r.code));
  used.add('0000');
  let no = roster.reduce((m, r) => Math.max(m, r.no || 0), 0);
  let made = 0;
  try {
    /* 한 줄에 '별명', '별명 코드', '번호 별명 코드' 어느 꼴로 적어도 된다. 코드를 적으면 그 코드로 만든다 */
    for (const line of names) {
      const m = line.match(/^(?:(\d{1,2})[.)\s]+)?(.+?)(?:\s+(\d{4}))?$/);
      const name = (m ? m[2] : line).trim();
      let code = m && m[3];
      if (code && (used.has(code) || /^(\d)\1{3}$/.test(code))) throw new Error(`${name}: 코드 ${code}는 이미 쓰고 있거나 쓸 수 없어요`);
      if (code) used.add(code); else code = newCode(used);
      no = m && m[1] ? parseInt(m[1], 10) : no + 1;
      await fb.setDoc(fb.doc(db, 'students', code), { name: name.slice(0, 20), no, pid: newPid(), createdAt: Date.now() });
      made++;
    }
    el('names').value = '';
    el('add-msg').innerHTML = `<span class="ok">${made}명의 코드를 만들었어요.</span>`;
  } catch (err) {
    console.warn(err);
    el('add-msg').textContent = `${made ? made + '명까지 만들고 ' : ''}저장하지 못했어요. ${/코드/.test(err.message) ? err.message : 'Firestore 규칙의 선생님 이메일과 인터넷 연결을 확인하세요.'}`;
  }
  await loadRoster();
  el('add').disabled = false;
});
el('print').addEventListener('click', () => window.print());

/* ---------- 기록 ---------- */
let lastRows = [];
function periodKey(p) { return p === 'week' ? weekKey() : p === 'month' ? monthKey() : 'all'; }
async function loadRecords() {
  const { collection, getDocs, query, orderBy } = fb;
  const m = el('r-mode').value, p = periodKey(el('r-period').value);
  try {
    const s = await getDocs(query(collection(db, 'boards', `${m}_${p}`, 'entries'), orderBy('kpm', 'desc')));
    lastRows = s.docs.map((d) => Object.assign({ id: d.id }, d.data()));
  } catch (err) {
    console.warn(err);
    lastRows = [];
    el('records').innerHTML = failRow(7, '기록을 불러오지 못했어요. 인터넷 연결을 확인하고 [불러오기]를 다시 눌러 주세요.');
    return;
  }
  el('records').innerHTML = lastRows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.name)}</td><td>${codeOf(r)}</td><td><b>${r.kpm}</b>타</td><td>${r.acc}%</td>
    <td>${new Date(r.ts).toLocaleDateString('ko-KR')}</td><td><button class="del" data-rec="${esc(r.id)}">지우기</button></td></tr>`).join('')
    || '<tr><td colspan="7">기록이 없어요.</td></tr>';
}
el('r-load').addEventListener('click', loadRecords);
el('r-mode').addEventListener('change', loadRecords);
el('r-period').addEventListener('change', loadRecords);
el('records').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-rec]');
  if (!b) return;
  const m = el('r-mode').value, p = periodKey(el('r-period').value);
  const r = lastRows.find((x) => x.id === b.dataset.rec);
  if (!r) return;
  const all = el('r-all').checked;
  const what = all
    ? `${MODE_NAMES[m]} 이번 주·이번 달·전체 기록과 이번 주 칭호 계산에 쓰는 최고 기록`
    : `${MODE_NAMES[m]} ${el('r-period').selectedOptions[0].text} 기록(${r.kpm}타)`;
  if (!confirm(`${r.name}의 ${what}을 지울까요?`)) return;
  const { doc, deleteDoc, updateDoc, deleteField } = fb;
  try {
    const keys = all ? [weekKey(), monthKey(), 'all'] : [p];
    for (const k of keys) {
      await deleteDoc(doc(db, 'boards', `${m}_${k}`, 'entries', r.id));
      /* 난이도별 순위표에서도 지운다 (없으면 그냥 넘어간다) */
      for (let t = 0; t < 5; t++) { try { await deleteDoc(doc(db, 'boards', `${m}-${t}_${k}`, 'entries', r.id)); } catch (err) { /* 없음 */ } }
    }
    if (all) {
      /* 이번 주에 한 판도 하지 않았으면 문서가 없어서 실패하는데, 그때는 지울 것도 없다 */
      try { await updateDoc(doc(db, 'plays', weekKey(), 'students', r.id), { [`best.${m}`]: deleteField() }); } catch (err) { /* 없음 */ }
    }
  } catch (err) { console.warn(err); alert('기록을 지우지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.'); }
  loadRecords();
});
function saveCsv(rows, name) {
  const csv = '\uFEFF' + rows.map((x) => x.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = name;
  a.click();
}
el('r-csv').addEventListener('click', () => {
  const head = ['순위', '별명', '코드', '타수', '정확도', '날짜'];
  const rows = lastRows.map((r, i) => [i + 1, r.name, codeOf(r), r.kpm, r.acc, new Date(r.ts).toLocaleDateString('ko-KR')]);
  saveCsv([head, ...rows], `타다닥_${MODE_NAMES[el('r-mode').value]}_${el('r-period').selectedOptions[0].text}.csv`);
});

/* ---------- 우리 반 성장: 지난 8주 동안 주마다 가장 빠른 타수 ---------- */
const WEEKS = 8;
let weekPlays = null; /* 오래된 주부터 [{ 공개 번호: 그 주 기록 }] */
async function loadGrowth() {
  const { collection, getDocs } = fb;
  try {
    weekPlays = await Promise.all(Array.from({ length: WEEKS }, async (_, i) => {
      const s = await getDocs(collection(db, 'plays', weekKey(new Date(Date.now() - (WEEKS - 1 - i) * 7 * 86400000)), 'students'));
      return Object.fromEntries(s.docs.map((d) => [d.id, d.data()]));
    }));
  } catch (err) {
    console.warn(err);
    weekPlays = null;
    el('g-sum').textContent = '기록을 불러오지 못했어요. 인터넷 연결을 확인하고 새로 고침해 주세요.';
    return;
  }
  drawGrowth();
}
function growthRows() {
  const m = el('g-mode').value, sort = el('g-sort').value;
  const rows = roster.map((r, i) => {
    const docs = weekPlays.map((w) => w[r.pid]);
    const v = docs.map((d) => { const b = (d && d.best) || {}; return (m === 'max' ? Math.max(0, ...Object.values(b)) : b[m]) || 0; });
    const has = v.filter(Boolean);
    return { no: r.no || i + 1, name: r.name, v, up: has.length > 1 ? has[has.length - 1] - has[0] : null, plays: docs.reduce((a, d) => a + ((d && d.plays) || 0), 0) };
  });
  const last = WEEKS - 1;
  if (sort === 'up') rows.sort((a, b) => (b.up == null ? -1e9 : b.up) - (a.up == null ? -1e9 : a.up) || a.no - b.no);
  if (sort === 'idle') rows.sort((a, b) => !!a.v[last] - !!b.v[last] || a.no - b.no);
  return rows;
}
const weekHead = () => Array.from({ length: WEEKS }, (_, i) => (i === WEEKS - 1 ? '이번 주' : `${weekSpan(WEEKS - 1 - i)[0]}~`));
const signed = (n) => (n == null ? '' : n > 0 ? `+${n}` : String(n));
function drawGrowth() {
  if (!weekPlays) return;
  const rows = growthRows(), last = WEEKS - 1, max = Math.max(1, ...rows.flatMap((r) => r.v));
  const now = rows.filter((r) => r.v[last]), both = now.filter((r) => r.v[last - 1]);
  const avg = both.length ? Math.round(both.reduce((a, r) => a + r.v[last] - r.v[last - 1], 0) / both.length) : 0;
  el('g-sum').textContent = `이번 주에 기록을 남긴 학생은 ${rows.length}명 가운데 ${now.length}명입니다.`
    + (!both.length ? '' : ` 지난주에도 기록이 있는 ${both.length}명은 ${avg ? `평균 ${Math.abs(avg)}타 ${avg > 0 ? '빨라졌습니다' : '느려졌습니다'}` : '평균이 지난주와 같습니다'}.`);
  el('g-head').innerHTML = `<tr><th>번호</th><th>이름</th>${weekHead().map((x) => `<th>${x}</th>`).join('')}<th>늘어난 타수</th><th>8주 판 수</th></tr>`;
  el('growth').innerHTML = rows.map((r) => `<tr><td>${r.no}</td><td>${esc(r.name)}</td>${r.v.map((x) => (x ? `<td class="v" style="--a:${(0.06 + 0.44 * x / max).toFixed(2)}">${x}</td>` : '<td></td>')).join('')}
    <td class="${r.up > 0 ? 'up' : ''}">${signed(r.up)}</td><td>${r.plays}판</td></tr>`).join('') || failRow(WEEKS + 4, '아직 학생이 없어요. 위에서 코드를 만들어 주세요.');
}
el('g-mode').addEventListener('change', drawGrowth);
el('g-sort').addEventListener('change', drawGrowth);
el('g-csv').addEventListener('click', () => {
  if (!weekPlays) return;
  saveCsv([['번호', '이름', ...weekHead(), '늘어난 타수', '8주 판 수'], ...growthRows().map((r) => [r.no, r.name, ...r.v.map((x) => x || ''), signed(r.up), r.plays])],
    `타다닥_우리반성장_${el('g-mode').selectedOptions[0].text}.csv`);
});

/* ---------- 공동 보스 ---------- */
async function loadRaid() {
  const { doc, getDoc, collection, getDocs, query, orderBy, limit } = fb;
  const wk = weekKey();
  const max = cfg.RAID_HP || 400000;
  const boss = weekBoss(wk)[1];
  try {
    const s = await getDoc(doc(db, 'raid', wk));
    const dmg = s.exists() ? s.data().dmg || 0 : 0;
    el('raid-info').textContent = `${boss} · 우리 반 피해 ${fmt(dmg)} / ${fmt(max)} (${Math.min(100, Math.round((dmg / max) * 100))}%)`;
    el('raid-bar').style.width = Math.min(100, (dmg / max) * 100) + '%';
    const t = await getDocs(query(collection(db, 'raid', wk, 'students'), orderBy('dmg', 'desc'), limit(10)));
    el('raid-top').innerHTML = t.docs.map((d, i) => `<tr><td>${i + 1}</td><td>${esc(d.data().name)}</td><td>${fmt(d.data().dmg)}</td></tr>`).join('')
      || '<tr><td colspan="3">아직 아무도 싸우지 않았어요.</td></tr>';
  } catch (err) {
    console.warn(err);
    el('raid-info').textContent = `${boss} · 공동 보스 기록을 불러오지 못했어요. 인터넷 연결을 확인하세요.`;
  }
}
el('raid-reset').addEventListener('click', async () => {
  if (!confirm('이번 주 공동 보스의 피해 기록을 모두 지우고 처음부터 다시 시작할까요?')) return;
  const { doc, deleteDoc, collection, getDocs } = fb;
  const wk = weekKey();
  try {
    const t = await getDocs(collection(db, 'raid', wk, 'students'));
    for (const d of t.docs) await deleteDoc(d.ref);
    await deleteDoc(doc(db, 'raid', wk));
  } catch (err) { console.warn(err); alert('다시 시작하지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.'); }
  loadRaid();
});

boot().catch((e) => { console.error(e); el('login-msg').textContent = 'Firebase를 불러오지 못했어요. 인터넷 연결과 config.js를 확인하세요.'; show('login-card'); });

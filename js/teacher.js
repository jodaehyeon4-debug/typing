/* 선생님 화면: 학생 코드 발급·인쇄, 명단, 기록 지우기, 공동 보스 */
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
const cfg = window.CONFIG || {};
const MODE_NAMES = { runner: '낱말 러너', sing: '노래 무대', raid: '보스 레이드', fight: '타자 격투' };
let fb = null, db = null, roster = [];

const show = (id, b = true) => { document.getElementById(id).hidden = !b; };
const el = (id) => document.getElementById(id);

async function boot() {
  if (!cfg.firebase || !cfg.firebase.apiKey) { show('setup-card'); return; }
  const [app, auth, fs] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js')]);
  const a = app.initializeApp(cfg.firebase);
  fb = Object.assign({}, auth, fs);
  db = fs.getFirestore(a);
  const au = auth.getAuth(a);
  auth.onAuthStateChanged(au, (u) => {
    if (u && (!cfg.TEACHER_EMAIL || u.email === cfg.TEACHER_EMAIL)) {
      el('who').textContent = u.email + ' ';
      const out = document.createElement('a'); out.href = '#'; out.textContent = '로그아웃';
      out.onclick = (e) => { e.preventDefault(); auth.signOut(au); };
      el('who').appendChild(out);
      show('login-card', false); show('panel');
      loadAll();
    } else {
      if (u) { el('login-msg').textContent = '선생님 계정이 아니에요. config.js의 TEACHER_EMAIL을 확인하세요.'; auth.signOut(au); }
      el('who').textContent = '';
      show('panel', false); show('login-card');
    }
  });
  el('login').addEventListener('submit', async (e) => {
    e.preventDefault();
    el('login-msg').textContent = '로그인 중…';
    try { await auth.signInWithEmailAndPassword(au, el('email').value.trim(), el('pw').value); el('login-msg').textContent = ''; }
    catch (err) { el('login-msg').textContent = '로그인하지 못했어요: 이메일과 비밀번호를 확인하세요.'; }
  });
}

async function loadAll() { await loadRoster(); loadRecords(); loadRaid(); }

/* ---------- 명단 ---------- */
async function loadRoster() {
  const { collection, getDocs, doc, getDoc } = fb;
  const s = await getDocs(collection(db, 'students'));
  roster = s.docs.map((d) => Object.assign({ code: d.id }, d.data())).sort((a, b) => (a.no || 0) - (b.no || 0) || a.name.localeCompare(b.name, 'ko'));
  const wk = weekKey();
  const playsSnap = await getDocs(collection(db, 'plays', wk, 'students'));
  const plays = Object.fromEntries(playsSnap.docs.map((d) => [d.id, d.data().plays || 0]));
  el('count').textContent = `${roster.length}명`;
  el('roster').innerHTML = roster.map((r, i) => `<tr><td>${r.no || i + 1}</td><td>${esc(r.name)}</td><td class="code">${r.code}</td><td>${plays[r.code] || 0}판</td>
    <td><button class="del" data-del="${r.code}">지우기</button></td></tr>`).join('') || '<tr><td colspan="5">아직 학생이 없어요. 위에서 코드를 만들어 주세요.</td></tr>';
  el('cards').innerHTML = roster.map((r, i) => `<div class="slip"><div class="t">타다닥! 키보드 파이터즈 · ${esc(cfg.CLASS_NAME || '우리 반')}</div>
    <div class="n">${r.no || i + 1}번 ${esc(r.name)}</div><b>${r.code}</b><div class="h">게임 첫 화면에 이 네 자리 코드를 넣으세요</div></div>`).join('');
}
el('roster').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-del]');
  if (!b) return;
  const r = roster.find((x) => x.code === b.dataset.del);
  if (!confirm(`${r.name} (${r.code}) 학생을 명단에서 지울까요? 이 코드로는 더 이상 들어올 수 없습니다. 지난 기록은 남습니다.`)) return;
  await fb.deleteDoc(fb.doc(db, 'students', r.code));
  loadRoster();
});

el('add').addEventListener('click', async () => {
  const names = el('names').value.split('\n').map((x) => x.trim()).filter(Boolean);
  if (!names.length) { el('add-msg').textContent = '이름을 적어 주세요.'; return; }
  el('add').disabled = true;
  el('add-msg').textContent = '만드는 중…';
  const used = new Set(roster.map((r) => r.code));
  used.add('0000');
  let no = roster.reduce((m, r) => Math.max(m, r.no || 0), 0);
  try {
    for (const name of names) {
      let code;
      do { code = String(Math.floor(Math.random() * 10000)).padStart(4, '0'); } while (used.has(code) || /^(\d)\1{3}$/.test(code));
      used.add(code);
      no++;
      await fb.setDoc(fb.doc(db, 'students', code), { name: name.slice(0, 20), no, createdAt: Date.now() });
    }
    el('names').value = '';
    el('add-msg').innerHTML = `<span class="ok">${names.length}명의 코드를 만들었어요.</span>`;
    await loadRoster();
  } catch (err) {
    el('add-msg').textContent = '저장하지 못했어요. Firestore 규칙의 선생님 이메일을 확인하세요.';
  }
  el('add').disabled = false;
});
el('print').addEventListener('click', () => window.print());

/* ---------- 기록 ---------- */
let lastRows = [];
function periodKey(p) { return p === 'week' ? weekKey() : p === 'month' ? monthKey() : 'all'; }
async function loadRecords() {
  const { collection, getDocs, query, orderBy } = fb;
  const m = el('r-mode').value, p = periodKey(el('r-period').value);
  const s = await getDocs(query(collection(db, 'boards', `${m}_${p}`, 'entries'), orderBy('kpm', 'desc')));
  lastRows = s.docs.map((d) => d.data());
  el('records').innerHTML = lastRows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.name)}</td><td>${r.code}</td><td><b>${r.kpm}</b>타</td><td>${r.acc}%</td>
    <td>${new Date(r.ts).toLocaleDateString('ko-KR')}</td><td><button class="del" data-rec="${r.code}">지우기</button></td></tr>`).join('') || '<tr><td colspan="7">기록이 없어요.</td></tr>';
}
el('r-load').addEventListener('click', loadRecords);
el('r-mode').addEventListener('change', loadRecords);
el('r-period').addEventListener('change', loadRecords);
el('records').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-rec]');
  if (!b) return;
  const m = el('r-mode').value, pk = el('r-period').value, p = periodKey(pk);
  const r = lastRows.find((x) => x.code === b.dataset.rec);
  if (!confirm(`${r.name}의 ${MODE_NAMES[m]} ${el('r-period').selectedOptions[0].text} 기록(${r.kpm}타)을 지울까요?`)) return;
  await fb.deleteDoc(fb.doc(db, 'boards', `${m}_${p}`, 'entries', r.code));
  loadRecords();
});
el('r-csv').addEventListener('click', () => {
  const m = el('r-mode').value;
  const head = ['순위', '이름', '코드', '타수', '정확도', '날짜'];
  const rows = lastRows.map((r, i) => [i + 1, r.name, r.code, r.kpm, r.acc, new Date(r.ts).toLocaleDateString('ko-KR')]);
  const csv = '﻿' + [head, ...rows].map((x) => x.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = `타다닥_${MODE_NAMES[m]}_${el('r-period').selectedOptions[0].text}.csv`;
  a.click();
});

/* ---------- 공동 보스 ---------- */
async function loadRaid() {
  const { doc, getDoc, collection, getDocs, query, orderBy, limit } = fb;
  const wk = weekKey();
  const max = cfg.RAID_HP || 400000;
  const s = await getDoc(doc(db, 'raid', wk));
  const dmg = s.exists() ? s.data().dmg || 0 : 0;
  const boss = parseInt(wk.slice(-2), 10) % 2 ? '먹물 이무기 먹구름' : '석판 골렘 오타르';
  el('raid-info').textContent = `${boss} · 우리 반 피해 ${fmt(dmg)} / ${fmt(max)} (${Math.min(100, Math.round((dmg / max) * 100))}%)`;
  el('raid-bar').style.width = Math.min(100, (dmg / max) * 100) + '%';
  const t = await getDocs(query(collection(db, 'raid', wk, 'students'), orderBy('dmg', 'desc'), limit(10)));
  el('raid-top').innerHTML = t.docs.map((d, i) => `<tr><td>${i + 1}</td><td>${esc(d.data().name)}</td><td>${fmt(d.data().dmg)}</td></tr>`).join('') || '<tr><td colspan="3">아직 아무도 싸우지 않았어요.</td></tr>';
}
el('raid-reset').addEventListener('click', async () => {
  if (!confirm('이번 주 공동 보스의 피해 기록을 모두 지우고 처음부터 다시 시작할까요?')) return;
  const { doc, deleteDoc, collection, getDocs } = fb;
  const wk = weekKey();
  const t = await getDocs(collection(db, 'raid', wk, 'students'));
  for (const d of t.docs) await deleteDoc(d.ref);
  await deleteDoc(doc(db, 'raid', wk));
  loadRaid();
});

boot().catch((e) => { console.error(e); el('login-msg').textContent = 'Firebase를 불러오지 못했어요. 인터넷 연결과 config.js를 확인하세요.'; show('login-card'); });

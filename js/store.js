// 저장 계층 — Firebase(설정값이 있으면) 또는 이 기기 localStorage(연습 모드)
import { firebaseConfig, TEACHER_EMAIL } from './firebase-config.js?v=12';
import { seasonKeys } from './hangul.js?v=12';

const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
const LS_KEY = 'tadadak_v1';
export const MAX_CPM = 1000;       // 이보다 빠르면 기록하지 않음(붙여넣기·오류 방지)
export const MIN_ACC = 80;         // 정확도 80% 미만은 순위 기록 안 함
export const RAID_HP = 30000;      // 반 전체 주간 보스 체력(타수)

let mode = 'local', db = null, auth = null, F = null, A = null;

export function storeMode() { return mode; }

export async function initStore() {
  if (!firebaseConfig.apiKey) { mode = 'local'; return mode; }
  try {
    const app = await import(FB + 'firebase-app.js');
    F = await import(FB + 'firebase-firestore.js');
    const a = app.initializeApp(firebaseConfig);
    db = F.getFirestore(a);
    mode = 'firebase';
  } catch (e) {
    console.warn('Firebase 연결 실패, 연습 모드로 전환', e);
    mode = 'local';
  }
  return mode;
}

// ───────── localStorage 연습 모드 ─────────
function lsLoad() {
  try {
    const d = JSON.parse(localStorage.getItem(LS_KEY));
    if (d && d.students) return d;
  } catch (e) { /* 손상되면 새로 */ }
  return { students: { '0000': { name: '연습생', no: 0 } }, bests: {}, plays: {}, raid: {} };
}
function lsSave(d) { try { localStorage.setItem(LS_KEY, JSON.stringify(d)); } catch (e) { /* 저장 공간 부족 */ } }

// ───────── 학생 ─────────
export async function login(code) {
  if (!/^\d{4}$/.test(code)) return null;
  if (mode === 'local') {
    const s = lsLoad().students[code];
    return s ? { code, ...s } : null;
  }
  const snap = await F.getDoc(F.doc(db, 'codes', code));
  if (!snap.exists()) return null;
  const d = snap.data();
  if (!d.sid) throw new Error('NO_SID');   // 선생님 페이지에서 학생을 다시 등록해야 함
  // 순위표에는 로그인 코드 대신 공개 번호(sid)만 남긴다 — 친구 코드가 새어 나가지 않게
  return { code: d.sid || code, name: d.name, no: d.no };
}

export function rememberStudent(s) { sessionStorage.setItem('tdd_student', JSON.stringify(s)); }
export function currentStudent() {
  try { return JSON.parse(sessionStorage.getItem('tdd_student')); } catch (e) { return null; }
}
export function forgetStudent() { sessionStorage.removeItem('tdd_student'); }

/**
 * 한 판 결과 기록. 반환: { recorded, newBest:{week,month,all}, prev:{week,month,all} }
 */
export async function submitResult(student, gameMode, r) {
  const keys = seasonKeys();
  const out = { recorded: false, newBest: {}, prev: {} };
  const valid = r.cpm > 0 && r.cpm <= MAX_CPM && r.acc >= MIN_ACC;
  const periods = ['week', 'month', 'all'];

  if (mode === 'local') {
    const d = lsLoad();
    for (const p of periods) {
      const id = `${keys[p]}_${gameMode}_${student.code}`;
      const old = d.bests[id];
      out.prev[p] = old ? old.cpm : 0;
      if (valid && (!old || r.cpm > old.cpm)) {
        d.bests[id] = { code: student.code, name: student.name, mode: gameMode, period: keys[p], cpm: r.cpm, acc: r.acc, ts: Date.now() };
        out.newBest[p] = true;
      }
      const pid = `${keys[p]}_${student.code}`;
      if (p !== 'all' && valid && (r.strokes || 0) >= 20) {
        const pl = d.plays[pid] || { code: student.code, name: student.name, period: keys[p], plays: 0, strokes: 0 };
        pl.plays += 1; pl.strokes += r.strokes || 0;
        d.plays[pid] = pl;
      }
    }
    if (r.raidDmg && valid) d.raid[keys.week] = (d.raid[keys.week] || 0) + r.raidDmg;
    lsSave(d);
    out.recorded = valid;
    return out;
  }

  for (const p of periods) {
    const ref = F.doc(db, 'bests', `${keys[p]}_${gameMode}_${student.code}`);
    try {
      const snap = await F.getDoc(ref);
      const old = snap.exists() ? snap.data() : null;
      out.prev[p] = old ? old.cpm : 0;
      if (valid && (!old || r.cpm > old.cpm)) {
        await F.setDoc(ref, { code: student.code, name: student.name, mode: gameMode, period: keys[p], cpm: r.cpm, acc: r.acc, ts: Date.now() });
        out.newBest[p] = true;
      }
    } catch (e) { console.warn('기록 저장 실패', p, e); out.failed = true; }
  }
  for (const p of (valid && (r.strokes || 0) >= 20 ? ['week', 'month'] : [])) {
    try {
      await F.setDoc(F.doc(db, 'plays', `${keys[p]}_${student.code}`), {
        code: student.code, name: student.name, period: keys[p],
        plays: F.increment(1), strokes: F.increment(Math.min(r.strokes || 0, 5000))
      }, { merge: true });
    } catch (e) { console.warn('판 수 저장 실패', e); out.playsFailed = true; }
  }
  if (r.raidDmg && valid) {
    try {
      await F.setDoc(F.doc(db, 'raid', keys.week), { dmg: F.increment(Math.min(r.raidDmg, 5000)) }, { merge: true });
    } catch (e) { console.warn('레이드 저장 실패', e); out.failed = true; }
  }
  out.recorded = valid && !out.failed;
  return out;
}

export async function getBests(period, gameMode) {
  if (mode === 'local') {
    return Object.values(lsLoad().bests).filter(b => b.period === period && b.mode === gameMode)
      .sort((a, b) => b.cpm - a.cpm);
  }
  const q = F.query(F.collection(db, 'bests'), F.where('period', '==', period), F.where('mode', '==', gameMode));
  const s = await F.getDocs(q);
  return s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.cpm - a.cpm);
}

export async function getPlays(period) {
  if (mode === 'local') {
    return Object.values(lsLoad().plays).filter(p => p.period === period).sort((a, b) => b.plays - a.plays);
  }
  const s = await F.getDocs(F.query(F.collection(db, 'plays'), F.where('period', '==', period)));
  return s.docs.map(d => d.data()).sort((a, b) => b.plays - a.plays);
}

export async function getRaid(weekKey) {
  if (mode === 'local') return lsLoad().raid[weekKey] || 0;
  try {
    const s = await F.getDoc(F.doc(db, 'raid', weekKey));
    return s.exists() ? (s.data().dmg || 0) : 0;
  } catch (e) { return 0; }
}

// ───────── 선생님 ─────────
export async function teacherAuthInit(onChange) {
  if (mode === 'local') { onChange({ email: '연습 모드' }); return; }
  const app = await import(FB + 'firebase-app.js');
  A = await import(FB + 'firebase-auth.js');
  auth = A.getAuth(app.getApp());
  A.onAuthStateChanged(auth, u => onChange(u && u.email === TEACHER_EMAIL ? u : null, u));
}
export async function teacherLogin(email, pw) { return A.signInWithEmailAndPassword(auth, email, pw); }
export async function teacherLogout() { if (auth) await A.signOut(auth); }

export async function listStudents() {
  if (mode === 'local') {
    return Object.entries(lsLoad().students).map(([code, s]) => ({ code, ...s })).sort((a, b) => a.no - b.no);
  }
  const s = await F.getDocs(F.collection(db, 'codes'));
  return s.docs.map(d => ({ code: d.id, ...d.data() })).sort((a, b) => a.no - b.no);
}

export async function addStudent(name, no) {
  const existing = new Set((await listStudents()).map(s => s.code));
  let code;
  for (let i = 0; i < 500; i++) {
    code = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
    if (!existing.has(code) && !/^(\d)\1{3}$/.test(code) && code !== '1234') break;
  }
  if (mode === 'local') {
    const d = lsLoad(); d.students[code] = { name, no }; lsSave(d);
  } else {
    const sid = Array.from(crypto.getRandomValues(new Uint8Array(6)), b => (b % 36).toString(36)).join('');
    await F.setDoc(F.doc(db, 'sids', sid), { name, no });
    await F.setDoc(F.doc(db, 'codes', code), { name, no, sid });
  }
  return code;
}

export async function removeStudent(code) {
  if (mode === 'local') { const d = lsLoad(); delete d.students[code]; lsSave(d); return; }
  const snap = await F.getDoc(F.doc(db, 'codes', code));
  const sid = snap.exists() && snap.data().sid;
  if (sid) await F.deleteDoc(F.doc(db, 'sids', sid));
  await F.deleteDoc(F.doc(db, 'codes', code));
}

export async function deleteBest(period, gameMode, code) {
  const id = `${period}_${gameMode}_${code}`;
  if (mode === 'local') { const d = lsLoad(); delete d.bests[id]; lsSave(d); return; }
  await F.deleteDoc(F.doc(db, 'bests', id));
}

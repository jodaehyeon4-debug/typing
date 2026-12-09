// 화면 흐름 — 로그인 → 로비 → 준비 → 게임 → 결과 → 순위
import * as store from './store.js?v=12';
import { seasonKeys, prevWeekKey, prevMonthKey } from './hangul.js?v=12';
import { sfx, unlockAudio, isMuted, setMuted, bgmPlay, bgmStop } from './sfx.js?v=12';
import { bindShake, Particles, isCalm, setCalm } from './fx.js?v=12';
import { computeAwards, levelOf, MODES } from './season.js?v=12';
import { SHORT_SOURCES, longList } from './texts.js?v=12';
import { Fight, preloadArena } from './modes/fight.js?v=12';
import { ROSTER } from '../arena/roster.js?v=12';
import { BOSSES, bossOfWeek } from '../arena/bosses.js?v=12';
import { Race } from './modes/race.js?v=12';
import { Raid, preloadRaid } from './modes/raid.js?v=12';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let student = null, game = null, lastSetup = null, myBests = {};
const particles = new Particles($('#fx-canvas'));
bindShake($('#stage'));

function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
}

// ───────── 로그인 ─────────
async function boot() {
  const m = await store.initStore();
  $('#mode-badge').textContent = m === 'firebase' ? '우리 반 서버에 연결됨' : '연습 모드 · 이 기기에만 저장 · 코드 0000으로 체험';
  const s = store.currentStudent();
  if (s) { student = s; enterLobby(); } else $('#login-code').focus();
}

$('#login-code').addEventListener('input', e => {
  e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4);
  if (e.target.value.length === 4) $('#login-form').requestSubmit();
});
$('#login-form').addEventListener('submit', async e => {
  e.preventDefault();
  unlockAudio();
  const code = $('#login-code').value;
  if (loggingIn) return;
  loggingIn = true;
  $('#login-msg').textContent = '확인 중…';
  try {
    const s = await store.login(code);
    if (!s) { $('#login-msg').textContent = '코드가 맞지 않아요. 다시 확인해 주세요'; sfx.miss(); $('#login-code').select(); return; }
    student = s; store.rememberStudent(s);
    $('#login-msg').textContent = '';
    sfx.win();
    enterLobby();
  } catch (err) {
    console.error(err);
    $('#login-msg').textContent = err && err.message === 'NO_SID'
      ? '이 코드는 예전 방식이에요. 선생님께 코드를 새로 받아 주세요.'
      : '서버에 연결하지 못했어요. 인터넷을 확인해 주세요.';
  } finally { loggingIn = false; }
});
let loggingIn = false;

// ───────── 로비 ─────────
async function enterLobby() {
  show('scr-lobby');
  bgmPlay('lobby');
  $('#me-name').textContent = student.name;
  $('#btn-mute').textContent = isMuted() ? '소리 끔' : '소리 켬';
  $('#btn-calm').classList.toggle('on', isCalm());
  const keys = seasonKeys();
  // 내 최고 기록
  myBests = {};
  let best = 0;
  const lists = await Promise.all(Object.keys(MODES).map(m => store.getBests(keys.all, m).catch(() => null)));
  for (const [i, m] of Object.keys(MODES).entries()) {
    try {
      const list = lists[i]; if (!list) throw 0;
      const mine = list.find(b => b.code === student.code);
      myBests[m] = mine ? mine.cpm : 0;
      best = Math.max(best, myBests[m]);
    } catch (e) { myBests[m] = 0; }
    const b = document.querySelector(`[data-best="${m}"]`);
    if (b) b.textContent = myBests[m] || '-';
  }
  const lv = levelOf(best);
  const chip = $('#me-title');
  chip.textContent = lv.name; chip.style.setProperty('--c', lv.color);
  chip.title = lv.next ? `다음 등급 '${lv.next.name}'까지 ${lv.next.at - best}타` : '최고 등급!';
  // 반 공동 보스
  const dmg = await store.getRaid(keys.week);
  const p = Math.min(100, dmg / store.RAID_HP * 100);
  $('#raid-fill').style.width = (100 - p) + '%';
  $('#raid-text').textContent = dmg >= store.RAID_HP ? `격파 · 총 ${dmg.toLocaleString()} 피해` : `남은 체력 ${(store.RAID_HP - dmg).toLocaleString()} / ${store.RAID_HP.toLocaleString()}`;
  // 내 칭호
  try {
    const aw = await computeAwards(keys.week, prevWeekKey());
    const mine = aw.filter(a => a.code === student.code);
    $('#my-awards').innerHTML = mine.length
      ? '이번 주 내 칭호: ' + mine.map(a => `<span class="aw">${esc(a.title)}</span>`).join(' ')
      : '<span class="dim">1등이 아니어도 지난주보다 늘면 성장왕, 가장 많이 연습하면 꾸준왕</span>';
  } catch (e) { $('#my-awards').textContent = ''; }
}

$('#btn-logout').onclick = () => { store.forgetStudent(); student = null; bgmStop(); show('scr-login'); $('#login-code').value = ''; $('#login-code').focus(); };
$('#btn-mute').onclick = () => { setMuted(!isMuted()); $('#btn-mute').textContent = isMuted() ? '소리 끔' : '소리 켬'; };
$('#btn-calm').onclick = () => { setCalm(!isCalm()); $('#btn-calm').classList.toggle('on', isCalm()); sfx.click(); };
document.querySelectorAll('.mode-card').forEach(c => {
  c.addEventListener('mouseenter', () => sfx.key());
  c.addEventListener('click', () => { sfx.click(); setup(c.dataset.mode); });
});
$('#btn-rank').onclick = () => { sfx.click(); openRank(); };

// ───────── 준비 화면 ─────────
const BOTS = [
  { name: '거북이 봇', cpm: 100 }, { name: '토끼 봇', cpm: 180 }, { name: '치타 봇', cpm: 280 }, { name: '번개 봇', cpm: 400 }
];
function setup(mode) {
  show('scr-setup');
  const body = $('#setup-body');
  const box = $('#scr-setup .setup-box');
  box.dataset.mode = mode;
  let sel = {};
  const pick = (group, val, btn) => {
    sel[group] = val;
    btn.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === btn));
    sfx.key();
  };
  if (mode === 'fight') {
    preloadArena();
    $('#setup-title').textContent = '낱말 격투';
    body.innerHTML = `<p class="setup-desc">낱말을 치고 <kbd>Enter</kbd>나 <kbd>띄어쓰기</kbd>를 누르면 공격이 나가요. <b>위 낱말은 상단 공격, 아래 낱말은 하단 공격</b>이에요. 상대가 위를 막으면 아래를, 아래를 막으면 위를 치세요. 필살기 게이지가 차면 캐릭터마다 다른 필살기가 나가요. 60초 동안 몇 명을 쓰러뜨릴까?</p>
      <h3>내 캐릭터</h3><div class="opt-row fighters" data-g="fighter">
        ${ROSTER.map(r => `<button data-v="${r.id}"><img class="fpic" src="assets/px/f/${r.id}/idle.png" alt="">${esc(r.name)}<small>${esc(r.tag)}</small><small class="sp">필살 · ${esc(r.special)}</small></button>`).join('')}
      </div>
      <h3>난이도</h3><div class="opt-row" data-g="level">
      <button data-v="1">쉬움<small>두 글자 낱말</small></button>
      <button data-v="2">보통<small>세·네 글자</small></button>
      <button data-v="3">어려움<small>겹받침·긴 낱말</small></button></div>`;
    sel.level = Number(lastSetup?.fight?.level || 1);
    sel.fighter = lastSetup?.fight?.fighter || 'c1';
  } else if (mode === 'race') {
    $('#setup-title').textContent = '문장 레이싱';
    body.innerHTML = `<p class="setup-desc">문장 일곱 개를 치면 결승선이에요. 빠르게 칠수록 차가 빨라지고, 틀림없이 끝내면 니트로가 터져요. 가운데 <b>드리프트 구간</b>은 세 문장을 20초 안에 이어서 쳐야 해요. 못 치면 차가 뒤집히고, 다시 할 때마다 5초씩 더 줘요.${myBests.race ? ` 회색 차는 <b>내 최고 기록(${myBests.race}타)</b> 유령이에요.` : ''}</p>
      <h3>글 종류</h3><div class="opt-row" data-g="source">${SHORT_SOURCES.map(s => `<button data-v="${s.id}">${s.name}</button>`).join('')}</div>
      <h3>맞붙을 상대</h3><div class="opt-row" data-g="bot">${BOTS.map((b, i) => `<button data-v="${i}">${b.name}<small>${b.cpm}타</small></button>`).join('')}</div>`;
    sel.source = lastSetup?.race?.source || 'mix';
    sel.bot = Number(lastSetup?.race?.bot ?? Math.max(0, BOTS.findIndex(b => b.cpm > (myBests.race || 0)) === -1 ? 3 : BOTS.findIndex(b => b.cpm > (myBests.race || 0))));
  } else {
    $('#setup-title').textContent = '보스 레이드';
    const list = longList();
    const boss = BOSSES[bossOfWeek()];
    body.innerHTML = `<div class="boss-week"><img src="assets/px/b/${boss.id}/idle.png" alt=""><div><small>이번 주 보스</small><b>${esc(boss.name)}</b><span>${esc(boss.desc)}</span></div></div>
      <p class="setup-desc">맞게 친 글자만큼 보스 체력이 깎이고, 몇 타마다 기본 공격, <b>한 줄을 끝내면 직업 기술</b>이 터져요. 보스가 공격을 예고하면 <b>화면에 뜬 낱말</b>을 쳐서 피하세요. 체력이 줄면 2페이즈·3페이즈로 바뀌어요.</p>
      <h3>직업</h3><div class="opt-row classes" data-g="cls">
        ${[['warrior', 'h1', '전사', '체력 많음 · 돌진 베기'], ['mage', 'h2', '도사', '페이즈마다 첫 공격 방어 · 부적'], ['archer', 'h3', '궁수', '피할 시간 넉넉 · 화살비'], ['monk', 'h4', '무도가', '공격이 잦음 · 장풍']].map(([id, h, n, d]) => `<button data-v="${id}"><img class="fpic" src="assets/px/h/${h}/idle.png" alt="">${n}<small>${d}</small></button>`).join('')}
      </div>
      <h3>도전할 글</h3><div class="opt-row passages" data-g="passage">${list.map((l, i) => `<button data-v="${i}">${esc(l.title)}<small>${esc(l.subj || '')} · ${l.t.length}자</small></button>`).join('')}</div>`;
    sel.cls = lastSetup?.raid?.cls || 'warrior';
    sel.passage = Number(lastSetup?.raid?.passage ?? Math.floor(Math.random() * list.length));
    if (sel.passage >= list.length) sel.passage = 0;
    preloadRaid();
  }
  body.querySelectorAll('.opt-row').forEach(row => {
    const g = row.dataset.g;
    row.querySelectorAll('button').forEach(b => {
      const v = isNaN(b.dataset.v) ? b.dataset.v : Number(b.dataset.v);
      if (v === sel[g]) b.classList.add('on');
      b.onclick = () => pick(g, v, b);
    });
  });
  $('#setup-go').onclick = () => { lastSetup = { ...lastSetup, [mode]: { ...sel } }; startGame(mode, sel); };
  $('#setup-back').onclick = () => { sfx.click(); enterLobby(); };
  $('#setup-go').focus();
}

// ───────── 게임 ─────────
function startGame(mode, sel) {
  unlockAudio();
  bgmStop();
  show('scr-game');
  const input = $('#type-input');
  const opts = { ...sel, myBest: myBests[mode] || 0 };
  if (mode === 'race') opts.bot = BOTS[sel.bot] || BOTS[1];
  if (mode === 'raid') { opts.passage = longList()[sel.passage]; opts.cls = sel.cls; opts.boss = bossOfWeek(); }
  const ctx = {
    stage: $('#stage'), fxLayer: $('#fx-layer'), flashEl: $('#flash'), vignetteEl: $('#vignette'),
    particles, input, opts, student,
    onEnd: r => { if (game === g) endGame(mode, sel, r); }   // 이미 나간 판의 늦은 결과는 무시
  };
  let g = null;
  particles.resize();
  g = game = mode === 'fight' ? new Fight(ctx) : mode === 'race' ? new Race(ctx) : new Raid(ctx);
  game.start();
}
$('#btn-quit').onclick = () => {
  if (!game) return;
  game.destroy(); game = null; enterLobby();
};
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && game && $('#scr-game').classList.contains('active')) { game.destroy(); game = null; enterLobby(); }
});

let resSeq = 0;
async function endGame(mode, sel, r) {
  game && game.destroy(); game = null;
  const seq = ++resSeq;   // 결과 화면을 떠난 뒤 늦게 끝난 저장은 화면을 건드리지 않게
  show('scr-result');
  $('#res-head').textContent = r.head;
  $('#scr-result .result-box').dataset.mode = mode;
  countUp($('#res-cpm'), r.cpm);
  $('#res-stats').innerHTML = r.stats.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
  $('#res-record').innerHTML = '<span class="dim">기록 저장 중…</span>';
  // 버튼은 저장을 기다리지 않고 바로 쓸 수 있게 먼저 연결
  const shownAt = performance.now();
  $('#res-again').onclick = () => { if (performance.now() - shownAt > 1200) startGame(mode, sel); };
  $('#res-lobby').onclick = () => enterLobby();
  $('#res-rank').onclick = () => openRank(mode);
  try {
    const out = await store.submitResult(student, mode, r);
    if (seq !== resSeq || !$('#scr-result').classList.contains('active')) return;
    if (out.recorded) myBests[mode] = Math.max(myBests[mode] || 0, r.cpm);
    if (out.failed) {
      $('#res-record').innerHTML = '<span class="warn">기록을 저장하지 못했어요 (인터넷 연결 확인)</span>';
    } else if (!out.recorded) {
      $('#res-record').innerHTML = r.acc < store.MIN_ACC
        ? `<span class="warn">정확도가 ${store.MIN_ACC}%보다 낮아 순위에는 올라가지 않았어요. 천천히 정확하게!</span>`
        : '<span class="dim">이번 판은 순위에 기록되지 않았어요.</span>';
    } else if (out.newBest.all) {
      $('#res-record').innerHTML = `<span class="nb">개인 최고 기록 경신 <small>(${out.prev.all || 0} → ${r.cpm}타)</small></span>`;
      sfx.win();
    } else if (out.newBest.month || out.newBest.week) {
      $('#res-record').innerHTML = `<span class="nb2">이번 ${out.newBest.week && !out.newBest.month ? '주' : '달'} 최고 기록</span>`;
    } else {
      const gap = Math.max(1, (out.prev.all || 0) - r.cpm);
      $('#res-record').innerHTML = `<span class="dim">내 최고 기록까지 ${gap}타 남았어요. 한 판 더?</span>`;
    }
  } catch (e) {
    console.error(e);
    if (seq !== resSeq) return;
    $('#res-record').innerHTML = '<span class="warn">기록을 저장하지 못했어요 (인터넷 연결 확인)</span>';
  }
  setTimeout(() => { if (seq === resSeq && $('#scr-result').classList.contains('active')) $('#res-again').focus(); }, 1200);
}
function countUp(elm, to) {
  const t0 = performance.now(), d = 900;
  const step = t => {
    const k = Math.min(1, (t - t0) / d);
    elm.textContent = Math.round(to * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(step); else sfx.punch(0.5);
  };
  requestAnimationFrame(step);
}

// ───────── 순위 ─────────
let rankP = 'week', rankM = 'fight';
async function openRank(mode) {
  if (mode) rankM = mode;
  show('scr-rank');
  document.querySelectorAll('#period-tabs button').forEach(b => b.classList.toggle('on', b.dataset.p === rankP));
  document.querySelectorAll('#mode-tabs button').forEach(b => b.classList.toggle('on', b.dataset.m === rankM));
  await drawRank();
}
document.querySelectorAll('#period-tabs button').forEach(b => b.onclick = () => { rankP = b.dataset.p; sfx.key(); openRank(); });
document.querySelectorAll('#mode-tabs button').forEach(b => b.onclick = () => { rankM = b.dataset.m; sfx.key(); openRank(); });
$('#rank-back').onclick = () => enterLobby();

let rankReq = 0;
async function drawRank() {
  const req = ++rankReq;   // 탭을 빨리 바꿔도 늦게 온 앞 응답이 덮어쓰지 않게
  const keys = seasonKeys();
  const period = keys[rankP];
  const list = $('#rank-list');
  list.innerHTML = '<li class="dim">불러오는 중…</li>';
  try {
    const rows = await store.getBests(period, rankM);
    if (req !== rankReq) return;
    list.innerHTML = rows.length ? rows.map((b, i) => `
      <li class="${b.code === student?.code ? 'me' : ''} r${i + 1}">
        <span class="rk">${i + 1}</span>
        <span class="nm">${esc(b.name)}</span>
        <span class="lv" style="--c:${levelOf(b.cpm).color}">${levelOf(b.cpm).name}</span>
        <span class="cp"><b>${b.cpm}</b>타</span>
        <span class="ac">${b.acc}%</span>
      </li>`).join('') : '<li class="dim">아직 기록이 없어요</li>';
  } catch (e) { if (req === rankReq) list.innerHTML = '<li class="warn">순위를 불러오지 못했어요.</li>'; }
  const aw = $('#awards-list');
  $('#awards-title').textContent = rankP === 'week' ? '이번 주 칭호' : rankP === 'month' ? '이번 달 칭호' : '명예의 전당';
  try {
    const prev = rankP === 'week' ? prevWeekKey() : rankP === 'month' ? prevMonthKey() : null;
    const awards = await computeAwards(period, prev);
    if (req !== rankReq) return;
    aw.innerHTML = awards.length ? awards.map(a => `<li class="${a.code === student?.code ? 'me' : ''}"><span class="ai">${a.icon}</span><span class="at">${esc(a.title)}</span><span class="an">${esc(a.name)}</span><span class="av">${esc(a.value)}</span></li>`).join('')
      : '<li class="dim">아직 칭호 주인이 없어요</li>';
  } catch (e) { if (req === rankReq) aw.innerHTML = ''; }
}

document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && $('#scr-result').classList.contains('active') && document.activeElement?.tagName !== 'BUTTON') $('#res-again').click();
});

// 키보드만으로도: 로비 1·2·3·R, 준비 Enter·Esc, 순위 Esc
document.addEventListener('keydown', e => {
  if (e.target && e.target.tagName === 'INPUT') return;
  const on = id => $(id).classList.contains('active');
  if (on('#scr-lobby')) {
    const m = { '1': 'fight', '2': 'race', '3': 'raid' }[e.key];
    if (m) { sfx.click(); setup(m); }
    else if (e.key === 'r' || e.key === 'R' || e.key === 'ㄱ') { sfx.click(); openRank(); }
  } else if (on('#scr-setup')) {
    if (e.key === 'Enter' && e.target.id !== 'setup-back') { e.preventDefault(); $('#setup-go').click(); }
    else if (e.key === 'Escape') $('#setup-back').click();
  } else if (on('#scr-rank') && e.key === 'Escape') enterLobby();
});

boot();
